"""The shots of the film of the Lame and the Rafale: where in the dunes, along which way, how fast, and where the camera is.

The axes of lib/sand_ride.py: the ride goes towards -y, its left is +x. A camera gives (eye, what it looks at, lens in mm, tilt in degrees).
cut: the stretch of sand cut finely, from y to y (then: fineness across and along, how far on each side)."""
from __future__ import annotations

import math
from types import SimpleNamespace

import numpy as np

from sand_ride import Ground, Ride, Way, smooth

FPS = 24
PLAIN = (-2358.61, 1829.04)
FLAT = (PLAIN, 305.93)                                                                     # a wide even floor, a wall of dunes 200 m high beyond
OPEN = (PLAIN, 125.93)                                                                     # the same floor, the other way: nothing hides the sun
BRINK = ((1873.16, -2030.67), 47.69)                                                       # a long climb that ends in a brink: it falls by half


def beside(c, ahead, left, up, follow=1.0):
    """A place seen from the machine: metres ahead, to its left, above the sand under it; follow: how much of its turns the place takes."""
    a = c["turn"] * follow
    s, k = math.sin(a), math.cos(a)
    return np.array([c["x"] + ahead * s + left * k, c["y"] - ahead * k + left * s, c["z"] + up])


def shot(ground, rides, sun, cut, camera, glance=lambda t: 0.0):
    return SimpleNamespace(ground=ground, rides=rides, sun=sun, cut=cut, camera=camera, glance=glance)


def swing(x, y0=20, every=10.0):
    """A way that swings from side to side: how far to the left every ten metres."""
    return Way(np.stack([x, y0 - every * np.arange(len(x))], 1))


def wake():
    """The Lame at rest, its engine shaking it. Who rides turns their head to us, the wheel digs, and it leaps."""
    g = Ground(*FLAT)
    r = Ride("lame", g, swing([0] * 8), [(0, 0), (2.35, 0), (2.9, 4.5), (3.6, 11), (4, 13)], 3.6, start=20, spin=[(0, 0), (2.1, 0), (2.35, 9), (2.7, 9), (3.4, 4)],
             shiver=[(0, 1), (0.35, 1), (0.5, 2.4), (0.95, 1), (1.3, 1), (1.6, 2.8), (2.0, 1.4), (2.4, 2.4), (2.9, 0)],
             fire=[(0, 0.7), (0.35, 0.7), (0.5, 1.8), (0.95, 0.8), (1.3, 0.8), (1.6, 2.1), (2.0, 1.1), (2.4, 2.6), (3.6, 1.7)])   # with the throttle of the recording

    def camera(t, c):
        u = t / 3.6
        return (2.75 - 0.60 * u, -2.75 + 0.55 * u, 0.40 + 0.10 * u), (c["x"] * 0.8, -0.30 + 0.75 * (c["y"] + 0.0), 0.72), 27, 0
    return shot(g, [r], (-128, 11), (8, -16), camera, smooth([(0, 0), (0.35, 0), (0.85, 38), (1.6, 38), (2.0, 0)]))


def carve():
    """The Lame swings from one side to the other, close to the camera that runs with it."""
    g = Ground(*FLAT)
    r = Ride("lame", g, swing([0, 0, 0.0, 0.6, 2.6, 3.6, 1.6, -2.6, -4.6, -3.0, 0.4, 2.2, 2.4, 2.4]), [(0, 11.5), (2, 13), (6, 15)], 6.0, start=8, spin=[(0, 1.5), (6, 2.5)])

    def camera(t, c):
        u = t / 6.0
        a = r.at(max(t - 0.12, 0))                                                         # it follows with a little delay
        return beside(a, 2.6 - 6.2 * u, 3.9 - 0.5 * u, 0.55 + 0.35 * u, 0.35), beside(c, 0.1 - 0.5 * u, 0, 0.62), 30, 0
    return shot(g, [r], (-116, 13), (20, -84), camera)


def leap():
    """The Lame climbs to the brink of a dune and flies over the camera."""
    g = Ground(*BRINK, swell=0.6)
    r = Ride("lame", g, swing([0] * 16, 60), [(0, 12.5), (2.3, 13.5), (3.2, 13), (5, 14)], 5.0, start=32, spin=[(0, 2.0), (2.1, 3.0), (2.3, 5.0), (3.4, 1.0), (4, 2.5)])
    at = np.array([3.7, -13.4])
    low = float(g.height(at[:1], at[1:])[0]) + 1.05
    rise = smooth([(0, 0), (3.3, 0), (4.9, 1)])                                            # once it has landed, the camera rises over what it left in the sand

    def camera(t, c):
        k = float(rise(t))
        return (at[0] + 0.8 * k, at[1] + 1.5 * k, low + 2.6 * k), (c["x"] * 0.9, c["y"] + 3.5 * k, c["z"] + 0.55 - 0.4 * k), 27, 0
    return shot(g, [r], (-95, 15), (34, -62), camera)


def spin():
    """The Rafale at rest: its turbine wakes, the sand begins to run behind it, and it is pushed away."""
    g = Ground(*FLAT)
    r = Ride("rafale", g, swing([0] * 8), [(0, 0), (2.1, 0), (3.0, 4.5), (3.4, 7)], 3.4, start=20, gale=[(0, 0.02), (0.3, 0.05), (2.0, 1.0), (3.4, 1.1)],
             shiver=[(0, 0), (0.3, 1.6), (1.2, 1.0), (2.4, 0.8)], fire=[(0, 0.25), (0.4, 0.5), (1.9, 1.7), (3.4, 2.0)])

    def camera(t, c):
        u = t / 3.4
        return (-3.1 + 0.5 * u, 6.3 - 0.5 * u, 0.66 + 0.12 * u), (-0.15, c["y"] + 1.2 * (1 - u), 0.92), 31, 0
    return shot(g, [r], (-62, 13), (10, -14), camera)


def four():
    """The Rafale from behind, low, then higher: four skates, four trails."""
    g = Ground(*FLAT)
    r = Ride("rafale", g, swing([0, 0, 0, 0, -1.2, -3.4, -4.6, -3.2, 0.2, 3.4, 4.4, 4.0, 3.8, 3.8]), [(0, 11), (3, 14), (6, 14.5)], 6.0, start=8)

    def camera(t, c):
        u = t / 6.0
        return beside(r.at(max(t - 0.15, 0)), -5.4 - 2.4 * u, 3.4 - 1.4 * u, 1.7 + 1.9 * u, 0.4), beside(c, -0.6 - 1.2 * u, 0, 0.75 - 0.35 * u), 26, 0
    return shot(g, [r], (-100, 13), (24, -88), camera)


def cross():
    """The Rafale turns hard in front of a camera set in the sand, and its skates throw the dune at it."""
    g = Ground(*FLAT)
    r = Ride("rafale", g, swing([0, 0, 0, 0.6, 3.4, 9.0, 16.5, 25.5], 40), [(0, 14), (1.6, 13.5), (3.6, 13)], 3.4, start=16)

    low, rise = float(g.height(np.array([1.9]), np.array([-5.4]))[0]) + 0.5, smooth([(0, 0), (1.95, 0), (3.3, 1)])

    def camera(t, c):                                                                      # it rises when the Rafale is past, over the four furrows
        k = float(rise(t))
        return (1.9 - 0.9 * k, -5.4 + 0.8 * k, low + 2.3 * k), (c["x"] - 1.0 * k, c["y"] + 0.8 * k, c["z"] + 0.7 - 0.5 * k), 26, 0
    return shot(g, [r], (-125, 12), (30, -32, 0.025, 0.04, 2.9), camera)      # it turns a lot: the fine sand has to be wider


def both():
    """Side by side into the sun: six trails, and the camera that lets them go."""
    g = Ground(*OPEN)
    n = np.arange(17)
    a = Way(np.stack([-2.3 + 1.0 * np.sin(n * 0.75 + 0.4), 30 - 10.0 * n], 1))
    b = Way(np.stack([1.9 + 0.8 * np.sin(n * 0.62 + 2.0), 30 - 10.0 * n], 1))
    lame = Ride("lame", g, a, [(0, 13.5), (6, 15.5)], 6.0, start=12.5, spin=[(0, 1.5)])
    rafale = Ride("rafale", g, b, [(0, 13.5), (6, 14.6)], 6.0, start=10)

    def camera(t, c):
        u = float(smooth([(0, 0), (1.2, 0.03), (6, 1)])(t))
        y = 22 - 12.6 * t + 0.75 * max(t - 1.5, 0) ** 2
        z = float(g.height(np.array([0.0]), np.array([y]))[0])
        x = -0.3 + 0.8 * u
        return (x, y, z + 1.0 + 5.6 * u), (0.0, y - 14 - 22 * u, z + 1.0 + 0.7 * u), 28, 0
    return shot(g, [rafale, lame], (-14, 8, 6.5, 260), (34, -86, 0.028, 0.045, 5.6), camera)


SHOTS = dict(wake=wake, carve=carve, leap=leap, spin=spin, four=four, cross=cross, both=both)

# the film: which shot, from which second to which
CUTS = (("wake", 0.0, 3.5), ("carve", 0.5, 5.5), ("leap", 1.2, 4.8), ("spin", 0.0, 3.4), ("four", 0.8, 5.8), ("cross", 0.5, 3.3), ("both", 0.0, 6.0))


def cuts():
    return [(n, SHOTS[n](), a, b) for n, a, b in CUTS]
