"""The skeleton of the martinet. The craft is drawn anew at every pose (swift_shape), so its bones are not guessed: each piece that the drawing moves is found in many
poses, and given to the frame that carries it (or shared between two, for a hose or a rod that stretches).

    rig = Rig()                      the bones, with where each one is in any pose
    rig.weights(part)                for every point of a part of the full machine: two bones and how much of each
    rig.load(part)                   what the load of a stroke adds to the points of a wing (the blades bend up): one morph

Only the left side and the middle are worked out; the right is their mirror. Blender's axes, metres."""
from __future__ import annotations

import math

import numpy as np

import swift_mesh as Q
import swift_shape as W
from swift_motion import beat, blend

TOL = 0.006                                                                              # a piece belongs to one bone if it strays by less than this, metres
MAIN = ("body", "arm", "fore", "hand")

# ------------------------------------------------------------------- poses ---
STAND, STOOP, GLIDE = W.PERCH, W.STOOP, W.GLIDE
HALF = dict(blend(W.PERCH, beat(0.0, 0.8), 0.45), legs="stand")
ANGLES = ("arm", "fore", "hand", "fan", "rise", "roll", "tail")


def leg_pose(p):
    return W.LEGS[p["legs"]] if isinstance(p["legs"], str) else p["legs"]


def samples():
    """Poses that move every way of the drawing on its own, the named ones first."""
    named = [W.FLIGHT, W.STRIKE, STAND, STOOP, GLIDE, HALF] + [beat(p) for p in (0.0, 0.2, 0.4, 0.55, 0.75, 0.9)]
    named += [blend(STAND, beat(0.0), k) for k in (0.25, 0.5, 0.75)] + [blend(STOOP, W.FLIGHT, 0.5)]
    out = [dict(p, legs=tuple(leg_pose(p))) for p in named]
    rng = np.random.default_rng(12)
    for i in range(10):
        a, b = named[rng.integers(len(named))], named[rng.integers(len(named))]
        p = blend(a, b, rng.uniform(0.1, 0.9))
        p["arm"] = (p["arm"][0] + rng.uniform(-8, 8), p["arm"][1] + rng.uniform(-14, 14))
        p["fore"] = (p["fore"][0] + rng.uniform(-10, 10), p["fore"][1] + rng.uniform(-14, 14))
        p["hand"] = (p["hand"][0] + rng.uniform(-10, 10), p["hand"][1] + rng.uniform(-14, 14))
        out.append(p)
    return out


# ------------------------------------------------------------------ frames ---
def frame(o, x, up):
    """4x4: origin o, first axis along x, third near up."""
    x = Q.unit(x)
    z = np.asarray(up, float) - x * (x @ np.asarray(up, float))
    if np.linalg.norm(z) < 1e-6:
        z = np.cross(x, (0.0, 1.0, 0.0))
    z = Q.unit(z)
    M = np.eye(4)
    M[:3, :3] = np.stack([x, np.cross(z, x), z], 1)
    M[:3, 3] = o
    return M


def shift(o):
    M = np.eye(4)
    M[:3, 3] = o
    return M


def wing_joints(p):
    """The joints of the left wing, as swift_shape.wing places them."""
    d1, n1 = W._way(*p["arm"])
    d2, n2 = W._way(*p["fore"])
    d3, n3 = W._way(*p["hand"])
    S = W.ROOT + d1 * 0.18
    E = S + d1 * W.SPAN_ARM
    Wr = E + d2 * W.FORE
    return dict(S=S, E=E, W=Wr, H=Wr + d3 * W.HAND, d=(d1, d2, d3), n=(n1, n2, n3))


def toe_points(p):
    """The joints of the foot and of its four toes, as swift_shape.leg places them."""
    P = lambda v: np.array([v[0], v[1] - W.CG, v[2]], float)
    at = leg_pose(p)
    A, C, (toes, close, flat) = P(W.HIP), P(at[:3]), at[3:]
    side = np.array([1.0, 0, 0])
    D = C - A
    far = min(np.linalg.norm(D), W.THIGH + W.SHIN - 0.004)
    D = Q.unit(D)
    C = A + D * far
    k = (W.THIGH ** 2 - W.SHIN ** 2 + far ** 2) / (2 * far)
    B = A + D * k + Q.unit(np.cross(side, D)) * math.sqrt(max(W.THIGH ** 2 - k ** 2, 0.0))
    t = math.radians(toes)
    ahead, floor = np.array([0.0, -math.cos(t), -math.sin(t)]), np.array([0.0, -math.sin(t), math.cos(t)])
    out = []
    for a, long, big in ((0, 1.0, 1.0), (30, 0.84, 0.92), (-30, 0.84, 0.92), (180, 0.60, 0.95)):
        a = math.radians(a * (1 - 0.72 * close if a != 180 else 1))
        way = ahead * math.cos(a) + side * math.sin(a)
        q, ang = C + way * 0.06, 0.32 - 0.9 * close
        joints = [q]
        for b, step in ((0.36, 0.30), (0.33, 0.38), (0.27, 0.40)):
            q = q + (way * math.cos(ang) + floor * math.sin(ang)) * b * long
            joints.append(q)
            ang -= step + 0.75 * close
        J = Q.bend(joints, 40)
        J[:, 2] += flat * (np.maximum(J[:, 2], C[2] - 0.02) - J[:, 2])
        out.append((J, Q.unit(np.cross(floor, way))))
    return A, B, C, ahead, floor, out


class Drawn:
    """One part drawn at one pose: its chunks, and the frames of the things in it that have their own."""

    def __init__(self, make, p):
        self.feathers, self.rams = [], []
        feather, ram = W.feather, W.ram

        def keep_feather(st, part, root, way, up, long, wide, curve=0.0, lift=0.0, roll=0.0, stuff="blade", *a, **k):
            w = Q.unit(way)
            u = np.asarray(up, float) - w * (np.asarray(up, float) @ w)
            u = Q.unit(u)
            back = np.cross(u, w)
            self.feathers.append((part, stuff, frame(root, w, u * math.cos(roll) + back * math.sin(roll))))
            return feather(st, part, root, way, up, long, wide, curve, lift, roll, stuff, *a, **k)

        def keep_ram(st, part, a, b, *x, **k):
            self.rams.append((part, np.array(a, float), np.array(b, float), k.get("up")))
            return ram(st, part, a, b, *x, **k)
        W.feather, W.ram = keep_feather, keep_ram
        try:
            st = make(p)
        finally:
            W.feather, W.ram = feather, ram
        self.stock = st
        self.parts = {}
        for (part, stuff), heap in st.heaps.items():
            V, chunks, at = self.parts.setdefault(part, ([], []))[0], self.parts[part][1], 0
            at = sum(len(v) for v in V)
            for v, *_ in heap:
                chunks.append((stuff, at, len(v)))
                V.append(v)
                at += len(v)
        self.parts = {k: (np.concatenate(V), c) for k, (V, c) in self.parts.items()}


class Rig:
    """Bones of the left side and of the middle. bones: name -> (parent, pivot at rest); at(p): name -> 4x4, where each bone has carried what was at rest."""

    def __init__(self, rest=None):
        self.rest = dict(rest or W.FLIGHT)
        self.rest["legs"] = tuple(leg_pose(self.rest))
        self.kinds = dict(wing=W.wing, leg=W.leg, tail=W.tail)
        self.drawn = {k: Drawn(f, self.rest) for k, f in self.kinds.items()}
        self.r0 = self.frames(self.rest, self.drawn)
        self.parents, self.pivot = {}, {}
        for name, M in self.r0.items():
            self.pivot[name] = M[:3, 3].copy()
            self.parents[name] = self.parent(name)
        self.pivot["body"] = np.zeros(3)
        self._load()
        self._fit()

    # ---------------------------------------------------------- every frame ---
    def frames(self, p, drawn):
        j = wing_joints(p)
        (d1, d2, d3), (n1, n2, n3) = j["d"], j["n"]
        out = dict(body=np.eye(4), arm=frame(j["S"], d1, n1), fore=frame(j["E"], d2, n2), hand=frame(j["W"], d3, n3))
        out["elbow"], out["wrist"] = (frame(o, Q.unit(p_ + q_), d) for o, p_, q_, d in ((j["E"], n1, n2, d1), (j["W"], n2, n3, d2)))
        for i, (part, stuff, M) in enumerate(drawn["wing"].feathers):
            out[f"{'blade' if stuff == 'blade' else 'cover'}_{part}_{i:02d}"] = M
        for i, (part, stuff, M) in enumerate(drawn["tail"].feathers):
            out[f"{'blade' if stuff == 'blade' else 'cover'}_tail_{i:02d}"] = M
        for i, (part, a, b, up) in enumerate(drawn["wing"].rams):
            side = up
            out[f"ram_{i}a"], out[f"ram_{i}b"] = frame(a, b - a, side), frame(b, b - a, side)
        A, B, C, ahead, floor, toes = toe_points(p)
        side = np.array([1.0, 0, 0])
        out["thigh"] = frame(A, B - A, np.cross(side, B - A))
        out["shin"] = frame(B, C - B, np.cross(side, C - B))
        out["foot"] = frame(C, ahead, floor)
        out["knee"], out["ankle"] = shift(B), shift(C)                                    # their pins do not turn
        for k, (J, across) in enumerate(toes):
            for s, (a, b) in enumerate(((0, 6), (6, 13), (13, 19), (19, 26), (26, 32), (32, 39))):
                out[f"toe{k}_{s}"] = frame(J[a], J[b] - J[a], np.cross(J[b] - J[a], across))
            te = Q.unit(J[39] - J[38])
            out[f"claw{k}"] = frame(J[39], te, np.cross(te, across))
        return out

    def parent(self, name):
        if name == "body":
            return None
        fixed = dict(arm="body", fore="arm", hand="fore", elbow="arm", wrist="fore", thigh="body", shin="thigh", foot="shin", knee="thigh", ankle="shin")
        if name in fixed:
            return fixed[name]
        if name.startswith("toe"):
            k, s = name[3:].split("_")
            return "foot" if s == "0" else f"toe{k}_{int(s) - 1}"
        if name.startswith("claw"):
            return f"toe{name[4:]}_5"
        if name.startswith(("blade_", "cover_")):
            part = name.split("_")[1]
            return "body" if part in ("tail", "body") else part
        a = self.pivot[name]                                                             # a ram: it hangs where its end is pinned
        return "body" if name.endswith("a") and abs(a[0]) < 1.2 else "arm"

    def at(self, p, drawn=None):
        drawn = drawn or {k: Drawn(f, p) for k, f in self.kinds.items()}
        return {k: M @ np.linalg.inv(self.r0[k]) for k, M in self.frames(p, drawn).items()}

    # --------------------------------------------------------------- load ----
    def _load(self):
        """How far the points of the wing move when the load of a stroke (rise) grows by one, at rest."""
        more = dict(self.rest, rise=self.rest["rise"] + 0.1)
        X, Y = self.drawn["wing"].parts, Drawn(W.wing, more).parts
        self.lift = {k: (Y[k][0] - X[k][0]) / 0.1 for k in X}

    def load(self, part):
        return self.lift.get(part)

    # ---------------------------------------------------------------- fit ----
    def candidates(self, kind, part):
        names = list(self.r0)
        if kind == "leg":
            return ["body", "thigh", "shin", "foot", "knee", "ankle"] + [n for n in names if n.startswith(("toe", "claw"))]
        if kind == "tail":
            return ["body"] + [n for n in names if n.startswith(("blade_tail", "cover_tail"))]
        feathers = sorted((n for n in names if n.startswith(("blade_", "cover_")) and "_tail" not in n), key=lambda n: n.startswith("cover"))
        rams = [n for n in names if n.startswith("ram_")]
        first = [part] if part in MAIN else []
        return first + [n for n in MAIN if n != part] + ["elbow", "wrist"] + feathers + rams

    @staticmethod
    def _carried(R, X, D, rise, which, P):
        """Where these points go with each of these bones, in every pose, and how far that is from where they are drawn."""
        src = X[which][None] + (rise[:, None, None] * D[which][None] if D is not None else 0)
        moved = np.matmul(np.broadcast_to(src, (P.shape[0], len(which), 3))[None], R[:, :, :3, :3].swapaxes(-1, -2)) + R[:, :, None, :3, 3]
        return moved, np.linalg.norm(moved - P[None, :, which], axis=-1)

    def _fit(self):
        poses = samples()
        self.poses = poses
        S = [{k: Drawn(f, p) for k, f in self.kinds.items()} for p in poses]
        T = [self.at(p, d) for p, d in zip(poses, S)]
        rise = np.array([p["rise"] - self.rest["rise"] for p in poses])
        self.bound, self.worst, self.shared, stray = {}, {}, [], []
        for kind in self.kinds:
            for part, (X, chunks) in self.drawn[kind].parts.items():
                cand = self.candidates(kind, part)
                R = np.stack([np.stack([t[c] for t in T]) for c in cand])                 # bones, poses, 4, 4
                P = np.stack([d[kind].parts[part][0] for d in S])                         # poses, points, 3
                D = self.lift.get(part) if kind == "wing" else None
                bone = np.zeros((len(X), 2), np.int32)
                weight = np.zeros((len(X), 2), np.float32)
                error = np.zeros(len(X), np.float32)
                for stuff, at, n in chunks:
                    some = at + np.unique(np.linspace(0, n - 1, 60).astype(int))          # a few points say which bones can carry it
                    e = self._carried(R, X, D, rise, some, P)[1]                          # bones, poses, points
                    good = np.flatnonzero(e.max((1, 2)) < TOL)
                    all_ = np.arange(at, at + n)
                    if len(good):
                        k = int(good[0])
                        bone[all_], weight[all_], error[all_] = (k, k), (1, 0), self._carried(R[k:k + 1], X, D, rise, all_, P)[1][0].max(0)
                        continue
                    # shared between two, point by point
                    mean = np.sqrt((e ** 2).mean(1))                                      # bones, points
                    votes = np.unique(np.argsort(mean, axis=0)[:3], return_counts=True)
                    few = votes[0][np.argsort(-votes[1])][:7]
                    if kind == "wing":
                        few = np.unique(np.r_[few, [cand.index(k) for k in ("body", "arm", "fore", "elbow") if k in cand]])
                    moved, _ = self._carried(R[few], X, D, rise, all_, P)
                    target = P[:, all_]
                    best, bb, ww = np.full(n, np.inf), np.zeros((n, 2), np.int32), np.zeros((n, 2), np.float32)
                    for i in range(len(few)):
                        for j in range(i + 1, len(few)):
                            d, r = moved[i] - moved[j], target - moved[j]
                            w = np.clip((d * r).sum((0, 2)) / np.maximum((d * d).sum((0, 2)), 1e-12), 0, 1)
                            err = np.linalg.norm(r - w[None, :, None] * d, axis=-1).max(0)
                            better = err < best
                            best[better], bb[better], ww[better] = err[better], (few[i], few[j]), np.stack([w, 1 - w], 1)[better]
                    bone[all_], weight[all_], error[all_] = bb, ww, best
                    self.shared.append((part, stuff, at, n, float(best.max()), [cand[k] for k in few]))
                names = np.array(cand)
                self.bound[part] = (names[bone], weight)
                self.worst[part] = float(error.max())
                stray.append(error)
        stray = np.concatenate(stray)
        self.stray = dict(mean=float(stray.mean()), p99=float(np.percentile(stray, 99)), p999=float(np.percentile(stray, 99.9)), worst=float(stray.max()))
        used = {"body", "arm", "fore", "hand", "thigh", "shin", "foot"}
        for names, w in self.bound.values():
            used |= set(names[w > 1e-3].tolist())
        for n in list(used):
            while self.parents[n] and self.parents[n] not in used:
                n = self.parents[n]
                used.add(n)
        order = []

        def put(n):
            if n not in order:
                if self.parents[n]:
                    put(self.parents[n])
                order.append(n)
        for n in self.r0:
            if n in used:
                put(n)
        self.bones = order

    def weights(self, part):
        return self.bound[part]
