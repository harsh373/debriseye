import math
import sys
import tempfile
from pathlib import Path

import numpy as np
import torch

from calibration import decode_angle, fit_temperature, make_masks
from dataset import iter_npz
from model import DebrisNet, localization_loss

torch.manual_seed(0)

# Loss: negatives are masked out
pred = torch.rand(4, 6, requires_grad=True)
localization_loss(pred, torch.rand(4, 5), torch.tensor([1., 0., 1., 0.])).backward()
assert pred.grad[[1, 3]].abs().sum() == 0 and pred.grad[[0, 2]].abs().sum() > 0

# Loss: swapped endpoints of a near-vertical streak cost nothing
label = torch.tensor([[0.500, 0.2, 0.501, 0.3, 0.999]])
a = 2 * math.pi * 0.999
swapped = torch.tensor([[0.501, 0.3, 0.500, 0.2, math.sin(a), math.cos(a)]])
assert localization_loss(swapped, label, torch.ones(1)) < 1e-6

# Angle round trip and wrap
theta = np.array([0.001, 0.25, 0.75, 0.999])
assert np.allclose(decode_angle(np.sin(2 * np.pi * theta), np.cos(2 * np.pi * theta)), theta)

# MC dropout: ones == none, BatchNorm untouched, batched == sequential
model = DebrisNet().eval()
x = torch.rand(1, 2, 128, 128)
masks = torch.from_numpy(make_masks(20))
stats = {k: v.clone() for k, v in model.named_buffers()}
with torch.inference_mode():
    assert torch.allclose(model(x)[0], model(x, torch.ones(1, 512))[0])
    batched = model(x.repeat(20, 1, 1, 1), masks)[0]
    seq = torch.cat([model(x, masks[i:i + 1])[0] for i in range(20)])
    assert torch.allclose(batched, seq, atol=1e-4) and batched.std() > 0
    assert model(x)[2].shape == (1, 1, 8, 8)
assert all(torch.equal(v, stats[k]) for k, v in model.named_buffers())

# Temperature recovery on synthetic logits with true T=2
rng = np.random.default_rng(0)
z = rng.normal(0, 4, 20000)
y = (rng.random(20000) < 1 / (1 + np.exp(-z / 2))).astype(float)
assert abs(fit_temperature(z[:, None], y) - 2) < 0.15

# NPZ streaming equals np.load
with tempfile.TemporaryDirectory() as d:
    arr = rng.random((11, 5, 8, 8)).astype(np.float16)
    p = Path(d) / "t.npz"
    np.savez_compressed(p, bursts=arr)
    assert np.array_equal(np.concatenate(list(iter_npz(p, chunk=4))), arr)

assert "skimage" not in sys.modules, "run patch_lazy_skimage.py first"
print("All Phase 2 tests passed.")