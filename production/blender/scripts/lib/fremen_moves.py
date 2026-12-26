"""What a Fremen does in the game: loops made for whoever plays, one after the other.

A motion gives, for a time in seconds, the turn and shift of every bone (human.turns). The body stays over the origin and
looks towards -y: the game moves it. Walking and running go by the distance covered: one loop is two steps of the game.
"""
from __future__ import annotations

import numpy as np

import human as H
from fremen_walk import two_bones

TAU = 2 * np.pi
ease = lambda s: np.clip(s, 0, 1) ** 2 * (3 - 2 * np.clip(s, 0, 1))
# seconds of a loop, metres it covers
LOOPS = dict(idle=(4.0, 0.0), walk=(0.60, 1.56), run=(0.44, 2.70), sandwalk=(3.2, 1.30), hang=(2.4, 0.0), ride=(2.0, 0.0), fall=(1.0, 0.0), pilot=(3.0, 0.0))
# how each foot goes, share of the loop on the ground; how high it lifts; how the hips bob; how far one leans; how the arms swing
GAIT = dict(walk=dict(ground=0.60, lift=0.14, bob=0.018, low=0.050, lean=0.13, swing=0.55, bent=0.35, wide=0.085, heel=20, push=42),
            run=dict(ground=0.36, lift=0.34, bob=0.040, low=0.085, lean=0.27, swing=0.85, bent=1.25, wide=0.055, heel=10, push=58),
            sandwalk=dict(ground=0.72, lift=0.03, bob=0.010, low=0.075, lean=0.16, swing=0.20, bent=0.45, wide=0.130, heel=4, push=22))


def wave(t, *points):
    """A smooth loop through (phase, value)."""
    x, y = np.array([p[0] for p in points], float), np.array([p[1] for p in points], float)
    g = np.linspace(0, 1, 241)[:-1]
    v = np.interp(g, np.r_[x[-1] - 1, x, x[0] + 1], np.r_[y[-1], y, y[0]])
    k = np.exp(-0.5 * (np.minimum(g, 1 - g) / 0.022) ** 2)
    v = np.real(np.fft.ifft(np.fft.fft(v) * np.fft.fft(k / k.sum())))
    return float(np.interp(t % 1.0, np.r_[g, 1], np.r_[v, v[0]]))


class Play:
    """who: carry is the hand that holds something ("R" a staff, "L" a jar, or nothing)."""

    def __init__(self, human, who, act):
        self.h, self.b, self.who, self.act = human, human.bones, who, act
        self.long, self.far = LOOPS[act]
        self.carry = dict(sentinel="R", elder="R", bearer="L")[who]
        self.stoop = dict(sentinel=0.0, bearer=0.0, elder=0.10)[who]
        b = self.b
        self.leg = {s: [np.linalg.norm(b[f"{q}.{s}"][2] - b[f"{q}.{s}"][1]) for q in ("thigh", "shin")] for s in "LR"}
        self.foot = {s: b[f"foot.{s}"][2] - b[f"foot.{s}"][1] for s in "LR"}
        self.sole = {s: float(b[f"toe.{s}"][1][2]) + 0.012 for s in "LR"}
        self.up = b["hips"][1][2] + 0.012

    # ---- a leg whose ball of the foot is there
    def _leg(self, aims, s, c, R0, ball, pitch, out, knee=(0.10, -1.0, 0.1)):
        b, e = self.b, 1 if s == "L" else -1
        f = self.foot[s]
        way = np.arctan2(f[0], -f[1])
        v = H.about((0, 0, 1), np.radians(e * out) - way) @ f
        ahead = np.array([v[0], v[1], 0.0]) / np.hypot(v[0], v[1])
        v = H.about(np.cross(ahead, (0, 0, 1)), -np.radians(pitch)) @ v
        hip = c + R0 @ (b[f"thigh.{s}"][1] - b["hips"][1])
        k, a = two_bones(hip, np.asarray(ball, float) - v, *self.leg[s], np.array([e * knee[0], knee[1], knee[2]]))
        back = lambda q: R0.T @ q
        aims[f"thigh.{s}"], aims[f"shin.{s}"], aims[f"foot.{s}"] = back(k - hip), back(a - k), back(v)
        aims[f"toe.{s}"] = back(ahead + (0, 0, -0.10 - 0.30 * max(np.sin(np.radians(pitch)), 0)))

    def holds(self, time):
        """How what the hand carries stands: the staff leans the way one goes, the jar swings."""
        q = (time / self.long) % 1.0
        if self.carry == "L":
            return H.about((1, 0, 0), dict(walk=0.16, run=0.34, sandwalk=0.06).get(self.act, 0.0) * np.sin(TAU * (q - 0.10)))
        lean = dict(walk=0.10, run=0.95, sandwalk=0.05).get(self.act, 0.0)
        return H.about((1, 0, 0), lean + 0.05 * (self.act in GAIT) * np.sin(TAU * q))

    def at(self, time):
        q = (time / self.long) % 1.0
        aims, twists, grip = {}, {}, dict(L=0.42, R=0.42)
        R0, c = np.eye(3), np.array([0.0, self.b["hips"][1][1], self.up])
        st = self.stoop
        breath = np.sin(TAU * q)
        if self.act in GAIT:
            g = GAIT[self.act]
            stride, on = self.far, g["ground"]
            bob = -g["bob"] * np.cos(2 * TAU * (q - (0.10 if self.act == "run" else 0.04)))
            c = c + (0.022 * np.sin(TAU * (q - 0.05)) * (self.act != "run"), 0.0, bob - g["low"])
            turn = 0.11 * np.cos(TAU * q) * (0.5 if self.act == "sandwalk" else 1.0)
            R0 = H.about((0, 0, 1), turn) @ H.about((0, 1, 0), 0.030 * np.sin(TAU * q))
            for s in "LR":
                p = (q + (0.0 if s == "L" else 0.5)) % 1.0
                e = 1 if s == "L" else -1
                half = 0.5 * stride * on
                if p < on:                                                        # on the sand: it goes back as fast as the body goes on
                    y, z = -half + stride * p, 0.0
                    r = p / on
                    pitch = -g["heel"] * (1 - ease(r / 0.18)) + g["push"] * ease((r - 0.62) / 0.38)
                else:
                    r = (p - on) / (1 - on)
                    d = stride * (1 - on)                                         # it leaves and lands without a jerk
                    y = half + d * r * (1 - r) * (1 - 2 * r) * 1.0 - 2 * half * ease(r)
                    z = g["lift"] * np.sin(np.pi * r ** 0.85) ** 1.25
                    pitch = g["push"] * (1 - ease(r / 0.55)) + (0.55 * g["push"] * np.sin(np.pi * min(r / 0.8, 1)) if self.act == "run" else 0.0) - g["heel"] * ease((r - 0.55) / 0.45)
                wide = g["wide"] + (0.09 * np.sin(np.pi * (p - on) / (1 - on)) if self.act == "sandwalk" and p > on else 0.0)
                ball = np.array([e * wide, y + c[1] - 0.045 - 0.10 * g["lean"], self.sole[s] + z + 0.045 * max(-np.sin(np.radians(pitch)), 0)])
                self._leg(aims, s, c, R0, ball, pitch, 7)
                a = np.cos(TAU * (q + (0.0 if s == "L" else 0.5) - 0.02))          # the arm goes against the leg
                sw = g["swing"] * a
                if s == self.carry:
                    if s == "R":                                                   # the staff, upright in front
                        aims["upperarm.R"], aims["forearm.R"], aims["hand.R"] = (-0.42, -0.30 - 0.16 * sw, -0.95), (-0.10, -0.92, 0.18 + 0.12 * sw), (0.10, -0.85, 0.35)
                        grip["R"] = 0.95
                    else:
                        aims["upperarm.L"], aims["forearm.L"], aims["hand.L"] = (0.24, 0.05 - 0.14 * sw, -1), (0.12, -0.12 - 0.16 * sw, -1), (0.05, -0.05, -1)
                        grip["L"] = 0.90
                else:
                    k = g["bent"]
                    aims[f"upperarm.{s}"] = (e * 0.24, 0.10 + 0.95 * sw, -1)
                    aims[f"forearm.{s}"] = (-e * 0.04 * k, -0.30 - 0.55 * k + 0.62 * sw, -1.0 + 0.80 * k - 0.30 * k * sw)
                    aims[f"hand.{s}"] = (-e * 0.03, -0.30 - 0.5 * k + 0.5 * sw, -1.0 + 0.75 * k)
                    grip[s] = 0.45 + 0.25 * (self.act == "run")
            l = g["lean"]
            aims.update({"spine1": (0, -0.6 * l, 1), "spine2": (0, -l - st, 1), "chest": (0, -1.05 * l - st, 1), "neck": (0, -0.55 * l - 3 * st, 1), "head": (0, -0.10 - 0.25 * l, 1)})
            twists.update(chest=-2.0 * np.degrees(turn), head=1.05 * np.degrees(turn))
        elif self.act == "idle":
            c = c + (0.020 + 0.006 * np.sin(TAU * q), 0.0, -0.016 - 0.003 * breath)
            for s, ball, out in (("L", (0.115, -0.16, 0), 12), ("R", (-0.145, 0.00, 0), 22)):
                self._leg(aims, s, c, R0, np.array([ball[0], ball[1] + c[1], self.sole[s]]), 0, out)
            aims.update({"spine2": (0.02, -0.03 - st, 1), "chest": (0.01, -0.03 - st + 0.012 * breath, 1), "neck": (0, -0.16 - 3 * st, 1), "head": (0.02, -0.07, 1)})
            twists["head"] = 9.0 * np.sin(TAU * q + 0.6)
            for s in "LR":
                e = 1 if s == "L" else -1
                aims[f"upperarm.{s}"], aims[f"forearm.{s}"], aims[f"hand.{s}"] = (e * 0.24, 0.02, -1), (e * 0.04, -0.34 - 0.02 * breath, -1), (0, -0.30, -1)
            if self.carry == "R":
                aims["upperarm.R"], aims["forearm.R"], aims["hand.R"] = (-0.46, -0.34, -0.90), (-0.08, -0.92, 0.30 + 0.01 * breath), (0.10, -0.85, 0.40)
                grip["R"] = 0.95
            else:
                aims["forearm.L"], aims["hand.L"], grip["L"] = (0.10, -0.12, -1), (0.05, -0.05, -1), 0.90
        elif self.act == "hang":                                                   # behind the edge of a ring, by two ropes
            sway = 0.05 * np.sin(TAU * q)
            c = c + (sway, 0.10, -0.10 + 0.012 * np.sin(2 * TAU * q))
            for s, ball, out in (("L", (0.17, -0.34, 0.10), 10), ("R", (-0.15, -0.30, 0.34), 14)):
                e = 1 if s == "L" else -1
                self._leg(aims, s, c, R0, np.array([ball[0], ball[1] + 0.02 * np.sin(TAU * q + e), self.sole[s] + ball[2]]), 28, out, knee=(0.55, -1.0, 0.2))
                aims[f"upperarm.{s}"], aims[f"forearm.{s}"], aims[f"hand.{s}"] = (e * 0.34 - sway, -0.86, 0.62), (-e * 0.05 - sway, -0.55, 1.0), (0, -0.5, 1)
                grip[s] = 0.97
            aims.update({"spine1": (-0.3 * sway, 0.02, 1), "spine2": (-0.5 * sway, -0.05, 1), "chest": (-sway, -0.12, 1), "neck": (0, 0.02, 1), "head": (0, 0.16, 1)})
        elif self.act == "ride":                                                   # on its back, held by the two ropes, leaning against them
            give = np.sin(2 * TAU * q)
            c = c + (0.03 * np.sin(TAU * q), 0.16, -0.215 + 0.028 * give)
            R0 = H.about((0, 0, 1), 0.30)
            for s, ball, out in (("L", (0.25, -0.30, 0), 14), ("R", (-0.25, 0.27, 0), 48)):
                self._leg(aims, s, c, R0, np.array([ball[0], ball[1], self.sole[s]]), 0, out, knee=(0.55, -1.0, 0.1))
            back = lambda v: R0.T @ np.asarray(v, float)
            for s in "LR":
                e = 1 if s == "L" else -1
                aims[f"upperarm.{s}"], aims[f"forearm.{s}"], aims[f"hand.{s}"] = back((e * 0.42, -0.62 - 0.05 * give, -0.80)), back((-e * 0.16, -1.0, -0.02 + 0.06 * give)), back((-e * 0.10, -1.0, -0.02))
                grip[s] = 0.97
            aims.update({"spine1": back((0, 0.12, 1)), "spine2": back((0, 0.10, 1)), "chest": back((0, 0.04 - 0.02 * give, 1)), "neck": back((0, -0.22, 1)), "head": back((0, -0.10, 1))})
            twists["head"] = -14 + 5 * np.sin(TAU * q)
        elif self.act == "fall":
            c = c + (0, 0, 0.05)
            R0 = H.about((1, 0, 0), 0.42) @ H.about((0, 1, 0), 0.16 * np.sin(TAU * q))
            for s in "LR":
                e = 1 if s == "L" else -1
                a = np.sin(TAU * q + (0 if s == "L" else 2.4))
                aims[f"upperarm.{s}"], aims[f"forearm.{s}"], aims[f"hand.{s}"] = (e * 1.0, -0.20 + 0.35 * a, 0.25 + 0.30 * a), (e * 0.75, -0.55 + 0.3 * a, 0.45), (e * 0.7, -0.5, 0.5)
                aims[f"thigh.{s}"], aims[f"shin.{s}"] = (e * 0.22, -0.48 + 0.42 * e * np.sin(TAU * q), -1), (e * 0.10, 0.55 + 0.35 * a, -0.9)
                aims[f"foot.{s}"], aims[f"toe.{s}"] = (e * 0.1, -0.55, -0.85), (e * 0.1, -0.6, -0.8)
                grip[s] = 0.15
            aims.update({"spine2": (0, 0.02, 1), "chest": (0, 0.06, 1), "neck": (0, -0.25, 1), "head": (0, -0.30, 1)})
        elif self.act == "pilot":                                                  # seated: the hips are 0.42 m over the floor
            c = np.array([0.0, 0.0, 0.42])
            for s in "LR":
                e = 1 if s == "L" else -1
                self._leg(aims, s, c, R0, np.array([e * 0.15, -0.66, self.sole[s] + 0.03]), 12, 6, knee=(0.18, -0.2, 1.0))
                a = 0.03 * np.sin(TAU * q + (0 if s == "L" else 1.7))
                aims[f"upperarm.{s}"], aims[f"forearm.{s}"], aims[f"hand.{s}"] = (e * 0.24, -0.50 + a, -0.92), (-e * 0.10, -1.0, 0.10 + a), (-e * 0.05, -0.92, 0.36)
                grip[s] = 0.92
            aims.update({"spine1": (0, 0.16, 1), "spine2": (0, 0.14, 1), "chest": (0, 0.06 + 0.010 * breath, 1), "neck": (0, -0.20, 1), "head": (0, -0.06, 1)})
            twists["head"] = 7 * np.sin(TAU * q)
        return self.turns(aims, twists, (R0, c), grip)

    def turns(self, aims, twists, root, grip):
        """grip: how closed each hand is, 0..1."""
        spins = {}
        for e, m in grip.items():
            spins.update(H.fist(self.b, e, m))
        return H.turns(self.b, aims, twists, root, spins)
