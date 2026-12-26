"""The nomads of Ocrane: three ways to be dressed, to choose from. Everything comes from their world: a sea that became a desert, a sand that listens, a creature in a
spiral shell, a crushing sun.

voiles   the people of the sails. On the back a great fan of cloth on ribs of horn, that gives shade and takes the wind; a hat made like the hull of a boat turned
         over, plank on plank; a curtain of cords before the face; webbed soles that do not sink. Seen from afar, a caravan is a fleet on a sea that is no more.
spires   the people of the shell. An armour of lames of shell and nacre; a coiled shell on each shoulder, bristling with lances; a helmet that is one single lame, wound
         around a single eye of amber. They look like the young of the Gouffre, and it lets them pass. A staff that ends in a shell, to listen to the ground.
muets    the silent people. A coat of felt tongues, hundreds of them, that swallows every noise and melts into the sand at its foot; under it, a robe the colour of
         embers. A mirror in place of the face: they do not speak, and one sees only the desert in them.

    d = dressed("voiles")    -> pieces of a nomad_body.Body
"""
from __future__ import annotations

import hashlib
import inspect
import pickle
from pathlib import Path

import numpy as np
from scipy import ndimage as ndi
from scipy.interpolate import RectBivariateSpline
from scipy.sparse import coo_matrix, diags
from scipy.spatial import cKDTree
from shapely.geometry import Polygon

import fremen as F
import garment as G
import human as H
import nomad_body as N
import nomad_rig as NR
import parts as P
import volume as V
from nomad_body import TAU, Body, finer, plate, ramp, strips, sown, tube_around, unit

CACHE = Path(__file__).resolve().parents[2] / "cache" / "nomads"
WHO = ("voiles", "spires", "muets")
LEGS = {"thigh.L": (0.16, -0.16, -1), "shin.L": (0.06, 0.10, -1), "thigh.R": (-0.12, 0.05, -1), "shin.R": (-0.05, 0.09, -1), **F.FEET}
TRUNK = {"spine2": (0.02, -0.03, 1), "chest": (0.02, -0.02, 1)}


# ------------------------------------------------------------ what they share ---
def windings(chart, step, high, lean=1.0):
    """Relief of a band wound around a limb: each turn lies on the one before."""
    s = (chart.l / step + lean * chart.a / TAU) % 1.0
    return high * (s ** 0.7) * ramp(1 - s, 0.0, 0.10)


def folds(b, seed, limbs=1.0):
    """Creases of a cloth that is worn: they run around the joints."""
    g = np.random.default_rng(seed)
    h = np.zeros(len(b.p))
    for c in (*b.arm.values(), *b.leg.values()):
        near = np.exp(-((c.l - c.length[0]) / 0.10) ** 2) + 0.35
        w = sum(np.abs(np.sin(k * c.l + n * c.a + q)) ** 0.7 * v for k, n, q, v in ((70, 1, g.random() * 6, 0.6), (41, -2, g.random() * 6, 0.8), (110, 2, g.random() * 6, 0.3)))
        h = np.where(c.w > 0.5, near * w * limbs, h)
    a, z = b.around, b.p[:, 2]
    t = sum(np.abs(np.sin(n * a + k * z + g.random() * 6)) ** 0.8 * v for n, k, v in ((5, 26, 0.7), (-3, 44, 0.6), (9, 8, 0.5)))
    return np.where(b.trunk > 0.5, t, h)


def under(o, mat, thick=0.004, lift=0.010, crease=0.007, seed=1, to=0.02):
    """The first layer, neck to wrists and ankles: loose, no muscle shows through it."""
    b = o.b
    s = b.bones["neck"][1][2] + to - b.p[:, 2]
    for e in "LR":
        s = np.where((b.hand[e] > 0.5) | (b.foot[e] > 0.6), -1.0, s)
    o.sheet("Under", mat, s, thick, lift + crease * folds(b, seed), on=o.soft)


def bands(o, mat, arms=(0.05, 0.02), legs=(0.12, 0.05), step=0.030, high=0.0045, lift=0.012):
    """Long bands wound on the forearms and the shins."""
    b = o.b
    for e in "LR":
        if arms:
            c = b.arm[e]
            o.sheet("Band", mat, G.band(c, c.length[0] + arms[0], sum(c.length) + arms[1], belongs=0.4), 0.003, lift + windings(c, step, high, 1 if e == "L" else -1))
        if legs:
            c = b.leg[e]
            o.sheet("Band", mat, G.band(c, c.length[0] + legs[0], sum(c.length) + legs[1], belongs=0.4), 0.003, lift + windings(c, step * 1.25, high, 1 if e == "L" else -1))


def boots(o, mat, thick=0.008, up=0.30, tone=0.3):
    """Soft boots: the toes disappear in them. up: metres above the ground."""
    p, q = o.cage[0]
    v = V.Volume((-0.42, -0.48, -0.03), (0.42, 0.22, up + 0.06), 0.005)
    d = v.closed(v.of(p, V.triangles(q)), 0.022, 1.2)
    s, f = v.skin(d - thick, 4)
    a = np.arctan2(s[:, 0] - np.sign(s[:, 0]) * 0.18, -s[:, 1])
    n = V.normals(s, f)
    crease = np.abs(np.sin(62 * s[:, 2] + 1.5 * np.sin(2 * a))) ** 0.7 * ramp(s[:, 2], 0.07, 0.13) * 0.007
    s = s + n * crease[:, None]
    f = f[((s[f][..., 2] < up + 0.012 * np.sin(3 * a[f])) & (s[f][..., 2] > 0.004)).all(1)]
    used, back = np.unique(f, return_inverse=True)
    o.put("Boot", mat, s[used], back.reshape(-1, 4), np.maximum(up - s[used, 2], 0.0), tone)


def ground_frame(o, e):
    a, t = o.joint(f"foot.{e}"), o.joint(f"toe.{e}", 1)
    f = unit((t - a) * (1, 1, 0))
    return a * (1, 1, 0), f, np.array([f[1], -f[0], 0]) * (1 if e == "L" else -1)


def trousers(o, mat, wide=0.165, low=0.50, pleats=14, layer=0, blouse=0.05):
    for e in "LR":
        hip, knee, end = o.joint(f"thigh.{e}"), o.joint(f"shin.{e}"), o.joint(f"shin.{e}", low)
        x = 1 if e == "L" else -1
        path = [hip + (-0.02 * x, -0.01, 0.10), hip + (0, -0.01, -0.02), knee, end]
        L = np.linalg.norm(np.diff(path, axis=0), axis=1).sum()
        mer = [(0.0, 0.118, 1), (0.10, 0.5 * wide + 0.065, 0.7), (0.42 * L, wide, 0.25), (0.78 * L, wide * 0.97, 0.25), (L + blouse * 0.6, wide * 0.80, 0.5), (L + blouse, wide * 0.62, 0.8), (L + blouse * 0.6, 0.094, 1), (L, 0.074, 1)]
        p = tube_around(path, mer, pleats, 0.011, 90, 44, (1.0, 1.05))
        pin = np.zeros(p.shape[:2])
        pin[:2] = pin[-2:] = 1
        o.hang("Trousers", mat, p, True, pin, layer, mass=0.22, bend=0.35, stiff=16)


def sleeves(o, mat, wide=0.105, end=0.35, pleats=10, layer=0):
    for e in "LR":
        a, b, c = o.joint(f"upperarm.{e}", 0.04), o.joint(f"forearm.{e}"), o.joint(f"forearm.{e}", end)
        L = np.linalg.norm(b - a) + np.linalg.norm(c - b)
        mer = [(0.0, 0.078, 1), (0.25 * L, 0.090, 0.5), (0.72 * L, wide, 0.3), (L + 0.03, wide * 0.80, 0.7), (L + 0.035, 0.066, 1), (L, 0.052, 1)]
        p = tube_around([a, b, c], mer, pleats, 0.008, 60, 30)
        pin = np.zeros(p.shape[:2])
        pin[:2] = pin[-2:] = 1
        o.hang("Sleeve", mat, p, True, pin, layer, mass=0.2, bend=0.3, stiff=16)


def both_ways(m, n):
    """Quads of a surface that closes on itself both ways."""
    i, k = np.meshgrid(np.arange(m), np.arange(n), indexing="ij")
    at = lambda x, y: (x % m) * n + y % n
    return np.stack([at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k)], -1).reshape(-1, 4)


def cord(points, r, mat, n=24, seg=7, tone=0.4):
    return P.tube(P.spline(points, n), r, seg, mat, tone)


# ------------------------------------------------------------ the sails ---
def layered(o):
    """One cloth over the other: what is inside never comes through what is outside."""
    outer = ("Trousers", "Sleeve", "Jacket", "Skirt")
    def arms(p):
        """Near a forearm or a hand: it is not the sash that it lies under."""
        d = np.full(len(p), 9.0)
        for e in "LR":
            for a, b in ((o.joint(f"forearm.{e}"), o.joint(f"hand.{e}")), (o.joint(f"hand.{e}"), o.joint(f"finger31.{e}", 1))):
                t = np.clip((p - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)
                d = np.minimum(d, np.linalg.norm(p - a - t[:, None] * (b - a), axis=1))
        return d < 0.16
    tuck(o, 0.004, over=("Sleeve",), under=("Under",), deep=0.022)
    tuck(o, 0.004, over=outer[0:1] + outer[2:], under=("Under",), deep=0.022, spare=arms)
    tuck(o, 0.004, over=("Trousers", "Sleeve"), under=("Band",), deep=0.022)
    tuck(o, 0.004, over=("Sash",), under=("Jacket", "Skirt"), deep=0.022, spare=arms)


def voiles():
    aims = {**TRUNK, "head": (0.03, -0.12, 1), "upperarm.L": (0.46, 0.02, -1), "forearm.L": (-0.62, -0.78, -0.30), "hand.L": (-0.9, -0.35, -0.2), "upperarm.R": (-0.95, -0.30, -0.42),
            "forearm.R": (-0.12, -0.35, 1), "hand.R": (0.12, -0.10, 1), **LEGS}
    o = Body("sentinel", aims, {"head": -12, "hand.R": upright(aims)}, hands=dict(L="rest", R="rope"))
    b, J = o.b, o.joint
    o.face()
    under(o, "ivory", crease=0.005)
    bands(o, "tar", lift=0.023)
    boots(o, "hide", up=0.26)
    zw = b.bones["spine1"][1][2] + 0.055                                                      # the waist, at rest
    tight = b.drawn((b.trunk > 0.5) * 1.0, 0.07)
    z, a = b.p[:, 2], b.around
    neck = b.bones["neck"][1][2]
    see, cy = trunk(o)
    w, zz = np.linspace(-np.pi, np.pi, 361)[:-1], np.linspace(1.115, 1.645, 150)
    W, Z = np.meshgrid(w, zz)
    side = np.sin(W)
    cross = (Z - 1.290) - 0.31 * side                                   # the line where it crosses: from the left of the neck to the right hip
    over = ramp(np.cos(W), -0.15, 0.25)                                                    # only before
    fold = lambda q: np.abs(np.sin(q)) ** 0.65 - 0.6
    drape = np.where(cross < 0, fold(52 * cross + 2.2 * side + 0.8 * np.sin(5 * W)), fold(46 * ((Z - 1.36) + 0.42 * side) + 1.0 + 0.7 * np.sin(4 * W + 1)))
    drape = drape * over + (1 - over) * fold(9 * W + 5 * np.sin(6 * Z) + 1)
    gather = fold(23 * W + 2 * np.sin(9 * Z)) * ramp(1.27 - Z, 0, 0.13)                    # drawn together by the sash
    blouse = 0.026 * np.exp(-((Z - 1.250) / 0.045) ** 2)
    r = see.ev(Z, W) + 0.017 + blouse + 0.0085 * drape + 0.006 * gather
    step = 0.007 * ramp(cross, 0.004, -0.004) * over                                       # one panel lies on the other
    neckline = Z > 1.99
    q = np.stack([(r + step) * np.sin(W), cy - (r + step) * np.cos(W), Z], -1)
    f = np.concatenate([N.quads(150, 360), np.stack([np.arange(149) * 360 + 359, np.arange(1, 150) * 360 + 359, np.arange(1, 150) * 360, np.arange(149) * 360], -1)])[:, ::-1]
    keep = ~neckline.ravel()[f].any(1)
    used, back = np.unique(f[keep], return_inverse=True)
    o.put("Jacket", "ivory", q.reshape(-1, 3)[used], back.reshape(-1, 4), 0.02, 0.3)
    # its border
    k = np.linspace(0, 1, 140)
    s_ = np.interp(k, [0, 1], [0.78, -0.86])
    zc = 1.290 + 0.31 * s_
    wc = np.arcsin(s_)
    rc = see.ev(zc, wc) + 0.017 + 0.026 * np.exp(-((zc - 1.250) / 0.045) ** 2) + 0.021
    line = np.stack([rc * np.sin(wc), cy - rc * np.cos(wc), zc], -1)
    along, out = unit(np.gradient(line, axis=0)), unit(np.stack([np.sin(wc), -np.cos(wc), 0 * wc], -1))
    across = unit(np.cross(out, along))
    for mat, lo, hi, up in (("ember", -0.024, 0.024, 0.0035), ("saffron", 0.022, 0.030, 0.0055)):
        u = np.linspace(lo, hi, 9)
        g = line[:, None] + across[:, None] * u[None, :, None] + out[:, None] * (up + 0.0025 * np.cos(np.linspace(-1.4, 1.4, 9)))[None, :, None]
        p_, f_, e_ = plate(g, 0.004)
        o.put("Border", mat, p_, f_, e_, 0.3)
    # the sash, in many folds
    pleat = np.abs(np.sin((z + 0.020 * np.sin(a + 0.6)) * 95)) ** 0.6
    o.sheet("Sash", "tar", np.where(b.trunk > 0.3, np.minimum(z - zw + 0.085 + 0.02 * np.sin(a), zw + 0.085 + 0.02 * np.sin(a) - z), -1.0), 0.005, 0.046 + 0.008 * pleat, on=tight)
    trousers(o, "ivory")
    sleeves(o, "ivory")
    hip = J("hips") * (1, 1, 0) + (0, -0.055, 0)
    top = float(zw + (J("spine1")[2] - b.bones["spine1"][1][2])) - 0.050
    m = 13
    p = tube_around([hip + (0, 0, top), hip + (0, 0, top - 0.6)], [(0, 0.158, 1), (0.10, 0.205, 0.8), (0.27, 0.262, 0.5), (0.44, 0.300, 0.45)], m, 0.013, 156, 34, (1.10, 0.93))
    o.hang("Skirt", "ivory", p, True, None, 1, mass=0.24, bend=0.35, stiff=16)
    # the ends of the sash
    side = np.array([0.095, o.back(top, ahead=True) - 0.066, top + 0.06])
    for k, long in ((0, 0.62), (1, 0.50)):
        u, v = np.linspace(-1, 1, 15), np.linspace(0, 1, 40)
        w = 0.030 + 0.030 * v[:, None]
        q = side + np.stack([u[None] * w + 0.05 * k, -0.012 * k - 0.030 * ramp(v, 0, 0.3)[:, None] + 0.006 * np.cos(3 * np.pi * u)[None] * np.ones((40, 1)), -v[:, None] * long * np.ones((1, 15))], -1)
        o.hang("Sash_End", "tar", q, False, None, 2, mass=0.25, bend=0.4, stiff=16)
    # the hat: a hull turned over, seen in the axes of the head at rest
    c, eye = -0.060, o.h.eye[2]
    rim = lambda t: eye + 0.066 - 0.070 * np.abs(t) ** 1.7
    beam = lambda t: 0.146 * np.maximum(1 - np.abs(t) ** 2.0, 0) ** 0.80
    keel = lambda t: rim(t) + 0.128 * np.maximum(1 - np.abs(t) ** 2.3, 0) ** 0.72
    far = 0.375
    t = np.sin(np.linspace(-np.pi / 2, np.pi / 2, 96)) * 0.988

    def hull(t, s, off):
        h = keel(t) - rim(t)
        n = unit(np.stack([np.sign(s) * h * 1.5 * np.abs(s) ** 0.5, 0 * t, np.maximum(beam(t), 0.02)], -1))
        return np.stack([beam(t) * s, c + far * t, rim(t) + h * (1 - np.abs(s) ** 1.6)], -1) + n * np.asarray(off)[..., None]
    planks = 5
    for e in (-1, 1):
        for i in range(planks):
            s = np.linspace(i / planks - (0.0 if i == 0 else 0.045), (i + 1) / planks, 7)
            T, S = np.meshgrid(t, s, indexing="ij")
            q = hull(T, e * S, 0.0042 * (planks - i) * (0.35 + 0.65 * (1 - np.abs(T) ** 3)))
            p_, f, ed = plate(q if e > 0 else q[:, ::-1], 0.0060)
            o.put("Plank", "wood", o.with_head(p_), f, ed, 0.15 + 0.7 * ((i * 7 + (e > 0) * 3) % 5) / 5, np.c_[p_[:, 0] + i * 0.31 + e, p_[:, 2], p_[:, 1] * 1.0 + 3 * i])
    line = np.stack([0 * t, c + far * t, keel(t) + 0.024 * (1 - np.abs(t) ** 6)], -1)
    prow = np.array([[0, c - far - 0.045, rim(1.0) + 0.030], [0, c - far - 0.022, rim(1.0) + 0.004]])
    stern = np.array([[0, c + far + 0.020, rim(1.0) + 0.002], [0, c + far + 0.040, rim(1.0) + 0.018]])
    for g in (P.tube(o.with_head(P.spline(np.concatenate([prow, line[2:-2:4], stern]), 120)), np.interp(np.linspace(0, 1, 120), [0, 0.06, 0.5, 0.94, 1], [0.002, 0.007, 0.0085, 0.007, 0.002]), 10, "bronze"),):
        o.part("Keel", g)
    for e in (-1, 1):
        q = np.stack([e * beam(t) * 1.012, c + far * t, rim(t) + 0.001], -1)
        o.part("Rim", P.tube(o.with_head(q), 0.0050, 8, "tar"))
        for y in (-0.62, -0.25, 0.2, 0.6):                                                  # lashings that hold the planks
            s = np.linspace(0.02, 1.0, 20)
            o.part("Lashing", P.tube(o.with_head(hull(np.full(20, y), e * s, 0.030 - 0.013 * s)), 0.0030, 6, "tar"))
    cap = np.where(b.head > 0.8, z - (eye + 0.030 - 0.10 * ramp(b.p[:, 1], -0.11, 0.0)), -1.0)
    o.sheet("Cap", "tar", cap, 0.004, 0.003)
    # the curtain of cords
    g = np.random.default_rng(2)
    w = np.radians(np.linspace(-88, 88, 58))
    root = np.stack([0.118 * np.sin(w), c + 0.010 - 0.146 * np.cos(w), np.full(58, eye + 0.052)], -1)
    for q in o.with_head(root):
        long = g.uniform(0.165, 0.19)
        x = np.cumsum(g.normal(0, 0.0011, (7, 2)), 0)
        o.part("Cord", P.tube(P.spline(np.c_[q[0] + x[:, 0], q[1] + x[:, 1], q[2] - np.linspace(0, long, 7)], 14), 0.0017, 5, "tar"))
        o.part("Bead", P.lathe([(0, -0.006), (0.0034, -0.003), (0.0034, 0.003), (0, 0.006)], 8, 0.0008, "bronze").move((q[0] + x[-1, 0], q[1] + x[-1, 1], q[2] - long)))
    # the cloth that keeps the nape in the shade
    w = np.radians(np.linspace(70, 290, 54))
    v = np.linspace(0, 1, 26)[:, None]
    q = np.stack([(0.128 + 0.085 * v) * np.sin(w)[None] * (1 + 0.05 * np.cos(9 * w)), c + 0.02 - (0.150 + 0.10 * v) * np.cos(w)[None] * (1 + 0.05 * np.cos(9 * w)), eye + 0.045 - 0.40 * v * np.ones_like(w)[None]], -1)
    o.hang("Nape", "ivory", o.with_head(q.reshape(-1, 3)).reshape(q.shape), False, None, 0, mass=0.18, bend=0.25, stiff=14)
    # the scarf
    n0 = J("neck", 0.45) + (0, -0.022, 0)
    w = np.linspace(0, TAU, 120)
    v = np.linspace(0, TAU, 73)[:-1]
    w = np.linspace(0, TAU, 241)[:-1]
    for i in range(4):
        r = 0.080 + 0.013 * i + 0.006 * np.sin(3 * w + i) + 0.004 * np.sin(7 * w + 2 * i)
        q = n0 + np.stack([r * np.sin(w), -r * 1.08 * np.cos(w) - 0.014 * i * np.cos(w), 0.036 - 0.027 * i + 0.012 * np.sin(w + 1.3 * i) - 0.020 * np.cos(w)], -1)
        out = unit((q - n0) * (1, 1, 0.15))
        twist = 3 * v[None] + (2 + i) * w[:, None] + 1.7 * i
        rho = 1 + 0.30 * (np.abs(np.sin(twist)) ** 0.55 - 0.62) + 0.10 * np.sin(2 * v[None] - 5 * w[:, None] + i) + 0.07 * np.abs(np.sin(11 * w[:, None] + 2 * v[None])) ** 0.7
        thick = 0.021 + 0.004 * np.sin(5 * w + i)[:, None]
        g = q[:, None] + (out[:, None] * np.cos(v)[None, :, None] * 0.78 + np.array([0, 0, 1.0]) * np.sin(v)[None, :, None]) * (thick * rho)[..., None]
        f = both_ways(len(w), len(v))
        o.put("Scarf", "saffron", g.reshape(-1, 3), f, 0.02, 0.3 + 0.1 * i, np.stack(np.broadcast_arrays(w[:, None] * 0.09, v[None] * 0.03, 0.1 * i), -1).reshape(-1, 3))
    sail(o)
    # soles: webbed, like the foot of a bird of the sea
    for e in "LR":
        at, f, s = ground_frame(o, e)
        k = np.radians(np.linspace(-27, 27, 61))
        r = 0.375 * (1 - 0.085 * np.abs(np.sin(k / np.radians(54) * 4 * np.pi)) ** 0.8)
        heel = np.array([-0.085, 0])
        front = np.stack([heel[0] - 0.02 + r * np.cos(k), r * np.sin(k)], -1)
        back = np.stack([heel[0] + 0.045 - 0.052 * np.cos(np.linspace(-1.35, 1.35, 15)), -0.052 * np.sin(np.linspace(-1.35, 1.35, 15)) * -1], -1)[::-1]
        o.part("Web", P.plate(Polygon(np.concatenate([front, back])).buffer(0.004), 0.012, 0.003, "hide", 0.4).move(at + (0, 0, 0.012), x=f, z=(0, 0, 1)))
        for q in np.radians([-27, -13.5, 0, 13.5, 27]):
            tip = heel + np.array([0.372 * np.cos(q) - 0.02, 0.372 * np.sin(q)])
            x = np.linspace(0, 1, 12)[:, None]
            y = heel * (1 - x) + tip * x
            left = np.cross((0, 0, 1), f)
            o.part("Bone", P.tube(at + f * y[:, :1] + left * y[:, 1:] + np.array([0, 0, 1]) * (0.021 + 0.004 * np.sin(np.pi * x)), np.linspace(0.0065, 0.0035, 12), 8, "horn"))
    o.after = lambda: layered(o)
    return o


def sail(o):
    b = o.b
    y = o.back(1.22)
    H0 = np.array([0.0, y + 0.105, 1.205])
    up, side = unit(np.array([0, 0.17, 0.985])), unit(np.array([-0.95, 0.31, 0.02]))
    back = np.cross(side, up)
    ang, long = np.radians([-17, 3, 24, 45, 66, 88, 110]), np.array([1.42, 1.64, 1.70, 1.62, 1.45, 1.25, 1.04])
    curl = np.radians(15)

    def rib(i, t):
        """Along a rib: i may lie between two of them."""
        a, l = np.interp(i, np.arange(7), ang), np.interp(i, np.arange(7), long)
        s = np.linspace(0, 1, 60)
        w = a[..., None] + curl * s ** 1.3 if np.ndim(a) else a + curl * s ** 1.3
        d = up * np.cos(w)[..., None] + side * np.sin(w)[..., None] + back * (0.22 * s ** 1.2)[..., None]
        line = np.concatenate([np.zeros((1, 3)), np.cumsum((d[1:] + d[:-1]) / 2 * (l / 59), 0)])
        return H0 + np.stack([np.interp(t, s, line[:, k]) for k in range(3)], -1)
    t = np.linspace(0, 1, 60)
    for i in range(7):
        q = rib(i, t)
        o.part("Rib", P.tube(q[:26], np.interp(t[:26], [0, 0.10, 0.42], [0.0135, 0.0125, 0.0110]), 12, "metal"))
        o.part("Rib", P.tube(q[24:], np.interp(t[24:], [0.40, 1.0], [0.0100, 0.0040]), 12, "horn"))
        for k, r in ((25, 0.0150), (41, 0.0118)):
            d = unit(q[k + 1] - q[k])
            o.part("Sleeve_Ring", P.lathe([(0.004, -0.020), (r, -0.018), (r * 1.08, 0), (r, 0.018), (0.004, 0.020)], 16, 0.002, "bronze").move(q[k], z=d))
        o.part("Knuckle", P.lathe([(0, -0.011), (0.021, -0.011), (0.021, 0.011), (0, 0.011)], 24, 0.002, "steel").move(q[2] + back * 0.004, z=back))
        o.part("Tip", P.tube(P.spline([q[-1], q[-1] + (q[-1] - q[-2]) * 0.8 + side * 0.006, q[-1] + (q[-1] - q[-2]) * 1.6 + side * 0.022], 10), np.linspace(0.0042, 0.0012, 10), 8, "bronze"))
    g = np.random.default_rng(8)
    for i in range(6):
        u = np.linspace(0, 1, 42)
        ribs = np.stack([rib(i, np.linspace(0, 1, 200)), rib(i + 1, np.linspace(0, 1, 200))])
        cup = 1 - 0.135 * np.sin(np.pi * u) ** 0.9
        q1, q2, q3 = g.random(3) * 6

        def at(v):
            s = v[:, None] * cup[None]
            a, c = (np.stack([np.interp(s, np.linspace(0, 1, 200), ribs[k][:, j]) for j in range(3)], -1) for k in (0, 1))
            p = a * (1 - u)[None, :, None] + c * u[None, :, None]
            w = np.linalg.norm(c - a, axis=-1)
            belly = 0.17 * w * np.sin(np.pi * u)[None] ** 0.9
            crease = 0.010 * w * (np.sin(2 * np.pi * (3 * u[None] + 0.8 * v[:, None]) + q1) + 0.7 * np.sin(2 * np.pi * (5 * u[None] - 2.2 * v[:, None]) + q2)) * np.sin(np.pi * u)[None]
            tug = -0.016 * np.exp(-((v[:, None] - 0.985) / 0.05) ** 2) * np.cos(np.pi * u)[None] ** 2
            return p + back * (belly + crease + tug + 0.013)[..., None], w
        for mat, lo, hi, lift in (("madder", 0.150, 0.615, 0.0), ("saffron_sail", 0.600, 0.700, 0.0025), ("ivory_sail", 0.685, 0.985, 0.0)):
            v = np.r_[lo, lo + 0.004, np.linspace(lo + 0.012, hi - 0.012, max(int((hi - lo) * 130), 8)), hi - 0.004, hi]
            p, w = at(v)
            p_, f, e = plate(p + back * lift, 0.0018, r=0.0012)
            uv = np.stack([u[None] * w, v[:, None] * long[i] * np.ones_like(u)[None]], -1).reshape(-1, 2)
            o.put("Sail", mat, p_, f, e, 0.15 + 0.5 * g.random(), np.tile(np.c_[uv[:, 0] + i, 0 * uv[:, 0], uv[:, 1] + 1.0], (2, 1)), uv=np.r_[uv, uv], sheet=1.0)
        for j in range(9):                                                                 # it is laced to the ribs
            for k in (i, i + 1):
                c = rib(k, np.array([0.17 + 0.80 * (j + 0.5) / 9]))[0]
                d = unit(rib(k, np.array([0.18 + 0.80 * (j + 0.5) / 9]))[0] - c)
                o.part("Lace", P.lathe([(0.0085, -0.005), (0.0135, -0.004), (0.0135, 0.004), (0.0085, 0.005)], 10, 0.001, "tar").move(c + back * 0.003, z=d))
    # what carries it: a plate on the back, two discs, a spring
    o.part("Hub", P.lathe([(0, -0.030), (0.052, -0.030), (0.058, -0.022), (0.058, -0.015), (0.040, -0.013), (0, -0.013)], 48, 0.002, "metal").move(H0, z=back))
    o.part("Hub", P.lathe([(0, 0.013), (0.036, 0.013), (0.050, 0.017), (0.050, 0.024), (0.022, 0.030), (0.014, 0.040), (0, 0.040)], 48, 0.002, "metal").move(H0, z=back))
    o.part("Hub", P.Part.join([P.bolt(0.0048).move((0.042 * np.cos(q), 0.042 * np.sin(q), 0.0235)) for q in np.linspace(0, TAU, 9)[:-1]]).move(H0, z=back))
    o.part("Backplate", P.box((0.19, 0.30, 0.016), 0.006, "metal").move((0, y + 0.040, 1.250), x=(1, 0, 0), z=(0, 1, 0.10)))
    for x in (-1, 1):
        o.part("Arm", P.rod((0.070 * x, y + 0.045, 1.36), H0 + (0.034 * x, -0.030, 0.026), 0.0085, 14, "steel"))
        o.part("Arm", P.rod((0.070 * x, y + 0.045, 1.13), H0 + (0.034 * x, -0.030, -0.026), 0.0085, 14, "steel"))
    # the straps: over the shoulders, crossing on the chest
    z, x = b.p[:, 2], b.p[:, 0]
    mid = b.bones["spine2"][1][2] + 0.10
    for e in (-1, 1):
        s = 0.021 - np.abs((x * e - 0.02) * 0.86 - (z - mid) * 0.50 * np.where(np.cos(b.around) > 0, 1, 0.55))
        o.sheet("Strap", "hide", np.where((b.trunk > 0.4) & (z > mid - 0.14) & (z < b.bones["neck"][1][2] + 0.03), np.minimum(s, z - mid + 0.14), -1.0), 0.006, 0.040, stitch=0.006)
    # the line that holds the last rib in the wind
    h, end = socket(o, "R"), rib(6, np.array([0.97]))[0]
    m = (h + end) / 2 + (0.02, -0.05, -0.16)
    o.part("Line", cord([h + (0.01, 0.0, -0.10), h, h + (0, 0, 0.045), m, end], 0.0034, "tar", 60))
    o.part("Line", cord([h + (0.01, 0.0, -0.10), h + (0.03, 0.02, -0.30), h + (0.02, 0.04, -0.52)], 0.0034, "tar", 30))


# ------------------------------------------------------------ the spires ---
def lances(o, foot, way, long, back=0.45, name="Lance", thick=1.0):
    """Horns that leave a border and bend upwards."""
    for q, d, L in zip(foot, way, long):
        t = np.linspace(0, 1, 14)[:, None]
        o.part(name, P.tube(q - d * 0.010 + d * L * t + np.array([0, 0.25, 1.0]) * L * back * t ** 2, np.linspace(1, 0.06, 14) * 0.030 * L ** 0.55 * thick, 10, "chalk"))


def ammonite(o, at, out, up, R, turn=1, dome=0.17, turns=4.2, grow=2.05, spikes=(), name="Ammonite", ribs=46, mouth=0.0):
    """A coiled shell seen from its side, `out` towards the eye; it wraps over a shoulder (dome: radius of what it lies on)."""
    M = P.frame(None, up, out)                                                             # rows: across, up, out
    n = int(190 * turns)
    t, u = np.linspace(-TAU * turns, 0, n), np.r_[0, 0.02, 0.06, np.linspace(0.12, 0.88, 15), 0.94, 0.98, 1.0]
    size = R * grow ** (t / TAU)
    rib = np.abs(np.cos(ribs * t / 2)) ** 1.5
    lip = ramp(t, -0.30, 0.0)
    r = size[:, None] * (1 / grow + (1 - 1 / grow) * u[None] * (1 + 0.10 * lip[:, None])) * 1.0
    r = r + (size * 0.030 * rib)[:, None] * ramp(u, 0.55, 1.0)[None]
    a = turn * t[:, None] + mouth + turn * 0.16 * (np.sin(np.pi * u[None] * 0.9) - 0.4)
    h = size[:, None] * 0.235 * np.sin(np.pi * (0.04 + 0.92 * u[None])) ** 0.62 * (0.86 + 0.20 * rib[:, None]) * (1 + 0.18 * lip[:, None])
    h = h - (dome - np.sqrt(np.maximum(dome ** 2 - np.minimum(r, dome * 0.97) ** 2, 0)))
    q = (r * np.cos(a))[..., None] * M[0] + (r * np.sin(a))[..., None] * M[1] + h[..., None] * M[2] + at
    p, f, e = plate(q if turn > 0 else q[:, ::-1], 0.0055)
    k = len(f) // 2
    tone = np.tile(np.repeat(rib, len(u)), 2)
    o.put(name, "shell", p, f[:k], e, tone, lap=0.30 + 0.50 * tone + np.tile(np.tile(0.18 * u if turn > 0 else 0.18 * u[::-1], n), 2))
    o.put(name + "_Inside", "nacre", p, f[k:], e)
    for ang, L in spikes:
        i = int(np.argmin(np.abs(t - ang)))
        lances(o, [q[i, -3]], [unit(unit(q[i, -1] - at) + 0.35 * M[2])], [L])


def helm(o):
    """The helmet: one lame that winds around a single eye and grows until it covers the whole head."""
    b, c, eye = o.b, -0.066, o.h.eye[2]
    m, k = 760, 420
    th = np.linspace(0, TAU, m, endpoint=False)
    chin = o.h.chin[2]
    low = np.interp(np.abs(G._wrap(th)), np.radians([0, 25, 60, 100, 150, 180]), [chin - 0.052, chin - 0.030, chin + 0.012, chin + 0.004, chin - 0.050, chin - 0.060])
    low = ndi.gaussian_filter1d(low, 14, mode="wrap")
    v = np.linspace(0, 1, k) ** 0.92
    top = eye + 0.158
    z = low[:, None] + (top - low[:, None]) * np.sin(v * np.pi / 2)[None]
    mid = eye + 0.012
    s = np.where(z > mid, np.sqrt(np.maximum(1 - ((z - mid) / (top - mid)) ** 2.15, 0)) ** 0.92, 1 - 0.10 * ((mid - z) / 0.16) ** 1.5)
    s = s * np.interp(v, [0, 0.96, 1.0], [1, 1, 1])[None]
    ahead, side = np.cos(th)[:, None], np.sin(th)[:, None]
    beak = 0.020 * np.exp(-(G._wrap(th)[:, None] / 0.42) ** 2) * ramp(mid - z, 0.0, 0.13)
    tail = 0.040 * np.exp(-((np.abs(G._wrap(th - np.pi))[:, None]) / 0.75) ** 2) * ramp(z, eye - 0.06, eye + 0.07) * s
    x = 0.106 * s * side
    y = c - (np.where(ahead > 0, 0.140, 0.142) * s * ahead) - beak + tail + 0.050 * np.maximum(z - mid, 0) / 0.146 * s ** 0.5
    q = np.stack([x, y, z], -1)
    # the way to every point from the eye: how far, in which direction
    C = np.array([0.0, c - 0.010, eye])
    e0 = unit(np.array([-0.27, -1.0, 0.015]))
    e1 = unit(np.cross([0, 0, 1.0], e0))
    e2 = np.cross(e0, e1)
    d = unit(q - C)
    far = np.arccos(np.clip(d @ e0, -1, 1))
    ang = np.arctan2(d @ e2, d @ e1)
    turns = np.log(np.maximum(far, 1e-3) / 0.165) / np.log(1.60) - ang / TAU
    lap = turns % 1.0
    inside = ramp(far, 0.150, 0.185)
    ridge = np.abs(np.cos(15 * ang + 2.2 * lap)) ** 1.5
    h = (0.0030 + 0.0085 * np.minimum(far, 1.7)) * (lap ** 1.15 * ramp(1 - lap, 0, 0.045)) + 0.0022 * np.minimum(far, 1.5) * ridge * lap
    n = unit(np.cross(np.roll(q, -1, 0) - np.roll(q, 1, 0), np.gradient(q, axis=1)))
    n = np.where(np.isfinite(n), n, (0, 0, 1.0))
    q = q + n * (h * inside + 0.002)[..., None]
    p, f, e = plate(q, 0.006, closed=True)
    w = len(f) // 2
    o.put("Helm", "shell", o.with_head(p), f[:w], np.minimum(e, np.tile((np.minimum(1 - lap, 1) * 0.10 * far + 0.0006).ravel(), 2)), np.tile(ridge.ravel(), 2), lap=np.tile((lap * inside).ravel(), 2))
    o.put("Helm_Inside", "nacre", o.with_head(p), f[w:], e)
    o.part("Helm_Rim", P.tube(o.with_head(np.concatenate([q[:, 0], q[:1, 0]])), 0.0048, 8, "bronze"))
    # the eye
    i = np.unravel_index(np.argmin(far), far.shape)
    at, R = o.with_head(q[i][None])[0], o.mv["head"][0]
    o.part("Glass", P.lathe([(0, -0.004), (0.0185, -0.004), (0.0185, 0.002), (0.0125, 0.0080), (0, 0.0105)], 44, 0.0006, "amber").move(at, z=R @ e0))
    o.part("Glass_Ring", P.lathe([(0.0180, -0.012), (0.0265, -0.012), (0.0275, 0.003), (0.0225, 0.0085), (0.0180, 0.004)], 48, 0.0010, "bronze").move(at, z=R @ e0))
    # the crest
    g = np.linspace(0, 1, 8)
    j = [int(np.argmin(np.abs(z[m // 2] - (eye + 0.150 - 0.190 * w_ ** 1.2)))) for w_ in g]
    foot = o.with_head(q[m // 2, j])
    way = unit(np.stack([0 * g, 1.0 + 0 * g, 0.95 - 1.15 * g], -1)) @ R.T
    lances(o, foot, way, 0.105 + 0.115 * np.sin(np.pi * (0.12 + 0.62 * g)), 0.22, "Crest", 1.15)


def hanging(o, at, out, n, wide, long, seed=0, spread=0.55, name="Tail"):
    """Lames that hang one below the other, as on the tail of a lobster, each one narrower."""
    at, out = np.asarray(at, float), unit(np.asarray(out, float))
    across = unit(np.cross([0, 0, 1.0], out))
    down = np.array([0, 0, -1.0])
    c = at.copy()
    for i in range(n):
        k = i / max(n - 1, 1)
        w, l = wide * (1 - 0.52 * k ** 1.2), long * (1 - 0.18 * k)
        u, v = np.linspace(-1, 1, 41), np.r_[0, 0.015, 0.05, np.linspace(0.12, 0.90, 10), 0.96, 0.99, 1.0]
        rib = np.abs(np.cos(u * 11)) ** 1.5
        x = u[None] * w / 2 * (0.86 + 0.14 * v[:, None])
        bow = -spread * w * (u[None] ** 2) * 0.5
        o_ = 0.004 + 0.030 * v[:, None] ** 1.5 + 0.0028 * rib[None] * v[:, None] + 0.008 * np.exp(-(u[None] / 0.10) ** 2)
        y = v[:, None] * l * (1.30 - 0.32 * np.abs(u[None]) ** 2.2)
        lean = unit(down + out * (0.16 - 0.10 * k))
        q = c + across * x[..., None] + out * (bow + o_)[..., None] + lean * y[..., None]
        p, f, e = plate(q, 0.0060)
        m = len(f) // 2
        lap, tone = np.tile(np.repeat(v, 41), 2), np.tile(np.tile(rib, len(v)), 2)
        o.put(name, "shell", p, f[:m], e, tone, lap=lap)
        o.put(name + "_Inside", "nacre", p, f[m:], e)
        c = c + lean * l * 0.80
    return c


def upright(aims):
    """How far the right hand turns about itself so that the stick in it stands."""
    h = H.Human(**F.WHO["sentinel"])
    across = NR.frame(h.bones, "R")[1]
    return max(range(-180, 180, 3), key=lambda a: (H.turns(h.bones, aims, {"hand.R": a})["hand.R"][0] @ across)[2] * -1)


def socket(o, e):
    """The hollow of a palm, where a stick lies."""
    at = NR.skeleton(o.h)[f"socket.{e}"][1]
    M, t = o.mv[f"hand.{e}"]
    return M @ at + t - o.o


def finger_lames(o, e):
    """A small lame on the back of every joint of every finger, and three on the back of the hand: each one laps over the next."""
    b, J = o.b, o.joint
    along, across, palm = NR.frame(b.bones, e)
    Rh = o.mv[f"hand.{e}"][0]
    for f in range(1, 6):
        for k in (1, 2, 3):
            if f == 1 and k == 1:
                continue
            n = f"finger{f}{k}.{e}"
            _, a, c = b.bones[n]
            i = b.names.index(n)
            mine = b.p[b.W[:, i] > 0.6]
            d = (c - a) / np.linalg.norm(c - a)
            q = mine - a
            r = float(np.percentile(np.linalg.norm(q - np.outer(q @ d, d), axis=1), 55)) if len(mine) > 20 else 0.009
            back = -palm if f > 1 else unit(-palm * 0.5 - across)
            x = o.mv[n][0] @ unit(back - d * (back @ d))
            s0, s1 = J(n, 0.0), J(n, 1.14 if k == 3 else 1.0)
            way = unit(s1 - s0)
            y = np.cross(way, x)
            v, w = np.linspace(0, 1, 12), np.linspace(-1.12, 1.12, 25)
            out = np.cos(w)[None, :, None] * x + np.sin(w)[None, :, None] * y
            rad = (r + 0.0036) * (1.03 - 0.10 * v)[:, None] + 0.0010 * (v ** 3)[:, None] * (1.0 if k < 3 else 0.0)
            if k == 3:
                rad = rad * (1 - 0.55 * ramp(v, 0.70, 1.0))[:, None]
            long = np.linalg.norm(s1 - s0)
            reach = v[:, None] * long * (0.94 + 0.16 * np.exp(-(w[None] / 0.5) ** 2)) - 0.10 * long
            q = s0 + way * reach[..., None] + out * rad[..., None]
            p, faces, edge = plate(q[:, ::-1], 0.0015)
            h = len(faces) // 2
            o.put("Finger", "shell", p, faces[:h], edge, 0.5, lap=np.tile(np.repeat(v, 25), 2))
            o.put("Finger_Inside", "nacre", p, faces[h:], edge)
    wrist, knuckles = J(f"hand.{e}"), np.mean([J(f"finger{f}1.{e}") for f in (2, 3, 4, 5)], 0)
    d = unit(knuckles - wrist)
    x = Rh @ -palm
    x = unit(x - d * (x @ d))
    y = np.cross(d, x)
    long = np.linalg.norm(knuckles - wrist)
    skin = o.p[b.W[:, b.names.index(f"hand.{e}")] > 0.4] - wrist
    skin = skin[skin @ x > 0]
    at_s, at_t, at_h = skin @ d, skin @ y, skin @ x
    for i in range(3):
        v, w = np.linspace(0, 1, 12), np.linspace(-1, 1, 41)
        s = long * (0.04 + 0.31 * i) + v[:, None] * long * 0.40 * (1 + 0.22 * np.exp(-(w[None] / 0.3) ** 2))
        wide = 0.027 + 0.004 * i
        t = (w * wide)[None] * np.ones_like(s)
        # how high the back of the hand stands under each place of the lame
        near = (np.abs(at_s[:, None, None] - s[None]) < 0.008) & (np.abs(at_t[:, None, None] - t[None]) < 0.006)
        high = np.where(near, at_h[:, None, None], -1.0).max(0)
        high = np.where(high < -0.5, np.nan, high)
        high = np.where(np.isnan(high), np.nanmin(high), high)
        high = ndi.gaussian_filter(ndi.maximum_filter(high, 3, mode="nearest"), 1.0, mode="nearest")
        lift = high + 0.0062 + 0.0012 * (2 - i) + 0.0020 * v[:, None] ** 1.5 + 0.0007 * np.abs(np.cos(9 * w[None])) * v[:, None]
        q = wrist + d * s[..., None] + y * t[..., None] + x * lift[..., None]
        p, faces, edge = plate(q[:, ::-1], 0.0018)
        h = len(faces) // 2
        o.put("Gauntlet", "shell", p, faces[:h], edge, 0.5, lap=np.tile(np.repeat(v, 41), 2))
        o.put("Gauntlet_Inside", "nacre", p, faces[h:], edge)


SOFT = ("tar", "felt", "hide")                                       # what yields under the shell
HARD = ("Trunk", "Tail", "Vambrace", "Rerebrace", "Elbow", "Greave", "Knee", "Toe", "Collar", "Finger", "Gauntlet", "Ammonite", "Helm")


def armour(o, over=None):
    """The middle of every face of the shell (or of the pieces named `over`), its direction away from the body, and how far it goes around."""
    skin = cKDTree(o.p)
    C, N_, Q = [], [], []
    for name, mat, p, f, *_ in o.pieces:
        if (name.split("_")[0] not in HARD or mat not in ("shell", "nacre")) if over is None else (name not in over):
            continue
        q = p[f]
        c = q.mean(1)
        n = unit(np.cross(q[:, 2] - q[:, 0], q[:, -1] - q[:, 1]))
        n *= np.where((n * o.n[skin.query(c)[1]]).sum(1) < 0, -1.0, 1.0)[:, None]
        C.append(c), N_.append(n), Q.append(np.linalg.norm(q - c[:, None], axis=-1).max(1))
    return np.concatenate(C), np.concatenate(N_), np.concatenate(Q)


def through(p, C, N_, Q, tree, gap, deep=0.045, k=96):
    """For each point of cloth: how far it has to go back, and which way, so that no face of the shell is under it."""
    d, i = tree.query(p, k, distance_upper_bound=deep + 0.02)
    near = np.isfinite(d)
    i = np.where(near, i, 0)
    v = p[:, None] - C[i]
    s = (v * N_[i]).sum(-1)                                                                # in front of the face (+) or behind it
    side = np.linalg.norm(v - s[..., None] * N_[i], axis=-1)
    over = np.where(near & (side < Q[i] + 0.004) & (s < deep), s + gap, 0)
    over = np.clip(over, 0, None)
    j = over.argmax(1)
    row = np.arange(len(p))
    return over[row, j], N_[i][row, j]


def tuck(o, gap=0.007, times=6, over=None, under=None, deep=0.045, spare=None):
    """The cloth goes under the shell: wherever it would come through a lame, it is drawn back behind it."""
    C, N_, Q = armour(o, over)
    tree = cKDTree(C)
    left, all_ = 0, 0
    for k, (name, mat, p, f, rest, marks) in enumerate(o.pieces):
        if (mat not in SOFT or name.split("_")[0] in HARD or name.startswith(("Staff", "Glove"))) if under is None else (name not in under):
            continue
        q = p.astype(float)
        e = np.concatenate([f[:, [a_, (a_ + 1) % f.shape[1]]] for a_ in range(f.shape[1])])
        W = coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (len(q), len(q))).tocsr()
        ring = diags(1 / np.maximum(np.asarray(W.sum(1)).ravel(), 1)) @ W
        for t in range(times):
            far, way = through(q, C, N_, Q, tree, gap, deep)
            if spare is not None:
                far = np.where(spare(p.astype(float)), 0.0, far)
            move = -way * far[:, None]
            if under is not None:                                                          # between two cloths: it gives way over a whole patch
                wide = move
                for _ in range(14):
                    soft = ring @ wide
                    wide = np.where(np.linalg.norm(move, axis=1, keepdims=True) > np.linalg.norm(soft, axis=1, keepdims=True), move, soft)
                q += wide * 0.8
                continue
            if t < times - 2:                                                              # the neighbours follow: no tooth in the cloth
                soft = ring @ (ring @ move)
                move = np.where(np.linalg.norm(move, axis=1, keepdims=True) > np.linalg.norm(soft, axis=1, keepdims=True), move, soft)
            q += move
        left += int((through(q, C, N_, Q, tree, 0.0, deep)[0] > 0.001).sum())
        all_ += len(q)
        o.pieces[k] = (name, mat, q.astype(np.float32), f, rest, marks)
    print("cloth: %d points of %d still through the shell" % (left, all_), flush=True)


def spires():
    aims = {**TRUNK, "head": (0.02, -0.05, 1), "upperarm.L": (0.42, 0.06, -1), "forearm.L": (0.24, -0.46, -1), "upperarm.R": (-0.55, -0.36, -1), "forearm.R": (-0.10, -0.95, 0.10), "hand.R": (0.05, -1, 0.10), **LEGS}
    o = Body("sentinel", aims, {"head": 14, "hand.R": upright(aims)}, hands=dict(L="rest", R="staff"))
    b, J = o.b, o.joint
    zw, neck = b.bones["spine1"][1][2] - 0.010, b.bones["neck"][1][2]
    under(o, "tar", 0.006, 0.010, 0.006, 3, 0.05)
    trousers(o, "tar", 0.140, 0.42, 12, blouse=0.03)
    sleeves(o, "tar", 0.086, 0.20)
    boots(o, "tar", 0.010, 0.34)
    for e in "LR":
        o.sheet("Glove", "hide", np.where(b.hand[e] > 0.35, 0.05, -1.0), 0.002, 0.0015)
        s = 1 if e == "L" else -1
        el, wr, sh = J(f"forearm.{e}"), J(f"hand.{e}"), J(f"upperarm.{e}")
        d = unit(wr - el)
        back = unit(np.cross(d, np.cross(unit(el - sh), d)) * 1.0 + np.array([s * 0.6, 0, 0.2]))
        ringed(o, "Vambrace", el + d * 0.018, wr - d * 0.012, 0.062, 0.043, 6, back, 2.3, 0.017)
        up = unit(el - sh)
        ringed(o, "Rerebrace", sh + up * 0.085, el - up * 0.022, 0.074, 0.064, 4, unit(np.array([s * 1.0, -0.25, 0.1])), 1.9, 0.016)
        ringed(o, "Elbow", el - up * 0.045, el + unit(wr - el) * 0.030, 0.072, 0.066, 2, unit(back + np.array([0, 0.4, 0])), 1.4, 0.022, peak=0.7)
        finger_lames(o, e)
        kn, an = J(f"shin.{e}"), J(f"foot.{e}")
        d = unit(an - kn)
        f_ = np.array([s * 0.12, -1.0, 0])
        ringed(o, "Greave", kn + d * 0.045, an - d * 0.035, 0.078, 0.060, 7, f_, 2.2, 0.018)
        at_, fw, _ = ground_frame(o, e)
        ringed(o, "Toe", at_ + fw * 0.030 + (0, 0, 0.072), at_ + fw * 0.215 + (0, 0, 0.040), 0.060, 0.044, 5, np.array([0, 0, 1.0]), 1.45, 0.016, peak=0.5)
        ringed(o, "Knee", kn - d * 0.050 + unit(f_) * 0.030, kn + d * 0.040 + unit(f_) * 0.022, 0.078, 0.076, 2, f_, 1.5, 0.022, peak=0.6)
    # the trunk: lames that bend towards the breastbone; they leave the arms free
    see, cy = trunk(o)
    for i in range(11):
        top_ = 1.650 - 0.0500 * i
        for side, mid_ in (("Front", 0.0), ("Back", np.pi)):
            wide = np.interp(top_, [1.12, 1.30, 1.36, 1.52, 1.60, 1.65], [1.64, 1.64, 1.20, 0.98, 1.15, 1.5]) if side == "Front" else np.interp(top_, [1.12, 1.30, 1.36, 1.52, 1.60, 1.65], [1.64, 1.64, 1.20, 1.02, 1.15, 1.5])
            w = np.linspace(-wide, wide, 111)
            dip = (0.048 if side == "Front" else 0.030) * np.exp(-(w / 0.62) ** 2)

            def at(w, drop):
                z_ = top_ - dip[None] - drop
                a_ = G._wrap(w + mid_)
                rr = see.ev(z_, np.broadcast_to(a_, z_.shape))
                out = np.stack(np.broadcast_arrays(np.sin(a_)[None], -np.cos(a_)[None], 0.0 * z_), -1)
                return np.stack([rr * np.sin(a_), cy - rr * np.cos(a_), z_], -1), unit(out + np.array([0, 0, 0.25]))
            taper = ramp(wide - np.abs(w), 0.0, 0.35) ** 0.5
            lame(o, "Trunk", at, w, lambda w_: 0.083 * (0.45 + 0.55 * taper) * (1 + 0.22 * np.exp(-(w_ / 0.35) ** 2)), 0.024, 0.0060, 9, keel=0.012, base=0.014 + 0.0004 * i)
    tight = b.drawn((b.trunk > 0.4) * 1.0, 0.09)
    z, a = b.p[:, 2], b.around
    # a high collar, the belt
    for i, (zz, r, h) in enumerate(((neck - 0.030, 0.098, 0.060), (neck - 0.008, 0.088, 0.055), (neck + 0.012, 0.079, 0.050))):
        w = np.linspace(0, TAU, 181)[:-1]
        v = np.linspace(0, 1, 12)
        rr = r + 0.030 * v[None] ** 1.6 + 0.003 * np.abs(np.cos(13 * w))[:, None] * v[None]
        c0 = J("neck", 0.1) * (1, 1, 0) + (0, -0.016, zz + (J("neck")[2] - neck) + 0.030)
        q = c0 + np.stack([rr * np.sin(w)[:, None], -rr * 1.10 * np.cos(w)[:, None], 0.012 * np.cos(w)[:, None] - h * v[None] + 0 * rr], -1)
        p, f, e = plate(q[:, ::-1], 0.005, closed=True)
        o.put("Collar", "shell", p, f, e, 0.4, lap=np.tile(np.tile(v[::-1], 180), 2))
    o.sheet("Belt", "hide", np.where(b.trunk > 0.3, np.minimum(z - zw + 0.055, zw + 0.020 - z), -1.0), 0.007, 0.022, on=tight, stitch=0.008)
    top = J("spine1")[2] - 0.045
    front, rear = o.back(top, ahead=True), o.back(top)
    mid = (front + rear) / 2
    o.part("Buckle", P.lathe([(0, 0), (0.034, 0), (0.036, 0.006), (0.024, 0.012), (0.012, 0.010), (0, 0.015)], 40, 0.0015, "bronze").move((0, front - 0.030, top + 0.012), z=(0, -1, 0.08)))
    # a long split robe of felt under tails of lames
    p = tube_around([(0, mid, top), (0, mid, top - 0.8)], [(0, 0.128, 0.4), (0.10, 0.178, 0.8), (0.30, 0.230, 0.5), (0.62, 0.285, 0.5)], 12, 0.014, 120, 40, (1.12, 0.95), 0.0)
    p = np.roll(p, -8, 1)[:, :105]                                                         # open in front
    o.hang("Robe", "felt", p, False, None, 1, mass=0.28, bend=0.5, stiff=18)
    for ang, n, w, l in ((62, 6, 0.200, 0.090), (-62, 6, 0.200, 0.090), (118, 5, 0.180, 0.085), (-118, 5, 0.180, 0.085), (180, 8, 0.215, 0.095)):
        q = np.radians(ang)
        d = np.array([np.sin(q), -np.cos(q), 0])
        hanging(o, (0.172 * np.sin(q), mid - 0.138 * np.cos(q), top + 0.012), d, n, w, l)
    # the shoulders
    for e, R, spikes in (("L", 0.185, ((-0.62, 0.13), (-1.02, 0.24), (-1.45, 0.30), (-1.9, 0.27), (-2.35, 0.21), (-2.8, 0.15))), ("R", 0.160, ((-0.5, 0.12), (-1.0, 0.16), (-1.5, 0.17), (-2.0, 0.14)))):
        s = 1 if e == "L" else -1
        a0 = J(f"upperarm.{e}")
        out = unit(np.array([s * 1.0, -0.16 if s > 0 else -0.62, 0.50]))
        ammonite(o, a0 + out * 0.098 + (0, 0, 0.004), out, np.array([0, 0.10, 1.0]), R, turn=s, spikes=spikes, mouth=np.radians(150 if s > 0 else 30), dome=0.20)
    o.sheet("Hood", "felt", np.where((b.head > 0.4) | (b.p[:, 2] > neck), 0.05, -1.0), 0.004, 0.004)
    helm(o)
    soles(o)
    staff(o, socket(o, "R"))
    o.after = lambda: tuck(o)
    return o


def soles(o):
    """Thick soles, with claws."""
    for e in "LR":
        at, f, s = ground_frame(o, e)
        x = np.linspace(-1, 1, 41)
        w = 0.056 * (1 - np.abs(x) ** 4) ** 0.5 * (1 + 0.20 * ramp(x, -0.2, 0.7))
        ring = np.concatenate([np.stack([0.085 + 0.172 * x, w], -1), np.stack([0.085 + 0.172 * x, -w], -1)[::-1]])
        o.part("Sole", P.plate(Polygon(ring).buffer(0.002), 0.030, 0.006, "sole", 0.4).move(at + (0, 0, 0.015), x=f, z=(0, 0, 1)))
        left = np.cross((0, 0, 1), f)
        k = np.linspace(0, 1, 9)[:, None]
        for y in (-0.034, 0.0, 0.034):
            o.part("Claw", P.tube(at + f * (0.225 + 0.075 * k) + left * y * (1 + 0.3 * k) + np.array([0, 0, 1.0]) * (0.030 + 0.016 * np.sin(np.pi * k) - 0.026 * k ** 2), np.linspace(0.0105, 0.0015, 9), 9, "chalk"))


def spiral_cone(high, r0, turns=9, over=0.40):
    """A shell in the shape of a screw, its point at the origin, its mouth at z = high."""
    n = 60 * turns
    w = np.linspace(0, TAU * turns, n)
    k = np.log(1.27) / TAU
    s = np.exp(k * (w - w[-1]))
    v = np.linspace(0, TAU, 17)
    r = r0 * s
    c = np.stack([r * over * np.sin(w), -r * over * np.cos(w), high * s], -1)
    rad = r[:, None] * 0.68 * (1 + 0.05 * np.abs(np.cos(9 * w))[:, None])
    e = np.stack([np.sin(w), -np.cos(w), 0 * w], -1)
    p = c[:, None] + e[:, None] * (rad * np.cos(v)[None])[..., None] + np.array([0, 0, 1.0]) * (rad * np.sin(v)[None] * 1.05)[..., None]
    return p.reshape(-1, 3), N.quads(n, 17), np.repeat(np.abs(np.cos(9 * w)), 17)


def staff(o, g):
    """To listen: its foot is a shell driven into the sand, a second one, by the ear, tells what the first one hears."""
    at = np.array([g[0], g[1], 0.0])
    p, f, tone = spiral_cone(0.44, 0.050)
    o.put("Staff_Foot", "shell", p + at + (0, 0, -0.15), f, 0.02, tone)
    high = 2.02
    o.part("Staff", P.lathe([(0.0, 0.17), (0.022, 0.175), (0.026, 0.20), (0.018, 0.245), (0.0125, 0.27), (0.0125, high - 0.10), (0.016, high - 0.09), (0.016, high - 0.04), (0.011, high - 0.03), (0, high - 0.03)], 20, 0.002, "metal").move(at))
    for z in (0.62, 0.98, 1.62, 1.78):
        o.part("Staff_Ring", P.lathe([(0.012, -0.012), (0.0175, -0.010), (0.0175, 0.010), (0.012, 0.012)], 20, 0.002, "bronze").move(at + (0, 0, z)))
    n = int(0.36 / 0.0066)
    t = np.linspace(0, TAU * n, n * 12)
    o.part("Staff_Grip", P.tube(at + np.stack([0.0146 * np.cos(t), 0.0146 * np.sin(t), g[2] - 0.18 + 0.36 * t / t[-1]], 1), 0.0034, 6, "tar"))
    p, f, tone = spiral_cone(0.34, 0.056, 8)                                              # the shell by the ear
    ear = o.with_head(np.array([[-0.10, -0.05, o.h.eye[2]]]))[0]
    d = unit(ear - (at + (0, 0, 1.70)))
    M = P.frame(None, None, d)
    top = at + (0, 0, high - 0.06)
    o.put("Ear", "shell", p @ M + top - d * 0.18, f, 0.02, tone)
    o.part("Tip", P.tube(np.array([top + (0, 0, 0.02), top + (0, 0, 0.12), top + (0, 0.004, 0.24)]), np.array([0.011, 0.008, 0.001]), 12, "chalk"))


# ------------------------------------------------------------ the silent ---
def outline(o, zz, th, cy, margin, but=None):
    """How far a line drawn tight around somebody lies from their axis, `margin` metres further out. (heights, around)."""
    p = o.cage[0][0] if but is None else o.cage[0][0][~but]
    u = np.stack([np.sin(th), -np.cos(th)], -1)
    r = np.empty((len(zz), len(th)))
    for i, z in enumerate(zz):
        q = p[np.abs(p[:, 2] - z) < 0.035][:, :2] - (0, cy)
        h = (q @ u.T).max(0) + margin                                                      # how far they reach in every direction
        c = np.cos(th[:, None] - th[None])
        r[i] = np.where(c > 0.05, h[None] / np.maximum(c, 0.05), 9).min(1)
    return r


def mantle(o, zz, th, cy, margin, bell, but=None):
    """A volume thrown over somebody, arms included. (heights, around, 3)."""
    r = outline(o, zz, th, cy, margin, but)
    r = np.maximum.accumulate(r[::-1], 0)[::-1] * 0.92 + r * 0.08                          # what is above leads what is below
    pad = np.concatenate([r[:, -8:], r, r[:, :8]], 1)
    r = ndi.gaussian_filter(pad, (2.2, 1.6), mode="nearest")[:, 8:-8] * bell(zz)[:, None]
    u = np.stack([np.sin(th), -np.cos(th)], -1)
    return np.concatenate([r[..., None] * u[None] + (0, cy), np.broadcast_to(zz[:, None, None], r.shape + (1,))], -1)


def trunk(o, lo=1.02, hi=1.66, cy=-0.045):
    """The trunk without its arms, drawn tight: how far it reaches from its axis (0, cy), by height and by angle (0: ahead, towards the left)."""
    zz, th = np.linspace(lo, hi, 65), np.linspace(-np.pi, np.pi, 181)[:-1]
    arms = np.maximum(o.b.arm["L"].w, o.b.arm["R"].w)[:len(o.h.points)] > 0.45
    r = outline(o, zz, th, cy, 0.0, arms)
    r = ndi.gaussian_filter(np.concatenate([r[:, -12:], r, r[:, :12]], 1), (2.0, 2.0), mode="nearest")
    return RectBivariateSpline(zz, np.concatenate([th[-12:] - TAU, th, th[:12] + TAU]), r, kx=1, ky=1), cy


def lame(o, name, at, w, high, flare, thick=0.0055, ribs=11, keel=0.0, base=0.012, tone=0.5):
    """One lame. at(w, drop) -> point and direction outwards, for angles `w` and metres below its upper border; high(w): its height."""
    v = np.r_[0, 0.02, 0.06, np.linspace(0.13, 0.90, 11), 0.955, 0.985, 1.0][:, None]
    rib = np.abs(np.cos(w * ribs)) ** 1.5
    q, out = at(w, v * high(w)[None])
    lift = base + flare * v ** 1.6 + 0.0035 * rib[None] * v + keel * np.exp(-(w[None] / 0.075) ** 2) * (0.35 + 0.65 * v)
    p, f, e = plate((q + out * lift[..., None])[:, ::-1], thick)
    m, n = len(f) // 2, len(v)
    lap, r = np.tile(np.repeat(v[:, 0], len(w)), 2), np.tile(np.tile(rib[::-1], n), 2)
    o.put(name, "shell", p, f[:m], e, tone * 0.6 + 0.4 * r, lap=lap)
    o.put(name + "_Inside", "nacre", p, f[m:], e)


def ringed(o, name, a, b, r0, r1, n, front, open_=2.2, flare=0.016, ribs=6, over=1.65, peak=0.35):
    """Lames around a limb, from a to b, that face `front`; they stop `open_` radians on either side."""
    axis = b - a
    L = np.linalg.norm(axis)
    d = axis / L
    x = unit(front - d * (front @ d))
    y = np.cross(d, x)
    w = np.linspace(-open_, open_, 61)
    for i in range(n):
        s0, step = L * i / n, L / n

        def at(w, drop):
            s_ = s0 + drop - 0.25 * step
            r = np.interp(s_, [0, L], [r0, r1])
            out = np.cos(w)[None, :, None] * x + np.sin(w)[None, :, None] * y
            out = np.broadcast_to(out, s_.shape + (3,))
            return a + d * s_[..., None] + out * r[..., None], out
        taper = ramp(open_ - np.abs(w), 0.0, 0.7) ** 0.5
        lame(o, name, at, w, lambda w_: step * over * (0.35 + 0.65 * taper) * (1 + peak * np.exp(-(w_ / 0.5) ** 2)), flare, 0.0050, ribs, keel=0.007, base=0.006)


def muets():
    o = Body("sentinel", {**TRUNK, "head": (0.02, -0.06, 1), "upperarm.L": (0.24, -0.02, -1), "forearm.L": (0.06, -0.22, -1), "upperarm.R": (0.02, -0.79, -0.62), "forearm.R": (0.66, -0.24, 0.80), "hand.R": (0.10, 0.02, 1),
                          **LEGS}, {"head": 10}, hands=dict(L="rest", R="point"))
    b = o.b
    boots(o, "felt", 0.012, 0.30)
    for e in "LR":
        at, f, s = ground_frame(o, e)
        x = np.linspace(-1, 1, 41)
        w = 0.062 * (1 - np.abs(x) ** 3) ** 0.5
        ring = np.concatenate([np.stack([0.085 + 0.175 * x, w], -1), np.stack([0.085 + 0.175 * x, -w], -1)[::-1]])
        o.part("Sole", P.plate(Polygon(ring).buffer(0.002), 0.034, 0.010, "felt", 0.4).move(at + (0, 0, 0.017), x=f, z=(0, 0, 1)))
        o.sheet("Glove", "felt", np.where(b.hand[e] > 0.3, 0.05, -1.0), 0.003, 0.002)
    under(o, "felt", 0.006, 0.012, 0.008, 2, 0.05)
    # the mass of the coat: one volume, from the neck to the ground, around the arms as well
    cy = -0.095
    zz, th = np.r_[np.linspace(0.165, 1.50, 58), np.linspace(1.515, 1.735, 22)], np.linspace(0, TAU, 145)[:-1]
    s = mantle(o, zz, th, cy, 0.020, lambda z: 1 + 0.10 * ramp(1.25 - z, 0, 1.2), (b.arm["R"].w[:len(o.h.points)] > 0.4) | (N.REST & (b.arm["L"].w[:len(o.h.points)] > 0.4)))
    f = N.quads(len(zz), len(th))
    f = np.concatenate([f, np.stack([np.arange(len(zz) - 1) * 144 + 143, np.arange(1, len(zz)) * 144 + 143, np.arange(1, len(zz)) * 144, np.arange(len(zz) - 1) * 144], -1)])[:, ::-1]
    skin = s.reshape(-1, 3)
    n, z, ang = V.normals(skin, f), skin[:, 2], np.tile(th, len(zz))
    fold = (np.abs(np.sin(9 * ang + 1.5 * np.sin(2.2 * z) + 0.8 * np.sin(3 * ang))) ** 0.7 - 0.5) * 0.040 * ramp(1.35 - z, 0, 0.9)
    robe = finer((skin - n * (0.030 - fold)[:, None]).reshape(len(zz), -1, 3), True, 2)
    m, w = robe.shape[:2]
    g_ = np.concatenate([N.quads(m, w), np.stack([np.arange(m - 1) * w + w - 1, np.arange(1, m) * w + w - 1, np.arange(1, m) * w, np.arange(m - 1) * w], -1)])[:, ::-1]
    o.put("Robe", "ember", robe.reshape(-1, 3), g_, np.maximum(robe[..., 2].ravel() - 0.075, 0.0))
    wind = np.array([0.80, 0.42, 0.16])
    gust = lambda q: 0.55 + 0.45 * np.sin(5.1 * q[:, 0] + 3.0 * q[:, 1] + 7.0 * q[:, 2] + 1.0) * np.sin(2.3 * q[:, 2] - 4.0 * q[:, 1])
    open_ = 0.016 + 0.075 * ramp(1.30 - z, 0, 1.15)
    ahead = (np.cos(ang) > 0) & (np.abs(skin[:, 0] - 0.01) < open_) & (z < 1.46)
    for k, (lo, hi, gap, long, wide, lift) in enumerate(((0.15, 0.45, 0.0280, 0.26, 0.026, 0.16), (0.42, 0.80, 0.0270, 0.46, 0.027, 0.20), (0.78, 1.18, 0.0260, 0.56, 0.026, 0.24), (1.14, 1.50, 0.0245, 0.62, 0.024, 0.26), (1.46, 1.585, 0.0195, 0.52, 0.021, 0.30))):
        ragged = z + 0.11 * np.sin(5 * ang + 2.1 * k) * np.sin(3 * ang + 4 * z)              # no row ends on a line
        r, u = sown(skin, f, gap, 11 + k, (ragged > lo) & (ragged < hi) & ~ahead)
        lee = np.clip(u @ unit(wind), -0.25, 1)
        blow = wind * (gust(r) * (0.45 + 0.95 * np.clip(lee, 0, 1)))[:, None]
        reach = np.minimum(long, r[:, 2] - 0.03 + 0.25 * np.clip(lee, 0, 1))
        P_, Q_, e, tone, share, rest = strips(r, u, reach, wide, lift + 0.25 * np.clip(lee, 0, 1), blow, 3 + k, 15, 0.0020, 0.10, stiff=0.30)
        o.put("Coat", "tongues", P_, Q_, e, tone, rest, share=share, high=P_[:, 2])
    # the arms: wound at the wrist, and fringed like the rest
    bands(o, "felt", arms=(0.04, 0.02), legs=None, lift=0.011)
    for i, e in enumerate("LR"):
        c = b.arm[e]
        run = sum(c.length)
        where = (c.w > 0.6) & (c.l > 0.05) & (c.l < run - 0.07)
        r, u = sown(o.p + o.n * 0.016, b.q, 0.018, 21 + i, where)
        P_, Q_, e_, tone, share, rest = strips(r, u, 0.27, 0.019, 0.22, np.array([0.30, 0.16, 0.0]), 31 + i, 11, 0.0018, 0.10, stiff=0.28)
        o.put("Fringe", "tongues", P_, Q_, e_, tone, rest, share=share, high=P_[:, 2])
    # what it hangs from: a collar of dark metal
    v = np.linspace(0, 1, 90)                                                              # rings one in the other, as a drop makes on water
    at = np.interp(1.545 + 0.185 * v, zz, np.arange(len(zz)))
    lo, k = np.floor(at).astype(int).clip(0, len(zz) - 2), (at % 1.0)[:, None, None]
    ring = s[lo] * (1 - k) + s[lo + 1] * k
    ring = np.concatenate([ring[:, -6:], ring, ring[:, :6]], 1)
    ring = ndi.gaussian_filter(ring, (5, 1.5, 0), mode="nearest")[:, 6:-6]
    away = unit(np.concatenate([ring[..., :2] - (0, cy), np.interp(v, [0, 1], [0.10, 0.75])[:, None, None] * np.full(ring.shape[:2] + (1,), 0.25)], -1))
    ring = ring + away * (0.016 + 0.014 * np.sin(np.pi * v) ** 0.7 + 0.0085 * np.abs(np.sin(6 * np.pi * v)) ** 0.75)[:, None, None]
    q, g, ed = plate(finer(ring, True, 2).transpose(1, 0, 2), 0.008, closed=True)
    o.put("Collar", "metal", q, g, ed, 0.3)
    # the mirror
    c, eye = -0.060, o.h.eye[2]
    t = np.sin(np.linspace(-np.pi / 2, np.pi / 2, 90)) * 0.999
    u = np.linspace(-1, 1, 61)
    w = np.maximum(1 - np.abs(t) ** 2.2, 0) ** 0.60
    x = 0.112 * w[:, None] * u[None]
    zz = eye - 0.012 + 0.188 * t[:, None] + 0 * x
    y = c - 0.158 + 5.6 * x ** 2 + 0.052 * t[:, None] ** 2 + 0.05 * np.maximum(t, 0)[:, None] ** 3
    q, g, ed = plate(np.stack([x, y, zz], -1), 0.005, r=0.004)
    o.put("Mirror", "mirror", o.with_head(q), g, ed, 0.2, q)
    ring = np.concatenate([np.stack([x[:, 0], y[:, 0], zz[:, 0]], -1), np.stack([x[:, -1], y[:, -1], zz[:, -1]], -1)[::-1]])
    o.part("Mirror_Rim", P.tube(o.with_head(P.spline(np.concatenate([ring[::3], ring[:1]]), 220)), 0.0062, 10, "metal"))
    # its mane
    hp, hn = o.p, o.n
    rp = b.p
    top = rp[:, 2] - eye
    mane = ((b.head > 0.55) & (rp[:, 1] > c + 0.012 - 0.55 * np.maximum(top - 0.045, 0)) & (rp[:, 2] > o.h.chin[2] - 0.05)) | ((rp[:, 2] > b.bones["neck"][1][2] - 0.03) & (b.trunk > 0.5) & (rp[:, 1] > c + 0.020))
    r, m = sown(hp + hn * 0.010, b.q, 0.0125, 4, mane)
    high = ramp(r[:, 2], 1.78, 1.93)
    down = np.stack([0 * high, 0.35 + 0.9 * high, -1 + 0.95 * high], -1)
    P_, Q_, e, tone, share, rest = strips(r, m, 0.19 + 0.07 * high, 0.017 + 0.003 * high, 0.40 + 0.5 * high, np.array([0.30, 0.55, 0.05]) + np.array([0, 0.45, 0.55]) * high[:, None], 6, 11, 0.0018, 0.14, down)
    o.put("Mane", "tongues", P_, Q_, e, tone, rest, share=share, high=P_[:, 2])
    return o


WIND = dict(voiles=((0.75, 0.55, 0.10), 130.0), spires=((0, 0, 0), 0.0), muets=((0, 0, 0), 0.0))


def dressed(who, again=False, told=True):
    uses = dict(voiles=(voiles, layered, upright, socket, armour, through, tuck, sail, both_ways, trunk, outline), spires=(spires, upright, socket, finger_lames, armour, through, tuck, outline, trunk, lame, ringed, lances, ammonite, helm, hanging, soles, spiral_cone, staff), muets=(muets, mantle, outline))[who] + (windings, folds, under, bands, boots, trousers, sleeves)
    src = "".join(inspect.getsource(q) for q in uses) + (Path(__file__).parent / "nomad_body.py").read_text() + str(WIND[who])
    f = CACHE / f"{who}_{hashlib.sha1(src.encode()).hexdigest()[:10]}.pickle"
    if f.exists() and not again:
        return pickle.loads(f.read_bytes())
    o = globals()[who]()
    if o.cloths:
        o.settle(56, WIND[who], 5, hold={1: 0.0, 20: 0.0, 32: 1.0})
    if getattr(o, "after", None):
        o.after()
    if told:
        print(who, len(o.pieces), "pieces,", sum(len(p[3]) for p in o.pieces), "faces", flush=True)
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_bytes(pickle.dumps(o.pieces, 5))
    return o.pieces
