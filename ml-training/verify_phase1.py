"""Visual and numeric sanity check for Phase 1."""
import time
from pathlib import Path

import cv2
import matplotlib.pyplot as plt
import numpy as np

import spotgeo_loader as sg
from physics_pipeline import (TARGET_IDX, line_enhance, radon_enhance,
                              robust_sigma, suppress_background)
from synthetic_leo import make_burst

OUT = Path("/content/drive/MyDrive/DEBRISEYE/plots/phase1_sanity_check.png")


def check_geometry() -> None:
    img = np.random.default_rng(0).normal(0, 0.02, (128, 128)).astype(np.float32)
    cv2.line(img, (84, 30), (96, 30), 0.2)
    out = line_enhance(img)
    y, x = np.unravel_index(out.argmax(), out.shape)
    print(f"geometry: expected (90, 30), got ({x}, {y})")


def timed(fn, arg, repeats: int = 20):
    fn(arg)  # warm up
    start = time.perf_counter()
    for _ in range(repeats):
        out = fn(arg)
    return out, (time.perf_counter() - start) / repeats * 1000


def peak_z(img: np.ndarray, pts: np.ndarray) -> float:
    z = (img - np.median(img)) / robust_sigma(img)
    vals = [z[max(y - 1, 0):y + 2, max(x - 1, 0):x + 2].max()
            for x, y in np.clip(np.rint(pts), 0, 127).astype(int)]
    return float(np.mean(vals))


def main() -> None:
    if not Path("/content/drive/MyDrive").exists():
        raise SystemExit("Mount Google Drive first")
    check_geometry()

    ds = sg.prepare()
    sg.motion_stats(ds)

    rng = np.random.default_rng(7)
    real = None
    for sid in rng.permutation(sorted(ds["seqs"]["train"])):
        real = sg.crop_sample(ds, "train", int(sid), rng, positive=True)
        if real is not None and len(real["points"]):
            break

    debris = make_burst(np.random.default_rng(1), "debris", snr=1.8)
    cosmic = make_burst(np.random.default_rng(2), "cosmic")

    ends = debris["label"][:4].reshape(2, 2) * 127
    along = ends[0] + np.linspace(0, 1, 9)[:, None] * (ends[1] - ends[0])

    rows = [
        ("Synthetic SNR 1.8", debris["burst"], ends, along),
        ("Cosmic-ray trap", cosmic["burst"], None, None),
        (f"SpotGEO seq {real['seq_id']}", real["burst"], real["points"], real["points"]),
    ]

    fig, axes = plt.subplots(3, 5, figsize=(22, 13))
    for r, (name, burst, gt, probe) in enumerate(rows):
        i_diff, t1 = timed(suppress_background, burst)
        line, t2 = timed(line_enhance, i_diff)
        (sino, recon, peaks), t3 = timed(radon_enhance, i_diff)
        print(f"{name}: module1={t1:.2f} ms  short-line={t2:.1f} ms  radon={t3:.1f} ms")
        if probe is not None:
            print(f"  target peak z: raw={peak_z(burst[TARGET_IDX], probe):.1f}  "
                  f"after module1={peak_z(i_diff, probe):.1f}")

        lim = 4 * robust_sigma(i_diff)
        axes[r, 0].imshow(burst[TARGET_IDX], cmap="gray",
                          vmax=np.percentile(burst[TARGET_IDX], 99.5))
        axes[r, 1].imshow(i_diff, cmap="gray", vmin=-lim, vmax=lim)
        axes[r, 2].imshow(sino, cmap="magma", aspect="auto")
        if len(peaks):
            axes[r, 2].plot(peaks[0, 1], peaks[0, 0], "c+", ms=14, mew=2)
        axes[r, 3].imshow(recon, cmap="inferno")
        axes[r, 4].imshow(line, cmap="inferno", vmin=0, vmax=max(line.max(), 0.3))

        for ax in axes[r, 3:]:
            if r == 0:
                ax.plot(gt[:, 0], gt[:, 1], "co", mfc="none", ms=12)
            elif gt is not None:
                ax.plot(gt[:, 0], gt[:, 1], "co", mfc="none", ms=14)

        titles = ("raw I_t", "I_diff", "sinogram", "radon (baseline)", "short-line")
        for c, title in enumerate(titles):
            axes[r, c].set_title(f"{name}: {title}", fontsize=9)

    OUT.parent.mkdir(parents=True, exist_ok=True)
    fig.tight_layout()
    fig.savefig(OUT, dpi=130)
    plt.show()
    print(f"saved {OUT}")


if __name__ == "__main__":
    main()