"""Module 1 (temporal suppression) and Module 2 (short-line enhancement).

Full-image Radon is kept as a baseline for the ablation study.
"""
from functools import lru_cache

import cv2
import numpy as np
from skimage.feature import peak_local_max
from skimage.transform import iradon, radon

TARGET_IDX = 2
THETA = np.linspace(0.0, 180.0, 90, endpoint=False)


def suppress_background(burst: np.ndarray, target_idx: int = TARGET_IDX) -> np.ndarray:
    static = np.median(burst, axis=0)
    diff = (burst[target_idx] - static).astype(np.float32)
    return diff - cv2.blur(diff, (15, 15))


def robust_sigma(img: np.ndarray) -> float:
    return float(1.4826 * np.median(np.abs(img - np.median(img))) + 1e-6)


@lru_cache(maxsize=4)
def _line_kernels(length: int, n_angles: int) -> tuple:
    c = length // 2
    kernels = []
    for a in np.linspace(0, np.pi, n_angles, endpoint=False):
        dx, dy = int(round(c * np.cos(a))), int(round(c * np.sin(a)))
        k = np.zeros((length, length), np.float32)
        cv2.line(k, (c - dx, c - dy), (c + dx, c + dy), 1.0)
        kernels.append(k / np.linalg.norm(k))
    return tuple(kernels)


def line_enhance(i_diff: np.ndarray, length: int = 13, n_angles: int = 24) -> np.ndarray:
    img = np.clip(i_diff / robust_sigma(i_diff), -5, 5).astype(np.float32)
    best = np.full(img.shape, -np.inf, np.float32)
    for k in _line_kernels(length, n_angles):
        best = np.maximum(best, cv2.filter2D(img, -1, k))
    # fixed scale so empty frames stay dim; 18 is the largest possible response
    return np.clip((best - 2.0) / 16.0, 0.0, 1.0)


@lru_cache(maxsize=4)
def _ray_support(size: int) -> np.ndarray:
    return radon(np.ones((size, size), np.float32), theta=THETA, circle=False) > 1.0


def radon_enhance(i_diff: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Baseline."""
    h, w = i_diff.shape
    if h != w:
        raise ValueError(f"expected a square crop, got {i_diff.shape}")

    positive = np.clip(i_diff, 0.0, None).astype(np.float32)
    sinogram = radon(positive, theta=THETA, circle=False)

    values = sinogram[_ray_support(h)]
    soft = np.maximum(sinogram - (values.mean() + 2.0 * values.std()), 0.0)

    recon = iradon(soft, theta=THETA, output_size=h, filter_name="ramp", circle=False)
    recon = np.clip(recon, 0.0, None).astype(np.float32)
    top = recon.max()
    if top > 1e-8:
        recon /= top

    peaks = peak_local_max(soft, min_distance=5, num_peaks=5, exclude_border=False)
    return sinogram, recon, peaks


def build_model_input(burst: np.ndarray) -> tuple[np.ndarray, dict]:
    i_diff = suppress_background(burst)
    enhanced = line_enhance(i_diff)
    diff_norm = np.clip(i_diff / robust_sigma(i_diff), -5.0, 5.0) / 5.0
    x = np.stack([diff_norm, enhanced]).astype(np.float32)
    return x, {"i_diff": i_diff, "enhanced": enhanced}