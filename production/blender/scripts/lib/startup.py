"""The ornithopter wakes and leaves: one score, second by second, for the pictures and for the sound.

Every part has its moment here. The rig reads it (state), the lamps and the jets too, and the sound is made from the very
same numbers: a wing that beats, a lock that opens or a jet that lights is heard when it is seen.

The hull never shakes. Its way through the air is built from speeds that start and stop gently; nothing in it follows the
beat of the wings, which three pairs a third of a stroke apart have evened out.
"""
from __future__ import annotations

from functools import lru_cache

import numpy as np

import flight as F

FPS = F.FPS
# the four shots of the film, by the second at which each one starts
CUTS = {"eyes": 0.0, "wings": 2.75, "jets": 5.5, "away": 7.5}
END = 17.2

RELAY = 0.40                                                            # the batteries come on line
EYES = {"L": 0.80, "R": 1.02}                                           # the light bars behind the panes
NAV = 1.55                                                              # beacons
BEAM = {"L": 1.95, "R": 2.13}                                           # landing lights
PUMP = 2.45                                                             # hydraulics
LOCK = {"fore": 3.00, "mid": 3.12, "hind": 3.24}                        # the wings are let go, pair after pair ...
OPEN = {"fore": (3.06, 4.46), "mid": (3.20, 4.64), "hind": (3.34, 4.82)}      # ... swing out ...
RIPPLE = {"fore": 4.62, "mid": 4.78, "hind": 4.94}                      # ... and their leaves are tried, from the root to the tip
SPARK = (5.62, 5.74, 5.86, 5.98)                                        # igniters
JET = {"L": 6.02, "R": 6.50}                                            # the jets light
CRANK, FULL = 7.80, 11.10                                               # the wings start to beat; they reach their full rate
LIFT = 11.20                                                            # the feet leave the sand
TUCK = {"fore": 12.10, "mid": 12.36, "hind": 12.62}                     # the legs fold
FOLDED = 1.75                                                           # seconds a leg takes
DASH = 13.10                                                            # nose down, full thrust
HOVER, RUSH = (F.MODES[m]["beats"] * FPS / F.MODES[m]["frames"] for m in ("Hover", "Climb"))      # beats per second
TURN = 27.0                                                             # degrees to the left, towards the camera


def step(t, a, b):
    k = np.clip((np.asarray(t, float) - a) / (b - a), 0, 1)
    return k * k * k * (k * (6 * k - 15) + 10)                          # speed and force both start and end at nothing


def rate(t):
    """Beats per second."""
    k = np.clip((np.asarray(t, float) - CRANK) / (FULL - CRANK), 0, 1)
    return HOVER * k * k * (3 - 2 * k) + (RUSH - HOVER) * step(t, DASH - 0.1, DASH + 1.0)


@lru_cache(maxsize=1)
def _course():
    """Speeds and what they add up to, on a fine clock."""
    t = np.arange(-1.0, END + 1.0, 1 / 480)
    add = lambda v: np.concatenate([[0.0], np.cumsum((v[1:] + v[:-1]) / 2)]) / 480
    heading = TURN * step(t, LIFT + 0.75, DASH + 0.75)
    ahead = 31.0 * np.clip((t - DASH) / 2.6, 0, None) ** 2.2
    # upwards, metres per second: it leaps, so that the legs have room to fold; drops as it leans on its jets, comes over our heads as low
    # as it can, then climbs away
    up = 3.0 * step(t, LIFT, LIFT + 1.1) - 2.6 * step(t, LIFT + 0.95, LIFT + 2.2)
    up = up - 0.40 * step(t, DASH + 0.15, DASH + 1.0) - 0.70 * (step(t, DASH + 0.4, DASH + 1.2) - step(t, DASH + 1.5, DASH + 2.4)) + 9.0 * step(t, DASH + 2.75, DASH + 4.6)
    a = np.radians(heading)
    return t, add(rate(t)), add(ahead * np.cos(a)), add(ahead * np.sin(a)), add(up), heading, ahead, up


def _read(i, t):
    c = _course()
    return np.interp(t, c[0], c[i])


def turns(t):
    """Beats done since the wings started."""
    return _read(1, t)


def place(t):
    """Where the craft has gone: metres forward, to its left, up (along the axes it had on the ground), and its heading in degrees."""
    return tuple(float(_read(i, t)) for i in (2, 3, 4, 5))


def speed(t):
    """Metres per second: along the way, upwards."""
    return _read(6, t), _read(7, t)


def _cuts(seconds, seed):
    """When a lamp that strikes goes out and comes back: out, on, out, on."""
    return np.sort(np.random.default_rng(seed).uniform(0.04, seconds, 4))


def _flicker(t, start, seconds=0.42, seed=1):
    """A lamp that strikes: a few flashes, then it holds."""
    t = np.asarray(t, float) - start
    cuts = _cuts(seconds, seed)
    on = np.searchsorted(cuts, t) % 2 == 0
    glow = np.where(on, 0.45 + 0.55 * np.clip(t / seconds, 0, 1), 0.06)
    return np.where(t < 0, 0.0, np.where(t < seconds, glow, 1.0 - 0.22 * np.exp(-np.maximum(t - seconds, 0) / 0.25)))


_BAR = {"L": (0.46, 3), "R": (0.46, 8)}                                 # how long a bar takes to hold, and its own way to hesitate


def eye(t, side):
    return _flicker(t, EYES[side], *_BAR[side])


def strikes(side):
    """The moments when a bar of light catches."""
    c = _cuts(*_BAR[side])
    return [float(EYES[side] + k) for k in (0.0, c[1], c[3])]


def beam(t, side):
    """A big filament: struck at once, it warms up."""
    k = np.asarray(t, float) - BEAM[side]
    return np.where(k < 0, 0.0, 1 - 0.75 * np.exp(-np.maximum(k, 0) / 0.09))


def beacon(t):
    """A flash, a second one right after, then the dark: once in 1.1 s."""
    k = (np.asarray(t, float) - NAV) % 1.1
    return np.where(np.asarray(t) < NAV, 0.0, np.exp(-k / 0.05) + np.where(k > 0.16, np.exp(-np.maximum(k - 0.16, 0) / 0.05), 0.0)).clip(0, 1)


def thrust(t, side):
    """A jet: it lights with a burst, idles, follows the wings, then everything it has."""
    t = np.asarray(t, float)
    k = t - JET[side]
    burst = np.where(k < 0, 0.0, (1 - np.exp(-np.maximum(k, 0) / 0.035)) * (0.34 + 0.62 * np.exp(-np.maximum(k, 0) / 0.20)))
    burn = burst + 0.34 * step(t, CRANK + 0.6, FULL) + 0.32 * step(t, DASH - 0.15, DASH + 0.55)
    ripple = 0.020 * (np.sin(61.0 * t + (0 if side == "L" else 2.0)) + np.sin(97.0 * t + 1.3))      # the flame breathes; the craft does not
    return np.where(k < 0, 0.0, burn + ripple * np.minimum(burn * 2, 1)).clip(0, 1)


def spark(t):
    """The igniters: a flash in both pipes at each of them, before the jets catch."""
    return max([0.0] + [0.20 * float(np.exp(-(t - s) / 0.040)) for s in SPARK if t >= s])


def state(t):
    """The skeleton and the lamps at t seconds."""
    st = dict(tail_yaw=0.0, tail_pitch=0.0, nose=0.0, roll=0.0)
    if t < CRANK:
        a, b = F.parked(), F.ready()
        for w, (t0, t1) in OPEN.items():
            m = {}
            for part, k in (("turn", step(t, t0 + 0.30, t1)), ("", step(t, t0, t1 - 0.12))):        # out first, then up: clear of the fins
                m |= F.mix(*({n: v for n, v in q.items() if n.endswith("_" + w) and n.startswith("turn") == (part == "turn")} for q in (a, b)), float(k))
            m[f"open_{w}"] = 0.9 * float(np.sin(np.pi * np.clip((t - RIPPLE[w]) / 0.46, 0, 1)) ** 2)
            m[f"bend_{w}"] += 3.2 * float(np.sin(2 * np.pi * np.clip((t - t1 + 0.12) / 0.5, 0, 1)) * np.exp(-max(t - t1 + 0.12, 0) / 0.20))      # the blade springs when its hinge locks
            st |= m
    else:
        n, f = float(turns(t)), float(rate(t))
        power = float(np.clip(f / HOVER, 0, 1) ** 1.5)
        free = F.mix(F.beat("Hover", n, 0.0, power), F.beat("Climb", n, 0.0, power), float(step(t, DASH - 0.1, DASH + 1.0)))
        still = float(step(t, CRANK, CRANK + 0.5))                      # from the pose at rest to the beating one: the pitch comes in with the first stroke
        for k, v in F.ready().items():
            free[k] = free[k] if k.startswith("turn") else v + (free[k] - v) * still
        st |= {k: v for k, v in free.items() if k not in ("nose", "tail_pitch", "tail_yaw")}
    go = float(step(t, DASH - 0.25, DASH + 0.75))
    st["nose"] = float(2.5 * step(t, LIFT - 0.1, LIFT + 1.2) - 13.5 * go + 5.0 * step(t, DASH + 1.0, DASH + 2.4))
    st["tail_pitch"] = float(-3.0 * step(t, LIFT, LIFT + 1.4) + 9.0 * go - 4.0 * step(t, DASH + 1.0, DASH + 2.4))
    st["roll"] = float(-6.0 * (step(t, LIFT + 0.7, LIFT + 1.5) - step(t, DASH, DASH + 1.1)))
    st["tail_yaw"] = float(-7.0 * (step(t, LIFT + 0.6, LIFT + 1.4) - step(t, DASH - 0.1, DASH + 1.0)))
    for l, t0 in TUCK.items():
        st[f"legs_{l}"] = float(np.clip((t - t0) / FOLDED, 0, 1))
    st["legs"] = 0.0
    for s in "LR":
        st |= {f"eyes_{s}": float(eye(t, s)), f"beam_{s}": float(beam(t, s)), f"nav_{s}": float(beacon(t)), f"jet_{s}": max(float(thrust(t, s)), spark(t))}
    return st


def moments(first, last, fine=14):
    """When the skeleton must be recorded between two frames of the film (0: the first one), in frames: `fine` times per beat, at least once per frame."""
    out, f = [], float(first)
    while f < last:
        out.append(f)
        whole = np.floor(f + 1e-6) + 1
        r = float(rate(f / FPS))
        n = max(1, int(np.ceil(r * fine / FPS)))                         # parts of a frame
        f = min(np.floor(f + 1e-6) + (np.floor((f - np.floor(f + 1e-6)) * n + 1e-6) + 1) / n, whole)
    return out + [float(last)]


def cut_of(frame):
    """The shot a frame belongs to, its first frame and the first one of the next."""
    names = list(CUTS)
    ends = [round(CUTS[n] * FPS) for n in names] + [round(END * FPS)]
    i = next(k for k in range(len(names)) if frame < ends[k + 1])
    return names[i], ends[i], ends[i + 1]
