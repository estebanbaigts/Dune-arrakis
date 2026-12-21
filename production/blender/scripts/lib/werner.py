"""
Aeolian dune simulation — slab model after Werner (1995), "Eolian dunes:
computer simulations and attractor interpretation", Geology 23(12).

Sand is a stack of slabs on a periodic grid. A random slab is lifted by the
wind, hops downwind by L cells and settles with a probability that depends on
the surface it lands on. Cells in the lee of a crest (shadow zone, 15 deg)
always trap sand, and any slope steeper than the angle of repose avalanches.
Those three rules alone grow barchans, transverse ridges, linear and star
dunes, with real slip faces and sinuous crests, depending on sand supply and
wind regime. The heightfields produced here are the raw material that Blender
turns into the Arrakis terrain.

Pure numpy + numba, runs on CPU. Deterministic for a given seed.
"""
from __future__ import annotations

import math
import numpy as np
from numba import njit


@njit(cache=True)
def _shadow_map(h, di, dj, slope_per_step, out):
    """out[i,j] = True when cell (i,j) lies in the wind shadow of an upwind crest.

    Shadow height s propagates downwind: s(x) = max(h(x - d), s(x - d)) - slope.
    The grid is periodic, so the recurrence is iterated until it settles.
    """
    n, m = h.shape
    s = np.full((n, m), -1e9)
    for _ in range(3):  # periodic wrap: a few passes are enough to converge
        if di != 0:
            i_range = range(n) if di > 0 else range(n - 1, -1, -1)
            for i in i_range:
                pi = (i - di) % n
                for j in range(m):
                    pj = (j - dj) % m
                    up = max(h[pi, pj], s[pi, pj]) - slope_per_step
                    if up > s[i, j]:
                        s[i, j] = up
        else:
            j_range = range(m) if dj > 0 else range(m - 1, -1, -1)
            for j in j_range:
                pj = (j - dj) % m
                for i in range(n):
                    up = max(h[i, pj], s[i, pj]) - slope_per_step
                    if up > s[i, j]:
                        s[i, j] = up
    for i in range(n):
        for j in range(m):
            out[i, j] = s[i, j] > h[i, j]


@njit(cache=True)
def _avalanche_down(h, i, j, max_diff, n, m):
    """A slab just landed on (i,j): roll it downhill while the slope exceeds repose."""
    for _ in range(4096):
        best = 0
        bi = -1
        bj = -1
        # 8-neighbourhood, diagonal differences scaled by sqrt(2)
        start = np.random.randint(8)
        for k in range(8):
            kk = (start + k) % 8
            if kk == 0:
                ni, nj, w = i - 1, j, 1.0
            elif kk == 1:
                ni, nj, w = i + 1, j, 1.0
            elif kk == 2:
                ni, nj, w = i, j - 1, 1.0
            elif kk == 3:
                ni, nj, w = i, j + 1, 1.0
            elif kk == 4:
                ni, nj, w = i - 1, j - 1, 1.41421356
            elif kk == 5:
                ni, nj, w = i - 1, j + 1, 1.41421356
            elif kk == 6:
                ni, nj, w = i + 1, j - 1, 1.41421356
            else:
                ni, nj, w = i + 1, j + 1, 1.41421356
            ni %= n
            nj %= m
            d = (h[i, j] - h[ni, nj]) / w
            if d > max_diff and d > best:
                best = d
                bi = ni
                bj = nj
        if bi < 0:
            return
        h[i, j] -= 1
        h[bi, bj] += 1
        i = bi
        j = bj


@njit(cache=True)
def _avalanche_up(h, i, j, max_diff, n, m):
    """A slab was removed at (i,j): neighbours that are now too steep slide in."""
    for _ in range(4096):
        best = 0
        bi = -1
        bj = -1
        start = np.random.randint(8)
        for k in range(8):
            kk = (start + k) % 8
            if kk == 0:
                ni, nj, w = i - 1, j, 1.0
            elif kk == 1:
                ni, nj, w = i + 1, j, 1.0
            elif kk == 2:
                ni, nj, w = i, j - 1, 1.0
            elif kk == 3:
                ni, nj, w = i, j + 1, 1.0
            elif kk == 4:
                ni, nj, w = i - 1, j - 1, 1.41421356
            elif kk == 5:
                ni, nj, w = i - 1, j + 1, 1.41421356
            elif kk == 6:
                ni, nj, w = i + 1, j - 1, 1.41421356
            else:
                ni, nj, w = i + 1, j + 1, 1.41421356
            ni %= n
            nj %= m
            d = (h[ni, nj] - h[i, j]) / w
            if d > max_diff and d > best:
                best = d
                bi = ni
                bj = nj
        if bi < 0:
            return
        h[bi, bj] -= 1
        h[i, j] += 1
        i = bi
        j = bj


@njit(cache=True)
def _sweep(h, shadow, picks, di, dj, hop, p_sand, p_bare, max_diff, bedrock, lateral):
    n, m = h.shape
    # unit vector perpendicular to the wind, used for lateral jitter of the hops
    pi_ = -dj
    pj_ = di
    for _ in range(picks):
        i = np.random.randint(n)
        j = np.random.randint(m)
        if h[i, j] <= bedrock[i, j]:
            continue
        if shadow[i, j]:
            continue
        h[i, j] -= 1
        _avalanche_up(h, i, j, max_diff, n, m)
        ci = i
        cj = j
        for _hops in range(10000):
            ci = (ci + di * hop) % n
            cj = (cj + dj * hop) % m
            # turbulence: saltating grains do not travel along perfect rows
            r = np.random.random()
            if r < lateral:
                ci = (ci + pi_) % n
                cj = (cj + pj_) % m
            elif r < 2.0 * lateral:
                ci = (ci - pi_) % n
                cj = (cj - pj_) % m
            if shadow[ci, cj]:
                p = 1.0
            elif h[ci, cj] > bedrock[ci, cj]:
                p = p_sand
            else:
                p = p_bare
            if np.random.random() < p:
                h[ci, cj] += 1
                _avalanche_down(h, ci, cj, max_diff, n, m)
                break


@njit(cache=True)
def _seed(s):
    np.random.seed(s)


def simulate(
    sand: np.ndarray,
    winds: list[tuple[int, int, int]],
    sweeps: int,
    cell_m: float,
    slab_m: float,
    hop: int = 5,
    p_sand: float = 0.6,
    p_bare: float = 0.4,
    repose_deg: float = 33.0,
    shadow_deg: float = 15.0,
    bedrock: np.ndarray | None = None,
    seed: int = 1,
    picks_per_sweep: float = 0.25,
    lateral: float = 0.2,
    log_every: int = 0,
) -> np.ndarray:
    """Run the slab model.

    sand    initial slab count per cell (int array, periodic)
    winds   list of (di, dj, sweeps_per_cycle): the wind regime. One entry is a
            unidirectional wind, two at an obtuse angle grow linear dunes,
            three or more grow star dunes.
    cell_m  horizontal size of a cell in metres
    slab_m  slab thickness in metres
    returns heights in metres (float32)
    """
    h = sand.astype(np.int32).copy()
    if bedrock is None:
        bedrock = np.zeros_like(h)
    bedrock = bedrock.astype(np.int32)
    max_diff = cell_m * math.tan(math.radians(repose_deg)) / slab_m
    shadow = np.zeros(h.shape, dtype=np.bool_)
    picks = int(h.size * picks_per_sweep)
    _seed(seed)
    cycle = []
    for di, dj, k in winds:
        cycle += [(di, dj)] * k
    for s in range(sweeps):
        di, dj = cycle[s % len(cycle)]
        step = math.hypot(di, dj)
        slope = step * cell_m * math.tan(math.radians(shadow_deg)) / slab_m
        _shadow_map(h, di, dj, slope, shadow)
        _sweep(h, shadow, picks, di, dj, hop, p_sand, p_bare, max_diff, bedrock, lateral)
        if log_every and (s + 1) % log_every == 0:
            print(f"  sweep {s + 1}/{sweeps}  max {h.max() * slab_m:.1f} m  mean {h.mean() * slab_m:.1f} m")
    return (h * slab_m).astype(np.float32)
