from __future__ import annotations

import math
from pathlib import Path

import torch
import torch.nn.functional as F
from torch import Tensor, nn
from torchvision.models import resnet18

FEAT_DIM, P_DROP = 512, 0.2


class CBAM(nn.Module):
    def __init__(self, c: int, reduction: int = 16) -> None:
        super().__init__()
        self.mlp = nn.Sequential(nn.Linear(c, c // reduction), nn.ReLU(), nn.Linear(c // reduction, c))
        self.spatial = nn.Conv2d(2, 1, 7, padding=3, bias=False)

    def forward(self, x: Tensor) -> tuple[Tensor, Tensor]:
        ca = torch.sigmoid(self.mlp(x.mean((2, 3))) + self.mlp(x.amax((2, 3))))
        x = x * ca[:, :, None, None]
        sa = torch.sigmoid(self.spatial(torch.cat([x.mean(1, True), x.amax(1, True)], 1)))
        return x * sa, sa


class DebrisNet(nn.Module):
    def __init__(self, in_channels: int = 2, coords: bool = True) -> None:
        super().__init__()
        net = resnet18(weights=None)
        extra = 2 if coords else 0
        net.conv1 = nn.Conv2d(in_channels + extra, 64, 7, 2, 3, bias=False)
        nn.init.kaiming_normal_(net.conv1.weight, mode="fan_out", nonlinearity="relu")
        net.layer4[0].conv1.stride = (1, 1)
        net.layer4[0].downsample[0].stride = (1, 1)
        self.stem = nn.Sequential(net.conv1, net.bn1, net.relu, net.maxpool)
        self.stages = nn.ModuleList([net.layer1, net.layer2, net.layer3, net.layer4])
        self.cbams = nn.ModuleList([CBAM(c) for c in (64, 128, 256, 512)])
        self.cls_head = nn.Linear(FEAT_DIM, 1)
        self.loc_head = nn.Linear(FEAT_DIM, 6)
        self.coords = coords
        ramp = torch.linspace(-1, 1, 128)
        yy, xx = torch.meshgrid(ramp, ramp, indexing="ij")
        self.register_buffer("grid", torch.stack([xx, yy])[None])

    def forward(self, x: Tensor, drop_mask: Tensor | None = None) -> tuple[Tensor, Tensor, Tensor]:
        if self.coords:
            x = torch.cat([x, self.grid.expand(x.shape[0], -1, -1, -1)], 1)
        z = self.stem(x)
        for stage, cbam in zip(self.stages, self.cbams):
            z, attn = cbam(stage(z))
        feat = z.mean((2, 3))
        if drop_mask is None and self.training:
            drop_mask = torch.bernoulli(torch.full_like(feat, 1 - P_DROP)) / (1 - P_DROP)
        if drop_mask is not None:
            feat = feat * drop_mask
        raw = self.loc_head(feat)
        loc = torch.cat([torch.sigmoid(raw[:, :4]), F.normalize(raw[:, 4:], dim=1)], 1)
        return self.cls_head(feat), loc, attn


def focal_loss(logit: Tensor, y: Tensor, alpha: float = 0.5, gamma: float = 2.0) -> Tensor:
    ce = F.binary_cross_entropy_with_logits(logit, y, reduction="none")
    alpha_t = alpha * y + (1 - alpha) * (1 - y)
    return (alpha_t * (1 - torch.exp(-ce)) ** gamma * ce).mean()


def localization_loss(pred: Tensor, labels: Tensor, cls: Tensor, beta: float = 0.02) -> Tensor:
    pos = cls > 0.5
    if not pos.any():
        return pred.sum() * 0
    p, g = pred[pos], labels[pos]

    def l1(target: Tensor) -> Tensor:
        return F.smooth_l1_loss(p[:, :4], target, reduction="none", beta=beta).mean(1)

    ends = torch.minimum(l1(g[:, :4]), l1(g[:, [2, 3, 0, 1]]))
    a = 2 * math.pi * g[:, 4]
    angle = F.smooth_l1_loss(p[:, 4:], torch.stack([a.sin(), a.cos()], 1), reduction="none").mean(1)
    return (ends + 0.1 * angle).mean()


def load_model(path: Path, device: str = "cpu") -> DebrisNet:
    from dataset import channels
    ckpt = torch.load(path, map_location=device, weights_only=False)
    model = DebrisNet(channels(ckpt["mode"]), ckpt["coords"])
    model.load_state_dict(ckpt["model"])
    return model.to(device).eval()