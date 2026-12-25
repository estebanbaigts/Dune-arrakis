"""The rock of the sietch, worn by the wind, then cut by hand (see lib/sietch.py).

    python production/blender/scripts/simulate_sietch.py [--only court hall] [--coarse 2]

The mesa is computed in tiles, finer where one comes close. The weather only
looks a few metres around: with a margin, each tile meets its neighbours.
Writes cache/sietch/<part>.npz: surface, bedding, and where the hand of people
went. The cache is not kept in the repository: this script rebuilds it.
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
import rock  # noqa: E402
import sietch as S  # noqa: E402

CACHE = HERE.parent / "cache" / "sietch"
STRATA = dict(seed=7, lo=-40.0, hi=260.0)
WHOLE = ((-512.0, -352.0, -10.0), (512.0, 320.0, 246.0))
BASE = 2.0              # step of the first, coarse field
# name: box, step of the grid. The first that holds a place has it
PARTS = {
    "hall": ((-56.0, 70.0, -10.0), (56.0, 194.0, 86.0), 0.30),
    "court": ((-72.0, -52.0, -10.0), (72.0, 70.0, 150.0), 0.28),
    "mouth": ((-128.0, -236.0, -10.0), (20.0, -108.0, 142.0), 0.32),
    "shelf": ((64.0, -200.0, 14.0), (168.0, -88.0, 86.0), 0.36),
    "south": ((-352.0, -352.0, -10.0), (352.0, -40.0, 246.0), 0.62),
    "rest": (WHOLE[0], WHOLE[1], 1.30),
}
CORE, MARGIN = 160, 14        # cells of a tile, and around it


def first(strata):
    f = CACHE / "first.npy"
    lo = np.array(WHOLE[0]) - 24.0
    n = [int((b + 24.0 - a) / BASE) + 1 for a, b in zip(lo, WHOLE[1])]
    if not f.exists():
        np.save(f, S.fill(lo, BASE, n[2], n[1], n[0], False, True))
    return lo, np.load(f)


def worn(phi, lo, h, st, years, cracks):
    limit = np.full((phi.shape[0], phi.shape[2]), 6.0, np.float32)
    # scree of the joints, from great blocks to plates
    phi = S.chipped(phi, lo, h, 7.5, 6.5, 0.55, 2.3, 3)
    phi = S.chipped(phi, lo, h, 3.1, 3.4, 0.45, 0.95, 5)
    phi = rock.tidy(phi, h, 8)
    if (np.abs(phi) < 2 * h).sum() == 0:
        return phi
    tough = rock.toughness(phi, lo, h, 7.5, 3, st.lo, st.STEP, st.hard, st.slant, st.pits, st.base, st.pitch, cracks)
    z = lo[2] + np.arange(phi.shape[0]) * h
    drive = (1.0 + 0.8 * np.exp(-(((z - 4.0) / 5.5) ** 2))).astype(np.float32)
    fine, wide = max(0.45, 1.1 * h), max(1.5, 2.6 * h)
    phi = rock.weather(phi, tough, limit, drive, h, years, fine=fine, wide=wide)
    if h < 0.8:                                    # last breaks, still fresh
        phi = S.chipped(phi, lo, h, 1.7, 1.5, 0.34, 0.42, 7)
        if h < 0.5:
            phi = S.chipped(phi, lo, h, 0.9, 0.7, 0.25, 0.17, 9)
        phi = rock.weather(rock.tidy(phi, h, 6), tough, limit, drive, h, 0.12 * years, fine=max(0.35, h), wide=max(1.0, 2.2 * h))
    return phi


def weld(co, quads, more, lo, h):
    """One mesh out of the tiles. Each point is the only one of its cell of the grid: two tiles that hold the same cell hold the same point."""
    cell = np.floor((co.astype(np.float64) - lo) / h + 1e-4).astype(np.int64) + 40
    key = cell[:, 0] + (cell[:, 1] << 20) + (cell[:, 2] << 40)
    _, one, to = np.unique(key, return_index=True, return_inverse=True)
    quads = to[quads]
    s = np.sort(quads, 1)
    _, q = np.unique(s[:, 0] * len(one) + s[:, 1] + 1j * (s[:, 2] * len(one) + s[:, 3]), return_index=True)
    q = np.sort(q)
    q = q[(np.diff(s[q], axis=1) > 0).sum(1) >= 2]
    return co[one], quads[q].astype(np.int32), [m[one] for m in more]


def loose(d, box):
    """Without the pieces that hold to nothing: the wind has eaten what carried them. d: what is kept of a part, by name."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    co, q = d["co"], d["quads"]
    n = len(co)
    a, b = np.concatenate([q[:, 0], q[:, 1], q[:, 2]]), np.concatenate([q[:, 1], q[:, 2], q[:, 3]])
    _, of = connected_components(coo_matrix((np.ones(len(a), np.int8), (a, b)), shape=(n, n)), directed=False)
    many = np.bincount(of)
    lo, hi = np.array(box[0], float) + 2, np.array(box[1], float) - 2
    out = np.bincount(of, ((co < lo) | (co > hi)).any(1)) > 0                          # it may go on in the part next to it
    low = np.full(len(many), 1e9)
    np.minimum.at(low, of, co[:, 2])
    # only what is closed on itself is a stone: a piece with an open edge belongs to a wall, whatever the seam between two tiles says
    e = np.sort(np.concatenate([q[:, [i, (i + 1) % 4]] for i in range(4)]).astype(np.int64), 1)
    e, c = np.unique(e[:, 0] * n + e[:, 1], return_counts=True)
    ragged = np.bincount(of[e[c == 1] // n], minlength=len(many)) > 0
    keep = (many > 0.05 * many.max()) | (ragged & (many > 12)) | (out & (many > 400)) | (low < 0.5)
    ok = keep[of]
    to = np.cumsum(ok) - 1
    d = {k: (v[ok] if getattr(v, "shape", ()) and len(v) == n else v) for k, v in d.items()}
    d["quads"] = to[q[ok[q[:, 0]]]].astype(np.int32)
    return d, int((~keep).sum()), int((~ok).sum())


def part(name, st, coarse, scale):
    t0 = time.time()
    lo, hi, h = PARTS[name]
    h = round(h * scale, 3)
    lo, hi = np.array(lo), np.array(hi)
    taken = [PARTS[k][:2] for k in list(PARTS)[: list(PARTS).index(name)]]
    base_lo, base = coarse
    r = np.random.default_rng(1)
    cracks = np.array([(np.cos(a), np.sin(a), d, 1.0, lo_, lo_ + r.uniform(40, 120), w) for a, d, lo_, w in
                       zip(np.radians(r.normal(np.where(np.arange(22) % 2, 14, 83), 11)), np.linspace(-330, 330, 22) + r.uniform(-12, 12, 22), r.uniform(-20, 60, 22), r.choice([0.2, 0.3, 0.55], 22))])
    size = CORE * h
    n = np.ceil((hi - lo) / size - 1e-6).astype(int)
    V, Q, B, K, count, done = [], [], [], [], 0, 0
    for c in range(n[2]):
        for b in range(n[1]):
            for a in range(n[0]):
                p0 = lo + np.array([a, b, c]) * size
                p1 = np.minimum(p0 + size, hi)
                if any((p0 >= np.array(u) - 1e-6).all() and (p1 <= np.array(v) + 1e-6).all() for u, v in taken):
                    continue
                at = p0 - MARGIN * h
                m = [int(round((v - u) / h)) + 2 * MARGIN + 1 for u, v in zip(p0, p1)]
                axes = [(at[2 - q] - base_lo[2 - q] + np.arange(m[2 - q]) * h) / BASE for q in range(3)]
                near = base[tuple(slice(max(int(x[0]) - 1, 0), int(x[-1]) + 3) for x in axes)]
                if near.min() > 5.0:             # no natural rock here: perhaps something people left standing
                    k = 6 * h
                    if S.fill(at, k, *[int(v * h / k) + 2 for v in m[::-1]], True, True).min() > 1.5 * k:
                        continue
                g = np.meshgrid(*[x - max(int(x[0]) - 1, 0) for x in axes], indexing="ij", copy=False)
                phi = ndi.map_coordinates(near, g, order=1, mode="nearest").astype(np.float32)
                del g
                if np.abs(phi).min() < 4.5:
                    phi = worn(S.refined(phi, at, h, True), at, h, st, 1.25, cracks)
                cut = S.cut(phi, at, h)
                if cut.min() >= 0 or cut.max() <= 0:
                    continue
                cut = rock.tidy(cut, h, 4)
                co, quads = rock.surface(cut, at, h)
                if not len(quads):
                    continue
                mid = co[quads].mean(1)
                over = 0.55 * h                        # a hair of overlap: two tiles never leave a slit between them
                keep = ((mid >= p0 - over) & (mid < p1 + over)).all(1)
                for u, v in taken:
                    keep &= ~((mid > np.array(u) + 0.8 * h) & (mid < np.array(v) - 0.8 * h)).all(1)
                quads = quads[keep]
                if not len(quads):
                    continue
                used, quads = np.unique(quads, return_inverse=True)
                co = co[used]
                q = ((co - at) / h).T[::-1]
                hand = ndi.map_coordinates(cut - phi, q, order=1, mode="nearest")
                V.append(co.astype(np.float32)), Q.append(quads.reshape(-1, 4).astype(np.int32) + count)
                B.append(S.beds(co).astype(np.float32)), K.append(np.clip(np.abs(hand) / 0.25 - 0.3, 0, 1).astype(np.float32))
                count += len(co)
                done += 1
    co, quads, (bed, hand) = weld(np.concatenate(V), np.concatenate(Q), (np.concatenate(B), np.concatenate(K)), lo, h)
    kept, _, _ = loose(dict(co=co, quads=quads, bed=bed, hand=hand, voxel=h), PARTS[name])
    np.savez(CACHE / f"{name}.npz", **kept)
    print(f"{name}: {done} tiles at {h} m, {len(quads)} faces, {time.time() - t0:.0f} s", flush=True)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", nargs="*", default=list(PARTS))
    ap.add_argument("--coarse", type=float, default=1.0, help="every step multiplied by this (a draft: 2)")
    a = ap.parse_args()
    CACHE.mkdir(parents=True, exist_ok=True)
    st = rock.Strata(**STRATA)
    np.savez(CACHE / "strata.npz", lo=st.lo, step=st.STEP, hard=st.hard, colour=st.colour, skin=st.skin)
    t = time.time()
    coarse = first(st)
    print(f"first field {coarse[1].shape}, {time.time() - t:.0f} s", flush=True)
    for name in a.only:
        part(name, st, coarse, a.coarse)


if __name__ == "__main__":
    main()
