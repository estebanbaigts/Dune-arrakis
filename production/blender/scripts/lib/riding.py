"""Seats a nomad astride a machine: hips on the seat, hands closed on the grips, feet on the pegs. The nose of the machine is at -y, its left at +x."""
from __future__ import annotations

import math

import bpy
import numpy as np
from mathutils import Matrix, Quaternion

BACK = (("spine1", 0.20), ("spine2", 0.20), ("chest", 0.15))                                # how the lean goes up the back; the hips take 0.45
HALF = (("elbow.", "forearm.", "upperarm."), ("knee.", "shin.", "thigh."), ("pauldron.", "upperarm.", "clavicle."))   # helpers go half the way


def unit(a):
    return np.asarray(a, float) / np.linalg.norm(a)


def cross(v):
    return np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])


def turn(a, b):
    """The shortest turn from one direction to another."""
    a, b = unit(a), unit(b)
    K, c = cross(np.cross(a, b)), a @ b
    return np.eye(3) + K + K @ K / (1 + c) if c > -0.9999 else -np.eye(3)


def about(axis, w):
    K = cross(unit(axis))
    return np.eye(3) + math.sin(w) * K + (1 - math.cos(w)) * K @ K


def frame(f, a):
    return np.stack([f, a, np.cross(f, a)], 1)


def shift(p):
    T = np.eye(4)
    T[:3, 3] = p
    return T


class Rider:
    """A nomad and one of its movements, whose cloth goes on moving while the body is placed on a machine."""

    def __init__(self, nomads, sc, who, act="ride", when=10, root=None, clip=False):
        """nomads: design_ships.nomads. clip: keep the whole movement, not only the instant `when`."""
        old = set(bpy.data.objects)
        nomads(sc.collection, [(who, (0, 0, 0), 0, act, when)], root)
        new = [o for o in bpy.data.objects if o not in old and o.users_collection]
        self.arm = arm = next(o for o in new if o.type == "ARMATURE")
        self.mods = [m for o in new if o.type == "MESH" for m in o.modifiers]
        self.show(False)
        bpy.context.view_layer.update()
        self.clip = [self.now()]
        if clip:
            move = next(a for a in bpy.data.actions if a.name.split(".")[0] == act)
            kept, held = sc.frame_current, {b.name: b.matrix_basis.copy() for b in arm.pose.bones}
            arm.animation_data_create().action = move
            arm.animation_data.action_slot = move.slots[0]
            self.clip = []
            for f in range(int(move.frame_range[0]), int(move.frame_range[1])):
                sc.frame_set(f)
                self.clip.append(self.now())
            arm.animation_data_clear()
            for b in arm.pose.bones:
                b.matrix_basis = held[b.name]
            sc.frame_set(kept)
        self.show(True)

    def show(self, on):
        for m in self.mods:
            m.show_viewport = on

    def now(self):
        return {b.name: np.array(b.matrix) for b in self.arm.pose.bones}

    def place(self, seat, grip, peg, beat=0, **how):
        """beat: which instant of the movement; the rest: see `place`."""
        return place(self.arm, self.clip[int(beat) % len(self.clip)], seat, grip, peg, **how)


def sit(nomads, sc, who, seat, grip, peg, act="ride", when=10, root=None, **how):
    """Gives the armature, and by how much (m) each foot and hand misses what it reaches for."""
    one = Rider(nomads, sc, who, act, when, root)
    return one.arm, one.place(seat, grip, peg, **how)


def place(arm, pose, seat, grip, peg, lean=38, look=4, knee=(0.45, -1, 0.55), elbow=(0.9, 0.35, -0.35), toe=-8, wrist=-28, twist=0, tip=0, grips=None):
    """seat, grip and peg: on the left side, in metres; grips: both hands, when the bars are turned (left, right); lean, look, toe, wrist, twist: degrees;
    tip: how far the back leans to its left; knee, elbow: where they point. Gives by how much (m) each foot and hand misses what it reaches for."""
    B = arm.pose.bones
    M, R0 = {n: m.copy() for n, m in pose.items()}, {b.name: np.array(b.bone.matrix_local) for b in B}
    kids, above = {b.name: [c.name for c in b.children] for b in B}, {b.name: b.parent.name if b.parent else None for b in B}

    def at(n):
        return M[n][:3, 3].copy()

    def rest(n):
        return R0[n][:3, 3]

    def below(n):
        return [n] + [q for c in kids[n] for q in below(c)]

    def facing(n):                                                                         # how it is turned from its rest
        return M[n][:3, :3] @ R0[n][:3, :3].T

    def move(n, R, p, t=(0, 0, 0)):
        for q in below(n):
            M[q][:3, :3] = R @ M[q][:3, :3]
            M[q][:3, 3] = R @ (M[q][:3, 3] - p) + p + np.asarray(t, float)

    def two(a, b, c, goal, hint):
        """Two bones that reach a point, the joint between them towards the hint."""
        p, goal, hint = at(a), np.asarray(goal, float), np.asarray(hint, float)
        l0, l1 = np.linalg.norm(at(b) - p), np.linalg.norm(at(c) - at(b))
        far = min(np.linalg.norm(goal - p), (l0 + l1) * 0.997)
        d = unit(goal - p)
        x = (l0 * l0 - l1 * l1 + far * far) / (2 * far)
        joint, end = p + d * x + unit(hint - d * (hint @ d)) * math.sqrt(max(l0 * l0 - x * x, 0)), p + d * far
        move(a, turn(at(b) - p, joint - p), p)
        move(b, turn(at(c) - at(b), end - at(b)), at(b))
        return float(np.linalg.norm(goal - end))

    X, Z = (1, 0, 0), (0, 0, 1)
    hips = at("hips")
    move("hips", about(X, math.radians(lean * 0.45)) @ facing("hips").T, hips, np.asarray(seat) - hips)
    part = 0.45
    for n, k in BACK:
        part += k
        move(n, about((0, 1, 0), math.radians(tip * part)) @ about(X, math.radians(lean * part)) @ facing(n).T, at(n))
    move("neck", about(X, math.radians(lean * 0.6)) @ facing("neck").T, at("neck"))
    move("head", about(Z, math.radians(twist)) @ about(X, math.radians(look)) @ facing("head").T, at("head"))
    missed = []
    for i, (s, k) in enumerate((("L", 1), ("R", -1))):
        side = np.array([k, 1, 1.0])
        hold = np.asarray(grip) * side if grips is None else np.asarray(grips[i])
        missed.append(two("thigh." + s, "shin." + s, "foot." + s, (np.asarray(peg) + (0, 0.05, 0.09)) * side, np.asarray(knee) * side))
        move("foot." + s, about(Z, math.radians(9 * k)) @ about(X, math.radians(toe)) @ facing("foot." + s).T, at("foot." + s))
        missed.append(two("upperarm." + s, "forearm." + s, "hand." + s, hold + (0, 0.085, 0.025), np.asarray(elbow) * side))
        f0, a0 = unit(rest("finger31." + s) - rest("hand." + s)), rest("finger21." + s) - rest("finger51." + s)       # the fingers, then across the palm
        f1, a1 = np.array([0, -math.cos(math.radians(wrist)), math.sin(math.radians(wrist))]), unit(np.array([-k, -0.18, 0.0]))
        move("hand." + s, frame(f1, unit(a1 - f1 * (a1 @ f1))) @ frame(f0, unit(a0 - f0 * (a0 @ f0))).T @ facing("hand." + s).T, at("hand." + s))

        def way(n):
            return M[n] @ np.linalg.inv(R0[n])
        for n, of, up in HALF:
            half = np.eye(4)
            half[:3, :3] = np.array(Quaternion().slerp(Matrix((np.linalg.inv(way(up + s)) @ way(of + s))[:3, :3]).to_quaternion(), 0.5).to_matrix())
            M[n + s] = way(up + s) @ shift(rest(n + s)) @ half @ shift(-rest(n + s)) @ R0[n + s]
    for b in B:
        p = above[b.name]
        P = M[p] @ np.linalg.inv(R0[p]) @ R0[b.name] if p else R0[b.name]
        b.matrix_basis = Matrix(np.linalg.inv(P) @ M[b.name])
    return missed
