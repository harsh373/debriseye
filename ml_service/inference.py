"""ONNX Runtime inference: the 8-step Phase 2 pipeline."""
from __future__ import annotations

import base64
import json
import os
import time
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort

from calibration import P_DROP, make_masks, merge_loc, summarize, triage
from physics_pipeline import TARGET_IDX, build_model_input

EXPORTS = Path(__file__).resolve().parents[1] / "exports"
RELIABILITY_WARNING = (
    "Experimental: the model was trained on synthetic data only. On real telescope "
    "imagery (ESA SpotGEO) most crops are flagged as streaks, so do not rely on "
    "these results for real observations."
)
cv2.setNumThreads(1)


def to_png(img: np.ndarray) -> str:
    ok, buf = cv2.imencode(".png", img)
    if not ok:
        raise RuntimeError("PNG encoding failed")
    return base64.b64encode(buf.tobytes()).decode("ascii")


def to_uint8(img: np.ndarray) -> np.ndarray:
    return (np.clip(img, 0.0, 1.0) * 255).round().astype(np.uint8)


def attention_overlay(frame: np.ndarray, attn: np.ndarray) -> np.ndarray:
    heat = cv2.resize(attn, frame.shape[::-1], interpolation=cv2.INTER_CUBIC)
    heat = (heat - heat.min()) / (heat.max() - heat.min() + 1e-8)
    color = cv2.applyColorMap(to_uint8(heat), cv2.COLORMAP_JET)
    base = cv2.cvtColor(to_uint8(frame), cv2.COLOR_GRAY2BGR)
    return cv2.addWeighted(base, 0.6, color, 0.4, 0)


class Predictor:
    def __init__(self) -> None:
        model = os.getenv("MODEL_PATH", str(EXPORTS / "debriseye.onnx"))
        calib = os.getenv("CALIBRATION_PATH", str(EXPORTS / "calibration.json"))
        self.cal = json.loads(Path(calib).read_text())
        if self.cal["p_drop"] != P_DROP:
            raise ValueError("calibration p_drop does not match the mask generator")
        self.k = self.cal["K"]
        self.masks = make_masks(self.k, self.cal["mask_seed"])

        options = ort.SessionOptions()
        options.intra_op_num_threads = 1
        options.inter_op_num_threads = 1
        options.enable_cpu_mem_arena = False
        self.session = ort.InferenceSession(model, options, providers=["CPUExecutionProvider"])

    def predict(self, burst: np.ndarray) -> dict:
        start = time.perf_counter()
        x, visuals = build_model_input(burst)
        feed = {"x": np.repeat(x[None], self.k, axis=0), "drop_mask": self.masks}
        logit, loc, attn = self.session.run(["cls_logit", "loc_pred", "spatial_attn"], feed)

        p_hat, sigma2 = summarize(logit.reshape(1, self.k), self.cal["T"])
        ends, theta = merge_loc(loc[None])
        decision = triage(p_hat, sigma2, self.cal)
        frame = burst[TARGET_IDX]

        result = {
            "p_hat": float(p_hat[0]),
            "sigma2": float(sigma2[0]),
            "triage": str(decision[0]),
            "endpoints_px": [float(v) for v in ends[0] * 127],
            "theta_deg": float(theta[0] * 180),
            "visuals": {
                "raw": to_png(to_uint8(frame)),
                "i_diff": to_png(to_uint8((x[0] + 1) / 2)),
                "line_enhance": to_png(to_uint8(visuals["enhanced"])),
                "attention": to_png(attention_overlay(frame, attn.mean(axis=0)[0])),
            },
            "reliability_warning": RELIABILITY_WARNING,
        }
        result["latency_ms"] = (time.perf_counter() - start) * 1000
        return result


if __name__ == "__main__":
    predictor = Predictor()
    for path in sorted((EXPORTS / "demo_presets").glob("*.npz")):
        r = predictor.predict(np.load(path)["burst"].astype(np.float32))
        print(f"{path.stem:16s} p={r['p_hat']:.4f} var={r['sigma2']:.2e} "
              f"{r['triage']:16s} {r['latency_ms']:.0f} ms")