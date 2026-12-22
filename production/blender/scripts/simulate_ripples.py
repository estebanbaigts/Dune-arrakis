"""
Wind ripples, simulated instead of drawn.

Grains hop downwind (the higher they start, the farther they land), roll down
the hollows, and slide as soon as the slope is steeper than loose sand can
stand (after Nishimori and Ouchi, 1993). Crests that merge in a Y, stop or
drift apart come out of the wind itself.

The tile repeats seamlessly: 51 ripples, 8.5 cm apart, wind towards +X.

    python production/blender/scripts/simulate_ripples.py [--web DIR]

Writes production/blender/textures/terrain/ripples_height.png (16 bits, for
Blender) and, with --web, DIR/ripples.webp (8 bits, lossless, for the site).
"""
import argparse
import json
from pathlib import Path

import numba as nb
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom

ROOT = Path(__file__).resolve().parents[1]
WAVELENGTH = 0.085      # metres, as in the sand material
HEIGHT = 0.0064         # metres, hollow to crest


@nb.njit(parallel=True, fastmath=True)
def hop(h, out, moved, reach, lift, amount, creep_x, creep_y, gust):
    n, m = h.shape
    for i in nb.prange(n):
        for j in range(m):
            moved[i, j] = 0.0
        for j in range(m):
            facing = 0.5 * (h[i, (j + 1) % m] - h[i, j - 1])
            e = amount * (1.0 + 2.2 * facing) if facing > -0.45 else 0.0    # the lee side is sheltered
            e = max(e, 0.0)
            x = j + max(reach + lift * h[i, j] + gust[i, j], 0.0)
            k = int(np.floor(x))
            f = x - k
            moved[i, j] -= e
            moved[i, k % m] += e * (1.0 - f)
            moved[i, (k + 1) % m] += e * f
    for i in nb.prange(n):
        up, dn = (i - 1) % n, (i + 1) % n
        for j in range(m):
            l, r = (j - 1) % m, (j + 1) % m
            c = h[i, j]
            out[i, j] = (c + moved[i, j] + creep_x * (0.5 * (h[i, l] + h[i, r]) - c)
                         + creep_y * (0.5 * (h[up, j] + h[dn, j]) - c))


@nb.njit(parallel=True, fastmath=True)
def slide(h, out, steepest):
    n, m = h.shape
    for i in nb.prange(n):
        for j in range(m):
            d = 0.0
            for a, b in ((0, 1), (0, -1), (1, 0), (-1, 0)):
                s = h[i, j] - h[(i + a) % n, (j + b) % m]
                if s > steepest:
                    d -= 0.22 * (s - steepest)
                elif s < -steepest:
                    d += 0.22 * (-s - steepest)
            out[i, j] = h[i, j] + d


def waves(rng, n, shortest, longest):
    """Smooth periodic noise, unit deviation, wavelengths between two bounds (cells)."""
    f = np.hypot(np.fft.fftfreq(n)[:, None], np.fft.rfftfreq(n)[None])
    keep = (f > 1 / longest) & (f < 1 / shortest)
    s = np.fft.irfft2(np.fft.rfft2(rng.standard_normal((n, n))) * keep / np.maximum(f, 1e-6) ** 1.2, s=(n, n))
    return s / s.std()


def simulate(n=1280, ripples=51, steps=420, seed=11, wander=0.55, disorder=0.9):
    rng = np.random.default_rng(seed)
    spacing = n / ripples
    x = np.arange(n)[None] / spacing
    phase = x + wander * waves(rng, n, 200, 700) + 0.16 * waves(rng, n, 60, 200)
    h = (0.9 * np.sin(2 * np.pi * phase) + disorder * waves(rng, n, 14, 60)).astype(np.float32)
    out, moved = np.empty_like(h), np.empty_like(h)
    for _ in range(steps):
        gust = (rng.random((n, n), dtype=np.float32) - 0.5) * 1.5
        hop(h, out, moved, 7.0, 1.25, 0.10, 0.22, 0.34, gust)
        slide(out, h, 0.62)
    return h - h.mean()


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--web", type=Path)
    p.add_argument("--seed", type=int, default=11)
    p.add_argument("--steps", type=int, default=420)
    p.add_argument("--wander", type=float, default=0.55)
    p.add_argument("--disorder", type=float, default=0.9)
    p.add_argument("--out", type=Path, default=ROOT / "textures" / "terrain" / "ripples_height.png")
    a = p.parse_args()
    h = simulate(steps=a.steps, seed=a.seed, wander=a.wander, disorder=a.disorder)
    h = gaussian_filter(h, 0.9, mode="wrap")
    h = zoom(np.pad(h, 8, mode="wrap"), 1024 / 1280, order=3, grid_mode=True, mode="nearest")
    c = (h.shape[0] - 1024) // 2
    h = h[c:c + 1024, c:c + 1024]
    lo, hi = np.percentile(h, 0.05), np.percentile(h, 99.95)
    u = np.clip((h - lo) / (hi - lo), 0, 1)
    a.out.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray((u * 65535).astype(np.uint16)).save(a.out)
    # share of the full range between hollow and crest, to give the relief its real height
    typical = float(np.percentile(u, 95) - np.percentile(u, 5))
    tile, metres = 51 * WAVELENGTH, HEIGHT / typical
    # mean slope across and along the crests: from afar, where a ripple is
    # smaller than a pixel, this is all that is left of it
    slope = [float(np.sqrt(np.mean(((np.roll(u, -1, k) - np.roll(u, 1, k)) * metres * 1024 / (2 * tile)) ** 2))) for k in (1, 0)]
    meta = {"tile_m": round(tile, 4), "wavelength_m": WAVELENGTH, "range_m": round(metres, 5), "wind": "+X",
            "slope": [round(s, 3) for s in slope]}
    a.out.with_suffix(".json").write_text(json.dumps(meta, indent=1))
    if a.web:
        a.web.mkdir(parents=True, exist_ok=True)
        Image.fromarray((u * 255 + 0.5).astype(np.uint8)).save(a.web / "ripples.webp", lossless=True, quality=100, method=6)
        (a.web / "ripples.json").write_text(json.dumps(meta))
    print("WROTE", a.out, meta)


if __name__ == "__main__":
    main()
