"""How the sandworm comes out of the sand: where its body is at every moment, how far its mouth is open, what the ground does.
Plain numpy, no Blender. Seconds, and units of ten metres (worm_plan.SCALE).

Nothing this large can hurry: 1 450 metres up take about twelve seconds, and what it throws takes as long to come down.

    0.0   the plain is still; from 0.8 the ground swells, cracks, smokes
    3.4   the head goes through, shut; it rises straight, at 150 metres per second and more
    4     the mouth begins to open, towards the sky; the sand comes down from its rings
    8     its neck bends; the mouth draws in a little, as if to breathe
    14    leaning over the plain, wide open
"""
from __future__ import annotations

import numpy as np
from scipy.interpolate import PchipInterpolator

import worm_plan as W

LASTS = 19.0
OUT = 3.4                          # the head goes through the sand
_out = PchipInterpolator([0, 1.5, 2.6, 3.4, 4.2, 5.2, 7.0, 9.0, 11.0, 13.0, 15.0, 17.0, 19.0], [-40, -32, -21.5, -9.0, 5.0, 23.0, 59.0, 103.0, 145.0, 178.0, 199.0, 210.0, 214.0])
_gape = PchipInterpolator([0, 3.9, 5.0, 6.4, 7.8, 9.2, 11.0, 12.6, 14.2, 15.6, 17.0, 19.0], [0, 0, 0.16, 0.52, 0.86, 0.90, 0.66, 0.58, 0.92, 1.0, 0.97, 1.0])
_bend = PchipInterpolator([0, 5.0, 8.0, 11.0, 14.5, 19.0], [0.40, 0.42, 0.62, 0.86, 1.0, 1.015])

# the line it follows out of the ground, as directions: how far up the line, how much it leans ahead (0 straight up)
_full = W.breach()
_ground = int(np.argmin(np.abs(_full.p[: len(_full.p) // 2, 2])))
_up = _full.s[_ground] - _full.s                                                   # along the line, from the surface of the plain
_lean = np.unwrap(np.arctan2(-_full.t[:, 0], -_full.t[:, 2]))
_axis = float(_full.p[_ground, 0])


def out(t):
    """How much of it is above the plain."""
    return float(_out(np.clip(t, 0, LASTS)))


def gape(t):
    return float(np.clip(_gape(np.clip(t, 0, LASTS)), 0, 1))


class Line(W.Spine):
    """Its line at this moment, from the lips to the tail."""

    def __init__(self, t):
        top = out(t)
        up = np.arange(min(-150.0, np.floor(top) - 60), top + 0.25, 0.5)
        up = up + (top - up[-1])                          # from deep down to the lips
        lean = np.interp(up, _up[::-1], _lean[::-1])
        base = np.interp(0.0, _up[::-1], _lean[::-1])
        w = W.smooth(0, 40, up)
        lean = lean * (1 - w) + (base * 0.6 + (lean - base * 0.6) * float(_bend(np.clip(t, 0, LASTS)))) * w
        high = np.clip(up, 0, None) / 214.0
        side = 0.075 * high ** 1.2 * np.sin(0.55 * t - up / 75.0) + 0.05 * high ** 2 * np.sin(1.1 * t + 1.0)      # it is never quite still
        d = np.stack([np.sin(lean) * np.cos(side), np.sin(side), np.cos(lean) * np.cos(side)], 1)
        p = np.cumsum((d[1:] + d[:-1]) * 0.25, axis=0)
        p = np.concatenate([[(0.0, 0.0, 0.0)], p])
        g = p[-1] - d[-1] * top if top < 0 else np.array([np.interp(0.0, up, p[:, k]) for k in range(3)])          # still under the plain: its way goes straight on up to it
        p = p - g + (_axis, 0.0, 0.0)
        self.p, self.t = p[::-1].copy(), -d[::-1]
        self.s = np.arange(len(up)) * 0.5
        self.length = float(self.s[-1])
        n = np.stack([self.t[:, 2], np.zeros(len(up)), -self.t[:, 0]], 1)                # its back is always on the outside of the bend
        n -= self.t * (n * self.t).sum(1, keepdims=True)
        self.n = n / np.linalg.norm(n, axis=1, keepdims=True)
        self.b = np.cross(self.t, self.n)


def swell(s, t):
    """What the muscles do to the girth of the body, as a share of it: waves that run to the tail."""
    a = W.smooth(12, 60, s)
    return a * (0.020 * np.sin(s / 9.0 - 2.1 * t) + 0.014 * np.sin(s / 23.0 - 1.1 * t + 1.3))


def girth(s, g=0.0):
    """Radius of the whole animal, head included: what the sand meets."""
    s = np.asarray(s, float)
    shut = np.interp(s, [-12.2, -9, -2, 7, 15], [2.0, 10.6, 16.6, 19.4, 19.9])
    wide = np.interp(s, [-9, -5, 1, 8, 15], [24.2, 25.6, 24.2, 21.6, 19.9])
    k = g * g * (3 - 2 * g)
    return np.where(s < 15, shut * (1 - k) + wide * k, W.radius(np.maximum(s, 15)))


def dome(t):
    """The ground above its head: how high it is lifted (metres), and how much of the bank is there once it is through."""
    lift = 78.0 * W.smooth(0.7, 3.5, t) ** 1.25
    return lift, float(W.smooth(3.1, 6.5, t))
