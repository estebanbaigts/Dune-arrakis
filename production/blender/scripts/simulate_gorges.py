"""The rock of the Twin Walls and the sand between them (see lib/gorges.py).

    python production/blender/scripts/simulate_gorges.py plan                       # the flanks under the rain: cache/gorges/plan.npz, plan.png
    python production/blender/scripts/simulate_gorges.py rock [--only crack flanks] [--coarse 2]
    python production/blender/scripts/simulate_gorges.py sand                       # the desert around it, and what fills the crack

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
import gorges as G  # noqa: E402
import rock  # noqa: E402
import sietch  # noqa: E402

rock.bed_height = sietch.bed_height = G.bed_height          # before anything there is compiled: the beds of this place are bent
import simulate_rampart as SR  # noqa: E402

CACHE = HERE.parent / "cache" / "gorges"
STRATA = dict(seed=41, lo=-300.0, hi=1600.0)
LO, HI = np.array((-2400.0, -3300.0, -24.0)), np.array((2400.0, 3300.0, 1176.0))
COLUMN = 300.0                                  # what is simulated finely, and what is not, goes by columns of that size
STEPS = dict(crack=2.0, flanks=5.0)
# this rock breaks: tall blocks gone from between the joints, little weather after that (see `simulate_rampart.worn`)
CHIPS, YEARS = ((58.0, 96.0, 0.42, 9.0, 17), (27.0, 41.0, 0.5, 6.4, 13), (12.5, 16.0, 0.5, 3.9, 3), (6.2, 7.0, 0.5, 2.1, 5)), 0.17
CORE, MARGIN = 60, 10
TRY = None                                      # a small piece of it, to look at it closely: from, to, along each axis
L_EXTENT, LEVEL = 8192.0, 34.0                                    # the sand at the foot of the rock, in the heights of the erg


def plan(a):
    t = time.time()
    H = G.rain()
    np.savez(CACHE / "plan.npz", h=H)
    from PIL import Image
    gy, gx = np.gradient(H, G.CELL)
    lit = np.clip((gx * 0.75 + gy * 0.4 + 0.5) / np.sqrt(1 + gx * gx + gy * gy), 0, 1)
    Image.fromarray((lit * (0.35 + 0.65 * np.clip(H / 900, 0, 1)) * 255).astype(np.uint8)[::-1]).save(CACHE / "plan.png")
    print(f"plan: {time.time() - t:.0f} s")


def strata():
    """Its beds and their colours: copper and rust, thin pale ones, a black one half way up, a black crest."""
    st = rock.Strata(**STRATA)
    z = st.lo + np.arange(len(st.hard)) * st.STEP
    at = [-300, 20, 70, 300, 304, 322, 326, 520, 545, 578, 590, 770, 775, 790, 796, 930, 985, 1600]
    tint = np.array([(0.42, 0.36, 0.36), (0.46, 0.38, 0.37), (0.80, 0.60, 0.48), (0.92, 0.68, 0.52), (1.35, 1.22, 1.06), (1.35, 1.22, 1.06), (0.74, 0.50, 0.40), (0.62, 0.42, 0.36), (0.27, 0.25, 0.26), (0.27, 0.25, 0.26), (0.95, 0.66, 0.46),
                     (0.98, 0.72, 0.52), (1.40, 1.26, 1.10), (1.40, 1.26, 1.10), (0.70, 0.46, 0.37), (0.55, 0.40, 0.35), (0.28, 0.25, 0.26), (0.26, 0.24, 0.25)])
    st.colour = (st.colour * np.stack([np.interp(z, at, tint[:, c]) for c in range(3)], 1) * (0.80, 0.78, 0.82)).astype(np.float32)
    np.savez(CACHE / "strata.npz", lo=st.lo, step=st.STEP, hard=st.hard, colour=st.colour, skin=st.skin)
    return st


def finely(x, y):
    """Whether the column that holds this place belongs to the crack."""
    cx, cy = (np.floor((np.asarray(q) - o) / COLUMN) * COLUMN + o + COLUMN / 2 for q, o in ((x, LO[0]), (y, LO[1])))
    u, v = cx * G.CA - cy * G.SA, cx * G.SA + cy * G.CA
    return (np.abs(u - np.interp(v, G._V, G.MID)) < np.interp(v, G._V, G.HALF) + 330) & (np.abs(v) < 2720)


def part(name, st, H, arms, scale):
    t0 = time.time()
    h = STEPS[name] * scale
    size = COLUMN / round(COLUMN / (CORE * h)) if CORE * h <= COLUMN else COLUMN
    cells = int(round(size / h))
    n = np.round((HI - LO) / size).astype(int)
    k = max(5 * h, 12.5)
    m = [int(np.ceil((b - a) / k)) + 1 for a, b in zip(LO, HI)]
    base = G.fill(LO, k, m[2], m[1], m[0], H, *arms)
    V, Q, B, count, done = [], [], [], 0, 0
    for c in range(n[2]):
        for b in range(n[1]):
            for a in range(n[0]):
                if TRY and not all(u <= LO[q] + (a, b, c)[q] * size < w for q, (u, w) in enumerate(TRY)):
                    continue
                p0 = LO + np.array([a, b, c]) * size
                p1 = p0 + size
                if bool(finely(p0[0] + size / 2, p0[1] + size / 2)) != (name == "crack"):
                    continue
                cut = tuple(slice(max(int((p0[q] - LO[q]) / k) - 1, 0), int((p1[q] - LO[q]) / k) + 3) for q in (2, 1, 0))
                near = base[cut]
                if near.min() > 1.2 * k + 34 or near.max() < -1.2 * k - 44:
                    continue
                at, w = p0 - MARGIN * h, cells + 2 * MARGIN + 1
                phi = G.fill(at, h, w, w, w, H, *arms)
                if phi.min() >= 0 or phi.max() <= 0:
                    continue
                phi = SR.worn(phi, at, h, st, CHIPS, YEARS)
                co, quads = rock.surface(phi, at, h)
                if not len(quads):
                    continue
                mid, over = co[quads].mean(1), 0.55 * h
                quads = quads[((mid >= p0 - over) & (mid < p1 + over)).all(1)]
                if not len(quads):
                    continue
                used, quads = np.unique(quads, return_inverse=True)
                co = co[used]
                V.append(co.astype(np.float32)), Q.append(quads.reshape(-1, 4).astype(np.int32) + count), B.append(sietch.beds(co).astype(np.float32))
                count += len(co)
                done += 1
    from simulate_sietch import loose, weld
    co, quads, (bed,) = weld(np.concatenate(V), np.concatenate(Q), (np.concatenate(B),), LO, h)
    kept, stones, _ = loose(dict(co=co, quads=quads, bed=bed, voxel=h), (LO, HI))
    np.savez(CACHE / f"{'try' if TRY else name}.npz", **kept)
    print(f"{name}: {done} tiles at {h} m, {len(kept['quads'])} faces, {stones} loose pieces taken away, {time.time() - t0:.0f} s", flush=True)


def sand(a):
    """The erg with this mountain in it (rows from the south, two metres a point). In the game the place is turned by half a turn, as the Rampart is: here the wind blows from the east.
    Between the walls: heaps under each fall of sand on the right, a long slope that climbs the left wall, a crest that winds between the two."""
    import arrakis_layout as L
    E = np.load(HERE.parent / "cache" / "erg_hero_height.npy")[::-1, ::-1]
    n, px = E.shape[0], L.HERO_EXTENT / E.shape[0]
    x = (np.arange(n) + 0.5) * px - L.HERO_EXTENT / 2
    X, Y = np.meshgrid(x, x)
    U, V = X * G.CA - Y * G.SA, X * G.SA + Y * G.CA
    H, arms = np.load(CACHE / "plan.npz")["h"], G.arms()
    # metres to the rock where it leaves the sand, four metres a cell
    c = 4.0
    m = int(L.HERO_EXTENT / c)
    phi = G.fill(np.array([-L.HERO_EXTENT / 2 + c / 2] * 2 + [6.0]), c, 1, m, m, H, *arms)[0]
    air = phi > 0
    far4 = np.where(air, ndi.distance_transform_edt(air), 1 - ndi.distance_transform_edt(~air)) * c
    up = lambda q: ndi.zoom(q.astype(np.float32), n // m, order=1, grid_mode=True, mode="nearest")
    foot = up(far4)
    mid, half = np.interp(V, G._V, G.MID), np.interp(V, G._V, G.HALF)
    across = U - mid
    inside = np.clip((half + 260 - np.abs(across)) / 120, 0, 1) * np.clip((2520 - np.abs(V + 0.0)) / 420, 0, 1)
    # out in the desert: the dunes die down before the rock
    near = ndi.gaussian_filter(np.clip(foot, -60, 1700), 55 / px) + 60 * G._clouds(X, Y, 420, 61, 4)
    keep = np.clip((near - 120) / 1000, 0, 1)
    keep = keep * keep * (3 - 2 * keep)
    fine = E - ndi.gaussian_filter(E, 30 / px)
    out = LEVEL + 0.18 * fine + 5.5 * G._clouds(X, Y, 260, 67, 4) + 1.4 * G._clouds(X, Y * 0.45, 46, 71, 3)
    # sand blown up against the flanks and the prows: long tongues that die out in the plain, and bare rock between them
    smooth = np.clip(ndi.gaussian_filter(np.clip(foot, -60, 700), 26 / px), 0, None)
    slope = np.clip(9 + 135 * G._clouds(X, Y, 520, 73, 3), 0.5, 78)
    bank = LEVEL + slope * np.exp(-smooth * 0.40 / np.maximum(slope, 8)) + 1.2 * G._clouds(X * 0.5, Y, 60, 75, 3)
    out = np.logaddexp(out / 2.5, bank / 2.5) * 2.5 - 2.5 * np.log(2) * np.exp(-np.abs(out - bank) / 2.5)
    out = out * (1 - keep) + E * keep
    # between the walls
    wind = 0.42 * half * np.sin(V / 205.0 + 1.3 * np.sin(V / 520.0)) + 0.10 * half * np.sin(V / 71.0)
    tall = np.clip(half * 0.13, 5, 30) * (0.75 + 0.6 * G._clouds(V * 0 + 3, V, 330, 79, 2))
    t = across - wind
    crest = tall - np.where(t > 0, 0.24 * t, -0.58 * t)                              # gentle where the wind comes from, steep behind
    # the wind that runs down the crack: true dunes of the erg, five stretches of it laid end to end, two and a half times smaller
    calm = E[::4, ::4] - ndi.gaussian_filter(E[::4, ::4], 14)
    k, low = 2.6, np.zeros(E.shape, np.float32)
    here = inside > 0
    total = np.zeros(here.sum(), np.float32)
    for i in range(5):
        w = np.clip((620 - np.abs(V[here] + 2000 - 1000 * i)) / 240, 0, 1)
        q = ndi.map_coordinates(calm, [(-3100 + 1550 * i + k * across[here] + 4096) / 8 - 0.5, (-2430 - k * (V[here] + 2000 - 1000 * i) + 4096) / 8 - 0.5], order=3, mode="nearest")
        low[here] += w * q * 1.25 / k
        total += w
    low[here] /= np.maximum(total, 1)
    # low ridges of coarse grains across the wind, where it has swept the floor: they wander, split and die out
    way = V / 10.5 + 0.035 * across + 2.6 * G._clouds(U, V, 150, 91, 3) + 0.22 * G._clouds(U, V, 30, 93, 2)
    ridge = (1 - np.abs(np.sin(np.pi * way))) ** 1.6 * np.clip(0.55 + 2.6 * G._clouds(U, V, 110, 95, 3), 0, 1.15)
    floor = LEVEL + 3.0 * G._clouds(U, V, 120, 81, 3) + low + 0.85 * ridge
    inner = np.maximum(floor, floor + 0.8 * crest)
    left = np.clip(half * 0.30, 14, 82) * (0.62 + 0.9 * G._clouds(V * 0 + 9, V, 410, 85, 3))
    inner = np.maximum(inner, LEVEL + left - 0.50 * np.maximum(across + half + 14, 0))
    for v, high in G.FALLS:
        k = np.interp(v, G._V, G.MID) + np.interp(v, G._V, G.HALF) + 10.0
        d = np.hypot(np.minimum(U - k, 0) * 1.0, (V - v) * 0.86)
        # what pours slides down in tongues, one over the other
        turn = np.arctan2(U - k, V - v)
        edge = G._clouds(turn * 230, d * 0.55 + 900 * (v % 7), 46, 89, 3)
        tongue = (1.6 * edge + 1.5 * np.clip(0.5 - np.abs(edge) * 6, 0, 1) - 0.9 * np.clip(np.sin(d / 7.5 + 9 * edge), 0, 1) * np.clip(edge * 4, 0, 1)) * np.clip(d / 30, 0, 1)
        inner = np.maximum(inner, LEVEL + high - 0.60 * d - 0.05 * high * np.exp(-d / 12) + tongue)
    Gd = out * (1 - inside) + np.maximum(inner, LEVEL - 4) * inside
    Gd = ndi.gaussian_filter(G._fall(ndi.gaussian_filter(Gd, 0.8).astype(np.float64), np.zeros(Gd.shape, bool), np.full(Gd.shape, 0.63), px, 60), 0.7).astype(np.float32)
    # blocks at the foot of the walls, under the slab, under the stones that are stuck; the middle of the crack stays free
    x4 = (np.arange(m) + 0.5) * c - L.HERO_EXTENT / 2
    X4, Y4 = np.meshgrid(x4, x4)
    U4, V4 = X4 * G.CA - Y4 * G.SA, X4 * G.SA + Y4 * G.CA
    a4, h4 = np.abs(U4 - np.interp(V4, G._V, G.MID)), np.interp(V4, G._V, G.HALF)
    heap = np.clip(0.10 + 1.9 * G._clouds(X4, Y4, 150, 83, 3), 0.03, 1) ** 1.5 * np.where((a4 < h4 + 90) & (np.abs(V4) < 2500), 1.0, 0.22)
    w = np.where(air & (far4 > 3), np.exp(-far4 / 26) * heap, 0).ravel()

    def free(x, y, broad, size):
        u, v = x * G.CA - y * G.SA, x * G.SA + y * G.CA
        return abs(u - np.interp(v, G._V, G.MID)) < 26 + broad and abs(v) < 2500
    np.savez(CACHE / "fallen.npz", **SR.scattered(np.random.default_rng(9), Gd, px, L.HERO_EXTENT / 2, X4, Y4, far4, w, free, 2600, CACHE))
    np.save(CACHE / "sand.npy", Gd)
    np.save(CACHE / "foot.npy", far4.astype(np.float32))
    # the country beyond: under this ground it must stay lower
    W = np.load(HERE.parent / "cache" / "erg_far_height.npy").astype(np.float32)[::-1, ::-1].copy()
    k, w = L.FAR_EXTENT / L.FAR_RES, L.FAR_RES
    c = int(L.HERO_EXTENT / k)
    q, a0 = Gd.reshape(c, n // c, c, n // c).min((1, 3)), (w - c) // 2
    W[a0:a0 + c, a0:a0 + c] = np.minimum(W[a0:a0 + c, a0:a0 + c], ndi.minimum_filter(q, 5) - 8.0)
    np.save(CACHE / "sand_far.npy", W)
    print("sand:", Gd.min(), Gd.max(), "level", LEVEL, "beyond:", W.min(), W.max())


def falls(a):
    """Where the sand pours: from the notch in the lip down to the top of its heap, over whatever sticks out of the wall. u, v, z every few metres, and what it falls on."""
    from embreex import rtcore_scene
    from embreex.mesh_construction import TriangleMesh
    d = np.load(CACHE / "crack.npz")
    q = d["quads"]
    mid = d["co"][q[:, 0]]
    v = mid[:, 0] * G.SA + mid[:, 1] * G.CA
    q = q[(np.abs(v[:, None] - G.FALLS[None, :, 0]) < 40).any(1)]
    scene = rtcore_scene.EmbreeScene()
    TriangleMesh(scene, d["co"], np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]).astype(np.int32))
    S, out = np.load(CACHE / "sand.npy", mmap_mode="r"), {}

    def cast(u, v, z, to):
        x, y = G.ground(np.asarray(u, float), np.asarray(v, float))
        o = np.stack(np.broadcast_arrays(x, y, z), -1).reshape(-1, 3).astype(np.float32)
        t = scene.run(o, np.tile(np.float32([to]), (len(o), 1)), query="DISTANCE")
        return np.where(t < 1e5, t, np.nan)
    for i, (v, high) in enumerate(G.FALLS):
        m, h = np.interp(v, G._V, G.MID), np.interp(v, G._V, G.HALF)
        v = v - 0.0
        us = m + h + np.arange(-20, 140, 3.0)
        lip = 1160 - cast(us, v - 9.0 * np.sin(6.0 + i), 1160.0, (0, 0, -1))
        k = int(np.argmax(np.nan_to_num(lip) > 0.93 * np.nanmedian(lip[-20:])))              # the floor of the notch, and its edge
        z = np.arange(lip[k] + 1.0, 0, -4.0)
        vz = v - 9.0 * np.sin(z * 0.011 + i)                                           # the chute winds: see gorges.fill
        face = np.nanmin([m + cast(m + 0.55 * h, vz + e, z, (G.CA, -G.SA, 0)) for e in (-5.0, -2.5, 0.0, 2.5, 5.0)], 0) + 0.55 * h
        u = np.minimum.accumulate(np.where(np.isfinite(face), face, us[k]))
        # grains thrown out by a ledge keep on in a curve: no corner in the sheet
        out_ = ndi.minimum_filter1d(u, 25, mode="nearest", origin=-6)
        u = np.minimum(ndi.gaussian_filter1d(out_, 11, mode="nearest"), u) - 1.2
        x, y = G.ground(u, vz)
        n = L_EXTENT / S.shape[0]
        floor = S[np.round((y + L_EXTENT / 2) / n - 0.5).astype(int), np.round((x + L_EXTENT / 2) / n - 0.5).astype(int)] - LEVEL
        end = int(np.argmax(z < floor + 2)) if (z < floor + 2).any() else len(z) - 1
        out[f"fall_{i}"] = np.stack([u, vz, z], 1)[:end + 1]
        print(f"fall {i}: v {v:.0f}, from {z[0]:.0f} m down to {z[end]:.0f} m, {u[0] - u[end]:.0f} m further out below")
    np.savez(CACHE / "falls.npz", **out)


def loose(a):
    """Takes away the crumbs that hold on to nothing: carved off, or left alone in the air where the two parts of the rock are cut."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    from scipy.spatial import cKDTree
    D = {p: dict(np.load(CACHE / f"{p}.npz")) for p in ("crack", "flanks")}
    told = {}
    for p, d in D.items():
        n, q = len(d["co"]), d["quads"]
        e = np.concatenate([q[:, [0, 1]], q[:, [1, 2]], q[:, [2, 3]]])
        k, lab = connected_components(coo_matrix((np.ones(len(e), np.int8), (e[:, 0], e[:, 1])), shape=(n, n)), directed=False)
        low = np.full(k, 1e9)
        np.minimum.at(low, lab, d["co"][:, 2])
        told[p] = lab, np.bincount(lab), low
    for p, o in (("crack", "flanks"), ("flanks", "crack")):
        d, (lab, size, low) = D[p], told[p]
        small = np.nonzero((size < 9000) & (low > 25))[0]
        big = D[o]["co"][told[o][1][told[o][0]] >= 9000]
        i = np.nonzero(np.isin(lab, small))[0]
        near = np.full(len(size), 1e9)
        np.minimum.at(near, lab[i], cKDTree(big).query(d["co"][i], workers=4)[0])
        gone = np.isin(lab, small[near[small] > 5.0])
        new = np.cumsum(~gone) - 1
        q = d["quads"][~gone[d["quads"][:, 0]]]
        out = {k: (v[~gone] if np.shape(v)[:1] == gone.shape else v) for k, v in d.items() if k != "quads"}
        np.savez(CACHE / f"{p}.npz", **out, quads=new[q].astype(d["quads"].dtype))
        print(f"{p}: {(near[small] > 5.0).sum()} crumbs of {len(small)} small pieces, {gone.sum()} points taken away")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("what", choices=("plan", "rock", "loose", "sand", "falls"))
    ap.add_argument("--only", nargs="*", default=list(STEPS))
    ap.add_argument("--coarse", type=float, default=1.0)
    ap.add_argument("--piece", type=float, nargs=6, help="only this box: x from, to, y from, to, z from, to; written as try.npz")
    a = ap.parse_args()
    global TRY
    if a.piece:
        TRY = [a.piece[k:k + 2] for k in (0, 2, 4)]
    CACHE.mkdir(parents=True, exist_ok=True)
    if a.what == "rock":
        st, H, arms = strata(), np.load(CACHE / "plan.npz")["h"], G.arms()
        for name in a.only:
            part(name, st, H, arms, a.coarse)
        if not a.piece and len(a.only) == 2:
            loose(a)
    else:
        globals()[a.what](a)


if __name__ == "__main__":
    main()
