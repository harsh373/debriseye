"""Checks the service preprocessing is bit-identical to the training one."""
import importlib.util
import sys
from pathlib import Path
from types import ModuleType
from unittest.mock import MagicMock

import numpy as np

sys.dont_write_bytecode = True  # leave ml-training untouched
ROOT = Path(__file__).resolve().parents[1]
SKIMAGE = ("skimage", "skimage.feature", "skimage.transform")


def load(name: str, path: Path) -> ModuleType:
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


for n in SKIMAGE:
    sys.modules[n] = MagicMock()  # the original imports skimage at the top
old = load("old", ROOT / "ml-training" / "physics_pipeline.py")
for n in SKIMAGE:
    sys.modules[n] = None  # the service copy must not need it
new = load("new", ROOT / "ml_service" / "physics_pipeline.py")

files = sorted((ROOT / "exports" / "demo_presets").glob("*.npz"))
assert files, "no presets found"
for f in files:
    burst = np.load(f)["burst"]
    a, b = old.build_model_input(burst)[0], new.build_model_input(burst)[0]
    assert np.array_equal(a, b), f.name
print(f"PASS: {len(files)} presets bit-identical")