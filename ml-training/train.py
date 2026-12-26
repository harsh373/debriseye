from __future__ import annotations

import argparse
import json
import os
import random

import numpy as np
import torch
from torch.utils.data import DataLoader

from dataset import CKPT, MODES, FeatureDataset, channels
from model import DebrisNet, focal_loss, localization_loss

LOC_WEIGHT = 5.0


def run_epoch(model, loader, device, opt=None, scaler=None) -> float:
    model.train(opt is not None)
    total, n = 0.0, 0
    for x, cls, lab in loader:
        x, cls, lab = x.to(device), cls.to(device), lab.to(device)
        with torch.set_grad_enabled(opt is not None):
            with torch.amp.autocast("cuda", enabled=device == "cuda"):
                logit, loc, _ = model(x)
            loss = (focal_loss(logit.float().squeeze(1), cls)
                    + LOC_WEIGHT * localization_loss(loc.float(), lab, cls))
        if opt is not None:
            opt.zero_grad(set_to_none=True)
            scaler.scale(loss).backward()
            scaler.unscale_(opt)
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            scaler.step(opt)
            scaler.update()
        total, n = total + loss.item() * len(x), n + len(x)
    return total / n


def save(state: dict, path) -> None:
    tmp = path.with_suffix(".tmp")
    torch.save(state, tmp)
    os.replace(tmp, path)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", choices=MODES, default="short_line")
    ap.add_argument("--epochs", type=int, default=30)
    ap.add_argument("--batch", type=int, default=128)
    ap.add_argument("--run-name")
    ap.add_argument("--resume", action="store_true")
    ap.add_argument("--no-coords", action="store_true")
    a = ap.parse_args()
    random.seed(0)
    np.random.seed(0)
    torch.manual_seed(0)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    out = CKPT / (a.run_name or a.mode)
    out.mkdir(parents=True, exist_ok=True)

    loaders = {s: DataLoader(FeatureDataset(s, a.mode), a.batch, shuffle=s == "train",
                             num_workers=2, pin_memory=True) for s in ("train", "val")}
    model = DebrisNet(channels(a.mode), not a.no_coords).to(device)
    opt = torch.optim.AdamW(model.parameters(), lr=1e-3, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, a.epochs)
    scaler = torch.amp.GradScaler("cuda", enabled=device == "cuda")
    start, best, history = 0, float("inf"), []

    if a.resume and (out / "latest.pt").exists():
        c = torch.load(out / "latest.pt", map_location=device, weights_only=False)
        assert (c["mode"], c["epochs"], c["coords"]) == (a.mode, a.epochs, not a.no_coords), \
            "resume with the same --mode, --epochs and --no-coords"
        model.load_state_dict(c["model"])
        opt.load_state_dict(c["optimizer"])
        sched.load_state_dict(c["scheduler"])
        scaler.load_state_dict(c["scaler"])
        start, best, history = c["epoch"] + 1, c["best_val_metric"], c["history"]

    for epoch in range(start, a.epochs):
        tr = run_epoch(model, loaders["train"], device, opt, scaler)
        va = run_epoch(model, loaders["val"], device)
        sched.step()
        history.append({"epoch": epoch, "train_loss": tr, "val_loss": va})
        improved, best = va < best, min(best, va)
        state = {"model": model.state_dict(), "optimizer": opt.state_dict(),
                 "scheduler": sched.state_dict(), "scaler": scaler.state_dict(),
                 "epoch": epoch, "epochs": a.epochs, "best_val_metric": best,
                 "mode": a.mode, "coords": not a.no_coords, "history": history}
        if improved:
            save(state, out / "best.pt")
        save(state, out / "latest.pt")
        (out / "history.json").write_text(json.dumps(history, indent=2))
        print(f"epoch {epoch + 1}/{a.epochs} train {tr:.4f} val {va:.4f}{' *' if improved else ''}")


if __name__ == "__main__":
    main()