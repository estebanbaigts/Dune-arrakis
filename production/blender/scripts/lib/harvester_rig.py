"""Skeleton of the harvester. Every bone points backwards, so that its axes are those of the machine: x left, y back, z up. A posture gives, for each
bone, where it carries what is fixed to it: a matrix in the axes of the machine at rest. The hull rides level on six legs; each leg finds the
ankle of its own pair of tracks, wherever the sand puts it."""
from __future__ import annotations

from functools import lru_cache

import bpy
import numpy as np
from mathutils import Matrix, Vector

import harvester_head as D
import harvester_hull as U
import harvester_plan as P
import harvester_shell as H
import harvester_tracks as T
from parts import unit

SIDES = {"L": 1, "R": -1}
LEG = ("coxa", "thigh", "shin", "lift", "liftrod", "knee", "kneerod")
FLIP = np.diag([-1.0, 1.0, 1.0, 1.0])
JAW = np.array(P.MANDIBLE[0])
NECK = np.array([*P.FUNNEL, 1.45])
WORK = dict(jaw_down=2.3)                                              # degrees: the points of the mandibles come down to the crust


# ------------------------------------------------------------------------- small geometry, 4 by 4
def shift(v):
    m = np.eye(4)
    m[:3, 3] = v
    return m


def turn(axis, angle, about=(0, 0, 0)):
    """angle: radians."""
    k, a = unit(axis), float(angle)
    K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]])
    m = np.eye(4)
    m[:3, :3] = np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K
    return shift(about) @ m @ shift(-np.asarray(about, float))


def go(m, p):
    return m[:3, :3] @ np.asarray(p, float) + m[:3, 3]


def lean(a, b):
    """The smallest turn that brings direction a onto b."""
    a, b = unit(a), unit(b)
    c = np.cross(a, b)
    n = float(np.linalg.norm(c))
    return np.eye(4) if n < 1e-9 else turn(c, np.arctan2(n, a @ b))


def aim(a, b, a1, b1):
    """Two pieces of a ram whose pins go from a, b to a1, b1: (the body, on a; the rod, on b)."""
    r = lean(np.subtract(b, a), np.subtract(b1, a1))
    return shift(a1) @ r @ shift(-np.asarray(a, float)), shift(b1) @ r @ shift(-np.asarray(b, float))


def mirrored(m):
    return FLIP @ m @ FLIP


# ------------------------------------------------------------------------- the bones
@lru_cache(None)
def snout_rings():
    """Middle of every ring of the snout, its way, and how much it follows the funnel."""
    p, t, _ = D.snout_line(P.RINGS * 8 + 1)
    i = np.arange(P.RINGS) * 8 + 4
    k = (i / (len(p) - 1)) / 0.97
    k = np.clip(k, 0, 1)
    return p[i], t[i], k * k * (3 - 2 * k)


def bones():
    """name -> (parent, head, tail or None)."""
    b = {"root": (None, np.zeros(3), None), "body": ("root", np.array([0, 0, 2.4]), None)}
    for i, q in enumerate(snout_rings()[0]):
        b[f"snout_{i}"] = ("body", q, None)
    b["funnel"], b["crown"] = ("root", NECK, None), ("funnel", np.array([*P.FUNNEL, 0.1]), None)
    for s, m in SIDES.items():
        k = np.array([m, 1, 1])
        for w, (q, _) in H.STAY.items():
            b[f"stay_{w}_{s}"] = ("body", H.STAY_TOP * k, H.STAY_TOP * k + unit(np.array(q) - H.STAY_TOP) * k * 0.4)
        b[f"jaw_{s}"] = ("body", JAW * k, None)
        b[f"jawram_{s}"], b[f"jawrod_{s}"] = ("body", D.JAW_RAM[0] * k, None), ("body", D.JAW_RAM[1] * k, None)
        for w in P.LEGS:
            f, th, sh = T.limbs(w)
            R = {n: (a_, b_) for n, a_, b_, _, _ in T.rams(w)}
            mid = lambda n, i: (R[n + "a"][i] + R[n + "b"][i]) / 2
            for n, q in (("coxa", f["king"] + (0, 0, 2.02)), ("thigh", f["hip"]), ("shin", f["knee"]), ("lift", mid("lift", 0)), ("liftrod", mid("lift", 1)), ("knee", mid("knee", 0)), ("kneerod", mid("knee", 1))):
                b[f"{n}_{w}_{s}"] = ("body", q * k, None)
            b[f"unit_{w}_{s}"] = ("root", T.unit_at(w) * k, None)
    return b


def build(collection, root, name="RIG_Harvester"):
    arm = bpy.data.armatures.new(name)
    ob = bpy.data.objects.new(name, arm)
    collection.objects.link(ob)
    ob.parent = root
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    for n, (parent, head, tail) in bones().items():
        e = arm.edit_bones.new(n)
        e.head, e.tail, e.roll = Vector(head), Vector(head + (0, 0.30, 0) if tail is None else tail), 0.0
        if parent:
            e.parent = arm.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    arm.display_type = "STICK"
    ob.show_in_front = True
    for p in ob.pose.bones:
        p.rotation_mode = "QUATERNION"
    for k, d in (("run", "metres: how far it has come"), ("cut", "metres: how far the chains of the mandibles have run"), ("fan", "turns of the fans of the tail"), ("turret_L", "degrees"), ("turret_R", "degrees"), ("alarm", "0..1: the beacons")):
        ob[k] = 0.0
        ob.id_properties_ui(k).update(description=d)
    return ob


def fix(ob, rig, bone):
    """Attaches a rigid piece to a bone; the piece keeps the place it has on the machine."""
    b = rig.data.bones[bone]
    ob.parent, ob.parent_type, ob.parent_bone = rig, "BONE", bone
    ob.matrix_parent_inverse = (b.matrix_local @ Matrix.Translation((0, b.length, 0))).inverted()


def skin(ob, rig, weights):
    """weights: bone -> weight of every point."""
    for name, w in weights.items():
        q = np.round(np.asarray(w) * 64).astype(int)
        if not q.any():
            continue
        g = ob.vertex_groups.new(name=name)
        for v in np.unique(q):
            if v:
                g.add(np.where(q == v)[0].tolist(), v / 64, "REPLACE")
    ob.parent = rig
    m = ob.modifiers.new("Rig", "ARMATURE")
    m.object = rig


def snout_weights(bend):
    a = np.floor(bend).astype(int)
    f = bend - a
    return {f"snout_{i}": np.where(a == i, 1 - f, 0) + np.where(a == i - 1, f, 0) for i in range(P.RINGS)}


def hose_weights(which, v, side):
    """The hoses of a leg go from the coxa to the thigh, then to the shin."""
    f, th, sh = T.limbs(which)
    r = (v - f["king"]) @ f["out"]
    z = v[:, 2]
    a = np.clip((r - 0.50) / 0.55, 0, 1)                               # on the thigh from here on
    knee = np.array([(f["knee"] - f["king"]) @ f["out"], f["knee"][2]])
    along = lambda l: ((v - l.a) @ l.x) / l.L
    b = np.clip((along(sh) + 0.10) / 0.30, 0, 1) * (np.abs((v - sh.a) @ sh.u) < 0.75) * (r > knee[0] - 0.75)
    a, b = (k * k * (3 - 2 * k) for k in (a, b))
    b = b * (a > 0.5)
    return {f"coxa_{which}_{side}": (1 - a), f"thigh_{which}_{side}": a * (1 - b), f"shin_{which}_{side}": a * b}


# ------------------------------------------------------------------------- postures
def solve(which, body, track):
    """A left leg between the hull and its tracks. body, track: what moves them. Returns the matrices of its bones."""
    f, th, sh = T.limbs(which)
    at = np.linalg.inv(body)
    k, n = f["king"], f["pin"]
    a = go(at, go(track, f["ankle"]))                                  # the ankle, as the hull sees it
    d = a - k
    yaw = float(np.arctan2(f["out"][0] * d[1] - f["out"][1] * d[0], f["out"] @ d))
    C = turn((0, 0, 1), yaw, k)
    q = go(np.linalg.inv(C), a)                                        # in the plane of the leg at rest
    v = q - f["hip"]
    L, l1, l2 = float(np.linalg.norm(v)), th.L, sh.L
    L = min(L, (l1 + l2) * 0.9999)
    bend = float(np.arccos(np.clip((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1)))
    up = np.cross(n, unit(v))
    up = up * np.sign(up @ (f["knee"] - f["hip"]))
    knee = f["hip"] + unit(v) * l1 * np.cos(bend) + up * l1 * np.sin(bend)
    signed = lambda x, y: float(np.arctan2(n @ np.cross(x, y), x @ y))
    M1 = turn(n, signed(f["knee"] - f["hip"], knee - f["hip"]), f["hip"])
    M2 = shift(knee) @ turn(n, signed(f["ankle"] - f["knee"], q - knee)) @ shift(-f["knee"])
    out = {"coxa": C, "thigh": C @ M1, "shin": C @ M2}
    R = {m: (a_, b_) for m, a_, b_, _, _ in T.rams(which)}
    for m, A, B in (("lift", np.eye(4), M1), ("knee", M1, M2)):
        a0, b0 = ((R[m + "a"][i] + R[m + "b"][i]) / 2 for i in (0, 1))
        body_, rod = aim(a0, b0, go(A, a0), go(B, b0))
        out[m], out[m + "rod"] = C @ body_, C @ rod
    return {m: body @ q_ for m, q_ in out.items()}


def posture(state):
    """state, all of it optional: body (x, y, z, pitch, roll, yaw: units and degrees), funnel (x, y, z: units, from its place at rest), crown (degrees),
    jaw_L, jaw_R (degrees, + open), jaw_down (degrees; also jaw_down_L...), unit_fore_L... (z in units, pitch and roll in degrees)."""
    x, y, z, pitch, roll, yaw = state.get("body", (0.0,) * 6)
    c = np.array([0, 0, 2.4])
    B = shift((x, y, z)) @ turn((0, 0, 1), np.radians(yaw), c) @ turn((0, 1, 0), np.radians(roll), c) @ turn((1, 0, 0), np.radians(pitch), c)
    out = {"root": np.eye(4), "body": B}
    F = shift(state.get("funnel", (0, 0, 0)))
    out["funnel"], out["crown"] = F, F @ turn((0, 0, 1), np.radians(state.get("crown", 0.0)), (*P.FUNNEL, 0))
    p, t, w = snout_rings()
    line, _, _ = D.snout_line(P.RINGS * 8 + 1)
    k = np.clip(np.arange(len(line)) / (len(line) - 1) / 0.97, 0, 1)
    k = (k * k * (3 - 2 * k))[:, None]
    moved = (line @ B[:3, :3].T + B[:3, 3]) * (1 - k) + (line + F[:3, 3]) * k
    way = unit(np.gradient(moved, axis=0))
    for i in range(P.RINGS):
        j = i * 8 + 4
        base = B @ shift(p[i])
        r = lean(B[:3, :3] @ t[i], way[j])
        m = np.eye(4)
        m[:3, :3] = r[:3, :3] @ B[:3, :3]
        out[f"snout_{i}"] = shift(moved[j]) @ m @ shift(-p[i])
    ring = int(np.argmin(np.linalg.norm(p - np.array(H.STAY["snout"][0]) * (0, 1, 1), axis=1)))
    for s, m in SIDES.items():
        k3, S = np.array([m, 1, 1]), (lambda q: mirrored(q)) if m < 0 else (lambda q: q)
        for w_, (q, _) in H.STAY.items():
            a, b = H.STAY_TOP * k3, np.array(q) * k3
            a1, b1 = go(B, a), go(out[f"snout_{ring}"] if w_ == "snout" else F, b)
            d0, d1 = b - a, b1 - a1
            e, f = unit(d0), np.linalg.norm(d1) / np.linalg.norm(d0)
            grow = np.eye(4)
            grow[:3, :3] += (f - 1) * np.outer(e, e)
            out[f"stay_{w_}_{s}"] = shift(a1) @ lean(d0, d1) @ grow @ shift(-a)
        body = S(B)
        down = state.get(f"jaw_down_{s}", state.get("jaw_down", 0.0))
        J = turn((0, 0, 1), np.radians(-state.get(f"jaw_{s}", 0.0)), JAW) @ turn((1, 0, 0), np.radians(down), JAW)
        a, b = D.JAW_RAM
        r0, r1 = aim(a, b, a, go(J, b))
        for n, q in (("jaw", J), ("jawram", r0), ("jawrod", r1)):
            out[f"{n}_{s}"] = S(body @ q)
        for w_ in P.LEGS:
            dz, tip, bank = state.get(f"unit_{w_}_{s}", (0.0, 0.0, 0.0))
            o = T.unit_at(w_)
            track = shift((0, 0, dz)) @ turn((0, 1, 0), np.radians(bank * m), o) @ turn((1, 0, 0), np.radians(tip), o)
            out[f"unit_{w_}_{s}"] = S(track)
            for n, q in solve(w_, body, track).items():
                out[f"{n}_{w_}_{s}"] = S(q)
    return out


def pose(rig, state, key=None):
    """Sets a state; key: also records it at that frame."""
    M, B = posture(state), rig.data.bones
    for n, m in M.items():
        if n == "root":
            continue
        b, p = B[n], rig.pose.bones[n]
        L = b.matrix_local
        up = Matrix(M[b.parent.name].tolist()) if b.parent else Matrix.Identity(4)
        loc, rot, size = (L.inverted() @ up.inverted() @ Matrix(m.tolist()) @ L).decompose()
        rot.make_compatible(p.rotation_quaternion)
        p.location, p.rotation_quaternion = loc, rot
        if n.startswith("stay"):
            p.scale = size
        if key is not None:
            p.keyframe_insert("location", frame=key, group=n)
            p.keyframe_insert("rotation_quaternion", frame=key, group=n)
            if n.startswith("stay"):
                p.keyframe_insert("scale", frame=key, group=n)
    for k in ("run", "cut", "fan", "turret_L", "turret_R", "alarm"):
        if k in state:
            rig[k] = float(state[k])
            if key is not None:
                rig.keyframe_insert(f'["{k}"]', frame=key)
    rig.update_tag()


# ------------------------------------------------------------------------- what runs by itself
def follow(ob, path, index, rig, key, expression):
    """A number of the rig drives a value. k: that number."""
    c = (ob.driver_add(path, index) if index is not None else ob.driver_add(path)).driver
    v = c.variables.new()
    v.name = "k"
    v.targets[0].id = rig
    v.targets[0].data_path = f'["{key}"]'
    c.type, c.expression = "SCRIPTED", expression
    return c


def looped(ob, shapes, rig, key, pitch):
    """A belt: every link goes to the place of the next one, then starts again. shapes: the points at 1/2 and at 1 of that way; pitch: in metres."""
    me = ob.data
    ob.shape_key_add(name="Basis", from_mix=False)
    for i, v in enumerate(shapes):
        b = ob.shape_key_add(name=f"Run_{i + 1}", from_mix=False)
        b.data.foreach_set("co", np.asarray(v, np.float32).ravel())
        b.value = 0.0
    keys = me.shape_keys
    x = f"(k/{pitch:.6f}-floor(k/{pitch:.6f}))"
    follow(keys, 'key_blocks["Run_1"].value', None, rig, key, f"1-abs(2*{x}-1)")
    follow(keys, 'key_blocks["Run_2"].value', None, rig, key, f"max(0,2*{x}-1)")
