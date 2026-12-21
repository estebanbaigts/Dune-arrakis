"""Heightfield operators used to compose the Arrakis erg (numpy + numba).

All fields are float32 arrays in metres, indexed [row, col] = [y, x] with
row 0 at the south edge of the map (y = -half extent).
"""
from __future__ import annotations

import math
import numpy as np
from numba import njit, prange


# --------------------------------------------------------------------------- noise
def _fade(t):
    return t * t * t * (t * (t * 6 - 15) + 10)


def value_noise(shape, cells, rng, periodic=True):
    """Smooth value noise with `cells` lattice cells across the field (periodic)."""
    n, m = shape
    grid = rng.random((cells + 1, cells + 1)).astype(np.float32)
    if periodic:
        grid[-1, :] = grid[0, :]
        grid[:, -1] = grid[:, 0]
    y = np.linspace(0, cells, n, endpoint=False, dtype=np.float32)
    x = np.linspace(0, cells, m, endpoint=False, dtype=np.float32)
    yi = np.floor(y).astype(int)
    xi = np.floor(x).astype(int)
    yf = _fade(y - yi)[:, None]
    xf = _fade(x - xi)[None, :]
    a = grid[yi][:, xi]
    b = grid[yi][:, xi + 1]
    c = grid[yi + 1][:, xi]
    d = grid[yi + 1][:, xi + 1]
    return (a * (1 - xf) + b * xf) * (1 - yf) + (c * (1 - xf) + d * xf) * yf


def fbm(shape, base_cells, octaves, rng, gain=0.5, lacunarity=2):
    out = np.zeros(shape, np.float32)
    amp, cells, total = 1.0, base_cells, 0.0
    for _ in range(octaves):
        out += amp * (value_noise(shape, int(cells), rng) * 2 - 1)
        total += amp
        amp *= gain
        cells *= lacunarity
    return out / total


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------ thermal relax
@njit(parallel=True, cache=True)
def _thermal_step(h, out, talus, cell, rate):
    n, m = h.shape
    for i in prange(n):
        for j in range(m):
            hc = h[i, j]
            delta = 0.0
            for di in (-1, 0, 1):
                for dj in (-1, 0, 1):
                    if di == 0 and dj == 0:
                        continue
                    ii = min(max(i + di, 0), n - 1)
                    jj = min(max(j + dj, 0), m - 1)
                    dist = cell * (1.41421356 if (di != 0 and dj != 0) else 1.0)
                    lim = talus * dist
                    d = hc - h[ii, jj]
                    if d > lim:          # we are too high: give sand away
                        delta -= rate * (d - lim) / 8.0
                    elif -d > lim:       # neighbour too high: receive its sand
                        delta += rate * (-d - lim) / 8.0
            out[i, j] = hc + delta


def thermal_relax(h, cell_m, repose_deg=33.5, iterations=40, rate=0.5):
    """Granular relaxation: every slope steeper than the angle of repose avalanches.

    Mass conserving and symmetric, so slip faces settle on a straight 33-34 deg
    plane while crests stay sharp (they are never above the repose threshold).
    """
    talus = math.tan(math.radians(repose_deg))
    a = h.astype(np.float32).copy()
    b = np.empty_like(a)
    for _ in range(iterations):
        _thermal_step(a, b, talus, cell_m, rate)
        a, b = b, a
    return a


def slope_deg(h, cell):
    gy, gx = np.gradient(h, cell)
    return np.degrees(np.arctan(np.hypot(gx, gy)))


def hillshade(h, cell, az=300.0, alt=25.0, exaggeration=1.0):
    gy, gx = np.gradient(h * exaggeration, cell)
    slope = np.arctan(np.hypot(gx, gy))
    aspect = np.arctan2(-gx, gy)
    az, alt = math.radians(az), math.radians(alt)
    hs = math.sin(alt) * np.cos(slope) + math.cos(alt) * np.sin(slope) * np.cos(az - aspect)
    return np.clip(hs, 0, 1)
