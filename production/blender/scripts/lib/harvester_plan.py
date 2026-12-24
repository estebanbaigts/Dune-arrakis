"""The plan of the spice harvester: every dimension used by the drawings and by the Blender build.

An original machine. The glossaries of the novel give its size (often 120 by 40 metres) and one word for its looks: the body of
a bug, on tracks that each go their own way. This bug is a weevil in armour: a shell of plates that overlap towards the tail, a low
head under a hard brow, a jointed snout that ends in a funnel, two mandibles that rake the crust towards it, six legs that stand
each on its own pair of tracks. A horn holds the stays of the snout, as on the great wheel excavators; the clean sand is thrown out
behind, through six leaning pipes: it is the plume that is seen from afar.

One unit is five metres: the workshop (lib/parts) was made for a craft of twenty metres, so a bolt of one centimetre there is a bolt
of five here. x: to the left. y: backwards. z: up, from the sand. g: facet of the shell, from the spine (0) to the hem (4).
"""
from __future__ import annotations

import numpy as np
from shapely.geometry import Point
from shapely.ops import unary_union

from skin import Skin

UNIT = 5.0                    # metres

# ---------------------------------------------------------------- the shell
FRONT = -7.4                  # y of its front edge; s = y - FRONT
# station, height of the spine, then (x, z) of: edge of the trench, shoulder, flank, hem; height of its flat underside
_SHELL = [
    (0.0, 4.86, (0.44, 4.82), (1.36, 4.46), (2.30, 3.86), (2.40, 3.46), 3.40),
    (1.2, 5.40, (0.56, 5.36), (1.80, 4.96), (2.98, 4.08), (3.06, 3.48), 3.34),
    (2.8, 5.96, (0.68, 5.90), (2.12, 5.42), (3.42, 4.24), (3.48, 3.42), 3.24),
    (4.4, 6.32, (0.74, 6.25), (2.26, 5.72), (3.62, 4.36), (3.68, 3.38), 3.20),
    (6.5, 6.66, (0.78, 6.59), (2.36, 6.02), (3.76, 4.50), (3.82, 3.36), 3.18),
    (8.5, 6.58, (0.78, 6.51), (2.34, 5.94), (3.72, 4.44), (3.78, 3.34), 3.16),
    (10.5, 6.14, (0.75, 6.07), (2.16, 5.54), (3.44, 4.22), (3.50, 3.28), 3.12),
    (12.5, 5.42, (0.66, 5.35), (1.84, 4.88), (2.92, 3.86), (2.98, 3.18), 3.04),
    (14.2, 4.62, (0.54, 4.55), (1.44, 4.18), (2.24, 3.46), (2.29, 3.02), 2.92),
    (15.4, 3.94, (0.40, 3.89), (0.98, 3.62), (1.48, 3.16), (1.51, 2.90), 2.82),
]
SHELL_END = 15.4
# the great plates: from, to (at the spine), how high their rear edge stands. The first one is the shield behind the head
PLATES = ((0.0, 4.15, 0.50), (3.80, 6.45, 0.52), (6.05, 8.65, 0.50), (8.25, 10.75, 0.46), (10.35, 12.85, 0.40), (12.45, 15.05, 0.24))
TRENCH = (4.75, 12.55)        # open along the spine, from station to station: the works of the machine show there


def shell():
    st = [(s, [(0, t), a, b, c, d, (0, e)], (0.3, 0.30, 0.10, 0.10, 0.25, 0.4)) for s, t, a, b, c, d, e in _SHELL]
    return Skin(st, y0=FRONT, soft=0.02, blunt=False)


# ---------------------------------------------------------------- the hull under it: a keel in flat armour
# y, half width and height of: deck, chine, bilge; height of the keel
HULL = [(-7.7, (1.75, 3.35), (1.95, 2.75), (1.25, 1.80), 1.72), (-5.2, (2.45, 3.30), (2.62, 2.60), (1.70, 1.50), 1.42), (-1.0, (2.62, 3.26), (2.78, 2.50), (1.86, 1.40), 1.32),
        (4.0, (2.56, 3.22), (2.70, 2.48), (1.80, 1.42), 1.34), (7.0, (1.95, 3.02), (2.05, 2.46), (1.40, 1.62), 1.54), (8.4, (1.30, 2.90), (1.38, 2.52), (0.98, 1.95), 1.88)]

# ---------------------------------------------------------------- legs and tracks
# each leg lies in an upright plane that turns about a king pin on the hull. king: x, y of that pin (left side); az: where the leg points,
# 0 outwards, + towards the tail; then (distance from the king pin, height) of its joints: hip, knee, ankle
LEGS = {"fore": dict(king=(2.70, -4.05), az=-27.0, hip=(0.46, 2.02), knee=(2.24, 3.92), ankle=(2.06, 1.50)),
        "mid": dict(king=(2.92, 0.15), az=0.0, hip=(0.46, 2.02), knee=(2.14, 4.02), ankle=(1.88, 1.50)),
        "hind": dict(king=(2.58, 4.15), az=27.0, hip=(0.46, 2.02), knee=(2.20, 3.86), ankle=(2.02, 1.50))}
# a pair of belts, each about: a toothed wheel behind, a smooth one in front, a row of rollers. axle: height of the great wheels, big: their
# radius up to the hinges; low, small: the same for the rollers
TRACK = dict(axle=0.74, big=0.46, low=0.30, small=0.25, rows=8, span=1.14, belt=0.60, gap=0.30, shoes=45, teeth=14)
PITCH = 2 * np.pi * TRACK["big"] / TRACK["teeth"]                                              # from one hinge to the next


def leg_frame(which):
    """Joints of a left leg at rest, and the axes of its plane: outwards, up, along its pins."""
    d = LEGS[which]
    a = np.radians(d["az"])
    o = np.array([np.cos(a), np.sin(a), 0.0])
    k = np.array([*d["king"], 0.0])
    at = lambda q: k + o * q[0] + np.array([0, 0, 1.0]) * q[1]
    return dict(king=k, out=o, up=np.array([0, 0, 1.0]), pin=np.cross(o, (0, 0, 1.0)), hip=at(d["hip"]), knee=at(d["knee"]), ankle=at(d["ankle"]), at=at)


# ---------------------------------------------------------------- head, snout, mandibles, horn
HEAD_FROM = -10.10            # y of its front; s = y - HEAD_FROM
# like the shell: station, spine, then edge of the spine, brow, cheekbone, jaw; keel
_HEAD = [
    (0.0, 3.52, (0.20, 3.50), (0.66, 3.30), (0.86, 2.84), (0.56, 2.30), 2.22),
    (0.7, 3.78, (0.26, 3.76), (1.06, 3.50), (1.40, 2.84), (0.86, 2.12), 2.04),
    (1.5, 4.04, (0.32, 4.01), (1.40, 3.70), (1.84, 2.88), (1.14, 2.00), 1.92),
    (2.5, 4.30, (0.36, 4.27), (1.62, 3.90), (2.06, 2.94), (1.32, 1.92), 1.84),
    (3.6, 4.44, (0.38, 4.41), (1.68, 4.00), (2.10, 2.98), (1.36, 1.88), 1.80),
]
SNOUT = [(0.0, -9.85, 2.88), (0.0, -10.7, 3.26), (0.0, -11.7, 3.34), (0.0, -12.72, 2.94), (0.0, -13.38, 2.20), (0.0, -13.64, 1.46)]
SNOUT_R = (0.66, 0.50)        # radius of its rings, at the head and at the funnel
RINGS = 13
FUNNEL = (0.0, -13.66)        # its middle
FUNNEL_LINE = [(0.53, 1.44), (0.60, 1.28), (0.82, 1.04), (1.14, 0.78), (1.46, 0.54), (1.68, 0.36), (1.74, 0.26)]      # radius, height
HORN_TIP = (0.0, -10.35, 8.05)
# middle line of the left mandible, from its pin to its point; half width there; the chain runs round it from MANDIBLE_DRIVE to the point
MANDIBLE = [(1.86, -8.60, 1.42), (2.72, -10.1, 1.40), (3.16, -12.0, 1.02), (3.00, -14.1, 0.64), (2.10, -15.85, 0.44), (0.92, -16.75, 0.38)]
MANDIBLE_HALF = ([0, .10, .30, .55, .80, .93, 1], [.30, .36, .34, .31, .24, .15, .03])
MANDIBLE_DRIVE = 0.30


def head():
    st = [(s, [(0, t), a, b, c, d, (0, e)], (0.3, 0.30, 0.08, 0.08, 0.20, 0.4)) for s, t, a, b, c, d, e in _HEAD]
    return Skin(st, y0=HEAD_FROM, soft=0.015, blunt=False)


# ---------------------------------------------------------------- what stands in the trench, and the pipes of the plume
CYCLONES = [(-2.05, 0.40), (-0.55, 0.43), (0.98, 0.43), (2.50, 0.42), (3.98, 0.38)]                       # y, radius
LUGS = (-2.85, 1.74, 5.02)    # arches by which the carrier lifts it
PIPES = [((0.62, 5.15, 4.75), (0.16, 0.80, 0.62), 2.55, 0.235), ((1.30, 5.05, 4.40), (0.34, 0.78, 0.58), 2.45, 0.225), ((1.92, 4.75, 3.95), (0.52, 0.74, 0.50), 2.30, 0.210)]


def _belt(reach):
    T = TRACK
    w = [Point(k * reach, T["axle"]).buffer(T["big"], quad_segs=60) for k in (-1, 1)]
    w += [Point(y, T["low"]).buffer(T["small"], quad_segs=40) for y in np.linspace(-T["span"], T["span"], T["rows"])]
    return unary_union(w).convex_hull.exterior


def _reach():
    """How far the great wheels stand from the middle, for the belt to close on a whole number of shoes."""
    lo, hi = 1.2, 2.2
    for _ in range(40):
        m = (lo + hi) / 2
        lo, hi = (m, hi) if _belt(m).length < TRACK["shoes"] * PITCH else (lo, m)
    return (lo + hi) / 2


TRACK["wheels"] = _reach()


def track_loop(n=1440):
    """The line that the hinges of a belt follow, as (y, z), evenly spaced: along the sand it runs towards the tail; and its length."""
    line = _belt(TRACK["wheels"])
    q = np.array([line.interpolate(t, normalized=True).coords[0] for t in np.arange(n) / n])
    flat = np.where(q[:, 1] < q[:, 1].min() + 1e-6)[0]
    q = np.roll(q, -int(flat[np.argmin(np.abs(q[flat, 0]))]), 0)
    if q[5, 0] < q[0, 0]:
        q = np.roll(q[::-1], 1, 0)
    return q, line.length
