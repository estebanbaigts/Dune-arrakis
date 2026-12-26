"""What one does with an arm, second by second: take it out, shoot, load it, put it on one's back. The loading is the game's own score
(src/experience/arms/Loading.ts, through pull_arms.mjs), and so are the times of each arm (kinds.ts).

    play = Play("breaker", meta, common)
    s = play.at(t)          the arm, its pieces (matrices, in the axes of the game), both hands, the flame, what falls
    play.heard              (seconds, what) for every sound"""
from __future__ import annotations

import math

import numpy as np

DRAW_AT, FALL = 0.25, 9.81
PORTS = dict(breaker=((-0.026, 0.084, 0.04), (-1.3, 1.4, -0.3)), needle=((-0.024, 0.086, -0.01), (-1.0, 1.5, -0.4)), rattle=((-0.024, 0.062, 0.05), (-1.2, 0.9, 0.3)))
MUZZLES = dict(breaker=(0, 0.08, 0.525), needle=(0, 0.078, 0.925), rattle=(0, 0.088, 0.25))
DRAWN = dict(at=(-0.05, -0.34, -0.12), up=-0.75, left=-0.25, over=-0.4)                 # "at": x is the left of the arm


def soft(t):
    t = min(max(t, 0.0), 1.0)
    return t * t * t * (t * (6 * t - 15) + 10)


def smooth(x, a, b):
    t = min(max((x - a) / (b - a), 0.0), 1.0)
    return t * t * (3 - 2 * t)


def along(line, t, i=1):
    if not line:
        return 0.0
    k = 0
    while k < len(line) and line[k][0] <= t:
        k += 1
    if k == 0:
        return line[0][i]
    if k == len(line):
        return line[k - 1][i]
    a, b = line[k - 1], line[k]
    return a[i] + (b[i] - a[i]) * soft((t - a[0]) / (b[0] - a[0]))


# ---- 4 x 4, axes of the game: x left, y up, z to the muzzle
def move(x=0.0, y=0.0, z=0.0):
    m = np.eye(4)
    m[:3, 3] = x, y, z
    return m


def rot(axis, a):
    c, s = math.cos(a), math.sin(a)
    m = np.eye(4)
    i, j = dict(x=(1, 2), y=(2, 0), z=(0, 1))[axis]
    m[i, i] = m[j, j] = c
    m[i, j], m[j, i] = -s, s
    return m


def about(y, z, a):
    return move(0, y, z) @ rot("x", a) @ move(0, -y, -z)


class Play:
    def __init__(self, kind, meta, common):
        self.kind, self.meta, self.common = kind, meta, common
        r, self.score = meta["rules"], meta["score"]
        self.draws, self.loads = r["draws"] * 1.5, r["loads"]
        t = DRAW_AT + self.draws + 0.35
        shots = []
        if kind == "breaker":
            for burst in range(3):
                shots += [t + burst * 0.48 + i / r["rate"] for i in range(3)]
        elif kind == "needle":
            shots = [t, t + r["rests"] + 0.15]
        else:
            shots = [t + i / r["rate"] for i in range(20)]
        self.shots = shots
        self.load_from = shots[-1] + (r["rests"] + 0.2 if kind == "needle" else 0.45)
        self.away_from = self.load_from + self.loads + 0.55
        self.long = self.away_from + 0.65
        self.heard = [(DRAW_AT, "draw")] + [(s, "shot") for s in shots]
        if kind == "needle":
            for s in shots:                                                            # the lever after each shot
                for at, what in ((0.27, "latch"), (0.42, "rack"), (0.70, "wakes"), (0.80, "home")):
                    self.heard.append((s + at * r["rests"], what))
        self.heard += [(self.load_from + k * self.loads, what) for k, what in self.score["heard"]]
        self.heard.append((self.away_from, "away"))

    def loading(self, t):
        k = (t - self.load_from) / self.loads
        return k if 0.0 <= k < 1.0 else None

    def reach(self, goes, t, home):
        """Where a hand is then, and how it lies; `home`: where it holds the arm."""
        lie = lambda g: g[2] if len(g) > 2 else home
        k = 0
        while k < len(goes) and goes[k][0] <= t:
            k += 1
        if not goes:
            a = b = None
        else:
            a, b = goes[max(k - 1, 0)], goes[min(k, len(goes) - 1)]
        fa, fb = (lie(a) if a else home), (lie(b) if b else home)
        s = soft((t - a[0]) / (b[0] - a[0])) if a and b and b[0] > a[0] else 1.0
        V = lambda x: np.asarray(x, float)
        unit = lambda v: v / np.linalg.norm(v)
        pa = V(a[1] if a and a[1] is not None else home["at"])
        pb = V(b[1] if b and b[1] is not None else home["at"])
        return dict(at=pa + (pb - pa) * s, thumb=unit(unit(V(fa["thumb"])) * (1 - s) + unit(V(fb["thumb"])) * s),
                    along=unit(unit(V(fa["along"])) * (1 - s) + unit(V(fb["along"])) * s), was=fa["hold"], hold=fb["hold"], closed=s)

    def at(self, t):
        kind, score, rules = self.kind, self.score, self.meta["rules"]
        kick = rules["kick"]
        load = self.loading(t)
        fired = [s for s in self.shots if s <= t]
        since = t - fired[-1] if fired else 99.0
        cycles = since / rules["rests"] if kind == "needle" and load is None and since < rules["rests"] else None
        holds = {name: k for k, name in self.hold_names().items()}

        # ---- the arm: drawn, thrown back by each shot, leant over to be loaded, put away
        out = smooth(t, DRAW_AT, DRAW_AT + self.draws) * (1 - smooth(t, self.away_from, self.away_from + 0.55))
        back = sum(kick["back"] * math.exp(-(t - s) * 13) * min((t - s) * 60, 1) for s in fired)
        jump = sum(kick["jumps"] * math.exp(-(t - s) * 9) * min((t - s) * 45, 1) for s in fired)
        twist = sum(kick["jumps"] * 0.45 * math.sin(i * 7.3) * math.exp(-(t - s) * 9) for i, s in enumerate(fired))
        back, jump = min(back, 2.2 * kick["back"]), min(jump, 2.2 * kick["jumps"])
        at, up, left, over = np.zeros(3), 0.0, 0.0, 0.0
        at += np.array(DRAWN["at"]) * (1 - out)
        up += DRAWN["up"] * (1 - out)
        left += DRAWN["left"] * (1 - out)
        over += DRAWN["over"] * (1 - out)
        line = score["tilt"] if load is not None else (self.meta["cycle"] or {}).get("tilt") if cycles is not None else None
        if line:
            when = load if load is not None else cycles
            x, y, z, u, l, o = (along(line, when, i) for i in range(1, 7))
            at += (-x, y, z)                                                           # the score says "to the right"
            up, left, over = up + u, left + l, over + o
        if load is not None:
            for when, hard in score["jolts"]:
                d = t - (self.load_from + when * self.loads)
                if d > 0:
                    jump += 0.03 * hard * math.exp(-d * 9) * min(d * 45, 1)
                    back -= 0.012 * hard * math.exp(-d * 13)
        at[2] -= back
        arm = move(*at) @ rot("y", left + twist) @ rot("x", -(up + jump)) @ rot("z", over)

        # ---- its pieces
        parts = {}
        lever = along(score["bolt"], load) if load is not None else along(self.meta["cycle"]["bolt"], cycles) if cycles is not None else 0.0
        if kind == "breaker":
            parts["bolt"] = move(0, 0, -0.034 * max(lever, 1 - smooth(since, 0.012, 0.09)))
        elif kind == "rattle":
            parts["bolt"] = move(0, 0.088, -0.06) @ rot("x", -0.22 * max(lever, 1 - smooth(since, 0.01, 0.07))) @ move(0, -0.088, 0.06)
        else:
            parts["bolt"] = move(0, 0.078, -0.046 * max(lever - 1, 0)) @ rot("z", -0.95 * min(lever, 1)) @ move(0, -0.078, 0)
        pressed = any(-0.03 < t - s < 0.05 for s in self.shots)
        parts["trigger"] = move(0, 0, -0.006 if pressed else 0.0)

        # ---- the hands
        held, right_home = self.meta["held"], self.meta["right"]
        left_hand = self.reach(score["left"] if load is not None else [], load or 0.0, held["left"])
        if cycles is None:
            right_hand = self.reach(score["right"] if load is not None else [], load or 0.0, right_home)
        else:
            right_hand = self.reach(self.meta["cycle"]["right"], cycles, right_home)
        for h in (left_hand, right_hand):
            h["was"], h["hold"] = holds[h["was"]["fingers"].__str__()], holds[h["hold"]["fingers"].__str__()]

        # ---- what holds the rounds
        rounds = score["store"]
        store, gone = np.zeros(3), False
        if load is not None:
            gone = rounds["falls"] <= load < rounds["comes"]
            if load < rounds["falls"] or rounds["comes"] <= load < rounds["home"]:
                store = left_hand["at"] - np.asarray(rounds["grip"])
            if load < rounds["falls"] and (kind == "rattle" or store[1] > -0.012):
                store = np.zeros(3)
        held_m = np.eye(4)
        if kind == "rattle":
            wz, wy, _ = self.common["wheel"]
            turned = sum(min((t - s) * 30, 1) for s in fired)
            if load is not None:
                turned += along(score["spin"], load)
            elif t > self.load_from:
                turned += along(score["spin"], 1.0)
            held_m = about(wy * 1e-3, wz * 1e-3, turned * math.pi / 6)
            bore = self.common["bore"] * 1e-3
            parts["spin"] = move(0, bore, 0) @ rot("z", turned * math.pi / 3) @ move(0, -bore, 0)
            hz, hy = self.common["hinge"]
            parts["lid"] = about(hy * 1e-3, hz * 1e-3, 1.5 * along(score["lid"], load) if load is not None else 0.0)
        parts["store"] = move(*store) @ held_m

        # ---- the one that was thrown away, falling
        thrown = None
        d = t - (self.load_from + rounds["falls"] * self.loads)
        if 0 <= d < 1.2:
            v = np.asarray(rounds["thrown"], float)
            heart = np.asarray(rounds["heart"], float)
            thrown = move(*(v * d + (0, -0.5 * FALL * d * d, 0))) @ move(*heart) @ rot("x", 7.0 * d) @ rot("z", 4.0 * d) @ move(*-heart)

        # ---- the cases of the rounds
        cases = []
        port, goes = (np.asarray(v, float) for v in PORTS[kind])
        if kind == "needle":
            born = [s + 0.62 * rules["rests"] for s in self.shots]
        else:
            born = self.shots
        for i, s in enumerate(born):
            d = t - s
            if 0 <= d < 0.7:
                v = goes * (0.8 + 0.4 * ((i * 0.618) % 1))
                cases.append((port + v * d + (0, -0.5 * FALL * d * d, 0), 18.0 * d + i))

        charge = 1.0 - len(fired) / rules["holds"]
        if load is not None and load > rounds["comes"] or t >= self.load_from + self.loads:
            charge = 1.0
        return dict(arm=arm, parts=parts, left=left_hand, right=right_hand, gone=gone, thrown=thrown, cases=cases, charge=charge,
                    flash=since < 0.035 and len(fired), shot=len(fired), muzzle=np.asarray(MUZZLES[kind], float))

    def hold_names(self):
        return {name: h["fingers"].__str__() for name, h in self.common["holds"].items()}
