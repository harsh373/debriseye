"""Synthetic sidereal-tracking LEO bursts: fixed stars, moving debris."""
import argparse
from pathlib import Path

import numpy as np

SIZE = 128
FRAMES = 5
TARGET_IDX = 2
YY, XX = np.mgrid[0:SIZE, 0:SIZE].astype(np.float32)


def _starfield(rng: np.random.Generator) -> np.ndarray:
    n = int(rng.integers(35, 81))
    x = rng.uniform(0, SIZE, n).astype(np.float32)[:, None, None]
    y = rng.uniform(0, SIZE, n).astype(np.float32)[:, None, None]
    psf = rng.uniform(0.8, 1.6)
    amp = (0.05 + 0.7 * rng.random(n) ** 3).astype(np.float32)[:, None, None]
    return (amp * np.exp(-((XX - x) ** 2 + (YY - y) ** 2) / (2 * psf**2))).sum(axis=0)


def _sky(rng: np.random.Generator) -> np.ndarray:
    level = rng.uniform(0.08, 0.15)
    angle = rng.uniform(0, 2 * np.pi)
    ramp = (XX * np.cos(angle) + YY * np.sin(angle)) / SIZE
    return (level + rng.uniform(0.0, 0.04) * ramp).astype(np.float32)


def _segment_profile(p1: np.ndarray, p2: np.ndarray, psf: float) -> np.ndarray:
    d = p2 - p1
    t = np.clip(((XX - p1[0]) * d[0] + (YY - p1[1]) * d[1]) / (d @ d), 0.0, 1.0)
    dist2 = (XX - p1[0] - t * d[0]) ** 2 + (YY - p1[1] - t * d[1]) ** 2
    return np.exp(-dist2 / (2 * psf**2))


def _debris(rng: np.random.Generator, snr: float, sigma_bg: float):
    length = rng.uniform(10, 18)
    # step >= length: no pixel is lit in 3+ frames, so the median keeps the streak
    step = length * rng.uniform(1.0, 1.15)
    angle = rng.uniform(-np.pi / 2, np.pi / 2)
    u = np.array([np.cos(angle), np.sin(angle)])

    half_track = np.abs(u) * (2 * step + length / 2)
    center = rng.uniform(4 + half_track, SIZE - 5 - half_track)
    psf = rng.uniform(0.8, 1.3)

    layers, ends = [], []
    for k in range(FRAMES):
        mid = center + u * step * (k - TARGET_IDX)
        p1, p2 = mid - u * length / 2, mid + u * length / 2
        profile = _segment_profile(p1, p2, psf)
        # mean contrast over the FWHM footprint equals snr * sigma_bg
        amp = snr * sigma_bg / profile[profile > 0.5].mean()
        layers.append(amp * profile)
        ends.append((p1, p2))

    # label is the segment visible in the target frame
    p1, p2 = ends[TARGET_IDX]
    if (p1[0], p1[1]) > (p2[0], p2[1]):
        p1, p2 = p2, p1
    theta = (np.arctan2(p2[1] - p1[1], p2[0] - p1[0]) + np.pi / 2) / np.pi
    label = np.array([*(p1 / (SIZE - 1)), *(p2 / (SIZE - 1)), theta], np.float32)
    return np.stack(layers), label


def _add_cosmic_ray(rng: np.random.Generator, frame: np.ndarray, sigma_bg: float) -> None:
    x, y = rng.integers(10, SIZE - 10, 2)
    heading = rng.uniform(0, 2 * np.pi)
    amp = rng.uniform(8, 25) * sigma_bg
    for _ in range(int(rng.integers(4, 11))):
        frame[y, x] += amp * rng.uniform(0.6, 1.4)
        heading += rng.normal(0, 0.7)
        x = int(np.clip(x + round(float(np.cos(heading))), 0, SIZE - 1))
        y = int(np.clip(y + round(float(np.sin(heading))), 0, SIZE - 1))


def make_burst(rng: np.random.Generator, kind: str, snr: float | None = None) -> dict:
    """kind: 'debris', 'stars' or 'cosmic'."""
    if kind not in ("debris", "stars", "cosmic"):
        raise ValueError(kind)

    sky = _sky(rng)
    read = rng.uniform(0.01, 0.02)
    gain = rng.uniform(0.001, 0.003)
    sigma_bg = float(np.sqrt(read**2 + gain * sky.mean()))
    clean = np.repeat((sky + _starfield(rng))[None], FRAMES, axis=0)

    label = np.zeros(5, np.float32)
    used_snr = 0.0
    if kind == "debris":
        used_snr = float(snr if snr is not None else rng.uniform(1.0, 5.0))
        streak, label = _debris(rng, used_snr, sigma_bg)
        clean += streak

    noise = rng.standard_normal(clean.shape) * np.sqrt(read**2 + gain * clean)
    burst = (clean + noise).astype(np.float32)

    # hot pixels sit at the same place in every frame
    for _ in range(int(rng.integers(0, 6))):
        x, y = rng.integers(0, SIZE, 2)
        burst[:, y, x] = rng.uniform(0.7, 1.0)

    if kind == "cosmic":
        _add_cosmic_ray(rng, burst[TARGET_IDX], sigma_bg)

    return {
        "burst": np.clip(burst, 0.0, 1.0),
        "cls": int(kind == "debris"),
        "label": label,
        "snr": used_snr,
        "kind": kind,
    }


def build_dataset(out_dir: str | Path, total: int = 4000, seed: int = 42) -> None:
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    n_train, n_val = int(total * 0.70), int(total * 0.15)
    sizes = {"train": n_train, "val": n_val, "test": total - n_train - n_val}
    cycle = ("debris", "stars", "debris", "cosmic")

    for split_id, (split, n) in enumerate(sizes.items()):
        # preallocate in float16 so the clips are never held twice
        bursts = np.empty((n, FRAMES, SIZE, SIZE), np.float16)
        cls = np.empty(n, np.int64)
        labels = np.empty((n, 5), np.float32)
        snr = np.empty(n, np.float32)
        kind = np.empty(n, "<U6")

        for i in range(n):
            s = make_burst(np.random.default_rng([seed, split_id, i]), cycle[i % 4])
            bursts[i] = s["burst"]
            cls[i], labels[i], snr[i], kind[i] = s["cls"], s["label"], s["snr"], s["kind"]
            if (i + 1) % 1000 == 0:
                print(f"  {split}: {i + 1}/{n}", flush=True)

        np.savez_compressed(out_dir / f"synth_{split}.npz", bursts=bursts, cls=cls,
                            labels=labels, snr=snr, kind=kind)
        print(f"{split}: {n} bursts saved", flush=True)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="/content/drive/MyDrive/DEBRISEYE/data/synthetic")
    ap.add_argument("--total", type=int, default=4000)
    ap.add_argument("--seed", type=int, default=42)
    args = ap.parse_args()
    build_dataset(args.out, args.total, args.seed)