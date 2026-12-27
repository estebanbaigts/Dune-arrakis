"""The film of the martinet: it wakes, it leaves, it hunts. Each shot is a function of time (seconds) that says everything about one instant.

Where things are: across (to the right of the picture), ahead (away from the camera), height over the sand under the first position of the craft."""
from __future__ import annotations

import math

import numpy as np

import swift_shape as W
from swift_motion import beat, blend, ease

FPS = 24
EVENING = dict(name="arrakis", az=100, el=9, exposure=-0.45, vis=6000)
PLACE = (2300.0, -420.0)


def smooth(t, *points):
    """Through the given (time, value), at rest at both ends."""
    from scipy.interpolate import PchipInterpolator
    T, V = zip(*points)
    f = PchipInterpolator(T, np.array(V, float), extrapolate=False)
    return f(np.clip(t, T[0], T[-1]))


def wake(t):
    """Perched on its dune, folded. The eye lights up, the turbines catch, the head comes round to us; the wings unlock."""
    fire = ease(t, 0.55, 1.9)
    flick = 1.0 if t > 0.62 else (0.8 if 0.30 < t < 0.36 or 0.44 < t < 0.50 else 0.0)
    k = ease(t, 1.7, 3.6) * 0.42
    shiver = 0.25 * fire * math.sin(t * 61) + 0.2 * fire * math.sin(t * 43)
    pose = blend(W.PERCH, beat(0.0, 0.8), k)
    pose["legs"] = W.LEGS["stand"]
    return dict(L=pose, R=pose, at=(0.0, 0.0, 0.02 * fire), turn=-34 + 3 * ease(t, 0.8, 2.6), pitch=9 + 2.0 * ease(t, 1.2, 2.8) + 0.05 * shiver, bank=0.08 * shiver,
                fan=2.0 * max(t - 0.55, 0) ** 2 * 7, glow=dict(gaze=flick * (0.6 + 0.6 * fire), coal=0.05 + 1.4 * fire, ember=0.12 + 0.9 * fire, lamp=0.3 + 0.7 * fire, cabin=8 + 52 * fire),
                eye=(-3.9 + 0.35 * t / 3, -16.6 + 1.3 * t / 3, 1.2), look=(0.15, -1.0, 3.15), lens=36, stop=4.0, feet=True, blown=fire)


def leave(t):
    """Seen from the side: the first great stroke, the sand that bursts away, the second one; it is gone out of the picture."""
    period = 1.24
    p = (t - 0.62) / period
    open_ = blend(W.PERCH, beat(0.0, 1.12), 0.42 + 0.58 * ease(t, -0.35, 0.62))
    pose = open_ if p < 0 else beat(p, 1.12)
    tuck = ease(t, 1.05, 2.3)
    z = float(smooth(t, (0.0, 0.0), (0.62, -0.30), (1.0, 0.7), (1.45, 2.3), (1.9, 3.2), (2.4, 5.2), (3.05, 7.6)))
    gone = float(smooth(t, (0.0, 0.0), (0.62, 0.0), (1.05, 0.4), (1.75, 3.6), (2.4, 9.8), (3.05, 19.0)))
    foot = W.LEGS["stand"]
    # while the feet hold, they stay where they are; then they hang, then they are drawn in
    foot = (foot[0], foot[1], -3.20 - (0.0 if z > 0 else z), 35 * ease(t, 0.75, 1.1), 0.55 * ease(t, 0.8, 1.2), 1.0 - ease(t, 0.65, 0.85))
    pose = dict(pose, legs=tuple(a + (b - a) * tuck for a, b in zip(foot, W.LEGS["tucked"])), tail=1.0 + 0.35 * ease(t, 0.3, 0.8) - 0.35 * ease(t, 1.2, 2.2))
    a = math.radians(-62)
    return dict(L=pose, R=pose, at=(gone * math.sin(a), -gone * math.cos(a), z), turn=-62, pitch=float(smooth(t, (0.0, 11), (0.62, 14), (1.1, 22), (1.8, 12), (2.8, 4))), bank=float(smooth(t, (0.0, 0), (1.3, 0), (2.8, -14))),
                fan=60 + 90 * t, glow=dict(gaze=1.2, coal=1.45, ember=1.0, lamp=1.0, cabin=60),
                eye=(-3.4, -24.0, 1.5), look=(float(smooth(t, (0.0, 0.2), (1.1, 0.0), (2.2, -4.6), (3.05, -9.0))), 0.0, float(smooth(t, (0.0, 3.4), (1.1, 4.0), (2.2, 6.4), (3.05, 8.2)))), lens=27, stop=8.0, burst=t - 0.72)


def skim(t):
    """We fly with it, low over the dunes: one stroke, then it lies on its side and its wing tip draws a line of sand."""
    bank = float(smooth(t, (0.0, 4), (0.9, 8), (1.9, 44), (3.4, 48)))
    p = t / 1.15 + 0.12
    k = ease(t, 0.95, 1.6)
    pose = blend(beat(p, 0.85), W.FLIGHT, k)
    pose["rise"] += 0.006 * math.sin(t * 19) * k
    a = math.radians(-58)
    v = 34.0
    far = v * (t - 1.6)
    side = float(smooth(t, (0.0, 0.0), (3.4, 1.5)))
    return dict(L=pose, R=pose, at=(far * math.sin(a), -far * math.cos(a), float(smooth(t, (0.0, 7.4), (1.0, 6.9), (2.0, 5.6), (3.4, 5.5)))), turn=-58 + side, pitch=float(smooth(t, (0.0, -3), (1.6, 1), (3.4, 2))), bank=bank,
                fan=400 + 110 * t, glow=dict(gaze=1.2, coal=1.3, ember=1.0, lamp=1.0, cabin=60), with_us=True,
                eye=(1.0 - 1.2 * t / 3.4, -21.5 + 1.5 * t / 3.4, 3.6), look=(1.9 + 1.7 * k, 0.0, 4.7), lens=24, stop=8.0, tilt=-5 * k, tip=k)


def strike(t):
    """It comes down on us, brakes with all its feathers, throws its feet forward. It fires; the talons fill the picture. Black."""
    p = 0.02 + 0.16 * math.sin(math.tau * t / 1.3)
    k = ease(t, 0.35, 1.15)
    pose = blend(beat(0.98 + 0.45 * t, 0.7), dict(beat(p, 0.45, base=W.STRIKE, high=24.0), legs="tucked"), k)
    pose["legs"] = blend(W.FLIGHT, W.STRIKE, ease(t, 0.25, 1.05))["legs"]
    claw = ease(t, 1.45, 1.95)
    pose["legs"] = tuple(np.array(pose["legs"]) + claw * np.array([-0.04, -0.75, 0.80, -26, -0.30, 0.0]))
    pose["tail"] = 1.0 + 0.55 * k
    far = float(smooth(t, (0.0, 62.0), (0.6, 34.0), (1.2, 17.5), (1.7, 11.0), (2.2, 2.2)))
    z = 0.287 * far + float(smooth(t, (0.0, 17.0), (0.6, 10.5), (1.2, 6.6), (1.7, 5.4), (2.2, 5.0)))      # down the slope of the great dune
    shots = [1.02, 1.13, 1.24, 1.35, 1.46]
    kick = sum(math.exp(-(t - s) / 0.05) for s in shots if t >= s)
    return dict(L=pose, R=pose, at=(-0.4 + 12.5 * far / 62, far, z), turn=float(smooth(t, (0.0, -14), (1.2, -24), (2.2, -12))), pitch=float(smooth(t, (0.0, -30), (0.6, -23), (1.2, -3), (1.7, -5), (2.2, 3))) - 0.5 * kick, bank=float(smooth(t, (0.0, 34), (0.8, 12), (1.4, -9), (2.2, -4))),
                fan=700 + 110 * t, glow=dict(gaze=1.7, coal=1.5, ember=1.2, lamp=1.0, cabin=60), shots=shots,
                eye=(0.4, -6.0, 1.3), look=(-0.2 + 11.0 * far / 62, far * 0.9, 1.3 + (z - 1.3) * 0.76), lens=26, stop=5.6)


# name: (function, seconds, where the camera looks (degrees, clockwise from north), changes to the light)
SHOTS = dict(wake=(wake, 3.4, 40, dict(az=150, el=8)), leave=(leave, 3.0, 40, dict(az=150, el=8)), skim=(skim, 3.4, 40, dict(az=145)), strike=(strike, 2.15, 70, dict(az=178, el=11)))
