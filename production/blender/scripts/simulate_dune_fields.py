"""Stage 1 of the desert: grow the dune families with the slab model.

Run with the pipeline Python (not inside Blender):
    python production/blender/scripts/simulate_dune_fields.py transverse
    python production/blender/scripts/simulate_dune_fields.py linear
    python production/blender/scripts/simulate_dune_fields.py barchan

Each field is a periodic 512 x 512 tile at 8 m per cell (4.096 km), saved to
production/blender/cache/sim_<family>.npy. Fields are deterministic (fixed seeds).
"""
from __future__ import annotations

import sys
import time
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "lib"))
from werner import simulate  # noqa: E402

CACHE = HERE.parent / "cache"
CELL_M = 8.0
# 2 slabs of difference over one cell = 33 deg, the angle of repose of dry sand
SLAB_M = CELL_M * np.tan(np.radians(33.0)) / 2.0
N = 512


def blobs(rng, n, count, r_min, r_max, depth):
    """Sparse sand heaps on bare ground: the seed of a barchan field."""
    yy, xx = np.mgrid[0:n, 0:n]
    sand = np.zeros((n, n), np.float32)
    for _ in range(count):
        cy, cx = rng.integers(0, n, 2)
        r = rng.uniform(r_min, r_max)
        dy = np.minimum(np.abs(yy - cy), n - np.abs(yy - cy))
        dx = np.minimum(np.abs(xx - cx), n - np.abs(xx - cx))
        d = np.sqrt(dx * dx + dy * dy) / r
        sand += depth * rng.uniform(0.6, 1.2) * np.clip(1 - d * d, 0, None)
    return np.round(sand + rng.random((n, n)) * 0.5).astype(np.int32)


FIELDS = {
    # abundant sand, one dominant wind from the west: the great erg
    "transverse": dict(
        sand=lambda rng: rng.poisson(11, (N, N)),
        winds=[(0, 1, 1)],
        sweeps=6000,
        seed=11,
    ),
    # bimodal wind at 135 deg: long seif ridges
    "linear": dict(
        sand=lambda rng: rng.poisson(8, (N, N)),
        winds=[(0, 1, 4), (1, -1, 4)],
        sweeps=6000,
        seed=23,
    ),
    # starved sand supply on a hard reg: crescent barchans
    "barchan": dict(
        sand=lambda rng: blobs(rng, N, 26, 10, 26, 9),
        winds=[(0, 1, 1)],
        sweeps=5000,
        seed=37,
    ),
}


def main(name: str) -> None:
    cfg = FIELDS[name]
    rng = np.random.default_rng(cfg["seed"])
    sand = cfg["sand"](rng)
    t0 = time.time()
    h = simulate(
        sand,
        cfg["winds"],
        sweeps=cfg["sweeps"],
        cell_m=CELL_M,
        slab_m=SLAB_M,
        hop=5,
        seed=cfg["seed"],
        log_every=1000,
    )
    CACHE.mkdir(parents=True, exist_ok=True)
    np.save(CACHE / f"sim_{name}.npy", h)
    print(f"{name}: {time.time() - t0:.0f}s  relief {h.min():.1f}..{h.max():.1f} m")


if __name__ == "__main__":
    main(sys.argv[1])
