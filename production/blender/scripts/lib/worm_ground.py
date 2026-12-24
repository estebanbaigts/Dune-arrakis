"""What the sandworm does to the plain, as numbers: the ground that swells and cracks above its head, then the bank of sand round the hole.
Plain numpy, no Blender: the mesh (worm_film), the dust that comes out of the cracks (sand_burst) and the pictures in between (worm_between) all read it."""
from __future__ import annotations

import math

import numba as nb
import numpy as np

import arrakis_layout as L
import worm_motion as K
import worm_plan as W
from world_noise import fbm, smoothstep


def desert(x, y):
    """From the worm's own axes to the desert, in metres."""
    c, s = math.cos(math.radians(W.HEADING)), math.sin(math.radians(W.HEADING))
    return L.ARENA["center"][0] + x * c - y * s, L.ARENA["center"][1] + x * s + y * c


@nb.njit(parallel=True, fastmath=True, cache=True)
def _read(A, x, y):
    """A map read between its points; 0 outside."""
    out = np.zeros(len(x), np.float32)
    h, w = A.shape
    for q in nb.prange(len(x)):
        a, b = x[q], y[q]
        if a < 0 or b < 0 or a > w - 1.001 or b > h - 1.001:
            continue
        j, i = int(a), int(b)
        f, g = a - j, b - i
        out[q] = (A[i, j] * (1 - f) + A[i, j + 1] * f) * (1 - g) + (A[i + 1, j] * (1 - f) + A[i + 1, j + 1] * f) * g
    return out


class Plain:
    """A square of the plain round the hole. step, half: units of ten metres."""

    def __init__(self, step=0.25, half=78.0):
        self.step, self.half, self.kept = step, half, {}
        x, y = np.meshgrid(np.arange(-half, half, step), np.arange(-half, half, step))
        self.X, self.Y = X, Y = desert(x * W.SCALE, y * W.SCALE)
        line = K.Line(K.LASTS)
        k = int(np.argmin(np.abs(line.p[: len(line.p) // 2, 2])))
        s, (cx, cy, _), t = line.s[k], line.p[k], line.t[k]
        r = float(W.radius(s)) * 1.06
        self.d = (np.hypot((x - cx) / (r / max(abs(t[2]), 0.3)), (y - cy) / r) * r - r) * W.SCALE           # metres outside the hide
        self.r = np.hypot(x - cx, y - cy) * W.SCALE                                                       # and from the middle of the hole
        self.lobes, self.rough = fbm(X, Y, 210.0, 4, seed=801), fbm(X, Y, 46.0, 5, seed=804)
        self.slope, self.fine = fbm(X, Y, 120.0, 3, seed=802), fbm(X, Y, 15.0, 4, seed=806)
        bend = 34 * fbm(X, Y, 150.0, 4, seed=807), 34 * fbm(X, Y, 150.0, 4, seed=808)
        z = np.zeros_like(X, np.float32)
        great, own = W.cracks(((X + bend[0]) / 74).astype(np.float32), ((Y + bend[1]) / 74).astype(np.float32), z, 41)
        small, two = W.cracks(((X + bend[1]) / 25).astype(np.float32), ((Y + bend[0]) / 25).astype(np.float32), z, 43)
        self.cracks = 1.0 * (1 - smoothstep(0.0, 0.10, great)) + 0.45 * (1 - smoothstep(0.0, 0.14, small))
        self.slabs = (own - 0.5) + 0.45 * (two - 0.5)
        e = np.clip((half - np.maximum(np.abs(x), np.abs(y))) / 26.0, 0, 1)
        self.e = e * e * (3 - 2 * e)

    def height(self, t):
        """Metres of sand above the plain."""
        lift, there = K.dome(t)
        w = np.clip(1 - (self.r * (1 + 0.16 * self.lobes) / 430.0) ** 2, 0, 1)
        broken = smoothstep(0.25, 0.9, w) * smoothstep(12.0, 55.0, lift)                               # it cracks where it is stretched the most
        dome = lift * w ** 1.9 * (1 + 0.20 * self.lobes) + broken * (11.0 * self.slabs - 9.0 * self.cracks + 2.0 * self.rough)
        h = 74 * (1 + 0.60 * self.lobes) - 0.50 * np.maximum(self.d, 0) * (1 + 0.35 * self.slope)
        h = 0.5 * (h + np.sqrt(h * h + 81.0))
        bank = np.where(h > 0.3, h, 0.3) - 0.3 + 1.6 * self.rough * smoothstep(1.0, 22.0, h) + 3.0 * (1 - there) * self.fine * smoothstep(1.0, 22.0, h)
        return (np.maximum(dome * (1 - there), 0) + bank * there) * self.e

    def open(self, t):
        """How open the cracks are, 0 to 1 and more where two meet."""
        w = np.clip(1 - (self.r * (1 + 0.16 * self.lobes) / 430.0) ** 2, 0, 1)
        return self.cracks * smoothstep(0.10, 0.75, w) * float(smoothstep(6.0, 40.0, np.float64(K.dome(t)[0])))

    def read(self, A, x, y):
        """One of these maps at places given in metres, in the worm's axes."""
        k = W.SCALE * self.step
        return _read(np.asarray(A, np.float32), np.asarray(x, np.float32) / k + self.half / self.step, np.asarray(y, np.float32) / k + self.half / self.step)

    def lifted(self, x, y, t):
        """The same for the height, kept from one call to the next."""
        if t not in self.kept:
            if len(self.kept) > 6:
                self.kept.pop(next(iter(self.kept)))
            self.kept[t] = self.height(t).astype(np.float32)
        return self.read(self.kept[t], x, y)
