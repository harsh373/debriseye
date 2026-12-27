"""Convert Phase 2 exports into static JSON for the Node backend.

Run:  python3 backend/scripts/convert_presets.py
Reads  exports/{benchmarks,calibration}.json and exports/demo_presets/*.npz
Writes backend/data/{benchmarks,calibration}.json and backend/data/presets/*.json
"""
import json
import shutil
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "exports"
OUT = ROOT / "backend" / "data"
PRESETS_OUT = OUT / "presets"

PX = 127           # synthetic_leo.py: label coords = pixel / (SIZE - 1)
TARGET_FRAME = 2   # physics_pipeline.TARGET_IDX
MAX_PAYLOAD = 3 * 1024 * 1024  # ml_service MAX_BYTES is 4 MiB
CATEGORY_ORDER = ["synthetic_debris", "cosmic_ray_trap", "starfield", "real_spotgeo"]


def describe(stem: str, z) -> dict:
    if stem.startswith("debris_snr"):
        return {
            "name": f"Debris · SNR {stem.removeprefix('debris_snr')}",
            "category": "synthetic_debris",
            "description": f"Synthetic LEO streak, measured SNR {float(z['snr']):.2f}.",
        }
    if stem.startswith("cosmic"):
        return {
            "name": f"Cosmic-ray trap #{stem.split('_')[1]}",
            "category": "cosmic_ray_trap",
            "description": "No debris present: cosmic-ray hits only.",
        }
    if stem == "starfield":
        return {
            "name": "Dense starfield",
            "category": "starfield",
            "description": "No debris present: static stars only.",
        }
    if stem.startswith("spotgeo"):
        return {
            "name": f"SpotGEO crop #{stem.split('_')[1]}",
            "category": "real_spotgeo",
            "description": (
                f"Real ESA SpotGEO crop (dataset index {int(z['index'])}). No ground truth in "
                "this preset; the model was trained on synthetic data only."
            ),
        }
    raise ValueError(f"unrecognised preset: {stem}")


def ground_truth(z) -> dict | None:
    if "label" not in z.files:
        return None  # real SpotGEO crops carry no label
    if int(z["cls"]) == 0:
        return {"has_debris": False, "endpoints_px": None, "theta_deg": None}
    label = z["label"].astype(np.float64)
    ends = [round(float(v) * PX, 2) for v in label[:4]]
    theta = round(float(label[4]) * 180, 2)
    x1, y1, x2, y2 = ends
    derived = (np.degrees(np.arctan2(y2 - y1, x2 - x1)) + 90) % 180
    diff = (derived - theta + 90) % 180 - 90
    assert abs(diff) < 1.0, f"theta convention mismatch: {derived:.2f} vs {theta:.2f}"
    return {"has_debris": True, "endpoints_px": ends, "theta_deg": theta}


def main() -> None:
    PRESETS_OUT.mkdir(parents=True, exist_ok=True)
    for name in ("benchmarks.json", "calibration.json"):
        shutil.copy(SRC / name, OUT / name)

    items = []
    for path in sorted((SRC / "demo_presets").glob("*.npz")):
        with np.load(path, allow_pickle=False) as z:
            burst = z["burst"].astype(np.float64)
            assert burst.shape == (5, 128, 128) and np.isfinite(burst).all(), path.name
            info = describe(path.stem, z)
            is_debris = "cls" in z.files and int(z["cls"]) == 1
            meta = {
                "id": path.stem.replace(".", "_"),
                **info,
                "snr": round(float(z["snr"]), 2) if is_debris else None,
                "target_frame": TARGET_FRAME,
                "ground_truth": ground_truth(z),
            }
        burst = np.clip(np.round(burst, 4), 0.0, 1.0)
        items.append((CATEGORY_ORDER.index(meta["category"]), path.stem, meta, burst))

    metas = []
    for _, _, meta, burst in sorted(items, key=lambda t: t[:2]):
        text = json.dumps({**meta, "payload": {"burst": burst.tolist()}}, separators=(",", ":"))
        size = len(text.encode())
        assert size < MAX_PAYLOAD, f"{meta['id']} too large: {size} bytes"
        (PRESETS_OUT / f"{meta['id']}.json").write_text(text)
        metas.append(meta)
        print(f"{meta['id']:<16} {size / 1024:6.0f} KB  {meta['category']:<17} gt={meta['ground_truth']}")

    (PRESETS_OUT / "index.json").write_text(json.dumps(metas, indent=2))
    print(f"\nWrote {len(metas)} presets + benchmarks.json + calibration.json to {OUT}")


if __name__ == "__main__":
    main()