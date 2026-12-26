"""One region of Arrakis seen closer: where it lies and how high it stands comes from the planet; its dunes, its cliffs and its valleys are those
of real deserts, measured from space (fetch_real_deserts.py). Dunes that are invented look invented.

    python simulate_region.py erg|spice|arena|mesa|wall|gorges|pole [--cells 2048]

Starts from cache/planet/relief.npz and paint.npz (simulate_planet.py, build_planet.py), so that a region always lies in the planet as it is.
Its edge is that of the planet itself: one can go down to it without any jump. Writes cache/planet/region_<name>.npz"""
from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates, minimum_filter, zoom

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]
import planet as G  # noqa: E402
import planet_paint as K  # noqa: E402
from fetch_real_deserts import PLACES  # noqa: E402
from simulate_planet import CACHE, at  # noqa: E402

F = np.float32
smooth, mix = K.smooth, K.mix
# where, how wide (km); sand, rock: the real desert that lends its dunes or its cliffs, the place in it (latitude, longitude), by how much it is
# turned (degrees), how many times larger it is than in life, -1: seen in a mirror
REGIONS = dict(
    erg=dict(at=(5, 12), wide=420, sand=("empty_quarter", 21.55, 53.7, 25, 1.45, 1), rock=("sandstone", 25.6, 8.3, 70, 1.4, -1)),
    spice=dict(at=(12.5, -3), wide=400, sand=("great_erg", 29.75, 5.55, -62, 1.35, 1), rock=("sandstone", 25.6, 8.3, 70, 1.4, 1)),
    arena=dict(at=(-2.5, 6), wide=340, sand=("great_erg", 30.1, 8.0, 140, 1.35, -1), rock=("sandstone", 25.6, 8.3, 10, 1.4, 1), ring=48),
    mesa=dict(at=(6.2, 1.6), wide=400, sand=("great_erg", 30.4, 7.6, -20, 1.3, -1), rock=("sandstone", 25.5, 7.9, 200, 1.5, 1)),
    wall=dict(at=(59, -9), wide=560, sand=("empty_quarter", 19.4, 48.0, 80, 1.7, 1), rock=("canyons", 16.35, 48.9, 115, 1.7, 1)),
    gorges=dict(at=(-8, 71), wide=560, sand=("empty_quarter", 19.6, 48.3, 10, 1.7, -1), rock=("canyons", 16.4, 49.3, -8, 1.7, -1)),
    pole=dict(at=(82, 24), wide=620, sand=("empty_quarter", 21.6, 54.0, 45, 1.8, 1), rock=("canyons", 16.5, 49.4, 150, 1.9, 1)),
)


def frame(name):
    """The middle of the region, its east and its north."""
    c = at(*REGIONS[name]["at"]).astype(np.float64)
    e = np.cross([0, 1, 0], c)
    e /= np.linalg.norm(e)
    return c, e, np.cross(c, e)


def grid(name, n):
    c, e, u = frame(name)
    x = ((np.arange(n) + 0.5) / n - 0.5) * REGIONS[name]["wide"] / G.R
    P = c + x[None, :, None] * e - x[:, None, None] * u                                      # rows go south
    return (P / np.linalg.norm(P, axis=-1, keepdims=True)).reshape(-1, 3).astype(F)


def flat_around(n):
    i, j = np.divmod(np.arange(n * n), n)
    out = np.empty((n * n, 8), np.int32)
    for q, (a, b) in enumerate(((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1))):
        out[:, q] = np.clip(i + a, 0, n - 1) * n + np.clip(j + b, 0, n - 1)
    return out


def real(kind, n, wide):
    """The heights (km) of a real desert, as they lie under the region."""
    name, lat, lon, turn, large, side = kind
    z = np.load(CACHE / f"real_{name}.npz")
    h, (cy, cx) = z["quarter"].astype(F) / 4000, z["cell"]
    south, north, west, east = PLACES[name]
    k = h.shape[0] / (north - south)                                                         # heights a degree
    i0, j0 = (north - lat) * k, (lon - west) * k
    x = ((np.arange(n) + 0.5) / n - 0.5) * wide / large
    X, Y = np.meshgrid(x * side, x)
    a = np.radians(turn)
    i, j = i0 + (X * np.sin(a) + Y * np.cos(a)) / cy, j0 + (X * np.cos(a) - Y * np.sin(a)) / cx
    out = (i < 0) | (j < 0) | (i > h.shape[0] - 1) | (j > h.shape[1] - 1)
    if out.any():
        print("  beyond the survey:", name, f"{out.mean():.1%}", flush=True)
    return map_coordinates(h, [i, j], order=1, mode="reflect") * large


def flat_parts(h, cell, over):
    """The ground that the dunes stand on."""
    q = 8
    c = h[: h.shape[0] // q * q, : h.shape[1] // q * q].reshape(h.shape[0] // q, q, -1, q).min((1, 3))
    k = max(int(over / (cell * q)), 1)
    return zoom(gaussian_filter(minimum_filter(c, 2 * k + 1), k), q, order=1)


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("name", choices=REGIONS)
    a.add_argument("--cells", type=int, default=3072)
    a = a.parse_args()
    t0, n, r = time.time(), a.cells, REGIONS[a.name]
    m, q = dict(np.load(CACHE / "relief.npz")), np.load(CACHE / "paint.npz")
    nn, wide = int(m["n"]), r["wide"]
    P, nb, cell = grid(a.name, n), flat_around(n), wide / n
    c, e, u = frame(a.name)
    x, y = P @ e.astype(F) * G.R, -(P @ u.astype(F)) * G.R                                   # km from the middle; y to the south
    level, deep = G.read(m["level"], nn, P), G.read(m["sand"], nn, P)
    # the rock: that of the planet, with the cliffs and the valleys of a real one
    rock = real(r["rock"], n, wide)
    cut = (rock - gaussian_filter(rock, 26 / cell)).ravel() * 1.25
    h = G.read(m["rock"], nn, P) + cut
    # the sand: at the level that the planet gives it, and a little lower among the rocks, where it fills the valleys
    top = level - 0.16 * smooth(0.25, 0.0, deep) + 0.03 * G.clouds(P, G.R / 70, 5, 741)
    sand = np.clip(0.5 * (top - h + np.sqrt((top - h) ** 2 + 0.03 ** 2)) - 0.012, 0, None).astype(F)
    # the dunes: as they were measured
    d = real(r["sand"], n, wide)
    d = np.clip(d - flat_parts(d, cell, 7.0), 0, None).ravel()
    tallest = np.percentile(d, 97)
    d01 = np.clip(d / tallest, 0, 1.3)
    much = smooth(0.0, 0.35, gaussian_filter(sand.reshape(n, n), 1.5 / cell).ravel())
    if r.get("ring"):                                                                        # the arena: a plain that the dunes leave free, of no regular shape
        far = np.hypot(x - 6, y + 4) / r["ring"]
        far = far * (1 + 0.75 * G.clouds(P, G.R / 95, 3, 751)) + 0.28 * G.clouds(P, G.R / 22, 5, 753) + 0.30 * np.clip(d01, 0, 1) * smooth(0.45, 0.9, far)
        plain = 1 - smooth(0.92, 1.12, far)
        much = much * (1 - 0.97 * plain)
        sand = sand - 0.06 * plain * (sand > 0.2)
    high = d * much * 1.15
    out = (h + sand + high).astype(F)
    # its edge is that of the planet
    s = 1 - smooth(0.375, 0.485, np.maximum(np.abs(x), np.abs(y)) / wide + 0.035 * G.clouds(P, G.R / 60, 4, 755))
    s = s * (1 - smooth(0.485, 0.497, np.maximum(np.abs(x), np.abs(y)) / wide))
    out = level + (out - level) * s
    # colours
    tint, age, fine = G.clouds(P, 5.0, 5, 531), G.clouds(P, 1.6, 5, 521), G.clouds(P, G.R / 5, 5, 761)
    lie = much * (1 if not r.get("ring") else 1 - 0.8 * plain)
    cs = K.sand_colour(age, tint)
    cs = mix(cs, cs * F([1.10, 1.02, 0.90]), lie * smooth(0.25, 0.9, d01))                  # golden on the dunes
    floor = lie * smooth(0.20, 0.02, d01)                                                     # gravel and old crusts between them
    cs = mix(cs, F([0.33, 0.205, 0.120]) * (1 + 0.25 * tint)[:, None], 0.80 * floor)
    cs = mix(cs, [0.66, 0.53, 0.38], 0.45 * floor * smooth(0.15, 0.6, G.clouds(P, G.R / 24, 5, 765, 0.6)))
    cs = cs * (1 + 0.04 * fine)[:, None]
    # spice: blown along the wind, held by the hollows
    W = np.array([G.read(m["wind"][:, k].copy(), nn, P[n * n // 2 + n // 2:][:1])[0] for k in range(3)])
    w = np.arctan2(-(W @ u), W @ e)
    al, ac = x * np.cos(w) + y * np.sin(w), -x * np.sin(w) + y * np.cos(w)
    blown = G.clouds(np.stack([al / 95, ac / 17, 0 * al + 3.3], 1).astype(F) + 0.25 * np.stack([tint, age, tint], 1), 1.0, 8, 771, 0.60)
    trail = G.read(q["trail"].astype(F), nn, P)
    if a.name == "spice":
        trail = np.maximum(trail, 0.62 * (1 - smooth(0.25, 0.5, np.hypot(x, y) / wide)))
    trail = trail * smooth(-0.45, 0.55, blown) * (0.45 + 0.75 * smooth(0.75, 0.1, d01) * lie + 0.3 * (1 - lie))
    if r.get("ring"):
        trail = np.maximum(trail, plain * smooth(-0.65, 0.65, blown + 0.25 * fine))
    cs = mix(cs, [0.36, 0.130, 0.042], 0.82 * np.clip(trail, 0, 1))
    st = K.steep(h, P, nb)
    cr = K.rock_colour(P, tint)
    bed = np.sin(2 * np.pi * (h + 0.06 * G.clouds(P, G.R / 90, 4, 731)) / 0.21) * 0.6 + np.sin(2 * np.pi * h / 0.075 + 2) * 0.4
    cr = cr * (1 + (0.10 + 0.22 * smooth(0.02, 0.12, st)) * bed)[:, None] * (1 - 0.32 * smooth(0.05, 0.30, st))[:, None]
    around = gaussian_filter(h.reshape(n, n), 9 / cell).ravel()
    cr = cr * (1 + 0.45 * np.clip((h - around) / 0.35, -0.6, 0.7))[:, None]
    cr = mix(cr, [0.50, 0.32, 0.185], 0.55 * smooth(0.05, 0.008, st) * smooth(-0.6, 0.6, fine + tint))      # dust where it can lie
    cr = mix(cr, [0.56, 0.39, 0.24], 0.65 * smooth(-0.02, -0.16, cut) * smooth(0.09, 0.02, st))   # and in the dry beds of the valleys
    col = cr + (cs - cr) * smooth(0.0, 0.05, sand + 0.006 * fine)[:, None]
    ice = K.ice_on(P, tint) if a.name == "pole" else np.zeros(len(P), F)
    if a.name == "pole":
        ice = smooth(0.30, 0.62, ice + 0.16 * fine) * (1 - 0.75 * smooth(0.10, 0.25, K.steep(out, P, nb)))
        col = mix(col, [0.84, 0.835, 0.82], 0.96 * ice * (1 - 0.12 * smooth(0, 1, bed)))
    old = np.stack([G.read(q["colour"][:, k].astype(F), nn, P) for k in range(3)], 1)
    col = old + (col - old) * s[:, None]
    np.savez(CACHE / f"region_{a.name}.npz", n=n, wide=wide, level=out.reshape(n, n).astype(F), colour=np.clip(col, 0.01, 0.95).reshape(n, n, 3).astype(np.float16),
             sand=sand.reshape(n, n).astype(np.float16))
    print(a.name, "done", f"{time.time() - t0:.0f} s", flush=True)


if __name__ == "__main__":
    main()
