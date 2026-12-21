"""Deterministic noise evaluated at world coordinates (metres).

Evaluating everything from world coordinates lets the hero terrain (2 m/px)
and the far field (16 m/px) agree exactly wherever they overlap.
"""
from __future__ import annotations

import numpy as np


def _hash2(ix, iy, seed):
    h = (ix.astype(np.int64) * 374761393 + iy.astype(np.int64) * 668265263 + seed * 2147483647) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    h = h ^ (h >> 16)
    return (h & 0xFFFFFF).astype(np.float32) / float(0xFFFFFF)


def value_noise(x, y, scale, seed=0):
    """Quintic value noise in [0, 1] with lattice spacing `scale` metres."""
    fx = x / scale
    fy = y / scale
    ix = np.floor(fx)
    iy = np.floor(fy)
    tx = (fx - ix).astype(np.float32)
    ty = (fy - iy).astype(np.float32)
    tx = tx * tx * tx * (tx * (tx * 6 - 15) + 10)
    ty = ty * ty * ty * (ty * (ty * 6 - 15) + 10)
    ix = ix.astype(np.int64)
    iy = iy.astype(np.int64)
    a = _hash2(ix, iy, seed)
    b = _hash2(ix + 1, iy, seed)
    c = _hash2(ix, iy + 1, seed)
    d = _hash2(ix + 1, iy + 1, seed)
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty


def fbm(x, y, scale, octaves=5, seed=0, gain=0.5, lacunarity=2.0):
    """Fractal sum, roughly in [-1, 1]."""
    out = np.zeros(np.broadcast(x, y).shape, np.float32)
    amp, total = 1.0, 0.0
    for o in range(octaves):
        out += amp * (value_noise(x, y, scale, seed + o * 101) * 2 - 1)
        total += amp
        amp *= gain
        scale /= lacunarity
    return out / total


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)
