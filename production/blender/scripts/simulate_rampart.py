"""The rock of the North Rampart, cut by rivers, broken along its joints, worn by the wind (see lib/rampart.py).

    python production/blender/scripts/simulate_rampart.py plan                      # the barrier from above: cache/rampart/plan.npz, plan.png
    python production/blender/scripts/simulate_rampart.py rock [--only pass ...] [--coarse 2]
    python production/blender/scripts/simulate_rampart.py sand                      # the desert on both sides, and the floor of the canyon

The cache is not kept in the repository: this script rebuilds it.
"""
from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

import numpy as np
from scipy import ndimage as ndi

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "lib"))
import rampart as R  # noqa: E402
import rock  # noqa: E402
from sietch import beds, chipped  # noqa: E402

CACHE = HERE.parent / "cache" / "rampart"
STRATA = dict(seed=23, lo=-420.0, hi=1120.0)
# name: box, step of the grid. The first that holds a place has it
PARTS = {
    "pass": ((-960.0, -900.0, -24.0), (960.0, 3780.0, 936.0), 2.5),
    "front": ((-3072.0, -1200.0, -24.0), (3072.0, 720.0, 936.0), 5.0),
    "wings": ((-9200.0, -1500.0, -24.0), (9200.0, 4500.0, 976.0), 10.0),
}
CORE, MARGIN = 60, 10
LEVEL = 34.0                                     # the sand at the foot of the wall, in the heights of the erg


def plan(a):
    t = time.time()
    h, inside, way = R.rivers()
    C = R.contours(h)
    np.savez(CACHE / "plan.npz", h=h, inside=inside, way=way, contours=C)
    from PIL import Image
    gy, gx = np.gradient(h, R.CELL)
    lit = np.clip((gx * 0.80 + gy * 0.35 + 0.45) / np.sqrt(1 + gx * gx + gy * gy), 0, 1)
    v = (np.stack([lit * (0.35 + 0.65 * h / 700)] * 3, -1) * np.array([1.0, 0.78, 0.58]))
    v[h < 20] = (0.80, 0.62, 0.42)
    k = slice(576, 1728)
    Image.fromarray((v[::-1, k] * 255).astype(np.uint8)).save(CACHE / "plan.png")
    print(f"plan: {time.time() - t:.0f} s, contours {C.shape}")


def strata():
    """Its beds, and the colour of its great cliffs: brown, a pale band half way up, nearly black at the top."""
    st = rock.Strata(**STRATA)
    z = st.lo + np.arange(len(st.hard)) * st.STEP
    at = [-420, 30, 60, 318, 326, 366, 378, 470, 545, 552, 600, 612, 700, 1120]
    tint = np.array([(0.55, 0.50, 0.48), (0.60, 0.52, 0.48), (0.70, 0.58, 0.52), (0.80, 0.66, 0.56), (0.34, 0.31, 0.31), (0.36, 0.33, 0.33), (0.98, 0.88, 0.76), (1.05, 0.96, 0.84), (0.86, 0.72, 0.60), (0.40, 0.35, 0.33), (0.42, 0.36, 0.34),
                     (0.52, 0.42, 0.38), (0.42, 0.35, 0.33), (0.40, 0.34, 0.32)])
    st.colour = (st.colour * np.stack([np.interp(z, at, tint[:, c]) for c in range(3)], 1) * (0.74, 0.76, 0.84)).astype(np.float32)
    np.savez(CACHE / "strata.npz", lo=st.lo, step=st.STEP, hard=st.hard, colour=st.colour, skin=st.skin)
    return st


CHIPS = ((37.0, 31.0, 0.45, 6.0, 13), (17.0, 14.0, 0.5, 4.6, 3), (7.5, 6.5, 0.5, 2.6, 5), (3.6, 3.0, 0.45, 1.3, 9))


def worn(phi, lo, h, st, chips=CHIPS, years=0.38):
    """Blocks gone from the edges, then the weather: soft beds go in, edges wear a little."""
    n = 2 * max(1, int(round(5.0 / h))) + 1
    phi = np.maximum(phi, ndi.minimum_filter(ndi.maximum_filter(phi, n), n))            # no blade of rock thinner than it could be
    for size, tall, share, most, seed in chips:
        if size > 1.6 * h:
            phi = chipped(phi, lo, h, size, tall, share, most, seed)
    phi = rock.tidy(phi, h, 6)
    if (np.abs(phi) < 2 * h).sum() == 0:
        return phi
    none = np.zeros((1, 7), np.float64)
    none[0, 4], none[0, 5] = 1e6, 1e6 + 1
    tough = rock.toughness(phi, lo, h, 5 * h, 3, st.lo, st.STEP, st.hard, st.slant, st.pits, st.base, st.pitch, none)
    limit = np.full((phi.shape[0], phi.shape[2]), 1e9, np.float32)
    drive = np.ones(phi.shape[0], np.float32)
    return rock.weather(phi, tough, limit, drive, h, years * h, fine=1.0 * h, wide=2.6 * h)


def part(name, st, C, S, scale):
    t0 = time.time()
    lo, hi, h = PARTS[name]
    h = h * scale
    lo, hi = np.array(lo), np.array(hi)
    taken = [PARTS[k][:2] for k in list(PARTS)[: list(PARTS).index(name)]]
    size = CORE * h
    n = np.ceil((hi - lo) / size - 1e-6).astype(int)
    # which tiles hold some surface: a look at a coarse field first
    k = 5 * h
    m = [int(np.ceil((b - a) / k)) + 1 for a, b in zip(lo, hi)]
    base = R.fill(lo, k, m[2], m[1], m[0], C, S)
    V, Q, B, count, done = [], [], [], 0, 0
    for c in range(n[2]):
        for b in range(n[1]):
            for a in range(n[0]):
                p0 = lo + np.array([a, b, c]) * size
                p1 = np.minimum(p0 + size, hi)
                if any((p0 >= np.array(u) - 1e-6).all() and (p1 <= np.array(v) + 1e-6).all() for u, v in taken):
                    continue
                cut = tuple(slice(max(int((p0[q] - lo[q]) / k) - 1, 0), int((p1[q] - lo[q]) / k) + 3) for q in (2, 1, 0))
                near = base[cut]
                if near.min() > 1.2 * k + 34 or near.max() < -1.2 * k - 44:
                    continue
                at = p0 - MARGIN * h
                w = [int(round((v - u) / h)) + 2 * MARGIN + 1 for u, v in zip(p0, p1)]
                phi = R.fill(at, h, w[2], w[1], w[0], C, S)
                if phi.min() >= 0 or phi.max() <= 0:
                    continue
                phi = worn(phi, at, h, st)
                co, quads = rock.surface(phi, at, h)
                if not len(quads):
                    continue
                mid = co[quads].mean(1)
                over = 0.55 * h
                keep = ((mid >= p0 - over) & (mid < p1 + over)).all(1)
                for u, v in taken:
                    keep &= ~((mid > np.array(u) + 0.8 * h) & (mid < np.array(v) - 0.8 * h)).all(1)
                quads = quads[keep]
                if not len(quads):
                    continue
                used, quads = np.unique(quads, return_inverse=True)
                co = co[used]
                V.append(co.astype(np.float32)), Q.append(quads.reshape(-1, 4).astype(np.int32) + count), B.append(beds(co).astype(np.float32))
                count += len(co)
                done += 1
    from simulate_sietch import loose, weld
    co, quads, (bed,) = weld(np.concatenate(V), np.concatenate(Q), (np.concatenate(B),), lo, h)
    kept, stones, _ = loose(dict(co=co, quads=quads, bed=bed, voxel=h), (lo, hi))
    np.savez(CACHE / f"{name}.npz", **kept)
    print(f"{name}: {done} tiles at {h} m, {len(kept['quads'])} faces, {stones} loose pieces taken away, {time.time() - t0:.0f} s", flush=True)


def fallen(G, px, half, many=2600, seed=5):
    """Blocks that have come off the walls: heaps of them under some cliffs, single ones elsewhere, none in the way of whoever crosses.
    Six stones, already worn (simulate_boulders.py), placed 2 600 times. The sand gathers around the large ones (G is changed)."""
    from scipy.spatial import cKDTree
    r = np.random.default_rng(seed)
    C, S, h = np.load(CACHE / "plan.npz")["contours"], R.slit(), 4.0
    lo, n = np.array([-3072.0, -1300.0, 3.0]), (1536, 1270)
    out = R.fill(lo, h, 1, n[1], n[0], C, S)[0] > 0
    d = ndi.distance_transform_edt(out) * h
    X, Y = np.meshgrid(lo[0] + np.arange(n[0]) * h, lo[1] + np.arange(n[1]) * h)
    heap = np.clip(0.12 + 1.9 * R._clouds(X, Y, 150, 83, 3), 0.03, 1) ** 1.5
    w = np.where(out & (d > 3), np.exp(-d / 24) * heap, 0).ravel()
    way, slit = cKDTree(R._spline(R.WAY)[:, :2]), cKDTree(S[:, :2])
    np.savez(CACHE / "fallen.npz", **scattered(r, G, px, half, X, Y, d, w, lambda x, y, broad, size: way.query((x, y))[0] < 10 + broad or (slit.query((x, y))[0] < 60 and size > 0.5), many))


def scattered(r, G, px, half, X, Y, d, w, taken, many, cache=CACHE):
    """Blocks thrown at random (r), w: how likely each place of the grid X, Y is, d: metres from there to the rock, taken: what has to stay free."""
    tops = []
    for k in range(6):
        c = rock.fallen(cache, k)["co"]
        tops.append((np.ptp(c[:, 2]), np.abs(c[:, :2]).max()))
    rows, at, wide = [], np.empty((0, 2)), np.empty(0)
    for q in r.choice(w.size, many * 4, p=w / w.sum()):
        if len(rows) >= many:
            break
        x, y = X.flat[q] + r.uniform(-2, 2), Y.flat[q] + r.uniform(-2, 2)
        size, kind = min(0.34 * (1 - r.random()) ** -0.78, 5.0), int(r.choice(6, p=(0.12, 0.27, 0.05, 0.28, 0.25, 0.03)))      # hardly any flat ones: sand hides them
        broad = tops[kind][1] * size
        if d.flat[q] < 0.55 * broad or taken(x, y, broad, size):
            continue
        if len(at) and (np.hypot(*(at - (x, y)).T) < 0.62 * (wide + broad)).any():
            continue
        at, wide = np.vstack([at, (x, y)]), np.append(wide, broad)
        rows.append((kind, x, y, size, r.uniform(0, 2 * np.pi), *(r.normal(size=2) * 0.42), r.uniform(0.05, 0.30), r.integers(3)))
    rows = np.array(rows)
    look = lambda x, y: ndi.map_coordinates(G, [(y + half) / px - 0.5, (x + half) / px - 0.5], order=1, mode="nearest")
    z = look(rows[:, 1], rows[:, 2]) - LEVEL
    high = np.array([t[0] for t in tops])[rows[:, 0].astype(int)] * rows[:, 3]
    for x, y, s in rows[rows[:, 3] > 0.8][:, 1:4]:                      # a drift around it, longer on the side the wind goes to
        i, j, m = int((y + half) / px), int((x + half) / px), int(14 * s / px) + 2
        if not (m < i < G.shape[0] - m and m < j < G.shape[1] - m):
            continue
        v, u = np.mgrid[-m:m + 1, -m:m + 1] * px
        G[i - m:i + m + 1, j - m:j + m + 1] += (0.38 * s * np.exp(-(v / (2.6 * s)) ** 2 - (np.where(u < 0, u / 6.5, u / 2.6) / s) ** 2)).astype(np.float32)
    print("fallen:", len(rows), "blocks, the largest", round(float(2 * wide.max()), 1), "m wide")
    return dict(kind=rows[:, 0].astype(np.int32), at=np.c_[rows[:, 1:3], z + high * (0.5 - rows[:, 7])].astype(np.float32), size=rows[:, 3].astype(np.float32),
             turn=rows[:, 4].astype(np.float32), lean=rows[:, 5:7].astype(np.float32), high=(high * (0.5 - rows[:, 7])).astype(np.float32), tint=rows[:, 8].astype(np.int32))


def sand(a):
    """The erg with this rock in it (rows from the south, two metres a point): the dunes die down before the wall, a hollow runs along its foot, sand climbs the walls the wind blows at,
    and the floor of the canyon is a river of sand. In the game the place is turned by half a turn, so that the sun of the game lights the face one comes to:
    here the wind therefore blows from the east, and the erg is laid the other way round."""
    import arrakis_layout as L
    H = np.load(HERE.parent / "cache" / "erg_hero_height.npy")[::-1, ::-1]
    p = np.load(CACHE / "plan.npz")
    n, px = H.shape[0], L.HERO_EXTENT / H.shape[0]
    x = (np.arange(n) + 0.5) * px - L.HERO_EXTENT / 2
    X, Y = np.meshgrid(x, x)
    read = lambda v, cell: ndi.map_coordinates(v, [(Y - R.AT[1]) / cell, (X - R.AT[0]) / cell], order=1, mode="nearest").astype(np.float32)
    foot = read(p["contours"][2], R.CELL / 2)                    # metres from the lowest cliff
    far = read(ndi.distance_transform_edt(p["h"] <= 150) * R.CELL, R.CELL)
    foot = np.where(foot > 300, np.maximum(far, 300), foot)
    for px_, py_, wide, _, _ in R.TOWERS:
        foot = np.minimum(foot, np.maximum(np.hypot(X - px_, Y - py_) - 1.15 * wide, -20))
    lee = ndi.gaussian_filter1d(ndi.gaussian_filter(foot, 14), 6, axis=1, order=1)      # above zero: the wind (from the east) blows at that wall
    lee = np.clip(lee / (np.abs(lee).max() + 1e-6) * 3, -1, 1)
    near = ndi.gaussian_filter(np.clip(foot, -60, 1700), 55 / px) + 60 * R._clouds(X, Y, 420, 61, 4)      # smooth: no crease half way between two rocks
    keep = np.clip((near - 140) / 1150, 0, 1)
    keep = keep * keep * (3 - 2 * keep)
    fine = H - ndi.gaussian_filter(H, 30 / px)
    ground = LEVEL + 0.18 * fine + 5.5 * R._clouds(X, Y, 260, 67, 4) + 1.4 * R._clouds(X, Y * 0.45, 46, 71, 3)
    bank = np.clip(5.5 + 9 * R._clouds(X, Y, 110, 73, 4), 0.6, None) * (0.55 + 0.75 * lee) * np.exp(-np.clip(foot, 0, None) / 26) + 4.0 * np.exp(-((foot - 70) / 40) ** 2) * lee
    G = (ground * (1 - keep) + H * keep + bank).astype(np.float32)
    fallen(G, px, L.HERO_EXTENT / 2)
    np.save(CACHE / "sand.npy", G)
    # the country beyond: under this ground it must stay lower, and along the rest of the barrier it lies flat too
    W = np.load(HERE.parent / "cache" / "erg_far_height.npy").astype(np.float32)[::-1, ::-1].copy()
    k, m = L.FAR_EXTENT / L.FAR_RES, L.FAR_RES
    x = (np.arange(m) + 0.5) * k - L.FAR_EXTENT / 2
    X, Y = np.meshgrid(x, x)
    foot = ndi.map_coordinates(ndi.distance_transform_edt(p["h"] <= 150) * R.CELL, [(Y - R.AT[1]) / R.CELL, (X - R.AT[0]) / R.CELL], order=1, mode="nearest")
    out = np.hypot(np.maximum(np.abs(X) - 9200, 0), np.maximum(np.maximum(-1500 - Y, Y - 4580), 0))       # past the plan, its edge plus the way there
    keep = np.clip((foot + out - 140) / 1300, 0, 1)
    keep = keep * keep * (3 - 2 * keep)
    W = W * keep + (LEVEL + 3.0 * R._clouds(X, Y, 260, 67, 4)) * (1 - keep)
    c = int(L.HERO_EXTENT / k)
    q, a = G.reshape(c, n // c, c, n // c).min((1, 3)), (m - c) // 2
    W[a:a + c, a:a + c] = np.minimum(W[a:a + c, a:a + c], ndi.minimum_filter(q, 5) - 8.0)
    np.save(CACHE / "sand_far.npy", W)
    print("sand:", G.min(), G.max(), "level", LEVEL, "beyond:", W.min(), W.max())


def main():
    if "try" in sys.argv:                            # a small piece, to look at it closely
        PARTS["try"] = ((-330.0, 420.0, -24.0), (110.0, 900.0, 336.0), 2.0)
        PARTS.update({k: PARTS.pop(k) for k in list(PARTS) if k != "try"})
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("what", choices=("plan", "rock", "sand"))
    ap.add_argument("--only", nargs="*", default=list(PARTS))
    ap.add_argument("--coarse", type=float, default=1.0)
    a = ap.parse_args()
    CACHE.mkdir(parents=True, exist_ok=True)
    if a.what == "rock":
        st, C, S = strata(), np.load(CACHE / "plan.npz")["contours"], R.slit()
        for name in a.only:
            part(name, st, C, S, a.coarse)
    else:
        globals()[a.what](a)


if __name__ == "__main__":
    main()
