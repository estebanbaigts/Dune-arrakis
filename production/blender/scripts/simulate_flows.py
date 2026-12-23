"""
Sand that ran down a slope.

A slip face stands as steep as dry sand can. When the wind adds more, the sand
gives way: a scar opens, a tongue runs down between two small banks and stops
in a rounded toe. The next one covers part of it, the wind wears the old ones
away. This tile is a few dozen of those avalanches one after the other.

The tile repeats seamlessly: 8 m along the dune, 14 m down the slope (rows go
downhill).

    python production/blender/scripts/simulate_flows.py [--web DIR]

Writes production/blender/textures/terrain/flows_height.png (16 bits) and, with
--web, DIR/flows.webp (lossless, eleven bits: the high ones in red, the low byte in green).
"""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

ROOT = Path(__file__).resolve().parents[1]
ACROSS, DOWN = 8.0, 14.0     # metres
N = 1024


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def noise(rng, shape, cells):
    """Periodic noise, 0 on average, about 1 at most. cells: how many bumps down the tile and across it."""
    n, m = shape
    fy, fx = np.fft.fftfreq(n) * n, np.fft.rfftfreq(m) * m
    f = np.hypot(fy[:, None] / cells[0], fx[None] / cells[1])
    s = np.fft.irfft2(np.fft.rfft2(rng.standard_normal(shape)) * np.exp(-(f ** 2) * 1.4) * (f > 0), s=shape)
    return s / np.abs(s).max()


def wavy(rng, s, bumps):
    """A line that wanders smoothly, -1..1."""
    return sum(rng.uniform(-1, 1) / (1 + 0.35 * k) * np.sin(2 * np.pi * (s * k + rng.uniform())) for k in np.arange(1, bumps) * rng.uniform(0.8, 1.2)) * 0.5


def avalanche(h, rng, size):
    """One tongue of sand over what is there. size: 0 a trickle .. 1 a slab that gives way."""
    length = 1.4 + 8.0 * size ** 0.9 * rng.uniform(0.7, 1.15)
    wide = (0.045 + 0.19 * size) * rng.uniform(0.6, 1.4)
    x0, y0 = rng.uniform(0, ACROSS), rng.uniform(0, DOWN)
    cx, cy = ACROSS / N, DOWN / N
    room = 3.6 * wide + 0.35
    ny, nx = int((length + 0.7) / cy) + 2, int(2 * room / cx) + 2
    iy, ix = int(y0 / cy), int((x0 - room) / cx)
    y = (np.arange(ny) + iy) * cy - y0 - 0.25
    x = (np.arange(nx) + ix) * cx - x0
    s = y / length
    # its way down: it leans a little, drawn to the hollows
    sway = sum(rng.uniform(-1, 1) * a * np.sin(2 * np.pi * (s * k + rng.uniform())) for k, a in ((0.45, 0.13), (1.1, 0.045), (2.6, 0.013)))
    middle = (sway + rng.uniform(-0.05, 0.05) * y / 2) * min(length, 5) / 2.4
    # a round scar, a neck, then the sand spreads out and stops in a lobe
    w = wide * (0.62 + 0.75 * np.exp(-((s - 0.02) / 0.085) ** 2) + 0.95 * smooth(s, 0.22, 0.88))
    w *= 1 + 0.17 * wavy(rng, s, 9)
    top = np.sqrt(np.clip(1 - (np.clip(-s, 0, None) * length / (0.8 * wide)) ** 2, 0, 1))
    blunt = rng.uniform(0.10, 0.30)                        # some stop short, others die out in a point
    end = np.sqrt(np.clip(1 - (np.clip(s - 1 + blunt, 0, None) / blunt) ** 2, 0, 1)) ** rng.uniform(0.8, 1.5)
    w = w * np.minimum(top, end)
    u = (x[None] - middle[:, None]) / np.maximum(w[:, None], 1e-4)
    a = np.abs(u)
    # its edge is sharp where it cut into the slope, and fades where the sand spread out
    soft = ((0.011 + 0.030 * smooth(s, 0.35, 1.0) * (1 + 0.8 * wavy(rng, s, 6))) / np.maximum(w, 0.012))[:, None]
    inside = (1 - smooth(a, 1 - 1.4 * soft, 1 + 1.6 * soft)) * smooth(w, 0.006, 0.030)[:, None]
    # what it took above, what it left below, millimetres of sand
    thick = (0.006 + 0.021 * size) * rng.uniform(0.8, 1.25)
    level = -1.05 * thick * (1 - smooth(s, 0.10, 0.42)) + 1.15 * thick * smooth(s, 0.30, 0.86)
    banks = 0.42 * thick * np.exp(-((a - 0.90) / 0.13) ** 2) * (smooth(s, 0.06, 0.2) * (1 - smooth(s, 0.80, 0.97)))[:, None]
    round_ = level[:, None] * np.where(level[:, None] > 0, 1 - 0.55 * a ** 2.6, 1 - 0.25 * a ** 2)
    lines = np.interp(u.ravel(), np.linspace(-1.4, 1.4, 34), rng.uniform(-1, 1, 34)).reshape(u.shape)
    wrinkles = np.sin(2 * np.pi * (s[:, None] * length / 0.11 + 1.3 * a ** 2)) * np.exp(-(((s - 0.88) / 0.06) ** 2))[:, None]
    shape = round_ + banks + 0.075 * thick * lines + 0.05 * thick * wrinkles
    rows, cols = np.ix_((np.arange(ny) + iy) % N, (np.arange(nx) + ix) % N)
    old = h[rows, cols]
    # the sand that runs levels what it runs over
    under = gaussian_filter(old, (0.30 / cy, 0.8 * wide / cx), mode="nearest")
    h[rows, cols] = old + (under + shape - old) * inside


def breeze(rng):
    """What a side wind draws on a slope that has not moved for a while: faint ripples, here and there."""
    y, x = np.mgrid[0:N, 0:N] / N
    phase = 128 * y + 1.5 * noise(rng, (N, N), (4, 3)) + 0.55 * noise(rng, (N, N), (26, 12))
    where = smooth(noise(rng, (N, N), (5, 5)), -0.10, 0.35)
    return 0.0021 * where * (np.sin(2 * np.pi * phase) + 0.35 * np.sin(4 * np.pi * phase + 0.9)) * (0.6 + 0.5 * noise(rng, (N, N), (40, 22)))


def simulate(seed=5, many=210):
    rng = np.random.default_rng(seed)
    h = 0.010 * noise(rng, (N, N), (3, 9)) + 0.004 * noise(rng, (N, N), (9, 34))
    sizes = np.sort(rng.uniform(0, 1, many) ** 2.1)[::-1]
    order = np.concatenate([rng.permutation(many - 30), np.arange(many - 30, many)])      # the smallest trickles come last
    for k, i in enumerate(order):
        avalanche(h, rng, sizes[i])
        if k % 12 == 11:
            # the wind wears the old ones and sows a few grains on them
            h[:] = gaussian_filter(h, (1.1, 1.5), mode="wrap") + 0.0005 * noise(rng, (N, N), (190, 220))
        if k in (many // 3, 3 * many // 5):
            h += breeze(rng)
    h = gaussian_filter(h, (0.6, 0.7), mode="wrap")
    return h - gaussian_filter(h, (160, 160), mode="wrap")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--web", type=Path)
    p.add_argument("--seed", type=int, default=5)
    p.add_argument("--many", type=int, default=210)
    p.add_argument("--out", type=Path, default=ROOT / "textures" / "terrain" / "flows_height.png")
    p.add_argument("--look", type=Path, help="a picture of it under a low sun, to judge it")
    a = p.parse_args()
    h = simulate(a.seed, a.many)
    lo, hi = float(h.min()), float(h.max())
    u = (h - lo) / (hi - lo)
    a.out.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray((u * 65535 + 0.5).astype(np.uint16)).save(a.out)
    slope = [float(np.sqrt(np.mean(((np.roll(h, -1, k) - np.roll(h, 1, k)) / (2 * c)) ** 2))) for k, c in ((1, ACROSS / N), (0, DOWN / N))]
    meta = {"across_m": ACROSS, "down_m": DOWN, "range_m": round(hi - lo, 5), "slope": [round(s, 3) for s in slope]}
    a.out.with_suffix(".json").write_text(json.dumps(meta, indent=1))
    if a.web:
        # eleven bits are enough: a sixteenth of a millimetre, and the site smooths them; the bends of the slope are left out
        q = (u * 2047 + 0.5).astype(np.uint16)
        Image.fromarray(np.dstack([q >> 8, q & 255, np.zeros_like(q)]).astype(np.uint8)).save(a.web / "flows.webp", lossless=True, quality=100, method=6)
        (a.web / "flows.json").write_text(json.dumps(meta))
    if a.look:
        gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * ACROSS / N)
        gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * DOWN / N)
        n = np.dstack([-gx, -gy, np.ones_like(h)])
        n /= np.linalg.norm(n, axis=2, keepdims=True)
        sun = np.array([0.8, -0.25, 0.42]); sun /= np.linalg.norm(sun)
        lit = np.clip(n @ sun, 0, 1) * 0.9 + 0.12
        im = Image.fromarray((np.clip(lit[..., None] * np.array([1.0, 0.8, 0.6]) * 1.25, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8))
        im.resize((800, 1400)).save(a.look)
    print("WROTE", a.out, meta)


if __name__ == "__main__":
    main()
