"""ESA SpotGEO v2.0: download, discover, crop."""
import argparse
import hashlib
import json
import zipfile
from collections import defaultdict
from pathlib import Path

import cv2
import numpy as np
import requests

URL = "https://zenodo.org/records/4432143/files/SpotGEOv2.zip?download=1"
MD5 = "9a44895f17830247208230bc09c43f2d"
ROOT = Path("/content/data/spotgeo")
CROP = 128
TARGET_FRAME = 3  # frames are numbered 1..5
MAX_OBJECTS = 30


def _md5(path: Path) -> str:
    h = hashlib.md5()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 22), b""):
            h.update(chunk)
    return h.hexdigest()


def download(root: Path = ROOT) -> Path:
    root.mkdir(parents=True, exist_ok=True)
    zip_path = root / "SpotGEOv2.zip"
    part = root / "SpotGEOv2.zip.part"
    if zip_path.exists():
        return zip_path

    done = part.stat().st_size if part.exists() else 0
    headers = {"Range": f"bytes={done}-"} if done else {}
    with requests.get(URL, headers=headers, stream=True, timeout=60) as r:
        if r.status_code != 416:  # 416: .part is already complete
            r.raise_for_status()
            if r.status_code != 206:
                done = 0  # server ignored Range, start over
            with open(part, "ab" if done else "wb") as f:
                for i, chunk in enumerate(r.iter_content(1 << 20)):
                    f.write(chunk)
                    done += len(chunk)
                    if i % 200 == 0:
                        print(f"  {done / 1e9:.2f} GB")

    if _md5(part) != MD5:
        raise RuntimeError(f"checksum mismatch. Rerun if it was cut off, else delete {part}")
    part.rename(zip_path)
    return zip_path


def extract(zip_path: Path) -> Path:
    out = zip_path.parent / "raw"
    marker = out / ".done"
    if not marker.exists():
        with zipfile.ZipFile(zip_path) as zf:
            zf.extractall(out)
        marker.touch()
    return out


def discover(raw: Path) -> dict:
    seqs: dict = defaultdict(lambda: defaultdict(dict))
    for png in raw.rglob("*.png"):
        if "__MACOSX" in png.parts or not (png.stem.isdigit() and png.parent.name.isdigit()):
            continue
        split = png.parent.parent.name
        seqs[split][int(png.parent.name)][int(png.stem)] = png

    annos: dict = {}
    for js in raw.rglob("*_anno.json"):
        if "__MACOSX" in js.parts:
            continue
        entries = json.loads(js.read_text())
        print(f"{js.name}: {len(entries)} entries, keys={sorted(entries[0])}")
        annos[js.stem.split("_")[0]] = {
            (e["sequence_id"], e["frame"]): e["object_coords"] for e in entries
        }

    for split in ("train", "test"):
        if split not in seqs or split not in annos:
            found = sorted(str(p.relative_to(raw)) for p in raw.glob("*/*"))[:20]
            raise RuntimeError(f"no images or annotations for '{split}'. Found: {found}")
        print(f"{split}: {len(seqs[split])} sequences")

    return {"seqs": seqs, "annos": annos}


def prepare(root: Path = ROOT) -> dict:
    return discover(extract(download(root)))


def motion_stats(ds: dict, split: str = "train") -> None:
    """Frame-to-frame displacement, only where there is exactly one object."""
    anno = ds["annos"][split]
    steps = []
    for sid in ds["seqs"][split]:
        pts = [anno.get((sid, f), []) for f in range(1, 6)]
        if all(len(p) == 1 for p in pts):
            xy = np.array([p[0] for p in pts])
            steps.extend(np.linalg.norm(np.diff(xy, axis=0), axis=1))
    if steps:
        p10, p50, p90 = np.percentile(steps, [10, 50, 90])
        print(f"GEO motion px/frame: p10={p10:.1f} median={p50:.1f} p90={p90:.1f}")


def crop_sample(ds: dict, split: str, sid: int, rng: np.random.Generator,
                positive: bool) -> dict | None:
    frames = ds["seqs"][split][sid]
    if len(frames) != 5:
        return None
    anno = ds["annos"][split]
    target = anno.get((sid, TARGET_FRAME), [])
    if positive and not target:
        return None

    imgs = [cv2.imread(str(frames[f]), cv2.IMREAD_GRAYSCALE) for f in range(1, 6)]
    h, w = imgs[0].shape

    if positive:
        cx, cy = target[int(rng.integers(len(target)))]
        jx, jy = rng.integers(-32, 33, 2)
        x0 = int(np.clip(round(cx) - CROP // 2 + jx, 0, w - CROP))
        y0 = int(np.clip(round(cy) - CROP // 2 + jy, 0, h - CROP))
    else:
        every = [p for f in range(1, 6) for p in anno.get((sid, f), [])]
        for _ in range(50):
            x0 = int(rng.integers(0, w - CROP + 1))
            y0 = int(rng.integers(0, h - CROP + 1))
            if not any(x0 - 8 <= x < x0 + CROP + 8 and y0 - 8 <= y < y0 + CROP + 8
                       for x, y in every):
                break
        else:
            return None

    burst = np.stack([im[y0:y0 + CROP, x0:x0 + CROP] for im in imgs]).astype(np.float32) / 255.0
    points = [(x - x0, y - y0) for x, y in target
              if 0 <= x - x0 < CROP and 0 <= y - y0 < CROP]
    return {
        "burst": burst,
        "cls": int(positive),
        "points": np.array(points, np.float32).reshape(-1, 2),
        "seq_id": sid,
        "origin": (x0, y0),
    }


def build_crops(ds: dict, split: str, n: int, out_file: Path, seed: int = 42) -> None:
    """One crop per sequence, so negatives never overlap each other."""
    rng = np.random.default_rng(seed)
    samples = []
    for sid in rng.permutation(sorted(ds["seqs"][split])):
        if len(samples) == n:
            break
        s = crop_sample(ds, split, int(sid), rng, positive=len(samples) % 2 == 0)
        if s is not None:
            samples.append(s)

    points = np.full((len(samples), MAX_OBJECTS, 2), -1.0, np.float32)
    for i, s in enumerate(samples):
        k = min(len(s["points"]), MAX_OBJECTS)
        points[i, :k] = s["points"][:k] / (CROP - 1)

    out_file.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(
        out_file,
        bursts=np.stack([s["burst"] for s in samples]).astype(np.float16),
        cls=np.array([s["cls"] for s in samples], np.int64),
        points=points,
        seq_id=np.array([s["seq_id"] for s in samples]),
    )
    print(f"saved {len(samples)} crops to {out_file}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="/content/drive/MyDrive/DEBRISEYE/data/spotgeo")
    ap.add_argument("--n", type=int, default=1000)
    args = ap.parse_args()

    ds = prepare()
    motion_stats(ds)
    for split in ("train", "test"):
        build_crops(ds, split, args.n, Path(args.out) / f"crops_{split}.npz")