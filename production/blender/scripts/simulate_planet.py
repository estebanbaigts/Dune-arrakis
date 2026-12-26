"""The relief of Arrakis, the whole planet: plates that push one another, old rivers that carved it when it still had water, giant basins,
and the sand that has filled everything low since.

    python production/blender/scripts/simulate_planet.py [--cells 1024] [--fine 2048] [--steps 45]

The geography is ours: no map of the books or of the films has been followed. Writes cache/planet/relief.npz: six faces (see lib/planet.py)."""
from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "lib"))
import planet as G  # noqa: E402

CACHE = HERE.parent / "cache" / "planet"
unit = lambda v: v / np.linalg.norm(v, axis=-1, keepdims=True)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def at(lat, lon):
    a, b = np.radians(lat), np.radians(lon)
    return np.array([np.cos(a) * np.sin(b), np.sin(a), np.cos(a) * np.cos(b)], np.float32)


def away(P, c):
    """Kilometres from a place."""
    return G.R * np.arccos(np.clip(P @ c, -1, 1))


# old giant impacts, long since worn: where, radius (km), depth of the floor (km). The first one holds the great erg
BASINS = ((at(8, 0), 1900, 3.6), (at(-36, -50), 1000, 3.0), (at(-26, 82), 760, 2.2), (at(34, 132), 1450, 2.6), (at(-46, 168), 1700, 2.6), (at(22, -104), 1150, 2.4))
WALL = dict(at=at(64, 14), r=1230, wide=170, high=6.0)     # the rampart of the north: a ring of cliffs around the only sheltered land
RIFT = ((-2, 34), (-7, 48), (-5, 60), (-11, 74), (-9, 90), (-15, 103))                      # the great gorges


def ground(P, nb, seed=7):
    """What the inside of the planet has made: how high the ground stands, and how fast it rises."""
    rng = np.random.default_rng(seed)
    S = unit(rng.normal(size=(17, 3))).astype(np.float32)                                    # the plates
    for _ in range(12):                                                                      # not too close to one another
        d = S @ S.T - 2 * np.eye(len(S))
        S = unit(S - 0.10 * S[d.argmax(1)]).astype(np.float32)
    spin = (unit(rng.normal(size=(len(S), 3))) * rng.uniform(0.4, 1.0, (len(S), 1))).astype(np.float32)
    level = rng.uniform(-0.9, 1.3, len(S)).astype(np.float32)
    M = G.moved(P, 1.7, 0.30, 11, 6)
    D = np.arccos(np.clip(M @ S.T, -1, 1))
    o = np.argsort(D, 1)[:, :2]
    k = np.arange(len(P))
    gap = (D[k, o[:, 1]] - D[k, o[:, 0]]) * G.R / 2                                          # km to the edge of the plate
    to = unit(S[o[:, 1]] - S[o[:, 0]])
    push = ((np.cross(spin[o[:, 0]], P) - np.cross(spin[o[:, 1]], P)) * to).sum(1)           # over 0: they meet
    base = level[o[:, 0]] + (level[o[:, 1]] - level[o[:, 0]]) * 0.5 * np.exp(-gap / 260)
    crests = G.clouds(P, 9.0, 5, 41, 0.55, True)
    rise = np.clip(push, 0, 1.4) * (np.exp(-(gap / 170) ** 2) + 0.42 * np.exp(-((gap - 420) / 230) ** 2)) * (0.35 + 1.1 * crests)
    sink = np.clip(-push, 0, 1.2) * np.exp(-(gap / 90) ** 2)
    wide = G.clouds(P, 2.1, 6, 71)
    rough = G.clouds(P, 24.0, 7, 77, 0.6)
    h = base * 1.3 + 1.9 * wide - 1.6 * sink + 0.35 * rough
    up = 0.17 * rise + 0.075 * smooth(-0.15, 0.75, wide + 0.25 * base) * (0.5 + crests)
    return h.astype(np.float32), up.astype(np.float32)


def struck(P, h, seed=3):
    """The giant basins, then smaller ones, more and more of them: rim, floor, blanket thrown around."""
    W, V = G.moved(P, 5.0, 0.05, 5, 5), G.moved(P, 1.8, 0.20, 9, 7)
    for k, (c, r, deep) in enumerate(BASINS):
        left = smooth(-0.25, 0.45, G.clouds(P, 2.4, 4, 400 + k))                              # of most of the rim, nothing is left
        x = away(V, c) / r
        bowl = -deep * (1 - smooth(0.45, 1.06, x))
        ring = left * (2.6 * np.exp(-((x - 1.10) / 0.11) ** 2) + 0.9 * np.exp(-((x - 0.66) / 0.06) ** 2) * (r > 1200)) + 0.4 * np.exp(-np.clip(x - 1.1, 0, None) / 0.35) * (x > 1.1)
        h = h * (1 - 0.65 * (1 - smooth(0.8, 1.1, x))) + bowl + ring * (0.6 + 0.8 * G.clouds(P, 9.0, 5, 91, 0.55, True))
    rng = np.random.default_rng(seed)
    from scipy.spatial import cKDTree
    tree = cKDTree(P)
    for _ in range(420):
        r = min(26 * rng.uniform(0.002, 1) ** (-1 / 2.1), 330)
        c = unit(rng.normal(size=3)).astype(np.float32)
        near = np.array(tree.query_ball_point(c, 2.6 * r / G.R))
        if len(near) < 12:
            continue
        x, worn = away(W[near], c) / r, rng.uniform(0.25, 0.9)
        deep = 0.55 * (r / 30) ** 0.35 * worn
        h[near] += -deep * (1 - smooth(0.35, 0.98, x)) + 0.42 * deep * np.exp(-((x - 1.05) / 0.16) ** 2)
    return h


def built(P, h):
    """The rampart of the north, the gorges."""
    W, V = G.moved(P, 6.0, 0.045, 23, 6), G.moved(P, 1.9, 0.40, 25, 6)                        # neither a circle
    d = away(unit(0.40 * W + 0.60 * V), WALL["at"]) - WALL["r"]
    turn = np.arctan2(P @ unit(np.cross([0, 1, 0], WALL["at"])), P @ unit(np.cross(WALL["at"], np.cross([0, 1, 0], WALL["at"]))))
    whole = 0.05 + 0.95 * smooth(-0.30, 0.30, G.clouds(np.stack([np.cos(turn), np.sin(turn), 0 * turn], 1).astype(np.float32), 1.7, 3, 61) + 0.30)
    # steep outside, towards the desert; a long slope inside
    high = np.where(d > 0, 1 - smooth(0, WALL["wide"] * 0.55, d), 1 - smooth(0, WALL["wide"] * 2.6, -d))
    high = high * whole * (0.45 + 0.9 * G.clouds(P, 7.0, 6, 67, 0.55, True))
    h = h * (1 - 0.5 * high) + WALL["high"] * high
    # behind it, a second and a third range, lower
    for k, (back, part) in enumerate(((330, 0.55), (640, 0.40))):
        h = h + part * WALL["high"] * np.exp(-((d + back + 90 * G.clouds(P, 5.0, 4, 621 + k)) / 75) ** 2) * smooth(-0.1, 0.5, G.clouds(P, 3.1, 4, 631 + k)) * G.clouds(P, 9.0, 5, 641 + k, 0.55, True) * 1.5
    inside = 1 - smooth(-500, -100, d)
    h = h * (1 - 0.35 * inside)
    # the gorges: a crack that several arms join
    line = np.array([at(*q) for q in RIFT])
    fine = np.concatenate([np.linspace(a, b, 60, endpoint=False) for a, b in zip(line, line[1:])])
    from scipy.spatial import cKDTree
    d, j = cKDTree(unit(fine)).query(G.moved(P, 7.0, 0.075, 29, 6), distance_upper_bound=0.2)
    d = np.where(np.isfinite(d), d * G.R, 9e3)
    along = np.clip(j / len(fine), 0, 1)
    wide = 52 * np.sin(np.pi * np.clip(0.06 + 0.9 * along, 0, 1)) ** 0.7 + 10
    swell = 1.7 * np.exp(-(d / 420) ** 2)
    return (h + swell - (4.6 * (1 - smooth(0.55, 1.25, d / wide)) + 1.0 * np.exp(-(d / 150) ** 2)) * np.sin(np.pi * np.clip(along, 0.05, 0.95)) ** 0.5).astype(np.float32)


def rivers(P, nb, n, h, up, steps, K, dt, note):
    cell = (np.pi / 2 * G.R / n) ** 2                                                         # km2, about
    rain = np.full(len(P), cell, np.float32) * (0.5 + 0.9 * smooth(-0.4, 0.8, G.clouds(P, 2.6, 4, 83)))
    hard = np.exp(0.8 * G.clouds(P, 11.0, 5, 57)).astype(np.float32) * K
    sea = np.zeros(len(P), np.uint8)
    for c, r, deep in BASINS:
        q = away(P, c) < 0.55 * r
        sea |= (q & (h <= np.percentile(h[q], 12))).astype(np.uint8)
    sea |= (h <= np.partition(h, len(h) // 200)[len(h) // 200]).astype(np.uint8)
    for k in range(steps):
        t = time.time()
        to, order, full = G.drain(h, nb, sea)
        A = G.carve(h, P, to, order, up, rain, hard, dt, 0.45, 0.16)
        h = G.calm(h, nb, 1, 0.05)
        if k % 10 == 0 or k == steps - 1:
            print(f"{note} {k + 1}/{steps}: {h.min():.1f} to {h.max():.1f} km, {time.time() - t:.1f} s a step", flush=True)
    return h, A


def blur(v, n, km, m=128):
    """Smoothed over a great distance: on a coarse planet, then read back."""
    q = n // m
    c = v.reshape(6, m, q, m, q).mean((2, 4)).ravel().astype(np.float32)
    nb = G.around(m)
    c = G.calm(c, nb, max(int((km / (np.pi / 2 * G.R / m)) ** 2 * 4), 1), 0.5)
    return c


def winds(P):
    """The trade winds, the winds of the west, those of the poles; and their eddies. In the plane of the ground."""
    y = P[:, 1]
    east = unit(np.stack([P[:, 2], 0 * y, -P[:, 0]], 1) + 1e-9)
    north = np.cross(P, east)
    lat = np.degrees(np.arcsin(y))
    zonal = -np.cos(np.radians(lat * 3.0)) * np.where(abs(lat) < 90, 1, 0)
    merid = -0.55 * np.sign(lat) * np.sin(np.radians(np.abs(lat) * 6.0)) * 0.9
    s = G.clouds(P, 2.3, 4, 131)
    e = 2e-2
    grad = np.stack([G.clouds((P + e * np.eye(3, dtype=np.float32)[k]).astype(np.float32), 2.3, 4, 131) - s for k in range(3)], 1) / e
    eddy = np.cross(P, grad) * 0.085
    return (east * zonal[:, None] + north * merid[:, None] + eddy).astype(np.float32)


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--cells", type=int, default=1024)
    a.add_argument("--fine", type=int, default=2048)
    a.add_argument("--steps", type=int, default=45)
    a.add_argument("--out", type=Path, default=CACHE / "relief.npz")
    a.add_argument("--anew", action="store_true", help="also carve again the old ground, before the rampart and the gorges")
    a.add_argument("--sand", action="store_true", help="only lay the sand again, on the rock already carved")
    a = a.parse_args()
    a.out.parent.mkdir(parents=True, exist_ok=True)
    if a.sand:
        m = np.load(a.out.with_name(a.out.stem + "_rock.npz"))
        return laid(G.ways(int(m["n"])), int(m["n"]), m["rock"], m["water"], m["rise"], a.out)
    t0, n = time.time(), a.cells
    P, nb = G.ways(n), G.around(n)
    old = a.out.with_name(a.out.stem + "_old.npz")                                            # the longest part: kept
    if old.exists() and not a.anew and int(np.load(old)["n"]) == n:
        h, up = np.load(old)["h"], np.load(old)["up"]
    else:
        h, up = ground(P, nb)
        print("ground", f"{time.time() - t0:.0f} s", flush=True)
        h = struck(P, h)
        print("struck", f"{time.time() - t0:.0f} s", flush=True)
        h, A = rivers(P, nb, n, h, up, a.steps, 0.016, 1.0, "rivers")
        np.savez(old, n=n, h=h, up=up)
    h = built(P, h)
    h, A = rivers(P, nb, n, h, up * 0.3, 10, 0.016, 1.0, "since the rampart")
    print("carved", f"{time.time() - t0:.0f} s", flush=True)
    if a.fine > n:
        n = a.fine
        P2 = G.ways(n)
        h, up = G.read(h, a.cells, P2), G.read(up, a.cells, P2)
        P, nb = P2, G.around(n)
        h = h + 0.10 * G.clouds(P, 60.0, 5, 201) * smooth(-1, 3, h)
        h, A = rivers(P, nb, n, h.astype(np.float32), up * 0.1, 5, 0.016, 1.0, "finer")
        print("finer", f"{time.time() - t0:.0f} s", flush=True)
    np.savez(a.out.with_name(a.out.stem + "_rock.npz"), n=n, rock=h, water=np.log10(A).astype(np.float32), rise=up)
    laid(P, n, h, np.log10(A).astype(np.float32), up, a.out)
    print("done", f"{time.time() - t0:.0f} s", flush=True)


def laid(P, n, h, water, up, out):
    # the sand: it lies in everything that is low for its surroundings, deep in the basins and where the winds die down
    W = winds(P)
    lat = np.abs(np.degrees(np.arcsin(P[:, 1])))
    wide, near = G.read(blur(h, n, 520), 128, P), G.read(blur(h, n, 170), 128, P)
    plenty = 0.12 - 0.7 * smooth(45, 68, lat) + 0.75 * G.clouds(P, 1.9, 4, 301)
    for c, r, deep in BASINS[:1]:
        plenty = plenty + 1.0 * (1 - smooth(0.5, 1.15, away(P, c) / r))
    top = np.minimum(0.45 * wide + 0.55 * near + plenty, h + 9)
    soft = 0.35
    sand = 0.5 * (top - h + np.sqrt((top - h) ** 2 + soft ** 2)).astype(np.float32)          # a softened edge
    sand = np.clip(sand - 0.05, 0, None)
    level = (h + sand).astype(np.float32)
    np.savez(out, n=n, rock=h, level=level, sand=sand, water=water, wind=W, rise=up)
    print("sand on", f"{(sand > 0.1).mean():.0%}", "of the ground", flush=True)


if __name__ == "__main__":
    main()
