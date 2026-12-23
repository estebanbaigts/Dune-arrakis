"""How the ornithopter wakes and flies: the state of its skeleton at every moment.

Three pairs of wings beat a third of a stroke apart. One pair alone would throw the craft up and down at every beat;
three, like the three phases of an electric motor, add up to a lift that hardly changes: the hull stays still while the
wings are a blur around it. Going down, the leaves are shut and the blade bites the air; going up it turns on edge and
its leaves open, so that the air passes through.
"""
from __future__ import annotations

import numpy as np

import rig as R
import thopter_plan as P

FPS = 24
_T = np.arange(0, 360, 1.0)
_F = P.flap(_T)
_V = np.gradient(np.r_[_F[-2:], _F, _F[:2]])[2:-2]
_A = np.gradient(np.r_[_V[-2:], _V, _V[:2]])[2:-2]
_V, _A = _V / np.abs(_V).max(), _A / np.abs(_A).max()
_at = lambda table, turn: float(np.interp(turn % 360, np.r_[_T, 360], np.r_[table, table[0]]))

# beats, frames: the loop holds so many beats in so many frames. down, up: turn of the blade about its spar on the way
# down (nose down) and up (nose up). bend, whip: how far the tip lags. twist: root to tip.
MODES = {"Hover": dict(beats=5, frames=8, down=8.0, up=25.0, bend=7.0, whip=4.0, twist=10.0, nose=0.0, tail=0.0),
         "Cruise": dict(beats=9, frames=16, down=14.0, up=12.0, bend=6.5, whip=4.5, twist=12.0, nose=-5.0, tail=3.0),
         "Climb": dict(beats=3, frames=4, down=11.0, up=21.0, bend=9.0, whip=5.0, twist=12.0, nose=4.0, tail=-3.0)}
SWEEP = {w: d["sweep"] for w, d in P.WINGS.items()}
# wings at rest: how high and how far back each pair is folded (degrees), checked against the hull and one another
PARKED = {"fore": (26.0, -62.0), "mid": (18.0, -76.0), "hind": (-12.0, -90.0)}


def step(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return float(t * t * (3 - 2 * t))


def beat(mode, t, legs=1.0, power=1.0):
    """State after t beats. power: how hard the air pushes back; a wing that turns slowly hardly bends."""
    m = MODES[mode]
    st = dict(legs=legs, nose=m["nose"], tail_pitch=m["tail"])
    for w, d in P.WINGS.items():
        turn = 360.0 * ((t + d["phase"]) % 1.0)
        v, a = _at(_V, turn), _at(_A, turn)
        lead = _at(_V, turn + 20)                                      # the wing starts to turn before the end of its stroke
        k = 0.35 + 0.65 * power
        st[f"turn_{w}"] = turn
        st[f"pitch_{w}"] = k * (m["down"] * step(-lead, -0.15, 0.75) - m["up"] * step(lead, -0.15, 0.75))
        st[f"bend_{w}"] = power * (m["bend"] * (max(-v, 0) - 0.40 * max(v, 0)) - m["whip"] * a) - 1.5 * (1 - power)
        st[f"twist_{w}"] = power * m["twist"] * (max(-v, 0) - 0.8 * max(v, 0))
        st[f"open_{w}"] = step(v, 0.05, 0.55)
        st[f"sweep_{w}"] = SWEEP[w] + 1.5 * a * power
    return st


def glide(t, legs=1.0):
    """Wings locked, leaves shut, a slow breath of the air under the tips. t: 0..1 over the loop."""
    a = 2 * np.pi * t
    st = dict(legs=legs, nose=-2.0, tail_pitch=1.0 + 0.8 * np.sin(a - 0.8), tail_yaw=0.6 * np.sin(a))
    for i, (w, d) in enumerate(P.WINGS.items()):
        st |= {f"turn_{w}": R.turn_for(d["rise"]), f"sweep_{w}": SWEEP[w] - 4, f"pitch_{w}": 2.5 + 0.8 * np.sin(a + 0.7 * i), f"bend_{w}": 5.0 + 1.4 * np.sin(a + 0.7 * i),
               f"twist_{w}": -3 + 1.5 * np.sin(a + 0.7 * i + 0.6), f"open_{w}": 0.0}
    return st


def parked(t=0.0):
    """On its feet, the wings folded back one above the other, like a hornet's."""
    st = dict(legs=0.0, nose=0.0, tail_pitch=0.0)
    for w, (rise, sweep) in PARKED.items():
        st |= {f"turn_{w}": R.turn_for(rise), f"sweep_{w}": sweep, f"pitch_{w}": 0.0, f"bend_{w}": -2.0, f"twist_{w}": 0.0, f"open_{w}": 0.0}
    return st


def ready(t=0.0):
    """On its feet, the wings spread, each crank a third of a turn from the next one."""
    return beat("Hover", 0.0, 0.0, 0.0) | {f"open_{w}": 0.0 for w in P.WINGS} | dict(nose=0.0, tail_pitch=0.0)


def mix(a, b, k):
    """Between two states. Cranks take the short way round."""
    out = {}
    for n in a.keys() | b.keys():
        x, y = a.get(n, 0.0), b.get(n, 0.0)
        if n.startswith("turn"):
            y = x + (y - x + 180) % 360 - 180
        out[n] = x + (y - x) * k
    return out


def cascade(st, t, seconds=2.0, lag=0.24, up=True):
    """Legs folding pair after pair, t seconds after the order."""
    for i, l in enumerate(("fore", "mid", "hind")):
        k = float(np.clip((t - i * lag) / seconds, 0, 1))
        st[f"legs_{l}"] = k if up else 1 - k
    return st
