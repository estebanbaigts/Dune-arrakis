"""Sand that runs low over the ground in the wind, laid over a finished picture: thin sheets one behind the other, each hidden by what stands before it."""
from __future__ import annotations

import numba as nb
import numpy as np
from scipy.ndimage import gaussian_filter

N = 1024
NEAR, FAR = 1.4, 160.0


def clouds(seed=7):
    """A noise that closes on itself, long along the wind (columns)."""
    r = np.random.default_rng(seed)
    out = np.zeros((N, N))
    for size, k in ((40, 1.0), (16, 0.65), (6, 0.42), (2.2, 0.25)):
        q = gaussian_filter(r.normal(0, 1, (N, N)), (size * 0.55, size * 2.2), mode="wrap")
        out += k * q / q.std()
    out /= out.std()
    return np.clip(0.5 + 0.27 * out, 0, 1.4).astype(np.float32)


@nb.njit(parallel=True, fastmath=True, cache=True)
def _sheets(px, far, eye, A, k, depths, C, G, gx, gy, gc, wind, t, much, sun, light):
    h, w, _ = px.shape
    out = px.copy()
    n = C.shape[0]
    gh, gw = G.shape
    speed = np.sqrt(wind[0] ** 2 + wind[1] ** 2)
    ax, ay = wind[0] / speed, wind[1] / speed
    for i in nb.prange(h):
        for j in range(w):
            x, y = (j + 0.5 - w / 2) / k, (h / 2 - i - 0.5) / k
            d0 = A[0, 0] * x + A[0, 1] * y - A[0, 2]
            d1 = A[1, 0] * x + A[1, 1] * y - A[1, 2]
            d2 = A[2, 0] * x + A[2, 1] * y - A[2, 2]
            norm = np.sqrt(x * x + y * y + 1)
            fwd = 0.35 + 0.9 * max((d0 * sun[0] + d1 * sun[1] + d2 * sun[2]) / norm, 0.0) ** 3 + 0.35
            keep, add = 1.0, 0.0
            for s in range(len(depths)):
                d, step = depths[s], depths[s] * 0.42
                over = (far[i, j] - d) / (0.05 + 0.02 * d)
                if over <= 0:
                    break
                X, Y, Z = eye[0] + d0 * d, eye[1] + d1 * d, eye[2] + d2 * d
                u, v = (X - gx) / gc, (Y - gy) / gc
                if u < 0 or v < 0 or u > gw - 1.01 or v > gh - 1.01:
                    continue
                a, b = int(v), int(u)
                fa, fb = v - a, u - b
                g = (G[a, b] * (1 - fb) + G[a, b + 1] * fb) * (1 - fa) + (G[a + 1, b] * (1 - fb) + G[a + 1, b + 1] * fb) * fa
                up = max(Z - g, 0.0)
                along, side = X * ax + Y * ay, -X * ay + Y * ax
                # two layers of the noise that slide at two paces: streamers near the ground, a thinner dust higher
                q = 0.0
                for (sx, sy, pace, tall, m) in ((0.0105, 0.030, 1.0, 0.075, 1.0), (0.030, 0.085, 0.72, 0.42, 0.10)):
                    cu = ((along - speed * pace * t) / sx / 3.0 + 311.0 * s) % n
                    cv = ((side * 0.8 + up * 2.1) / sy * 3.0 + 173.0 * s) % n
                    a2, b2 = int(cv), int(cu)
                    f2, g2 = cv - a2, cu - b2
                    c = (C[a2, b2] * (1 - g2) + C[a2, (b2 + 1) % n] * g2) * (1 - f2) + (C[(a2 + 1) % n, b2] * (1 - g2) + C[(a2 + 1) % n, (b2 + 1) % n] * g2) * f2
                    q += m * max(c - 0.42, 0.0) ** 1.5 * 3.2 * np.exp(-up / tall)
                T = np.exp(-much * q * min(step, 3.0) * min(over, 1.0))
                add += keep * (1 - T)
                keep *= T
            for c in range(3):
                out[i, j, c] = px[i, j, c] * keep + add * light[c] * fwd
    return out


DEPTHS = np.geomspace(NEAR, FAR, 13)


def blown(px, far, camera, ground, t, much, wind, sun, light, C):
    """camera: (eye, axes 3x3, focal length in pixels). ground: (heights, x0, y0, cell). wind: metres per second (x, y). light: what a lit cloud of sand sends."""
    G, gx, gy, gc = ground
    eye, A, k = camera
    return _sheets(px.astype(np.float32), far.astype(np.float32), np.asarray(eye, float), np.asarray(A, float), float(k), DEPTHS, C, G.astype(np.float32), float(gx), float(gy), float(gc), np.asarray(wind, float), float(t), float(much), np.asarray(sun, float), np.asarray(light, float))
