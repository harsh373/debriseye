"""Inference-only subset of ml-training/calibration.py."""
from __future__ import annotations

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