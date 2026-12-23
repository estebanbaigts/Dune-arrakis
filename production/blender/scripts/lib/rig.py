"""Skeleton of the ornithopter. Every bone points backwards, so its axes are the craft's own:
x left, y back, z up. Angles are given for the left side and mirrored on the right."""
from __future__ import annotations

from functools import lru_cache

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

import leg_parts
import thopter_plan as P

SIDES = {"L": 1, "R": -1}


def at(q):
    return np.array([q[1], q[0] - P.CG, q[2]], float)


def bones():
    """name -> (parent, head)."""
    b = {"root": (None, np.zeros(3)), "body": ("root", np.zeros(3))}
    prev = "body"
    s = P.TAIL_FROM
    for i, L in enumerate(P.TAIL_LENGTHS):
        b[f"tail_{i + 1}"] = (prev, np.array([0, s - P.CG, float(P.tail_axis(s))]))
        prev = f"tail_{i + 1}"
        s += L
    for side, m in SIDES.items():
        k = np.array([m, 1, 1])
        for w, d in P.WINGS.items():
            h = at(d["hinge"])
            L = d["length"]
            n = f"{w}_{side}"
            c = h + (P.SHAFT[0], 0, P.SHAFT[1])
            b[f"crank_{n}"] = ("body", c * k)
            b[f"rod_{n}"] = (f"crank_{n}", (c + (P.CRANK, 0, 0)) * k)
            b[f"arm_{n}"] = ("body", h * k)
            b[f"fold_{n}"] = (f"arm_{n}", (h + (P.FOLD_AT, 0, 0)) * k)
            b[f"pitch_{n}"] = (f"fold_{n}", (h + (P.PITCH_AT, 0, 0)) * k)
            b[f"wing1_{n}"] = (f"pitch_{n}", (h + (P.ROOT * L, 0, 0)) * k)
            b[f"wing2_{n}"] = (f"wing1_{n}", (h + (P.NODUS * L, 0, 0)) * k)
            b[f"wing3_{n}"] = (f"wing2_{n}", (h + (0.76 * L, 0, 0)) * k)
        for l in P.LEGS:
            f = leg_of(l)
            j = f["joints"]
            n = f"{l}_{side}"
            for name, parent, head in (("coxa", "", f["base"]), ("femur", "coxa", j[0]), ("tibia", "femur", j[1]), ("shin", "tibia", j[2]), ("toe1", "shin", j[2]),
                                       ("toe2", "toe1", j[3]), ("toe3", "toe2", j[4]), ("claw", "toe3", j[5]), ("ram", "femur", f["ram_foot"]), ("piston", "tibia", f["horn_pin"])):
                b[f"{name}_{n}"] = (f"{parent}_{n}" if parent else "body", head * k)
    return b


@lru_cache(None)
def leg_of(which):
    """Joints, axes and ram ends of a left leg at rest."""
    return leg_parts.frame(which)


def ease(p, a, b):
    t = float(np.clip((p - a) / (b - a), 0, 1))
    return t * t * t * (t * (6 * t - 15) + 10)


def leg_state(which, p):
    """Angles of a leg on its way up, p = 0 standing .. 1 folded: the shin slides in first, the hip turns
    while the shin closes into the thigh, the toes shut over it last."""
    f = leg_of(which)
    A = f["angles"]
    g = lambda i: A[i] - A[i - 1]
    turn, lift, lift0, lift1 = P.FOLD[which]
    hang = 0.5 * (ease(p, 0.02, 0.22) - ease(p, 0.30, 0.62))            # off the ground the foot droops for a moment
    return dict(coxa=turn * ease(p, 0.12, 0.86), femur=lift * ease(p, lift0, lift1), tibia=(-P.CLOSE - g(1)) * ease(p, 0.20, 0.92),
                slide=(f["folded"] - f["lengths"][1]) * ease(p, 0.0, 0.48),
                toe1=(P.TUCK[0] - g(2)) * ease(p, 0.34, 0.97) - 34 * hang, toe2=(P.TUCK[1] - g(3)) * ease(p, 0.10, 0.62) - 22 * hang,
                toe3=(P.TUCK[2] - g(4)) * ease(p, 0.10, 0.62) - 16 * hang, claw=-14 * ease(p, 0.60, 0.97) - 20 * hang, spines=ease(p, 0.16, 0.52))


def turned(v, k, deg):
    a = np.radians(deg)
    return v * np.cos(a) + np.cross(k, v) * np.sin(a) + k * np.dot(k, v) * (1 - np.cos(a))


def leg_rotations(which, p):
    """Local turn of every bone of a left leg (axis, degrees), and how far its shin slides."""
    f, a = leg_of(which), leg_state(which, p)
    k = f["pin"]
    out = {"coxa": (f["turret"], a["coxa"])}
    for n in ("femur", "tibia", "toe1", "toe2", "toe3", "claw"):
        out[n] = (k, a[n])
    knee, foot, horn = f["joints"][1], f["ram_foot"], f["horn_pin"]
    d0, d1 = horn - foot, knee + turned(horn - knee, k, a["tibia"]) - foot
    aim = np.degrees(np.arctan2(np.dot(k, np.cross(d0, d1)), np.dot(d0, d1)))
    out["ram"], out["piston"] = (k, aim), (k, aim - a["tibia"])
    return out, f["e"][1] * a["slide"], a["spines"]


def build(collection, name="RIG_Ornithopter"):
    arm = bpy.data.armatures.new(name)
    ob = bpy.data.objects.new(name, arm)
    collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    for n, (parent, head) in bones().items():
        e = arm.edit_bones.new(n)
        e.head, e.tail, e.roll = Vector(head), Vector(head) + Vector((0, 0.30 if n != "root" else 1.0, 0)), 0.0
        if parent:
            e.parent = arm.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    arm.display_type = "STICK"
    ob.show_in_front = True
    for p in ob.pose.bones:
        p.rotation_mode = "QUATERNION"
    return ob


def fix(ob, rig, bone):
    """Attaches a rigid piece, modelled in place, to a bone."""
    b = rig.data.bones[bone]
    ob.parent, ob.parent_type, ob.parent_bone = rig, "BONE", bone
    ob.matrix_parent_inverse = (b.matrix_local @ Matrix.Translation((0, b.length, 0))).inverted()


def skin_wing(ob, rig, which, side, u):
    """Lets the wing bend: weights glide from one bone to the next along the span."""
    L = P.WINGS[which]["length"]
    n = f"{which}_{side}"
    x = np.asarray(u) / L
    names = [f"wing1_{n}", f"wing2_{n}", f"wing3_{n}"]
    a = np.clip((x - 0.36) / 0.26, 0, 1)
    b = np.clip((x - 0.62) / 0.28, 0, 1)
    a, b = a * a * (3 - 2 * a), b * b * (3 - 2 * b)
    W = np.stack([1 - a, a * (1 - b), b], 1)
    for k, name in enumerate(names):
        g = ob.vertex_groups.new(name=name)
        q = np.round(W[:, k] * 64).astype(int)
        for v in np.unique(q):
            if v:
                g.add(np.where(q == v)[0].tolist(), v / 64, "REPLACE")
    ob.parent = rig
    m = ob.modifiers.new("Rig", "ARMATURE")
    m.object = rig


def turn_for(rise):
    """Crank angle, on the way up, that gives this rise."""
    t = np.arange(0, 360, 0.5)
    f = P.flap(t)
    k = np.arange(f.argmin(), f.argmin() + 720)
    k = k[: np.argmax(f[k % 720]) + 1] % 720
    return float(np.interp(rise, f[k], np.unwrap(np.radians(t[k])) * 180 / np.pi) % 360)


def rotations(state):
    """Pose of every bone (axis-angle products as quaternions) for one state of the craft.

    state: turn_fore, turn_mid, turn_hind (crank, degrees), sweep_*, pitch_*, bend_*, twist_* (degrees),
    open_* (leaves, 0 shut .. 1), legs (0 standing .. 1 folded; also legs_fore, legs_fore_L...),
    tail_pitch, tail_yaw (degrees over the whole tail), nose (degrees, + up), roll (degrees, + right side down),
    and what is lit, 0..1: eyes, nav, beam, jet (also eyes_L, jet_R...).
    """
    out = {}
    q = lambda axis, deg: Quaternion(axis, np.radians(deg))
    X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)
    for side, m in SIDES.items():
        for w in P.WINGS:
            n = f"{w}_{side}"
            g = lambda k, d=0.0: state.get(f"{k}_{w}_{side}", state.get(f"{k}_{w}", d))
            t = g("turn", turn_for(P.WINGS[w]["rise"]))
            rise = float(P.flap(t))
            th, tr = np.radians(rise), np.radians(t)
            dx = -P.ARM * np.cos(th) - (P.SHAFT[0] + P.CRANK * np.cos(tr))
            dz = -P.ARM * np.sin(th) - (P.SHAFT[1] + P.CRANK * np.sin(tr))
            rod = np.degrees(np.arctan2(dz, dx))
            out[f"crank_{n}"] = q(Y, -t * m)
            out[f"rod_{n}"] = q(Y, (t - rod) * m)
            out[f"arm_{n}"] = q(Y, -rise * m)
            out[f"fold_{n}"] = q(Z, -g("sweep", P.WINGS[w]["sweep"]) * m)
            out[f"pitch_{n}"] = q(X, g("pitch"))
            for k, (b, s) in enumerate(((0.25, 0.15), (0.40, 0.35), (0.35, 0.50))):
                out[f"wing{k + 1}_{n}"] = q(Y, -g("bend") * b * m) @ q(X, g("twist") * s)
        for l in P.LEGS:
            for n, (k, a) in leg_rotations(l, legs(state, l, side))[0].items():
                out[f"{n}_{l}_{side}"] = q(tuple(k * (m, 1, 1)), a * m)
    out["body"] = q(Y, state.get("roll", 0.0)) @ q(X, state.get("nose", 0.0))
    pitch, yaw = state.get("tail_pitch", 0.0), state.get("tail_yaw", 0.0)
    for i in range(len(P.TAIL_LENGTHS)):
        out[f"tail_{i + 1}"] = q(Z, yaw / 7) @ q(X, pitch / 7)
    return out


def legs(state, l, side):
    """How far this leg is folded."""
    return state.get(f"legs_{l}_{side}", state.get(f"legs_{l}", state.get("legs", 0.0)))


def slides(state):
    """How far each shin slides in (bone -> metres in craft axes); what the bones tell the meshes: spines flat, leaves open (0..1)."""
    loc, told = {}, {}
    for side, m in SIDES.items():
        for l in P.LEGS:
            _, d, s = leg_rotations(l, legs(state, l, side))
            loc[f"shin_{l}_{side}"], told[f"tibia_{l}_{side}", "flat"] = d * (m, 1, 1), s
        for w in P.WINGS:
            told[f"pitch_{w}_{side}", "open"] = float(state.get(f"open_{w}_{side}", state.get(f"open_{w}", 0.0)))
        for k in LIT:
            told["body", f"{k}_{side}"] = float(state.get(f"{k}_{side}", state.get(k, 0.0)))
    return loc, told


LIT = ("eyes", "nav", "beam", "jet")                                   # lamps and jets: numbers kept by the bone `body`


LEG = ("coxa_", "femur_", "tibia_", "shin_", "toe1_", "toe2_", "toe3_", "claw_", "ram_", "piston_")
WING = ("crank_", "rod_", "arm_", "fold_", "pitch_", "wing1_", "wing2_", "wing3_")


def pose(rig, state, key=None, only=None):
    """Sets a state; key: also records it at that frame. only: "legs", "wings" (all but the legs), so that both can play at
    once, or "beat" (nothing but the wings), for the moments between two frames."""
    b = rig.pose.bones
    keep = lambda n: only is None or (n.startswith(WING) if only == "beat" else n.startswith(LEG) == (only == "legs"))
    loc, told = slides(state)
    for n, k in rotations(state).items():
        if keep(n):
            k.make_compatible(b[n].rotation_quaternion)                 # the short way from the frame before
            b[n].rotation_quaternion = k
            if key is not None:
                b[n].keyframe_insert("rotation_quaternion", frame=key, group=n)
    for n, d in loc.items():
        if keep(n):
            b[n].location = d
            if key is not None:
                b[n].keyframe_insert("location", frame=key, group=n)
    for (n, k), v in told.items():
        if keep(n) and (n != "body" or only is None) and k in b[n]:
            b[n][k] = v
            if key is not None:
                b[n].keyframe_insert(f'["{k}"]', frame=key, group=n)


def action(rig, name, states, only=None, loop=True, start=1, each=1):
    """Records states as an action of its own, `each` of them per frame. loop: the last frame is the first one again."""
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    rig.animation_data_create()
    rig.animation_data.action = act
    n = len(states)
    for i in range(n + (1 if loop else 0)):
        pose(rig, states[i % n], start + i / each, only)
    for c in curves(act):
        for k in c.keyframe_points:
            k.interpolation = "LINEAR"
    act.use_frame_range = True
    act.frame_start, act.frame_end = start, start + (n - (0 if loop else 1)) / each
    act.use_cyclic = loop
    return act


def curves(act):
    """Every curve of an action."""
    return [c for layer in act.layers for strip in layer.strips for bag in strip.channelbags for c in bag.fcurves]


def light(ob, rig, key):
    """The number `key` of the bone `body` lights an object: its materials read the property `glow`."""
    ob["glow"] = 0.0
    rig.pose.bones["body"][key] = 0.0
    rig.pose.bones["body"].id_properties_ui(key).update(min=0.0, max=1.0)
    c = ob.driver_add('["glow"]').driver
    _read(c, "k", rig, f'pose.bones["body"]["{key}"]')
    c.type = "AVERAGE"
    return ob


def _read(driver, name, rig, path):
    v = driver.variables.new()
    v.name = name
    v.targets[0].id = rig
    v.targets[0].data_path = path


def flame(ob, rig, key):
    """The flame of a jet grows with the thrust, and its gas streams out with time."""
    light(ob, rig, key)
    for i, f in ((0, "0.86+0.14*k"), (1, "0.22+0.78*k"), (2, "0.86+0.14*k")):
        c = ob.driver_add("scale", i).driver
        c.type, c.expression = "SCRIPTED", f
        _read(c, "k", rig, f'pose.bones["body"]["{key}"]')
    ob["run"] = 0.0
    c = ob.driver_add('["run"]').driver
    c.type, c.expression = "SCRIPTED", "frame*0.62"


def drive(ob, key, rig, bone):
    """The bone's own number (`open`, `flat`) moves the second shape of a mesh."""
    rig.pose.bones[bone][key] = 0.0
    rig.pose.bones[bone].id_properties_ui(key).update(min=0.0, max=1.0)
    c = ob.data.shape_keys.key_blocks[key].driver_add("value").driver
    c.type = "AVERAGE"
    v = c.variables.new()
    v.name = key
    v.targets[0].id = rig
    v.targets[0].data_path = f'pose.bones["{bone}"]["{key}"]'
