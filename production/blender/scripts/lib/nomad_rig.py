"""The whole skeleton of a nomad, the weights of their skin, and their hands.

    bones = skeleton(human)                        {name: (parent, head, tail)}, parents first; the 52 bones of human.py and those below
    names, W = weights(human, bones)               four bones at most for each point of the skin
    spins = hand(bones, "L", "cup")                a hand held like that, to give to turns()
    spins = between(bones, "L", "open", "handful", t)   on the way from one to the other: the fingers leave one after the other, the little one first
    moves = turns(bones, aims, twists, root, spins)     human.turns, then the bones that follow others

Added bones:
    fingers1 fingers2 thumb1 (.L .R)   empty, the parents of the separate fingers: what the game turns today
    elbow knee (.L .R)                 half way of the joint
    wristtwist (.L .R)                 in the middle of the forearm, takes half the turn of the hand
    pauldron (.L .R)                   at the shoulder, takes half the turn of the arm: for what is hard and lies on it
    socket (.L .R)                     in the hollow of each palm, its tail along a stick that is held: where to hang a staff or a weapon
    held                               what is held today

Metres, z up, facing -y, their left is +x."""
from __future__ import annotations

import numpy as np

import human as H

FINGERS = {1: "thumb", 2: "index", 3: "middle", 4: "ring", 5: "little"}
# bone: (the bone it follows, how much of its turn from its parent)
FOLLOW = {f"{n}.{s}": (f"{of}.{s}", 0.5) for s in H.SIDES for n, of in (("elbow", "forearm"), ("knee", "shin"), ("pauldron", "upperarm"))}
TWIST = {f"wristtwist.{s}": (f"hand.{s}", 0.5) for s in H.SIDES}


def unit(v):
    return v / np.linalg.norm(v)


def frame(bones, s):
    """A hand at rest: along it, across it from the index to the little finger, and out of its palm."""
    wrist, along = bones[f"hand.{s}"][1], unit(bones[f"hand.{s}"][2] - bones[f"hand.{s}"][1])
    across = bones[f"finger51.{s}"][1] - bones[f"finger21.{s}"][1]
    across = unit(across - along * (across @ along))
    out = unit(np.cross(along, across))
    if (bones[f"finger13.{s}"][2] - wrist) @ out < 0:                                   # the thumb rests on the side of the palm
        out = -out
    return along, across, out


def skeleton(h):
    old, out = h.bones, {}
    k = h.size / 1.80
    for n, (parent, head, tail) in old.items():
        if n.startswith("finger"):
            f, i, s = n[6], n[7], n[-1]
            if i == "1":
                parent = f"thumb1.{s}" if f == "1" else f"fingers1.{s}"
            out[n] = (parent, head, tail)
            continue
        out[n] = (parent, head, tail)
        if n.startswith("hand."):
            s = n[-1]
            along, across, palm = frame(old, s)
            first, thumb = old[f"finger31.{s}"], old[f"finger11.{s}"]
            out[f"fingers1.{s}"] = (n, first[1], first[2])
            out[f"fingers2.{s}"] = (f"fingers1.{s}", first[2], old[f"finger32.{s}"][2])
            out[f"thumb1.{s}"] = (n, thumb[1], thumb[2])
            hollow = head + 0.80 * (first[1] - head) + palm * 0.039 * k
            out[f"socket.{s}"] = (n, hollow, hollow - across * 0.08 * k)
        if n.startswith("upperarm."):
            out[f"pauldron.{n[-1]}"] = (parent, head, head + 0.35 * (tail - head))
        if n.startswith("forearm."):
            s = n[-1]
            out[f"elbow.{s}"] = (f"upperarm.{s}", head, head + 0.2 * (tail - head))
            out[f"wristtwist.{s}"] = (n, head + 0.5 * (tail - head), tail)
        if n.startswith("shin."):
            out[f"knee.{n[-1]}"] = (f"thigh.{n[-1]}", head, head + 0.15 * (tail - head))
    out["held"] = (None, old["hand.R"][1], old["hand.R"][1] + (0, 0, 0.1))
    return out


def _slerp_turn(R, much):
    """The same turn, but only `much` of it."""
    a = np.arccos(np.clip((np.trace(R) - 1) / 2, -1, 1))
    if a < 1e-6:
        return np.eye(3)
    axis = np.array([R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]])
    return H.about(axis, a * much)


def turns(bones, aims, twists=None, root=None, spins=None):
    """human.turns, then the helpers go their share of the way."""
    out = H.turns(bones, aims, twists, root, spins)
    for n, (of, much) in FOLLOW.items():
        parent, head, _ = bones[n]
        Rp, tp = out[parent]
        R = Rp @ _slerp_turn(Rp.T @ out[of][0], much)
        if n.startswith("pauldron"):
            Ra, ta = out[of]
            at = Ra @ head + ta
        else:
            at = Rp @ head + tp
        out[n] = (R, at - R @ head)
    for n, (of, much) in TWIST.items():
        parent, head, _ = bones[n]
        Rp, tp = out[parent]
        axis = unit(bones[parent][2] - bones[parent][1])
        local = Rp.T @ out[of][0]
        # the part of the turn of the hand that is about the forearm
        v = np.array([local[2, 1] - local[1, 2], local[0, 2] - local[2, 0], local[1, 0] - local[0, 1]])
        q = np.array([1 + np.trace(local), *v])
        angle = 2 * np.arctan2(q[1:] @ axis, q[0]) if np.linalg.norm(q) > 1e-6 else np.pi
        R = Rp @ H.about(axis, angle * much)
        out[n] = (R, Rp @ head + tp - R @ head)
    return out


def weights(h, bones):
    """The heat weights of the 52 bones, then shared with the helpers."""
    names52, W = H.weigh(h.points, h.quads, h.bones)
    names = list(bones)
    out = np.zeros((len(h.points), len(names)))
    for i, n in enumerate(names52):
        out[:, names.index(n)] = W[:, i]
    return names, shared(h.points, out, bones, h.size / 1.80)


def shared(p, out, bones, k):
    """Weights of the 52 bones, laid out in the columns of `bones`: the helpers take their share; four bones at most."""
    names = list(bones)
    col = names.index

    def along(n):
        _, a, b = bones[n]
        return (p - a) @ (b - a) / ((b - a) @ (b - a)), np.linalg.norm(b - a)

    ramp = lambda x: (lambda t: t * t * (3 - 2 * t))(np.clip(x, 0, 1))
    for s in H.SIDES:
        t, _ = along(f"forearm.{s}")
        move = out[:, col(f"forearm.{s}")] * ramp((t - 0.20) / 0.55)
        out[:, col(f"forearm.{s}")] -= move
        out[:, col(f"wristtwist.{s}")] += move
        for helper, a, b, wide in ((f"elbow.{s}", f"upperarm.{s}", f"forearm.{s}", 0.045), (f"knee.{s}", f"thigh.{s}", f"shin.{s}", 0.065)):
            t, long = along(b)
            near = np.exp(-(t * long / (wide * k)) ** 2) * 0.7
            for n in (a, b):
                move = out[:, col(n)] * near
                out[:, col(n)] -= move
                out[:, col(helper)] += move
    keep = np.sort(out, 1)[:, -4][:, None]
    out = np.where(out >= np.maximum(keep, 1e-6), out, 0)
    return out / out.sum(1, keepdims=True)


# ------------------------------------------------------------------ hands ---
# index, middle, ring, little: (bend of the three joints, degrees; away from the middle finger)
# thumb: (towards the little finger, out of the palm, turned on itself, bend of the two last joints)
_ = lambda a, b, c, s=0: (a, b, c, s)
POSES = dict(
    rest=([_(14, 20, 10), _(18, 26, 14), _(22, 32, 18), _(26, 36, 20)], (4, 0, 0, 8, 10)),
    open=([_(-2, 2, 0, 9), _(-2, 2, 0, 1), _(-2, 3, 0, 7), _(-2, 4, 0, 15)], (-16, -4, 0, -4, -2)),
    rake=([_(16, 38, 30, 10), _(20, 42, 32, 1), _(22, 40, 30, 8), _(24, 38, 28, 16)], (-10, -12, 37, 26, 34)),
    cup=([_(30, 22, 16, -2), _(32, 22, 16, 0), _(34, 24, 16, -2), _(36, 26, 18, -4)], (2, -9, 24, 15, 23)),
    handful=([_(58, 70, 40, 0), _(64, 76, 42, 0), _(68, 80, 44, -1), _(70, 82, 46, -2)], (-11, -35, -17, 60, 80)),
    staff=([_(30, 105, 65, 0), _(46, 57, 35, 0), _(41, 51, 32, 0), _(90, 105, 65, 0)], (11, 13, -20, 3, 60)),
    rope=([_(58, 62, 38, 0), _(57, 74, 46, 0), _(50, 70, 43, 0), _(30, 57, 36, 0)], (11, -5, -20, 0, 55)),
    fist=([_(82, 100, 66, 0), _(86, 104, 68, 0), _(88, 104, 68, 0), _(90, 104, 66, 0)], (20, -17, -20, 49, 69)),
    point=([_(2, 4, 2, 2), _(84, 102, 66, 0), _(88, 104, 68, 0), _(90, 104, 66, 0)], (18, -35, -20, 49, 80)),
    trigger=([_(16, 52, 34, 3), _(62, 82, 44, 0), _(68, 86, 46, 0), _(72, 88, 46, 0)], (45, -35, -20, 3, 70)),
)
# when each finger leaves and arrives, as they close
WHEN = {5: (0.00, 0.70), 4: (0.08, 0.78), 3: (0.16, 0.86), 2: (0.24, 0.94), 1: (0.30, 1.00)}


def _local(bones, s, pose):
    along, across, palm = frame(bones, s)
    fingers, thumb = pose
    out = {}
    d_of = lambda n: unit(bones[n][2] - bones[n][1])
    middle = d_of(f"finger31.{s}")
    for f, (a, b, c, spread) in zip(range(2, 6), fingers):
        d = d_of(f"finger{f}1.{s}")
        flex = unit(np.cross(d, palm))
        sign = -1 if f > 3 else 1                                                       # away from the middle: to the index side or to the other
        side = np.cross(palm, d)
        if side @ (-across * sign) < 0:
            sign = -sign
        # at rest they are already apart: a spread of 0 keeps that, a closed hand brings them together
        out[f"finger{f}1.{s}"] = (flex, a, palm, spread * sign)
        for k, deg in ((2, b), (3, c)):
            out[f"finger{f}{k}.{s}"] = (flex, deg, None, 0)
    toward, away, roll, b, c = thumb
    d = d_of(f"finger11.{s}")
    pinky = unit(across - d * (across @ d))
    lift = unit(palm - d * (palm @ d))
    R = H.about(np.cross(d, pinky), np.radians(toward)) @ H.about(np.cross(d, lift), np.radians(away))
    R = H.about(R @ d, np.radians(roll if s == "L" else -roll) * -1) @ R
    out[f"finger11.{s}"] = R
    pad = unit(pinky + 0.6 * lift)
    for k, deg in ((2, b), (3, c)):
        n = f"finger1{k}.{s}"
        out[n] = (unit(np.cross(d_of(n), pad)), deg, None, 0)
    return out


def _turn(q):
    if isinstance(q, np.ndarray):
        return q
    flex, deg, up, spread = q
    R = H.about(flex, np.radians(deg))
    if up is not None and abs(spread) > 1e-3:
        R = H.about(up, np.radians(spread)) @ R
    return R


def hand(bones, side, pose):
    return {n: _turn(q) for n, q in _local(bones, side, POSES[pose] if isinstance(pose, str) else pose).items()}


def between(bones, side, a, b, t):
    """From one pose to another, t 0..1, the fingers one after the other."""
    A, B = POSES[a], POSES[b]
    ease = lambda f: (lambda x: x * x * (3 - 2 * x))(np.clip((t - WHEN[f][0]) / (WHEN[f][1] - WHEN[f][0]), 0, 1))
    mix = lambda p, q, w: tuple(np.add(p, np.multiply(np.subtract(q, p), w)))
    return hand(bones, side, ([mix(A[0][i], B[0][i], ease(i + 2)) for i in range(4)], mix(A[1], B[1], ease(1))))


# ------------------------------------------------------------------ names ---
def standard(bones):
    """The names of VRM, so that ready-made movements can be laid on them."""
    out = dict(hips="hips", spine="spine1", chest="spine2", upperChest="chest", neck="neck", head="head")
    for s, side in (("L", "left"), ("R", "right")):
        for a, b in (("Shoulder", "clavicle"), ("UpperArm", "upperarm"), ("LowerArm", "forearm"), ("Hand", "hand"), ("UpperLeg", "thigh"), ("LowerLeg", "shin"), ("Foot", "foot"), ("Toes", "toe")):
            out[side + a] = f"{b}.{s}"
        for f, name in FINGERS.items():
            parts = ("Metacarpal", "Proximal", "Distal") if f == 1 else ("Proximal", "Intermediate", "Distal")
            for k, part in enumerate(parts, 1):
                out[side + name.capitalize() + part] = f"finger{f}{k}.{s}"
    assert set(out.values()) <= set(bones)
    return out
