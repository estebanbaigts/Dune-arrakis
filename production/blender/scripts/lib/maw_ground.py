"""What the Gouffre does to the plain, as numbers. Plain numpy and numba, no Blender: the mesh (film_maw), the sand in the air (maw_sand) and the pictures in
between (maw_between) all read it here.

When it comes, the whole plain starts to turn. The sand sinks in the middle, runs down in a spiral, by steps, and opens like a funnel 1 400 metres wide; the point
of the shell goes through its bottom, and the shell fills it as it rises. What is left of the funnel is pushed up round it, then round each arm that falls.

A grain that is caught turns round the middle and comes closer: for each radian it turns, it is exp(-1 / KAPPA) times as far. In (angle, logarithm of the distance)
this is a straight line, the same everywhere: a pattern drawn there moves without ever being torn.

Metres, in the axes of the Gouffre: x where it looks, y to its left, z above the plain, 0 where the axis of its shell goes through it. Seconds of Rise.
"""
from __future__ import annotations

import math

import numba as nb
import numpy as np
from scipy import ndimage as ndi

import maw_body as M
import maw_motion as K
from gouffre_shapes import bump, fbm, step

KAPPA = 2.0
REACH, CELL = 1320.0, 6.0                                            # the square in which what it pushes up is known, and how finely
EDGE = 60.0                                                          # how round the edge of the funnel is
ARMS = 5                                                             # spiral ridges, about

_rim = K.keyed((-6.5, 40.0), (-5.0, 260.0), (-3.0, 470.0), (-1.0, 610.0), (1.0, 680.0), (30.0, 690.0))
_slope = K.keyed((-6.5, 0.0), (-5.0, 0.035), (-3.0, 0.12), (-1.0, 0.23), (1.0, 0.34), (3.0, 0.41), (4.8, 0.42), (6.6, 0.33), (8.4, 0.17), (10.2, 0.045), (11.6, 0.0), (30.0, 0.0))
_speed = K.keyed((-7.5, 0.0), (-5.0, 0.15), (-1.0, 0.23), (5.0, 0.27), (8.0, 0.20), (10.5, 0.08), (13.0, 0.0), (30.0, 0.0))
_trace = K.keyed((-6.5, 0.0), (-4.0, 0.45), (0.0, 1.0), (7.0, 1.0), (11.5, 0.42), (30.0, 0.42))
_T = np.linspace(-7.5, 30.0, 3751)
_PHASE = np.concatenate([[0], np.cumsum(0.5 * (_speed(_T)[1:] + _speed(_T)[:-1]) * np.diff(_T))])


def rim(t):
    """How far from the middle the edge of the funnel is."""
    return float(_rim(t))


def slope(t):
    return float(_slope(t))


def speed(t):
    """How fast the sand turns: radians a second."""
    return float(_speed(t))


def phase(t):
    """How far it has turned."""
    return float(np.interp(t, _T, _PHASE))


def caught(r, t):
    """How much of the whirl there is at that distance, 0..1."""
    R = rim(t)
    return step(1.02 * R, 0.80 * R, r)


def _saw(x):
    """Steps: it falls slowly from 0.5 to -0.5, then comes back at once."""
    f = x - np.floor(x)
    return np.where(f < 0.88, 0.5 - f / 0.88, -0.5 + step(0.88, 1.0, f))


def funnel(r, t):
    """Its smooth shape."""
    x = (rim(t) - r) / EDGE
    return -slope(t) * EDGE * np.where(x < -1, 0, np.where(x < 1, 0.25 * (x + 1) ** 2, x))


def drift(x, y, t):
    """Where a grain is on the flow: cos, sin of the line it follows, and how far along it. For the matter of the sand (maw_shader) and for the ridges."""
    r, a = np.hypot(x, y), np.arctan2(y, x)
    u = np.log(np.maximum(r, 6.0) / 100)
    p = a + KAPPA * u
    return np.stack([np.cos(p), np.sin(p), u + phase(t) / KAPPA], -1)


def streaks(a, u):
    """The relief of what turns, for each metre from the middle: great arms of sand, steps where it breaks away, streaks. a: angle, u: logarithm of the distance (over 100 m); both follow
    the whirl."""
    P = lambda k, wide, long: np.stack([wide * np.cos(a + k * u), wide * np.sin(a + k * u), long * u], -1)
    broad = fbm(P(0.9, 0.9, 0.7), 0.62, 4, 901)
    great = fbm(P(0.75, ARMS / 5.0, 0.55), 0.55, 5, 902, True)
    steps = _saw(5.2 * u + 0.55 * a * 0 + 3.4 * fbm(P(0.3, 1.3, 1.1), 1.0, 5, 903))
    thin = fbm(P(KAPPA, 5.0, 1.6), 1.0, 5, 904, True)
    fine = fbm(P(KAPPA, 19.0, 4.0), 1.0, 5, 905)
    return 0.060 * (great - 0.62) + 0.030 * (broad - 0.5) + 0.020 * steps * step(0.40, 0.62, broad) + 0.014 * (thin - 0.6) + 0.0055 * (fine - 0.5)


def ridges(x, y, t):
    """The same on the plain, in metres."""
    r = np.maximum(np.hypot(x, y), 6.0)
    return float(_trace(t)) * caught(r, t) * streaks(np.arctan2(y, x) - phase(t), np.log(r / 100) + phase(t) / KAPPA) * r * step(0.0, 90.0, r)


@nb.njit(cache=True)
def _low_high(P, reach, cell, n):
    low, high = np.full((n, n), 1e6, np.float32), np.full((n, n), -1e6, np.float32)
    for q in range(len(P)):
        j, i = int((P[q, 0] + reach) / cell), int((P[q, 1] + reach) / cell)
        if 0 <= i < n and 0 <= j < n:
            low[i, j], high[i, j] = min(low[i, j], P[q, 2]), max(high[i, j], P[q, 2])
    return low, high


def shadow(points, reach=REACH, cell=CELL, gap=4):
    """Seen from above: how low and how high (metres) what these points draw is in each place. gap: cells between two neighbours."""
    low, high = _low_high(np.asarray(points, np.float32), reach, cell, int(2 * reach / cell))
    return ndi.maximum_filter(ndi.minimum_filter(low, 2 * gap + 1), 2 * gap + 1), ndi.minimum_filter(ndi.maximum_filter(high, 2 * gap + 1), 2 * gap + 1)


@nb.njit(cache=True, fastmath=True)
def _piled(h, s, cell, rounds):
    n, m = h.shape
    for r in range(4 * rounds):
        for a in range(n):
            i = a if r & 1 else n - 1 - a
            for b in range(m):
                j = b if r & 2 else m - 1 - b
                best = h[i, j]
                for di in range(-1, 2):
                    for dj in range(-1, 2):
                        k, l = i + di, j + dj
                        if (di or dj) and 0 <= k < n and 0 <= l < m:
                            v = h[k, l] - s[i, j] * cell * (1.41421356 if di and dj else 1.0)
                            if v > best:
                                best = v
                h[i, j] = best
    return h


def piled(top, tilt, cell=CELL, rounds=2):
    """Sand that runs down from these heights (metres; far below zero where there is none) until it is no steeper than tilt."""
    return _piled(top.astype(np.float32).copy(), np.broadcast_to(np.asarray(tilt, np.float32), top.shape).copy(), cell, rounds)


NONE = -1e5


class Bank:
    """The sand pushed up round what lies on the plain, once it has come to rest: how high (metres), on a square grid. points: units, axes of the Gouffre.
    under: what is lower than this (metres) lies in the sand; cap: it does not climb higher than this under what hangs over it."""

    def __init__(self, points, reach=REACH, cell=CELL, under=16.0, cap=16.0, climbs=(10.0, 0.62)):
        n = int(2 * reach / cell)
        self.reach, self.cell = reach, cell
        low = shadow(points * 10, reach, cell)[0]
        foot = ndi.binary_fill_holes(ndi.gaussian_filter((low < under).astype(np.float32), 14 / cell) > 0.5)
        self.h = np.zeros((n, n), np.float32)
        if not foot.any():
            return
        x = -reach + (np.arange(n) + 0.5) * cell
        X, Y = np.meshgrid(x, x)
        q = np.stack([X, Y, 0 * X], -1)
        lobes, tilt, rough, fine = fbm(q, 230.0, 4, 801), fbm(q, 130.0, 4, 802), fbm(q, 60.0, 6, 804), fbm(q, 17.0, 5, 806)
        thick = ndi.distance_transform_edt(foot) * cell
        size = ndi.gaussian_filter(ndi.maximum_filter(thick, max(int(90 / cell), 1)), 20 / cell)
        top = np.where(foot, np.clip(low, 0, cap) + (climbs[0] + climbs[1] * np.minimum(size, 75)) * (0.35 + 1.3 * lobes), NONE)
        h = ndi.gaussian_filter(np.maximum(piled(top, 0.42 + 0.27 * tilt, cell), -60), 9 / cell)
        h = 0.5 * (h + np.sqrt(h * h + 70))
        h = np.maximum(h - 0.9, 0) + (8.0 * (rough - 0.5) + 3.0 * (fine - 0.5)) * step(1.0, 18.0, h)
        e = step(0, 140, reach - np.maximum(np.abs(X), np.abs(Y)))
        self.h = (np.maximum(h, 0) * e).astype(np.float32)

    def at(self, x, y):
        return read(self.h, x, y, self.reach, self.cell)


@nb.njit(parallel=True, fastmath=True, cache=True)
def _read(A, x, y, reach, cell):
    out = np.zeros(len(x), np.float32)
    h, w = A.shape
    for q in nb.prange(len(x)):
        a, b = (x[q] + reach) / cell - 0.5, (y[q] + reach) / cell - 0.5
        if a < 1 or b < 1 or a > w - 2.001 or b > h - 2.001:
            continue
        j, i = int(a), int(b)
        f, g = a - j, b - i
        u = ((1 - f) ** 3 / 6, (3 * f ** 3 - 6 * f ** 2 + 4) / 6, (-3 * f ** 3 + 3 * f ** 2 + 3 * f + 1) / 6, f ** 3 / 6)
        v = ((1 - g) ** 3 / 6, (3 * g ** 3 - 6 * g ** 2 + 4) / 6, (-3 * g ** 3 + 3 * g ** 2 + 3 * g + 1) / 6, g ** 3 / 6)
        s = 0.0
        for m in range(4):
            for n in range(4):
                s += v[m] * u[n] * A[i + m - 1, j + n - 1]
        out[q] = s
    return out


def read(A, x, y, reach=REACH, cell=CELL):
    """A map read between its points; 0 outside it."""
    x, y = np.asarray(x, np.float32), np.asarray(y, np.float32)
    return _read(np.asarray(A, np.float32), x.ravel(), y.ravel(), reach, cell).reshape(x.shape)


class Plain:
    """The plain at any moment of Rise. height(x, y, t): metres above what it was. Later on (Watch, Roar...) it is as Rise leaves it: t = 30."""

    def __init__(self, fine=0.3):
        self.shell = np.concatenate([p.all()[0] for p in M.shell(fine).values()])
        rest = K.watch(0.0)
        self.bank = Bank(K.moved(self.shell, rest.body), under=150.0, cap=95.0, climbs=(14.0, 0.2))
        self.arms = {}
        for i in range(len(M.ARMS)):
            if i in K.RAISED:
                continue
            V, at = M.arm(i, 0.16)
            self.arms[i] = Bank(M.lay_arm(V.all()[0], at, rest.arms[i]))
        x = -REACH + (np.arange(int(2 * REACH / CELL)) + 0.5) * CELL
        self.X, self.Y = np.meshgrid(x, x)
        q = np.stack([self.X, self.Y, 0 * self.X], -1)
        self.lobes, self.tilt, self.rough = fbm(q, 150.0, 4, 921), fbm(q, 110.0, 3, 923), fbm(q, 34.0, 5, 922)
        self.kept = {}

    def collar(self, t):
        """While its shell goes through the plain: the sand it pushes in front of it, on the grid (metres above the funnel)."""
        t = round(float(t), 4)
        if t not in self.kept:
            if len(self.kept) > 8:
                self.kept.pop(next(iter(self.kept)))
            low, high = shadow(K.moved(self.shell, K.stands(float(K._rise(t)), float(K._turn(t)), math.radians(float(K._lean(t))))) * 10)
            h = funnel(np.hypot(self.X, self.Y), t)
            foot = ndi.gaussian_filter(((low < h) & (high > h)).astype(np.float32), 1.2) > 0.5                   # it goes through the sand there
            c = np.zeros_like(h)
            if foot.any():
                up = float(K._rise(t + 0.05) - K._rise(t - 0.05)) * 100
                top = (12 + 26 * min(max(up, 0) / 220, 1)) * (0.45 + 1.1 * self.lobes)
                c = piled(np.where(foot, h + top, NONE), 0.50 + 0.20 * self.tilt) - h
                c = ndi.gaussian_filter(np.maximum(c, -40), 1.1)
                c = 0.5 * (c + np.sqrt(c * c + 60)) + 5 * (self.rough - 0.5) * step(2, 14, c)
                c = np.where(c > 0.45, c - 0.45, 0) * step(0, 140, REACH - np.maximum(np.abs(self.X), np.abs(self.Y)))
            self.kept[t] = c.astype(np.float32)
        return self.kept[t]

    def settled(self, t):
        """How much of the last bank is there: round its shell, round each arm."""
        return float(step(9.6, 12.6, t)), {i: float(step(K.SLAM[i] - 0.3, K.SLAM[i] + 0.7, t)) for i in self.arms}

    def both(self, x, y, t):
        """How high the sand is, in metres above what it was; and how much of it has just been pushed there."""
        x, y = np.asarray(x, np.float32), np.asarray(y, np.float32)
        h = funnel(np.hypot(x, y), t) + ridges(x, y, t)
        there, arms = self.settled(t)
        pushed = np.zeros(x.shape, np.float32)
        if there < 1:                                                                    # what it pushes in front of it as it comes out
            c = (1 - there) * read(self.collar(t), x, y)
            h, pushed = h + c, pushed + c
        for much, b in [(there, self.bank), *((arms[i], b) for i, b in self.arms.items())]:
            if much > 0:
                a = much * b.at(x, y)
                pushed = np.maximum(pushed, a)
                h = np.where(a > 0.02, np.maximum(h, a + (1 - much) * h), h)
        near = pushed > 0.5
        if near.any():                                                                    # it has fallen there in lumps
            q = np.stack([x[near], y[near], 0 * x[near]], -1)
            h[near] += (2.2 * (fbm(q, 11.0, 5, 931) - 0.5)) * step(0.5, 6.0, pushed[near])
        return h.astype(np.float32), pushed

    def height(self, x, y, t):
        return self.both(x, y, t)[0]

    def grid(self, t):
        """The same on the grid."""
        return self.height(self.X, self.Y, t)


def carried(p, t0, t1):
    """Grains of the plain (x, y, metres) at t0: where the whirl has taken them at t1."""
    r = np.hypot(p[..., 0], p[..., 1])
    d = (phase(t1) - phase(t0)) * caught(r, 0.5 * (t0 + t1))
    k, c, s = np.exp(-d / KAPPA), np.cos(d), np.sin(d)
    return np.stack([k * (c * p[..., 0] - s * p[..., 1]), k * (s * p[..., 0] + c * p[..., 1])], -1)
