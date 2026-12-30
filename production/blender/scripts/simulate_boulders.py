"""Blocks fallen from the stones of ARRAKIS (see lib/rock.py).

    python production/blender/scripts/simulate_boulders.py [--only 0 2] [--voxel 0.08]

Each block starts as the piece a cliff lets go of: two faces along the bedding,
the others along joints, corners knocked off by the fall. The wind then dulls
it for a while. Writes cache/rock/boulder_N.npz, read by build_letters.py.
Those of the Twin Walls have only just fallen: --fresh --years 0.02 --out <cache/gorges>.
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

CACHE = HERE.parent / "cache" / "rock"
STRATA = dict(seed=7)
# half sizes in metres (across, deep, thick), height of the bed it comes from
BLOCKS = [
    ((2.9, 2.1, 1.25), 34.0),
    ((2.1, 1.9, 1.55), 61.0),
    ((3.4, 2.4, 0.80), 22.5),
    ((1.7, 1.5, 1.35), 47.0),
    ((2.6, 1.6, 1.70), 78.0),
    ((2.2, 2.0, 0.65), 55.5),
]


def block(index, h, fresh=False):
    """Signed distance to a broken block, metres."""
    r = np.random.default_rng(index + 40)
    half, z0 = BLOCKS[index]
    n = [int(2 * (s + 1.0) / h) for s in half]
    origin = np.array([-0.5 * (n[0] - 1) * h, -0.5 * (n[1] - 1) * h, z0 - 0.5 * (n[2] - 1) * h], np.float32)
    z, y, x = np.meshgrid(origin[2] - z0 + np.arange(n[2]) * h, origin[1] + np.arange(n[1]) * h, origin[0] + np.arange(n[0]) * h, indexing="ij")
    planes = [((0, 0, 1), half[2]), ((0, 0, -1), half[2])]
    turn = r.uniform(-0.2, 0.2)
    for k in range(4):
        a = turn + k * np.pi / 2 + r.uniform(-0.24, 0.24)
        lean = r.uniform(-0.12, 0.12)
        planes.append(((np.cos(a), np.sin(a), lean), half[k % 2] * r.uniform(0.86, 1.0)))
    for _ in range(7):                         # corners and edges lost in the fall
        d = r.normal(size=3) * (1.0, 1.0, 0.8)
        d /= np.linalg.norm(d)
        reach = np.abs(d) @ np.array(half)
        planes.append((tuple(d), reach * r.uniform(0.66, 0.84)))
    phi = np.full(x.shape, -99.0, np.float32)
    rough = ndi.gaussian_filter(r.normal(size=x.shape), 0.42 / h) + 0.45 * ndi.gaussian_filter(r.normal(size=x.shape), 0.17 / h)
    rough *= 0.075 / rough.std()
    for d, at in planes:
        d = np.array(d) / np.linalg.norm(d)
        phi = np.maximum(phi, (d[0] * x + d[1] * y + d[2] * z - at).astype(np.float32))
    if not fresh:
        return (phi + rough).astype(np.float32), origin
    # it came off in steps: smaller pieces are gone from its edges, along the same joints and the same beds
    u, v = np.cos(turn) * x + np.sin(turn) * y, np.cos(turn) * y - np.sin(turn) * x
    for _ in range(5):
        side = r.choice((-1, 1), 3)
        on = np.array(half) * r.uniform((0.30, 0.30, 0.0), (0.88, 0.88, 0.70))
        out = np.maximum(np.maximum(on[0] - side[0] * u, on[1] - side[1] * v), on[2] - side[2] * z)
        if r.random() < 0.5:                   # right along one side
            out = np.maximum(on[0] - side[0] * u, on[2] - side[2] * z) if r.random() < 0.5 else np.maximum(on[1] - side[1] * v, on[2] - side[2] * z)
        phi = np.maximum(phi, -out.astype(np.float32))
    return (phi + 0.45 * rough).astype(np.float32), origin


def boulder(index, h, years, fresh=False):
    t0 = time.time()
    phi, origin = block(index, h, fresh)
    phi = rock.tidy(phi, h, 10)
    strata = rock.Strata(**STRATA)
    none = np.zeros((0, 7), np.float32)
    tough = rock.toughness(phi, origin, h, 1.6, index + 70, strata.lo, strata.STEP, strata.hard, strata.slant, strata.pits, strata.base, strata.pitch, none)
    limit = np.full((phi.shape[0], phi.shape[2]), 99.0, np.float32)
    phi = rock.weather(phi, tough, limit, np.ones(phi.shape[0], np.float32), h, years, fine=0.30, wide=0.80)
    lab, n = ndi.label(phi < 0)
    if n > 1:
        size = np.bincount(lab.ravel())
        size[0] = 0
        phi = np.where((phi < 0) & (lab != size.argmax()), 0.5 * h, phi)
    co, quads = rock.surface(phi, origin, h)
    normal, open_, bed = rock.dress(co, phi, origin, h, rock.sphere(96), 5.0, strata.lo, strata.STEP, strata.hard)
    co[:, 2] -= BLOCKS[index][1]
    size = co.max(0) - co.min(0)
    print(f"boulder {index}: {len(co)} points, {size[0]:.1f} x {size[1]:.1f} x {size[2]:.1f} m, {time.time() - t0:.0f} s", flush=True)
    return dict(co=co, quads=quads, normal=normal, open=open_, bed=bed, voxel=h)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--only", type=int, nargs="*", default=range(len(BLOCKS)))
    p.add_argument("--voxel", type=float, default=0.07)
    p.add_argument("--years", type=float, default=0.20, help="metres lost by an ordinary flat face")
    p.add_argument("--fresh", action="store_true", help="broken in steps, its edges still sharp")
    p.add_argument("--out", type=Path, default=CACHE)
    a = p.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)
    for i in a.only:
        np.savez(a.out / f"boulder_{i}.npz", **boulder(i, a.voxel, a.years, a.fresh))


if __name__ == "__main__":
    main()
