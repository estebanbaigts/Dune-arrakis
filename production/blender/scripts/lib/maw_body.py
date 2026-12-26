"""The Gouffre (in the code: the Maw), as numbers. Plain numpy and numba, no Blender.

A shell as high as a mountain, bristling with lances, and what lives in it: two eyes in the dark of its door, a mouth, nine arms that drag all this. It was there
when Ocrane was a sea. Everything in it is a spiral: its shell, the leaves of its door, its throat, that turns like a screw; and the sand, when it comes.

One unit is ten metres; x ahead of it, y to its left, z up from the plain. A piece moves with one bone, and is written here as it lies at rest:

    shell              the shell and its lances; it turns round its own axis
    leaf_0 .. leaf_8   the leaves of its door, that close like the shutter of a camera
    head               what looks out of the door
    eye_l, eye_r       black glass, ember inside; each turns to what it looks at
    lid_l, lid_r       and what covers them
    beak_0 .. beak_6   the blades round its mouth
    throat             the screw of teeth
    arm_0 .. arm_8     its arms, each written along a straight line: how far along it, and beside it (arm); laid on any other line by lay_arm
"""
from __future__ import annotations

import math

import numba as nb
import numpy as np

from gouffre_shapes import CHALK, INK, IVORY, PEARL, ROSE, RUST, SLATE, SOOT, WINE, Parts, bump, crazed, fbm, lay, rgb, scythe, spikes, step, unit

# the shell: how fast it grows (each turn is 1.46 times the one before), how many turns, and its last one: how far from the axis, how thick, how low
GROWS, TURNS, FAR, THICK, HIGH = math.log(1.46) / (2 * np.pi), 8.0, 33.0, 25.0, 136.0
LEAN, SPIN = math.radians(-11), math.radians(-81.6)                  # how it leans back, and where its door is: it looks straight ahead
APEX = 166 * rgb(math.tan(LEAN), 0, 1)                               # its axis meets the plain at the origin: it turns round it like a screw
BEAT, FOLDS = 7.0, 8                                                 # a flange every seventh of a turn; its lip has eight folds
TILT = np.array([[math.cos(LEAN), 0, math.sin(LEAN)], [0, 1, 0], [-math.sin(LEAN), 0, math.cos(LEAN)]])
LEAVES, RIM, SWEEP = 9, 25.4, 1.15                                   # the door: leaves, the ring they turn on, how long they are (radians of that ring)
SHUT, HALF = math.radians(58), math.radians(24)                      # how far a leaf turns from open to shut, and how it is at rest
MOUTH, WIDE, BLADES = rgb(0.0, -6.5, 8.5), 11.2, 7                   # the mouth, in the axes of the door
PITCH, STARTS = 14.0, 3                                              # its throat is a screw: how far a tooth goes in with each turn, how many rows of them
EYES = {"l": (rgb(11.6, 10.2, -0.4), 7.4), "r": (rgb(-11.6, 9.4, -0.4), 6.8)}          # where they are, in the axes of the door, and how large
SLANT = 0.46                                                         # how its lids lean towards one another
# where each arm goes (radians to the left of ahead), how long it is, how large
ARMS = ((-1.85, 104, 1.00), (-1.35, 140, 1.10), (-0.80, 116, 1.10), (-0.36, 104, 1.00), (0.05, 116, 1.15), (0.45, 108, 1.05), (0.90, 120, 1.10), (1.35, 178, 1.15), (1.85, 98, 1.00))


# -------------------------------------------------------------- the shell ---
def tilt(V):
    return np.asarray(V, float) @ TILT.T


def stand(V):
    """From the axes of the shell (its tip is the origin, its axis goes down from it) to those of the body."""
    return tilt(V) + APEX


def grown(f):
    return np.exp(GROWS * f)


def middle(f):
    """The line its tube follows; f: radians round the axis, 0 at the door, below zero towards the tip."""
    k, a = grown(f), f + SPIN
    return np.stack([FAR * k * np.cos(a), FAR * k * np.sin(a), -HIGH * k], -1)


def along(f):
    """Away from the axis; the way the tube goes; up."""
    a = np.asarray(f, float) + SPIN
    o = np.stack([np.cos(a), np.sin(a), 0 * a], -1)
    T = unit(np.stack([-np.sin(a) + GROWS * np.cos(a), np.cos(a) + GROWS * np.sin(a), 0 * a - HIGH / FAR * GROWS], -1))
    return o, T, np.broadcast_to((0.0, 0.0, 1.0), o.shape)


def door():
    """The way out: its middle, and three directions, to its left, up, ahead (axes of the body)."""
    _, T, up = along(np.array(-0.10))
    side = unit(np.cross(up, T))
    return stand(middle(np.array(-0.10))), tilt(side), tilt(np.cross(T, side)), tilt(T)


DOOR = door()


def out_of(V):
    """From the axes of the door (left, up, ahead) to those of the body."""
    c, S, U, A = DOOR
    V = np.asarray(V, float)
    return c + V[..., :1] * S + V[..., 1:2] * U + V[..., 2:3] * A


def turned(V):
    """The same for a direction."""
    _, S, U, A = DOOR
    V = np.asarray(V, float)
    return V[..., :1] * S + V[..., 1:2] * U + V[..., 2:3] * A


def shell(fine=1.0, seed=5):
    hard, pearl = Parts(), Parts()
    hard.add(*tube(fine))
    for q in lances(seed):
        spikes(hard, *q["cone"], ROSE * 0.6 + PEARL * 0.25, CHALK * 1.05, q["seed"], bend=q["bend"], sides=max(int(18 * fine), 7), rows=max(int(44 * fine), 9), gloss=0.5, ridged=0.10)
    grid, q = lip(fine)
    pearl.add(*grid)
    spikes(hard, *q["cone"], ROSE * 0.6 + PEARL * 0.25, CHALK * 1.05, q["seed"], bend=q["bend"], sides=max(int(26 * fine), 8), rows=max(int(80 * fine), 12), gloss=0.5, ridged=0.10)
    return {("shell", "body"): hard, ("shell", "pearl"): pearl}


def tube(fine=1.0):
    """The shell without its lances: a grid of points (along its spiral, round it), their colours, how polished they are."""
    rows, cols = int(5600 * fine), int(260 * fine)
    f = -TURNS * 2 * np.pi * (1 - np.linspace(0, 1, rows) ** 0.66)
    q = np.linspace(0, 2 * np.pi, cols, endpoint=False)
    k, (o, T, up) = grown(f), along(f)
    w = (f * BEAT / (2 * np.pi)) % 1.0
    flange = np.maximum(bump(w, 1.0, 0.085), bump(w, 0.0, 0.050))
    outer = 0.5 + 0.5 * np.cos(q)
    a = THICK * k[:, None] * (1 + 0.17 * flange[:, None] * outer[None])
    a = a * (1 + 0.030 * np.cos(q * 17)[None] * outer[None] + 0.050 * np.maximum(np.cos(q * 6 + 0.4), 0)[None] ** 4 * outer[None])          # cords that run round it
    c = middle(f)
    V = c[:, None] + (a * np.cos(q)[None])[..., None] * o[:, None] + (1.12 * a * np.sin(q)[None])[..., None] * up[:, None]
    V = V + (0.16 * a * outer[None])[..., None] * T[:, None]
    Q = np.stack([np.cos(f)[:, None] * k[:, None] * 40 + 9 * np.cos(q)[None] * k[:, None], np.sin(f)[:, None] * k[:, None] * 40 + 0 * q[None], 26 * np.sin(q)[None] * k[:, None] - HIGH * k[:, None]], -1)
    g, lines = fbm(Q, 8.5, 7, 21), fbm(np.stack([f[:, None] * 30 + 0 * q[None], np.broadcast_to(q[None] * 1.6, (rows, cols)), 0 * f[:, None] + 0 * q[None]], -1), 1.0, 5, 23, True)
    crack, own = crazed(Q, 5.2, 24)
    N = unit(V - c[:, None])
    s = np.clip(k, 0.12, 1)[:, None]
    V = V + (s * (4.2 * (g - 0.5) + 1.5 * (lines - 0.6) - 0.55 * bump(crack, 0, 0.045) + 0.35 * (own - 0.5)))[..., None] * N
    band = 0.5 + 0.5 * np.sin(4.2 * np.sin(q)[None] + 5.5 * (g - 0.5) + 0.9 * np.sin(f * 1.7)[:, None])
    C = lay(PEARL * (0.38 + 1.0 * g)[..., None], ROSE * (0.6 + 0.8 * g)[..., None], 1.45 * band - 0.40)
    C = lay(C, SLATE * 0.5, 1.6 * step(0.74, 0.40, outer)[None] * (0.5 + g) + 0.6 * bump(w, 0.5, 0.20)[:, None] * (1 - g))
    C = lay(C, CHALK, flange[:, None] * outer[None] * (0.2 + g) * 0.9)
    C = C * (1 - 0.5 * bump(crack, 0, 0.045))[..., None] * (0.62 + 0.5 * lines)[..., None]
    return stand(V), C, 0.48


def lances(seed=5):
    """A fan of them on each flange: where they start, which way they go, how long and how wide they are; how they bend."""
    r, out = np.random.default_rng(seed), []
    for j in range(1, int(TURNS * BEAT)):
        fj = -j * 2 * np.pi / BEAT
        kj, (oj, Tj, _) = float(grown(fj)), along(np.array(fj))
        qs = np.radians([-78, -52, -27, -4, 19, 43, 68]) + r.normal(0, 0.06, 7)
        L = THICK * kj * np.array([1.55, 1.10, 0.90, 1.10, 1.45, 1.20, 0.80]) * r.uniform(0.72, 1.20, 7) * np.where(r.random(7) < 0.10, 0.35, 1.0)
        keep = np.sin(qs) > -0.45 if 5 < j < 10 else slice(None)                    # none hangs in front of its door
        qs, L = qs[keep], L[keep]
        d = np.cos(qs)[:, None] * oj + np.sin(qs)[:, None] * np.array([0, 0, 1.0])
        root = middle(np.array(fj)) + THICK * kj * 1.06 * (np.cos(qs)[:, None] * oj + 1.12 * np.sin(qs)[:, None] * np.array([0, 0, 1.0])) + 0.16 * THICK * kj * Tj
        out.append(dict(cone=(stand(root - d * 0.10 * THICK * kj), tilt(d + 0.42 * Tj), L, 0.105 * THICK * kj + 0.045 * L), seed=100 + j, bend=tilt(Tj)[None] * (0.42 * L)[:, None] + np.array([0, 0, 0.20]) * L[:, None]))
    return out


def lip(fine=1.0):
    """It opens like a horn, folded, and each of its folds runs out into a lance; inside, it shines like any shell. Returns its grid (from the outside, over the edge, inwards) and its lances."""
    back, q = np.linspace(0, 1, int(340 * fine)), np.linspace(0, 2 * np.pi, int(900 * fine), endpoint=False)
    outer = step(-0.72, -0.10, np.cos(q - 0.10))                                    # not where it lies against the turn before
    crest = np.clip(np.cos(FOLDS * (q - 0.10)), 0, 1) ** 3 * outer
    fb = -2.6 * step(0.16, 1, back)
    kb, (ob, Tb, ub) = grown(fb), along(fb)
    out_ = step(0.22, 0.0, back)[:, None]                                            # 1 at the edge of the lip
    flare = 1 + out_ ** 2 * (0.10 + 0.20 * outer + 0.17 * crest)[None] - 0.10 * step(0.16, 0.42, back)[:, None]
    a = THICK * kb[:, None] * flare * 1.02
    ahead = out_ * (5.0 + 3.5 * crest - 2.5 * (1 - outer))[None] + 0.16 * a * (0.5 + 0.5 * np.cos(q))[None]
    W = middle(fb)[:, None] + (a * np.cos(q)[None])[..., None] * ob[:, None] + (1.12 * a * np.sin(q)[None])[..., None] * ub[:, None] + ahead[..., None] * Tb[:, None]
    g, lines = fbm(W, 5.0, 7, 31), fbm(np.stack([44 * back[:, None] + 0 * q[None], np.broadcast_to(1.8 * np.cos(q), a.shape), np.broadcast_to(1.8 * np.sin(q), a.shape)], -1), 1.0, 5, 32, True)
    gap, own = crazed(W + 2.5 * (g - 0.5)[..., None], 4.4, 33)
    toward = unit(middle(fb)[:, None] - W)                                           # the inside of it
    chip = np.clip(fbm(np.stack([9 * np.cos(q), 9 * np.sin(q), 0 * q], -1), 1.0, 5, 34) - 0.45, 0, 1)[None] * out_ ** 6
    W = W + (2.0 * (g - 0.5) + 1.9 * (lines - 0.6) - 0.22 * bump(gap, 0, 0.05) + 0.10 * (own - 0.5))[..., None] * toward - (9.0 * chip)[..., None] * Tb[:, None]
    C = lay(ROSE * 0.85 * (0.45 + 0.8 * lines)[..., None] * rgb(1.0, 0.92, 0.95), PEARL * 0.50 * (0.4 + 0.9 * g)[..., None], np.clip(out_ ** 1.5 * (0.35 + 1.1 * g) + 0.25 * (lines - 0.5), 0, 1))
    C = lay(C, INK * 2, 0.9 * np.broadcast_to(step(0.24, 0.60, back)[:, None], g.shape) * (1.35 - lines))
    C = C * ((1 - 0.65 * bump(gap, 0, 0.05)) * (0.25 + 1.0 * lines))[..., None]
    outside = W - (1.7 + 1.3 * (1 - out_) + 1.6 * (g - 0.5))[..., None] * toward      # it is as thick as a wall
    far = int(len(back) * 0.45)
    dark = lay(PEARL * 0.40 * (0.35 + 1.0 * g)[..., None], SLATE * 0.6, 1.3 * (0.75 - lines)) * (0.35 + 0.9 * lines)[..., None]
    grid = stand(np.concatenate([outside[:far][::-1], W])), np.concatenate([dark[:far][::-1], C]), np.concatenate([0.45 + 0 * g[:far], 0.62 + 0.25 * np.broadcast_to(step(0.05, 0.3, back)[:, None], g.shape)])
    qs = 0.10 + 2 * np.pi * np.arange(-2, 3) / FOLDS
    L = THICK * rgb(1.30, 1.55, 1.15, 1.45, 1.10)
    d = np.cos(qs)[:, None] * ob[0] + np.sin(qs)[:, None] * ub[0]
    tip = np.round((qs % (2 * np.pi)) / (2 * np.pi) * len(q)).astype(int) % len(q)
    cone = stand(0.6 * W[2, tip] + 0.4 * outside[int(len(back) * 0.10), tip] - 0.06 * THICK * d), tilt(d + 0.55 * Tb[0]), L, 0.115 * THICK + 0.045 * L
    return grid, dict(cone=cone, seed=99, bend=tilt(Tb[0])[None] * (0.40 * L)[:, None] + np.array([0, 0, 0.22]) * L[:, None])


# --------------------------------------------------------------- the door ---
def pin(i):
    """Where a leaf turns (axes of the door), and at what angle of the ring."""
    a = 2 * np.pi * i / LEAVES + 0.2
    return rgb(RIM * math.cos(a), RIM * math.sin(a), 0.0), a


def spun(V, at, axis, angle):
    """V turned round a line."""
    V, axis = np.asarray(V, float) - at, unit(np.asarray(axis, float))
    c, s = math.cos(angle), math.sin(angle)
    return at + V * c + np.cross(axis, V) * s + (V @ axis)[..., None] * axis * (1 - c)


def leaves(fine=1.0):
    return {("leaf_%d" % i, "flesh"): leaf(i, int(110 * fine), int(230 * fine)) for i in range(LEAVES)}


def leaf(i, cols, rows):
    """An arc of the ring it lies along when the door is open. At rest it is half drawn."""
    p, a = pin(i)
    u = np.linspace(0, 1, 7)
    path = np.stack([RIM * np.cos(a + SWEEP * u), RIM * np.sin(a + SWEEP * u), -2.0 + 8.0 * np.sin(np.pi / 2 * u)], 1)
    path = np.concatenate([[path[0] + (path[0] - path[1]) * 0.35 - (0, 0, 1.0)], path])
    path = spun(path, p, (0, 0, 1.0), HALF)
    out = Parts()
    inward = turned(spun(rgb(-math.cos(a + 0.5 * SWEEP), -math.sin(a + 0.5 * SWEEP), 0.18), 0 * p, (0, 0, 1.0), HALF))
    scythe(out, out_of(path), inward, lambda u: 8.2 * (1 - u) ** 0.62 * (0.62 + 0.38 * step(0, 0.16, u)) + 0.10, lambda u: 2.0 * (1 - u) ** 0.70 * (0.7 + 0.3 * step(0, 0.2, u)) + 0.08, 400 + i, SLATE * 0.85,
           tip=CHALK * 0.8, chips=0.40, cols=cols, rows=rows, plates=3.4)
    return out


# --------------------------------------------------------------- the head ---
def face(rho, th):
    """The hide between the ring of its mouth (rho 0) and the wall of its shell (rho 1); axes of the door."""
    t = np.asarray(rho, float)
    k = step(0, 1, t)
    rx, ry = WIDE + 0.2 + (25.0 - WIDE) * t, WIDE + 0.2 + (28.0 - WIDE) * t
    return np.stack([MOUTH[0] * (1 - k) + rx * np.cos(th), MOUTH[1] * (1 - k) + ry * np.sin(th), MOUTH[2] + 1.3 * np.sin(np.pi * np.clip(t / 0.22, 0, 1)) - 23.0 * t ** 1.65 - 2.6 * step(0.035, 0.0, t)], -1)


def head(fine=1.0):
    skin = Parts()
    skin.add(*hide(fine))
    for q in horns():
        spikes(skin, *q["cone"], SLATE * 0.7, CHALK, q["seed"], bend=q["bend"], sides=max(int(q["sides"] * fine), q["least"][0]), rows=max(int(q["rows"] * fine), q["least"][1]), gloss=0.55)
    out = {("head", "flesh"): skin}
    for k in EYES:
        out.update(eye(k, fine))
    return out


def hide(fine=1.0):
    """What is between its mouth and the wall of its shell: a grid (from the mouth outwards, round it), its colours, how wet it is."""
    t, th = np.meshgrid(np.linspace(0, 1, int(330 * fine)) ** 1.1, np.linspace(0, 2 * np.pi, int(900 * fine), endpoint=False), indexing="ij")
    P = face(t, th)
    a, b = np.gradient(P, axis=0), 0.5 * (np.roll(P, -1, 1) - np.roll(P, 1, 1))
    N = unit(np.cross(a, b))
    N = np.where(N[..., 2:] < 0, -N, N)
    g, lines = fbm(P, 4.5, 6, 501), fbm(np.stack([6 * np.cos(th), 6 * np.sin(th), 1.1 * t], -1), 1.0, 5, 502, True)
    gap, own = crazed(P * (1, 1, 0.8) + 1.4 * (g - 0.5)[..., None], 3.3, 503)
    small, _ = crazed(P, 1.3, 504)
    fold = (np.abs(np.cos(th * 21 + 2.5 * (g - 0.5) + 9 * t)) - 0.6) * step(0.01, 0.10, t) * step(0.46, 0.14, t)            # it puckers round the mouth
    h = 1.7 * (g - 0.5) * step(0.02, 0.30, t) + 1.0 * fold + 0.8 * (lines - 0.6) + 1.2 * (own - 0.5) - 1.2 * bump(gap, 0, 0.075) - 0.30 * bump(small, 0, 0.11)
    C = lay(SLATE * 0.62 * (0.45 + 1.1 * g)[..., None], INK * (0.8 + 1.4 * own)[..., None], 0.55 + 0 * g)
    C = lay(C, WINE * 2.2 + ROSE * 0.10, 0.9 * step(0.30, 0.05, t) * (0.4 + g))
    C = lay(C, ROSE * 0.30, 0.5 * step(0.62, 0.9, own))
    C = lay(C, PEARL * 0.55, 0.45 * step(0.88, 0.96, own) * (0.3 + g))                              # a scale here and there shines like the inside of the shell
    C = C * ((1 - 0.80 * bump(gap, 0, 0.070)) * (1 - 0.4 * bump(small, 0, 0.10)))[..., None]
    return out_of(P + (h * step(0, 0.03, t))[..., None] * N), C, 0.62 + 0.25 * step(0.88, 0.96, own)


def horns():
    """Over its eyes, and along its cheeks: written as the lances are."""
    r, out = np.random.default_rng(77), []
    for sg in (-1, 1):
        n = 7
        o, R = EYES["l" if sg > 0 else "r"]
        w = np.linspace(0.42, 2.45, n) if sg > 0 else np.pi - np.linspace(0.42, 2.45, n)
        base = np.stack([o[0] + 1.62 * R * np.cos(w), o[1] + 1.50 * R * np.sin(w), 0 * w + o[2] + 0.40 * R], 1)
        d = np.stack([0.75 * np.cos(w), 0.55 + 0.35 * np.sin(w), 0 * w + 0.72], 1)
        L = np.array([5.5, 8.5, 11.5, 12.5, 10.5, 7.5, 5.0]) * r.uniform(0.85, 1.15, n)
        out.append(dict(cone=(out_of(base - 1.2 * d), turned(d), L, 1.15 + 0.10 * L), seed=511 + sg, bend=turned(rgb(0.10 * sg, 0.55, -0.12))[None] * (0.55 * L)[:, None], sides=26, rows=54, least=(7, 9)))
        n = 16
        t_, w = r.uniform(0.22, 0.72, n), (0.0 if sg > 0 else np.pi) + sg * r.uniform(-1.15, 0.30, n)
        base, L = face(t_, w), r.uniform(2.6, 6.0, n)
        d = np.stack([0.8 * sg + 0 * w, r.uniform(-0.4, 0.3, n), 0.7 + 0 * w], 1)
        out.append(dict(cone=(out_of(base - 0.8 * unit(d)), turned(d), L, 0.5 + 0.12 * L), seed=521 + sg, bend=turned(rgb(0.2 * sg, 0.3, -0.5))[None] * (0.5 * L)[:, None], sides=18, rows=36, least=(6, 8)))
    return out


def clear_of_mouth(xy, room=2.4):
    """Nothing goes through its throat: what would is moved aside."""
    away = xy - MOUTH[:2]
    r = np.linalg.norm(away, axis=-1, keepdims=True)
    low = WIDE + room
    return MOUTH[:2] + away / np.maximum(r, 1e-6) * np.where(r < low + 2, low + 2 * np.exp(np.minimum(r - low - 2, 0) / 2), r)


def eye(k, fine=1.0):
    """A ball of black glass, ember inside; its lid; and the folds of hide round it, that leave a narrow opening. Its pupil lies flat, like a goat's."""
    (o, R), sg = EYES[k], 1 if k == "l" else -1
    slant, seed = -SLANT * sg, 700 + sg
    ball, lid, skin = Parts(), Parts(), Parts()
    d = unit(rgb(0.25 * sg, 0.05, 1.0))
    e1 = unit(np.cross((0, 1.0, 0), d))
    e2 = np.cross(d, e1)
    # the ball: it looks along d at rest
    z, w = np.meshgrid(np.linspace(0, 0.70 * np.pi, int(230 * fine)), np.linspace(0, 2 * np.pi, int(480 * fine), endpoint=False), indexing="ij")
    n = (np.sin(z) * np.cos(w))[..., None] * e1 + (np.sin(z) * np.sin(w))[..., None] * e2 + np.cos(z)[..., None] * d
    a, b = np.arctan2(n @ e2, n @ d), np.arctan2(n @ e1, n @ d)                                      # up, across
    rr, th = np.hypot(a, b), np.arctan2(a, b)
    ring = np.stack([rr * 5, 9 * np.cos(th), 9 * np.sin(th)], -1)
    fibre, thin = fbm(ring, 1.0, 6, seed, True), fbm(ring * (0.7, 4, 4), 1.0, 4, seed + 1, True)
    a = a + 0.02 + 0.42 * slant * b
    slit = 0.105 * np.clip(1 - (np.abs(b) / 0.50) ** 5, 0, 1) * (1 + 0.10 * np.cos(23 * b))
    iris = step(0.60, 0.50, rr) * step(0.0, 0.05, np.abs(a) - slit * step(0.52, 0.48, np.abs(b)))
    near = np.exp(-np.maximum(np.abs(a) - slit, 0) / 0.17)
    fire = iris * np.clip(2.4 * (fibre - 0.40), 0.05, 1) * (0.45 + 0.9 * thin) * (0.16 + 0.95 * near)
    vein = np.clip(fbm(n, 0.35, 5, seed + 3, True) - 0.80, 0, 1) * 5 * step(0.55, 0.9, rr)
    V = o + R * n * (1 + 0.05 * step(0.62, 0.30, rr))[..., None]                                     # it bulges over the pupil
    ball.add(out_of(V), SOOT * 0.25 + rgb(0.40, 0.20, 0.045) * (fire + 0.05 * vein)[..., None], 1.0)
    # its lid: a cap that slides on the ball, hidden above it when the eye is open
    hinge = unit(math.cos(slant) * e1 - math.sin(slant) * e2)
    x, y = np.meshgrid(np.linspace(-1, 1, int(220 * fine)) * 0.5 * np.pi * 0.985, np.linspace(0, 1, int(150 * fine)), indexing="ij")
    rise = np.cross(hinge, d)
    rise = rise if rise @ e2 > 0 else -rise
    psi = 0.62 + 1.75 * y                                                                           # from its edge, up and over
    m = np.sin(x)[..., None] * hinge + (np.cos(x) * np.cos(psi))[..., None] * d + (np.cos(x) * np.sin(psi))[..., None] * rise
    g, lines = fbm(m * R, 0.30 * R, 5, seed + 11), 0.5 + 0.5 * np.cos(46 * y + 5 * fbm(m, 0.5, 3, seed + 12))
    gap, own = crazed(m * R, 0.16 * R, seed + 13)
    edge = step(0.10, 0.0, y)
    V = o + R * (1.075 + 0.055 * edge + 0.012 * lines + 0.03 * (g - 0.5) - 0.012 * bump(gap, 0, 0.09))[..., None] * m
    C = lay(SLATE * 0.55 * (0.4 + 1.2 * g)[..., None], ROSE * 0.4, 0.8 * edge) * (1 - 0.6 * bump(gap, 0, 0.08))[..., None]
    lid.add(out_of(V), C, 0.7, closed=False)
    # the folds round it
    q, t = np.meshgrid(np.linspace(0, 2 * np.pi, int(620 * fine), endpoint=False), np.linspace(0, 1, int(210 * fine)), indexing="ij")
    top, low = np.clip(np.sin(q + slant), 0, 1), np.clip(-np.sin(q), 0, 1)
    open_ = (0.90 ** -9.0 + (np.maximum(top, 1e-3) / 0.26) ** 9 + (low / 0.66) ** 9) ** (-1 / 9) + 0.015 * np.cos(9 * q + seed)          # how far they are from the middle of the eye
    rho = open_ + (1.95 + 0.30 * top - open_) * t ** 0.9
    lift = np.sqrt(np.clip(1.14 ** 2 - open_ ** 2, 0, 2)) + 0.02 + (0.30 + 0.36 * top) * np.sin(np.pi * np.clip(t * 1.5, 0, 1)) - 1.55 * t ** 1.8 - 0.3 * t
    folds = 0.085 * np.cos(2 * np.pi * (3.6 * t - 0.15 * np.sin(3 * q))) * step(0.02, 0.12, t) * step(1.0, 0.6, t)
    P = o + R * ((rho * np.cos(q))[..., None] * e1 + (rho * np.sin(q))[..., None] * e2 + (lift + folds)[..., None] * d)
    P[..., :2] = clear_of_mouth(P[..., :2])
    g, lines = fbm(P, 0.55 * R, 6, seed + 5), fbm(np.stack([7 * np.cos(q), 7 * np.sin(q), 1.6 * t], -1), 1.0, 5, seed + 6, True)
    gap, own = crazed(P, 0.34 * R, seed + 7)
    small, _ = crazed(P, 0.12 * R, seed + 8)
    P = P + (R * (0.30 * (g - 0.5) + 0.16 * (lines - 0.6) + 0.06 * (own - 0.5) - 0.08 * bump(gap, 0, 0.08) - 0.018 * bump(small, 0, 0.1)) * step(0.0, 0.14, t))[..., None] * d
    C = SLATE * 0.72 * (0.25 + 1.2 * g * step(-0.1, 0.35, t))[..., None] * ((1 - 0.75 * bump(gap, 0, 0.08)) * (0.45 + 0.8 * lines))[..., None]
    C = lay(C, ROSE * 0.35, 0.9 * step(0.10, 0.0, t))
    skin.add(out_of(P), C, 0.5)
    return {("eye_" + k, "glass"): ball, ("lid_" + k, "flesh"): lid, ("head", "flesh", k): skin}


def hinge_of_lid(k):
    """The line a lid turns round: a place and a direction, axes of the door. Turned by a positive angle it comes down."""
    (o, _), sg = EYES[k], 1 if k == "l" else -1
    d = unit(rgb(0.25 * sg, 0.05, 1.0))
    e1 = unit(np.cross((0, 1.0, 0), d))
    return o, unit(math.cos(-SLANT * sg) * e1 - math.sin(-SLANT * sg) * np.cross(d, e1))


# -------------------------------------------------------------- the mouth ---
def beak(fine=1.0):
    """Blades round its mouth, that cover it like the shutter of a camera. At rest they are shut."""
    return {("beak_%d" % i, "flesh"): blade(i, int(100 * fine), int(200 * fine)) for i in range(BLADES)}


def blade(i, cols, rows):
    a = 2 * np.pi * i / BLADES + np.pi / 2
    o, t = rgb(math.cos(a), math.sin(a), 0), rgb(-math.sin(a), math.cos(a), 0)
    path = [MOUTH + x * o + y * t + (0, 0, z) for x, y, z in ((WIDE + 2.0, -1.4, -2.2), (WIDE + 0.7, -0.4, 1.6), (0.72 * WIDE, 1.3, 4.9), (0.38 * WIDE, 3.0, 6.9), (0.05 * WIDE, 3.8, 7.4))]
    out = Parts()
    scythe(out, out_of(path), turned(t + rgb(0, 0, -0.22)), lambda u: 6.5 * (1 - u) ** 0.60 * (0.55 + 0.45 * step(0, 0.25, u)) + 0.06, lambda u: 2.3 * (1 - u) ** 0.66 + 0.06, 440 + i, INK * 2.2 + ROSE * 0.10,
           tip=IVORY * 1.05, chips=0.30, cols=cols, rows=rows, plates=2.1, gloss=0.8)
    return out


def hinge_of_blade(i):
    """The line a blade turns round to open: a place and a direction, axes of the door."""
    a = 2 * np.pi * i / BLADES + np.pi / 2
    return MOUTH + (WIDE + 1.9) * rgb(math.cos(a), math.sin(a), 0) + (0, 0, -1.8), rgb(-math.sin(a), math.cos(a), 0)


def gullet(s):
    """How wide its throat is, that far behind the mouth."""
    return np.interp(s, [0, 1.8, 5, 13, 24, 34, 44], [WIDE + 1.7, WIDE + 0.5, 10.2, 8.4, 8.2, 9.6, 12.5])


def fangs(out, root, way, bend, long, wide, across, gum, tip, seed, fine=1.0):
    """Teeth that come out of a gum: it rises round each of them, then the tooth, ridged, stained at its neck, and its point, polished."""
    n, rows, sides = len(root), max(int(64 * fine), 12), max(int(30 * fine), 8)
    r = np.random.default_rng(seed)
    u = np.linspace(0, 1, rows) ** 1.15
    way = unit(way)
    c = root[:, None] + way[:, None] * (long[:, None] * u)[..., None] + bend[:, None] * (u ** 2.0)[None, :, None]
    T = unit(np.gradient(c, axis=1))
    A = unit(across[:, None] - T * (across[:, None] * T).sum(-1, keepdims=True))
    B = np.cross(T, A)
    q = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    neck = 0.30 + r.uniform(-0.05, 0.08, (n, 1))                                    # where the gum ends
    k = u[None] / neck
    sheath = np.clip(1.25 * (1 - k), 0, 1) ** 0.6 * 0.55 + 0.9 * np.exp(-(k / 0.30) ** 2)
    R = wide[:, None] * ((1 - u[None]) ** 0.72 + sheath) + 0.015
    grooves = 1 + (0.05 * np.cos(5 * q)[None, None] + 0.03 * np.cos(11 * q + 2)[None, None]) * step(0.95, 1.1, k)[..., None]
    folds = 1 + 0.10 * np.cos(7 * q[None, None] + 3 * np.sin(9 * k)[..., None] + r.uniform(0, 6, (n, 1, 1))) * step(1.0, 0.6, k)[..., None]
    V = c[:, :, None] + (R[..., None] * grooves * folds * np.cos(q))[..., None] * A[:, :, None] + (0.78 * R[..., None] * grooves * folds * np.sin(q))[..., None] * B[:, :, None]
    g = fbm(V, 0.9, 5, seed + 1)
    C = np.asarray(gum) * (0.45 + 0.9 * g)[..., None]
    C = lay(C, WINE * 1.6 + ROSE * 0.25, step(0.55, 0.95, k)[..., None] * (0.5 + 0.8 * g))
    C = lay(C, lay(RUST * 0.9 + IVORY * 0.35, np.asarray(tip), np.broadcast_to(step(1.0, 1.9, k)[..., None], g.shape)) * (0.70 + 0.5 * g)[..., None], np.broadcast_to(step(0.97, 1.03, k)[..., None], g.shape))
    out.add(V, C, np.broadcast_to(lay_one(0.80, 0.97, step(0.97, 1.05, k))[..., None], g.shape))


def lay_one(a, b, much):
    return a + (b - a) * much


def throat(fine=1.0, seed=9):
    """A screw: three ridges that go in as they go round, and a row of teeth on each. When it turns, all of them go in for ever. The fire is at the bottom."""
    wall, teeth, fire = Parts(), Parts(), Parts()
    wall.add(*gorge(fine, seed))
    q = rows_of_teeth(seed)
    fangs(teeth, *q["cone"], PEARL * 0.62 * rgb(1.0, 0.80, 0.74), IVORY * 1.10, seed + 2, fine)
    # what it has swallowed still burns down there
    z, w = np.meshgrid(np.linspace(0, 1, int(120 * fine)), np.linspace(0, 2 * np.pi, int(200 * fine), endpoint=False), indexing="ij")
    P = np.stack([13 * z * np.cos(w), 13 * z * np.sin(w), -43 - 5 * (1 - z ** 2)], -1) + MOUTH
    heat, veins = fbm(P, 4.0, 6, seed + 5), fbm(P, 2.2, 5, seed + 6, True)
    fire.add(out_of(P), rgb(1.0, 0.30, 0.050) * (0.05 + 1.1 * np.clip(2.2 * (veins - 0.55), 0, 1) * heat)[..., None], 1.0)
    return {("throat", "pearl"): wall, ("throat", "tooth"): teeth, ("throat", "glass"): fire}


def gorge(fine=1.0, seed=9):
    """The wall of its throat: a grid (round it, inwards), its colours, how wet it is."""
    s, th = np.meshgrid(np.linspace(0, 44, int(520 * fine)), np.linspace(0, 2 * np.pi, int(560 * fine), endpoint=False), indexing="ij")
    turn = STARTS * (th - 2 * np.pi * s / PITCH) / (2 * np.pi)
    ridge = bump((turn % 1.0) - 0.5, 0, 0.15)
    P = np.stack([np.cos(th), np.sin(th), 0 * th], -1)
    Q = np.stack([9 * np.cos(th), 9 * np.sin(th), s], -1)
    g, lines = fbm(Q, 2.6, 6, seed), fbm(np.stack([turn * 5, 3 * np.cos(th), 3 * np.sin(th)], -1), 1.0, 5, seed + 1, True)
    rad = gullet(s) - 1.9 * ridge + 1.0 * (g - 0.5) - 0.55 * (lines - 0.6)
    V = MOUTH + rad[..., None] * P - s[..., None] * rgb(0, 0, 1.0) - rgb(0, 0, 1.2)
    C = lay(WINE * 2.4 * (0.5 + g)[..., None], ROSE * (0.5 + 0.8 * lines)[..., None], 0.75 * lines)
    C = lay(C, PEARL * (0.55 + 0.5 * g)[..., None] * rgb(1.0, 0.86, 0.80), 1.15 * ridge)
    return out_of(V[:, ::-1]), C[:, ::-1], 0.92


def rows_of_teeth(seed=9):
    """Where its teeth are: roots, ways, bends, how long, how wide, and which way is across; written for fangs."""
    r = np.random.default_rng(seed)
    pitch = STARTS * 2 * np.pi / PITCH
    where = []
    for j in range(STARTS):
        x = 0.9
        while x < 38:
            where.append((x, 2 * np.pi * x / PITCH + 2 * np.pi * (j + 0.5) / STARTS))
            x += (3.9 - 0.045 * x) / math.hypot(gullet(x) * 2 * np.pi / PITCH, 1.0) * r.uniform(0.85, 1.15)
    x, a = np.array(where).T
    o = np.stack([np.cos(a), np.sin(a), 0 * a], 1)
    L = 0.60 * gullet(x) * r.uniform(0.70, 1.15, len(x)) * np.where(r.random(len(x)) < 0.10, 0.45, 1.0) * (1 - 0.25 * bump(x, 0, 1.6))
    root = MOUTH + (gullet(x) - 0.6)[:, None] * o - (x + 1.2)[:, None] * rgb(0, 0, 1.0)
    side = np.stack([-np.sin(a), np.cos(a), 0 * a], 1)
    return dict(cone=(out_of(root), turned(-o + rgb(0, 0, -0.06)), turned(rgb(0, 0, -1.0))[None] * (0.62 * L)[:, None], L, 0.26 + 0.115 * L, turned(side)), deep=x)


# --------------------------------------------------------------- the arms ---
def girth(u, size=1.0):
    """How thick an arm is, from its root (0) to its tip (1)."""
    return size * (7.4 * np.clip(1 - u, 0, 1) ** 0.78 + 0.5 * np.clip((1 - u) / 0.03, 0, 1) ** 0.6) * (0.66 + 0.36 * step(0.02, 0.20, u))


def root(i):
    """Where an arm leaves the head: axes of the door."""
    a = ARMS[i][0]
    return rgb(17.0 * math.sin(a), -17.5 + 8.5 * (1 - math.cos(a)), -9.0) + (rgb(3.2 * math.sin(a), -3.2 * math.cos(a), 0) if i % 2 == 0 else 0)


class _Straight:
    """What scythes and spikes fill: here in the axes of an arm."""


def arm(i, fine=1.0, seed=5):
    """One arm, written along itself. Returns Parts whose points are (how far along, above, beside), and for each point how far along the piece it belongs to is
    rooted: a scale bends with the arm, a hook does not."""
    _, long, size = ARMS[i]
    r = np.random.default_rng(seed * 100 + i)
    out, at = Parts(), []
    rows, cols = int(880 * fine * long / 116), int(120 * fine)
    u, q = np.linspace(0, 1, rows), np.linspace(0, 2 * np.pi, cols, endpoint=False)
    R, s = girth(u, size), u * long
    beat = np.cumsum(np.gradient(s) / (2.6 + 2.2 * (1 - u)))
    lane = q / (2 * np.pi) * 12 + 0.5                                                        # scales in twelve lanes, each half a scale behind its neighbour
    side = np.abs((lane % 1.0) - 0.5) * 2
    row = beat[:, None] + 0.5 * (np.floor(lane) % 2)[None] - 0.42 * side[None] ** 2
    saw = row % 1.0
    own = np.sin(127.1 * np.floor(row) + 311.7 * np.floor(lane)[None] + 17.0 * i) * 43758.5
    own = own - np.floor(own)                                                                # a number for each scale
    top = step(-0.10, 0.35, np.cos(q))
    Q = np.stack([s[:, None] + 0 * q[None], R[:, None] * np.cos(q)[None], R[:, None] * np.sin(q)[None]], -1) + 31.7 * i
    g, lines, fine_ = fbm(Q, 2.4, 6, 200 + i), fbm(Q * (0.35, 1, 1), 0.9, 4, 230 + i, True), fbm(Q * (0.5, 1, 1), 0.42, 4, 260 + i, True)
    lift = (0.20 * saw * (1 - 0.55 * side ** 3)[None] * (0.8 + 0.4 * own) * top[None] + 0.10 * bump(np.cos(q), 1.0, 0.10)[None] * saw) * R[:, None]
    ring = 0.5 + 0.5 * np.cos(2 * np.pi * 2.0 * beat)[:, None]                                 # below, it is soft and folds
    rad = R[:, None] * (1 + 0.05 * np.cos(6 * q)[None] * (1 - top)[None] - 0.045 * ring * (1 - top)[None]) + lift
    rad = rad + (0.9 * (g - 0.5) + 0.35 * (lines - 0.6) + 0.12 * (fine_ - 0.6)) * np.clip(R[:, None] / 4, 0.15, 1)
    P = np.stack([np.broadcast_to(s[:, None], rad.shape), rad * np.cos(q)[None], rad * np.sin(q)[None]], -1)
    C = lay(INK * (0.7 + 1.6 * g)[..., None], ROSE * 0.55, step(0.62, 1.0, saw) * top[None] * (0.3 + g))
    C = lay(C, PEARL * 0.55 * np.array([1.0, 0.80, 0.76]), (1 - top)[None] * (0.35 + 0.8 * lines))
    C = lay(C, CHALK, 0.8 * step(0.86, 1.0, saw) * top[None] * g)
    shine = step(0.93, 0.95, own) * top[None]
    C = lay(C, PEARL * 0.7 * np.array([1.0, 0.84, 0.76]), 0.75 * shine * (0.4 + g))
    C = C * (1 - 0.6 * step(0.86, 1.0, side) * top)[None, :, None] * (0.72 + 0.4 * fine_)[..., None]
    out.add(P, C, 0.62 + 0.30 * shine)
    at.append(P[..., 0].ravel())

    def grown_on(where, n, b, way_t, way_n, way_b, h, wide, colour, k, back, sides, high, gloss):
        """Spikes, written like the rest: they hold on to the arm by their root."""
        V = Parts()
        spikes(V, np.stack([0 * where, n, b], 1), np.stack([way_t, way_n, way_b], 1), h, wide, colour, CHALK, k, bend=np.stack([back * h, 0 * h, 0 * h], 1), sides=max(int(sides * fine), 5), rows=max(int(high * fine), 6), gloss=gloss)
        v, f, c, gl = V.all()
        each = len(v) // len(where)
        out.v.append(np.concatenate([v[:, :1] + np.repeat(where, each)[:, None], v[:, 1:]], 1).astype(np.float32))
        out.f.append(f + out.n)
        out.c.append(c)
        out.g.append(gl)
        out.n += len(v)
        at.append(np.repeat(where, each))
    # hooks in two rows below, a crest of thorns above
    m = int(long / 3.4)
    w = np.linspace(0.065, 0.97, m)
    for sg in (-1, 1):
        n, b = -0.85, sg * 0.62
        Rw = girth(w, size)
        h = 0.62 * Rw * r.uniform(0.7, 1.25, m)
        grown_on(w * long, n * 0.88 * Rw, b * 0.88 * Rw, 0 * w - 0.25, 0 * w + n, 0 * w + b, h, 0.24 * h, ROSE * 0.5, 300 + 2 * i + sg, -0.55, 14, 22, 0.7)
    m = int(long / 6.0)
    w = np.linspace(0.10, 0.90, m)
    Rw = girth(w, size)
    h = 0.95 * Rw * r.uniform(0.6, 1.2, m)
    grown_on(w * long, 1.0 * Rw, 0 * w, 0 * w + 0.5, 0 * w + 1, 0 * w, h, 0.26 * h, INK * 3, 340 + i, 0.4, 16, 26, 0.6)
    return out, np.concatenate(at)


class Line:
    """The line an arm lies along: places, one every `every` units; the way it goes; its back; its side."""

    def __init__(self, p, n, long):
        p = np.asarray(p, float)
        self.p, self.long = p, long
        self.t = unit(np.gradient(p, axis=0))
        n = np.asarray(n, float)
        self.n = unit(n - self.t * (n * self.t).sum(1, keepdims=True))
        self.b = np.cross(self.t, self.n)


@nb.njit(parallel=True, fastmath=True, cache=True)
def _lay(P, at, step_, p, t, n, b, out):
    m = len(p)
    for i in nb.prange(len(P)):
        x = min(max(at[i] / step_, 0.0), m - 1.001)
        j = int(x)
        k = x - j
        T, N, B, o = np.empty(3), np.empty(3), np.empty(3), np.empty(3)
        for e in range(3):
            o[e] = p[j, e] * (1 - k) + p[j + 1, e] * k
            T[e], N[e], B[e] = t[j, e] * (1 - k) + t[j + 1, e] * k, n[j, e] * (1 - k) + n[j + 1, e] * k, b[j, e] * (1 - k) + b[j + 1, e] * k
        T /= np.sqrt((T * T).sum())
        N /= np.sqrt((N * N).sum())
        B /= np.sqrt((B * B).sum())
        d = P[i, 0] - at[i]
        for e in range(3):
            out[i, e] = o[e] + d * T[e] + P[i, 1] * N[e] + P[i, 2] * B[e]


def lay_arm(V, at, line):
    """The points of an arm (see arm) once it lies along this line."""
    out = np.empty((len(V), 3), np.float32)
    _lay(V.astype(np.float64), at.astype(np.float64), line.long / (len(line.p) - 1), line.p, line.t, line.n, line.b, out)
    return out


def body(fine=1.0):
    """Every piece but the arms: {(bone, matter): Parts}, as they lie at rest."""
    out = {}
    for piece in (shell(fine), leaves(fine), head(fine), beak(fine), throat(fine)):
        out.update(piece)
    return out
