"""The sandworm: its measures, the line of its back, the way its mouth opens. Plain numpy, no Blender.

From the novel: a body of ring segments that each live their own life, whose edge a hook can lift; a round mouth
set with curved crystal teeth. This one is the greatest of all: 4.4 km long, 420 m through, a mouth of half a kilometre.
The rest is ours:

- the rings overlap, free edge towards the tail: the sand slides over them and never gets under;
- the head shuts like a bud of stone. The flesh between its scutes folds as the mouth closes, by exactly what the
  rim loses in length, and opens out flat when it gapes;
- the teeth lie down along the throat when it shuts, and stand up when it opens.

Here one unit is ten metres (SCALE). Along the body, s = 0 at the lips and grows towards the tail; round it, the angle a = 0 is its back.
"""
from __future__ import annotations

import numba as nb
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator

from rock import noise

SCALE = 10.0                       # metres in one unit
HEADING = 214.0                    # degrees from the east: where it leans
LENGTH = 440.0
RADIUS = 21.0                      # of the body where it is thickest
NECK = 15.0                        # the head ends here, the rings begin
FOLDS = 32                         # scutes of the head, as many as folds between them


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


_r = PchipInterpolator([0, 15, 60, 130, 230, 320, 385, 425, 440], np.array([0.95, 0.94, 0.95, 1.0, 1.02, 0.84, 0.52, 0.20, 0.03]) * RADIUS)


@nb.njit(parallel=True, fastmath=True, cache=True)
def cracks(x, y, z, s):
    """How far from the border between two cells (0 on it), and a number of its own for each cell."""
    out, own = np.empty(x.size, np.float32), np.empty(x.size, np.float32)
    for q in nb.prange(x.size):
        X, Y, Z = x.flat[q], y.flat[q], z.flat[q]
        i, j, k = int(np.floor(X)), int(np.floor(Y)), int(np.floor(Z))
        a = b = 9.0
        h = 0.0
        for c in range(k - 1, k + 2):
            for e in range(j - 1, j + 2):
                for f in range(i - 1, i + 2):
                    d = (f + noise(f * 7.3, e * 3.1, c * 5.7, s) - X) ** 2 + (e + noise(f * 2.9, e * 6.1, c * 4.3, s + 1) - Y) ** 2 + (c + noise(f * 5.3, e * 4.7, c * 8.9, s + 2) - Z) ** 2
                    if d < a:
                        a, b, h = d, a, noise(f * 11.7, e * 9.1, c * 13.3, s + 3)
                    elif d < b:
                        b = d
        out[q], own[q] = np.sqrt(b) - np.sqrt(a), h
    return out.reshape(x.shape), own.reshape(x.shape)


def radius(s):
    return _r(np.clip(s, 0, LENGTH))


def rings():
    """Front of each ring (its hidden root), its visible length, and how proud its free edge stands: short at the neck,
    which has to turn, longer on the trunk; every few rings a great one, higher than the others."""
    out, s, r, wait = [], NECK - 1.0, np.random.default_rng(12), 2
    while s < LENGTH - 4:
        great = wait == 0
        wait = int(r.integers(3, 7)) if great else wait - 1
        long = (0.085 + 0.060 * smooth(20, 110, s)) * float(radius(s)) * r.uniform(0.75, 1.12) * (1.55 if great else 1.0) + 0.35
        out.append((s, long, r.uniform(1.5, 2.0) if great else r.uniform(0.55, 0.95)))
        s += long
    return out


# ------------------------------------------------------------------ its line ---
class Spine:
    """A smooth curve through points given from the lips to the tail, walked at constant speed, with axes that do not twist."""

    def __init__(self, points, up=(0, 0, 1)):
        p = np.asarray(points, float)
        t = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
        q = CubicSpline(t, p)(np.linspace(0, t[-1], 6000))
        d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))])
        self.length = d[-1]
        s = np.arange(0, self.length, 0.5)
        self.s = s
        self.p = np.stack([np.interp(s, d, q[:, k]) for k in range(3)], 1)
        T = np.gradient(self.p, s, axis=0)
        self.t = T / np.linalg.norm(T, axis=1, keepdims=True)
        n = np.asarray(up, float)
        N = np.empty_like(self.t)
        for i, t_ in enumerate(self.t):                                    # carried along, never turning about the line itself
            n = n - t_ * (n @ t_)
            n /= np.linalg.norm(n)
            N[i] = n
        self.n, self.b = N, np.cross(self.t, N)

    def at(self, s):
        s = np.asarray(s, float)
        out = []
        for A in (self.p, self.t, self.n, self.b):
            v = np.stack([np.interp(s, self.s, A[:, k]) for k in range(3)], -1)
            out.append(v)
        p, t, n, b = out
        p = p + t * np.minimum(s, 0)[..., None] + t * np.maximum(s - self.length, 0)[..., None]        # straight on beyond both ends
        return p, t, n, b

    def place(self, s, a, r):
        """Points at distance r from the line, at the angle a (0: its back)."""
        p, _, n, b = self.at(s)
        return p + (r * np.cos(a))[..., None] * n + (r * np.sin(a))[..., None] * b


# ----------------------------------------------------------------- its mouth ---
# half of a cut through the head, from the neck to the throat: how far ahead of the lips, how far from the axis
OPEN = np.array([(-15, 19.6), (-8, 21.6), (-1, 24.2), (5.0, 25.6), (8.6, 24.2), (8.2, 21.4), (3.5, 19.6), (-6, 17.6), (-19, 14.8), (-35, 12.0), (-57, 10.0), (-88, 9.0)], float)
SHUT = np.array([(-15, 19.6), (-7, 19.4), (2, 16.6), (9, 10.6), (12.2, 5.2), (11.6, 2.4), (7.0, 1.7), (-1, 2.6), (-14, 5.4), (-31, 7.6), (-55, 8.6), (-88, 8.8)], float)
RIM = 4.4 / 11                     # where the lips are, along this cut (0 neck, 1 throat)


def lips(u, gape):
    """The cut for a mouth open by `gape` (0 shut, 1 wide open): ahead, away from the axis, and the same away when wide open."""
    k = np.linspace(0, 1, len(OPEN))
    g = gape * gape * (3 - 2 * gape)
    c = PchipInterpolator(k, SHUT * (1 - g) + OPEN * g)(u)
    return c[..., 0], c[..., 1], PchipInterpolator(k, OPEN[:, 1])(u)


def folding(r, wide):
    """Depth of the folds that take up the flesh when a rim made for the radius `wide` closes to the radius r."""
    return np.minimum(np.sqrt(np.maximum(wide ** 2 - r ** 2, 0) * 2) / FOLDS * 1.15, 0.62 * r)


def creases(seed=5):
    """Where the folds are, round the head: unequal, as nothing alive is regular."""
    r = np.random.default_rng(seed)
    w = r.uniform(0.55, 1.50, FOLDS)
    return np.concatenate([[0], np.cumsum(w / w.sum())]) * 2 * np.pi


# ------------------------------------------------------------------ its poses ---
def breach():
    """Out of the sand like a tower, its mouth towards what called it. x ahead, z up, the ground at 0."""
    return Spine([(138, 0, 111), (117, 0, 122), (88, 0, 125), (57, 0, 112), (31, 0, 83), (13, 0, 43), (0, 0, -8), (-16, 0, -58), (-52, 0, -104), (-112, 0, -126), (-205, 0, -130)], up=(0.6, 0, 0.8))


def straight():
    return Spine([(0, 0, 0), (-150, 0, 0), (-300, 0, 0), (-LENGTH, 0, 0)])
