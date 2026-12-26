"""A whole planet on the six faces of a cube: its cells, their neighbours, noise, water that runs down, wind.

A cell is known by the way it looks from the middle of the planet: x, y, z with y to the north. The faces are those of a cube map
(+x -x +y -y +z -z), but their cells are at equal angles: no place is stretched, and there is no pole where a map would pinch."""
from __future__ import annotations

import numpy as np
from numba import njit, prange

R = 6000.0                                                 # km: the radius the site and the desert already use
Q = np.pi / 4


@njit(cache=True)
def way(f, s, t):
    """Direction of the point s (to the right), t (down) of a face, both -1..1 at equal angles."""
    s, t = np.tan(s * Q), np.tan(t * Q)
    if f == 0:
        x, y, z = 1.0, -t, -s
    elif f == 1:
        x, y, z = -1.0, -t, s
    elif f == 2:
        x, y, z = s, 1.0, t
    elif f == 3:
        x, y, z = s, -1.0, -t
    elif f == 4:
        x, y, z = s, -t, 1.0
    else:
        x, y, z = -s, -t, -1.0
    n = 1.0 / np.sqrt(x * x + y * y + z * z)
    return x * n, y * n, z * n


@njit(cache=True)
def place(x, y, z):
    """The face and the point on it that a direction goes through."""
    a, b, c = abs(x), abs(y), abs(z)
    if a >= b and a >= c:
        f, s, t = (0, -z / a, -y / a) if x > 0 else (1, z / a, -y / a)
    elif b >= c:
        f, s, t = (2, x / b, z / b) if y > 0 else (3, x / b, -z / b)
    else:
        f, s, t = (4, x / c, -y / c) if z > 0 else (5, -x / c, -y / c)
    return f, np.arctan(s) / Q, np.arctan(t) / Q


@njit(cache=True, parallel=True)
def ways(n):
    out = np.empty((6 * n * n, 3), np.float32)
    for k in prange(6 * n):
        f, i = k // n, k % n
        for j in range(n):
            x, y, z = way(f, (2 * j + 1) / n - 1, (2 * i + 1) / n - 1)
            out[k * n + j, 0], out[k * n + j, 1], out[k * n + j, 2] = x, y, z
    return out


@njit(cache=True)
def cell(n, f, i, j):
    """The number of a cell; i, j may be over the edge of its face."""
    if i < 0 or j < 0 or i >= n or j >= n:
        x, y, z = way(f, (2 * j + 1) / n - 1, (2 * i + 1) / n - 1)
        f, s, t = place(x, y, z)
        i, j = min(max(int((t + 1) / 2 * n), 0), n - 1), min(max(int((s + 1) / 2 * n), 0), n - 1)
    return (f * n + i) * n + j


@njit(cache=True, parallel=True)
def around(n):
    """The eight neighbours of every cell, and over the edges of the cube too."""
    out = np.empty((6 * n * n, 8), np.int32)
    di, dj = np.array([0, 0, 1, -1, 1, 1, -1, -1]), np.array([1, -1, 0, 0, 1, -1, 1, -1])
    for k in prange(6 * n):
        for j in range(n):
            for q in range(8):
                out[k * n + j, q] = cell(n, k // n, k % n + di[q], j + dj[q])
    return out


@njit(cache=True)
def _read(v, n, x, y, z):
    f, s, t = place(x, y, z)
    a, b = (t + 1) / 2 * n - 0.5, (s + 1) / 2 * n - 0.5
    i, j = int(np.floor(a)), int(np.floor(b))
    u, w, out = a - i, b - j, 0.0
    for p in range(2):
        for q in range(2):
            out += v[cell(n, f, i + p, j + q)] * (u if p else 1 - u) * (w if q else 1 - w)
    return out


@njit(cache=True, parallel=True)
def read(v, n, P):
    """The values of a map (6 n n) in the directions P."""
    out = np.empty(len(P), np.float32)
    for k in prange(len(P)):
        out[k] = _read(v, n, P[k, 0], P[k, 1], P[k, 2])
    return out


# ------------------------------------------------------------------------------------------------------------------ noise

@njit(cache=True)
def _hash(i, j, k, seed):
    h = (i * 374761393 + j * 668265263 + k * 2147483647 + seed * 1274126177) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    h = ((h ^ (h >> 16)) * 2246822519) & 0xFFFFFFFF
    return h ^ (h >> 13)


@njit(cache=True)
def noise(x, y, z, seed):
    """Gradient noise, about -1..1."""
    i, j, k = int(np.floor(x)), int(np.floor(y)), int(np.floor(z))
    x, y, z = x - i, y - j, z - k
    u, v, w = x * x * x * (x * (x * 6 - 15) + 10), y * y * y * (y * (y * 6 - 15) + 10), z * z * z * (z * (z * 6 - 15) + 10)
    out = 0.0
    for a in range(2):
        for b in range(2):
            for c in range(2):
                h = _hash(i + a, j + b, k + c, seed)
                p, q = (h & 1023) / 511.5 - 1, ((h >> 10) & 1023) / 1023 * 2 * np.pi
                r = np.sqrt(max(1 - p * p, 0))
                g = r * np.cos(q) * (x - a) + r * np.sin(q) * (y - b) + p * (z - c)
                out += g * (u if a else 1 - u) * (v if b else 1 - v) * (w if c else 1 - w)
    return out * 1.6


@njit(cache=True, parallel=True)
def clouds(P, scale, octaves, seed, gain=0.5, ridged=False):
    """Noise at several sizes, about -1..1; ridged: 0..1, with sharp crests."""
    out = np.empty(len(P), np.float32)
    for k in prange(len(P)):
        s, a, v, tot = scale, 1.0, 0.0, 0.0
        for o in range(octaves):
            q = noise(P[k, 0] * s + 17.3 * o, P[k, 1] * s - 9.1 * o, P[k, 2] * s + 4.7 * o, seed + o)
            v += a * ((1 - abs(q)) ** 2 if ridged else q)
            tot += a
            a *= gain
            s *= 2.03
        out[k] = v / tot * (1.0 if ridged else 1.5)
    return out


def moved(P, scale, much, seed, octaves=5):
    """The same directions, pushed about: a line drawn from them is no longer straight."""
    d = np.stack([clouds(P, scale, octaves, seed + 31 * k) for k in range(3)], 1) * much
    q = P + d
    return (q / np.linalg.norm(q, axis=1, keepdims=True)).astype(np.float32)


# ------------------------------------------------------------------------------------------------------------------ water

@njit(cache=True)
def _up(H, I, m, h, c):
    k = m
    while k > 0:
        p = (k - 1) >> 1
        if H[p] <= h:
            break
        H[k], I[k] = H[p], I[p]
        k = p
    H[k], I[k] = h, c


@njit(cache=True)
def _pop(H, I, m):
    top = I[0]
    h, c = H[m - 1], I[m - 1]
    m -= 1
    k = 0
    while True:
        q = 2 * k + 1
        if q >= m:
            break
        if q + 1 < m and H[q + 1] < H[q]:
            q += 1
        if H[q] >= h:
            break
        H[k], I[k] = H[q], I[q]
        k = q
    H[k], I[k] = h, c
    return top, m


@njit(cache=True)
def drain(h, nb, base):
    """Where the water of each cell goes, and an order in which every cell comes after the one it runs into. Hollows overflow at their lowest rim."""
    n = len(h)
    H, I = np.empty(n, np.float32), np.empty(n, np.int32)
    to, order, full, seen = np.arange(n).astype(np.int32), np.empty(n, np.int32), h.copy(), np.zeros(n, np.uint8)
    m = 0
    for c in range(n):
        if base[c]:
            _up(H, I, m, h[c], c)
            m += 1
            seen[c] = 1
    k = 0
    while m > 0:
        c, m = _pop(H, I, m)
        order[k] = c
        k += 1
        for q in range(8):
            d = nb[c, q]
            if not seen[d]:
                seen[d] = 1
                to[d] = c
                full[d] = max(h[d], full[c] + 1e-5)
                _up(H, I, m, full[d], d)
                m += 1
    return to, order[:k], full


@njit(cache=True)
def carve(h, P, to, order, up, rain, K, dt, m, slope):
    """One step of time: the ground rises, the rivers cut down to meet the one they run into (implicit, so that a step may be long)."""
    n = len(h)
    A = rain.copy()
    for k in range(len(order) - 1, -1, -1):
        c = order[k]
        if to[c] != c:
            A[to[c]] += A[c]
    for k in range(len(order)):
        c = order[k]
        r = to[c]
        if r == c:
            continue
        d = R * np.sqrt((P[c, 0] - P[r, 0]) ** 2 + (P[c, 1] - P[r, 1]) ** 2 + (P[c, 2] - P[r, 2]) ** 2)
        h[c] += up[c] * dt
        if h[c] > h[r]:
            f = K[c] * dt * A[c] ** m / d
            h[c] = (h[c] + f * h[r]) / (1 + f)
            if h[c] > h[r] + slope * d:
                h[c] = h[r] + slope * d + 0.25 * (h[c] - h[r] - slope * d)
    return A


@njit(cache=True, parallel=True)
def calm(v, nb, times, much=0.5):
    """Each cell goes towards its neighbours."""
    a, b = v.copy(), np.empty_like(v)
    for _ in range(times):
        for c in prange(len(v)):
            s = 0.0
            for q in range(4):
                s += a[nb[c, q]]
            b[c] = a[c] + much * (0.25 * s - a[c])
        a, b = b, a
    return a


# ------------------------------------------------------------------------------------------------------------------ wind

@njit(cache=True, parallel=True)
def streaks(v, n, P, W, steps, step):
    """What the wind has drawn: a map smeared along the wind W, in both ways."""
    out = np.empty(len(P), np.float32)
    for k in prange(len(P)):
        s, tot = 0.0, 0.0
        for side in (-1.0, 1.0):
            x, y, z = P[k, 0], P[k, 1], P[k, 2]
            a, b, c, l0 = 0.0, 0.0, 0.0, 0.0
            for i in range(steps):
                g = np.exp(-3.0 * (i / steps) ** 2)
                s += g * _read(v, n, x, y, z)
                tot += g
                if i % 5 == 0:                                                                # the wind does not turn that fast
                    a, b, c = _read(W[0], n, x, y, z), _read(W[1], n, x, y, z), _read(W[2], n, x, y, z)
                    l0 = side * step / max(np.sqrt(a * a + b * b + c * c), 1e-6)
                l = l0
                x, y, z = x + a * l, y + b * l, z + c * l
                l = 1 / np.sqrt(x * x + y * y + z * z)
                x, y, z = x * l, y * l, z * l
        out[k] = s / tot
    return out
