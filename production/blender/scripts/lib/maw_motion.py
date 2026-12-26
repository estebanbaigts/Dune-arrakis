"""How the Gouffre moves. Plain numpy, no Blender. Seconds, and units of ten metres.

It came down through the sand like a screw, and that is how it comes up:

    Rise     26 s   the point of its shell goes through the sand, turning; 1 600 metres in nine seconds; it stops, leans back, its door opens, two eyes look out,
                    then nine arms burst out one after the other and come down on the plain
    Watch    12 s   it breathes, looks round, feels the sand; the end of it is its beginning
    Roar      8 s   it rears up, opens its mouth: its throat turns
    Strike    9 s   its longest arm rises, and falls straight ahead, 1 500 metres long
    Swallow  11 s   the arm in the middle brings to its mouth what it holds
    Sink     15 s   its arms go in, its door shuts, it screws itself back into the ground

Each of them starts and ends as Watch starts, but Rise starts and Sink ends under the sand. Still, door shut (shut()), it is what swims: only the point of its shell
is out, that turns.

The arms are lines of a given length. Where they go is drawn by a few places on their way (a path); one pose becomes the next first at the root, then further and
further along, so that they whip. An arm that is still in the shell lies along the turns of it.
"""
from __future__ import annotations

import math

import numba as nb
import numpy as np
from scipy.interpolate import PchipInterpolator

import maw_body as M
from gouffre_shapes import bump, curve, rgb, step, unit

SPACING = 1.0
KNOTS = 11                                                           # places on the way of an arm, outside
LASTS = dict(Rise=26.0, Watch=12.0, Roar=8.0, Strike=9.0, Swallow=11.0, Sink=15.0)
RAISED, HOOK = (1, 7), -0.24                                         # these two stand up when it watches, their end bent like a scythe
DEEP = -186.0                                                        # how deep the plain it stands on is when nothing of it shows


def keyed(*pairs):
    """A value that goes through these: (second, value)."""
    t, v = zip(*pairs)
    f = PchipInterpolator(t, np.array(v, float))
    return lambda x: f(np.clip(x, t[0], t[-1]))


# ---------------------------------------------------------------- matrices ---
def about(at, axis, angle):
    """Turned round a line: a matrix, 4 x 4."""
    x, y, z = unit(np.asarray(axis, float))
    c, s, k = math.cos(angle), math.sin(angle), 1 - math.cos(angle)
    R = np.array([[c + x * x * k, x * y * k - z * s, x * z * k + y * s], [y * x * k + z * s, c + y * y * k, y * z * k - x * s], [z * x * k - y * s, z * y * k + x * s, c + z * z * k]])
    m = np.eye(4)
    m[:3, :3], m[:3, 3] = R, np.asarray(at, float) - R @ np.asarray(at, float)
    return m


def shifted(x, y, z):
    m = np.eye(4)
    m[:3, 3] = x, y, z
    return m


def moved(V, m):
    return (V @ m[:3, :3].T + m[:3, 3]).astype(np.float32)


def deeper(f):
    """What is deeper in the shell, by that many radians: the same, turned round its axis and smaller."""
    k, c, s = math.exp(-M.GROWS * f), math.cos(-f), math.sin(-f)
    m = np.eye(4)
    m[:3, :3] = k * M.TILT @ np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]]) @ M.TILT.T
    m[:3, 3] = M.APEX - m[:3, :3] @ M.APEX
    return m


def stands(rise=0.0, turn=0.0, lean=M.LEAN, lurch=0.0, roll=0.0):
    """Its body: how high, how far it has turned round its axis (radians), how it leans, how far it has moved ahead."""
    y = (0, 1, 0)
    return shifted(lurch, 0, rise) @ about((0, 0, 0), (1, 0, 0), roll) @ about((0, 0, 0), y, lean) @ about((0, 0, 0), (0, 0, 1), turn) @ about((0, 0, 0), y, -M.LEAN)


def pieces(gape=0.0, door=0.4, lids=(0.0, 0.0), screw=0.0, gaze=(0.0, 0.0), back=0.0, arms=1.0):
    """What each piece does in the axes of the body, itself at rest: {bone: matrix}. gape: its mouth, 0 shut, 1 wide open. door: 0 open, 1 shut (0.4 at rest).
    lids: 0 open, 1 shut. screw: how far its throat has turned (radians). gaze: how far its eyes look to its left, and up (radians).
    back: how far its head has gone back into its shell (radians round its axis). arms: 1 when they are out: the leaves in their way are drawn right back."""
    out = {k: np.eye(4) for k in ("shell", "head")}
    ahead = M.turned(rgb(0, 0, 1.0))
    for i in range(M.LEAVES):
        far = math.cos(M.pin(i)[1] + 0.5 * M.SWEEP + math.pi / 2)                                   # 1: right under its mouth
        away = float(step(-0.25, 0.15, far)) * arms
        out["leaf_%d" % i] = deeper(0.42 * away) @ about(M.out_of(M.pin(i)[0]), ahead, door * M.SHUT * (1 - away) - M.HALF)
    for i in range(M.BLADES):
        at, axis = M.hinge_of_blade(i)
        g = float(np.clip(gape * 1.25 - 0.25 * ((i * 3) % M.BLADES) / M.BLADES, 0, 1))               # one after the other
        out["beak_%d" % i] = about(M.out_of(at), M.turned(axis), math.radians((92, 74, 104, 104, 104, 104, 74)[i]) * g)
    out["throat"] = about(M.out_of(M.MOUTH), ahead, screw)
    for k, lid in zip("lr", lids):
        at, axis = M.hinge_of_lid(k)
        out["lid_" + k] = about(M.out_of(at), M.turned(axis), 1.55 * lid)
        out["eye_" + k] = about(M.out_of(at), M.turned(rgb(0, 1, 0)), gaze[0]) @ about(M.out_of(at), M.turned(rgb(1, 0, 0)), -gaze[1])
    if back:
        m = deeper(back)
        for k in out:
            if not k.startswith(("leaf", "shell")):
                out[k] = m @ out[k]
    return out


# -------------------------------------------------------------- the arms ---
C0 = M.DOOR[0]                                                       # the middle of its door, at rest; ahead of it, to its left
OUT = unit(M.DOOR[3] * (1, 1, 0))
LEFT = rgb(-OUT[1], OUT[0], 0)


def place(a, l, z):
    """A place in front of its door: how far to the left (radians), how far, how high."""
    return rgb(*(C0 + l * (math.cos(a) * OUT + math.sin(a) * LEFT))[:2], z)


def spread(points, long):
    """A path as KNOTS places at equal distances, along the length that is out."""
    p, _, far = curve(points, 300)
    s = np.linspace(0, far, 300)
    return np.stack([np.interp(np.linspace(0, 1, KNOTS) * min(far, long), s, p[:, k]) for k in range(3)], 1)


def _rnd(i, k):
    return np.random.default_rng(500 + 17 * i + k)


def lies(i, wander=0.3, k=0):
    """On the sand."""
    a, long, _ = M.ARMS[i]
    r = _rnd(i, k)
    bow, L = r.uniform(-wander, wander), long
    return spread([place(a, 26, 6.0 + 2.5 * abs(a)), place(a + 0.3 * bow, 0.40 * L, 7 + 5 * r.random()), place(a + 0.8 * bow, 0.58 * L, 3.5), place(a + bow, 0.76 * L, 6.0), place(a + 0.6 * bow, 0.92 * L, 1.5), place(a + 0.1 * bow, 1.04 * L, -4)], long - 22)


def stands_up(i, high=1.0, lean=0.0, curl=1.0):
    """Raised, its end curled over. lean: how far it is brought towards the middle (radians)."""
    a, long, _ = M.ARMS[i]
    sg, h, c = (1 if a > 0 else -1), high * (long / 178) ** 0.75, curl
    a = a - sg * lean
    return spread([place(a, 28, 20), place(a, 50, 34 * h), place(a - 0.02 * sg, 63, 68 * h), place(a - 0.04 * sg, 65, 106 * h), place(a - 0.08 * sg * c, 68, 138 * h), place(a - 0.16 * sg * c, 74, 166 * h), place(a - 0.24 * sg * c, 82, 192 * h)], long - 22)


def bursts(i, wide=1.15):
    """Just out of the door: thrown up and ahead."""
    a, long, _ = M.ARMS[i]
    L = long / 116
    return spread([place(a, 24, 18), place(a * wide, 42, 34 * L), place(a * wide, 62, 56 * L), place(a * wide, 86, 70 * L), place(a * wide, 112, 70 * L), place(a * wide, 138, 56 * L)], long - 22)


def arches(i, high=1.0):
    """Its middle lifted, its end still on the sand: it pushes."""
    a, long, _ = M.ARMS[i]
    return spread([place(a, 25, 18 + 6 * high), place(a, 0.34 * long, 20 + 24 * high), place(a, 0.52 * long, 14 + 20 * high), place(a, 0.68 * long, 5), place(a, 0.84 * long, 3.0), place(a, 1.0 * long, -2)], long - 22)


def makes_way(i):
    """Flat, and drawn aside: nothing in front of its mouth."""
    a, long, _ = M.ARMS[i]
    b = a + (0.55 if a > 0.2 else -0.55 if a < -0.2 else 0.0)
    return spread([place(a, 25, 5.0 + 2 * abs(a)), place(0.7 * a + 0.3 * b, 0.36 * long, 3.5), place(0.35 * a + 0.65 * b, 0.55 * long, 3.0), place(b, 0.74 * long, 4.0), place(b, 0.90 * long, 2.0), place(b, 1.04 * long, -2)], long - 22)


def falls(i, a=0.0):
    """Straight ahead, flat on the plain."""
    long = M.ARMS[i][1]
    a0 = M.ARMS[i][0]
    return spread([place(a0 * 0.8, 24, 21), place(0.55 * a0 + 0.45 * a, 44, 15), place(0.25 * a0 + 0.75 * a, 70, 7), place(a, 100, 3.5), place(a, 130, 3.0), place(a, long, 1.0), place(a, long + 12, 0.5)], long - 22)


def winds_up(i, a=0.0):
    """Drawn back over its shell, before it falls."""
    a0, long, _ = M.ARMS[i]
    return spread([place(a0 * 0.95, 26, 30), place(a0 * 0.85, 34, 66), place(a0 * 0.72, 30, 104), place(a0 * 0.55, 18, 140), place(a0 * 0.35, 6, 168), place(a0 * 0.1, 6, 192), place(0, 22, 206)], long - 22)


# What the arm in the middle holds, on its way to the mouth: seconds of Swallow; ahead of the door, to its left, above the plain
HELD = ((0.0, (92, 0, 3.0)), (0.9, (92, 0, 3.0)), (2.0, (88, 5, 24)), (3.2, (76, 12, 56)), (4.3, (62, 9, 64)), (5.4, (46, 2, 45)), (6.3, (32, 0, 30)), (7.0, (20, 0, 26)), (8.0, (-14, 0, 25)))
_held = PchipInterpolator([k for k, _ in HELD], np.array([v for _, v in HELD], float))


def held(t):
    """Where that is, in the axes of the Gouffre."""
    l, s, z = _held(np.clip(t, 0, 8.0))
    return rgb(*(C0 + l * OUT + s * LEFT)[:2], z)


def brings(i, t):
    """An arm that holds something: it goes under it, and its end closes over it."""
    long = M.ARMS[i][1]
    q = held(t)
    l = max(float(np.linalg.norm((q - C0)[:2])), 1.0)
    way = unit((q - C0) * (1, 1, 0) + 1e-6)
    side = rgb(-way[1], way[0], 0)
    slack = max(long - 40 - np.linalg.norm(q - place(0, 24, 14)), 0)                       # it is too long for that: it hangs in a loop
    mid = 0.5 * (q + place(0, 24, 14)) + side * 0.24 * slack + rgb(0, 0, -0.10 * slack)
    mid[2] = max(mid[2], 5.0)
    end = q - rgb(0, 0, 5.5)
    return spread([place(0, 24, 13), mid, end - 8 * way, end + 5 * way + rgb(0, 0, 0.5), q + 8 * way + rgb(0, 0, 3), q + 2 * way + 4 * side + rgb(0, 0, 9), q - 6 * way + rgb(0, 0, 8)], long - 22)


@nb.njit(cache=True, fastmath=True)
def _carried(T, n0):
    """A back for every place of a line, that turns no more than it has to."""
    n = np.empty_like(T)
    v = n0 - T[0] * (n0 * T[0]).sum()
    n[0] = v / np.sqrt((v * v).sum() + 1e-12)
    for i in range(1, len(T)):
        v = n[i - 1] - T[i] * (n[i - 1] * T[i]).sum()
        n[i] = v / np.sqrt((v * v).sum() + 1e-12)
    return n


def _inside(i, n=190, middle=False):
    """The way back into the shell from the root of an arm, along its turns: places one unit apart, axes of the body. middle: the same in the middle of the tube."""
    x, y, z = M.root(i)
    f = -0.10 + z / (M.FAR * 1.28) - np.linspace(0, 17, 2000)
    k, (o, T, up) = M.grown(f), M.along(f)
    V = M.stand(M.middle(f) - (x * k)[:, None] * o + (y * k)[:, None] * up)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(V, axis=0), axis=1))])
    V = M.stand(M.middle(f)) if middle else V - V[0] + M.out_of(M.root(i))
    return np.stack([np.interp(np.arange(n) * SPACING, s, V[:, e]) for e in range(3)], 1)


INSIDE = [_inside(i) for i in range(len(M.ARMS))]


def line(i, knots, out=1.0, body=np.eye(4), back=0.0, curl=0.0, after=0.42):
    """An arm as it lies: through these places, as far out of the door as that (1: all of it). curl: how much its end is rolled up, over its back (1: a turn and a
    half; below zero: over its belly), from `after` of its length on."""
    long = M.ARMS[i][1]
    a = M.ARMS[i][0]
    m = body @ deeper(back)
    first = M.root(i) + rgb(4 * math.sin(a), -4.0, 13.0)
    base = moved(np.stack([M.out_of(M.root(i)), M.out_of(first)]), m).astype(float)
    p, _, far = curve(np.concatenate([base, knots[1:]]), 420)
    s = np.linspace(0, far, len(p))
    end = unit(p[-1] - p[-6])
    n = int(long / SPACING) + 1
    w = np.linspace(0, long, n) - (1 - out) * long
    q = np.stack([np.interp(np.clip(w, 0, far), s, p[:, k]) for k in range(3)], 1) + np.maximum(w - far, 0)[:, None] * end
    if out < 1:
        deep = moved(INSIDE[i], m).astype(float)
        v = np.stack([np.interp(-w, np.arange(len(deep)) * SPACING, deep[:, k]) for k in range(3)], 1)
        q = np.where((w < 0)[:, None], v, q)
    T = unit(np.gradient(q, axis=0))
    N = _carried(T, unit(m[:3, :3] @ M.turned(rgb(0, 1.0, 0))))
    if curl:
        x = np.clip((np.linspace(0, 1, n) - after) / (1 - after), 0, 1)
        a = 3 * np.pi * curl * x ** 1.7
        D = np.cos(a)[:, None] * T + np.sin(a)[:, None] * N
        N = np.cos(a)[:, None] * N - np.sin(a)[:, None] * T
        q = q[0] + np.concatenate([[(0, 0, 0)], np.cumsum(0.5 * (D[1:] + D[:-1]) * (long / (n - 1)), axis=0)])
    line_ = M.Line(q, N, long)
    line_.inside, line_.within = (1 - out) * long, m                                      # how much of it is still in the shell; where the shell and its head are
    return line_


def travelled(keys, t, lag=0.65):
    """Places of an arm that goes from one pose to the next: (second, places) one after the other. Its end follows its root by `lag` seconds."""
    when = np.array([k for k, _ in keys], float)
    P = np.array([p for _, p in keys])
    out = np.empty((KNOTS, 3))
    for j in range(KNOTS):
        x = np.clip(t - lag * (j / (KNOTS - 1)) ** 1.2, when[0], when[-1])
        out[j] = PchipInterpolator(when, P[:, j])(x) if len(when) > 1 else P[0, j]
    return out


def restless(i, knots, t, much=1.0):
    """It is never quite still. The same every twelve seconds."""
    w = 2 * np.pi / LASTS["Watch"]
    u = np.linspace(0, 1, KNOTS)
    a = M.ARMS[i][0]
    side = -math.sin(a) * OUT + math.cos(a) * LEFT
    up = i in RAISED
    free = u ** 1.4 * much * (6.0 if up else 2.4)
    s = np.sin(w * (1 + i % 2) * t + 1.7 * i - 3.2 * u) + 0.45 * np.sin(w * 3 * t + 2.9 * i - 5.0 * u)
    z = np.sin(w * 2 * t + 0.9 * i - 2.4 * u) * (0.7 if up else 0.18)
    return knots + (free * s)[:, None] * side + (free * z)[:, None] * rgb(0, 0, 1.0)


# ------------------------------------------------------------- the moments ---
class Now:
    """Everything it does at one moment: its body in the axes of the place (a matrix), its pieces in the axes of its body, the lines of its arms."""

    def __init__(self, body, bones, arms, **more):
        self.body, self.bones, self.arms = body, bones, arms
        self.__dict__.update(more)

    @classmethod
    def at_rest(cls, **pose):
        return cls(np.eye(4), pieces(**pose), [line(i, stands_up(i) if i in RAISED else lies(i), curl=HOOK * (i in RAISED), after=0.5) for i in range(len(M.ARMS))])


def shut(rise=0.0, turn=0.0):
    """Door shut, everything inside: how it travels under the sand."""
    b = stands(rise, turn, 0.0)
    return Now(b, pieces(door=1.0, lids=(1, 1), back=0.95, arms=0.0), [line(i, lies(i), 0.0, b, 0.95) for i in range(len(M.ARMS))], rise=rise, turn=turn)


HOME = [stands_up(i) if i in RAISED else lies(i) for i in range(len(M.ARMS))]


def _watching(t):
    """What its head does as it watches; t: seconds of Watch."""
    w = 2 * np.pi / LASTS["Watch"]
    look = keyed((0, 0.0), (1.5, 0.0), (2.0, 0.42), (4.4, 0.38), (4.8, -0.36), (7.6, -0.30), (8.1, 0.05), (10.4, 0.0), (12.0, 0.0))
    high = keyed((0, 0.0), (2.0, 0.05), (4.8, -0.16), (8.1, -0.12), (10.0, 0.0), (12.0, 0.0))
    blink = max(math.exp(-((t - 4.62) / 0.13) ** 2), math.exp(-((t - 9.3) / 0.13) ** 2))
    other = max(math.exp(-((t - 4.68) / 0.13) ** 2), math.exp(-((t - 9.38) / 0.13) ** 2))
    return dict(gaze=(float(look(t)), float(high(t))), lids=(0.95 * blink, 0.95 * other), gape=0.10 + 0.07 * math.sin(2 * w * t), door=0.40 + 0.04 * math.sin(2 * w * t + 1), screw=w * t), dict(
        rise=0.35 * math.sin(2 * w * t), lean=M.LEAN + math.radians(0.55) * math.sin(2 * w * t + 0.8), roll=math.radians(0.35) * math.sin(w * t))


def watch(t):
    pose, stand = _watching(t % LASTS["Watch"])
    b = stands(**stand)
    feel = lies(3, 0.5, 1)
    feel[4:, 2] += np.linspace(0, 1, KNOTS - 4) ** 0.8 * 26
    arms = []
    for i in range(len(M.ARMS)):
        k = HOME[i]
        if i == 3:                                                               # one of them feels the way
            k = k + (feel - k) * float(step(1.0, 4.0, t % 12) * step(10.5, 7.0, t % 12))
        c = HOOK + 0.05 * math.sin(2 * np.pi * t / 12 * 2 + i) - 0.05 * math.sin(i) if i in RAISED else 0.0
        arms.append(line(i, restless(i, k, t), 1.0, b, curl=c, after=0.5))
    return Now(b, pieces(**pose), arms, **stand)


# Rise: how high, how far it still has to turn, how it leans
STOPS = 11.0
_rise = keyed((0.0, DEEP - 8), (1.6, DEEP - 3), (2.6, DEEP + 16), (4.0, -140.0), (6.0, -92.0), (8.0, -44.0), (9.6, -13.0), (10.6, 1.6), (11.2, 0.6), (12.0, 0.0), (26.0, 0.0))
_turn = keyed((0.0, -6.35), (1.6, -5.95), (2.6, -5.40), (4.0, -4.50), (6.0, -3.05), (8.0, -1.60), (9.6, -0.52), (10.9, -0.03), (11.8, 0.0), (26.0, 0.0))
_lean = keyed((0.0, 0.0), (10.3, 0.0), (12.2, -13.2), (13.4, -10.2), (14.6, -11.0), (17.0, -13.5), (19.6, -9.8), (22.0, -11.2), (24.0, -11.0), (26.0, -11.0))
_door = keyed((0.0, 1.0), (12.5, 1.0), (13.0, 0.90), (14.2, 0.33), (15.0, 0.40), (26.0, 0.40))
_back = keyed((0.0, 0.95), (12.7, 0.95), (14.6, 0.0), (26.0, 0.0))
_lid_l = keyed((0.0, 1.0), (13.75, 1.0), (14.15, 0.0), (26.0, 0.0))
_lid_r = keyed((0.0, 1.0), (14.10, 1.0), (14.55, 0.0), (26.0, 0.0))
_rise_gape = keyed((0.0, 0.0), (15.0, 0.0), (17.2, 0.80), (19.6, 0.50), (22.0, 0.14), (26.0, 0.10))
_screw_rise = keyed((0.0, -4 * np.pi), (14.5, -4 * np.pi), (17.0, -3 * np.pi), (21.0, -0.7 * np.pi), (26.0, 0.0))
ORDER = (4, 2, 6, 7, 1, 3, 5, 0, 8)                                       # which arm comes out first, second...
OUTS = {i: 14.4 + 0.42 * k for k, i in enumerate(ORDER)}
HANGS, DROPS, LATE = 2.35, 2.15, 0.75                                     # seconds an arm takes to stand out, to fall; how much later its tip does
SLAM = {i: OUTS[i] + HANGS + DROPS for i in ORDER if i not in RAISED}       # when each of them meets the sand, near its root


def rise(t):
    after = float(step(22.0, 26.0, t))                                        # from there on it watches
    pose, stand = _watching(0.0)
    b = stands(float(_rise(t)) + after * stand["rise"], float(_turn(t)), math.radians(float(_lean(t))) + after * (stand["lean"] - M.LEAN), 0.0, after * stand["roll"])
    bk = float(_back(t))
    bones = pieces(float(_rise_gape(t)), float(_door(t)) + after * (pose["door"] - 0.40), (float(_lid_l(t)), float(_lid_r(t))), float(_screw_rise(t)), (0.0, 0.0), bk, float(step(13.9, 14.6, t)))
    arms = []
    for i in range(len(M.ARMS)):
        t0 = OUTS[i]
        e = float(step(t0, t0 + 3.3, t)) ** 0.8
        if i in RAISED:
            goes = [(t0, bursts(i)), (t0 + 3.2, stands_up(i, 1.10, -0.10, 0.2)), (t0 + 6.2, HOME[i])]
            curl = keyed((t0, 0.9), (t0 + 1.8, 0.75), (t0 + 3.8, 0.0), (t0 + 6.2, HOOK))
        else:
            curl = keyed((t0, 0.95), (t0 + 1.8, 0.85), (t0 + 4.0, 0.08), (t0 + 4.7, 0.0))
        if i in RAISED:
            k = travelled(goes, t, 1.1)
        else:
            k = travelled([(t0, bursts(i)), (t0 + HANGS, bursts(i, 1.0))], t, 0.6)
            k = k + (HOME[i] - k) * (np.clip((t - LATE * np.linspace(0, 1, KNOTS) ** 1.2 - t0 - HANGS) / DROPS, 0, 1) ** 2.1)[:, None]
        arms.append(line(i, k + (restless(i, k, 0.0) - k) * float(step(t0 + 3.0, 26.0, t)), e, b, bk, float(curl(t)), 0.34 + 0.16 * float(step(t0 + 3.5, t0 + 6.0, t))))
    return Now(b, bones, arms, rise=float(_rise(t)), turn=float(_turn(t)))


def roar(t):
    pose, stand = _watching(0.0)
    up = keyed((0, 0), (1.6, 1), (2.3, 1), (3.5, -0.8), (5.6, -0.55), (8.0, 0))
    open_ = keyed((0, 0.10), (1.0, 0.04), (2.2, 0.30), (3.0, 1.0), (5.4, 1.0), (6.6, 0.35), (8.0, 0.10))
    much = float(step(2.4, 3.1, t) * step(6.1, 5.0, t))
    shake = much * 0.35 * (math.sin(31 * t) + 0.6 * math.sin(53 * t + 1))
    u = float(up(t))
    b = stands(stand["rise"] + 5.0 * max(u, 0) + 1.0 * max(-u, 0) + 0.25 * shake, 0.0, stand["lean"] - math.radians(6.5) * u + math.radians(0.25) * shake, 7.0 * max(-u, 0) - 3.0 * max(u, 0), stand["roll"] + math.radians(0.3) * shake)
    glare = 0.26 * float(step(0.3, 1.4, t) * step(7.4, 6.2, t))
    bones = pieces(float(open_(t)), pose["door"] - 0.18 * much, (glare, glare), 2 * np.pi * float(step(1.2, 8.0, t)), (0.0, -0.10 * much))
    arms = []
    for i in range(len(M.ARMS)):
        a = abs(M.ARMS[i][0])
        if i in RAISED:
            goes = [(0, HOME[i]), (1.8, stands_up(i, 0.94, 0.10, 1.4)), (3.1, stands_up(i, 1.22, -0.30, -0.7)), (5.4, stands_up(i, 1.18, -0.26, -0.5)), (7.3, HOME[i])]
        elif a > 0.6:
            goes = [(0, HOME[i]), (1.7, arches(i, 1.0)), (3.2, arches(i, 0.6)), (5.4, arches(i, 0.5)), (7.3, HOME[i])]
        else:
            goes = [(0, HOME[i]), (2.6, makes_way(i)), (5.4, makes_way(i)), (7.4, HOME[i])]
        k = travelled(goes, t, 0.6) + shake * np.linspace(0, 1, KNOTS)[:, None] * 0.6
        c = float(keyed((0, HOOK), (1.7, -0.42), (3.1, -0.03), (5.6, -0.06), (8.0, HOOK))(t)) if i in RAISED else 0.0
        arms.append(line(i, restless(i, k, 0.0), 1.0, b, curl=c, after=0.5))
    return Now(b, bones, arms)


FALLS = 4.4                                                               # when it meets the sand


def strike(t, a=0.0):
    pose, stand = _watching(0.0)
    turnin = keyed((0, 0), (2.4, 0.20), (3.9, 1), (4.7, 0.8), (7.0, 0.2), (9, 0))
    u = float(turnin(t))
    b = stands(stand["rise"], 0.0, stand["lean"] + math.radians(4.2) * u - math.radians(2.4) * float(bump(t, 2.3, 0.9)), 3.0 * u, stand["roll"] - math.radians(1.6) * u)
    glare = 0.20 * float(step(0.3, 1.4, t) * step(6.5, 5, t))
    bones = pieces(0.10 + 0.50 * float(bump(t, 3.7, 0.9)), pose["door"], (glare, glare), 2 * np.pi * float(step(0.8, 9.0, t)), (0.0, -0.05 * float(step(1, 3, t) * step(9, 7, t))))
    arms = []
    for i in range(len(M.ARMS)):
        if i == 7:
            goes = [(0, HOME[i]), (2.3, winds_up(i, a)), (2.7, winds_up(i, a)), (4.1, falls(i, a)), (6.0, falls(i, a)), (8.4, HOME[i])]
            k = travelled(goes, t, 0.55)
            k = k + (restless(i, k, 0.0) - k) * float(max(step(1.0, 0, t), step(7.0, 9.0, t)))
        elif i in (4, 5):
            goes = [(0, HOME[i]), (2.0, makes_way(i)), (5.6, makes_way(i)), (8.2, HOME[i])]
            k = restless(i, travelled(goes, t, 0.4), 0.0)
        else:
            k = restless(i, HOME[i], 0.0)
        c = 0.0 if i not in RAISED else HOOK if i == 1 else float(keyed((0, HOOK), (2.0, 0.50), (2.8, 0.46), (4.3, 0.0), (6.2, 0.0), (7.8, -0.30), (9.0, HOOK))(t))
        arms.append(line(i, k, 1.0, b, curl=c, after=0.5))
    return Now(b, bones, arms)


def swallow(t):
    """The arm in the middle takes what is held() and carries it into its mouth."""
    pose, stand = _watching(0.0)
    q = held(t)
    d = np.linalg.solve(np.stack(M.DOOR[1:], 1), q - M.DOOR[0] - 9 * M.DOOR[2])                   # what it looks at: left, up, ahead of its eyes
    near = float(step(0.3, 1.8, t) * step(7.0, 6.0, t))
    gaze = np.clip(math.atan2(d[0], max(d[2], 8)), -0.5, 0.5) * near, np.clip(math.atan2(d[1], max(d[2], 8)), -0.35, 0.5) * near
    open_ = keyed((0, 0.10), (2.4, 0.12), (5.2, 1.0), (8.0, 1.0), (9.2, 0.0), (9.8, 0.0), (11.0, 0.10))
    b = stands(stand["rise"], 0.0, stand["lean"] + math.radians(3.0) * float(step(4.2, 6.4, t) * step(8.2, 7.5, t)), 2.0 * float(step(4.2, 6.4, t) * step(8.2, 7.5, t)), stand["roll"])
    bones = pieces(float(open_(t)), pose["door"] - 0.12 * float(step(3.4, 5.2, t) * step(10.8, 9.4, t)), (0.10 * near,) * 2, 4 * np.pi * float(step(2.4, 11.0, t)), gaze)
    arms = []
    for i in range(len(M.ARMS)):
        k = HOME[i]
        if i == 4:
            k = k + (restless(i, k, 0.0) - k) * float(max(step(0.9, 0, t), step(9.6, 11.0, t)))
            k = k + (brings(i, t) - k) * float(step(0.0, 0.9, t) * step(10.4, 7.9, t))
        arms.append(line(i, k if i == 4 else restless(i, k, 0.0), 1.0, b, curl=HOOK * (i in RAISED), after=0.5))
    return Now(b, bones, arms, held=q)


_sink_rise = keyed((0.0, 0.0), (4.9, 0.0), (5.9, 1.4), (6.8, -4.0), (8.8, -44.0), (10.8, -96.0), (12.9, -146.0), (15.0, DEEP))
_sink_turn = keyed((0.0, 0.0), (5.0, 0.0), (6.1, 0.20), (7.4, 0.95), (8.8, 2.05), (10.8, 3.75), (12.9, 5.3), (15.0, 6.3))


def sink(t):
    pose, stand = _watching(0.0)
    start = float(step(1.4, 0.0, t))
    w = float(step(3.8, 5.8, t))
    b = stands(float(_sink_rise(t)) + start * stand["rise"], -float(_sink_turn(t)), M.LEAN * (1 - w) + start * (stand["lean"] - M.LEAN), 0.0, start * stand["roll"])
    bk = 0.95 * float(step(2.6, 4.2, t))
    door = keyed((0, pose["door"]), (3.1, 0.36), (4.5, 1.0), (15, 1.0))
    shut_ = float(step(2.8, 3.4, t))
    bones = pieces(0.10 * start, float(door(t)), (shut_, shut_), 0.0, (0.0, 0.0), bk, float(step(3.9, 3.3, t)))
    arms = []
    for n, i in enumerate(ORDER[::-1]):
        t0 = 0.13 * n
        gone = 1 - float(step(t0 + 0.2, t0 + 2.5, t)) ** 1.4
        k = travelled([(t0, HOME[i]), (t0 + 1.6, arches(i, 0.6) if i not in RAISED else stands_up(i, 0.8, 0.5, 1.0))], t, 0.15)
        c = HOOK * (i in RAISED) * float(step(t0 + 1.6, t0 + 0.4, t)) + 0.35 * float(step(t0 + 0.3, t0 + 1.6, t))
        arms.append((i, line(i, k + (restless(i, k, 0.0) - k) * float(step(1.2, 0, t)), gone, b, bk, c, 0.5)))
    return Now(b, bones, [l for _, l in sorted(arms, key=lambda q: q[0])], rise=float(_sink_rise(t)), turn=-float(_sink_turn(t)))


MOVES = dict(Rise=rise, Watch=watch, Roar=roar, Strike=strike, Swallow=swallow, Sink=sink)
