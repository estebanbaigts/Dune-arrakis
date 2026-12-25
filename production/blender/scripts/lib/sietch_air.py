"""Dust that turns in the sun, under the wells of the hall: for the film, laid over the pictures that Blender has made. Plain numpy and numba."""
from __future__ import annotations

import numba as nb
import numpy as np

import sietch as S

SUN = np.array([-0.10, -0.16, 1.0])


@nb.njit(fastmath=True, cache=True)
def _drops(out, far, X, z, size, light, k):
    h, w = far.shape
    for i in range(len(z)):
        x, y = X[i, 0], X[i, 1]
        if not (2 <= x < w - 3 and 2 <= y < h - 3) or far[int(y), int(x)] < z[i]:
            continue
        r = max(size[i] * k / z[i], 0.62)
        e = light[i] * min((size[i] * k / z[i] / r) ** 2, 1.0)
        n = int(2.5 * r) + 1
        for a in range(max(int(y) - n, 0), min(int(y) + n + 1, h)):
            for b in range(max(int(x) - n, 0), min(int(x) + n + 1, w)):
                g = e * np.exp(-((a + 0.5 - y) ** 2 + (b + 0.5 - x) ** 2) / (2 * (0.6 * r) ** 2))
                out[a, b, 0] += g
                out[a, b, 1] += 0.86 * g
                out[a, b, 2] += 0.66 * g


class Motes:
    def __init__(self, place, level, many=26000, seed=8):
        r = np.random.default_rng(seed)
        self.at0 = np.array([*place, level])
        where = np.array([(x - SUN[0] * 60, y - SUN[1] * 60, w) for x, y, w in S.WELLS])
        self.w = where[r.choice(3, many, p=where[:, 2] ** 2 / (where[:, 2] ** 2).sum())]
        self.z = 0.3 + 46 * r.random(many) ** 1.4
        self.a, self.d = r.uniform(0, 2 * np.pi, many), np.sqrt(r.random(many))
        self.turn, self.sink, self.beat = r.normal(0.05, 0.05, many), r.uniform(0.02, 0.10, many), r.uniform(0, 6.28, (many, 3))
        self.size = np.clip(0.0022 * (1 - r.random(many)) ** -0.42, 0, 0.012)
        self.light = 7.0 * r.uniform(0.3, 1.4, many)

    def over(self, px, far, q, k, t):
        """q: eye and axes of the camera; k: pixels for a distance of 1."""
        z = 0.2 + (self.z - 0.2 - self.sink * t) % 46
        a = self.a + self.turn * t
        d = self.w[:, 2] * 0.97 * self.d
        p = np.stack([self.w[:, 0] + d * np.cos(a), self.w[:, 1] + d * np.sin(a), z], -1) + SUN * (z * (1, 1, 0) if np.ndim(z) == 0 else np.stack([z, z, 0 * z], -1))
        p += 0.10 * np.sin(np.array([0.6, 0.5, 0.4]) * t + self.beat)
        M, h, w = np.array(q["axes"]), *far.shape
        v = (p + self.at0 - np.array(q["eye"])) @ M
        ok = v[:, 2] < -0.6
        v = v[ok]
        X = np.stack([w / 2 - k * v[:, 0] / v[:, 2], h / 2 + k * v[:, 1] / v[:, 2]], -1)
        wink = 0.55 + 0.45 * np.sin(2.1 * t * (0.6 + self.d) + self.beat[:, 0] * 3)                      # each turns, and catches the sun now and then
        out = np.ascontiguousarray(px, np.float32).copy()
        _drops(out, far.astype(np.float32), X, -v[:, 2], self.size[ok], (self.light * wink * np.clip(1.25 - z / 50, 0.3, 1))[ok], float(k))
        return out
