"""The dust that hangs in the air, as a body: how thick it is in every place, the folds on it, the light in it. Plain numpy and numba, no Blender.

The fine grains of sand_burst say how much dust there is, some metres apart. The folds, from forty metres to one, are bumps with sharp hollows between them; they are
laid on the air itself and go where it goes (Burst.birth), so they roll, stretch into threads, and are laid again before they are torn. Then a ray goes
through all this from each pixel, and from each point of it others go to the sun and to the sky."""
from __future__ import annotations

import numba as nb
import numpy as np

import sand_burst as B
from rock import noise

# how thick the dust is where the folds no longer cut it (per metre), how deep they cut, how dark the hollows get, and what light is left there; share of the
# small folds; length of a step for each metre away; how much brighter the bumps are; share of the smallest folds, those that only show close by; how far
# folds may be drawn out before they fade (times 2 to 3.4 for the small ones, 4 to 7 for the large ones); how much the light sees of the small folds far off;
# how sharp the face of a thick cloud is (pixels between clear air and sand; 0: as the grains make it); and the haze taken away in front of it (per metre):
# the grid spreads each grain over some ten metres, which shows close by; how dark the small folds make each other, close by;
# and close by, how deep the folds cut and the share of the small ones: there, a wave of dust shows folds of a few metres, not the large ones
LOOK = np.array([12.0, 0.82, 1.10, 0.08, 0.38, 0.0036, 1.1, 0.40, 1.3, 1.0, 12.0, 0.06, 0.8, 0.95, 0.75])
TILE, WIDE = 128, 176.0                                     # the pattern of folds: points on each side, and the metres they cover
_a, _b = np.array([[0.7648, -0.6442, 0.0], [0.6442, 0.7648, 0.0], [0.0, 0.0, 1.0]]), np.array([[1.0, 0.0, 0.0], [0.0, 0.8253, -0.5646], [0.0, 0.5646, 0.8253]])
TURN = np.ascontiguousarray(_a @ _b @ _a.T @ _b)             # it lies askew: its rows of points never line up with what is upright


# -------------------------------------------------------------- the folds ---
@nb.njit(fastmath=True, inline="always")
def _hash(i, j, k, s):
    h = (i * 374761393 + j * 668265263 + k * 2147483647 + s * 1274126177) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    h = ((h ^ (h >> 16)) * 2246822519) & 0xFFFFFFFF
    return ((h ^ (h >> 13)) & 0xFFFFFF) / 16777216.0


@nb.njit(parallel=True, fastmath=True, cache=True)
def _bumps(n, cells, s):
    """Round bumps with sharp hollows between them, on a cube that repeats."""
    out = np.empty((n, n, n), np.float32)
    for a in nb.prange(n):
        for b in range(n):
            for c in range(n):
                x, y, z = (a + 0.5) * cells / n, (b + 0.5) * cells / n, (c + 0.5) * cells / n
                i, j, k = int(x), int(y), int(z)
                best = 9.0
                for p in range(i - 1, i + 2):
                    for q in range(j - 1, j + 2):
                        for r in range(k - 1, k + 2):
                            P, Q, R = p % cells, q % cells, r % cells
                            d = (p + _hash(P, Q, R, s) - x) ** 2 + (q + _hash(P, Q, R, s + 1) - y) ** 2 + (r + _hash(P, Q, R, s + 2) - z) ** 2
                            best = min(best, d)
                out[a, b, c] = 1.0 - best
    return out


_FOLDS = None


def folds():
    """The pattern, 0..65535 (with 256 levels only, thick dust shows them as fine lines): whole, then without the smallest of its three sizes of bumps."""
    global _FOLDS
    if _FOLDS is None:
        v, last = 0.52 * _bumps(TILE, 4, 1) + 0.30 * _bumps(TILE, 9, 11), 0.18 * _bumps(TILE, 21, 21)
        lo, hi = np.percentile(v + last, (0.4, 99.7))
        _FOLDS = np.stack([np.round(np.clip((q - lo) / (hi - lo), 0, 1) * 65535).astype(np.uint16) for q in (v + last, v + last.mean())])
    return _FOLDS


@nb.njit(fastmath=True)
def _fold(N, x, y, z, last=1.0):
    """The pattern read between its points; it repeats. last: how much there is of its smallest bumps."""
    if last <= 0:
        return _read(N[1], x, y, z)
    a = _read(N[0], x, y, z)
    return a if last >= 1 else a * last + (1 - last) * _read(N[1], x, y, z)


@nb.njit(fastmath=True)
def _read(A, x, y, z):
    i, j, k = int(np.floor(x)), int(np.floor(y)), int(np.floor(z))
    f, g, h = x - i, y - j, z - k
    i, j, k = i & (TILE - 1), j & (TILE - 1), k & (TILE - 1)
    I, J, K = (i + 1) & (TILE - 1), (j + 1) & (TILE - 1), (k + 1) & (TILE - 1)
    return (((A[i, j, k] * (1 - f) + A[I, j, k] * f) * (1 - g) + (A[i, J, k] * (1 - f) + A[I, J, k] * f) * g) * (1 - h) + (
        (A[i, j, K] * (1 - f) + A[I, j, K] * f) * (1 - g) + (A[i, J, K] * (1 - f) + A[I, J, K] * f) * g) * h) * 1.5259022e-05


# ------------------------------------------------------ how thick the dust is ---
@nb.njit(parallel=True, fastmath=True, cache=True)
def _spread(p, area, tint, on, o, cell, shape, T=4):
    """Square metres of dust in each cell, and how much of it is spice."""
    X, Y, Z = shape
    S = np.zeros((T, X, Y, Z), np.float32)
    n = len(on)
    for t in nb.prange(T):
        for w in range(n * t // T, n * (t + 1) // T):
            q = on[w]
            a, b, c = (p[q, 0] - o[0]) / cell, (p[q, 1] - o[1]) / cell, (p[q, 2] - o[2]) / cell
            i, j, k = int(a), int(b), int(c)
            if a < 0 or b < 0 or c < 0 or i > X - 2 or j > Y - 2 or k > Z - 2:
                continue
            f, g, h = a - i, b - j, c - k
            m = area[q] * tint[q] if len(tint) else area[q]
            for e in range(8):
                S[t, i + (e & 1), j + ((e >> 1) & 1), k + (e >> 2)] += m * (f if e & 1 else 1 - f) * (g if e & 2 else 1 - g) * (h if e & 4 else 1 - h)
    out = np.empty(shape, np.float32)
    for i in nb.prange(X):
        out[i] = S[0, i]
        for t in range(1, T):
            out[i] += S[t, i]
    return out


@nb.njit(parallel=True, fastmath=True, cache=True)
def _soft(A, w):
    """A made softer, the same along its three sides (w: weights, middle first)."""
    X, Y, Z = A.shape
    r = len(w) - 1
    a, b = np.empty_like(A), np.empty_like(A)
    for i in nb.prange(X):
        for j in range(Y):
            for k in range(Z):
                s = w[0] * A[i, j, k]
                for e in range(1, r + 1):
                    s += w[e] * (A[i, j, max(k - e, 0)] + A[i, j, min(k + e, Z - 1)])
                a[i, j, k] = s
        for j in range(Y):
            for k in range(Z):
                b[i, j, k] = w[0] * a[i, j, k]
            for e in range(1, r + 1):
                u, v = max(j - e, 0), min(j + e, Y - 1)
                for k in range(Z):
                    b[i, j, k] += w[e] * (a[i, u, k] + a[i, v, k])
    for i in nb.prange(X):
        for j in range(Y):
            for k in range(Z):
                a[i, j, k] = w[0] * b[i, j, k]
        for e in range(1, r + 1):
            u, v = max(i - e, 0), min(i + e, X - 1)
            for j in range(Y):
                for k in range(Z):
                    a[i, j, k] += w[e] * (b[u, j, k] + b[v, j, k])
    return a


def _bell(s):
    k = np.exp(-0.5 * (np.arange(int(2.6 * s) + 2) / s) ** 2)
    return (k / (k[0] + 2 * k[1:].sum())).astype(np.float32)


@nb.njit(parallel=True, fastmath=True, cache=True)
def _sure(A, W, one):
    """Where few grains made the measure, the softer one is the right one. one: what a single grain weighs."""
    for i in nb.prange(A.shape[0]):
        for j in range(A.shape[1]):
            for k in range(A.shape[2]):
                n = W[i, j, k] / one                                                         # grains in a cell, all round
                f = min(max((n - 0.35) / 1.2, 0.0), 1.0)
                A[i, j, k] = A[i, j, k] * f + W[i, j, k] * (1 - f)


@nb.njit(parallel=True, cache=True)
def _most(A, n):
    """The thickest dust in each block of n cells a side, its borders included."""
    X, Y, Z = (A.shape[0] - 1) // n + 1, (A.shape[1] - 1) // n + 1, (A.shape[2] - 1) // n + 1
    out = np.zeros((X, Y, Z), np.float32)
    for i in nb.prange(X):
        for j in range(Y):
            for k in range(Z):
                m = 0.0
                for p in range(max(i * n - 1, 0), min(i * n + n + 1, A.shape[0])):
                    for q in range(max(j * n - 1, 0), min(j * n + n + 1, A.shape[1])):
                        for r in range(max(k * n - 1, 0), min(k * n + n + 1, A.shape[2])):
                            m = max(m, A[p, q, r])
                out[i, j, k] = m
    return out


@nb.njit(parallel=True, fastmath=True, cache=True)
def _torn(A, cell):
    """How many times closer to each other the folds are than when they were laid, in the direction where it is the most. A: the three coordinates of the pattern, last."""
    X, Y, Z = A.shape[0], A.shape[1], A.shape[2]
    out = np.empty((X, Y, Z), np.float32)
    for i in nb.prange(X):
        for j in range(Y):
            for k in range(Z):
                a, b, c = min(i + 1, X - 1), min(j + 1, Y - 1), min(k + 1, Z - 1)
                p, q, r = max(i - 1, 0), max(j - 1, 0), max(k - 1, 0)
                xx = yy = zz = xy = yz = zx = 0.0
                for e in range(3):
                    d, f, g = (A[a, j, k, e] - A[p, j, k, e]) / ((a - p) * cell), (A[i, b, k, e] - A[i, q, k, e]) / ((b - q) * cell), (A[i, j, c, e] - A[i, j, r, e]) / ((c - r) * cell)
                    xx, yy, zz, xy, yz, zx = xx + d * d, yy + f * f, zz + g * g, xy + d * f, yz + f * g, zx + g * d
                u, v, w = (xx, xy, zx) if xx >= yy and xx >= zz else ((xy, yy, yz) if yy >= zz else (zx, yz, zz))
                l = 1.0
                for e in range(6):                                                         # towards the direction in which it is the most
                    d, f, g = xx * u + xy * v + zx * w, xy * u + yy * v + yz * w, zx * u + yz * v + zz * w
                    l = np.sqrt((d * d + f * f + g * g) / max(u * u + v * v + w * w, 1e-12))
                    m = 1.0 / max(np.sqrt(d * d + f * f + g * g), 1e-12)
                    u, v, w = d * m, f * m, g * m
                out[i, j, k] = np.sqrt(l)
    return out


class Dust:
    """The dust of this moment (burst: sand_burst.Burst, or what it has saved)."""

    def __init__(self, burst, cell=5.0, most=48_000_000):
        n = burst.n
        on = np.flatnonzero((burst.vt[:n] > 0) & (burst.vt[:n] < 14) & (burst.area[:n] > 0))
        self.empty = len(on) == 0
        if self.empty:
            return
        lo, hi = np.zeros(3), np.zeros(3)
        some = burst.x[on[:: max(len(on) // 400_000, 1)]]
        lo, hi = np.maximum(some.min(0) - 3 * cell, (-1300, -1300, -6)), np.minimum(some.max(0) + 3 * cell, (1300, 1300, 1700))
        lo[2] = -0.5 * cell
        cell = max(cell, float(np.prod(hi - lo) / most) ** (1 / 3))
        self.cell, self.o = cell, lo
        shape = tuple(int(v) + 2 for v in (hi - lo) / cell)
        one = float(np.median(burst.area[on])) / cell ** 3
        S = _spread(burst.x, burst.area, np.zeros(0, np.float32), on, self.o, cell, shape) / np.float32(cell ** 3)      # per metre: how much of the light is stopped
        S[:, :, 0] *= 2.0                                                                    # half of this cell is under the ground
        fine = _soft(S, _bell(0.95))
        wide = _soft(fine, _bell(1.6))
        _sure(fine, wide, one)
        self.thick = fine
        c = 3 * cell
        shape = tuple(int(v) + 2 for v in (hi - lo) / c)
        m, k = _spread(burst.x, burst.area, np.zeros(0, np.float32), on, self.o, c, shape), _spread(burst.x, burst.area, burst.tint, on, self.o, c, shape)
        self.spice, self.c_spice = _soft(k, _bell(0.8)) / np.maximum(_soft(m, _bell(0.8)), 1e-6), c
        self.most = _most(self.thick, 4)
        if hasattr(burst, "birth"):
            birth, age, shift = np.stack(list(burst.birth)) if isinstance(burst.birth, list) else burst.birth, burst.age, burst.shift
            self.x0, self.c_air = np.asarray(burst.x0, float), float(burst.cell)
            torn = [_torn(np.ascontiguousarray(q.transpose(1, 2, 3, 0)), self.c_air)[None] for q in birth]
            askew = [np.tensordot(TURN.astype(np.float32), q + v[:, None, None, None].astype(np.float32), 1) for q, v in zip(birth, shift)]
            self.birth = np.ascontiguousarray(np.concatenate([*askew, *torn]).transpose(1, 2, 3, 0))
            self.much = 1 - np.abs(2 * np.clip(np.asarray(age, float), 0, 1) - 1)                    # how much each of the two patterns counts
        else:
            self.x0, self.c_air, self.much = lo, 400.0, np.array([1.0, 0.0])
            g = np.stack(np.meshgrid(*(lo[e] + 400.0 * np.arange(int((hi - lo)[e] / 400) + 3) for e in range(3)), indexing="ij"), -1)
            g = g @ TURN.T
            self.birth = np.concatenate([g, g, np.ones_like(g[..., :2])], -1).astype(np.float32)


# ------------------------------------------------------------------ the rays ---
@nb.njit(fastmath=True)
def _smooth(A, x, y, z):
    """A read between its points along curves without a corner: straight lines from point to point show as fine stripes in thick dust."""
    X, Y, Z = A.shape
    x, y, z = min(max(x, 0.0), X - 1.0), min(max(y, 0.0), Y - 1.0), min(max(z, 0.0), Z - 1.0)
    i, j, k = min(max(int(x + 0.5), 1), X - 2), min(max(int(y + 0.5), 1), Y - 2), min(max(int(z + 0.5), 1), Z - 2)
    f, g, h = x - i, y - j, z - k
    u0, u1, u2 = 0.5 * (0.5 - f) ** 2, 0.75 - f * f, 0.5 * (0.5 + f) ** 2
    v0, v1, v2 = 0.5 * (0.5 - g) ** 2, 0.75 - g * g, 0.5 * (0.5 + g) ** 2
    s = 0.0
    for e in range(3):
        w = 0.5 * (0.5 - h) ** 2 if e == 0 else (0.75 - h * h if e == 1 else 0.5 * (0.5 + h) ** 2)
        l = k + e - 1
        s += w * (u0 * (A[i - 1, j - 1, l] * v0 + A[i - 1, j, l] * v1 + A[i - 1, j + 1, l] * v2) + u1 * (A[i, j - 1, l] * v0 + A[i, j, l] * v1 + A[i, j + 1, l] * v2)
                  + u2 * (A[i + 1, j - 1, l] * v0 + A[i + 1, j, l] * v1 + A[i + 1, j + 1, l] * v2))
    return max(s, 0.0)


@nb.njit(fastmath=True)
def _from(A, x, y, z, cell, out):
    """The two places where the air that is here comes from, and how much it was torn since, read between the points of a grid."""
    X, Y, Z = A.shape[0], A.shape[1], A.shape[2]
    a0, b0, c0 = x, y, z
    x, y, z = min(max(x, 0.0), X - 1.001), min(max(y, 0.0), Y - 1.001), min(max(z, 0.0), Z - 1.001)
    i, j, k = int(x), int(y), int(z)
    f, g, h = x - i, y - j, z - k
    for e in range(3):                                                                     # beyond the last points of the grid the pattern goes on, straight
        out[e] = out[e + 3] = ((a0 - x) * TURN[e, 0] + (b0 - y) * TURN[e, 1] + (c0 - z) * TURN[e, 2]) * cell
    out[6] = out[7] = 0.0
    for c in range(8):
        w = (f if c & 1 else 1 - f) * (g if c & 2 else 1 - g) * (h if c & 4 else 1 - h)
        a, b, d = i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2)
        for e in range(8):
            out[e] += w * A[a, b, d, e]


MEAN = 0.589                                                # of the pattern
KEPT = np.array([MEAN, 0.5677, 0.5442, 0.5183, 0.49, 0.4589, 0.4251, 0.3886, 0.3497, 0.3088, 0.2666, 0.2241, 0.1824, 0.1425, 0.1059, 0.074, 0.048, 0.0285, 0.0152, 0.0072])            # what is left of the pattern, on average, when all that is lower than 0, 0.05, 0.10… is cut


def both(much, cut=1.0):
    """The same table when one pattern takes over from the other (_turn): there must be as much dust in all, all along. Its last number, cut: no dust is cut deeper than this;
    with half of the pattern left, the thinnest dust is a veil, not a flock of small clouds."""
    q = np.quantile(folds()[0][::3, ::3, ::3], (np.arange(160) + 0.5) / 160) / 65535 - MEAN
    a, b = _turn(np.asarray(much, float))
    n, c = MEAN + a * q[:, None] + b * q, np.arange(20) * 0.05
    return np.array([*(np.maximum(n - v, 0).mean() / (1 - v) for v in c), cut])


@nb.njit(fastmath=True)
def _turn(much):
    """The strength of each pattern. The sum of their squares is one: the folds are as deep while one melts into the other, and change at the same pace all along."""
    a = 0.5 * np.pi * min(max(much[1], 0.0), 1.0)
    return np.cos(a), np.sin(a)


@nb.njit(fastmath=True)
def _cut(n, s, whole, deep, kept):
    """What the folds leave of a thickness s: thin dust keeps only its bumps, thick dust all of it, uneven."""
    c = min(deep * min(max(np.log(whole / s) / np.log(whole / 0.006), 0.0), 1.0), kept[20])
    i = int(c * 20)
    return max(n - c, 0.0) / ((1 - c) * (kept[i] + (kept[i + 1] - kept[i]) * (c * 20 - i)))          # as much dust in all as before


@nb.njit(fastmath=True)
def _shaded(N, G, far, way, k, a0, a1, last0, last1, thick, whole, deep, kept):
    """What the folds leave of the dust at some distance in the direction of a light. a0, a1: the strength of each pattern here."""
    n = MEAN
    if a0 > 0.05:
        n += a0 * (_fold(N, (G[0] + far * way[0]) * k, (G[1] + far * way[1]) * k, (G[2] + far * way[2]) * k, last0) - MEAN)
    if a1 > 0.05:
        n += a1 * (_fold(N, (G[3] + far * way[0]) * k, (G[4] + far * way[1]) * k, (G[5] + far * way[2]) * k, last1) - MEAN)
    return _cut(n, thick, whole, deep, kept)


@nb.njit(fastmath=True)
def _close(N, G, far, way, k, deep0, deep1, last0, last1, fine, fine0, fine1):
    """The pattern with its small folds, a few steps away in the direction of a light."""
    n = MEAN
    for e in range(2):
        q, last, m = (deep0, last0, fine0) if e == 0 else (deep1, last1, fine1)
        if q < 0.05:
            continue
        a, b, c = (G[3 * e] + far * way[0]) * k, (G[3 * e + 1] + far * way[1]) * k, (G[3 * e + 2] + far * way[2]) * k
        n += q * (1 - fine) * (_fold(N, a, b, c, last) - MEAN)
        if m > 0:
            n += m * (_fold(N, a * 4.7, b * 4.7, c * 4.7) - MEAN)
    return n


@nb.njit(fastmath=True)
def _real(n, s, whole, deep, kept, edge):
    """The dust that is there: a thickness s, cut by the folds. edge: how dense a thick cloud is as soon as a fold begins. Close by, a haze that grows on its way in would look out of focus."""
    c = min(deep * min(max(np.log(whole / s) / np.log(whole / 0.006), 0.0), 1.0), kept[20])
    i, x = int(c * 20), max(n - c, 0.0) / (1 - c)
    r = s * x / (kept[i] + (kept[i + 1] - kept[i]) * (c * 20 - i))
    if x > 0 and s > 0.02:
        q = min((s - 0.02) / 0.10, 1.0)
        r = max(r, edge * q * q * (3 - 2 * q) * min(x / 0.12, 1.0))
    return r


@nb.njit(parallel=True, fastmath=True, cache=True)
def march(C, T, V, far, ask, d0, d1, R, o, cell, most, SP, c_spice, H, x0, c_air, much, N, T1, S1, B1, o1, c1, T2, o2, c2, T3, B3, o3, c3, ts, E, sky, haze, vis, sand, spice, passes, eye, M, f, close, frame, look, kept):
    """The dust between the distances d0 and d1, for the pixels of `ask`: the light it sends (C) and what it lets through (T). V: what is still to be seen there. look: LOOK. kept: both(much).
    If C has five values for each pixel, the last two say how much of the dust is seen, and how far it is (times how much)."""
    h, w = V.shape
    X, Y, Z = R.shape
    top = np.array([o[0] + (X - 1.01) * cell, o[1] + (Y - 1.01) * cell, o[2] + (Z - 1.01) * cell])
    big = 4 * cell
    kT = TILE / WIDE
    sway = np.empty(3)                                                                    # where most of the light of the sky comes from: above, and behind the camera
    for e in range(3):
        sway[e] = B3[2, e] * 0.6 + (0.75 if e == 2 else 0.0)
    l = np.sqrt((sway ** 2).sum())
    for e in range(3):
        sway[e] /= l
    way0, way1 = _turn(much)
    ta, sa = TURN @ ts, TURN @ sway                                                       # the same two directions, for the pattern
    whole, deep_far, hard, floor, small_far, pace, keen, tiny, drawn, far_off, sharp, clear, creased, deep_near, small_near = look
    steps = np.zeros((h, 2), np.int64)
    for row in nb.prange(h):
        i = (row * 389) % h                                                                # the four cores share sky and sand alike
        G = np.empty(8)
        for j in range(w):
            if not ask[i, j]:
                continue
            for e in range(C.shape[2]):
                C[i, j, e] = 0.0
            T[i, j] = 1.0
            left = V[i, j]
            if left < 0.010:
                continue
            v = 1.0
            X_, Y_ = (j + 0.5 - w / 2) / f, (h / 2 - i - 0.5) / f
            r0, r1, r2 = X_ * M[0, 0] + Y_ * M[1, 0] - M[2, 0], X_ * M[0, 1] + Y_ * M[1, 1] - M[2, 1], X_ * M[0, 2] + Y_ * M[1, 2] - M[2, 2]
            long = np.sqrt(r0 * r0 + r1 * r1 + r2 * r2)
            z, end = max(d0, 0.5), min(d1, far[i, j])
            for e in range(3):                                                             # only inside the box where there is dust
                r = r0 if e == 0 else (r1 if e == 1 else r2)
                if abs(r) < 1e-9:
                    if eye[e] < o[e] or eye[e] > top[e]:
                        end = -1.0
                    continue
                a, b = (o[e] - eye[e]) / r, (top[e] - eye[e]) / r
                z, end = max(z, min(a, b)), min(end, max(a, b))
            if z >= end:
                continue
            jot = _hash(j, i, frame, 5)
            t = (r0 * ts[0] + r1 * ts[1] + r2 * ts[2]) / long                              # 1: the sun is right behind it
            glow = 0.72 + 0.55 * (0.5 + 0.5 * t) ** 2 + 1.5 * max(t, 0.0) ** 9
            c0 = c1_ = c2_ = away = 0.0
            l0 = l1 = l2 = 0.0
            first, dark = True, 1.0                                                        # dark: how much has been stopped since the light was last worked out
            gone, back = 0.0, 0.0                                                          # gone: the length of the last step through nothing; back: up to here the ray goes in small steps
            while z < end:
                least_step = min(max(z * pace * (1.0 if v * left > 0.35 else 1.8), 0.28 + 0.22 * min(z / 160, 1.0)), 2.2)
                x, y, u = eye[0] + z * r0, eye[1] + z * r1, eye[2] + z * r2
                a, b, c = (x - o[0]) / cell, (y - o[1]) / cell, (u - o[2]) / cell
                p, s, k = int(a) >> 2, int(b) >> 2, int(c) >> 2
                m_ = most[min(max(p, 0), most.shape[0] - 1), min(max(s, 0), most.shape[1] - 1), min(max(k, 0), most.shape[2] - 1)]
                step = min(max(0.10 / (m_ + 1e-6), least_step), 7.0)                        # short where it is thick
                if first:                                                                  # neighbours do not start at the same distance
                    first = False
                    z += jot * min(step, 1.5 * least_step)
                    continue
                if m_ < 3e-5:                                                              # nothing here: on to the next block
                    out = 1e9
                    for e in range(3):
                        r, g, m = (r0, x, p) if e == 0 else ((r1, y, s) if e == 1 else (r2, u, k))
                        if abs(r) > 1e-9:
                            out = min(out, ((o[e] + (m + (1 if r > 0 else 0)) * big) - g) / r)
                    gone = 0.02 + jot * max(2.6 * least_step, min(0.02 * z, 5.0))
                    z += max(out, 0.0) + gone
                    continue
                steps[row, 0] += 1
                thick = _smooth(R, a, b, c)
                step = min(max(0.12 / (thick + 1e-6), least_step), max(min(step, 2.6 * least_step), min(0.02 * z, 5.0))) if z >= back else least_step
                thick *= 1 - min(max((600 - z) / 300, 0.0), 1.0) * clear / (thick + clear + 1e-9)
                if thick < 3e-5:
                    z += step
                    gone = step
                    continue
                _from(H, (x - x0[0]) / c_air, (y - x0[1]) / c_air, (u - x0[2]) / c_air, c_air, G)
                G[6], G[7] = G[6] / drawn, G[7] / drawn
                q = min(max((450 - z) / 300, 0.0), 1.0)
                deep, small = deep_far + (deep_near - deep_far) * q, small_far + (small_near - small_far) * q
                fine = small * min(0.30 + thick / 0.09, 1.0)                                       # thin dust has soft edges
                deep0, deep1 = way0 * min(max((7.0 - G[6]) / 3.0, 0.0), 1.0), way1 * min(max((7.0 - G[7]) / 3.0, 0.0), 1.0)      # folds that were drawn out until they are too thin to be seen: only their mean is left
                q = min(1.0 / np.sqrt(deep0 * deep0 + deep1 * deep1 + 1e-9), 1.8)                              # and the other pattern, younger, shows more
                deep0, deep1 = deep0 * q, deep1 * q
                last0, last1 = min(max((3.4 - G[6]) / 1.4, 0.0), 1.0), min(max((3.4 - G[7]) / 1.4, 0.0), 1.0)      # the smallest go first
                tip = tiny * min((260 - z) / 120, 1.0) * min((thick - 0.02) / 0.20, 1.0) if z < 260 and thick > 0.02 else 0.0      # from two metres to a hand, on what is thick enough to have an edge
                n, fine0, fine1 = MEAN, 0.0, 0.0
                for e in range(2):
                    q, g, k0, k1, k2 = (deep0, G[6], G[0] * kT, G[1] * kT, G[2] * kT) if e == 0 else (deep1, G[7], G[3] * kT, G[4] * kT, G[5] * kT)
                    if q < 0.02:
                        continue
                    n += q * (1 - fine) * (_fold(N, k0, k1, k2, last0 if e == 0 else last1) - MEAN)
                    m = q * fine * min(max((3.0 - g) / 1.3, 0.0), 1.0)
                    if m > 0:
                        n += m * (_fold(N, k0 * 4.7, k1 * 4.7, k2 * 4.7) - MEAN)
                        if e == 0:
                            fine0 = m
                        else:
                            fine1 = m
                    m = q * tip * min((2.6 - g) / 1.1, 1.0)
                    if m > 0:
                        n += m * (_fold(N, k0 * 21.7, k1 * 21.7, k2 * 21.7) - MEAN)
                edge = min(f / (sharp * z), 3.0) if sharp > 0 else 0.0
                real = _real(n, thick, whole, deep, kept, edge)
                if real < 3e-5:
                    if edge > 0 and thick > 0.02:                                                # not to step over a small one: the closer to a fold, the shorter the step
                        q = min(deep * min(max(np.log(whole / thick) / np.log(whole / 0.006), 0.0), 1.0), kept[20])
                        step = min(step, max((q - n) * 3.0, 0.4 * least_step))
                    z += step
                    gone = step
                    continue
                if gone > 1.3 * least_step:                                                      # a fold begins somewhere in this last step: back, to find where
                    back = z
                    z -= gone - least_step * (0.05 + 0.95 * jot)
                    gone = 0.0
                    continue
                gone = 0.0
                if edge > 0 and thick > 0.02 and v > 0.3:                                        # its skin is thin, and the light falls fast behind it
                    step = min(step, max(0.15 / max(edge, real), 0.40 * least_step))
                else:
                    step = min(step, max(0.25 / real, least_step))
                k_ = v * (1 - np.exp(-real * step * long * min(z / close, 1.0)))
                dark += k_
                away += k_ * z
                if dark * left < 0.02:                                                           # too little since the last time to work out the light again
                    c0 += k_ * l0
                    c1_ += k_ * l1
                    c2_ += k_ * l2
                    v -= k_
                    z += step
                    continue
                dark = 0.0
                steps[row, 1] += 1
                # towards the sun, close by: the folds shade each other; farther: the whole cloud does
                sun, was = 0.0, 0.0
                for e in range(4):
                    s_, near_ = (2.2, 5.5, 11.5, 21.0)[e], (1.0, max(0.5, far_off), far_off, far_off)[e]                     # a point far off speaks for some ten metres: no small folds there
                    l_ = _smooth(R, a + s_ * ts[0] / cell, b + s_ * ts[1] / cell, c + s_ * ts[2] / cell)
                    if l_ > 3e-5:
                        sun += l_ * _shaded(N, G, s_, ta, kT, deep0, deep1, min(last0, near_), min(last1, near_), l_, whole, deep, kept) * (s_ * 1.27 - was)
                    was = s_ * 1.27
                y0, y1, y2 = x + was * ts[0], y + was * ts[1], u + was * ts[2]
                a1, b1, d1_ = ((y0 * B1[0, 0] + y1 * B1[0, 1] + y2 * B1[0, 2] - o1[0]) / c1[0], (y0 * B1[1, 0] + y1 * B1[1, 1] + y2 * B1[1, 2] - o1[1]) / c1[1],
                               (y0 * B1[2, 0] + y1 * B1[2, 1] + y2 * B1[2, 2] - o1[2]) / c1[2])
                through = sun + B._at(T1, a1, b1, d1_)
                open_ = 1 - B._at(S1, a1, b1, d1_)
                hollow, was, next_ = 0.0, 0.0, 0.0                                          # and towards the sky
                for e in range(3):
                    s_, near_ = (2.6, 7.5, 17.0)[e], (1.0, max(0.3, far_off), far_off)[e]
                    l_ = _smooth(R, a + s_ * sway[0] / cell, b + s_ * sway[1] / cell, c + s_ * sway[2] / cell)
                    if e == 0:
                        next_ = l_ * (1 - min(max((600 - z) / 300, 0.0), 1.0) * clear / (l_ + clear + 1e-9))
                    if l_ > 3e-5:
                        hollow += l_ * _shaded(N, G, s_, sa, kT, deep0, deep1, min(last0, near_), min(last1, near_), l_, whole, deep, kept) * (s_ * 1.35 - was)
                    was = s_ * 1.35
                above = B._at(T2, (x - o2[0]) / c2[0], (y - o2[1]) / c2[1], (u - o2[2]) / c2[2])
                beside = B._at(T3, (x * B3[0, 0] + y * B3[0, 1] + u * B3[0, 2] - o3[0]) / c3[0], (x * B3[1, 0] + y * B3[1, 1] + u * B3[1, 2] - o3[1]) / c3[1],
                               (x * B3[2, 0] + y * B3[2, 1] + u * B3[2, 2] - o3[2]) / c3[2])
                near = (floor + (1 - floor) * np.exp(-hard * hollow)) * (1 + keen * (n - 0.6))
                if creased > 0 and z < 320 and fine0 + fine1 > 0.02:                       # close by, the small folds shade each other too
                    crease, was = 0.0, 0.0
                    for e in range(3):
                        s_ = (0.55, 1.6, 3.6)[e]
                        l_ = max(thick + (next_ - thick) * s_ / 2.6, 0.0)
                        if l_ > 3e-4:
                            crease += _real(_close(N, G, s_, sa, kT, deep0, deep1, last0, last1, fine, fine0, fine1), l_, whole, deep, kept, edge) * (s_ * 1.35 - was)
                        was = s_ * 1.35
                    near *= 1 + min((320 - z) / 160, 1.0) * (1.55 * (0.10 + 0.90 * np.exp(-creased * crease)) - 1)
                shade = 0.10 + near * (0.44 * np.exp(-0.26 * above) + 0.66 * np.exp(-0.36 * beside))
                tint = B._at(SP, (x - o[0]) / c_spice, (y - o[1]) / c_spice, (u - o[2]) / c_spice)
                veil = np.exp(-z * long / vis)
                for m in range(3):
                    col = sand[m] * (1 - tint) + spice[m] * tint
                    y0 = 0.0
                    for e in range(len(passes)):
                        y0 += passes[e, 0] * (glow if e == 0 else 1.0) * np.exp(-passes[e, 1] * through) * col ** passes[e, 2]
                    y0 = (y0 * open_ * E[m] + col * (sky[m] * shade + 0.10 * E[m] * shade)) * veil + haze[m] * (1 - veil)
                    if m == 0:
                        l0 = y0
                    elif m == 1:
                        l1 = y0
                    else:
                        l2 = y0
                c0 += k_ * l0
                c1_ += k_ * l1
                c2_ += k_ * l2
                v -= k_
                if v * left < 0.010:
                    v = 0.0
                    break
                z += step
            C[i, j, 0], C[i, j, 1], C[i, j, 2], T[i, j] = c0, c1_, c2_, v
            if C.shape[2] > 4:
                C[i, j, 3], C[i, j, 4] = away, 1 - v
    return steps[:, 0].sum(), steps[:, 1].sum()


@nb.njit(parallel=True, fastmath=True, cache=True)
def lay(C, V, c, t, ask):
    """A slice of dust (c, t of march) laid behind what is already there; the pixels that were not asked for lie between four that were. A ray that is alone in what it
    has met, or missed, was unlucky: it is brought back among its four neighbours."""
    h, w, m = C.shape
    clean = np.empty((h, w, m + 1), np.float32)
    for i in nb.prange(h):
        for j in range(w):
            if not ask[i, j]:
                continue
            lone = 0 < i < h - 1 and 0 < j < w - 1 and ask[i - 1, j - 1] and ask[i - 1, j + 1] and ask[i + 1, j - 1] and ask[i + 1, j + 1]
            for q in range(m + 1):
                a = c[i, j, q] if q < m else t[i, j]
                if lone:
                    if q < m:
                        a0, a1, a2, a3 = c[i - 1, j - 1, q], c[i - 1, j + 1, q], c[i + 1, j - 1, q], c[i + 1, j + 1, q]
                    else:
                        a0, a1, a2, a3 = t[i - 1, j - 1], t[i - 1, j + 1], t[i + 1, j - 1], t[i + 1, j + 1]
                    a = min(max(a, min(a0, a1, a2, a3)), max(a0, a1, a2, a3))
                clean[i, j, q] = a
    for i in nb.prange(h):
        a = np.empty(m + 1)
        for j in range(w):
            if ask[i, j]:
                for q in range(m + 1):
                    a[q] = clean[i, j, q]
            else:
                a[:] = 0
                n = 0
                for e in range(4):
                    y, x = i + (e == 0) - (e == 1), j + (e == 2) - (e == 3)
                    if 0 <= y < h and 0 <= x < w and ask[y, x]:
                        n += 1
                        for q in range(m + 1):
                            a[q] += clean[y, x, q]
                if n == 0:
                    continue
                a /= n
            v = V[i, j]
            for q in range(m):
                C[i, j, q] += v * a[q]
            V[i, j] = v * a[m]


@nb.njit(parallel=True, fastmath=True, cache=True)
def sheet(C, V, far, front, t, hole, eye, M, f, close, T1, S1, B1, o1, c1, T2, o2, c2, T3, B3, o3, c3, ts, E, sky, haze, vis, sand, passes, frame):
    """The sand that runs over the plain just ahead of the blow, no higher than a knee: threads that come straight from the hole, towards somebody who stands there.
    front: how far from the hole the blow is; t: seconds."""
    h, w = V.shape
    for i in nb.prange(h):
        for j in range(w):
            X_, Y_ = (j + 0.5 - w / 2) / f, (h / 2 - i - 0.5) / f
            r0, r1, r2 = X_ * M[0, 0] + Y_ * M[1, 0] - M[2, 0], X_ * M[0, 1] + Y_ * M[1, 1] - M[2, 1], X_ * M[0, 2] + Y_ * M[1, 2] - M[2, 2]
            long = np.sqrt(r0 * r0 + r1 * r1 + r2 * r2)
            end = min(far[i, j], 320.0)
            floor = -0.15
            if r2 < 0:                                                                       # the ground is not quite level: it is taken where this ray meets it, or beside somebody who stands there
                floor = 0.6
                for q in range(-4, 5):
                    floor = min(floor, eye[2] + min(far[i, min(max(j + 7 * q, 0), w - 1)], 320.0) * r2)
                floor = max(floor, -0.8)
            e = min(max((end - 150) / 170, 0.0), 1.0)
            floor = floor * (1 - e) - 0.15 * e
            z, v = close * (0.35 + 0.1 * _hash(j, i, frame, 7)), V[i, j]
            low = 0.0 if r2 >= 0 else 1.0 / -r2                                                  # metres of the way for each metre down
            while z < end and v > 0.01:
                step = 0.075 * z + 0.12
                x, y, up = eye[0] + z * r0, eye[1] + z * r1, eye[2] + z * r2 - floor
                if up > 3.2:
                    if r2 >= 0:
                        break
                    z += max(step, 0.8 * (up - 3.2) * low)
                    continue
                if low > 0:
                    step = min(step, max(0.20 * (up + 0.12) * low, 0.10))
                dx, dy = x - hole[0], y - hole[1]
                s = np.sqrt(dx * dx + dy * dy) - front
                e = (1.0 if s < 0 else max(1 - s / 110.0, 0.0) ** 1.4) * min(max((280 - z) / 150, 0.0), 1.0)          # farther, the dust hides it
                if e > 0:
                    a = np.arctan2(dy, dx) * 650
                    a += 7.0 * (noise(a / 11.0, s / 37.0, 0.5 * t, 124) - 0.5) + 2.2 * (noise(a / 3.1, s / 12.0, 0.9 * t, 125) - 0.5)      # they wind: nobody looks along one of them
                    n = 0.36 * noise(a / 1.3, s / 21.0, 0.8 * t, 121) + 0.37 * (0.5 + min(max((170 - z) / 60, 0.0), 1.0) * (noise(a / 0.42 + 7, s / 9.5, 1.4 * t, 122) - 0.5))
                    n += 0.27 * (0.5 + min(max((80 - z) / 40, 0.0), 1.0) * (noise(a / 0.14, s / 4.5, 2.0 * t, 123) - 0.5))
                    n = min(max((n - 0.47) * 4.6, 0.0), 1.0)
                    k = 0.42 * e * (0.02 + 0.98 * n) * np.exp(-max(up, 0.0) / (0.06 + 0.26 * n * e))
                    if k > 1e-4:
                        u = up + floor
                        a, b, c = ((x * B1[0, 0] + y * B1[0, 1] + u * B1[0, 2] - o1[0]) / c1[0], (x * B1[1, 0] + y * B1[1, 1] + u * B1[1, 2] - o1[1]) / c1[1], (x * B1[2, 0] + y * B1[2, 1] + u * B1[2, 2] - o1[2]) / c1[2])
                        through, open_ = B._at(T1, a, b, c), 1 - B._at(S1, a, b, c)
                        above = B._at(T2, (x - o2[0]) / c2[0], (y - o2[1]) / c2[1], (u - o2[2]) / c2[2])
                        beside = B._at(T3, (x * B3[0, 0] + y * B3[0, 1] + u * B3[0, 2] - o3[0]) / c3[0], (x * B3[1, 0] + y * B3[1, 1] + u * B3[1, 2] - o3[1]) / c3[1],
                                       (x * B3[2, 0] + y * B3[2, 1] + u * B3[2, 2] - o3[2]) / c3[2])
                        shade = (0.10 + 0.40 * np.exp(-0.26 * above) + 0.55 * np.exp(-0.36 * beside)) * (0.58 + 0.34 * n)
                        m = v * (1 - np.exp(-k * step * long * min(z / close, 1.0)))
                        veil = np.exp(-z * long / vis)
                        for q in range(3):
                            l_ = 0.0
                            for o in range(len(passes)):
                                l_ += passes[o, 0] * np.exp(-passes[o, 1] * through) * sand[q] ** passes[o, 2]
                            C[i, j, q] += m * ((l_ * open_ * E[q] + sand[q] * shade * (0.9 * sky[q] + 0.05 * E[q])) * veil + haze[q] * (1 - veil))
                        v -= m
                z += step
            V[i, j] = v
