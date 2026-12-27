"""How the Lame and the Rafale move: the sand under them (the real dunes of the game), their way, their speed, their springs.

Nothing here is drawn by hand: a machine has a weight, every skate and wheel has a spring that pushes it up, the Lame leans into a turn, the Rafale rolls out of it,
and where the dune falls away faster than they do, they fly.

Axes of a ride: it starts at (0, 0) and goes towards -y, its left is +x, heights are counted from the sand at the start. Metres, seconds, radians."""
from __future__ import annotations

import math
from pathlib import Path

import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.ndimage import gaussian_filter1d, map_coordinates, spline_filter

DUNES = Path(__file__).resolve().parents[2] / "cache" / "erg_hero_height.npy"
STEP, G = 2.0, 9.81                                                                        # metres between two measured heights of the dunes
HZ = 480
GALE = 46.0                                                                                # how fast the turbine seems to turn, radians a second

# where each touches the sand: ahead of the middle, to the left, share of the weight; how it is sprung (rounds a second), how it is damped,
# how far out and in a skate goes, how high its weight is, how it resists being pitched and rolled (metres, squared)
MACHINES = dict(
    lame=dict(feet=dict(front=(1.12, 0.0, 0.5), rear=(-1.12, 0.0, 0.5)), pace=1.75, damp=0.34, out=0.16, into=0.13, high=0.75, pitch=0.62, roll=None, wheel=0.55),
    rafale=dict(feet=dict(FL=(1.55, 0.82, 0.2097), FR=(1.55, -0.82, 0.2097), BL=(-1.12, 1.08, 0.2903), BR=(-1.12, -1.08, 0.2903)), pace=1.55, damp=0.32, out=0.15, into=0.13,
                high=0.55, pitch=1.75, roll=0.55, wheel=None),
)


def smooth(points):
    """[(when, value)] -> a function without a jolt, still before the first and after the last."""
    t, v = np.array(points, float).T
    if len(t) == 1:
        return lambda x: np.full(np.shape(x), v[0])
    f = PchipInterpolator(t, v)
    return lambda x: f(np.clip(x, t[0], t[-1]))


def noise(x, y, seed=0):
    G_ = np.random.default_rng(seed).uniform(-1, 1, (257, 257))
    x, y = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float))
    return map_coordinates(G_, [(x + 131.3) % 256, (y + 117.7) % 256], order=3, mode="wrap")


class Ground:
    """The dunes of the game around a place, looked at along a way (degrees from the north), smooth between two measures, with the low swells
    that a machine feels (`swell`: how high, 1: about ten centimetres)."""

    def __init__(self, place, way, swell=1.0, reach=1500.0):
        H = np.load(DUNES, mmap_mode="r")
        n = H.shape[0]
        j, i = (int((c + n * STEP / 2) / STEP - 0.5) for c in place)
        r = int(reach / STEP) + 4
        self.i0, self.j0 = max(i - r, 0), max(j - r, 0)
        self.h = spline_filter(np.array(H[self.i0: i + r, self.j0: j + r], np.float64), order=3).astype(np.float32)
        self.n, self.place, w = n, np.array(place, float), math.radians(way)
        self.ahead, self.left = np.array([math.sin(w), math.cos(w)]), np.array([-math.cos(w), math.sin(w)])
        self.swell, self.zero = swell, 0.0
        self.zero = float(self.dune(np.zeros(1), np.zeros(1))[0])

    def dune(self, x, y):
        x, y = np.asarray(x, float), np.asarray(y, float)
        X = self.place[0] + x * self.left[0] - y * self.ahead[0]
        Y = self.place[1] + x * self.left[1] - y * self.ahead[1]
        half = self.n * STEP / 2
        return map_coordinates(self.h, [(Y + half) / STEP - 0.5 - self.i0, (X + half) / STEP - 0.5 - self.j0], order=3, prefilter=False, mode="nearest") - self.zero

    def height(self, x, y):
        """Without its ripples."""
        z = self.dune(x, y)
        if self.swell:
            z = z + self.swell * (0.065 * noise(np.asarray(x) * 0.17 + 5, np.asarray(y) * 0.21, 21) + 0.045 * noise(np.asarray(x) * 0.30, np.asarray(y) * 0.47 + 60, 22))
        return z


class Way:
    """A line over the sand through a few points (x, y), measured along itself."""

    def __init__(self, points, fine=0.05):
        P = np.array(points, float)
        k = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
        f = CubicSpline(k, P)
        q = np.linspace(0, k[-1], int(k[-1] / fine) + 2)
        X = f(q)
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(X, axis=0), axis=1))]
        self.long = float(s[-1])
        self.s = np.arange(0, self.long, fine)
        self.x, self.y = np.interp(self.s, s, X[:, 0]), np.interp(self.s, s, X[:, 1])
        d = np.unwrap(np.arctan2(np.gradient(self.x, self.s), -np.gradient(self.y, self.s)))
        self.turn = gaussian_filter1d(d, 6, mode="nearest")                                # the way it looks: 0 is -y, + is towards its left
        self.bend = gaussian_filter1d(np.gradient(self.turn, self.s), 10, mode="nearest")  # 1 / radius

    def at(self, s, ahead=0.0, left=0.0):
        """The point beside or before the place s, as seen by what rides there."""
        x, y, a = (np.interp(s, self.s, v) for v in (self.x, self.y, self.turn))
        return x + ahead * np.sin(a) + left * np.cos(a), y - ahead * np.cos(a) + left * np.sin(a)


class Ride:
    """The whole ride, reckoned once; `at(t)` says where everything is.

    speed: [(second, metres a second)]; spin: how much faster the wheel turns than the sand goes by, [(second, metres a second)]; aside: how far to the left of the way.
    gale: how fast the turbine turns, 1 when it flies; shiver: how the engine shakes it, [(second, 1 at rest)]; fire: how its embers glow."""

    def __init__(self, kind, ground, way, speed, long, start=6.0, aside=0.0, spin=((0, 0),), steer=1.0, gale=((0, 1),), shiver=((0, 0),), fire=((0, 1),)):
        K = self.K = MACHINES[kind]
        self.kind, self.ground, self.way, self.aside, self.feet, self.steer = kind, ground, way, aside, K["feet"], steer
        n = int(round(long * HZ)) + 1
        t = self.t = np.arange(n) / HZ
        v = np.maximum(smooth(speed)(t), 0.0)
        self.v, dt = v, 1 / HZ
        self.gale, self.shiver, self.fire = (smooth(q)(t) * np.ones(n) for q in (gale, shiver, fire))
        self.fan = np.r_[0, np.cumsum(self.gale[1:])] * dt * GALE
        s = self.s = start + np.r_[0, np.cumsum((v[1:] + v[:-1]) / 2)] * dt
        push = gaussian_filter1d(np.gradient(v, dt), 0.05 * HZ, mode="nearest")
        bend = np.interp(s, way.s, way.bend)
        self.wheel = np.r_[0, np.cumsum(v[1:] + np.maximum(smooth(spin)(t[1:]), 0))] * dt / K["wheel"] if K["wheel"] else None
        # what each foot finds along its own line, a skate being long: the mean of the sand under it, and its slope
        q = np.arange(max(s[0] - 4, 0), min(s[-1] + 5, way.long), 0.05)
        under = {}
        for f, (a, b, _) in self.feet.items():
            z = ground.height(*way.at(q, a, b + aside))
            under[f] = (gaussian_filter1d(z, 0.28 / 0.05, mode="nearest"), gaussian_filter1d(np.gradient(z, 0.05), 0.35 / 0.05, mode="nearest"))
        H = np.stack([np.interp(s, q, under[f][0]) for f in self.feet], 1)
        self.slope = {f: np.arctan(np.interp(s, q, under[f][1])) for f in self.feet}
        A, B, W = (np.array(c) for c in zip(*self.feet.values()))
        k, d = (math.tau * K["pace"]) ** 2, 2 * K["damp"] * math.tau * K["pace"]
        z, vz = float(H[0] @ W), 0.0
        p, r, vp, vr = float(np.polyfit(A, H[0], 1)[0]), 0.0, 0.0, 0.0
        if K["roll"]:
            r = -float(((H[0] - z - A * p) * B * W).sum() / (B * B * W).sum())
        vH = np.gradient(H, dt, axis=0)
        out = np.empty((n, 3 + 2 * len(A)))
        for i in range(n):
            c = H[i] - (z + A * p - B * r)
            vc = vH[i] - (vz + A * vp - B * vr)
            F = W * (G + k * c + d * vc) + W * k * 5.0 * np.maximum(c - K["into"] * 0.75, 0)
            F = np.where(c < -K["out"], 0.0, np.maximum(F, 0.0))
            fly = F.sum() < 0.05 * G
            out[i, :3] = z, p, r
            out[i, 3: 3 + len(A)], out[i, 3 + len(A):] = c, F / (W * G)
            vz += (F.sum() - G) * dt
            turning = (F @ A + push[i] * K["high"] * 0.55) / K["pitch"]
            if fly:                                                                        # in the air it is thrown towards the slope where it will come down
                turning = 7.0 * (math.atan(np.interp(s[i] + v[i] * 0.35, q, under[next(iter(self.feet))][1])) * 0.8 - p) - 3.0 * vp
            vp += turning * dt
            if K["roll"]:
                vr += (-(F @ B) - v[i] ** 2 * bend[i] * K["high"] * 0.8) / K["roll"] * dt - (0.6 * vr * dt if fly else 0)
            else:
                lean = float(np.clip(math.atan(v[i] ** 2 * bend[i] / G), -0.44, 0.44))
                vr += (30.0 * (lean - r) - 11.0 * vr) * dt
            z, p, r = z + vz * dt, p + vp * dt, r + vr * dt
        m = len(A)
        self.z, self.pitch, self.roll = out[:, 0], out[:, 1], out[:, 2]
        self.give = {f: np.clip(out[:, 3 + j], -K["out"], K["into"]) for j, f in enumerate(self.feet)}        # how far its spring lets each foot move
        self.over = {f: np.maximum(-K["out"] - out[:, 3 + j], 0) for j, f in enumerate(self.feet)}            # how high it is over the sand
        self.press = {f: gaussian_filter1d(out[:, 3 + m + j], 0.02 * HZ) for j, f in enumerate(self.feet)}    # its load, 1 at rest
        self.bend = bend
        # who rides stands up a little when the machine rises under him, and is pressed down when it lands
        rise, vu, u = np.gradient(gaussian_filter1d(np.gradient(self.z, dt), 0.015 * HZ), dt), 0.0, 0.0
        self.hips = np.empty(n)
        for i in range(n):
            vu += (-95.0 * u - 9.0 * vu - 0.8 * rise[i]) * dt
            u = min(max(u + vu * dt, -0.035), 0.24)
            self.hips[i] = u
        self.push = push

    def when(self, s):
        """The second at which the middle passes the place s."""
        return np.interp(s, self.s, self.t)

    def at(self, t):
        g = lambda v: float(np.interp(t, self.t, v))
        s = g(self.s)
        x, y = self.way.at(s, 0.0, self.aside)
        bars = math.atan(g(self.bend) * 2.4) * 1.6 * self.steer if self.K["wheel"] is None else math.atan(g(self.bend) * 2.2) * 0.9 * self.steer
        return dict(t=t, s=s, v=g(self.v), x=float(x), y=float(y), z=g(self.z), turn=float(np.interp(s, self.way.s, self.way.turn)), pitch=g(self.pitch), roll=g(self.roll),
                    give={f: g(v) for f, v in self.give.items()}, over={f: g(v) for f, v in self.over.items()}, press={f: g(v) for f, v in self.press.items()},
                    tilt={f: g(self.slope[f]) if g(self.over[f]) < 0.02 else g(self.pitch) + 0.10 for f in self.feet}, bars=float(np.clip(bars, -0.5, 0.5)),
                    wheel=g(self.wheel) if self.wheel is not None else 0.0, hips=g(self.hips), push=g(self.push), bend=g(self.bend), fan=g(self.fan), shiver=g(self.shiver), fire=g(self.fire))
