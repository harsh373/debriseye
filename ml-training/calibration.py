"""Torch-free at import time so Phase 3 can reuse masks, decoding and triage."""
from __future__ import annotations

import argparse
import json
import math

import numpy as np

K, P_DROP, FEAT_DIM, MASK_SEED = 20, 0.2, 512, 1234


def make_masks(k: int = K, seed: int = MASK_SEED) -> np.ndarray:
    """k=1 returns ones, which equals deterministic eval()."""
    if k == 1:
        return np.ones((1, FEAT_DIM), np.float32)
    keep = np.random.default_rng(seed).random((k, FEAT_DIM)) >= P_DROP
    return keep.astype(np.float32) / (1 - P_DROP)


def summarize(logits: np.ndarray, T: float) -> tuple[np.ndarray, np.ndarray]:
    """logits (N, K) -> mean calibrated probability and MC variance."""
    probs = 0.5 * (1 + np.tanh(logits / T / 2))
    return probs.mean(1), probs.var(1)


def decode_angle(sin_2t: np.ndarray, cos_2t: np.ndarray) -> np.ndarray:
    return np.mod(np.arctan2(sin_2t, cos_2t) / (2 * math.pi), 1.0)


def merge_loc(loc: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """(N, K, 6) -> endpoints (N, 4) in [0,1] and theta (N,), order-aligned across K."""
    ends, ref = loc[..., :4], loc[:, :1, :4]
    swapped = ends[..., [2, 3, 0, 1]]
    flip = np.abs(swapped - ref).sum(-1) < np.abs(ends - ref).sum(-1)
    ends = np.where(flip[..., None], swapped, ends).mean(1)
    vec = loc[..., 4:].mean(1)
    return ends, decode_angle(vec[:, 0], vec[:, 1])


def triage(p: np.ndarray, var: np.ndarray, th: dict) -> np.ndarray:
    sure = var <= th["sigma2_max"]
    out = np.full(p.shape, "HUMAN_RECHECK", dtype=object)
    out[sure & (p < th["reject_p"])] = "REJECT_ARTIFACT"
    out[sure & (p >= th["alert_p"])] = "ALERT_SSA"
    return out


def best_f1_threshold(score: np.ndarray, y: np.ndarray) -> float:
    cand = np.unique(np.quantile(score, np.linspace(0, 1, 1001)))
    f1 = [2 * ((score >= t) & (y == 1)).sum() / max((score >= t).sum() + (y == 1).sum(), 1)
          for t in cand]
    return float(cand[int(np.argmax(f1))])


def tune_thresholds(p: np.ndarray, var: np.ndarray, y: np.ndarray,
                    min_precision: float = 0.95, max_miss: float = 0.02) -> dict:
    cand = np.unique(np.quantile(p, np.linspace(0, 1, 1001)))
    ok = [t for t in cand if y[p >= t].mean() >= min_precision]
    alert = float(ok[0]) if ok else 1.01  # never auto-alert if precision is unreachable
    reject = min(float(np.quantile(p[y == 1], max_miss)), alert)
    return {"alert_p": alert, "reject_p": reject,
            "sigma2_max": float(np.quantile(var, 0.95)),
            "threshold_f1": best_f1_threshold(p, y)}


def mc_predict(model, feats: np.ndarray, k: int = K, batch: int = 16):
    """Returns logits (N,k), loc (N,k,6), attention (N,H,W). One batched forward per chunk."""
    import torch
    device = next(model.parameters()).device
    masks = torch.from_numpy(make_masks(k)).to(device)
    logits, locs, attns = [], [], []
    model.eval()
    with torch.inference_mode():
        for s in range(0, len(feats), batch):
            x = torch.from_numpy(np.array(feats[s:s + batch], np.float32)).to(device)
            n = len(x)
            logit, loc, attn = model(x.repeat_interleave(k, 0), masks.repeat(n, 1))
            logits.append(logit.view(n, k).cpu().numpy())
            locs.append(loc.view(n, k, 6).cpu().numpy())
            attns.append(attn.view(n, k, *attn.shape[-2:]).mean(1).cpu().numpy())
    return np.concatenate(logits), np.concatenate(locs), np.concatenate(attns)


def fit_temperature(logits: np.ndarray, y: np.ndarray) -> float:
    """Minimise NLL of the MC-mean probability, the same quantity used at inference."""
    import torch
    import torch.nn.functional as F
    z = torch.tensor(logits, dtype=torch.float64)
    t = torch.tensor(y, dtype=torch.float64)
    log_T = torch.zeros(1, dtype=torch.float64, requires_grad=True)
    opt = torch.optim.LBFGS([log_T], lr=0.1, max_iter=200, line_search_fn="strong_wolfe")

    def closure():
        opt.zero_grad()
        s = z / log_T.exp()
        log_p = torch.logsumexp(F.logsigmoid(s), 1) - math.log(z.shape[1])
        log_q = torch.logsumexp(F.logsigmoid(-s), 1) - math.log(z.shape[1])
        loss = -(t * log_p + (1 - t) * log_q).mean()
        loss.backward()
        return loss

    opt.step(closure)
    return float(log_T.exp())


def calibrate(mode: str, run_name: str | None = None) -> dict:
    """Fit T and thresholds on the validation split only."""
    import torch
    from dataset import CKPT, EXPORTS, FeatureDataset
    from model import load_model
    run = run_name or mode
    model = load_model(CKPT / run / "best.pt", "cuda" if torch.cuda.is_available() else "cpu")
    val = FeatureDataset("val", mode)
    y = val.meta["cls"].astype(int)
    logits, _, _ = mc_predict(model, val.features)
    T = fit_temperature(logits, y)
    p, var = summarize(logits, T)
    result = {"T": T, "K": K, "p_drop": P_DROP, "mask_seed": MASK_SEED,
              **tune_thresholds(p, var, y)}
    EXPORTS.mkdir(parents=True, exist_ok=True)
    name = "calibration.json" if run == "short_line" else f"calibration_{run}.json"
    (EXPORTS / name).write_text(json.dumps(result, indent=2))
    return result


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", default="short_line")
    ap.add_argument("--run-name")
    a = ap.parse_args()
    print(calibrate(a.mode, a.run_name))