"""A handful of ember: down on the heels, the open hand goes into the sand, the fingers close one after the other, the handful is looked at while grains
run out of it, it goes into the pouch at the belt, up again. LONG seconds; the left hand takes, the right one keeps its staff planted.

    pose(moves, t) -> the turn and shift of every bone          grains(moves, t) -> (points, sizes) of the ember: on the sand, in the palm, falling"""
from __future__ import annotations

import numpy as np

import fremen_moves as M
import nomad_rig as R
from fremen_walk import two_bones

LONG = 7.0
SPOT = np.array([0.20, -0.48, 0.0])                         # where the hand goes into the sand, from under the hips
unit = R.unit


def ramp(t, a, b):
    return float(M.ease((t - a) / (b - a)))


def _at(m, bone, mv, point=1):
    return mv[bone][0] @ m.b[bone][point] + mv[bone][1]


def _keys(t, keys):
    """keys: (time, value...) -> the value at t, eased between two keys."""
    if t <= keys[0][0]:
        return keys[0][1]
    for (a, va), (b, vb) in zip(keys, keys[1:]):
        if t <= b:
            k = ramp(t, a, b)
            return va * (1 - k) + vb * k
    return keys[-1][1]


def _reach(m, s, mv, wrist, pole):
    """Aims of the upper arm and forearm that put the wrist there."""
    up, fore, hand = (m.b[f"{n}.{s}"] for n in ("upperarm", "forearm", "hand"))
    shoulder = mv[f"upperarm.{s}"][0] @ up[1] + mv[f"upperarm.{s}"][1]
    l1, l2 = np.linalg.norm(fore[1] - up[1]), np.linalg.norm(hand[1] - fore[1])
    elbow, end = two_bones(shoulder, wrist, l1, l2, np.asarray(pole, float))
    return elbow - shoulder, end - elbow


def _turned(m, s, aims, twists, root, spins, along, palm):
    """The hand points along `along`, its palm towards `palm`."""
    aims[f"hand.{s}"] = along
    twists.pop(f"hand.{s}", None)
    mv = R.turns(m.b, aims, twists, root, spins)
    _, a, b = m.b[f"hand.{s}"]
    d = unit(mv[f"hand.{s}"][0] @ (b - a))
    have = mv[f"hand.{s}"][0] @ R.frame(m.b, s)[2]
    u, z = have - d * (have @ d), np.asarray(palm, float) - d * (np.asarray(palm) @ d)
    twists[f"hand.{s}"] = np.degrees(np.arctan2(np.cross(u, z) @ d, u @ z))
    return R.turns(m.b, aims, twists, root, spins)


def pouch_at(m):
    return m.n.pouch                                        # at rest, on the left hip


def pose(m, t):
    b = m.b
    t = t % LONG
    hy = b["hips"][1][1]
    down = ramp(t, 0.0, 1.2) * (1 - ramp(t, 5.9, 6.9))
    look = ramp(t, 2.9, 3.8) * (1 - ramp(t, 4.7, 5.4))
    mix = lambda a, c, k=down: tuple(np.add(a, np.multiply(np.subtract(c, a), k)))
    root = (np.eye(3), np.array([0.0, hy - 0.02 * down, m.up - 0.60 * down]))       # down on the left knee: nothing stands in the way of the left arm
    c = root[1]
    aims, twists = {}, {}
    for s, stand_at, knelt_at, out, pitch, knee in (("L", (0.115, -0.16), (0.15, 0.40), 12, 68, (0.0, -0.4, -1.0)), ("R", (-0.145, 0.0), (-0.20, -0.22), 24, 0, (-0.45, -1.0, 0.1))):
        ball = np.array([*mix(stand_at, knelt_at), m.sole[s]])
        ball[1] += hy
        ball[2] += 0.10 * np.sin(np.pi * down) * (s == "L")                          # the foot that goes back lifts
        m._leg(aims, s, c, root[0], ball, pitch * down, out, knee=mix((0.10, -1.0, 0.1), knee))
    side = 0.20 * down * (1 - 0.7 * ramp(t, 2.9, 3.8))                   # the back turns a little to the hand that reaches
    up = ramp(t, 2.9, 3.8)                                                           # the back straightens with the handful, and stays up to put it away
    aims.update({"spine1": mix((0, 0, 1), (0.04, -0.85 + 0.55 * up, 1)), "spine2": mix((0.02, -0.03, 1), (side, -1.0 + 0.60 * up, 0.55 + 0.45 * up)),
                 "chest": mix((0.01, -0.03, 1), (side, -1.0 + 0.55 * up, 0.30 + 0.60 * up)), "neck": mix((0, -0.16, 1), (0.05, -0.75 + 0.35 * up, 0.75)),
                 "head": mix((0.02, -0.07, 1), (0.14, -0.55 + 0.05 * up, 0.8))})
    stow = ramp(t, 4.7, 5.4) * (1 - ramp(t, 6.0, 6.5))                              # the eyes go to the pouch
    aims["head"] = tuple(np.add(aims["head"], (0.30 * stow, -0.15 * stow, 0)))
    spins = {}

    # ---- the right hand keeps the staff where it stood, or rests on its knee
    if not hasattr(m, "_stand"):
        act, long = m.act, m.long
        m.act, m.long = "idle", 4.0
        m._stand = M.Play.at(m, 0.0)
        m.act, m.long = act, long
    stand = m._stand
    mv = R.turns(b, aims, twists, root, spins)
    w0 = _at(m, "hand.R", stand)
    d0 = stand["hand.R"][0] @ (b["hand.R"][2] - b["hand.R"][1])
    p0 = stand["hand.R"][0] @ R.frame(b, "R")[2]
    if m.carry == "R":
        w0 = w0 + down * np.array((0.0, -0.03, -0.45))     # the hand slides down the stick, which stays planted
    else:
        knee = _at(m, "shin.R", mv)
        w0 = w0 * (1 - down) + (knee + (0.02, -0.02, 0.13)) * down
        d0 = d0 * (1 - down) + np.array((0.1, -0.8, -0.55)) * down
        p0 = p0 * (1 - down) + np.array((0.2, 0.1, -1.0)) * down
    aims["upperarm.R"], aims["forearm.R"] = _reach(m, "R", mv, w0, (-1.0, 0.5, -0.4))
    spins.update(R.hand(b, "R", "staff") if m.carry == "R" else R.between(b, "R", "rest", "cup", down))
    mv = _turned(m, "R", aims, twists, root, spins, d0, p0)

    # ---- the left hand
    V = lambda *a: np.array(a, float)
    spot = SPOT + (0, hy, 0)
    home = _at(m, "hand.L", stand)
    hips = mv["hips"]
    pouch = hips[0] @ pouch_at(m) + hips[1]
    wrist = _keys(t, [(0.0, home), (1.0, spot + (0.02, 0.07, 0.24)), (1.6, spot + (0.0, 0.06, 0.110)), (1.9, spot + (0.0, 0.06, 0.108)),
                      (2.8, spot + (-0.02, 0.11, 0.100)), (3.25, V(0.27, hy - 0.50, 0.40)), (3.7, V(0.14, hy - 0.52, 0.70)), (4.7, V(0.13, hy - 0.53, 0.72)),
                      (5.4, pouch + (0.05, -0.07, 0.11)), (5.75, pouch + (0.02, -0.035, 0.075)), (6.1, pouch + (0.07, -0.09, 0.10)), (6.9, home)])
    h0 = stand["hand.L"][0]
    along0, palm0 = unit(h0 @ (b["hand.L"][2] - b["hand.L"][1])), h0 @ R.frame(b, "L")[2]
    along = unit(_keys(t, [(0.0, along0), (1.0, V(-0.05, -0.55, -0.83)), (1.6, V(-0.05, -0.50, -0.87)), (2.8, V(-0.10, -0.60, -0.80)),
                           (3.3, V(-0.35, -0.90, -0.10)), (3.8, V(-0.60, -0.75, 0.10)), (4.7, V(-0.60, -0.75, 0.10)), (5.4, V(-0.55, -0.15, -0.80)), (6.1, V(-0.35, -0.25, -0.90)), (6.9, along0)]))
    palm = unit(_keys(t, [(0.0, palm0), (1.0, V(0, 0, -1)), (2.8, V(-0.15, 0, -1)), (3.3, V(-1, 0, -0.1)), (3.8, V(-0.1, 0.15, 1)), (4.7, V(-0.1, 0.15, 1)),
                          (5.4, V(-0.6, 0.75, -0.2)), (6.1, V(-0.7, 0.6, 0)), (6.9, palm0)]))
    aims["upperarm.L"], aims["forearm.L"] = _reach(m, "L", mv, wrist, (1.0, 0.45, -0.25))
    if t < 1.2:
        left = R.between(b, "L", "rest", "open", t / 1.0)
    elif t < 1.9:
        left = R.between(b, "L", "open", "rake", (t - 1.3) / 0.6)
    elif t < 4.0:
        left = R.between(b, "L", "rake", "handful", (t - 1.9) / 1.1)       # little finger first
    elif t < 5.45:
        left = R.between(b, "L", "handful", "cup", 0.75 * ramp(t, 3.6, 4.3) * (1 - ramp(t, 4.8, 5.3)))
    elif t < 6.1:
        left = R.between(b, "L", "handful", "open", (t - 5.45) / 0.5)
    else:
        left = R.between(b, "L", "open", "rest", (t - 6.1) / 0.8)
    spins.update(left)
    return _turned(m, "L", aims, twists, root, spins, along, palm)


# ------------------------------------------------------------------ ember ---
_rng = np.random.default_rng(7)
PATCH = np.c_[_rng.normal(0, 0.045, (1100, 2)), np.zeros(1100)]
HEAP = _rng.normal(0, 1, (900, 3))
FALL = np.c_[np.sort(_rng.uniform(2.55, 5.2, 900)), _rng.normal(0, 1, (900, 3))]
SIZE = _rng.uniform(0.0022, 0.0046, 1100)


def palm_point(m, mv):
    along, across, palm = R.frame(m.b, "L")
    k = m.n.k
    p = m.b["socket.L"][1] - palm * 0.020 * k + along * 0.004
    return mv["hand.L"][0] @ p + mv["hand.L"][1], mv["hand.L"][0] @ np.stack([along, across, palm], 1)


def _path(m):
    if not hasattr(m, "_palm"):
        m._times = np.linspace(2.4, 5.4, 61)
        m._palm = [palm_point(m, pose(m, x)) for x in m._times]
    return m._times, m._palm


def grains(m, t):
    t = t % LONG
    hy = m.b["hips"][1][1]
    spot = SPOT + (0, hy - 0.04, 0)
    taken = ramp(t, 2.6, 3.3)
    patch = spot + PATCH + (0, 0, 0.002)
    patch = patch[~((np.linalg.norm(PATCH[:, :2], axis=1) < 0.04) & (np.arange(len(PATCH)) % 5 < 5 * taken))]
    pts, size = [patch], [SIZE[: len(patch)]]
    if 2.2 < t < 5.7:
        c, F = palm_point(m, pose(m, t))
        heap = np.clip(HEAP, -1.6, 1.6) * (0.019, 0.017, 0.006) + (0, 0, -0.004)
        keep = int(len(HEAP) * ramp(t, 2.2, 2.9) * (1 - 0.35 * ramp(t, 3.3, 5.2)) * (1 - ramp(t, 5.4, 5.7)))
        pts.append(c + heap[:keep] @ F.T)
        size.append(SIZE[:keep] * 1.1)
    times, path = _path(m)
    born, jit = FALL[:, 0], FALL[:, 1:]
    live = born < t
    if live.any():
        i = np.clip(np.searchsorted(times, born[live]), 0, len(times) - 1)
        start = np.array([path[j][0] + path[j][1] @ (0.012 * e[0], 0.030 * np.sign(e[1]) + 0.006 * e[1], -0.012) for j, e in zip(i, jit[live])])
        age = t - born[live]
        z = start[:, 2] - 2.2 * age ** 2                     # slowed by the air: they are fine
        floor = 0.002 + 0.004 * np.abs(jit[live, 2])
        spread = np.minimum(age, 0.45)[:, None] * jit[live][:, :2] * 0.035
        pts.append(np.c_[start[:, :2] + spread, np.maximum(z, floor)])
        size.append(SIZE[: int(live.sum())] * 0.85)
    return np.concatenate(pts), np.concatenate(size)
