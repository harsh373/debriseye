"""Parity, memory and latency test against a real Uvicorn server (Linux only)."""
from __future__ import annotations

import importlib.util
import json
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from types import ModuleType
from unittest.mock import MagicMock

import numpy as np
import onnxruntime as ort

sys.dont_write_bytecode = True  # leave ml-training untouched
ROOT = Path(__file__).resolve().parents[1]
EXPORTS = ROOT / "exports"
URL = "http://127.0.0.1:8765"
TOL = 1e-5


def load(name: str, file: str) -> ModuleType:
    spec = importlib.util.spec_from_file_location(name, ROOT / "ml-training" / file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


for n in ("skimage", "skimage.feature", "skimage.transform"):
    sys.modules[n] = MagicMock()  # only the unused Radon baseline needs it
ref_pp = load("ref_pp", "physics_pipeline.py")
ref_cal = load("ref_cal", "calibration.py")
CAL = json.loads((EXPORTS / "calibration.json").read_text())

OPTIONS = ort.SessionOptions()  # same settings as the service
OPTIONS.intra_op_num_threads = 1
OPTIONS.inter_op_num_threads = 1
OPTIONS.enable_cpu_mem_arena = False
SESSION = ort.InferenceSession(str(EXPORTS / "debriseye.onnx"), OPTIONS,
                               providers=["CPUExecutionProvider"])


def reference(burst: np.ndarray) -> dict:
    x = ref_pp.build_model_input(burst)[0]
    feed = {"x": np.repeat(x[None], 20, 0), "drop_mask": ref_cal.make_masks(20)}
    logit, loc, _ = SESSION.run(["cls_logit", "loc_pred", "spatial_attn"], feed)
    p, var = ref_cal.summarize(logit.reshape(1, 20), CAL["T"])
    ends, theta = ref_cal.merge_loc(loc[None])
    return {"p_hat": p[0], "sigma2": var[0], "endpoints_px": ends[0] * 127,
            "theta_deg": theta[0] * 180, "triage": ref_cal.triage(p, var, CAL)[0]}


def call(path: str, body: bytes | None = None, content_type: str = "") -> dict:
    headers = {"Content-Type": content_type} if content_type else {}
    request = urllib.request.Request(URL + path, data=body, headers=headers)
    with urllib.request.urlopen(request, timeout=60) as response:
        return json.load(response)


def multipart(file: Path) -> tuple[bytes, str]:
    head = (f'--XX\r\nContent-Disposition: form-data; name="file"; '
            f'filename="{file.name}"\r\n\r\n').encode()
    return head + file.read_bytes() + b"\r\n--XX--\r\n", "multipart/form-data; boundary=XX"


def peak_mb(pid: int) -> float:
    status = Path(f"/proc/{pid}/status").read_text().splitlines()
    return next(int(l.split()[1]) for l in status if l.startswith("VmHWM")) / 1024


def wait_until_up(server: subprocess.Popen) -> None:
    for _ in range(100):
        assert server.poll() is None, "server exited during startup"
        try:
            assert call("/health")["model_loaded"]
            return
        except urllib.error.URLError:
            time.sleep(0.2)
    raise TimeoutError("server did not start")


def main() -> None:
    server = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "app:app", "--app-dir", str(ROOT / "ml_service"),
         "--port", "8765", "--workers", "1", "--log-level", "warning"])
    latencies, worst = [], 0.0
    try:
        wait_until_up(server)
        files = sorted((EXPORTS / "demo_presets").glob("*.npz"))
        assert files, "no presets found"
        for file in files:
            burst = np.load(file)["burst"].astype(np.float32)
            want = reference(burst)
            as_json = json.dumps({"burst": burst.tolist()}).encode()
            for body, content_type in ((as_json, "application/json"), multipart(file)):
                got = call("/infer", body, content_type)
                assert got["triage"] == want["triage"], file.name
                for key in ("p_hat", "sigma2", "endpoints_px", "theta_deg"):
                    diff = float(np.max(np.abs(np.asarray(got[key]) - want[key])))
                    worst = max(worst, diff)
                    assert diff < TOL, f"{file.name} {key}: {diff}"
                latencies.append(got["latency_ms"])
        try:
            call("/infer", json.dumps({"burst": [[0]]}).encode(), "application/json")
            raise AssertionError("bad shape was accepted")
        except urllib.error.HTTPError as error:
            assert error.code == 422
        rss = peak_mb(server.pid)
    finally:
        server.terminate()
        server.wait()
    print(f"parity PASS on {len(files)} presets (JSON + npz), worst diff {worst:.1e}")
    print(f"latency median {np.median(latencies):.0f} ms, max {max(latencies):.0f} ms")
    print(f"server peak RSS {rss:.0f} MB (limit 512)")
    assert rss < 512


if __name__ == "__main__":
    main()