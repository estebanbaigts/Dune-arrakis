"""How the Fremen move: a walk without a rhythm, so that the worm does not hear it; a watch in the wind. And what their cloaks do meanwhile.

A motion gives, for a time in seconds, the turn and shift of every bone (see human.turns), feet on the ground. Metres; they walk towards -y."""
from __future__ import annotations

import hashlib
import json
import pickle

import numpy as np
from scipy.ndimage import gaussian_filter1d, minimum_filter1d

import drape as D
import fremen as F
import fremen_gear as E
import human as H
import stillsuit as T
import volume as V

FPS, FINE = 24, 96
SETTLE = 44                                    # frames for the cloth to fall into place before the film begins
ease = lambda s: np.clip(s, 0, 1) ** 2 * (3 - 2 * np.clip(s, 0, 1))
key = lambda t, k: np.interp(t, [q[0] for q in k], [q[1] for q in k])

# side, leaves the ground, lands, where (x, y), how far the foot is turned out, how: a step, a drag of the sole, a sweep in an arc
SANDWALK = [("R", 0.55, 1.15, (-0.13, -0.62), 10, "step"), ("L", 1.55, 2.55, (0.20, -0.74), 16, "drag"), ("R", 3.20, 3.55, (-0.10, -1.02), 6, "step"), ("L", 3.80, 4.75, (0.10, -1.62), 12, "sweep"),
            ("R", 5.55, 6.60, (-0.24, -1.78), 18, "drag"), ("L", 6.85, 7.35, (0.12, -2.28), 10, "step"), ("R", 8.10, 9.00, (-0.10, -2.74), 8, "sweep"), ("L", 9.70, 10.6, (0.16, -2.95), 14, "drag")]
START = dict(L=((0.13, 0.02), 12), R=((-0.13, 0.10), 14))
STAFF = [(0.0, (-0.42, -0.42)), (0.80, 1.30, (-0.46, -1.00)), (3.05, 3.60, (-0.40, -1.55)), (5.75, 6.40, (-0.50, -2.25)), (8.20, 8.85, (-0.42, -3.10))]


def two_bones(a, c, l1, l2, pole):
    """Where the knee is between the hip a and the ankle c; and the ankle that can be reached."""
    d = c - a
    r = np.linalg.norm(d)
    u = d / r
    r = min(r, 0.9995 * (l1 + l2))
    x = (r * r + l1 * l1 - l2 * l2) / (2 * r)
    p = pole - u * (pole @ u)
    p /= np.linalg.norm(p)
    return a + u * x + p * np.sqrt(max(l1 * l1 - x * x, 0)), a + u * r


class Walk:
    """steps on a ground (function of x, y)."""

    def __init__(self, human, base, steps=SANDWALK, start=START, staff=STAFF, seconds=11.0, ground=None, high=2.30):
        self.h, self.b, self.base = human, human.bones, base
        self.ground = ground or (lambda x, y: 0.0 * np.asarray(x))
        self.n = int(seconds * FINE) + FINE
        t = self.t = np.arange(self.n) / FINE
        self.high = high
        self.sole = {s: float(self.b[f"toe.{s}"][1][2]) + 0.012 for s in "LR"}                  # height of the ball of the foot above the ground (the boot has a sole)
        self.feet, self.up = {}, {}
        for s in "LR":
            xy, turn = np.array(start[s][0], float), start[s][1]
            P, th, tn, air = np.tile(xy, (self.n, 1)), np.zeros(self.n), np.full(self.n, float(turn)), np.zeros(self.n)
            lift = np.zeros(self.n)
            for side, a, b, to, out, how in steps:
                if side != s:
                    continue
                k = ease((t - a) / (b - a))
                to = np.array(to, float)
                move = (to - xy)[None] * k[:, None]
                if how == "sweep":
                    move[:, 0] += (1 if s == "L" else -1) * 0.17 * np.sin(np.pi * k)
                P = np.where((t >= a)[:, None], xy + move, P)
                tn = np.where(t >= a, turn + (out - turn) * k, tn)
                q = np.clip((t - a) / (b - a), 0, 1)
                if how == "step":
                    lift += 0.105 * np.sin(np.pi * q) ** 1.2
                    th += key(t, [(a - 0.42, 0), (a - 0.05, 34), (a + 0.35 * (b - a), 38), (b - 0.10, -13), (b, -9), (b + 0.14, 0)])
                else:
                    lift += (0.016 if how == "drag" else 0.030) * np.sin(np.pi * q)
                    th += key(t, [(a - 0.45, 0), (a, 20), (a + 0.5 * (b - a), 15), (b - 0.05, 3), (b + 0.12, 0)])
                air = np.maximum(air, ease((t - a + 0.12) / 0.2) * ease((b + 0.08 - t) / 0.2))
                xy, turn = to, out
            self.feet[s] = dict(p=P, pitch=gaussian_filter1d(th, 5), turn=tn, lift=gaussian_filter1d(lift, 3), air=air)
        L, R = self.feet["L"], self.feet["R"]
        wl, wr = 1.02 - L["air"], 1.02 - R["air"]
        on = (L["p"] * wl[:, None] + R["p"] * wr[:, None]) / (wl + wr)[:, None]
        mid = 0.42 * on + 0.58 * (L["p"] + R["p"]) / 2
        self.xy = gaussian_filter1d(mid, 0.20 * FINE, axis=0, mode="nearest") + (0, 0.075)
        self.stride = gaussian_filter1d(L["p"][:, 1] - R["p"][:, 1], 0.14 * FINE, mode="nearest")
        self.turn = gaussian_filter1d(0.10 * self.stride, 4)
        self.level = gaussian_filter1d(self.ground(self.xy[:, 0], self.xy[:, 1]) + 0.0 * t, 0.25 * FINE, mode="nearest")
        z = np.full(self.n, self.b["hips"][1][2] + 0.03) + self.level
        for i in range(self.n):
            for s in "LR":
                a, l = self._ankle(s, i)
                o = self.b[f"thigh.{s}"][1] - self.b["hips"][1]
                r2 = (0.982 * l) ** 2 - np.sum((a[:2] - self.xy[i] - o[:2]) ** 2)
                z[i] = min(z[i], a[2] + np.sqrt(max(r2, 0.2)) - o[2])
        self.z = gaussian_filter1d(minimum_filter1d(z, int(0.16 * FINE)), 0.09 * FINE, mode="nearest") - 0.012
        self.tip = np.zeros((self.n, 3))
        for k, q in enumerate(staff):
            if k == 0:
                self.tip[:, :2] = q[1]
            else:
                a, b, to = q
                w = ease((t - a) / (b - a))[:, None]
                was = np.array(staff[k - 1][-1], float)
                self.tip[:, :2] = np.where((t >= a)[:, None], was + (np.array(to) - was) * w, self.tip[:, :2])
                self.tip[:, 2] += 0.13 * np.sin(np.pi * np.clip((t - a) / (b - a), 0, 1))
        self.tip[:, 2] += self.ground(self.tip[:, 0], self.tip[:, 1]) - 0.05

    def _ankle(self, s, i):
        f = self.feet[s]
        b = self.b
        foot, l = b[f"foot.{s}"][2] - b[f"foot.{s}"][1], sum(np.linalg.norm(b[f"{q}.{s}"][2] - b[f"{q}.{s}"][1]) for q in ("thigh", "shin"))
        way = np.arctan2(foot[0], -foot[1])
        v = H.about((0, 0, 1), np.radians((1 if s == "L" else -1) * f["turn"][i]) - way) @ foot                                # turned out
        ahead = np.array([v[0], v[1], 0.0])
        v = H.about(np.cross(ahead, (0, 0, 1)), -np.radians(f["pitch"][i])) @ v
        ball = np.array([*f["p"][i], 0.0])
        ball[2] = float(self.ground(*f["p"][i])) + self.sole[s] + f["lift"][i] + 0.045 * max(-np.sin(np.radians(f["pitch"][i])), 0)
        self._v = v
        return ball - v, l

    def at(self, time):
        """moves, and the staff: (its foot, its direction)."""
        i = min(int(round(time * FINE)), self.n - 1)
        b, t = self.b, self.t[i]
        c = np.array([*self.xy[i], self.z[i]])
        R0 = H.about((0, 0, 1), self.turn[i])
        aims = {q: v for q, v in self.base["aims"].items() if q in ("neck",)}
        back = lambda v: R0.T @ np.asarray(v, float)
        swing = self.stride[i]
        lean = 0.10 + 0.05 * np.sin(1.3 * t)
        sway = 0.35 * (self.xy[i, 0])
        aims.update({"spine1": (sway, -lean * 0.6, 1), "spine2": (sway, -lean, 1), "chest": (sway * 0.5, -lean * 1.1, 1), "head": (0.0, -0.07 - 0.04 * np.sin(0.9 * t + 1), 1)})
        yaw = np.degrees(self.turn[i])
        twists = {"chest": -2.1 * yaw, "head": 1.0 * yaw + key(t, [(0, 4), (1.6, 6), (2.3, 26), (3.2, 24), (4.0, -4), (6.0, -8), (6.8, -30), (8.0, -26), (8.9, 2), (12, 4)])}
        for s in "LR":
            hip = c + R0 @ (b[f"thigh.{s}"][1] - b["hips"][1])
            a, _ = self._ankle(s, i)
            v = self._v
            l1, l2 = (np.linalg.norm(b[f"{q}.{s}"][2] - b[f"{q}.{s}"][1]) for q in ("thigh", "shin"))
            knee, a = two_bones(hip, a, l1, l2, np.array([(0.22 if s == "L" else -0.22), -1.0, 0.1]))
            pit = np.radians(max(self.feet[s]["pitch"][i], 0))
            aims[f"thigh.{s}"], aims[f"shin.{s}"], aims[f"foot.{s}"] = back(knee - hip), back(a - knee), back(v)
            flat = np.array([v[0], v[1], 0]) / np.hypot(v[0], v[1])
            aims[f"toe.{s}"] = back(flat + (0, 0, -0.10 - 0.25 * np.sin(pit) * (self.feet[s]["lift"][i] > 0.03)))
        aims["upperarm.L"] = (0.26, 0.10 - 0.42 * swing, -1)
        aims["forearm.L"] = (0.02, -0.42 - 0.55 * swing, -1)
        aims["hand.L"] = (0.0, -0.35 - 0.4 * swing, -1)
        spins = {}
        for e, m in dict(L=0.38, R=0.95).items():
            spins.update(H.fist(b, e, m))
        # the right hand holds the staff
        tip = self.tip[i]
        shoulder_way = np.array([c[0] - 0.36, c[1] - 0.40, c[2] + 0.36])
        want = tip + (shoulder_way - tip) / np.linalg.norm(shoulder_way - tip) * 1.34
        aim = want.copy()
        for _ in range(4):
            mv = H.turns(b, aims, twists, (R0, c), spins)
            sh = mv["upperarm.R"][0] @ b["upperarm.R"][1] + mv["upperarm.R"][1]
            l1, l2 = (np.linalg.norm(b[f"{q}.R"][2] - b[f"{q}.R"][1]) for q in ("upperarm", "forearm"))
            elbow, w = two_bones(sh, aim, l1, l2, np.array([-0.55, 0.35, -0.8]))
            aims["upperarm.R"], aims["forearm.R"] = back(elbow - sh), back(w - elbow)
            aims["hand.R"] = back((w - elbow) / l2 + np.array([0.10, -0.35, 0.05]))
            mv = H.turns(b, aims, twists, (R0, c), spins)
            aim = aim + (want - self.grip(mv, "R"))
        g = self.grip(mv, "R")
        return mv, (tip, (g - tip) / np.linalg.norm(g - tip))

    def grip(self, mv, e):
        return np.mean([mv[f"finger{q}{k}.{e}"][0] @ self.b[f"finger{q}{k}.{e}"][z] + mv[f"finger{q}{k}.{e}"][1] for q in (2, 3, 4) for k in (1, 2, 3) for z in (1, 2)], 0)


class Watch:
    """They stand in the pose of fremen.POSE; they breathe, and turn their head."""

    def __init__(self, human, base, look=((0, 0),), low=0.0):
        self.h, self.b, self.base, self.look, self.low = human, human.bones, base, look, low

    def at(self, t):
        aims, tw = dict(self.base["aims"]), dict(self.base.get("twists", {}))
        x, y, z = aims.get("chest", (0, 0, 1))
        breath = 0.012 * np.sin(2 * np.pi * t / 3.6)
        aims["chest"] = (x, y + breath, z)
        tw["head"] = tw.get("head", 0) + key(t, self.look)
        spins = {}
        for e, m in self.base["fist"].items():
            spins.update(H.fist(self.b, e, m))
        mv = H.turns(self.b, aims, tw, None, spins)
        return {q: (R, p - (0, 0, self.low)) for q, (R, p) in mv.items()}, None


class Body:
    """The figure at rest with what each point follows; at(moves) puts it in its pose."""

    def __init__(self, who):
        s = self.suit = T.Suit(F.WHO[who])
        b = self.b = s.b
        self.who, self.names, self.k = who, b.names, s.k
        self.pieces = [(p.name, p.mat, p.p, p.f, self._few(p.W), p.marks) for p in s.pieces if not (who == "elder" and p.name.startswith("Mask"))]
        face = b.q[(b.p[b.q][..., 2] > s.neck[2] + 0.01).all(1)]
        used, back = np.unique(face, return_inverse=True)
        self.face = (b.p[used], back.reshape(-1, 4), self._few(b.W[used]))
        self.eyes = F.eyes(s.human, s.k)
        self.hairs = F.hairs(s, who)
        N = len(s.human.points)
        self.skin = (s.p, self._few(b.W))
        self.cage = (s.p[:N], self._few(b.W[:N]), s.human.quads)
        for p in s.pieces:                                                    # the full weights are heavy, and no longer needed
            p.W = None
        b.W = None

    @staticmethod
    def _few(W, n=6):
        W = np.asarray(W)
        i = np.argpartition(-W, n, 1)[:, :n]
        w = np.take_along_axis(W, i, 1)
        return i.astype(np.int16), (w / w.sum(1, keepdims=True)).astype(np.float32)

    def bend(self, p, few, mv):
        M = np.stack([np.concatenate([mv[n][0], mv[n][1][:, None]], 1) for n in self.names]).astype(np.float32)
        i, w = few
        A = np.einsum("nk,nkij->nij", w, M[i])
        return np.einsum("nij,nj->ni", A[..., :3], p.astype(np.float32)) + A[..., 3]

    def hard(self, p, mv, bone="head"):
        return p @ mv[bone][0].T + mv[bone][1]


def cloth(body, motion, frames, gusts, name, again=False):
    """The cloak and the two cloths of the belt, frame after frame. gusts: [(seconds, strength of the wind)], the wind blows to fremen.CLOAK's way."""
    n = body.who
    f = T.CACHE / f"{n}_{name}.npz"
    if f.exists() and not again:
        z = np.load(f)
        return [z[k] for k in "abc"], [z[f"u{k}"] for k in "abc"]
    b, K = body.suit.human.bones, F.CLOAK[n]
    mv0, _ = motion.at(0.0)
    N = len(body.suit.human.points)
    d = dict(k=body.k, joints={q: (mv0[q][0] @ b[q][1] + mv0[q][1], mv0[q][0] @ b[q][2] + mv0[q][1], mv0[q][0]) for q in body.names}, skin=(body.bend(*body.skin, mv0).astype(float), None))
    d["cage"] = (d["skin"][0][:N], body.cage[2])
    d["waist"] = float((mv0["spine1"][0] @ np.array([0, 0, body.suit.waist]) + mv0["spine1"][1])[2] - 0.02)
    sheets, flat = F.cut(n, d)
    out = lambda p: p + V.normals(p, body.cage[2]) * 0.015
    skins, moved = [], [[] for _ in sheets]
    for i in range(frames):
        mv, _ = motion.at(i / FPS)
        skins.append(out(body.bend(body.cage[0], body.cage[1], mv).astype(float)))
        rel = {q: (mv[q][0] @ mv0[q][0].T, mv[q][1] - mv[q][0] @ mv0[q][0].T @ mv0[q][1]) for q in ("head", "chest", "hips")}
        go = lambda p, q: p @ rel[q][0].T + rel[q][1]
        k = np.clip((sheets[0]["p"][:, 2] - d["joints"]["neck"][1][2] + 0.02) / 0.06, 0, 1)[:, None]
        moved[0].append(go(sheets[0]["p"], "chest") * (1 - k) + go(sheets[0]["p"], "head") * k)
        for j in (1, 2):
            moved[j].append(go(sheets[j]["p"], "hips"))
    r = D.fall_moving(sheets, (out(d["cage"][0]), body.cage[2]), skins, moved, SETTLE, (K["way"], K["wind"]), gusts, FPS)
    np.savez(f, **{k: np.asarray(v, np.float32) for k, v in zip("abc", r)}, **{f"u{k}": v for k, v in zip("abc", flat)})
    return [np.asarray(v, np.float32) for v in r], flat
