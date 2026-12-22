"""The skin of the sandstone, for what is too small to be sculpted.

A square of bare rock, 6 m wide, that repeats without a seam: thin laminae
etched by the sand, a few of them slanted, pits, grains, scales that came off.
As for the stones themselves (lib/rock.py) the relief is not drawn: hard and
soft laminae are laid down, then what sticks out wears faster than what is
sheltered, until the face has retreated by a few centimetres.

    python production/blender/scripts/simulate_rock_face.py [--web DIR]

Writes production/blender/textures/rock/sandstone_height.png (16 bits, for
Blender) and, with --web, DIR/sandstone.webp (8 bits, for the site).
"""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

ROOT = Path(__file__).resolve().parents[1]
SIZE = 6.0              # metres
N = 1024


def waves(rng, shortest, longest, stretch=1.0, power=1.3):
    """Smooth periodic noise, unit deviation; wavelengths in metres, `stretch` times longer across."""
    fy = np.fft.fftfreq(N, SIZE / N)[:, None]
    fx = np.fft.rfftfreq(N, SIZE / N)[None] * stretch
    f = np.hypot(fx, fy)
    keep = (f > 1 / longest) & (f < 1 / shortest)
    s = np.fft.irfft2(np.fft.rfft2(rng.standard_normal((N, N))) * keep / np.maximum(f, 1e-6) ** power, s=(N, N))
    return s / s.std()


def laminae(rng, at, thinnest, thickest):
    """Hardness along a coordinate in metres, periodic over SIZE."""
    edges = [0.0]
    while edges[-1] < SIZE:
        edges.append(edges[-1] + rng.uniform(thinnest, thickest) * (1 if rng.random() < 0.8 else 2.2))
    edges = np.array(edges) * SIZE / edges[-1]
    hard = rng.uniform(0.3, 1.0, len(edges) - 1)
    hard[rng.random(len(hard)) < 0.16] *= 0.35            # a few soft ones: they become grooves
    z = (np.arange(4096) + 0.5) * SIZE / 4096
    line = gaussian_filter(hard[np.searchsorted(edges, z, side="right") - 1], 3, mode="wrap")
    return map_coordinates(line, [(at / SIZE * 4096 - 0.5) % 4096], order=1, mode="grid-wrap")


def simulate(seed=5, steps=70):
    rng = np.random.default_rng(seed)
    y, x = np.meshgrid((np.arange(N) + 0.5) * SIZE / N, (np.arange(N) + 0.5) * SIZE / N, indexing="ij")
    wavy = 0.045 * waves(rng, 0.9, 5.0, 0.4) + 0.005 * waves(rng, 0.08, 0.5, 0.5)
    flat = laminae(rng, y + wavy, 0.022, 0.11)
    # sets of slanted laminae, one tile across, cut by the flat ones
    slant = laminae(rng, y + wavy * 0.6 + x, 0.022, 0.08)
    cross = np.clip(waves(rng, 0.5, 6.0, 0.35) * 1.6 - 0.9, 0, 1)
    hard = flat * (1 - 0.75 * cross) + slant * 0.75 * cross
    hard *= np.exp(0.26 * waves(rng, 0.25, 2.5, 0.6))                 # patches
    hard *= np.exp(0.20 * waves(rng, 0.018, 0.10, 0.8, 0.8))          # grains and small pits
    # pits: soft pockets, more numerous along some laminae
    pocket = waves(rng, 0.05, 0.22, 0.7, 0.4)
    hard *= 1 - 0.75 * np.clip((pocket - 1.75 + 0.5 * np.clip(waves(rng, 0.6, 3.0, 0.4), -1, 1)) * 1.6, 0, 1)
    # scales come off in thin plates with a sharp rim
    plate = waves(rng, 0.45, 2.2, 0.7, 1.7)
    h = -0.016 * (gaussian_filter(np.clip((plate - 0.62) * 9, 0, 1), 0.8, mode="wrap"))
    h -= 0.010 * (gaussian_filter(np.clip((waves(rng, 0.25, 1.2, 0.8, 1.6) - 0.95) * 9, 0, 1), 0.8, mode="wrap"))
    px = SIZE / N
    for _ in range(steps):
        out = h - 0.5 * (gaussian_filter(h, 0.012 / px, mode="wrap") + gaussian_filter(h, 0.05 / px, mode="wrap"))
        exposed = np.clip(1 + out / 0.010, 0.05, 3.5)
        h = h - 0.0011 * exposed / np.maximum(hard, 0.12)
        h = h + 0.05 * (gaussian_filter(h, 0.8, mode="wrap") - h)
    h -= gaussian_filter(h, 1.1 / px, mode="wrap")                    # the broad shape belongs to the stone
    return h


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--web", type=Path)
    p.add_argument("--seed", type=int, default=5)
    p.add_argument("--out", type=Path, default=ROOT / "textures" / "rock" / "sandstone_height.png")
    a = p.parse_args()
    h = simulate(a.seed)
    lo, hi = np.percentile(h, 0.01), np.percentile(h, 99.99)
    u = np.clip((h - lo) / (hi - lo), 0, 1)
    a.out.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray((u * 65535).astype(np.uint16)).save(a.out)
    meta = {"tile_m": SIZE, "range_m": round(float(hi - lo), 4), "up": "rows go down the bedding"}
    a.out.with_suffix(".json").write_text(json.dumps(meta, indent=1))
    if a.web:
        a.web.mkdir(parents=True, exist_ok=True)
        Image.fromarray((u * 255 + 0.5).astype(np.uint8)).save(a.web / "sandstone.webp", quality=92, method=6)
        (a.web / "sandstone.json").write_text(json.dumps(meta))
        print("web", round((a.web / "sandstone.webp").stat().st_size / 1024), "KB")
    print("WROTE", a.out, meta)


if __name__ == "__main__":
    main()
