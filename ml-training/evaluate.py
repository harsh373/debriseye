from __future__ import annotations

import argparse
import json
import time

import cv2
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import torch
from sklearn.metrics import average_precision_score, precision_recall_curve, roc_auc_score, roc_curve

import physics_pipeline as pp
from calibration import (K, best_f1_threshold, calibrate, make_masks, mc_predict, merge_loc,
                         summarize, triage)
from dataset import (CKPT, DATA, EXPORTS, PLOTS, FeatureDataset, build_cache, get_bursts,
                     iter_npz, load_meta, make_input)
from model import load_model

BINS = [(1.0, 1.5), (1.5, 2.0), (2.0, 3.0), (3.0, 4.0), (4.0, 5.0)]
REGIMES = {"snr<3": (0.0, 3.0), "snr1-2": (1.0, 2.0)}
DEVICE = "cuda" if torch.cuda.is_available() else "cpu"
TRIAGE = ["ALERT_SSA", "HUMAN_RECHECK", "REJECT_ARTIFACT"]


def classical_detect(m: np.ndarray) -> tuple[float, np.ndarray, float]:
    """Adaptive threshold -> strongest component -> PCA endpoints."""
    m = np.asarray(m, np.float32)
    peak = float(m.max())
    if peak <= 0:
        return 0.0, np.zeros(4), 0.5
    level = min(max(0.5 * peak, float(m.mean() + 3 * m.std())), peak)
    n, lab = cv2.connectedComponents((m >= level).astype(np.uint8))
    best = max(range(1, n), key=lambda i: m[lab == i].sum())
    pts = np.argwhere(lab == best)[:, ::-1].astype(float)
    centre = pts.mean(0)
    axis = np.linalg.eigh((pts - centre).T @ (pts - centre))[1][:, -1]
    if axis[0] < 0:
        axis = -axis
    proj = (pts - centre) @ axis
    ends = np.concatenate([centre + proj.min() * axis, centre + proj.max() * axis]) / 127
    theta = ((np.arctan2(axis[1], axis[0]) + np.pi / 2) / np.pi) % 1
    return float(m[lab == best].sum() / 13), ends, float(theta)


def ece(p: np.ndarray, y: np.ndarray, bins: int = 10) -> tuple[float, list]:
    idx = np.minimum((p * bins).astype(int), bins - 1)
    total, curve = 0.0, []
    for b in range(bins):
        m = idx == b
        if m.any():
            conf, acc = float(p[m].mean()), float(y[m].mean())
            total += m.mean() * abs(conf - acc)
            curve.append({"confidence": conf, "accuracy": acc, "count": int(m.sum())})
    return float(total), curve


def metrics(r: dict, meta: dict, mask: np.ndarray) -> dict:
    y = meta["cls"].astype(int)[mask]
    s = r["score"][mask]
    pred, pos = s >= r["thr"], y == 1
    tp, fp, fn = (pred & pos).sum(), (pred & ~pos).sum(), (~pred & pos).sum()
    cosmic = np.array(["cos" in str(k).lower() for k in meta["kind"]])[mask]
    precision, recall = tp / max(tp + fp, 1), tp / max(tp + fn, 1)
    out = {"n_pos": int(pos.sum()), "n_neg": int((~pos).sum()),
           "precision": precision, "recall": recall,
           "f1": 2 * precision * recall / max(precision + recall, 1e-12),
           "fpr": fp / max((~pos).sum(), 1),
           "fpr_cosmic": (pred & cosmic).sum() / max(cosmic.sum(), 1),
           "roc_auc": roc_auc_score(y, s), "pr_auc": average_precision_score(y, s),
           "ece": None, "brier": None}
    if r["prob"]:
        out["ece"], out["brier"] = ece(s, y)[0], np.mean((s - y) ** 2)
    gt = meta["labels"][mask][pos]
    pe = r["ends"][mask][pos] * 127
    ge = gt[:, :4] * 127

    def dist(g: np.ndarray) -> np.ndarray:
        return np.linalg.norm(pe[:, :2] - g[:, :2], axis=1) + np.linalg.norm(pe[:, 2:] - g[:, 2:], axis=1)

    out["mee_px"] = np.mean(np.minimum(dist(ge), dist(ge[:, [2, 3, 0, 1]])) / 2)
    d = np.abs(r["theta"][mask][pos] - gt[:, 4]) % 1
    out["angle_deg"] = np.mean(np.minimum(d, 1 - d) * 180)
    return out


def clean(o):
    """Make results strict-JSON safe."""
    if isinstance(o, dict):
        return {k: clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [clean(v) for v in o]
    if isinstance(o, np.generic):
        o = o.item()
    return None if isinstance(o, float) and not np.isfinite(o) else o


def cnn_result(model, feats, T: float, thr: float, k: int) -> dict:
    logits, loc, attn = mc_predict(model, feats, k)
    p, var = summarize(logits, T)
    ends, theta = merge_loc(loc)
    return {"score": p, "var": var, "ends": ends, "theta": theta, "attn": attn,
            "thr": thr, "prob": True}


def evaluate_cnn(mode: str) -> tuple[dict, object, dict]:
    calib = calibrate(mode)
    model = load_model(CKPT / mode / "best.pt", DEVICE)
    test = FeatureDataset("test", mode)
    return cnn_result(model, test.features, calib["T"], calib["threshold_f1"], K), model, calib


def evaluate_classical(mode: str) -> dict:
    def run(split: str):
        ds = FeatureDataset(split, mode)
        score, ends, theta = zip(*(classical_detect(f[1]) for f in ds.features))
        return np.array(score), np.array(ends), np.array(theta), ds.meta["cls"].astype(int)

    vs, _, _, vy = run("val")
    s, e, t, _ = run("test")
    return {"score": s, "ends": e, "theta": t, "thr": best_f1_threshold(vs, vy), "prob": False}


def latency(model, mode: str) -> dict:
    bursts = next(iter_npz(DATA / "synth_test.npz", chunk=50))
    t0 = time.perf_counter()
    xs = [make_input(b, mode) for b in bursts]
    pre = (time.perf_counter() - t0) / len(bursts) * 1000
    masks = torch.from_numpy(make_masks(K)).to(DEVICE)
    x = torch.from_numpy(xs[0])[None].to(DEVICE)
    times = []
    with torch.inference_mode():
        for _ in range(110):
            if DEVICE == "cuda":
                torch.cuda.synchronize()
            t0 = time.perf_counter()
            model(x.repeat(K, 1, 1, 1), masks)
            if DEVICE == "cuda":
                torch.cuda.synchronize()
            times.append((time.perf_counter() - t0) * 1000)
    net = float(np.median(times[10:]))
    return {"preprocess_ms": pre, "forward_k20_ms": net, "total_ms": pre + net}


def spotgeo_audit(model, calib: dict, synth_var: float) -> tuple[dict, list]:
    src = DATA / "crops_test.npz"
    feats = build_cache(src, "short_line")
    logits, _, _ = mc_predict(model, feats)
    p, var = summarize(logits, calib["T"])
    labels = triage(p, var, calib)
    cls = load_meta(src, ("cls",))["cls"].astype(int)

    def stats(m: np.ndarray) -> dict:
        return {"n": int(m.sum()), "false_streak_rate_f1": np.mean(p[m] >= calib["threshold_f1"]),
                "mean_sigma2": var[m].mean(),
                "triage": {t: np.mean(labels[m] == t) for t in TRIAGE}}

    out = {"all": stats(np.ones(len(p), bool)), "synthetic_test_mean_sigma2": synth_var,
           "by_cls": {int(c): stats(cls == c) for c in np.unique(cls)}}
    demo = [int(i) for i in (np.argmax(p), np.argmax(var), np.argmin(p))]
    return out, list(dict.fromkeys(demo))


def pick_presets(meta: dict) -> dict[str, int]:
    y, snr = meta["cls"].astype(int), meta["snr"]
    kinds = np.array([str(k).lower() for k in meta["kind"]])
    pos = np.flatnonzero(y == 1)
    picks = {f"debris_snr{s}": int(pos[np.argmin(np.abs(snr[pos] - s))]) for s in (1.2, 1.8, 2.5, 4.0)}
    cosmic = np.flatnonzero((y == 0) & np.char.find(kinds, "cos").__ge__(0))
    plain = np.flatnonzero((y == 0) & (np.char.find(kinds, "cos") < 0))
    assert len(cosmic) >= 2 and len(plain) >= 1, f"unrecognised kind values: {np.unique(kinds)}"
    picks.update(cosmic_1=int(cosmic[0]), cosmic_2=int(cosmic[1]), starfield=int(plain[0]))
    return picks


def save_presets(meta: dict, picks: dict, spot: list[int]) -> None:
    out = EXPORTS / "demo_presets"
    out.mkdir(parents=True, exist_ok=True)
    for name, i in picks.items():
        burst = get_bursts(DATA / "synth_test.npz", [i])[i]
        np.savez_compressed(out / f"{name}.npz", burst=burst.astype(np.float16), cls=meta["cls"][i],
                            label=meta["labels"][i], snr=meta["snr"][i])
    for n, (i, burst) in enumerate(get_bursts(DATA / "crops_test.npz", spot).items()):
        np.savez_compressed(out / f"spotgeo_{n}.npz", burst=burst.astype(np.float16), index=i)


def save_fig(name: str) -> None:
    PLOTS.mkdir(parents=True, exist_ok=True)
    plt.tight_layout()
    plt.savefig(PLOTS / name, dpi=300)
    plt.close()


def plots(results: dict, report: dict, meta: dict, calib: dict, picks: dict) -> None:
    y = meta["cls"].astype(int)
    plt.figure(figsize=(8, 5))
    for name, rep in report.items():
        plt.plot([f"{a}-{b}" for a, b in BINS], [m["recall"] for m in rep["by_snr"].values()][:len(BINS)],
                 "o-", label=name)
    plt.xlabel("SNR bin")
    plt.ylabel("Recall (each method at its val-F1 threshold)")
    plt.legend()
    save_fig("recall_vs_snr.png")

    plt.figure(figsize=(5, 5))
    plt.plot([0, 1], [0, 1], "k--")
    for name in ("uncalibrated", "debriseye"):
        e, curve = ece(results[name]["score"], y)
        plt.plot([c["confidence"] for c in curve], [c["accuracy"] for c in curve], "o-",
                 label=f"{name} ECE={e:.3f}")
    plt.xlabel("Confidence")
    plt.ylabel("Fraction positive")
    plt.legend()
    save_fig("reliability_diagram.png")

    _, (a, b) = plt.subplots(1, 2, figsize=(11, 5))
    for name, r in results.items():
        fpr, tpr, _ = roc_curve(y, r["score"])
        prec, rec, _ = precision_recall_curve(y, r["score"])
        a.plot(fpr, tpr, label=name)
        b.plot(rec, prec, label=name)
    a.set(xlabel="FPR", ylabel="TPR", title="ROC")
    b.set(xlabel="Recall", ylabel="Precision", title="PR")
    a.legend()
    save_fig("roc_pr_curves.png")

    r = results["debriseye"]
    decisions = triage(r["score"], r["var"], calib)
    kinds = np.array(["cos" in str(k).lower() for k in meta["kind"]])
    rows = [y == 1, (y == 0) & kinds, (y == 0) & ~kinds]
    cm = np.array([[(decisions[m] == t).sum() for t in TRIAGE] for m in rows])
    plt.figure(figsize=(7, 5))
    plt.imshow(cm, cmap="Blues")
    for (i, j), v in np.ndenumerate(cm):
        plt.text(j, i, v, ha="center", va="center", color="white" if v > cm.max() / 2 else "black")
    plt.xticks(range(3), ["ALERT", "RECHECK", "REJECT"])
    plt.yticks(range(3), ["debris", "cosmic ray", "starfield"])
    save_fig("confusion_matrix_triage.png")

    fig, axes = plt.subplots(len(picks), 5, figsize=(14, 2.8 * len(picks)))
    for row, (name, i) in zip(axes, picks.items()):
        burst = get_bursts(DATA / "synth_test.npz", [i])[i]
        diff = pp.suppress_background(burst)
        images = [burst[2], diff, pp.line_enhance(diff), cv2.resize(r["attn"][i], (128, 128)), burst[2]]
        for ax, img, title in zip(row, images, ["raw", "I_diff", "line_enhance", "attention", "prediction"]):
            ax.imshow(img, cmap="gray" if title != "attention" else "magma")
            ax.set_title(title)
            ax.axis("off")
        if y[i] == 1:
            g = meta["labels"][i] * 127
            row[4].plot(g[[0, 2]], g[[1, 3]], "g-", lw=2)
        e = r["ends"][i] * 127
        if r["score"][i] >= r["thr"]:
            row[4].plot(e[[0, 2]], e[[1, 3]], "r--", lw=2)
        row[0].set_title(f"{name}: p={r['score'][i]:.2f} s2={r['var'][i]:.1e}\n{decisions[i]}", fontsize=8)
    save_fig("sample_predictions_grid.png")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--modes", nargs="*", default=["no_enhance", "radon"],
                    help="trained ablations besides short_line; add temporal if trained")
    a = ap.parse_args()
    meta = load_meta(DATA / "synth_test.npz")

    full, model, calib = evaluate_cnn("short_line")
    val = FeatureDataset("val", "short_line")
    vl = mc_predict(model, val.features, 1)[0]
    thr = best_f1_threshold(summarize(vl, 1.0)[0], val.meta["cls"].astype(int))
    test_feats = FeatureDataset("test", "short_line").features
    results = {"debriseye": full,
               "uncalibrated": cnn_result(model, test_feats, 1.0, thr, 1),
               "classical_short_line": evaluate_classical("short_line")}
    lat = {"debriseye": latency(model, "short_line")}
    for mode in a.modes:
        results[mode], m, _ = evaluate_cnn(mode)
        lat[mode] = latency(m, mode)
    if "radon" in a.modes:
        results["classical_radon"] = evaluate_classical("radon")

    y, snr = meta["cls"].astype(int), meta["snr"]
    report = {}
    for name, r in results.items():
        bins = {}
        for j, (lo, hi) in enumerate(BINS):
            upper = snr <= hi if j == len(BINS) - 1 else snr < hi
            bins[f"{lo}-{hi}"] = metrics(r, meta, (y == 0) | ((snr >= lo) & upper))
        for key, (lo, hi) in REGIMES.items():
            bins[key] = metrics(r, meta, (y == 0) | ((snr >= lo) & (snr < hi)))
        report[name] = {"overall": metrics(r, meta, np.ones(len(y), bool)), "by_snr": bins,
                        "latency": lat.get(name)}

    uncal_k20 = summarize(mc_predict(model, test_feats)[0], 1.0)[0]
    audit, spot = spotgeo_audit(model, calib, float(full["var"].mean()))
    picks = pick_presets(meta)
    curves = {}
    for name, r in results.items():
        fpr, tpr, _ = roc_curve(y, r["score"])
        prec, rec, _ = precision_recall_curve(y, r["score"])
        i = np.linspace(0, len(fpr) - 1, 200).astype(int)
        j = np.linspace(0, len(prec) - 1, 200).astype(int)
        curves[name] = {"roc": [{"fpr": fpr[k], "tpr": tpr[k]} for k in i],
                        "pr": [{"recall": rec[k], "precision": prec[k]} for k in j]}
    out = {"methods": report, "curves": curves, "calibration": calib, "spotgeo": audit,
           "reliability": {"k20_T1": ece(uncal_k20, y), "k20_calibrated": ece(full["score"], y)}}
    EXPORTS.mkdir(parents=True, exist_ok=True)
    (EXPORTS / "benchmarks.json").write_text(json.dumps(clean(out), indent=2, allow_nan=False))
    save_presets(meta, picks, spot)
    plots(results, report, meta, calib, picks)
    for name, rep in report.items():
        o, low = rep["overall"], rep["by_snr"]["snr<3"]
        print(f"{name:22s} F1 {o['f1']:.3f} AUC {o['roc_auc']:.3f} recall(snr<3) {low['recall']:.3f} "
              f"FPR_cr {o['fpr_cosmic']:.3f} MEE {o['mee_px']:.2f}px")
    print("SpotGEO:", clean(audit["all"]))


if __name__ == "__main__":
    main()