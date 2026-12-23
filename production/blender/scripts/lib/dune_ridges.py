"""Ridges sculpted by hand: the ring of great dunes around the worm's arena.

A ridge is a crest line that knows its height all along, between two hollow
flanks, each with its own slope.
"""
from __future__ import annotations

import math

import numpy as np
from numba import njit, prange


@njit(cache=True, fastmath=True)
def _join(a, v, k):
    """The higher of the two, over a rounded fold `k` metres deep; next to nothing where the dune thins out."""
    k = min(k, 0.25 * v + 0.05)
    h = min(max(0.5 + 0.5 * (v - a) / k, 0.0), 1.0)
    return a + (v - a) * h + k * h * (1.0 - h)


@njit(parallel=True, cache=True, fastmath=True)
def _ridge(out, x0, y0, step, crest, steep, gentle, blend):
    """Lays one ridge on `out`: a knife edge between two hollow flanks."""
    n, m = out.shape
    top = crest[:, 2].max()
    reach = top * max(steep, gentle)
    j0, j1 = max(int((crest[:, 0].min() - reach - x0) / step), 0), min(int((crest[:, 0].max() + reach - x0) / step) + 2, m)
    i0, i1 = max(int((crest[:, 1].min() - reach - y0) / step), 0), min(int((crest[:, 1].max() + reach - y0) / step) + 2, n)
    for i in prange(i0, i1):
        for j in range(j0, j1):
            px, py = x0 + j * step, y0 + i * step
            v = 0.0
            for k in range(crest.shape[0] - 1):
                ax, ay = crest[k, 0], crest[k, 1]
                tx, ty = crest[k + 1, 0] - ax, crest[k + 1, 1] - ay
                g = min(max(((px - ax) * tx + (py - ay) * ty) / (tx * tx + ty * ty + 1e-9), 0.0), 1.0)
                h = crest[k, 2] * (1 - g) + crest[k + 1, 2] * g
                if h <= v:
                    continue
                ex, ey = px - ax - g * tx, py - ay - g * ty
                w = h * (gentle if tx * ey - ty * ex > 0 else steep)
                d = math.sqrt(ex * ex + ey * ey)
                if d < w:
                    v = max(v, h * (1 - d / w) ** 1.3)
            if v > 0.02:
                out[i, j] = _join(out[i, j], v, blend)


def carve(crests, x, y, step, blend):
    """The relief of these ridges on a regular grid."""
    out = np.zeros(x.shape, np.float64)
    for crest, one, other in crests:
        _ridge(out, float(x[0, 0]), float(y[0, 0]), step, crest, one, other, blend)
    return out.astype(np.float32)
