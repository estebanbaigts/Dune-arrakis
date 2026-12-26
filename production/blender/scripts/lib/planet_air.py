"""The air of Arrakis seen from space: a thin, blue-grey layer of gas, and the dust that the winds hold up, which gives the planet its amber rim.
Worked out for every pixel once Blender has drawn the ground: the same sums can be written in GLSL for the site."""
from __future__ import annotations

import numpy as np
from numba import njit, prange

TALL = 6.0                                                 # the air is drawn as many times too high as the ground is, or nobody would see it
GAS, DUST = 8.0 * TALL / 6000, 3.6 * TALL / 6000           # height at which half and more of it is gone, in radii
THICK_G = np.array([0.0065, 0.0095, 0.0140])                  # optical thickness, straight up: red, green, blue
THICK_D = np.array([0.105, 0.110, 0.120])
WHITE_D = np.array([0.97, 0.86, 0.66])                    # what the dust sends on of the light it stops
TOP = 1 + 6 * GAS


@njit(cache=True)
def _to_sun(r, mu, H):
    """How much more air than straight up lies towards the sun (Chapman, about)."""
    x = r / H
    c = np.sqrt(0.5 * np.pi * x)
    if mu >= 0:
        return c / ((c - 1) * mu + 1)
    s = np.sqrt(max(1 - mu * mu, 0.0))
    a = min(x * (1 - s), 50.0)
    return 2 * c * np.sqrt(s) * np.exp(a) - c / ((c - 1) * -mu + 1)


@njit(cache=True, parallel=True)
def air(eye, D, hit, sun, steps=40, thin=1.0):
    """eye, in radii; D: ways of the pixels; hit: how far the ground is (inf: none); sun: towards it.
    Gives the light the air adds, how much of the ground's is left, and how much of the sun's reaches the ground."""
    n = len(D)
    add, left, lit = np.zeros((n, 3), np.float32), np.ones((n, 3), np.float32), np.ones((n, 3), np.float32)
    for k in prange(n):
        d = D[k]
        b = eye[0] * d[0] + eye[1] * d[1] + eye[2] * d[2]
        c = eye[0] ** 2 + eye[1] ** 2 + eye[2] ** 2 - TOP * TOP
        q = b * b - c
        if q <= 0:
            continue
        t0, t1 = max(-b - np.sqrt(q), 0.0), min(-b + np.sqrt(q), hit[k])
        if t1 <= t0:
            continue
        mu = d[0] * sun[0] + d[1] * sun[1] + d[2] * sun[2]
        ray = 0.75 * (1 + mu * mu) / (4 * np.pi)
        g = 0.62
        mie = (0.75 * (1 - g * g) / (1 + g * g - 2 * g * mu) ** 1.5 + 0.25 * (1 - 0.09) / (1 + 0.09 + 0.6 * mu) ** 1.5) / (4 * np.pi)
        THICK_G_, THICK_D_ = THICK_G * thin, THICK_D * thin
        tg, td, dt = 0.0, 0.0, (t1 - t0) / steps
        for i in range(steps):
            t = t0 + (i + 0.5) * dt
            x, y, z = eye[0] + d[0] * t, eye[1] + d[1] * t, eye[2] + d[2] * t
            r = np.sqrt(x * x + y * y + z * z)
            h = max(r - 1, 0.0)
            pg, pd = np.exp(-h / GAS) / GAS * dt, np.exp(-h / DUST) / DUST * dt
            ms = (x * sun[0] + y * sun[1] + z * sun[2]) / r
            sg, sd = np.exp(-h / GAS) * _to_sun(r, ms, GAS), np.exp(-h / DUST) * _to_sun(r, ms, DUST)
            tg, td = tg + 0.5 * pg, td + 0.5 * pd
            for c_ in range(3):
                T = np.exp(-THICK_G_[c_] * (tg + sg) - THICK_D_[c_] * (td + sd))
                more = 0.10 * np.exp(-THICK_G_[c_] * tg - THICK_D_[c_] * td) * max(0.0, min(1.0, (ms + 0.12) / 0.5)) / (4 * np.pi)       # light that the air has already sent about
                add[k, c_] += (THICK_G_[c_] * pg * (ray * T + more) + THICK_D_[c_] * WHITE_D[c_] * pd * (mie * T + more))
            tg, td = tg + 0.5 * pg, td + 0.5 * pd
        for c_ in range(3):
            left[k, c_] = np.exp(-THICK_G_[c_] * tg - THICK_D_[c_] * td)
        if hit[k] < 1e9:
            x, y, z = eye[0] + d[0] * hit[k], eye[1] + d[1] * hit[k], eye[2] + d[2] * hit[k]
            r = np.sqrt(x * x + y * y + z * z)
            ms = (x * sun[0] + y * sun[1] + z * sun[2]) / r
            for c_ in range(3):
                lit[k, c_] = np.exp(-THICK_G_[c_] * _to_sun(1.0, ms, GAS) - 0.8 * THICK_D_[c_] * _to_sun(1.0, ms, DUST))
    return add, left, lit


def tone(v, stops=0.0):
    """Linear light to the screen, highlights rolled off softly (AgX, after its polynomial fit), a little more contrast."""
    A = np.array([[0.842479062253094, 0.0784335999999992, 0.0792237451477643], [0.0423282422610123, 0.878468636469772, 0.0791661274605434], [0.0423756549057051, 0.0784336, 0.879142973793104]])
    B = np.linalg.inv(A)
    x = np.maximum(v * 2.0 ** stops, 1e-10) @ A.T
    x = np.clip((np.log2(x) + 12.47393) / (4.026069 + 12.47393), 0, 1)
    x = 15.5 * x ** 6 - 40.14 * x ** 5 + 31.96 * x ** 4 - 6.868 * x ** 3 + 0.4298 * x ** 2 + 0.1191 * x - 0.00232
    x = np.clip(x, 0, 1)
    y = (x @ np.array([0.2126, 0.7152, 0.0722]))[..., None]
    x = np.clip(x, 0, 1) ** 1.45
    x = y ** 1.45 + 1.30 * (x - y ** 1.45)
    return np.clip(np.clip(x @ B.T, 0, 1), 0, 1)
