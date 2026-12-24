"""The sand that the worm throws in the air, grain by grain. Plain numpy and numba, no Blender.

The air is a fluid on a grid: it flows round the worm, does not pass through the ground, and is dragged along by the sand that falls
through it, just as a great waterfall makes its own wind. Every grain has a weight: the coarse ones fly like stones, the fine ones go where the
air goes and hang there. Where the coarse sand lands, dust starts, and the wind of its own fall spreads it over the plain. Blocks of the crust are torn
off with it: they fly like stones, crumble, leave a trail, and burst where they fall. A blow runs ahead of all this along the ground.

Metres, in the worm's own axes: x ahead of it, y to its left, z above the plain, the hole at 0.
"""
from __future__ import annotations

import numba as nb
import numpy as np
from scipy import fft

import worm_ground as P
import worm_motion as K
import worm_plan as W
from rock import fbm

G = 9.81
HALF, HIGH = 1100.0, 1750.0
LIFE = 1.25                                               # seconds that a pattern of folds lasts in the dust; there are two at a time, one fades as the other grows


# ------------------------------------------------------------------ on a grid ---
@nb.njit(fastmath=True, inline="always")
def _at(A, x, y, z):
    """A read between its points (x, y, z in cells), held at its borders."""
    X, Y, Z = A.shape
    x, y, z = min(max(x, 0.0), X - 1.001), min(max(y, 0.0), Y - 1.001), min(max(z, 0.0), Z - 1.001)
    i, j, k = int(x), int(y), int(z)
    f, g, h = x - i, y - j, z - k
    return ((A[i, j, k] * (1 - f) + A[i + 1, j, k] * f) * (1 - g) + (A[i, j + 1, k] * (1 - f) + A[i + 1, j + 1, k] * f) * g) * (1 - h) + (
        (A[i, j, k + 1] * (1 - f) + A[i + 1, j, k + 1] * f) * (1 - g) + (A[i, j + 1, k + 1] * (1 - f) + A[i + 1, j + 1, k + 1] * f) * g) * h


@nb.njit(parallel=True, fastmath=True, cache=True)
def _carry(q, u, v, w, k):
    """q carried by the wind (u, v, w: at the centres of the cells; k: seconds in a cell)."""
    X, Y, Z = q.shape
    a = np.empty_like(q)
    for i in nb.prange(X):
        for j in range(Y):
            for l in range(Z):
                a[i, j, l] = _at(q, i - k * u[i, j, l], j - k * v[i, j, l], l - k * w[i, j, l])
    out = np.empty_like(q)
    for i in nb.prange(X):                                                         # and back, to give again what the way there has blurred
        for j in range(Y):
            for l in range(Z):
                x, y, z = i - k * u[i, j, l], j - k * v[i, j, l], l - k * w[i, j, l]
                b = _at(a, i + k * u[i, j, l], j + k * v[i, j, l], l + k * w[i, j, l])
                r = a[i, j, l] + 0.5 * (q[i, j, l] - b)
                x, y, z = min(max(x, 0.0), X - 1.001), min(max(y, 0.0), Y - 1.001), min(max(z, 0.0), Z - 1.001)
                lo, hi = 1e9, -1e9
                for c in range(8):
                    p = q[int(x) + (c & 1), int(y) + ((c >> 1) & 1), int(z) + (c >> 2)]
                    lo, hi = min(lo, p), max(hi, p)
                out[i, j, l] = min(max(r, lo), hi)
    return out


@nb.njit(parallel=True, fastmath=True, cache=True)
def _body(P, V, R, n, x0, cell, shape):
    """How far every point of a grid is from the hide (less than 0: inside), and how fast the hide moves there. P, V: its line and how fast it goes, R: its girth."""
    X, Y, Z = shape
    d, vel = np.empty(shape, np.float32), np.empty((3, X, Y, Z), np.float32)
    for i in nb.prange(X):
        for j in range(Y):
            for l in range(Z):
                x, y, z = x0[0] + i * cell, x0[1] + j * cell, x0[2] + l * cell
                best, kk, ff = 1e9, 0, 0.0
                for k in range(n - 1):
                    a, b, c = P[k + 1, 0] - P[k, 0], P[k + 1, 1] - P[k, 1], P[k + 1, 2] - P[k, 2]
                    f = min(max(((x - P[k, 0]) * a + (y - P[k, 1]) * b + (z - P[k, 2]) * c) / (a * a + b * b + c * c + 1e-6), 0.0), 1.0)
                    e = np.sqrt((x - P[k, 0] - f * a) ** 2 + (y - P[k, 1] - f * b) ** 2 + (z - P[k, 2] - f * c) ** 2) - R[k] * (1 - f) - R[k + 1] * f
                    if e < best:
                        best, kk, ff = e, k, f
                d[i, j, l] = best
                for c in range(3):
                    vel[c, i, j, l] = V[kk, c] * (1 - ff) + V[kk + 1, c] * ff
    return d, vel


@nb.njit(parallel=True, fastmath=True, cache=True)
def _finer(A, k, shape):
    out = np.empty(shape, np.float32)
    for i in nb.prange(shape[0]):
        for j in range(shape[1]):
            for l in range(shape[2]):
                out[i, j, l] = _at(A, i * k, j * k, l * k)
    return out


@nb.njit(parallel=True, fastmath=True, cache=True)
def _give(x, v, vt, m, n, u, dt, x0, cell, shape, T=4):
    """What the grains give to the air: how much of them holds on to it, and the push they bring."""
    X, Y, Z = shape
    S = np.zeros((T, 4, X, Y, Z), np.float32)
    for t in nb.prange(T):
        for q in range(n * t // T, n * (t + 1) // T):
            if vt[q] <= 0:
                continue
            a, b, c = (x[q, 0] - x0[0]) / cell, (x[q, 1] - x0[1]) / cell, (x[q, 2] - x0[2]) / cell
            i, j, l = int(a), int(b), int(c)
            if a < 0 or b < 0 or c < 0 or i > X - 2 or j > Y - 2 or l > Z - 2:
                continue
            f, g, h = a - i, b - j, c - l
            k = dt * G / vt[q]
            w = m[q] * k / (1 + k)
            for p in range(8):
                s = w * (f if p & 1 else 1 - f) * (g if p & 2 else 1 - g) * (h if p & 4 else 1 - h)
                I, J, L = i + (p & 1), j + ((p >> 1) & 1), l + (p >> 2)
                S[t, 0, I, J, L] += s
                for e in range(3):
                    S[t, e + 1, I, J, L] += s * v[q, e]
    out = np.zeros((4, X, Y, Z), np.float32)
    for i in nb.prange(X):
        for t in range(T):
            out[:, i] += S[t, :, i]
    return out


@nb.njit(fastmath=True, inline="always")
def _rough(x, y, z, t):
    """The small whirls that the grid cannot hold: divergence-free, from 90 metres to 4."""
    a = b = c = 0.0
    for k, s in ((0.055, 1.0), (0.121, 0.76), (0.262, 0.58), (0.56, 0.44), (1.19, 0.33)):
        X, Y, Z = x * k + 0.31 * t, y * k - 0.23 * t, z * k - 0.40 * t
        a += s * (np.sin(1.3 * Y + 1.7 * np.sin(0.7 * Z)) + np.cos(1.1 * Z + 1.9 * np.sin(0.6 * Y + 1.0)))
        b += s * (np.sin(1.2 * Z + 1.6 * np.sin(0.8 * X + 2.0)) + np.cos(1.4 * X + 1.5 * np.sin(0.5 * Z)))
        c += s * (np.sin(1.1 * X + 1.8 * np.sin(0.6 * Y)) + np.cos(1.3 * Y + 1.7 * np.sin(0.7 * X + 3.0)))
    return a, b, c


@nb.njit(parallel=True, fastmath=True, cache=True)
def _fly(x, v, vt, own, n, u, vv, w, whirl, D, x1, cell1, bv, dt, t, x0, cell, bank, lift, hole, touch):
    """One step for every grain. D, bv: distance to the hide and its speed. Those that touch the ground are marked."""
    for q in nb.prange(n):
        if vt[q] <= 0:
            continue
        a, b, c = (x[q, 0] - x0[0]) / cell, (x[q, 1] - x0[1]) / cell, (x[q, 2] - x0[2]) / cell
        U, V_, Wz = _at(u, a, b, c), _at(vv, a, b, c), _at(w, a, b, c)
        s = _at(whirl, a, b, c)
        r = _rough(x[q, 0] + 1.5 * own[q], x[q, 1] - 1.5 * own[q], x[q, 2], t)              # neighbours go together: threads and folds
        k = dt * G / vt[q]                                                          # how fast it takes the speed of the air
        gust = 0.30 * s * min(1.0, 14.0 / vt[q] + 0.25)
        v[q, 0] = (v[q, 0] + k * (U + gust * r[0])) / (1 + k)
        v[q, 1] = (v[q, 1] + k * (V_ + gust * r[1])) / (1 + k)
        v[q, 2] = (v[q, 2] - G * dt + k * (Wz + gust * r[2])) / (1 + k)
        for e in range(3):
            x[q, e] += v[q, e] * dt
        a, b, c = (x[q, 0] - x1[0]) / cell1, (x[q, 1] - x1[1]) / cell1, (x[q, 2] - x1[2]) / cell1
        d = _at(D, a, b, c)
        skin = 1.0 + 5.0 * own[q]
        if d < skin:                                                                 # it meets the hide: slides on it, a little carried along
            h = 0.5
            g0, g1, g2 = _at(D, a + h, b, c) - _at(D, a - h, b, c), _at(D, a, b + h, c) - _at(D, a, b - h, c), _at(D, a, b, c + h) - _at(D, a, b, c - h)
            l = 1.0 / np.sqrt(g0 * g0 + g1 * g1 + g2 * g2 + 1e-9)
            g0, g1, g2 = g0 * l, g1 * l, g2 * l
            push = min(skin - d, 60.0)
            x[q, 0] += g0 * push
            x[q, 1] += g1 * push
            x[q, 2] += g2 * push
            b0, b1, b2 = _at(bv[0], a, b, c), _at(bv[1], a, b, c), _at(bv[2], a, b, c)
            r0, r1, r2 = v[q, 0] - b0, v[q, 1] - b1, v[q, 2] - b2
            into = r0 * g0 + r1 * g1 + r2 * g2
            if into < 0:
                r0, r1, r2 = r0 - 1.25 * into * g0, r1 - 1.25 * into * g1, r2 - 1.25 * into * g2
            f = 1 - 0.35 * dt
            v[q, 0], v[q, 1], v[q, 2] = b0 + f * r0, b1 + f * r1, b2 + f * r2
        dx, dy = (x[q, 0] - hole[0]) / hole[2], (x[q, 1] - hole[1]) / hole[3]
        swell = max(1 - ((x[q, 0] - hole[0]) ** 2 + (x[q, 1] - hole[1]) ** 2) / 184900.0, 0.0)
        floor = max(bank - 0.5 * max((np.sqrt(dx * dx + dy * dy) - 1) * hole[3], 0.0), lift * swell * swell)
        if x[q, 2] < floor:
            x[q, 2] = floor + 0.5
            touch[q] = 1


@nb.njit(parallel=True, cache=True)
def _noise(p, s, o):
    out = np.empty(len(p), np.float32)
    for i in nb.prange(len(p)):
        out[i] = fbm(p[i, 0], p[i, 1], p[i, 2], s, o)
    return out


def spread(shape):
    """How pressure spreads on a grid that is closed below and above, and goes on without end on its sides: for still()."""
    X, Y, Z = shape
    kx, ky = 2 - 2 * np.cos(2 * np.pi * np.fft.fftfreq(X)), 2 - 2 * np.cos(2 * np.pi * np.fft.rfftfreq(Y))
    kz = 2 - 2 * np.cos(np.pi * np.arange(Z) / Z)
    lap = -(kx[:, None, None] + ky[None, :, None] + kz[None, None])
    lap[0, 0, 0] = 1
    return lap.astype(np.float32)


def still(u, lap):
    """The wind u made such that nothing is lost and nothing passes through the ground."""
    shape = u[0].shape
    f = [np.zeros((shape[0], shape[1], shape[2] + 1), np.float32) if e == 2 else None for e in range(3)]
    f[0], f[1] = 0.5 * (u[0] + np.roll(u[0], 1, 0)), 0.5 * (u[1] + np.roll(u[1], 1, 1))
    f[2][:, :, 1:-1] = 0.5 * (u[2][:, :, 1:] + u[2][:, :, :-1])
    div = np.roll(f[0], -1, 0) - f[0] + np.roll(f[1], -1, 1) - f[1] + f[2][:, :, 1:] - f[2][:, :, :-1]
    h = fft.rfft(fft.dct(div, type=2, axis=2, workers=4), axis=1, workers=4)
    h = fft.fft(h, axis=0, workers=4) / lap
    h[0, 0, 0] = 0
    p = fft.idct(fft.irfft(fft.ifft(h, axis=0, workers=4), shape[1], axis=1, workers=4), type=2, axis=2, workers=4).astype(np.float32)
    u[0] -= 0.5 * (np.roll(p, -1, 0) - np.roll(p, 1, 0))
    u[1] -= 0.5 * (np.roll(p, -1, 1) - np.roll(p, 1, 1))
    q = np.concatenate([p[:, :, :1], p, p[:, :, -1:]], 2)
    u[2] -= 0.5 * (q[:, :, 2:] - q[:, :, :-2])


def blow(t):
    """How far from the hole the blow has come, and how fast it goes."""
    since = t - 3.05
    return (320 + 760 * (1 - np.exp(-since / 3.0)), 253 * np.exp(-since / 3.0)) if 0 < since < 6.5 else (0.0, 0.0)


def hole():
    """Where the worm goes through the plain: its middle, and how wide it is ahead and across."""
    line = K.Line(K.LASTS)
    k = int(np.argmin(np.abs(line.p[: len(line.p) // 2, 2])))
    r = float(W.radius(line.s[k])) * W.SCALE
    return np.array([line.p[k, 0] * W.SCALE, line.p[k, 1] * W.SCALE, r / max(abs(line.t[k, 2]), 0.3), r])


class Blocks:
    """Pieces of the crust of the plain, from the size of a car to that of a house. Each is what is left between flat cuts (sand_light draws them)."""

    def __init__(self, burst, many=4400, shapes=48, seed=8):
        self.b, self.rng, self.many = burst, np.random.default_rng(seed), many
        g = self.rng
        n = g.normal(0, 1, (shapes, 6, 3)) * (1.0, 1.0, 1.5)                                  # cut at random, more of the cuts above and below: it is a crust
        n /= np.linalg.norm(n, axis=2, keepdims=True)
        self.N, self.H = np.concatenate([n, -n], 1).astype(np.float32), g.uniform(0.40, 1.0, (shapes, 12)).astype(np.float32)
        d = g.normal(0, 1, (14, 3))
        self.heart = 0.55 * d / np.linalg.norm(d, axis=1, keepdims=True)                       # points of it, for the shade it casts
        self.x, self.v, self.r = np.zeros((many, 3)), np.zeros((many, 3)), np.zeros(many)
        self.axis = g.normal(0, 1, (many, 3))
        self.axis /= np.linalg.norm(self.axis, axis=1, keepdims=True)
        self.turn, self.angle, self.kind = g.normal(0, 1.3, many), g.uniform(0, 6, many), g.integers(0, shapes, many)
        self.crumbles = np.where(g.random(many) < 0.30, 1.0, 0.06)                            # a third of them come apart as they fly
        self.when = 2.95 + 2.4 * g.random(many) ** 1.6                                         # most of them at the first instant
        self.alive = np.zeros(many, bool)
        self.fell = []                                                                       # when, where and how big: they are heard

    def leave(self, t, dt, speed):
        g, b = self.rng, self.b
        i = np.flatnonzero((self.when >= t) & (self.when < t + dt))
        n = len(i)
        if n:
            cx, cy, long, r = b.hole
            a, near = g.uniform(0, 2 * np.pi, n), g.uniform(0.35, 1.05, n)
            wide = _noise(np.stack([2.1 * np.cos(a) + 9, 2.1 * np.sin(a), np.full(n, 0.45 * t)], 1), 73, 3) - 0.5           # they go with the streams of sand
            self.x[i] = np.stack([cx + long * near * np.cos(a), cy + r * near * np.sin(a), np.full(n, K.dome(t)[0] * 0.8)], 1)
            self.r[i] = 1.1 + 8.5 * g.random(n) ** 5
            fast = min(max(speed, 150), 185) * g.uniform(0.20, 1.24, n) * (1 + 0.8 * wide) * (1 - 0.03 * self.r[i])
            lean = np.radians(np.clip(26 + 60 * wide + g.normal(0, 13, n), 3, 70))
            self.v[i] = np.stack([fast * np.sin(lean) * np.cos(a), fast * np.sin(lean) * np.sin(a), fast * np.cos(lean)], 1)
            self.alive[i] = True

    def fly(self, dt):
        g, b, k = self.rng, self.b, np.flatnonzero(self.alive)
        if not len(k):
            return
        self.v[k, 2] -= G * dt
        fast = np.linalg.norm(self.v[k], axis=1)
        self.v[k] *= (1 - 0.0011 * fast / np.sqrt(self.r[k]) * dt * 1.5)[:, None]
        self.x[k] += self.v[k] * dt
        self.angle[k] += self.turn[k] * dt
        self.r[k] *= 1 - 0.10 * self.crumbles[k] * dt
        many = dt / b.share * 20 * self.crumbles[k] * self.r[k] ** 1.6 * (fast / 60)             # what the wind tears off: its trail
        q = np.repeat(k, g.poisson(many))
        n = len(q)
        if n:
            back = g.random((n, 1)) * dt
            e = g.normal(0, 1, (n, 3))
            b.add(self.x[q] - self.v[q] * back + e * self.r[q, None] * 0.45, self.v[q] * g.uniform(0.10, 0.80, (n, 1)) + e * 1.6, *b.grains(n, 0.10, 2.2), 0.15)
        x, y = self.x[k, 0] - b.hole[0], self.x[k, 1] - b.hole[1]
        low = 74.0 * K.dome(b.t)[1] - 0.5 * np.maximum(np.hypot(x, y) - b.hole[3], 0)
        down = k[self.x[k, 2] < np.maximum(low, 0) + 0.3 * self.r[k]]                            # it bursts where it falls
        down = down[self.v[down, 2] < 0]
        self.fell += [(b.t, *(float(v) for v in self.x[i]), float(self.r[i])) for i in down]
        q = np.repeat(down, (30 * self.r[down] ** 1.9 / b.share).astype(int))
        n = len(q)
        if n:
            a, u = g.uniform(0, 2 * np.pi, n), g.random(n)
            hit = np.linalg.norm(self.v[q], axis=1)
            out = hit * 0.42 * u
            v = np.stack([out * np.cos(a) + 0.3 * self.v[q, 0], out * np.sin(a) + 0.3 * self.v[q, 1], hit * 0.45 * g.random(n) ** 1.6 * (1.1 - u)], 1)
            b.add(self.x[q] + g.normal(0, 0.5, (n, 3)) * self.r[q, None] + (0, 0, 2), v, *b.grains(n, 0.30, 2.0), 0.15)
        self.alive[down] = False

    def turned(self, k):
        """How the blocks k are turned: matrices, from their own axes to the worm's."""
        c, s, (x, y, z) = np.cos(self.angle[k]), np.sin(self.angle[k]), self.axis[k].T
        o = 1 - c
        return np.stack([np.stack([c + x * x * o, x * y * o - z * s, x * z * o + y * s], 1), np.stack([y * x * o + z * s, c + y * y * o, y * z * o - x * s], 1),
                         np.stack([z * x * o - y * s, z * y * o + x * s, c + z * z * o], 1)], 1)


class Burst:
    """step() brings the sand to the next moment. x: where the grains are, area: how much light each stops (square metres), size: how wide it is spread."""

    def __init__(self, many=2_000_000, cell=20.0, seed=4, room=1.7, watched=None):
        """many: how finely the sand is cut (a grain stands for more when there are fewer); room: how many times that there may be at once.
        watched: (angle round the hole, how wide), radians: where somebody stands on the plain; the wave of dust that reaches them is cut finer."""
        self.cell, self.rng, self.t, self.watched = cell, np.random.default_rng(seed), 0.0, watched
        self.shape = (int(2 * HALF / cell), int(2 * HALF / cell), int(HIGH / cell))
        self.x0 = np.array([-HALF + cell / 2, -HALF + cell / 2, cell / 2])
        self.u = [np.zeros(self.shape, np.float32) for _ in range(3)]
        self.cut, self.share = many, 8_000_000 / many
        many = int(many * room)
        self.many, self.n = many, 0
        self.blocks, self.plain = Blocks(self), P.Plain()
        self.x, self.v = np.zeros((many, 3), np.float32), np.zeros((many, 3), np.float32)
        self.vt, self.m, self.area, self.size, self.own, self.tint = (np.zeros(many, np.float32) for _ in range(6))
        self.free = np.zeros(0, np.int64)
        self.here = np.stack(np.meshgrid(*(self.x0[e] + cell * np.arange(self.shape[e]) for e in range(3)), indexing="ij")).astype(np.float32)
        self.birth, self.laid, self.shift = [self.here.copy(), self.here.copy()], [0.0, -0.5 * LIFE], self.rng.uniform(0, 500, (2, 3))
        self.lap = spread(self.shape)
        g, m = np.random.default_rng(seed + 1), 340                                   # the lances: each its way up, its strength, its moment
        early = g.random(m) ** 1.7
        self.lances = dict(a=g.uniform(0, 2 * np.pi, m), lean=np.radians(np.clip(g.normal(30, 15, m), 3, 68)), side=g.normal(0, 0.16, m), fast=g.uniform(120, 300, m), when=2.95 + 2.6 * early,
                           long=g.uniform(0.30, 1.4, m), wide=0.5 + 2.6 * g.random(m) ** 2, much=np.exp(g.normal(-0.9, 0.95, m)), rim=0.35 + 0.6 * W.smooth(3.0, 4.2, 2.95 + 2.6 * early))
        self.hole = hole()
        self.rings = np.array([(s, l, p) for s, l, p in W.rings()])
        self.rain = []                                                                       # how much sand meets the ground, moment by moment
        self.solid(0.0, 1 / 24)

    @property
    def age(self):
        """How far each of the two patterns of folds is in its life, 0..1."""
        return (self.t - np.array(self.laid)) / LIFE

    # .................................................................. the worm in the air
    def solid(self, t, dt):
        s = np.arange(-12.0, K.out(K.LASTS) + 60, 1.5)
        a, b = K.Line(t), K.Line(t + dt)
        P, Q = a.at(s)[0] * W.SCALE, b.at(s)[0] * W.SCALE
        keep = P[:, 2] > -350
        self.P, self.Pv = P[keep], ((Q - P) / dt)[keep]
        self.cell1, self.x1 = 25.0, np.array([-HALF, -HALF, -50.0])
        n = (int(2 * HALF / 25) + 1, int(2 * HALF / 25) + 1, int((HIGH + 50) / 25) + 1)
        self.D, self.bv = _body(self.P, self.Pv, K.girth(s[keep], K.gape(t)) * W.SCALE, len(self.P), self.x1, 25.0, n)

    def far(self, p):
        """Metres from the hide."""
        q = (np.asarray(p) - self.x1) / self.cell1
        return np.array([_at(self.D, *c) for c in q])

    # ....................................................................... new sand
    def add(self, x, v, vt, m, area, size, tint=0.0):
        """tint: how much spice is in it."""
        n = len(x)
        if n == 0:
            return
        i = self.free[:n]
        self.free = self.free[len(i):]
        fresh = min(n - len(i), self.many - self.n)
        i = np.concatenate([i, np.arange(self.n, self.n + fresh)])
        self.n += fresh
        n = len(i)
        self.x[i], self.v[i], self.vt[i], self.m[i], self.area[i], self.size[i] = x[:n], v[:n], vt[:n], m[:n], area[:n], size[:n]
        self.own[i], self.tint[i] = self.rng.random(n), np.broadcast_to(tint, len(x))[:n]

    def grains(self, n, coarse, much=1.0):
        """Weights: `coarse` is the share that flies like stones. Returns fall speed, mass (kg), area, size."""
        g, k = self.rng, self.share
        big = g.random(n) < coarse
        vt = np.where(big, np.exp(g.normal(np.log(48.0), 0.28, n)), np.exp(g.normal(np.log(3.2), 0.60, n)))
        return vt, np.where(big, 26.0, 2.6) * k * much, np.where(big, 0.85, 1.9) * k * much, np.where(big, 0.7, 1.7) * g.uniform(0.6, 1.6, n)

    def puffs(self, c, R, v, out, roll, many, much, tint=0.0):
        """Balls of dust, lumpy, that roll. c, v: where and how fast; R: metres; out: the way they roll, level; roll: metres a second at their skin; many: grains in
        each; much: what each grain stops, times the usual."""
        g, k = self.rng, np.repeat(np.arange(len(R)), many)
        n = len(k)
        if n == 0:
            return
        e = g.normal(0, 1, (n, 3))
        e /= np.linalg.norm(e, axis=1, keepdims=True)
        lumps = 0.62 + 0.80 * _noise(1.25 * e + 9.7 * k[:, None], 107, 3)
        p = e * (R[k] * lumps * g.random(n) ** 0.40)[:, None]
        o = np.stack([out[k, 0], out[k, 1], np.zeros(n)], 1)
        turn = p[:, 2:] * o - (p * o).sum(1, keepdims=True) * (0, 0, 1)                    # its top goes ahead, its front goes down
        x = c[k] + p
        x[:, 2] = np.where(x[:, 2] < 0.5, 0.5 + 0.4 * np.abs(x[:, 2] - 0.5), x[:, 2])
        vt, m, area, size = self.grains(n, 0.0)
        f = np.broadcast_to(much, len(R))[k]
        self.add(x, v[k] + (roll[k] / R[k])[:, None] * turn + 0.10 * p + g.normal(0, 0.8, (n, 3)), vt, m * f, area * f, size * f ** 0.4, np.broadcast_to(tint, len(R))[k])

    def emit(self, t, dt):
        g = self.rng
        speed = (K.out(t + 0.05) - K.out(t - 0.05)) * 10 * W.SCALE
        per = dt * self.cut / 8_000_000
        cx, cy, long, r = self.hole
        bank = 74.0 * K.dome(t)[1]
        # the cracks smoke while the ground swells, then blow like whales
        n = int(9_000_000 * per * K.W.smooth(0.9, 2.4, t) * (1 - K.W.smooth(3.2, 3.9, t)))
        if n:
            a, d = g.uniform(0, 2 * np.pi, n), 400 * np.sqrt(g.random(n))
            x, y = cx + d * np.cos(a), cy + d * np.sin(a)
            crack = self.plain.read(self.plain.open(t), x, y)
            blast = np.clip(5.0 * (_noise(np.stack([x / 21, y / 21, np.full(n, 0.9 * t)], 1), 71, 3) - 0.50), 0, 1) * float(K.W.smooth(1.7, 3.2, t))
            keep = g.random(n) < np.clip(crack - 0.30, 0, 1) * (0.10 + 0.9 * blast)
            x, y, a, blast = x[keep], y[keep], a[keep], blast[keep]
            n = len(x)
            up = (5 + 82 * blast) * g.random(n) ** 0.8
            side = g.normal(0, 0.07, (n, 2)) * up[:, None]
            vt, m, area, size = self.grains(n, 0.30, 0.8)
            self.add(np.stack([x, y, self.plain.lifted(x, y, t) + 1 + up * dt * g.random(n)], 1), np.stack([side[:, 0] + 0.12 * up * np.cos(a), side[:, 1] + 0.12 * up * np.sin(a), up], 1), vt, m, area, 0.6 * size)
        # it comes through: a crown of jets all round it, then what its hide drags out
        go = K.W.smooth(2.85, 3.45, t) * (1 - 0.90 * K.W.smooth(3.9, 7.0, t)) * np.clip(speed / 130, 0.0, 1.3)
        n = int(3_000_000 * per * go)
        a = g.uniform(0, 2 * np.pi, n)
        ca, sa = np.cos(a), np.sin(a)
        z_ = np.full(n, t)
        wide = _noise(np.stack([2.1 * ca + 9, 2.1 * sa, 0.45 * z_], 1), 73, 3) - 0.5
        jet = 1 - 2.6 * np.abs(_noise(np.stack([5.2 * ca, 5.2 * sa + 5, 0.55 * z_], 1), 79, 3) - 0.5)          # narrow streams, thin sheets between them
        thin = _noise(np.stack([19 * ca, 19 * sa + 7, 1.6 * z_], 1), 85, 3) - 0.5
        thread = _noise(np.stack([58 * ca, 58 * sa + 7, 4.5 * z_], 1), 87, 2) - 0.5
        force = np.clip(0.62 * jet ** 2 + 1.3 * wide + 0.8 * thin + 0.45 * thread + 0.12, 0.05, 1.25)
        keep = g.random(n) < (0.10 + force ** 1.6) * np.clip(0.9 + 2.6 * thread, 0.15, 1.6)
        a, ca, sa, force, wide, thin = a[keep], ca[keep], sa[keep], force[keep], wide[keep], thin[keep]
        n = len(a)
        early = 1 - K.W.smooth(3.1, 4.6, t)
        layer = np.abs(g.normal(0, 1, n))                                             # the sand closest to the hide is thrown the hardest
        out = layer * (13 + 22 * early) + 2
        z = np.full(n, max(bank, K.dome(t)[0] * early)) * g.uniform(0.6, 1.0, n)
        shrink = 1 - 0.55 * early * g.random(n)                                       # at first the opening is only as wide as the tip of its head
        p = np.stack([cx + (long + out) * ca * shrink, cy + (r + out) * sa * shrink, z], 1)
        fast = np.minimum(speed, 185) * (0.24 + 1.10 * force) * np.exp(-0.38 * layer) * g.normal(1, 0.05, n)
        lean = np.radians(np.clip(17 + 16 * early + 60 * wide + 34 * thin + 9 * layer, 4, 62))                  # each stream has its own way up
        self.add(p, np.stack([fast * np.sin(lean) * ca, fast * np.sin(lean) * sa, fast * np.cos(lean)], 1) + g.normal(0, 1.5, (n, 3)), *self.grains(n, 0.66),
                 np.clip(2.6 * (_noise(np.stack([3.1 * ca + 40, 3.1 * sa, 0.8 * np.full(n, t)], 1), 91, 3) - 0.50) + 0.5 * thin, 0, 0.42))
        # lances: narrow streams that leave much faster than the rest, stretch, and fall apart high up
        q = self.lances
        on = np.flatnonzero((t + dt > q["when"]) & (t < q["when"] + q["long"]))
        if len(on):
            beat = np.clip(4.0 * _noise(np.stack([on * 3.7, np.full(len(on), 7.0 * t), on * 1.3], 1), 111, 2) - 1.0, 0.05, 2.5)      # by fits and starts
            i = np.repeat(on, g.poisson(9_000 * per * beat * q["much"][on] / q["long"][on]))
            n = len(i)
            age = np.clip((t + dt * g.random(n) - q["when"][i]) / q["long"][i], 0, 1)
            fast = q["fast"][i] * (1 - 0.58 * age)
            a, l = q["a"][i] + q["side"][i], q["lean"][i]
            d = np.stack([np.sin(l) * np.cos(a), np.sin(l) * np.sin(a), np.cos(l)], 1) + g.normal(0, 1, (n, 3)) * (0.006 + 0.020 * age)[:, None]
            p = np.stack([cx + long * q["rim"][i] * np.cos(q["a"][i]), cy + r * q["rim"][i] * np.sin(q["a"][i]), np.full(n, 0.75 * max(K.dome(t)[0], bank))], 1)
            p += g.normal(0, 1, (n, 3)) * (q["wide"][i] * (0.45 + 0.9 * age))[:, None] + d * (fast * dt * g.random(n))[:, None]
            vt, m, area, size = self.grains(n, 0.95)
            self.add(p, d * fast[:, None], np.where(vt > 14, 1.2 * vt, vt), m, area, size, 0.10)
        # the foot of the bank: sand that slides away from the hole, and smokes
        way = lambda a: np.stack([np.cos(a), np.sin(a)], 1)
        go = K.W.smooth(2.9, 3.6, t) * (0.25 + 0.75 * np.clip(speed / 170, 0, 1)) * (1 - 0.7 * K.W.smooth(6, 12, t))
        n = g.poisson(20 * go * dt * 24)
        a = g.uniform(0, 2 * np.pi, n)
        some = np.clip(3.2 * (_noise(np.stack([4.2 * np.cos(a), 4.2 * np.sin(a) + 8, np.full(n, 0.5 * t)], 1), 101, 3) - 0.34), 0.05, 1.3)
        out = g.uniform(5, 40 + 2 * max(bank, 20), n)
        R = (5 + 15 * g.random(n) ** 1.6) * (0.6 + 0.6 * some)
        c = np.concatenate([np.array([cx, cy]) + way(a) * np.stack([long + out, r + out], 1), (np.maximum(max(bank, K.dome(t)[0] * early) - 0.5 * out, 0) + 0.45 * R)[:, None]], 1)
        go_ = 16 + 46 * some * g.random(n)
        self.puffs(c, R, np.concatenate([way(a) * go_[:, None], (24 * some * g.random(n))[:, None]], 1), way(a), 0.5 * go_, g.poisson(2.6 * R ** 2 / self.share), 2.5)
        # the blow: a low wall of dust that races over the plain, ahead of everything (step() gives it its wind)
        front, pace = blow(t)
        if pace > 0:
            n = g.poisson((30 if self.watched is None else 40) * np.exp(-(t - 3.05) / 2.6) * dt * 24)
            a, each = g.uniform(0, 2 * np.pi, n), np.ones(n)
            if self.watched is not None:
                at, wide = self.watched
                a = np.where(g.random(n) < 0.16, g.normal(at, 1.4 * wide, n), a)
                each = np.where(np.abs((a - at + np.pi) % (2 * np.pi) - np.pi) < 1.8 * wide, 0.22, 1.0)
            some = np.clip(3.2 * (0.6 * _noise(np.stack([6 * np.cos(a), 6 * np.sin(a) + 3, np.full(n, 0.4 * t)], 1), 95, 3) + 0.4 * _noise(np.stack([23 * np.cos(a), 23 * np.sin(a) + 3, np.full(n, 0.4 * t)], 1), 99, 3) - 0.34),
                           0.05, 1.3)
            R = (5 + 13 * g.random(n) ** 1.5) * (0.5 + 0.7 * some)
            d = front * (1 + 0.10 * (some - 0.6)) - R - g.exponential(24, n)
            c = np.concatenate([np.array([cx, cy]) + way(a) * d[:, None], (0.5 * R * (0.7 + 0.8 * g.random(n)))[:, None]], 1)
            v = np.concatenate([way(a) * (pace * (0.62 + 0.22 * some))[:, None], (0.10 * pace * some * g.random(n))[:, None]], 1)
            self.puffs(c, R, v, way(a), 0.30 * np.full(n, pace), g.poisson(3.2 * R ** 2 / self.share / each), 2.2 * each, np.clip(2.2 * (_noise(c / 210.0, 97, 3) - 0.50), 0, 0.40))
        self.blocks.leave(t, dt, speed)
        # what its rings have lifted runs off their edges, in curtains
        E = K.out(t)
        w = self.rings[:, 1] * (0.35 + self.rings[:, 2])
        ends = self.rings[:, 0] + self.rings[:, 1]
        since = np.clip((E - ends) * W.SCALE, 0, None) / 165.0                          # seconds since this ring came out
        w = np.where(ends < E - 2, w * (np.exp(-since / 2.6) + 0.20 * np.exp(-since / 9.0)), 0)
        n = int(30_000 * per * w.sum())
        if n:
            i = g.choice(len(w), n, p=w / w.sum())
            a = g.uniform(0, 2 * np.pi, n)
            flow = _noise(np.stack([4.5 * np.cos(a), 4.5 * np.sin(a) + i * 3.1, 0.35 * t + i * 1.7], 1), 83, 4)
            keep = g.random(n) < np.clip((flow - 0.545) * 10, 0.006, 1)
            i, a = i[keep], a[keep]
            n = len(i)
            s = ends[i] + g.uniform(-0.3, 0.5, n)
            line, after = K.Line(t), K.Line(t + dt)
            rr = W.radius(s) + 1.1 * self.rings[i, 2] + g.uniform(0.0, 0.5, n)
            p, q = line.place(s, a, rr) * W.SCALE, after.place(s, a, rr) * W.SCALE
            away = p - line.at(s)[0] * W.SCALE
            away /= np.linalg.norm(away, axis=1, keepdims=True)
            self.add(p, (q - p) / dt + away * g.uniform(4, 13, (n, 1)) + g.normal(0, 1.2, (n, 3)), *self.grains(n, 0.74))

    def save(self, file):
        """What sand_light needs to make a picture of this moment."""
        n = self.n
        np.savez(file, t=self.t, hole=self.hole, birth=np.stack(self.birth), age=self.age, shift=self.shift, x0=self.x0, cell=self.cell, D=self.D, x1=self.x1, cell1=self.cell1, bx=self.blocks.x, bw=self.blocks.v, br=self.blocks.r, ba=self.blocks.angle, bl=self.blocks.alive, **{k: getattr(self, k)[:n] for k in ("x", "v", "vt", "area", "size", "own", "tint")})

    # .......................................................................... time
    def step(self, dt=1 / 24):
        t = self.t
        self.solid(t, dt)
        self.emit(t, dt)
        n, c = self.n, self.cell
        k = dt / c
        u = self.u
        u = [_carry(q, *u, k) for q in u]
        # the sand holds on to the air, and drags it along
        S = _give(self.x, self.v, self.vt, self.m, n, u[0], dt, self.x0, c, self.shape)
        air = 1.2 * c ** 3
        u = [(air * q + S[e + 1]) / (air + S[0]) for e, q in enumerate(u)]
        d = _finer(self.D, c / self.cell1, self.shape)                                    # both grids start within a cell of each other
        inside = np.clip(0.5 - d / c, 0, 1)                                               # the hide pushes the air aside, but it is polished: the air slides along it
        away = np.gradient(d)
        long = 1 / np.sqrt(sum(q * q for q in away) + 1e-6)
        b = [_finer(self.bv[e], c / self.cell1, self.shape) for e in range(3)]
        into = sum((q - o) * a * long for q, o, a in zip(u, b, away)) * inside
        u = [q - into * a * long + (o - q) * inside * 0.7 * dt for q, o, a in zip(u, b, away)]
        u[0] += (5.0 - u[0]) * 0.02 * dt
        front, pace = blow(t)                                                        # the wind of the blow: a ring close to the ground, that runs outwards and drags the dust along
        if pace > 0:
            x, y = np.arange(self.shape[0]) * c + self.x0[0] - self.hole[0], np.arange(self.shape[1]) * c + self.x0[1] - self.hole[1]
            low = int(110 / c) + 1
            z = (np.arange(low) * c + self.x0[2])[None, None]
            r = np.hypot(x[:, None], y[None])[..., None] + 1.0
            w = (np.exp(-((r - front + 45) / 42) ** 2) * np.exp(-(z / 34) ** 2) * min(9 * dt, 1.0)).astype(np.float32)
            for q, way in ((u[0], x[:, None, None] / r), (u[1], y[None, :, None] / r)):
                q[:, :, :low] += (0.86 * pace * way - q[:, :, :low]).astype(np.float32) * w
        still(u, self.lap)
        self.u = u
        for e in range(2):                                                                   # where the air that is here now was, when the folds were laid
            self.birth[e] = np.stack([_carry(q, *u, k) for q in self.birth[e]])
            if t + dt - self.laid[e] > LIFE:
                self.birth[e], self.laid[e], self.shift[e] = self.here.copy(), t + dt, self.rng.uniform(0, 500, 3)
        g = [np.gradient(q) for q in u]
        whirl = np.sqrt((g[2][1] - g[1][2]) ** 2 + (g[0][2] - g[2][0]) ** 2 + (g[1][0] - g[0][1]) ** 2) + 0.05 * np.sqrt(u[0] ** 2 + u[1] ** 2 + u[2] ** 2)
        touch = np.zeros(n, np.uint8)
        _fly(self.x, self.v, self.vt, self.own, n, *u, whirl.astype(np.float32), self.D, self.x1, self.cell1, self.bv, dt, t, self.x0, c, 74.0 * K.dome(t)[1], K.dome(t)[0] * (1 - K.dome(t)[1]), self.hole, touch)
        self.t = t + dt
        self.blocks.fly(dt)
        # where stones land, dust starts; the rest stays on the ground
        hit = np.flatnonzero(touch)
        self.rain.append((t, float(self.m[hit[self.vt[hit] > 14]].sum())))
        if len(hit):
            big = self.vt[hit] > 14
            dust = hit[big & (self.rng.random(len(hit)) < 0.55)]
            gone = hit[big & ~np.isin(hit, dust)]
            fine = hit[~big]
            fall = np.linalg.norm(self.v[dust], axis=1)
            a = self.rng.uniform(0, 2 * np.pi, len(dust))
            ox, oy = self.x[dust, 0] - self.hole[0], self.x[dust, 1] - self.hole[1]              # it spreads away from the hole
            o = np.hypot(ox, oy) + 1
            ox, oy = ox / o, oy / o
            self.v[dust, 0], self.v[dust, 1] = 0.6 * self.v[dust, 0] + (0.12 * np.cos(a) + 0.45 * ox) * fall, 0.6 * self.v[dust, 1] + (0.12 * np.sin(a) + 0.45 * oy) * fall
            self.v[dust, 2] = 0.30 * fall * self.rng.random(len(dust)) ** 2
            self.vt[dust], self.m[dust], self.area[dust], self.size[dust] = np.exp(self.rng.normal(np.log(2.6), 0.5, len(dust))), 0.092 * self.m[dust], 4.7 * self.area[dust], self.rng.uniform(1.4, 4.0, len(dust))
            self.v[fine, 2] = np.abs(self.v[fine, 2]) * 0.3
            settled = fine[self.rng.random(len(fine)) < 0.05]
            gone = np.concatenate([gone, settled])
            self.vt[gone], self.area[gone] = 0, 0
            self.free = np.concatenate([self.free, gone])
        thin = self.vt[:n] < 14
        self.area[:n][thin] *= 1 - 0.035 * dt                                                 # it thins out as it spreads
        self.size[:n][thin] += 0.30 * dt
