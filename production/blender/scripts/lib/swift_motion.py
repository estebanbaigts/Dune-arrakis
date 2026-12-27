"""How the martinet moves.

    beat(phase, ...)          the pose of a wing at a moment of its stroke (0: the top)
    blend(a, b, k)            between two poses
    Craft(collection, fire)   the thing itself: play(before, after) gives it the poses of the two ends of an open shutter"""
from __future__ import annotations

import math

import bpy
import numpy as np
from mathutils import Matrix, Vector

import swift_matter
import swift_shape as W

OPEN, SHUT = 0.80, 1.20                                                               # the shutter, around frame 1


def ease(t, a=0.0, b=1.0):
    k = min(max((t - a) / (b - a), 0.0), 1.0)
    return k * k * k * (k * (6 * k - 15) + 10)


def legs(name):
    return W.LEGS[name] if isinstance(name, str) else name


def blend(a, b, k):
    out = {}
    for key in a:
        if key == "legs":
            out[key] = tuple((1 - k) * p + k * q for p, q in zip(legs(a[key]), legs(b[key])))
        else:
            out[key] = tuple((1 - k) * p + k * q for p, q in zip(a[key], b[key])) if isinstance(a[key], tuple) else (1 - k) * a[key] + k * b[key]
    return out


def beat(phase, reach=1.0, base=W.FLIGHT, high=10.0):
    """A stroke of the wing. The arm leads, the forearm follows, the hand last; going down the wing is wide, its blades shut and bent up by the
    load; going up it folds at the wrist and its blades open to let the air through."""
    c = lambda lag: math.cos(math.tau * (phase - lag))
    down = max(math.sin(math.tau * (phase - 0.03)), 0.0) ** 0.8                           # the load
    up = max(-math.sin(math.tau * (phase - 0.05)), 0.0) ** 1.2                            # the way back
    p = dict(base)
    p["arm"] = (base["arm"][0] + reach * (-5 * down + 9 * up), high + reach * 30 * c(0.0))
    p["fore"] = (base["fore"][0] + reach * (-4 * down - 10 * up), 0.7 * high + reach * 32 * c(0.075))
    p["hand"] = (base["hand"][0] + reach * (-9 * down + 24 * up), 0.3 * high + reach * 34 * c(0.15))
    p["fan"] = (base["fan"][0] + reach * (-5 * down + 20 * up), base["fan"][1] + reach * 3 * up)
    p["rise"] = base["rise"] + reach * (0.055 * down - 0.045 * up)
    p["roll"] = base["roll"] + reach * (-4 * down + 26 * up)
    return p


class Craft:
    """Built once at rest (its paint and its dust are placed there), then bent."""

    PARTS = dict(wing=(W.wing, ("arm", "fore", "hand")), leg=(W.leg, ("leg",)), tail=(W.tail, ("tail",)))

    def __init__(self, collection, fire=1.0):
        self.mats = swift_matter.materials(1.0)
        self.root = bpy.data.objects.new("MARTINET", None)
        collection.objects.link(self.root)
        self.obs = W.build(W.FLIGHT).objects(collection, self.mats, self.root)
        self.power = {k: self.mats[k].node_tree.nodes["Power"].outputs[0] for k in ("ember", "coal", "gaze", "lamp")}
        self.full = {k: v.default_value * fire for k, v in self.power.items()}
        self.last = {}
        for name, side in (("fan", 1), ("fan_R", -1)):                                    # each turns about its own hub
            c = W.FAN * (side, 1, 1)
            self.obs[name].data.transform(Matrix.Translation(-Vector(c)))
            self.obs[name].location = c
        lamp = bpy.data.lights.new("cabin", "POINT")
        lamp.color, lamp.shadow_soft_size = (1.0, 0.52, 0.22), 0.12
        self.cabin = bpy.data.objects.new("cabin", lamp)
        self.cabin.parent, self.cabin.location = self.root, (0.0, 1.72 - W.CG, 0.12)
        collection.objects.link(self.cabin)

    def glow(self, cabin=60.0, **k):
        for name, out in self.power.items():
            out.default_value = self.full[name] * k.get(name, 1.0)
        self.cabin.data.energy = cabin

    def _shape(self, kind, side, pose):
        """The points of one group of parts, in the order in which `objects` has laid them."""
        make, parts = self.PARTS[kind]
        st = make(pose)
        return {f"{p}_{side}": np.concatenate([V for key, heap in st.heaps.items() if key[0] == p for V, *_ in heap]) * ((-1 if side == "R" else 1), 1, 1) for p in parts}

    def play(self, before, after):
        """before, after: dict(L=pose, R=pose, root=Matrix, fan=radians)."""
        for side in "LR":
            for kind, keys in (("wing", ("arm", "fore", "hand", "fan", "rise", "roll")), ("leg", ("legs",)), ("tail", ("tail",))):
                a, b = (tuple(x[side][k] for k in keys) for x in (before, after))
                if self.last.get((kind, side)) == (a, b):
                    continue
                self.last[kind, side] = (a, b)
                P = self._shape(kind, side, before[side])
                Q = P if a == b else self._shape(kind, side, after[side])
                for name in P:
                    self._bend(self.obs[name], P[name], Q[name])
        for name in ("fan", "fan_R"):
            keyed(self.obs[name], "rotation_euler", (0, before["fan"], 0), (0, after["fan"], 0))
        moved(self.root, before["root"], after["root"])

    @staticmethod
    def _bend(ob, P, Q):
        if len(P) != len(ob.data.vertices):
            raise ValueError(f"{ob.name}: {len(P)} points for {len(ob.data.vertices)}")
        if ob.data.shape_keys is None:
            ob.shape_key_add(name="open")
            ob.shape_key_add(name="shut")
        kb = ob.data.shape_keys.key_blocks
        for k, X in (("open", P), ("shut", Q)):
            kb[k].data.foreach_set("co", X.astype(np.float32).ravel())
        ob.data.vertices.foreach_set("co", P.astype(np.float32).ravel())
        keyed(kb["shut"], "value", 0.0, 1.0)
        ob.data.update()


def keyed(what, path, a, b):
    """From a to b while the shutter is open, straight."""
    for f, v in ((OPEN, a), (SHUT, b)):
        setattr(what, path, v)
        what.keyframe_insert(path, frame=f)
    act = what.id_data.animation_data.action
    for layer in act.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for fc in bag.fcurves:
                    fc.extrapolation = "LINEAR"
                    for kp in fc.keyframe_points:
                        kp.interpolation = "LINEAR"


def moved(ob, A, B):
    ob.rotation_mode = "QUATERNION"
    (pa, qa, _), (pb, qb, _) = A.decompose(), B.decompose()
    qb.make_compatible(qa)
    keyed(ob, "location", pa, pb)
    keyed(ob, "rotation_quaternion", qa, qb)
