"""The storms of Arrakis: how thick the dust stands in the air, over the whole planet."""
from __future__ import annotations

import numpy as np

import planet as G
from planet_paint import smooth

STORM = ((-21, 15), 1050.0)                                                                  # the great one: where, how far it reaches (km)


def storms(P, turned=0.0):
    """How thick the dust stands in the air: the great spiral, some fronts that come off the plains, a veil round the pole. turned: radians since then."""
    a, b = np.radians(STORM[0])
    c = np.array([np.cos(a) * np.sin(b), np.sin(a), np.cos(a) * np.cos(b)])
    e = np.cross([0, 1, 0], c)
    e /= np.linalg.norm(e)
    u = np.cross(c, e)
    x, y, z = P @ e, P @ u, P @ c
    r = G.R * np.arctan2(np.hypot(x, y), z) / STORM[1] * (1 + 0.10 * G.clouds(P, 7.0, 4, 801))
    t = np.arctan2(y, x) - turned / (0.25 + r)
    swirl = t + 2.7 * np.log(np.maximum(r, 0.02))                                           # the same place, before the wind wound it up
    Q = np.stack([np.cos(swirl) * 2.2, np.sin(swirl) * 2.2, 1.7 * np.log(np.maximum(r, 0.02))], 1).astype(np.float32)
    n = G.clouds(Q, 1.0, 6, 811, 0.50)
    fine = G.clouds(P, 34.0, 5, 821, 0.62)
    arms = 0.5 + 0.5 * np.cos(2 * swirl + 1.6 * n)
    body = (1 - smooth(0.30, 1.15, r + 0.16 * n)) * smooth(0.030, 0.075, r)
    T = 3.4 * body * np.clip(0.30 + 0.75 * arms * smooth(0.05, 0.5, r) + 0.75 * (1 - smooth(0.0, 0.38, r)) + 0.55 * n + 0.30 * fine, 0, None)
    # fronts: billows with a sharp edge ahead and a long tail behind
    W = G.moved(P, 3.0, 0.10, 831, 5)
    for lat, lon, w, long, way in ((33, 58, 260, 900, 0.5), (47, -22, 200, 700, -0.4), (-36, -75, 280, 1000, 0.3), (18, -128, 260, 900, 0.7), (-52, 150, 300, 1200, -0.3)):
        a, b = np.radians((lat, lon))
        c = np.array([np.cos(a) * np.sin(b), np.sin(a), np.cos(a) * np.cos(b)])
        e = np.cross([0, 1, 0], c)
        e /= np.linalg.norm(e)
        u = np.cross(c, e)
        near = W @ c > 0.8
        x, y = G.R * (W @ (e * np.cos(way) + u * np.sin(way))), G.R * (W @ (u * np.cos(way) - e * np.sin(way)))
        x = x + 0.00035 * y * y
        f = np.exp(-(y / long * 1.6) ** 2) * smooth(30, -10, x) * np.exp(np.minimum(x, 0) / w)
        T = T + near * 1.5 * f * np.clip(0.75 + 0.9 * G.clouds(P, 26.0, 6, 841, 0.6), 0, None)
    lat = np.degrees(np.arcsin(P[:, 1]))
    T = T + 0.55 * smooth(0.0, 0.7, G.clouds(P, 4.5, 6, 851, 0.55)) * np.exp(-((lat - 73) / 6) ** 2)
    return T.astype(np.float32)
