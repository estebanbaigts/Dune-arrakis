"""Light in the sand that hangs in the air, and the picture of it. Plain numpy and numba, no Blender.

The sun is followed through the cloud on a grid turned towards it: each grain knows how much sand, and whether the worm, stands between it and the
sun. Seen from the camera, slice by slice from the nearest to the farthest: the dust as a body (sand_dust), then the heavy grains one over the other, hidden by
whatever is in front of them. The same grid says how much sun is left on the ground and on the hide."""
from __future__ import annotations

import math
import time

import numba as nb
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates, maximum_filter, minimum_filter, zoom

import sand_burst as B
import sand_dust
from rock import fbm

SAND = np.array([0.64, 0.475, 0.285])                      # what a thick cloud of it sends back
SPICE = np.array([0.52, 0.25, 0.10])
PASSES = ((0.66, 1.0, 0.80), (0.27, 0.40, 1.15), (0.10, 0.12, 1.7))      # light that met one grain, a few, many: share, how fast it dies out, how much it takes the colour


@nb.njit(parallel=True, fastmath=True, cache=True)
def _lay(p, area, n, basis, o, cell, shape, T=4):
    """Square metres of sand in each cell of the grid turned to the sun."""
    X, Y, Z = shape
    S = np.zeros((T, X, Y, Z), np.float32)
    for t in nb.prange(T):
        for q in range(n * t // T, n * (t + 1) // T):
            if area[q] <= 0:
                continue
            c = [0.0, 0.0, 0.0]
            for e in range(3):
                c[e] = ((p[q, 0] * basis[e, 0] + p[q, 1] * basis[e, 1] + p[q, 2] * basis[e, 2]) - o[e]) / cell[e]
            i, j, k = int(c[0]), int(c[1]), int(c[2])
            if c[0] < 0 or c[1] < 0 or c[2] < 0 or i > X - 2 or j > Y - 2 or k > Z - 2:
                continue
            f, g, h = c[0] - i, c[1] - j, c[2] - k
            for b in range(8):
                S[t, i + (b & 1), j + ((b >> 1) & 1), k + (b >> 2)] += area[q] * (f if b & 1 else 1 - f) * (g if b & 2 else 1 - g) * (h if b & 4 else 1 - h)
    out = np.zeros(shape, np.float32)
    for i in nb.prange(X):
        for t in range(T):
            out[i] += S[t, i]
    return out


@nb.njit(parallel=True, fastmath=True, cache=True)
def _hidden(D, x1, cell1, basis, o, cell, shape):
    """Cells inside the worm (0..1)."""
    X, Y, Z = shape
    out = np.zeros(shape, np.float32)
    for i in nb.prange(X):
        for j in range(Y):
            for k in range(Z):
                a, b, c = o[0] + i * cell[0], o[1] + j * cell[1], o[2] + k * cell[2]
                x = a * basis[0, 0] + b * basis[1, 0] + c * basis[2, 0]
                y = a * basis[0, 1] + b * basis[1, 1] + c * basis[2, 1]
                z = a * basis[0, 2] + b * basis[1, 2] + c * basis[2, 2]
                if z < -40 or abs(x) > 1090 or abs(y) > 1090:
                    continue
                d = B._at(D, (x - x1[0]) / cell1, (y - x1[1]) / cell1, (z - x1[2]) / cell1)
                out[i, j, k] = min(max(-0.12 * (d + 5.0), 0.0), 1.0)
    return out


@nb.njit(parallel=True, fastmath=True, cache=True)
def _read(A, p, basis, o, cell):
    out = np.empty(len(p), np.float32)
    for q in nb.prange(len(p)):
        c = [0.0, 0.0, 0.0]
        for e in range(3):
            c[e] = ((p[q, 0] * basis[e, 0] + p[q, 1] * basis[e, 1] + p[q, 2] * basis[e, 2]) - o[e]) / cell[e]
        out[q] = B._at(A, c[0], c[1], c[2])
    return out


@nb.njit(fastmath=True, cache=True)
def _order(d, lo, hi, bins=8192):
    """Nearest first."""
    k = np.empty(len(d), np.int32)
    n = np.zeros(bins + 1, np.int64)
    s = bins / np.log(hi / lo)
    for i in range(len(d)):
        k[i] = min(max(int(np.log(d[i] / lo) * s), 0), bins - 1)
        n[k[i] + 1] += 1
    for i in range(bins):
        n[i + 1] += n[i]
    out = np.empty(len(d), np.int64)
    for i in range(len(d)):
        out[n[k[i]]] = i
        n[k[i]] += 1
    return out


@nb.njit(parallel=True, fastmath=True, cache=True)
def _over(C, V, X, Y, D, S, tau, L, far, rim, C2, V2, far2, T=16):
    """Grains, nearest first, laid behind those that are already there: where, how far, how wide (pixels), how thick in the middle, what light they send.
    C2, V2, far2: the same picture without the blocks, only where `rim` says that a block fills a part of the pixel."""
    h, w = V.shape
    for t in nb.prange(T):
        a, b, across = h * t // T, h * (t + 1) // T, np.empty(400, np.float32)
        for q in range(len(X)):
            r = 2.3 * S[q]
            y0, y1 = max(int(np.ceil(Y[q] - r)), a), min(int(np.floor(Y[q] + r)), b - 1)
            if y0 > y1:
                continue
            x0, x1 = max(int(np.ceil(X[q] - r)), 0), min(int(np.floor(X[q] + r)), w - 1)
            e = -0.5 / (S[q] * S[q])
            for j in range(x0, x1 + 1):
                across[j - x0] = np.exp(e * (j - X[q]) ** 2)
            l0, l1, l2, d = L[q, 0], L[q, 1], L[q, 2], D[q]
            for i in range(y0, y1 + 1):
                row = tau[q] * np.exp(e * (i - Y[q]) ** 2)
                for j in range(x0, x1 + 1):
                    if rim[i, j]:
                        v = V2[i, j]
                        f = far2[i, j] - d
                        if v >= 0.004 and f >= 0:
                            k = row * across[j - x0] * min(f * 0.0714, 1.0)
                            m = v * k * (1 - k * (0.5 - 0.1667 * k))
                            C2[i, j, 0] += m * l0
                            C2[i, j, 1] += m * l1
                            C2[i, j, 2] += m * l2
                            V2[i, j] = v - m
                    v = V[i, j]
                    f = far[i, j] - d
                    if v < 0.004 or f < 0:
                        continue
                    k = row * across[j - x0] * min(f * 0.0714, 1.0)                        # it melts into what it touches
                    m = v * k * (1 - k * (0.5 - 0.1667 * k))
                    C[i, j, 0] += m * l0
                    C[i, j, 1] += m * l1
                    C[i, j, 2] += m * l2
                    V[i, j] = v - m


class Light:
    """The sun and the sky through the sand at this moment. to_sun, behind (away from what the camera looks at): in the worm's axes."""

    def __init__(self, burst, to_sun, behind, cell=(8.0, 8.0, 16.0)):
        w = np.asarray(to_sun, float)
        u = np.cross((0, 0, 1), w)
        u /= np.linalg.norm(u)
        self.basis = np.stack([u, np.cross(w, u), w])
        n = burst.n
        self.cell, self.o = np.array(cell), np.array([-1250.0, -350.0, -1300.0])
        shape = (int(2500 / cell[0]), int(2350 / cell[1]), int(2900 / cell[2]))
        S = _lay(burst.x, burst.area, n, self.basis, self.o, self.cell, shape)
        k = np.flatnonzero(burst.blocks.alive)
        if len(k):                                                                           # the blocks cast their shade too
            q = (burst.blocks.x[k][:, None] + burst.blocks.r[k][:, None, None] * burst.blocks.heart).reshape(-1, 3).astype(np.float32)
            S += _lay(q, np.repeat(6.0 * burst.blocks.r[k] ** 2 / len(burst.blocks.heart), len(burst.blocks.heart)).astype(np.float32), len(q), self.basis, self.o, self.cell, shape, 1)
        a = gaussian_filter(S, (1.3, 1.3, 0.7)) / (cell[0] * cell[1])
        self.through = np.cumsum(a[:, :, ::-1], 2)[:, :, ::-1] - 0.5 * a                       # from the sun down to here
        b = _hidden(burst.D, burst.x1, burst.cell1, self.basis, self.o, self.cell, shape)
        self.shut = gaussian_filter(np.minimum(np.cumsum(b[:, :, ::-1], 2)[:, :, ::-1], 1.0), (0.8, 0.8, 0))
        self.flat, self.c2, self.o2 = np.eye(3), np.array([14.0, 14.0, 14.0]), np.array([-1106.0, -1106.0, -14.0])
        s = gaussian_filter(_lay(burst.x, burst.area, n, self.flat, self.o2, self.c2, (158, 158, 124)), 0.8) / 196.0
        self.above = np.cumsum(s[:, :, ::-1], 2)[:, :, ::-1] - 0.5 * s
        w = np.array([behind[0], behind[1], 0.0])                                             # the sky behind the camera, half way up: it models what the sun does not reach
        w = 0.80 * w / np.linalg.norm(w) + (0, 0, 0.60)
        u = np.cross((0, 0, 1), w)
        u /= np.linalg.norm(u)
        self.tilt, self.c3, self.o3 = np.stack([u, np.cross(w, u), w]), np.array([14.0, 14.0, 18.0]), np.array([-1300.0, -700.0, -1100.0])
        s = gaussian_filter(_lay(burst.x, burst.area, n, self.tilt, self.o3, self.c3, (186, 186, 128)), 0.8) / 196.0
        self.side = np.cumsum(s[:, :, ::-1], 2)[:, :, ::-1] - 0.5 * s

    def on_grains(self, p):
        return _read(self.through, p, self.basis, self.o, self.cell), 1 - _read(self.shut, p, self.basis, self.o, self.cell), _read(self.above, p, self.flat, self.o2, self.c2)

    def on_surface(self, p):
        """Share of the sun, and of the sky, left on a surface."""
        q = p + self.basis[2] * 22.0
        return np.exp(-0.9 * _read(self.through, q.astype(np.float32), self.basis, self.o, self.cell)), 0.45 + 0.55 * np.exp(-0.35 * _read(self.above, (p + (0, 0, 20)).astype(np.float32), self.flat, self.o2, self.c2))


@nb.njit(parallel=True, fastmath=True, cache=True)
def _depth(x, area, n, eye, back, close, T=64):
    """How far each grain is, -1 when it is not there; and how many there are at each distance."""
    d, H = np.empty(n, np.float32), np.zeros((T, 256), np.int64)
    s = 256 / np.log(6000.0 / close)
    for t in nb.prange(T):
        for q in range(n * t // T, n * (t + 1) // T):
            e = -((x[q, 0] - eye[0]) * back[0] + (x[q, 1] - eye[1]) * back[1] + (x[q, 2] - eye[2]) * back[2])
            d[q] = e if area[q] > 0 and e > close else -1.0
            if d[q] > 0:
                H[t, min(int(np.log(e / close) * s), 255)] += 1
    out = np.zeros(256, np.int64)
    for t in range(T):
        out += H[t]
    return d, out


@nb.njit(parallel=True, fastmath=True, cache=True)
def _see(idx, start, x, v, go, vt, area, size, own, tint, off, V, solid, eye, M, f, jolt, close, T1, S1, B1, o1, c1, T2, o2, c2, T3, B3, o3, c3, ts, E, sky, haze, vis, sand, spice, passes, apart):
    """The grains idx, each cut into pieces (start: where its pieces go): where each is in the picture, how far (0: not seen), how wide in pixels, how thick, what
    light comes from it. V: what is still to be seen behind the nearer ones."""
    h, w = V.shape
    N = start[-1]
    X, Y, D, S, A, L = np.empty(N, np.float32), np.empty(N, np.float32), np.zeros(N, np.float32), np.empty(N, np.float32), np.empty(N, np.float32), np.empty((N, 3), np.float32)
    for n in nb.prange(len(idx)):
        q = idx[n]
        x0, x1, x2 = x[q, 0], x[q, 1], x[q, 2]
        r0, r1, r2 = x0 - eye[0], x1 - eye[1], x2 - eye[2]
        d = -(r0 * M[2, 0] + r1 * M[2, 1] + r2 * M[2, 2])
        if d < close:
            continue
        cut = start[n + 1] - start[n]                                                      # its pieces, one after the other along its way while the shutter is open
        wide = max(size[q], 0.60 * d / f, np.sqrt(area[q] / cut / 0.25))                   # a piece never stops more than a few hundredths of the light: no dots
        s = min(wide * f / d, 80.0)
        k = min(1.1 + 0.55 * size[q], 0.004 * d + 0.25) if apart == 0 else min(max(1.1 + 0.55 * size[q], apart), 0.012 * d + 0.25)      # how far from one another
        room = 2.3 * s + 2.5 * k * f / d
        px = w / 2 - 0.5 + f * (r0 * M[0, 0] + r1 * M[0, 1] + r2 * M[0, 2]) / d
        py = h / 2 - 0.5 - f * (r0 * M[1, 0] + r1 * M[1, 1] + r2 * M[1, 2]) / d
        if px < -room or py < -room or px > w - 1 + room or py > h - 1 + room:
            continue
        if s < 12:                                                                        # hidden by what is in front of it, all round: no need to light it
            hidden = 0
            for u in range(5):
                i = min(max(int(py + (room if u == 1 else (-room if u == 2 else 0.0)) + 0.5), 0), h - 1)
                j = min(max(int(px + (room if u == 3 else (-room if u == 4 else 0.0)) + 0.5), 0), w - 1)
                hidden += V[i, j] < 0.004 or solid[i, j] < d - 30
            if hidden == 5:
                continue
        g0, g1, g2 = ((x0 * B1[0, 0] + x1 * B1[0, 1] + x2 * B1[0, 2] - o1[0]) / c1[0], (x0 * B1[1, 0] + x1 * B1[1, 1] + x2 * B1[1, 2] - o1[1]) / c1[1],
                      (x0 * B1[2, 0] + x1 * B1[2, 1] + x2 * B1[2, 2] - o1[2]) / c1[2])
        through, open_ = B._at(T1, g0, g1, g2), 1 - B._at(S1, g0, g1, g2)
        above = B._at(T2, (x0 - o2[0]) / c2[0], (x1 - o2[1]) / c2[1], (x2 - o2[2]) / c2[2])
        far = np.sqrt(r0 * r0 + r1 * r1 + r2 * r2)
        t = (r0 * ts[0] + r1 * ts[1] + r2 * ts[2]) / far                                  # 1: the sun is right behind it
        glow = 0.72 + 0.55 * (0.5 + 0.5 * t) ** 2 + 1.5 * max(t, 0.0) ** 9
        veil = np.exp(-far / vis)
        beside = B._at(T3, (x0 * B3[0, 0] + x1 * B3[0, 1] + x2 * B3[0, 2] - o3[0]) / c3[0], (x0 * B3[1, 0] + x1 * B3[1, 1] + x2 * B3[1, 2] - o3[1]) / c3[1],
                       (x0 * B3[2, 0] + x1 * B3[2, 1] + x2 * B3[2, 2] - o3[2]) / c3[2])
        shade = 0.13 + 0.42 * np.exp(-0.30 * above) + 0.62 * np.exp(-0.42 * beside)
        l0 = l1 = l2 = 0.0
        for m in range(3):
            col = sand[m] * (1 - tint[q]) + spice[m] * tint[q]
            c = 0.0
            for u in range(len(passes)):
                c += passes[u, 0] * (glow if u == 0 else 1.0) * np.exp(-passes[u, 1] * through) * col ** passes[u, 2]
            c = (c * open_ * E[m] + col * (sky[m] * shade + 0.10 * E[m] * shade)) * veil + haze[m] * (1 - veil)
            if m == 0:
                l0 = c
            elif m == 1:
                l1 = c
            else:
                l2 = c
        thick = area[q] / cut / (6.2832 * wide * wide) * min((d - close) / (1.6 * close), 1.0)
        pick = int(own[q] * 1e6)
        for j in range(cut):
            i = start[n] + j
            e = off[(q * 4 + j + pick) % len(off)]
            jot = ((j + own[q] * 7.3 % 1.0) / cut - 0.5) * jolt
            a, b, c = r0 + e[0] * k + (v[q, 0] - go[0]) * jot, r1 + e[1] * k + (v[q, 1] - go[1]) * jot, r2 + e[2] * k + (v[q, 2] - go[2]) * jot
            d = -(a * M[2, 0] + b * M[2, 1] + c * M[2, 2])
            if d < close:
                continue
            X[i] = w / 2 - 0.5 + f * (a * M[0, 0] + b * M[0, 1] + c * M[0, 2]) / d
            Y[i] = h / 2 - 0.5 - f * (a * M[1, 0] + b * M[1, 1] + c * M[1, 2]) / d
            S[i], A[i], D[i] = s, thick, d
            L[i, 0], L[i, 1], L[i, 2] = l0, l1, l2
    return X, Y, D, S, A, L


@nb.njit(fastmath=True, inline="always")
def _crust(x, y, z, N, H, k):
    """How far from the skin of a block (its own axes; its size is about 1): flat cuts with worn edges, and lumps."""
    a = np.sqrt(x * x + y * y + z * z) - 1.5
    for i in range(H.shape[1]):
        d = N[k, i, 0] * x + N[k, i, 1] * y + N[k, i, 2] * z - H[k, i]
        u = min(max(0.5 + 0.5 * (d - a) / 0.10, 0.0), 1.0)
        a = a * (1 - u) + d * u + 0.10 * u * (1 - u)
    if a > 0.30 or a < -0.30:
        return a
    return a + 0.34 * (fbm(1.9 * x + 5.1 * k, 1.9 * y, 1.9 * z, 31, 4) - 0.5)


@nb.njit(parallel=True, fastmath=True, cache=True)
def _solids(c, v, r, Q, kind, N, H, sunlit, skylit, fog, eye, M, f, h, w, far, jolt, ts, E, sky, haze, sand, T=24):
    """The blocks, nearest first: their colour times their share of each pixel, that share, how far."""
    C, K, D = np.zeros((h, w, 3), np.float32), np.zeros((h, w), np.float32), np.full((h, w), 1e9, np.float32)
    spots = np.array([(-0.375, -0.125, -0.40), (0.125, -0.375, 0.08), (0.375, 0.125, -0.16), (-0.125, 0.375, 0.40), (-0.02, 0.02, 0.24), (0.30, -0.32, -0.28)])
    for t in nb.prange(T):
        a, b = h * t // T, h * (t + 1) // T
        for q in range(len(r)):
            o = c[q] - eye
            d = -(o[0] * M[2, 0] + o[1] * M[2, 1] + o[2] * M[2, 2])
            px, py = w / 2 - 0.5 + f * (o[0] * M[0, 0] + o[1] * M[0, 1] + o[2] * M[0, 2]) / d, h / 2 - 0.5 - f * (o[0] * M[1, 0] + o[1] * M[1, 1] + o[2] * M[1, 2]) / d
            go = np.sqrt(v[q, 0] ** 2 + v[q, 1] ** 2 + v[q, 2] ** 2) * 0.5 * jolt
            R = (1.55 * r[q] + go) * f / d + 1
            y0, y1, x0, x1 = max(int(py - R), a), min(int(py + R) + 1, b - 1), max(int(px - R), 0), min(int(px + R) + 1, w - 1)
            if y0 > y1 or x0 > x1:
                continue
            for i in range(y0, y1 + 1):
                for j in range(x0, x1 + 1):
                    if K[i, j] > 0.995 or far[i, j] < d - r[q]:
                        continue
                    hit = 0
                    s0 = s1 = s2 = 0.0
                    for s in range(len(spots)):
                        X, Y, w_ = (j + spots[s, 0] - w / 2 + 0.5) / f, -(i + spots[s, 1] - h / 2 + 0.5) / f, spots[s, 2] * jolt
                        g = [0.0, 0.0, 0.0]
                        p = [0.0, 0.0, 0.0]
                        for e in range(3):
                            g[e] = X * M[0, e] + Y * M[1, e] - M[2, e]
                            p[e] = eye[e] - c[q, e] - v[q, e] * w_
                        P = [0.0, 0.0, 0.0]
                        G = [0.0, 0.0, 0.0]
                        for e in range(3):                                                 # in its own axes
                            P[e] = (Q[q, 0, e] * p[0] + Q[q, 1, e] * p[1] + Q[q, 2, e] * p[2]) / r[q]
                            G[e] = (Q[q, 0, e] * g[0] + Q[q, 1, e] * g[1] + Q[q, 2, e] * g[2]) / r[q]
                        gg = G[0] ** 2 + G[1] ** 2 + G[2] ** 2
                        pg = P[0] * G[0] + P[1] * G[1] + P[2] * G[2]
                        z = pg * pg - gg * (P[0] ** 2 + P[1] ** 2 + P[2] ** 2 - 2.4)
                        if z <= 0:
                            continue
                        z = np.sqrt(z)
                        l, end, long = (-pg - z) / gg, (-pg + z) / gg, np.sqrt(gg)
                        k, found = kind[q], False
                        for _ in range(16):
                            m = _crust(P[0] + l * G[0], P[1] + l * G[1], P[2] + l * G[2], N, H, k)
                            if m < 0.02:
                                found = True
                                break
                            l += 0.85 * m / long
                            if l > end:
                                break
                        if not found:
                            continue
                        y = [P[0] + l * G[0], P[1] + l * G[1], P[2] + l * G[2]]
                        e_ = 0.05
                        m = _crust(y[0], y[1], y[2], N, H, k)
                        n0, n1, n2 = _crust(y[0] + e_, y[1], y[2], N, H, k) - m, _crust(y[0], y[1] + e_, y[2], N, H, k) - m, _crust(y[0], y[1], y[2] + e_, N, H, k) - m
                        l_ = 1 / np.sqrt(n0 * n0 + n1 * n1 + n2 * n2 + 1e-12)
                        u0, u1, u2 = (Q[q, 0, 0] * n0 + Q[q, 0, 1] * n1 + Q[q, 0, 2] * n2) * l_, (Q[q, 1, 0] * n0 + Q[q, 1, 1] * n1 + Q[q, 1, 2] * n2) * l_, (Q[q, 2, 0] * n0 + Q[q, 2, 1] * n1 + Q[q, 2, 2] * n2) * l_
                        face = max(u0 * ts[0] + u1 * ts[1] + u2 * ts[2], 0.0) * sunlit[q]
                        dome = (0.46 + 0.34 * u2) * skylit[q]
                        beds = 0.52 + 0.55 * fbm(0.8 * y[0] + 3.7 * k, 0.8 * y[1], 6.0 * y[2], 33, 3)          # the layers it was laid in
                        hit += 1
                        s0 += sand[0] * beds * (face * E[0] + dome * sky[0] + 0.05 * E[0] * skylit[q]) * fog[q] + haze[0] * (1 - fog[q])
                        s1 += sand[1] * beds * (face * E[1] + dome * sky[1] + 0.05 * E[1] * skylit[q]) * fog[q] + haze[1] * (1 - fog[q])
                        s2 += sand[2] * beds * (face * E[2] + dome * sky[2] + 0.05 * E[2] * skylit[q]) * fog[q] + haze[2] * (1 - fog[q])
                    if hit:
                        m = (1 - K[i, j]) / len(spots)
                        C[i, j, 0] += m * s0
                        C[i, j, 1] += m * s1
                        C[i, j, 2] += m * s2
                        if K[i, j] < 0.01:
                            D[i, j] = d
                        K[i, j] += m * hit
    return C, K, D


@nb.njit(parallel=True, fastmath=True, cache=True)
def _drift(C, V, far, F, afar=1500.0, most=28):
    """Each pixel gets the dust that goes by it while the shutter is open. F: how far that goes, in pixels. The dust seen in front of a block, or of somebody, is not
    the dust that is seen beside them: each keeps to its own side. afar: things beyond it are all one background. C: five values (sand_dust.march)."""
    h, w = V.shape
    out, left = np.empty((h, w, 3), np.float32), np.empty((h, w), np.float32)
    for i in nb.prange(h):
        for j in range(w):
            fx, fy = F[i, j, 0], F[i, j, 1]
            m = min(int(np.sqrt(fx * fx + fy * fy) / 1.6) + 1, most)
            c0, c1, c2, v, n = C[i, j, 0], C[i, j, 1], C[i, j, 2], V[i, j], 1.0
            if m > 1:
                jot, here = ((i * 12.9898 + j * 78.233) * 43758.5453) % 1.0, far[i, j]
                n *= 0.02
                c0, c1, c2, v = c0 * n, c1 * n, c2 * n, v * n
                for q in range(m):
                    k = (q + jot) / m - 0.5
                    y, x = min(max(i + k * fy, 0.0), h - 1.001), min(max(j + k * fx, 0.0), w - 1.001)
                    a, b = int(y), int(x)
                    f, g = y - a, x - b
                    for e in range(4):
                        p, r = a + (e & 1), b + (e >> 1)
                        d = far[p, r]
                        if not ((d > 0.8 * here and here > 0.8 * d) or (V[p, r] < 0.03 and C[p, r, 3] < here * C[p, r, 4]) or (d > afar and here > afar)):
                            continue
                        u = (f if e & 1 else 1 - f) * (g if e >> 1 else 1 - g)
                        c0, c1, c2, v, n = c0 + u * C[p, r, 0], c1 + u * C[p, r, 1], c2 + u * C[p, r, 2], v + u * V[p, r], n + u
            out[i, j, 0], out[i, j, 1], out[i, j, 2], left[i, j] = c0 / n, c1 / n, c2 / n, v / n
    return out, left


def _trail(C, V, far, burst, eye, M, f, go, shutter, afar):
    """The dust goes fast, and the shutter of a film camera stays open for half of the time. C: five values (sand_dust.march)."""
    h, w = V.shape
    share, away, still = C[::4, ::4, 4], C[::4, ::4, 3], V[::4, ::4]
    y, x = np.nonzero(share > 0.03)
    if not len(y) or not hasattr(burst, "u"):
        return C[..., :3], V
    k, z = share[y, x], away[y, x] / share[y, x]
    X, Y = (4 * x + 0.5 - w / 2) / f, (h / 2 - 4 * y - 0.5) / f
    p = (eye + z[:, None] * (X[:, None] * M[0] + Y[:, None] * M[1] - M[2]) - burst.x0) / burst.cell
    v = np.stack([map_coordinates(u, p.T, order=1, mode="nearest") for u in burst.u], 1) - go
    own = f * shutter / z * np.minimum(k / (1.001 - still[y, x]), 1)                                # where grains hide the dust, they already have their own trails
    F = np.zeros((*share.shape, 2))
    F[y, x, 0], F[y, x, 1] = own * (v @ M[0] + X * (v @ M[2])), -own * (v @ M[1] + Y * (v @ M[2]))
    around = gaussian_filter(share, 1.5)
    F = [gaussian_filter(F[..., e] * share, 1.5) / np.maximum(around, 1e-3) * np.minimum(around / 0.02, 1) for e in range(2)]          # its edges leave a trail too
    F = np.stack([zoom(q, 4, order=1, mode="nearest", grid_mode=True)[:h, :w] for q in F], -1).astype(np.float32)
    return _drift(C, V, far, F, afar)


def picture(burst, seen, to_worm, sun, sky, far, size, shutter=1 / 48, close=25.0, cut=4, slabs=14, frame=0, drift=(0, 0, 0), told=None, soft=None, low=None, afar=1500.0, crisp=False, cut_dust=1.0, apart=0.0):
    """The sand and what is behind it, scene-linear. seen: eye, axes, lens, sun of this frame (film_sandworm); to_worm(points, vectors?): from the desert to
    the worm's axes; sun, sky: the two lights on what is solid, far: how far it is. close: metres from the camera where the sand begins. cut: in how many
    pieces a grain is cut (each stands for many). drift: metres a second, how the camera moves (in the desert). soft: two things that share pixels because
    the camera moves (worm_between.blurred): the share of the first, its two lights and how far it is, then those of the second. low(C, V, far, light, eye,
    M, f, E, haze, vis): lays the sand that runs over the ground, in front of all the rest (harvester_dust). afar: what is
    solid beyond this distance is all one background. crisp: the pixels beside the shared ones are whole, they need no softening. cut_dust: how
    deep the folds may cut thin dust (sand_dust.both). apart: how far from one another (metres) the pieces of a grain lie: more where each stands for a lot of
    sand, or it is seen as a dot; 0: next to one another."""
    w, h = size
    clock = [time.time()]
    eye = to_worm(np.array(seen["eye"]))
    M = np.ascontiguousarray(np.stack([to_worm(r, True) for r in np.array(seen["axes"]).T]))    # right, up, back as rows
    ts, go = to_worm(np.array(seen["to_sun"]), True), to_worm(np.asarray(drift, float), True).astype(np.float32)
    light = Light(burst, ts, M[2])
    clock.append(time.time())
    f = seen["lens"] / 36.0 * w
    haze, vis = np.array(seen["haze"]), seen["vis"]
    # what is solid, in the shade of the sand
    jj, ii = np.meshgrid(np.arange(w), np.arange(h))
    ray = np.stack([(jj + 0.5 - w / 2) / f, (h / 2 - ii - 0.5) / f, -np.ones((h, w))], -1) @ M

    def shaded(sun, sky, far, ray):
        solid = far < 60000
        way = ray[solid] * far[solid][:, None]
        s, a = light.on_surface(eye + way)
        veil = np.exp(-np.linalg.norm(way, axis=1) / vis)[:, None]
        out = (sun + sky).astype(np.float32)
        lit = haze * (1 - veil)
        out[solid] = sun[solid] * s[:, None] + np.maximum(sky[solid] - lit, 0) * a[:, None] + np.minimum(lit, sky[solid])
        return out
    if soft is not None:
        share, one, near, two, beyond = soft
        share = np.clip(share[..., 0], 0, 1)
        shared = (share > 0.01) & (share < 0.99)
        sun, sky, far = np.where(shared[..., None], two[..., :3], sun), np.where(shared[..., None], two[..., 3:], sky), np.where(shared, beyond, far)
    back = shaded(sun, sky, far, ray)
    E = seen["power"] * np.array(seen["colour"]) / math.pi
    far = solid_far = np.minimum(far, 1e8).astype(np.float32)
    clock.append(time.time())
    b = burst.blocks
    k, K = np.flatnonzero(b.alive), None
    if len(k):                                                                               # the blocks
        d = -(b.x[k] - eye) @ M[2]
        k = k[d > close + 12][np.argsort(d[d > close + 12])]
        q = b.x[k].astype(np.float32)
        thr, opn, abv = light.on_grains(q)
        colour, K, D = _solids(b.x[k], b.v[k] - go, b.r[k], b.turned(k), b.kind[k], b.N, b.H, np.exp(-0.7 * thr) * opn, 0.30 + 0.70 * np.exp(-0.30 * abv), np.exp(-np.linalg.norm(q - eye, axis=1) / vis),
                          eye, M, f, h, w, far, shutter, ts, E, haze, haze, SAND)
    if soft is not None and shared.any():                                                    # what is nearer takes its share of the pixel, as a block does; a block in front of it comes first
        if K is None:
            colour, K, D = np.zeros((h, w, 3), np.float32), np.zeros((h, w), np.float32), np.full((h, w), 1e8, np.float32)
        first = np.where(D[shared] < near[shared], K[shared], 0)
        rest = (1 - first) * share[shared]
        colour[shared] = colour[shared] * (first > 0)[:, None] + rest[:, None] * shaded(one[shared][:, :3], one[shared][:, 3:], near[shared], ray[shared])
        K[shared], D[shared] = first + rest, np.where(first > 0.5, D[shared], near[shared])
    if K is not None:
        far = np.where(K > 0.01, np.minimum(far, D), far).astype(np.float32)
    clock.append(time.time())
    C, V = np.zeros((h, w, 5), np.float32), np.ones((h, w), np.float32)
    rim = (K > 0.01) & (K < 0.99) if K is not None else np.zeros((h, w), bool)               # pixels that a block fills in part: what is behind it is seen too
    C2, V2 = np.zeros((h, w, 5), np.float32), rim.astype(np.float32)
    n = burst.n
    d, H = _depth(burst.x, burst.area, n, eye, M[2], close)
    off = np.random.default_rng(1).normal(0, 1, (1 << 20, 3)).astype(np.float32)
    dust = sand_dust.Dust(burst)
    kept = None if dust.empty else sand_dust.both(dust.much, cut_dust)
    lo, hi = minimum_filter(solid_far, 3), maximum_filter(solid_far, 3)
    ask = (np.add.outer(np.arange(h), np.arange(w)) + frame) % 2 == 0                        # the dust: one pixel out of two, and all of them along edges
    ask |= maximum_filter(rim, 3) | (hi - lo > 3 + 0.02 * lo) | (maximum_filter(far, 3) - minimum_filter(far, 3) > 3 + 0.02 * lo)
    c, t = np.zeros((h, w, 5), np.float32), np.ones((h, w), np.float32)
    front, pace = B.blow(burst.t)
    if pace > 0 and eye[2] < 6 and -300 < np.hypot(eye[0] - burst.hole[0], eye[1] - burst.hole[1]) - front < 420:      # the sand that runs at our feet
        run = (front, burst.t, burst.hole, eye, M, f, close, light.through, light.shut, light.basis, light.o, light.cell, light.above, light.o2, light.c2, light.side, light.tilt, light.o3, light.c3, ts, E, haze * 0.62,
               haze, vis, SAND, np.array(PASSES), frame)
        sand_dust.sheet(C, V, far, *run)
        if rim.any():
            sand_dust.sheet(C2, V2, solid_far, *run)
    if low is not None:
        low(C, V, far, light, eye, M, f, E, haze, vis)
    if H.sum():
        ends = close * np.exp(np.interp(np.linspace(0, H.sum(), slabs + 1)[1:-1], np.cumsum(H), np.arange(1, 257)) / 256 * np.log(6000.0 / close))
        which = np.digitize(d, ends).astype(np.int8)
        which[(d < 0) | (burst.vt[:n] < 14)] = -1
        ends = [0.0, *ends, 6000.0]
        seen_, rays = 0, np.zeros(2)
        for z in range(slabs):
            if not dust.empty:
                u = dust
                more = (u.thick, u.o, u.cell, u.most, u.spice, u.c_spice, u.birth, u.x0, u.c_air, u.much, sand_dust.folds(), light.through, light.shut, light.basis, light.o, light.cell, light.above, light.o2, light.c2,
                        light.side, light.tilt, light.o3, light.c3, ts, E, haze * 0.62, haze, vis, SAND, SPICE, np.array(PASSES), eye, M, f, close, frame, sand_dust.LOOK, kept)
                rays += sand_dust.march(c, t, V, far, ask, ends[z], ends[z + 1], *more)
                sand_dust.lay(C, V, c, t, ask)
                if rim.any():
                    sand_dust.march(c, t, V2, solid_far, rim, ends[z], ends[z + 1], *more)
                    sand_dust.lay(C2, V2, c, t, rim)
            idx = np.flatnonzero(which == z)
            if not len(idx):
                continue
            q = np.linalg.norm(burst.v[idx] - go, axis=1) * shutter / np.maximum(np.maximum(burst.size[idx], 0.6 * d[idx] / f), 0.05)       # how many times its own width it goes while the shutter is open
            start = np.zeros(len(idx) + 1, np.int64)
            np.cumsum(np.clip(q * np.clip(260 / d[idx], 0, 1), cut, 40).astype(np.int64), out=start[1:])
            X, Y, D, S, A, L = _see(idx, start, burst.x, burst.v, go, burst.vt, burst.area, burst.size, burst.own, burst.tint, off, V, solid_far, eye, M, f, shutter, close, light.through, light.shut, light.basis, light.o,
                                    light.cell, light.above, light.o2, light.c2, light.side, light.tilt, light.o3, light.c3, ts, E, haze * 0.62, haze, vis, SAND, SPICE, np.array(PASSES), apart)
            o = np.flatnonzero(D > 0)
            if not len(o):
                continue
            o = o[_order(D[o], close, 6000.0)]
            seen_ += len(o)
            _over(C, V, X[o], Y[o], D[o], S[o], A[o], L[o], far, rim, C2, V2, solid_far)
        if told is not None:
            told["pieces"], told["rays"] = seen_, rays
    C2, (C, V) = C2[..., :3], _trail(C, V, far, burst, eye, M, f, go, shutter, afar)
    V, V2 = np.maximum(V - 0.006, 0) / 0.994, np.maximum(V2 - 0.006, 0) / 0.994                # nothing shines through a thick cloud, not even the sun
    out = C + V[..., None] * back
    if K is not None:                                                                        # a block takes its share of the pixel, with the sand in front of it; the rest keeps the sand that is all along the way
        some = K > 0.01
        front, behind = C + V[..., None] * colour / np.maximum(K, 1e-3)[..., None], np.where(rim[..., None], C2 + V2[..., None] * back, 0)
        out[some] = (front * K[..., None] + behind * (1 - K)[..., None])[some]
    edge = hi - lo > 3 + 0.008 * lo
    if K is not None:
        edge &= ~(maximum_filter(some, 3) if crisp else some)
    if edge.any():
        out[edge] = gaussian_filter(C, (0.7, 0.7, 0))[edge] + gaussian_filter(V, 0.7)[edge][:, None] * back[edge]
    clock.append(time.time())
    if told is not None:
        told["seconds"] = [round(b - a, 1) for a, b in zip(clock, clock[1:])]
    return out
