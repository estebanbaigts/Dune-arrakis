"""How the harvester moves while it works: the state of its skeleton (lib/harvester_rig) at every moment, in seconds.

It never hurries: a walking pace. Its weight shows in what is slow, the hull that leans over a pair of tracks as they climb, the snout that swings from
side to side to reach fresh spice; its strength in what is fast, the crown, the chains, the fans."""
from __future__ import annotations

import math

import numpy as np

import harvester_plan as P

PACE = 1.6                                                             # metres a second
CHAIN, CROWN, FAN = 4.4, 26.0, 1.4                                      # metres a second; degrees a second; turns a second
JAW = 2.3                                                              # degrees: the points of the mandibles touch the crust
wave = lambda t, period, phase=0.0: math.sin(2 * math.pi * (t / period + phase))


def smooth(a, b, t):
    k = min(max((t - a) / (b - a), 0.0), 1.0)
    return k * k * (3 - 2 * k)


def run(t, stops=None):
    """Metres it has come. stops: when its belts are ordered to stop; it takes two seconds."""
    if stops is None or t < stops:
        return PACE * t
    k = min((t - stops) / 2.0, 1.0)
    return PACE * (stops + 2.0 * (k - k * k / 2))


def bump(s, seed):
    """What a pair of tracks climbs and comes down, in metres, `s` metres along its way: the crust is firm in places and gives in others."""
    return 0.125 * math.sin(s / 2.9 + 2.1 * seed) + 0.085 * math.sin(s / 1.37 + 4.7 * seed + 0.8) + 0.030 * math.sin(s / 0.61 + 1.3 * seed) - 0.07


def slope(s, seed, reach=3.6):
    """Degrees, nose up."""
    return math.degrees(math.atan((bump(s + reach, seed) - bump(s - reach, seed)) / (2 * reach)))


def state(t, stops=None, alarm=None):
    """What harvester_rig.posture and build_harvester.work read. alarm: when the beacons are lit."""
    go = run(t, stops)
    on = 1.0 if stops is None else 1 - smooth(stops, stops + 1.6, t)          # how hard it works
    cut = CHAIN * t if stops is None else CHAIN * (min(t, stops) + (0.0 if t < stops else 1.2 * smooth(0, 2.4, t - stops)))
    turn = CROWN * cut / CHAIN
    out = dict(run=go, cut=cut, crown=turn, fan=FAN * t, jaw_down=JAW, jaw_L=2.5 + 4.5 * wave(t, 8.5, 0.05), jaw_R=1.5 + 4.0 * wave(t, 10.5, 0.40), funnel=(0.20 * wave(t, 12.0, 0.10), 0.05 * wave(t, 7.0, 0.3), -0.015 + 0.020 * wave(t, 5.3)),
               turret_L=16 + 26 * wave(t, 13.0, 0.05), turret_R=-34 + 30 * wave(t, 15.0, 0.55))
    under = []
    for i, w in enumerate(P.LEGS):
        for j, (s, m) in enumerate((("L", 1), ("R", -1))):
            at = go - P.LEGS[w]["king"][1] * P.UNIT
            z, tip = bump(at, i + 3 * j), slope(at, i + 3 * j)
            out[f"climb_{w}_{s}"] = (z, tip)
            under.append((m, P.LEGS[w]["king"][1] * P.UNIT, z))
    u = np.array(under)
    # the hull floats over the six: it takes a part of what they do, and its engines shake it
    roll = -math.degrees(np.polyfit(u[:, 0] * 14.0, u[:, 2], 1)[0]) * 0.55
    pitch = math.degrees(np.polyfit(u[:, 1], u[:, 2], 1)[0]) * 0.55
    hum = on * 0.0016
    out["body"] = (0.012 * wave(t, 4.1), hum * wave(t, 0.137), 0.45 * float(u[:, 2].mean()) / P.UNIT + hum * wave(t, 0.113, 0.2), pitch + 0.10 * wave(t, 3.7), roll + 0.14 * wave(t, 5.1, 0.3), 0.10 * wave(t, 9.0))
    if alarm is not None and t > alarm:
        out["alarm"] = 1.0 if ((t - alarm) * 1.55) % 1.0 < 0.42 else 0.0
    return out
