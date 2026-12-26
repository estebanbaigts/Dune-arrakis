"""The two hands that hold an arm: the forearm and hand of a nomad (human.py, nomad_rig.py), skinned finger by finger, in a glove and a wound sleeve.

    hands = Hands(collection)
    hands.put("L", at, thumb, along, was, hold, k, elbow)      metres in Blender's axes: the hollow of the hand; which way its thumb is and
                                                               its fingers go; from one hold to another, 0..1; where the elbow leans"""
from __future__ import annotations

import bpy
import numpy as np

import arms_model as M
import human as H
import nomad_rig as R

# what the game calls a hold, as this hand has it
HOLDS = dict(trigger="trigger", grip="rope", cradle="cup", open="open", rest="rest")
unit = R.unit


def _basis(a, t):
    a = unit(np.asarray(a, float))
    t = np.asarray(t, float)
    t = unit(t - a * (a @ t))
    return np.stack([a, t, np.cross(a, t)], 1)


def _materials():
    T = M.Tree("MAT_Glove")
    co = T.attr("rest", "Vector")
    broad, fine = T.noise(co, 22.0, 4.0), T.noise(co, 420.0, 2.0)
    c = T.mix(T.step(broad, 0.35, 0.65), (0.050, 0.028, 0.016), (0.135, 0.075, 0.040))
    glove = T.done(c, T.step(broad, 0.3, 0.7, 0.62, 0.45), 0.0, height=T.add(T.mul(fine, 0.00022), T.mul(broad, 0.0012)), bevel=0.0)
    T = M.Tree("MAT_Skin")
    co = T.attr("rest", "Vector")
    c = T.mix(T.step(T.noise(co, 60.0, 4.0), 0.35, 0.65), (0.27, 0.13, 0.075), (0.40, 0.21, 0.125))
    skin = T.done(c, 0.55, 0.0, height=T.mul(T.noise(co, 700.0, 2.0), 0.00012), bevel=0.0,
                  **{"Subsurface Weight": 0.6, "Subsurface Scale": 0.004})
    T = M.Tree("MAT_Sleeve")
    co = T.attr("rest", "Vector")
    turns = T.attr("turns")
    f = T.math("FRACT", turns)
    c = T.mix(T.step(T.noise(co, 35.0, 4.0), 0.35, 0.65), (0.20, 0.13, 0.072), (0.40, 0.29, 0.17))
    c = T.mix(T.step(f, 0.0, 0.16, 0.8, 0.0), c, (0.05, 0.03, 0.016))                # the shadow under each turn
    sleeve = T.done(c, 0.95, 0.0, height=T.add(T.mul(f, 0.0022), T.mul(T.noise(co, 500.0, 2.0), 0.0005)), bevel=0.0)
    return glove, skin, sleeve


class Hands:
    def __init__(self, collection):
        h = H.Human(gender=0.6, age=0.55, muscle=0.55, weight=0.35, height=0.55)
        bones = R.skeleton(h)
        names, W = R.weights(h, bones)
        self.bones, self.names = bones, names
        mats = _materials()
        top = np.array(names)[W.argmax(1)]
        self.side = {}
        for s in "LR":
            fingers = [n for n in names if n.startswith("finger") and n.endswith(s) and len(n) == len("finger11.L")]
            mine = set(fingers) | {f"hand.{s}", f"forearm.{s}", f"wristtwist.{s}"}
            keep = np.isin(top, list(mine))
            faces = h.quads[keep[h.quads].all(1)]
            used, back = np.unique(faces, return_inverse=True)
            faces = back.reshape(faces.shape)
            p, w = h.points[used].copy(), W[used]
            elbow, wrist = bones[f"forearm.{s}"][1], bones[f"forearm.{s}"][2]
            along = unit(wrist - elbow)
            L = np.linalg.norm(wrist - elbow)
            x = (p - elbow) @ along                                                   # metres from the elbow towards the wrist
            # the sleeve: the skin of the forearm pushed out, more towards the elbow
            arm = np.clip((L - 0.025 - x) / 0.02, 0, 1)
            radial = (p - elbow) - np.outer(x, along)
            p += unit_rows(radial) * (arm * (0.006 + 0.014 * np.clip((L - x) / L, 0, 1)))[:, None]
            me = bpy.data.meshes.new(f"hand_{s}")
            me.from_pydata(p.tolist(), [], faces.tolist())
            for m in mats:
                me.materials.append(m)
            # which is what: sleeve, then glove (palm and the first two joints), the tips of the fingers bare
            tips = np.isin(top[used], [n for n in fingers if n[7] == "3"])
            x_face, tip_face = x[faces].mean(1), tips[faces].all(1)
            index = np.where(x_face < L - 0.03, 2, np.where(tip_face, 1, 0))
            me.polygons.foreach_set("material_index", index.astype(np.int32))
            me.polygons.foreach_set("use_smooth", np.ones(len(faces), bool))
            a = me.attributes.new("rest", "FLOAT_VECTOR", "POINT")
            a.data.foreach_set("vector", p.astype(np.float32).ravel())
            u = unit(np.cross(along, (0, 0, 1)))
            v = np.cross(along, u)
            ang = np.arctan2(radial @ v, radial @ u) / (2 * np.pi)
            a = me.attributes.new("turns", "FLOAT", "POINT")
            a.data.foreach_set("value", (x / 0.026 + ang).astype(np.float32))
            ob = bpy.data.objects.new(f"hand_{s}", me)
            collection.objects.link(ob)
            sub = ob.modifiers.new("Finer", "SUBSURF")
            sub.levels = sub.render_levels = 1
            self.side[s] = (ob, p, w)

    def put(self, s, at, thumb, along, was, hold, k, elbow):
        b = self.bones
        ob, p, w = self.side[s]
        wrist0, socket = b[f"hand.{s}"][1], b[f"socket.{s}"][1]
        _, across, _ = R.frame(b, s)
        rest_along = unit(b[f"hand.{s}"][2] - wrist0)
        Rh = _basis(along, thumb) @ _basis(rest_along, -across).T
        wrist = np.asarray(at, float) - Rh @ (socket - wrist0)
        # the forearm comes from where the elbow is, and takes part of the turn of the hand
        d = unit(wrist - np.asarray(elbow, float))
        d = unit(d * 0.72 + unit(np.asarray(along, float)) * 0.28)
        d0 = unit(b[f"forearm.{s}"][2] - b[f"forearm.{s}"][1])
        Rf = H._between(Rh @ d0, d) @ Rh                                             # as the hand is, bent back to the arm
        spins = R.between(b, s, HOLDS[was], HOLDS[hold], float(np.clip(k, 0, 1)))
        move = {f"hand.{s}": (Rh, wrist - Rh @ wrist0)}
        move[f"forearm.{s}"] = move[f"wristtwist.{s}"] = (Rf, wrist - Rf @ wrist0)
        for n, (parent, head, _) in b.items():                                       # parents come first
            if n.startswith("finger") and n.endswith(s) and parent in move:
                Rp, tp = move[parent]
                Rn = Rp @ spins[n] if n in spins else Rp
                move[n] = (Rn, Rp @ head + tp - Rn @ head)
        out = np.zeros_like(p)
        total = np.zeros(len(p))
        for i, n in enumerate(self.names):
            wi = w[:, i]
            if not wi.any():
                continue
            Rn, tn = move.get(n, move[f"forearm.{s}"])
            out += wi[:, None] * (p @ Rn.T + tn)
            total += wi
        ob.data.vertices.foreach_set("co", (out / total[:, None]).astype(np.float32).ravel())
        ob.data.update()


def unit_rows(v):
    return v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-9)
