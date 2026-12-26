"""Compares the deployed service with local inference and times each request."""
import json
import time
import urllib.request

import numpy as np

from inference import EXPORTS, Predictor

URL = "https://debriseye-ml.onrender.com"


def call(path: str, body: bytes | None = None) -> dict:
    request = urllib.request.Request(
        URL + path, data=body, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=180) as response:
        return json.load(response)


start = time.perf_counter()
print("model loaded:", call("/health")["model_loaded"],
      f"({time.perf_counter() - start:.1f} s to respond)")

local, worst = Predictor(), 0.0
for file in sorted((EXPORTS / "demo_presets").glob("*.npz")):
    burst = np.load(file)["burst"].astype(np.float32)
    want = local.predict(burst)
    start = time.perf_counter()
    got = call("/infer", json.dumps({"burst": burst.tolist()}).encode())
    total = time.perf_counter() - start
    diff = max(float(np.max(np.abs(np.subtract(got[k], want[k]))))
               for k in ("p_hat", "sigma2", "endpoints_px", "theta_deg"))
    worst = max(worst, diff)
    print(f"{file.stem:16s} triage_match={got['triage'] == want['triage']} "
          f"diff={diff:.1e} server={got['latency_ms']:.0f} ms total={total:.1f} s")
print(f"worst diff: {worst:.1e}")