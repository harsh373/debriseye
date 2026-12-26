from __future__ import annotations

import hashlib
import multiprocessing as mp
import os
import zipfile
from functools import partial
from pathlib import Path
from typing import Iterator

import cv2
import numpy as np
import torch
from torch.utils.data import Dataset

import physics_pipeline as pp

ROOT = Path("/content/drive/MyDrive/DEBRISEYE")
DATA, CKPT, EXPORTS, PLOTS = (ROOT / n for n in ("data", "checkpoints", "exports", "plots"))
CACHE = Path(os.environ.get("DEBRISEYE_CACHE", "/content/cache"))
MODES = ("short_line", "no_enhance", "radon", "temporal")


def channels(mode: str) -> int:
    return 3 if mode == "temporal" else 2


def make_input(burst: np.ndarray, mode: str = "short_line") -> np.ndarray:
    burst = np.asarray(burst, np.float32)
    x, _ = pp.build_model_input(burst)
    if mode == "no_enhance":
        x = np.stack([x[0], np.zeros_like(x[0])])
    elif mode == "radon":
        recon = np.asarray(pp.radon_enhance(pp.suppress_background(burst))[1], np.float32)
        assert recon.shape == x[0].shape, f"radon recon shape {recon.shape}"
        med = np.median(recon)
        sigma = 1.4826 * np.median(np.abs(recon - med)) + 1e-6
        x = np.stack([x[0], np.clip((recon - med) / sigma, 0, 10) / 10])  # fixed scale
    elif mode == "temporal":
        # Moving streaks leave collinear responses in other frames; cosmic rays do not.
        other = np.maximum.reduce([
            pp.line_enhance(pp.suppress_background(burst, target_idx=i)) for i in (0, 1, 3, 4)
        ])
        x = np.stack([x[0], x[1], other])
    return x.astype(np.float32)


def iter_npz(path: Path, key: str = "bursts", chunk: int = 256) -> Iterator[np.ndarray]:
    """Stream one array out of an NPZ without loading it whole."""
    with zipfile.ZipFile(path) as z, z.open(f"{key}.npy") as f:
        version = np.lib.format.read_magic(f)
        reader = (np.lib.format.read_array_header_1_0 if version == (1, 0)
                  else np.lib.format.read_array_header_2_0)
        shape, fortran, dtype = reader(f)
        assert not fortran
        item = int(np.prod(shape[1:])) * dtype.itemsize
        for start in range(0, shape[0], chunk):
            n = min(chunk, shape[0] - start)
            yield np.frombuffer(f.read(n * item), dtype).reshape((n, *shape[1:]))


def get_bursts(path: Path, indices: list[int]) -> dict[int, np.ndarray]:
    wanted, found, offset = set(indices), {}, 0
    for block in iter_npz(path):
        for i in wanted:
            if offset <= i < offset + len(block):
                found[i] = block[i - offset].astype(np.float32)
        offset += len(block)
    return found


def load_meta(path: Path, keys: tuple[str, ...] = ("cls", "labels", "snr", "kind")) -> dict:
    with np.load(path, allow_pickle=True) as z:
        return {k: z[k] for k in keys if k in z.files}


def build_cache(source: Path, mode: str, workers: int = 2) -> np.ndarray:
    """Return a read-only float16 memmap of model inputs, building it if stale."""
    stat = source.stat()
    stamp = hashlib.md5(
        f"{stat.st_size}-{stat.st_mtime_ns}".encode()
        + Path(pp.__file__).read_bytes() + Path(__file__).read_bytes()
    ).hexdigest()[:8]
    out = CACHE / f"{source.stem}_{mode}_{stamp}.npy"
    if not out.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        with np.load(source, allow_pickle=True) as z:
            n = len(z["cls"])
        tmp = out.with_suffix(".tmp.npy")
        mm = np.lib.format.open_memmap(tmp, "w+", np.float16, (n, channels(mode), 128, 128))
        start = 0
        with mp.get_context("fork").Pool(workers, cv2.setNumThreads, (0,)) as pool:
            for block in iter_npz(source):
                mm[start:start + len(block)] = pool.map(partial(make_input, mode=mode), list(block))
                start += len(block)
                print(f"\rcache {source.stem}/{mode}: {start}/{n}", end="")
        assert start == n
        mm.flush()
        del mm
        tmp.rename(out)
        print()
    return np.load(out, mmap_mode="r")


class FeatureDataset(Dataset):
    def __init__(self, split: str, mode: str) -> None:
        source = DATA / f"synth_{split}.npz"
        self.features = build_cache(source, mode)
        self.meta = load_meta(source)

    def __len__(self) -> int:
        return len(self.features)

    def __getitem__(self, i: int):
        return (torch.from_numpy(np.array(self.features[i], np.float32)),
                torch.tensor(float(self.meta["cls"][i])),
                torch.from_numpy(np.array(self.meta["labels"][i], np.float32)))