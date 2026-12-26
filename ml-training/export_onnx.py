from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import numpy as np
import onnxruntime as ort
import torch

from calibration import K, make_masks
from dataset import CKPT, EXPORTS, FeatureDataset
from model import load_model

CHILD = r'''
import json, sys, time
sys.path.insert(0, sys.argv[2])
import numpy as np, onnxruntime as ort
import physics_pipeline as pp
from calibration import make_masks
so = ort.SessionOptions()
so.intra_op_num_threads = 1
so.enable_cpu_mem_arena = False
sess = ort.InferenceSession(sys.argv[1], so, providers=["CPUExecutionProvider"])
burst = np.random.default_rng(0).random((5, 128, 128)).astype(np.float32)
x = pp.build_model_input(burst)[0]
feed = {"x": np.repeat(x[None], 20, 0).astype(np.float32), "drop_mask": make_masks(20)}
times = []
for _ in range(8):
    t = time.perf_counter(); sess.run(None, feed); times.append((time.perf_counter() - t) * 1000)
peak = next(int(l.split()[1]) for l in open("/proc/self/status") if l.startswith("VmHWM"))
assert "torch" not in sys.modules and "skimage" not in sys.modules
print(json.dumps({"cpu_k20_ms": float(np.median(times[2:])), "peak_rss_mb": peak / 1024}))
'''


def main() -> None:
    model = load_model(CKPT / "short_line" / "best.pt", "cpu")
    EXPORTS.mkdir(parents=True, exist_ok=True)
    path = EXPORTS / "debriseye.onnx"
    names = ["x", "drop_mask", "cls_logit", "loc_pred", "spatial_attn"]
    kwargs = dict(input_names=names[:2], output_names=names[2:], opset_version=17,
                  dynamic_axes={n: {0: "batch"} for n in names})
    args = (torch.zeros(2, 2, 128, 128), torch.ones(2, 512))
    try:
        torch.onnx.export(model, args, str(path), dynamo=False, **kwargs)
    except TypeError:  # older torch without the dynamo argument
        torch.onnx.export(model, args, str(path), **kwargs)

    sess = ort.InferenceSession(str(path), providers=["CPUExecutionProvider"])
    feats = FeatureDataset("test", "short_line").features
    worst = 0.0
    for b in (1, K):
        x = np.array(feats[:b], np.float32)
        mask = make_masks(K)[:b]
        with torch.inference_mode():
            ref = model(torch.from_numpy(x), torch.from_numpy(mask))
        got = sess.run(None, {"x": x, "drop_mask": mask})
        worst = max(worst, *(float(np.abs(r.numpy() - g).max()) for r, g in zip(ref, got)))
    assert worst < 1e-4, f"parity failed: {worst}"

    here = str(Path(__file__).resolve().parent)
    child = subprocess.run([sys.executable, "-c", CHILD, str(path), here],
                           capture_output=True, text=True, check=True)
    stats = {"max_abs_diff": worst, "onnx_mb": path.stat().st_size / 2**20,
             **json.loads(child.stdout.strip().splitlines()[-1])}
    assert stats["peak_rss_mb"] < 512
    (EXPORTS / "onnx_report.json").write_text(json.dumps(stats, indent=2))
    print(stats)


if __name__ == "__main__":
    main()