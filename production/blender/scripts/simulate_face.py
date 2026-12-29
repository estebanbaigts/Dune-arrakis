"""The face of a great cliff: columns of rock between upright cracks, blocks that have come off, partings, chipped edges.

    python production/blender/scripts/simulate_face.py

Writes textures/rock/cliff_height.png (it repeats without a seam) and cliff_height.json. The same picture dresses the rock in Blender and in the game.
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

OUT = Path(__file__).resolve().parents[1] / "textures" / "rock"
N, TILE, DEEP = 2048, 44.0, 1.5                  # pixels, metres, metres between black and white


def noise(r, size, octaves=5, stretch=(1.0, 1.0)):
    """Clouds that repeat, about -1 .. 1; `size` in metres."""
    k = [np.fft.fftfreq(N, TILE / N) * size * s for s in stretch]
    d = np.hypot(k[0][:, None], k[1][None])
    f = np.where(d > 0, 1.0 / np.maximum(d, 1.0) ** 2.0, 0) * (d < 2.0 ** octaves) * np.exp(-0.5 * np.maximum(1 - d, 0) * 4)
    v = np.fft.ifft2(np.fft.fft2(r.standard_normal((N, N))) * f).real
    return v / (2.2 * v.std())


def walls(r, count, jitter, wobble):
    """Upright cracks at irregular distances: for each point, its column and how far (metres) the closest crack is."""
    x = (np.arange(count) + r.uniform(-jitter, jitter, count)) * TILE / count
    m = (np.arange(N) + 0.5) * TILE / N
    X = np.broadcast_to(m, (N, N)) + wobble
    x = np.sort(x % TILE)
    q = X % TILE
    c = np.searchsorted(x, q) - 1
    left = (q - x[c]) % TILE
    right = (x[(c + 1) % count] - q) % TILE
    return c % count, np.minimum(left, right)


def layer(r, count, floors, lean, share, wide):
    """Blocks: column by column, each with its own floors. Gives how far each one stands back, and the cracks around them."""
    who, near = walls(r, count, 0.38, lean)
    y = (np.arange(N)[:, None] + 0.5) * TILE / N + 0.45 * lean.T
    back, crack = np.zeros((N, N)), np.exp(-(near / wide) ** 2)
    for c in range(count):
        n = max(2, int(r.integers(*floors)))
        z = np.sort((np.arange(n) + r.uniform(-0.4, 0.4, n)) * TILE / n % TILE)
        k = who == c
        q = np.broadcast_to(y, (N, N))[k] % TILE
        f = np.searchsorted(z, q) - 1
        d = np.minimum((q - z[f]) % TILE, (z[(f + 1) % n] - q) % TILE)
        off = np.where(r.random(n) < share, r.uniform(0.25, 1.0, n), r.uniform(0, 0.12, n))
        tilt = r.uniform(-0.05, 0.05, n)
        back[k] = off[f] + tilt[f] * ((q - z[f]) % TILE)
        crack[k] = np.maximum(crack[k], 0.55 * np.exp(-(d / (0.8 * wide)) ** 2))
    return back, crack


def main():
    r = np.random.default_rng(41)
    lean = 0.75 * noise(r, 14.0, 4, (0.5, 1.6)) + 0.16 * noise(r, 2.6, 4)
    big, open_ = layer(r, 8, (4, 9), lean, 0.42, 0.11)
    small, fine = layer(r, 23, (9, 19), 0.6 * lean + 0.22 * noise(r, 5.0, 4), 0.34, 0.06)
    # the small blocks show in places only
    where = np.clip(0.5 + 1.3 * noise(r, 17.0, 3), 0, 1)
    rough = noise(r, 3.2, 7)
    laid = noise(r, 2.4, 6, (0.35, 5.0))                                     # thin beds, etched by the wind
    h = -0.62 * big - 0.26 * where * small + 0.075 * rough + 0.055 * laid
    h = ndi.gaussian_filter(h, 1.6, mode="wrap")                            # edges are worn, cracks are not
    h -= 0.25 * open_ * np.clip(0.55 + 0.75 * noise(r, 7.0, 4), 0.0, 1) + 0.11 * where * fine
    lo, hi = np.percentile(h, [0.05, 99.95])
    v = np.clip((h - lo) / (hi - lo), 0, 1)
    Image.fromarray((v * 65535 + 0.5).astype(np.uint16)).save(OUT / "cliff_height.png")
    (OUT / "cliff_height.json").write_text(json.dumps({"tile_m": TILE, "range_m": round(DEEP * float(hi - lo), 4), "up": "rows go down the wall"}, indent=1))
    g = np.gradient(v * DEEP * (hi - lo), TILE / N)
    lit = np.clip(0.55 - 0.45 * g[1] + 0.5 * g[0], 0, 1)
    Image.fromarray((lit * 255).astype(np.uint8)).resize((900, 900), 1).save(OUT.parents[1] / "cache" / "rampart" / "cliff_lit.png")
    print("cliff:", (OUT / "cliff_height.png").stat().st_size, "bytes, depth", DEEP * (hi - lo))


if __name__ == "__main__":
    main()
