"""The film of the Gouffre, shot by shot: what it does, where the camera is. Plain numpy, no Blender: the pictures, the sand in the air and the sound all read it here.

Places are written in the axes of the Gouffre (lib/maw_body): units of ten metres, x where it looks, y to its left, z above the plain.
"""
from __future__ import annotations

import math
from pathlib import Path

import numpy as np
from scipy.interpolate import PchipInterpolator

import arrakis_layout as L
import maw_body as M
import maw_motion as K

FPS = 24
TURN = -60.0                                                         # where it looks, degrees from the axis of the arena: towards the crest from which it is seen
HEADING = 214.0
UNIT = 10.0
SUN = dict(sun=(118, 20), vis=20000.0)                               # its bearing from where the Gouffre looks, to its left; its height


def round_(bearing, far, up):
    """A place round it: degrees to the left of where it looks, units from the middle, height."""
    b = math.radians(bearing)
    return far * math.cos(b), far * math.sin(b), up


def facing(l, u, a):
    """A place given from its door: to its left, up, ahead."""
    return tuple(float(v) for v in M.out_of(np.array([l, u, a], float)))


# clip, from, to: which of its movements (maw_motion.MOVES), seconds of it. eye: moment by moment; on the ground, its height is in metres above the sand, in the
# air (air), in units above the plain. people: metres ahead of the camera, degrees to its right.
SHOTS = {
    "whirl": dict(clip="Rise", start=-5.4, end=-0.8, air=True, lens=22, eye=[(-5.4, round_(-52, 128, 62)), (-0.8, round_(-34, 112, 50))], at=[(-5.4, (0, 0, -4)), (-0.8, (2, -4, -8))]),
    "brink": dict(clip="Rise", start=1.0, end=6.2, lens=18, eye=round_(-22, 71.6, 1.75), hump=(-22, 73.0, 36.0, 88.0), at=[(1.0, (0, 0, -7)), (2.9, (0, 0, -5)), (4.6, (0, 0, 13)), (6.2, (0, 0, 34))], people=((8.6, -24), (11.0, -17.5))),
    "crest": dict(clip="Rise", start=6.7, end=15.1, lens=18, eye=(162, -11, 1.7), at=[(6.7, (4, -6, 46)), (9.2, (4, -8, 60)), (11.2, (8, -12, 66)), (15.1, (10, -14, 60))], people=((34, 13), (37, 15), (40, 21))),
    "arms": dict(clip="Rise", start=17.2, end=22.2, lens=16, eye=(113, -7, 1.7), at=[(17.2, (20, -18, 46)), (20.2, (24, -16, 42)), (22.2, (30, -12, 34))]),
    "roar": dict(clip="Roar", start=1.5, end=5.4, air=True, lens=32, sun=(26, 32), eye=[(1.5, facing(-16, -11, 116)), (3.2, facing(-9, -7, 98)), (5.4, facing(-6, -7, 88))],
                 at=[(1.5, facing(1, 3, 0)), (3.2, facing(1, 0.8, 0)), (5.4, facing(0.5, -0.5, 0))]),
    "swallow": dict(clip="Swallow", start=2.4, end=7.36, air=True, lens=15, sun=(26, 32), eye="held", at=[(2.4, facing(0, 6, 0)), (4.2, facing(0, -2, 4)), (5.6, facing(0, -6.5, 0)), (7.5, facing(0, -6.5, -40))]),
}


def hump(name, x, y):
    """Where the camera of a shot stands on a small dune of its own: its height (metres; x, y: metres)."""
    if "hump" not in SHOTS[name]:
        return 0.0 * np.asarray(x, np.float32)
    bearing, far, high, wide = SHOTS[name]["hump"]
    cx, cy = (UNIT * v for v in round_(bearing, far, 0)[:2])
    b = math.radians(bearing)
    x, y = np.asarray(x, np.float32) - cx, np.asarray(y, np.float32) - cy
    ahead, side = -(x * math.cos(b) + y * math.sin(b)), -x * math.sin(b) + y * math.cos(b)          # towards the funnel; across
    q = np.hypot(np.where(ahead > 0, ahead, ahead / 1.7), side / 1.9) / wide
    return high * np.exp(-0.5 * (2.0 * q) ** 2)


def frames_of(name):
    return range(round((SHOTS[name]["end"] - SHOTS[name]["start"]) * FPS))


def when(name, f):
    """Seconds of its clip at that frame of the shot."""
    return SHOTS[name]["start"] + f / FPS


def film_second(name, f=0):
    """Seconds of the film."""
    t = 0.0
    for n in SHOTS:
        if n == name:
            return t + f / FPS
        t += len(frames_of(n)) / FPS
    raise KeyError(name)


def along(path, t):
    if not isinstance(path[0], tuple):
        return np.array(path, float)
    k = [q[0] for q in path]
    return PchipInterpolator(k, np.array([q[1] for q in path], float))(np.clip(t, k[0], k[-1]))


def desert(p, ground=0.0, vector=False):
    """From the axes of the Gouffre (metres) to the desert."""
    a = math.radians(HEADING + TURN)
    p = np.asarray(p, float)
    x, y = p[..., 0] * math.cos(a) - p[..., 1] * math.sin(a), p[..., 0] * math.sin(a) + p[..., 1] * math.cos(a)
    return np.stack([x, y, p[..., 2]], -1) if vector else np.stack([x + L.ARENA["center"][0], y + L.ARENA["center"][1], p[..., 2] + ground], -1)


def to_maw(ground):
    """And back: from the desert to the axes of the Gouffre, metres."""
    a = math.radians(HEADING + TURN)
    c, s, o = math.cos(a), math.sin(a), np.array([*L.ARENA["center"], ground])

    def turn(v, vector=False):
        v = np.asarray(v, float) - (0 if vector else o)
        return np.stack([v[..., 0] * c + v[..., 1] * s, -v[..., 0] * s + v[..., 1] * c, v[..., 2]], -1)
    return turn


class Terrain:
    """The dunes of the desert as they are without it (the same numbers as wind_fx.Terrain, which needs Blender)."""

    def __init__(self, file=Path(__file__).resolve().parents[2] / "cache" / "erg_hero_height.npy"):
        self.h = np.load(file, mmap_mode="r").astype(np.float32)
        self.n = self.h.shape[0]
        self.step = L.HERO_EXTENT / self.n

    def height(self, x, y):
        x, y = np.asarray(x, float), np.asarray(y, float)
        f, g = (np.clip((v + L.HERO_EXTENT / 2) / self.step - 0.5, 0, self.n - 1.001) for v in (x, y))
        j, i = f.astype(int), g.astype(int)
        u, v = f - j, g - i
        h = self.h
        return (h[i, j] * (1 - u) + h[i, j + 1] * u) * (1 - v) + (h[i + 1, j] * (1 - u) + h[i + 1, j + 1] * u) * v - (x * x + y * y) / (2 * L.PLANET_RADIUS if hasattr(L, "PLANET_RADIUS") else 1.2e7)

    def round_it(self, x, y):
        """The same, in the axes of the Gouffre: metres above the plain where it stands."""
        q = desert(np.stack([x, y, 0 * np.asarray(x, float)], -1))
        return self.height(q[..., 0], q[..., 1]) - self.height(*L.ARENA["center"])


def shake(name, t):
    """The ground trembles: degrees, across and up."""
    s = SHOTS[name]
    if s["clip"] == "Rise":
        much = 0.05 * K.step(-4, 0, t) + 0.10 * K.step(1, 4, t) * K.step(12, 9.5, t)
        for i, w in K.SLAM.items():
            near = 1.0 if name == "arms" else 0.45
            much += near * 0.32 * math.exp(-max(t - w - 0.1, 0) / 0.35) * (t > w + 0.1)
        much = float(much)
    else:
        much = 0.16 * float(K.step(2.6, 3.1, t) * K.step(6, 5, t)) if s["clip"] == "Roar" else 0.03
    f = lambda k: sum(math.sin(t * w + p) for w, p in ((37 + k, 1.3 * k), (61 - k, 2.1), (23, 4 * k))) / 2.2
    return much * f(1), 1.4 * much * f(2)


def camera(name, t, land=None):
    """Where it is and what it looks at, axes of the Gouffre, metres. land(x, y): how high the sand is there (metres), for a camera that stands on it."""
    s = SHOTS[name]
    at = along(s["at"], t) * UNIT
    if isinstance(s["eye"], str):                                                       # what it swallows is us
        q = K.held(t)
        way = K.C0 - q
        way = way * (1, 1, 0) / max(np.linalg.norm((way * (1, 1, 0))), 1e-6)
        a, b, c = s.get("offset", (9, 0, 8))
        eye = (q + a * way + b * np.array([-way[1], way[0], 0]) + (0, 0, c)) * UNIT
    else:
        eye = along(s["eye"], t) * (UNIT, UNIT, UNIT if s.get("air") else 1)
        if not s.get("air"):
            eye[2] += float(land(eye[0], eye[1]))
    return eye, at


def look(eye, at, shaken=(0.0, 0.0)):
    """The axes of a camera: right, up, back, as columns."""
    b = np.asarray(eye, float) - np.asarray(at, float)
    b /= np.linalg.norm(b)
    r = np.cross((0, 0, 1), b)
    r /= np.linalg.norm(r)
    m = np.stack([r, np.cross(b, r), b], 1)
    x, y = math.radians(shaken[1]), math.radians(shaken[0])
    X = np.array([[1, 0, 0], [0, math.cos(x), -math.sin(x)], [0, math.sin(x), math.cos(x)]])
    Y = np.array([[math.cos(y), 0, math.sin(y)], [0, 1, 0], [-math.sin(y), 0, math.cos(y)]])
    return m @ Y @ X
