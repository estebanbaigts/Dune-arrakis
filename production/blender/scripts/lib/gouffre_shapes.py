"""The Gouffre, the creature of Ocrane: three shapes to choose from, as numbers. Plain numpy and numba, no Blender.

voute    a cathedral that walks: a front like a pointed arch with two horns for towers, one eye that is a rose window under a visor of stone, a gate of
         arches that close one inside the other. Behind it a vault of ribs with panes of coloured glass, carried by piers on flying arches, that step.
herse    a wall that comes: a shield wider than a town, eyes of black glass under its brow, and a portcullis of blades that combs the sand.
spire    a fortress that crawls: a shell as high as a mountain, bristling with lances, dragged by arms that come out of its dark door.

One unit is ten metres; x ahead of it, y to its left, z up from the plain.
"""
from __future__ import annotations

import math

import numba as nb
import numpy as np
from scipy.interpolate import CubicSpline

from rock import noise
from worm_plan import Spine, cracks

rgb = lambda *v: np.array(v, float)
BASALT, SOOT, CHALK, VERDIGRIS = rgb(0.026, 0.030, 0.036), rgb(0.010, 0.011, 0.014), rgb(0.66, 0.60, 0.49), rgb(0.10, 0.27, 0.215)
IVORY, RUST, WINE, COPPER = rgb(0.56, 0.48, 0.36), rgb(0.23, 0.068, 0.026), rgb(0.030, 0.010, 0.012), rgb(0.42, 0.17, 0.060)
PEARL, ROSE, INK, SLATE = rgb(0.62, 0.55, 0.47), rgb(0.38, 0.165, 0.105), rgb(0.014, 0.013, 0.022), rgb(0.040, 0.046, 0.060)


def step(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bump(x, at, wide):
    return np.exp(-((np.asarray(x, float) - at) / wide) ** 2)


def lay(under, over, much):
    """One colour laid over another."""
    return under + (over - under) * np.clip(much, 0, 1)[..., None]


# ----------------------------------------------------------------- noises ---
@nb.njit(parallel=True, fastmath=True, cache=True)
def _noises(x, y, z, s, octaves, sharp):
    out = np.empty(x.size, np.float32)
    for i in nb.prange(x.size):
        a, r, t, X, Y, Z = 0.5, 0.0, 0.0, x[i], y[i], z[i]
        for o in range(octaves):
            n = noise(X, Y, Z, s + o)
            r += a * (1 - abs(2 * n - 1) if sharp else n)
            t += a
            X, Y, Z = X * 2.03 + 17.1, Y * 2.03 + 5.3, Z * 2.03 + 9.7
            a *= 0.52
        out[i] = r / t
    return out


def fbm(V, size, octaves=5, seed=0, sharp=False):
    """0..1, lumps of about `size` units; sharp: ridges with round hollows between them."""
    q = [np.ascontiguousarray(V[..., k], dtype=np.float64).ravel() / size for k in range(3)]
    return _noises(*q, seed, octaves, sharp).reshape(V.shape[:-1])


def crazed(V, size, seed):
    """How far from the crack between two scales (0 on it), and a number of its own for each."""
    q = [np.ascontiguousarray(V[..., k] / size, dtype=np.float32) for k in range(3)]
    return cracks(*q, seed)


# ----------------------------------------------------------------- meshes ---
def _quads(rows, cols, closed):
    i = np.arange(rows - 1)[:, None] * cols
    j = np.arange(cols if closed else cols - 1)[None]
    k = (j + 1) % cols
    return np.stack([i + j, i + cols + j, i + cols + k, i + k], -1).reshape(-1, 4)


def normals(V, closed):
    """Of a grid of points: outwards when its columns go round to the left of the way its rows go."""
    a = np.gradient(V, axis=-3)
    b = 0.5 * (np.roll(V, -1, -2) - np.roll(V, 1, -2)) if closed else np.gradient(V, axis=-2)
    N = np.cross(a, b)
    return N / np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-9)


class Parts:
    """Grids gathered in one mesh, with the colour of each of their points and how polished it is."""

    def __init__(self):
        self.v, self.f, self.c, self.g, self.n = [], [], [], [], 0

    def add(self, V, colour, gloss=0.3, closed=True):
        """V: (..., rows, columns, 3): one grid, or many of the same size."""
        V = np.asarray(V, float)
        shape = V.shape[:-1]
        many = int(np.prod(shape[:-2], dtype=int))
        F = _quads(*shape[-2:], closed)
        size = shape[-2] * shape[-1]
        self.f.append((F[None] + self.n + np.arange(many)[:, None, None] * size).reshape(-1, 4).astype(np.int32))
        self.v.append(V.reshape(-1, 3).astype(np.float32))
        self.c.append(np.broadcast_to(colour, shape + (3,)).reshape(-1, 3).astype(np.float32))
        self.g.append(np.broadcast_to(gloss, shape).reshape(-1).astype(np.float32))
        self.n += many * size

    def all(self):
        return tuple(np.concatenate(q) for q in (self.v, self.f, self.c, self.g))


def curve(points, n):
    """A smooth line through these points, walked at constant speed: places, and the way it goes."""
    p = np.asarray(points, float)
    t = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1) ** 0.75)])
    c = CubicSpline(t, p)(np.linspace(0, t[-1], 400))
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))])
    q = np.stack([np.interp(np.linspace(0, d[-1], n), d, c[:, k]) for k in range(3)], 1)
    T = np.gradient(q, axis=0)
    return q, T / np.linalg.norm(T, axis=1, keepdims=True), d[-1]


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def scythe(out, path, edge, half, thick, seed, colour, tip=CHALK, chips=0.35, cols=44, rows=None, fine=0.26, gloss=0.55, worn=1.0, plates=0.0):
    """A blade along a line. edge: the way its cutting edge looks, half, thick: half of its width and of its thickness along it (functions of 0..1).
    Its back is round and ribbed, its sides are hollow, its edge is chipped and paler."""
    long = np.linalg.norm(np.diff(np.asarray(path, float), axis=0), axis=1).sum()
    rows = rows or int(np.clip(long / fine, 24, 320))
    c, T, long = curve(path, rows)
    u = np.linspace(0, 1, rows)
    E = np.broadcast_to(edge, c.shape)
    E = unit(E - T * (E * T).sum(1, keepdims=True))
    O = np.cross(T, E)
    q = np.linspace(0, 2 * np.pi, cols, endpoint=False)
    x = np.cos(q)
    y = np.sign(np.sin(q)) * np.abs(np.sin(q)) ** 0.8 * (0.5 + 0.5 * np.clip(0.55 - 0.75 * x, 0, 1)) * 1.35
    y = y * (1 - 0.42 * bump(x, 0.02, 0.30))                                   # a hollow along each side
    h, t = half(u), thick(u)
    Q = np.stack([np.broadcast_to(x[None] * h[:, None], (rows, cols)) * 1.0, y[None] * t[:, None] + 0 * u[:, None], np.broadcast_to(u[:, None] * long * 0.30, (rows, cols))], -1) + seed * 7.13
    lumps, lines = fbm(Q, 2.6, 5, seed), fbm(Q * (1, 1, 0.5), 0.85, 4, seed + 9, True)
    bite = np.clip(fbm(np.stack([u * long / 2.1, 0 * u + seed * 3.7, 0 * u], -1), 1.0, 4, seed + 5) - 0.46, 0, 1) * 4.2          # what it has lost along its edge
    X = x[None] * h[:, None] * (1 - chips * bite[:, None] * step(0.35, 1.0, x)[None])
    grow = 1 + 0.16 * (fbm(np.stack([u * long / 3.3, 0 * u + seed * 1.9, 0 * u], -1), 1.0, 3, seed + 3)[:, None] - 0.5) * step(0.2, -0.6, x)[None] + 0.07 * np.cos(q * 9)[None]     # uneven knots, and ribs along it
    k = np.minimum(1.0, 1.4 * t / max(t.max(), 1e-6))[:, None]
    Y = y[None] * t[:, None] * grow + np.sign(y)[None] * (0.55 * (lumps - 0.5) + 0.34 * (lines - 0.6)) * k
    crack = 1.0
    if plates:                                                                     # scales as hard as stone, that do not lie quite level
        W = np.stack([X, Y, np.broadcast_to(u[:, None] * long, X.shape)], -1) + 0.5 * plates * (lumps - 0.5)[..., None] + seed * 3.1
        gap, own = crazed(W * (1, 1, 0.75), plates, seed + 2)
        small, _ = crazed(W, 0.42 * plates, seed + 4)
        away = (0.30 * (own - 0.5) - 0.36 * bump(gap, 0, 0.075) - 0.10 * bump(small, 0, 0.11)) * plates * k * 0.55
        X, Y = X + away * x[None], Y + away * np.sin(q)[None]
        crack = (1 - 0.85 * bump(gap, 0, 0.065)) * (1 - 0.45 * bump(small, 0, 0.10)) * (0.80 + 0.45 * own)
    V = c[:, None] + X[..., None] * E[:, None] + Y[..., None] * O[:, None] + ((0.5 * (lumps - 0.5) * k) * (x < 0)[None])[..., None] * E[:, None]
    hollow = np.clip(1.6 * (0.62 - lines), 0, 1)
    pale = np.clip(step(0.55, 1.0, x)[None] * (0.55 + 0.9 * lumps) + step(0.62, 1.0, u)[:, None] * (0.25 + 0.9 * lumps) + 0.8 * np.clip(lines - 0.80, 0, 1) * 4 * step(0.0, -0.8, x)[None], 0, 1) * worn
    C = lay(np.asarray(colour) * (0.55 + 0.9 * lumps)[..., None], np.asarray(tip) * (0.62 + 0.55 * lines)[..., None], pale)
    C = C * ((1 - 0.62 * hollow * (1 - 0.6 * pale)) * crack)[..., None]
    out.add(V, C, gloss * (1 - 0.6 * pale))
    end = c[-1] + T[-1] * h[-1] * 0.8
    out.add(np.stack([V[-1], np.broadcast_to(end, V[-1].shape)]), np.asarray(tip) * 0.9, 0.3)
    return c, T


def spikes(out, root, way, long, wide, colour, tip, seed=1, bend=None, sides=12, rows=22, gloss=0.5, ridged=0.16, flat=1.0, across=None):
    """Many cones at once: where, towards what, how long and how wide; bend: how far their tip is moved."""
    root, way = np.asarray(root, float), unit(np.asarray(way, float))
    n = len(root)
    long, wide = np.broadcast_to(long, n).astype(float), np.broadcast_to(wide, n).astype(float)
    bend = np.zeros((n, 3)) if bend is None else np.broadcast_to(bend, (n, 3))
    u = np.linspace(0, 1, rows) ** 0.9
    c = root[:, None] + way[:, None] * (long[:, None] * u)[..., None] + bend[:, None] * (u ** 2.1)[None, :, None]
    T = unit(np.gradient(c, axis=1))
    a = np.broadcast_to((0.31, 0.17, 0.93), (n, 3)) if across is None else np.broadcast_to(across, (n, 3))
    A = unit(a[:, None] - T * (a[:, None] * T).sum(-1, keepdims=True))
    B = np.cross(T, A)
    q = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    r = np.random.default_rng(seed)
    knots = 1 + ridged * (np.sin(u[None] * r.uniform(20, 46, (n, 1)) + r.uniform(0, 6, (n, 1))) * (1 - u[None]) + 0.6 * r.normal(size=(n, rows)) * 0.5)
    R = (wide[:, None] * (1 - u[None]) ** 0.80 * knots + 0.02)[..., None] * (1 + 0.12 * np.cos(3 * q)[None, None])
    V = c[:, :, None] + (R * np.cos(q))[..., None] * A[:, :, None] + (R * np.sin(q) * flat)[..., None] * B[:, :, None]
    g = r.uniform(0.75, 1.15, (n, 1)) * (0.88 + 0.24 * r.random((n, rows)))
    C = lay(np.broadcast_to(np.asarray(colour), (n, rows, 3)), np.asarray(tip), np.broadcast_to(step(0.18, 0.95, u)[None], (n, rows))) * g[..., None]
    out.add(V, np.broadcast_to(C[:, :, None], V.shape), gloss)


# ------------------------------------------------------------- 1. the vault ---
def pointed(foot, spring, top, n=9, start=0.0):
    """Half of a pointed arch, from its top to its spring: how far from the middle, how high."""
    c = ((top - spring) ** 2 - foot ** 2) / (2 * foot)
    a = np.linspace(math.asin((top - spring) / (c + foot)) * (1 - start), 0, n)
    return (c + foot) * np.cos(a) - c, spring + (c + foot) * np.sin(a)


def across(z, foot, spring, top):
    """How wide (half) a pointed arch is at this height."""
    c = ((top - spring) ** 2 - foot ** 2) / (2 * foot)
    return np.sqrt(np.maximum((c + foot) ** 2 - np.clip(np.asarray(z, float) - spring, 0, top - spring) ** 2, 0)) - c


def leaded(V, size, seed, dim=1.0, hue=None):
    """Stained glass: pieces of its own colour each, and the lead between them. hue: one colour for each point instead, lighter or darker from one piece to the next."""
    crack, own = crazed(V, size, seed)
    g = fbm(V, 0.35 * size, 5, seed + 1)
    kinds = np.array([VERDIGRIS * (0.6, 0.9, 1.3), VERDIGRIS * (0.35, 0.62, 1.1), VERDIGRIS * (0.8, 1.2, 1.7), rgb(0.30, 0.15, 0.028), rgb(0.15, 0.020, 0.016), VERDIGRIS * (0.55, 1.0, 1.35), VERDIGRIS * (0.3, 0.45, 0.8), rgb(0.24, 0.20, 0.13)])
    C = kinds[np.minimum((own * len(kinds)).astype(int), len(kinds) - 1)] * (0.55 + 0.9 * g)[..., None] * dim if hue is None else hue * ((0.40 + 1.2 * own) * (0.55 + 0.9 * g))[..., None] * dim
    return C * (1 - 0.94 * bump(crack, 0, 0.075))[..., None], bump(crack, 0, 0.09)


def voute(seed=3):
    body, skin, glass = Parts(), Parts(), Parts()
    r = np.random.default_rng(seed)
    FOOT, SPRING, TOP = 39.0, 60.0, 131.0
    front = lambda y, z, out=0.0: np.stack(np.broadcast_arrays(56 + 0.24 * (np.asarray(z, float) - 60) - 0.0105 * np.asarray(y, float) ** 2 + out, np.asarray(y, float), np.asarray(z, float)), -1)
    ahead = np.array([1.0, 0, -0.24]) / math.hypot(1, 0.24)
    taper = lambda w, p=0.75: (lambda u: w * (1 - u) ** p + 0.04)
    # ---- its front: a great pointed arch, whose sides are its first two legs
    for side in (-1, 1):
        y, z = pointed(FOOT, SPRING, TOP, 7)
        path = [front(0, TOP + 3)] + [front(side * a, b) for a, b in zip(y[1:], z[1:])] + [front(side * 45, 40, 5), front(side * 46, 20, 7), front(side * 40, -6, 9)]
        scythe(body, path, (1, 0.35 * side, 0), lambda u: 4.6 + 3.6 * bump(u, 0.50, 0.20) - 3.8 * step(0.72, 1.0, u), lambda u: 3.0 + 2.6 * bump(u, 0.52, 0.18) - 2.2 * step(0.72, 1.0, u), 11 + side, BASALT, cols=110, chips=0.5, plates=3.2)
        # its horns: the two towers of this cathedral
        horn = [front(side * 31, 74, -2), front(side * 45, 97, -5), front(side * 55, 121, -6), front(side * 56, 145, 2), front(side * 45, 167, 17)]
        scythe(body, horn, (0.25, side, 0.2), lambda u: 7.4 * (1 - u) ** 0.72 * (0.35 + 0.65 * step(0, 0.16, u)) + 0.05, lambda u: 5.6 * (1 - u) ** 0.78 * (0.35 + 0.65 * step(0, 0.16, u)) + 0.05, 21 + side, BASALT, cols=110, chips=0.6, plates=2.6)
        c, T, _ = curve(horn, 300)
        for row, (o, m) in enumerate((((0.1, side, 0.35), 15), ((1.0, 0.1 * side, 0.1), 11))):                    # hooks along them, as on a spire
            k = np.linspace(46, 270, m).astype(int)
            o = unit(np.array(o))
            L = 11.5 * (1 - k / 330) * r.uniform(0.7, 1.2, m)
            spikes(body, c[k] + o * (5.8 * (1 - k / 300) ** 0.75)[:, None], o + 0.5 * T[k], L, 0.20 * L, BASALT, CHALK, 40 + row + 5 * side, bend=T[k] * (0.55 * L)[:, None], sides=16, rows=28)
        # and blades that stand out of the arch
        m = 9
        y, z = pointed(FOOT, SPRING, TOP, m + 3, 0.08)
        y, z = y[:m], z[:m]
        o = unit(np.stack([0.25 + 0 * y, side * (y + 26), z - SPRING + 8], -1))
        L = r.uniform(8, 19, m) * np.where(np.arange(m) % 2, 0.55, 1.0)
        spikes(body, front(side * y, z) + o * 2.5, o, L, 0.10 * L + 0.7, BASALT, CHALK, 60 + side, bend=np.array([[-0.10, 0, 0.32]]) * L[:, None], sides=18, rows=34, flat=0.6)
    scythe(body, [front(0, TOP - 6, 2), front(0, TOP + 11, 3), front(0, TOP + 29, 10)], (1, 0, 0), taper(5.2), taper(3.6, 0.8), 25, BASALT, cols=60, chips=0.5)
    # ---- its eye: a rose window, that looks down
    E, RE = front(0, 91), 17.0
    up = np.array([0.24, 0, 1.0]) / math.hypot(1, 0.24)
    disc = lambda rr, th, out=0.0: E + (rr * np.cos(th))[..., None] * np.array([0, 1.0, 0]) + (rr * np.sin(th))[..., None] * up + np.asarray(out + 0 * rr)[..., None] * ahead
    rr, th = np.meshgrid(np.linspace(0.02, RE, 220), np.linspace(0, 2 * np.pi, 1080, endpoint=False), indexing="ij")
    dome = 5.4 * np.sqrt(np.clip(1 - (rr / (RE * 1.12)) ** 2, 0, 1))
    outer_t, inner_t = ((th / (2 * np.pi) * 18) % 1) - 0.5, ((th / (2 * np.pi) * 36) % 1) - 0.5
    a = np.clip((rr - 10.9) / 5.5, 0, 1)
    petal = step(0.02, 0.07, 0.43 * np.sqrt(np.clip(1 - a ** 3.0, 0, 1)) - np.abs(outer_t)) * step(10.8, 11.2, rr) * step(16.5, 16.2, rr)
    x, y = rr * np.cos(th), rr * np.sin(th)
    slit = 1.75 * np.clip(1 - (np.abs(y) / 9.4) ** 1.7, 0, 1)
    pupil = step(0.35, 0.0, np.abs(x) - slit) * step(9.6, 9.3, np.abs(y))
    iris = step(10.4, 10.0, rr) * (1 - pupil)
    rim = bump(np.abs(x) - slit, 0.42, 0.24) * step(9.7, 8.8, np.abs(y))
    fibre = fbm(np.stack([rr * 0.16, 14 * np.cos(th), 14 * np.sin(th)], -1), 1.0, 5, 31, True)
    fine = fbm(np.stack([rr * 0.30, 46 * np.cos(th), 46 * np.sin(th)], -1), 1.0, 4, 32, True)
    old = fbm(np.stack([x, y, 0 * x], -1), 5.0, 6, 34)
    lead, own_ = crazed(np.stack([x, y, 0 * x], -1), 2.1, 36)
    stone = 1 - np.maximum(petal, iris)
    V = disc(rr, th, dome + 0.9 * stone * (1 - pupil) - 2.2 * pupil + 0.25 * (fibre - 0.5) * iris)
    g = fbm(V, 1.6, 5, 33)
    near = np.exp(-np.maximum(np.abs(x) - slit, 0) / 2.6)
    fire = rgb(1.0, 0.29, 0.026) * ((0.02 + 0.40 * np.clip(2.5 * (fibre - 0.42), 0.04, 1) * (0.30 + 1.0 * fine) * (0.30 + 1.0 * near + 0.25 * bump(rr, 7.6, 1.2)) * (0.45 + 0.9 * old))
                                    * (1 - 0.75 * bump(0.5 - np.abs(inner_t), 0, 0.05) * step(5.5, 8.5, rr)) * step(10.2, 8.8, rr))[..., None]
    sea = lay(VERDIGRIS * 0.9, rgb(0.20, 0.19, 0.06), 0.9 * step(13.4, 10.9, rr) * (0.4 + fibre)) * (0.55 * np.clip(2.4 * (fibre - 0.40), 0.05, 1) * (0.35 + 0.9 * fine) * (0.35 + 1.1 * old) * step(16.6, 13.5, rr) + 0.02)[..., None]
    sea = sea * (0.55 + 0.75 * own_)[..., None] * (1 - 0.9 * bump(lead, 0, 0.06))[..., None]
    C = lay(np.broadcast_to(BASALT, V.shape) * (0.5 + 0.9 * g)[..., None] * 0.35, sea, petal * 1.0)
    C = lay(C, fire, iris)
    C = lay(C, rgb(1.0, 0.36, 0.045) * (0.10 + 0.50 * fine)[..., None], rim * 0.95)
    C = lay(C, SOOT * 0.05, pupil)
    glass.add(V, C, 1.0)
    k, q = np.linspace(0, 2 * np.pi, 720, endpoint=False), np.linspace(0, 2 * np.pi, 40, endpoint=False)
    thick = 2.5 + 0.9 * np.clip(np.sin(k), 0, 1) + 0.35 * np.cos(36 * k)
    T = disc(RE + 0.9 + thick[:, None] * np.cos(q)[None], np.broadcast_to(k[:, None], (720, 40)), 1.3 + thick[:, None] * 1.1 * np.sin(q)[None])
    g = fbm(T, 2.0, 6, 35)
    body.add(T + (1.5 * (g - 0.5))[..., None] * ahead, lay(BASALT * (0.5 + 1.2 * g)[..., None], CHALK * (0.5 + 0.6 * g)[..., None], step(0.25, 1.0, np.sin(q))[None] * (0.15 + 0.7 * g)), 0.45)
    for i in range(4):                                                          # its lid: a visor of stone, in four leaves, half down
        low = 7.6 + 3.5 * i
        x_, v = np.linspace(-1, 1, 181), np.linspace(0, 1, 44)
        half = math.sqrt((RE + 2.6) ** 2 - low ** 2)
        X = half * x_[None] * np.ones((44, 1))
        edge = low + 0.085 * np.abs(X[0]) * (1 - 0.2 * i) + 0.35 * (fbm(np.stack([X[0], 0 * X[0] + 5 * i, 0 * X[0]], -1), 1.6, 4, 41) - 0.5) * 2
        Y = edge[None] + (np.sqrt(np.maximum((RE + 2.6) ** 2 - X ** 2, 0)) - edge[None]) * v[:, None]
        R_ = np.hypot(X, Y)
        out = 5.4 * np.sqrt(np.clip(1 - (R_ / (RE * 1.16)) ** 2, 0, 1)) + 1.0 + 0.75 * i + 1.3 * step(0.14, 0.0, v)[:, None]
        P = E + X[..., None] * np.array([0, 1.0, 0]) + Y[..., None] * up + out[..., None] * ahead
        g = fbm(P, 1.9, 6, 43 + i)
        crack, _ = crazed(P, 3.0, 45 + i)
        P = P + (1.1 * (g - 0.5) - 0.3 * bump(crack, 0, 0.07))[..., None] * ahead
        C = lay(BASALT * (0.5 + 1.2 * g)[..., None], CHALK * (0.5 + 0.7 * g)[..., None], step(0.10, 0.0, v)[:, None] * (0.3 + g)) * (1 - 0.7 * bump(crack, 0, 0.07))[..., None]
        body.add(np.concatenate([P, (P - 1.6 * ahead)[::-1]], 0), np.concatenate([C, C[::-1] * 0.5], 0), 0.42, closed=False)
    # ---- the tracery: blades that leave the eye like rays, and coloured glass between them
    GATE = (27.0, 33.0, 69.0)
    rays = []
    for i, a in enumerate(np.radians(np.arange(-58, 239, 9.0))):
        t = np.linspace(RE + 1.5, 90, 400)
        y, z = t * math.cos(a), 91 + t * math.sin(a) * up[2]
        stop = (np.abs(y) > across(z, FOOT, SPRING, TOP) - 2.0) | (z > TOP - 3) | (z < 40) | ((np.abs(y) < across(z, GATE[0] + 2, GATE[1], GATE[2] + 3)) & (z < GATE[2] + 3))
        end = t[np.argmax(stop)] if stop.any() else t[-1]
        rays.append((a, end))
        if end - RE < 5:
            continue
        w = np.linspace(RE + 0.5, end, 5)
        path = [disc(np.array(t_), np.array(a), 1.6 + 2.6 * math.sin(math.pi * k / 4)) for k, t_ in enumerate(w)]
        z_ = 0.8 + 0.02 * (end - RE)
        scythe(body, path, ahead, lambda u: z_ * (2.6 + 0.8 * bump(u, 0.1, 0.1)), lambda u: z_ * (1.0 + 0.5 * bump(u, 0.0, 0.12) + 0.5 * bump(u, 1.0, 0.12)), 70 + i, BASALT, cols=36, chips=0.5)
    for i, ((a0, e0), (a1, e1)) in enumerate(zip(rays[:-1], rays[1:])):
        if min(e0, e1) - RE < 5:
            continue
        u, x = np.meshgrid(np.linspace(0, 1, 90), np.linspace(0, 1, 44), indexing="ij")
        V = disc(RE + 0.5 + (e0 + (e1 - e0) * x - RE) * u, a0 + (a1 - a0) * x, 0.4 + 1.4 * np.sin(np.pi * u) - 1.4 * np.sin(np.pi * x))
        hue = lay(lay(np.broadcast_to(VERDIGRIS * (0.5, 0.8, 1.2), V.shape), rgb(0.34, 0.16, 0.030), step(0.16, 0.50, u)), rgb(0.17, 0.028, 0.014), step(0.52, 0.95, u))     # sea by the eye, then amber, then wine
        C, lead = leaded(np.stack([(e0 + (e1 - e0) * x) * u * 0.42, RE * 0.16 * (1 + 3 * u) * x + 9.7 * i, 0 * u], -1), 1.9, 91, 0.95, hue)
        skin.add(V + (0.30 * lead)[..., None] * ahead, C, 0.6, closed=False)
    # ---- its gate: arches one inside the other, that close on what comes in
    for i in range(5):
        foot, spring, top, back = GATE[0] - 2.3 * i, GATE[1] - 0.6 * i, GATE[2] - 3.0 * i, -4.6 * i
        for side in (-1, 1):
            y, z = pointed(foot, spring, top, 6)
            low = (3.0, 13.0, 6.0, 17.0, 9.0)[i] + r.uniform(-2, 2)
            path = [front(0, top + 1.0, back + 2)] + [front(side * a, b, back + 2) for a, b in zip(y[1:], z[1:])] + [front(side * foot * 0.94, 0.55 * spring + 0.45 * low, back + 4), front(side * foot * 0.62, low, back + 10)]
            scythe(body, path, (0.25, -side, 0), lambda u: (3.5 - 0.2 * i) * (1 - 0.15 * u) * np.clip(1 - step(0.70, 1.0, u), 0.02, 1), lambda u: (2.5 - 0.15 * i) * np.clip(1 - step(0.70, 1.0, u), 0.02, 1), 120 + 2 * i + side, BASALT * (1 - 0.1 * i), cols=48, chips=0.7)
            if i % 2 == 0:
                c, T, _ = curve(path, 200)
                m = 13
                k = np.linspace(34, 178, m).astype(int)
                o = unit(np.stack([0.35 + 0 * k, -side * np.ones(m), -0.55 + 0 * k], -1))
                L = (8.5 - 0.7 * i) * r.uniform(0.6, 1.25, m) * np.sin(np.pi * np.linspace(0.12, 0.95, m)) ** 0.5
                spikes(body, c[k] + o * 2.4, o, L, 0.17 * L, BASALT, CHALK, 140 + i + 9 * side, bend=np.array([[0.1, 0, -0.45]]) * L[:, None], sides=18, rows=30)
        p = front(0, top - 1, back + 2)                                          # what hangs from the head of each arch
        L = (26, 15, 21, 12, 17)[i]
        spikes(body, [p], [(0.0, 0, -1.0)], L, 2.3, BASALT, CHALK, 160 + i, bend=[(3.0, 0, 0)], sides=24, rows=60, ridged=0.3)
    # ---- its nave: a ridge, ribs, a roof of plates, panes between the ribs, and piers that walk
    ridge = CubicSpline([0, 0.13, 0.30, 0.50, 0.70, 0.86, 1.0], [(50, 0, 126), (30, 1, 131), (4, 4, 121), (-28, 11, 97), (-62, 22, 62), (-90, 34, 28), (-114, 45, -8)])
    wide = CubicSpline([0, 0.2, 0.45, 0.7, 0.9, 1.0], [36, 39, 35, 25, 13, 6])

    def rib(s, side, f):
        """On the side of its vault. f: 0 at the ridge, 1 where the arch springs, more: hanging under it."""
        s, f = np.broadcast_arrays(np.asarray(s, float), np.asarray(f, float))
        p, w = ridge(s), wide(s)
        H = np.maximum(p[..., 2], 2.0)
        spring = 0.47 * H
        c = np.maximum(((H - spring) ** 2 - w ** 2) / (2 * w), 0.0)
        a0 = np.arcsin(np.clip((H - spring) / (c + w), 0, 1))
        a = a0 * (1 - np.minimum(f, 1))
        y = (c + w) * np.cos(a) - c
        z = spring + (c + w) * np.sin(a) - (f > 1) * (f - 1) * 0.62 * H
        y = y - (f > 1) * (f - 1) ** 2 * 0.9 * w
        d = ridge(s, 1)
        d = unit(d * (1, 1, 0))
        left = np.stack([d[..., 1], -d[..., 0], 0 * y], -1)
        return np.stack([p[..., 0], p[..., 1], z - np.maximum(-p[..., 2], 0)], -1) + side * y[..., None] * left
    at = np.linspace(0.02, 0.975, 17)
    lines_ = {}
    for i, s in enumerate(at):
        H = float(ridge(s)[2])
        big = 0.30 + 0.70 * max(H, 0) / 126
        for side in (-1, 1):
            long = 1.62 + 0.16 * r.normal()
            f = np.concatenate([np.linspace(0, 1, 6), np.linspace(1, long, 4)[1:]])
            path = rib(np.full(len(f), s) + 0.030 * np.clip(f - 0.6, 0, 1) ** 1.5, side, f)
            c, T = scythe(body, path, (0.2, side, 0.1), lambda u: big * (3.3 - 0.4 * u) * np.clip(1 - step(0.72, 1.0, u), 0.015, 1), lambda u: big * (2.2 - 0.2 * u) * np.clip(1 - step(0.72, 1.0, u), 0.015, 1), 200 + 2 * i + (side > 0), BASALT, cols=40, chips=0.5)
            lines_[i, side] = c
        # what stands on the ridge
        L = big * (15 + 20 * bump(s, 0.13, 0.05) + 9 * bump(s, 0.42, 0.06)) * r.uniform(0.6, 1.2) * (1 if i % 2 else 0.6)
        p, d = ridge(s), unit(ridge(s, 1) * 1.0)
        scythe(body, [p - (0, 0, 3), p + (0, 0, 0.45 * L) + d * 0.10 * L, p + (0, 0, L) + d * 0.48 * L], d, taper(big * 3.6), taper(big * 1.5, 0.85), 250 + i, BASALT, cols=34, fine=0.3)
    for i in range(len(at) - 1):
        s0, s1 = at[i], at[i + 1]
        for side in (-1, 1):
            for row, (f0, f1) in enumerate(((0.0, 0.30), (0.25, 0.56))):                                 # its roof
                e, v = np.meshgrid(np.linspace(-0.12, 1.16, 40), np.linspace(0, 1, 64), indexing="ij")
                low = f1 + 0.05 * np.sin(np.pi * e) + 0.03 * r.normal()
                S_ = s0 + (s1 - s0) * e + 0.012 * v
                F_ = f0 + (low - f0) * v
                V = rib(S_, side, F_)
                o = unit(V - rib(S_, side, F_ * 0 + 1.0) * (0, 0, 1) - ridge(S_) * (1, 1, 0) * 1.0 + (0, 0, 1e-3))
                g = fbm(V, 3.2, 6, 300 + i)
                crack, own = crazed(V, 3.4, 330 + i)
                V = V + (1.0 + 1.6 * np.clip(e, 0, 1.2) + 1.2 * (1 - row) + 2.2 * (g - 0.5) - 0.5 * bump(crack, 0, 0.08) + 0.5 * (own - 0.5))[..., None] * o
                worn = np.clip(step(0.90, 1.16, e) * (0.3 + g) + step(0.90, 1.0, v) * (0.2 + g), 0, 1)
                C = lay(BASALT * (0.5 + 1.2 * g)[..., None], CHALK * (0.55 + 0.6 * g)[..., None], worn * 0.85) * (1 - 0.7 * bump(crack, 0, 0.08))[..., None]
                body.add(np.concatenate([V, (V - 1.5 * o)[:, ::-1]], 1), np.concatenate([C, C[:, ::-1] * 0.4], 1), 0.42)
            # its panes, pleated like gills, torn below
            A, B_ = lines_[i, side], lines_[i + 1, side]
            pleats = 7
            x = np.linspace(0, 1, pleats * 9 + 1)
            j = np.minimum((x * pleats).astype(int), pleats - 1)
            ends = np.clip(0.70 - 0.10 * np.sin(np.pi * (np.arange(pleats) + 0.5) / pleats) + 0.07 * r.normal(size=pleats), 0.4, 0.82)
            low = ends[j] - 0.05 * np.abs(((x * pleats) % 1) - 0.5) * 2
            u = 0.26 + np.linspace(0, 1, 110)[:, None] * (low[None] - 0.26)
            on = lambda c: np.stack([np.interp(u, np.linspace(0, 1, len(c)), c[:, q]) for q in range(3)], -1)
            V = on(A) * (1 - x)[None, :, None] + on(B_) * x[None, :, None]
            mid = ridge(s0 + (s1 - s0) * x) * (1, 1, 0)
            inn = unit(mid[None] - V * (1, 1, 0))
            V = V + (1.0 * np.sin(np.pi * x)[None] + 1.3 * np.abs(((x * pleats) % 1) - 0.5)[None] * 2)[..., None] * inn
            C, lead = leaded(V * (1, 1, 0.6), 2.6, 95 + i)
            skin.add(V - (0.25 * lead)[..., None] * inn, lay(C, CHALK * 0.5, 0.8 * step(0.95, 1.0, (u - 0.26) / (low[None] - 0.26))), 0.6, closed=False)
    # its piers: each is a needle planted in the sand, held to the vault by two flying arches. It walks on them
    for i, s in enumerate((0.13, 0.28, 0.43, 0.58, 0.72, 0.85)):
        p = ridge(s)
        k = 0.36 + 0.64 * p[2] / 131
        d = unit(ridge(s, 1) * (1, 1, 0))
        for side in (-1, 1):
            left = np.array([d[1], -d[0], 0]) * side
            phase = 1.9 * i + (math.pi if side > 0 else 0) + 0.5
            lift, stride = 21 * k * max(math.sin(phase), 0) ** 1.2, 13 * k * math.cos(phase)
            w = float(wide(s))
            base = np.array([p[0], p[1], 0.0])
            foot = base + left * (w + 39 * k) - d * stride + (0, 0, -6 + lift)
            knee = base + left * (w + 27 * k) - d * 0.5 * stride + (0, 0, 0.60 * p[2] + 0.7 * lift)
            head = base + left * (w + 21 * k) - d * 0.2 * stride + (0, 0, 0.60 * p[2] + 0.7 * lift + 44 * k)
            belly = foot * 0.5 + knee * 0.5 + left * 5.5 * k
            scythe(body, [head, knee * 0.55 + head * 0.45, knee, belly, foot], left, lambda u: k * (6.6 * np.sqrt(np.clip(u / 0.34, 0, 1)) * (1 - 0.80 * step(0.42, 1.0, u)) + 0.05), lambda u: k * (4.8 * np.sqrt(np.clip(u / 0.34, 0, 1)) * (1 - 0.82 * step(0.42, 1.0, u)) + 0.05), 400 + 2 * i + (side > 0), BASALT, cols=96, chips=0.6, plates=3.0)
            for a, b, z in ((0.44, 14, 1.0), (0.98, -7, 0.72)):                                      # the two arches
                q0, q1 = rib(s, side, a), knee * (1 - b / 60) + head * (b / 60) if b > 0 else knee + (foot - knee) * 0.12
                m = 0.5 * (q0 + q1) + (0, 0, 0.17 * np.linalg.norm(q1 - q0))
                scythe(body, [q0 - (q1 - q0) * 0.06, m, q1], (0, 0, 1.0), lambda u: k * z * (3.2 + 1.5 * (2 * u - 1) ** 2), lambda u: k * z * (2.1 + 0.9 * (2 * u - 1) ** 2), 430 + 4 * i + 2 * (side > 0) + (b > 0), BASALT, cols=36, chips=0.4)
            c, T, _ = curve([head, knee, belly, foot], 120)
            j = np.linspace(22, 96, 8).astype(int)
            L = k * r.uniform(5, 12, 8)
            spikes(body, c[j] + left * k * 4.4, np.tile(left + (0, 0, 0.45), (8, 1)), L, 0.19 * L, BASALT, CHALK, 460 + 2 * i + (side > 0), bend=np.array([[0, 0, 0.45]]) * L[:, None], sides=16, rows=28)
    # needles under its vault, by hundreds, like the pipes of an organ
    m = 420
    s, a = 0.01 + 0.80 * r.random(m) ** 1.25, r.uniform(0.02, 0.62, m)
    root = rib(s, 1, a)
    other = rib(s, -1, a)
    root = np.where(r.random(m)[:, None] < 0.5, root, other)
    H = ridge(s)[:, 2]
    L = H * (0.06 + 0.40 * r.random(m) ** 2.2)
    spikes(body, root, np.array([[0, 0, -1.0]]) + 0.03 * r.normal(size=(m, 3)), L, 0.35 + 0.05 * L, SOOT * 3, CHALK, 5, bend=np.array([[0.06, 0, 0]]) * L[:, None], ridged=0.25, gloss=0.6)
    lamps = [(ridge(s) * (1, 1, 0) + (0, 0, f * float(ridge(s)[2])), w) for s, f, w in ((0.03, 0.84, 1.1), (0.04, 0.60, 1.3), (0.06, 0.34, 1.0), (0.18, 0.60, 1.0), (0.32, 0.55, 1.0), (0.48, 0.5, 0.8), (0.62, 0.5, 0.5))]
    return dict(body=body, skin=skin, glass=glass), dict(lamps=lamps, sand=0.14, pours=[(root[a < 0.5], 0.07, 12.0)])


def eye(glass, body, o, d, R, gaze, seed, colour, pose=lambda V: V, ember=(0.46, 0.105, 0.010), bar=False, slant=0.0, lid=None):
    """A ball of black glass, ember inside, that looks along `gaze`; and round it folds of hide that leave a narrow opening under a heavy lid. o, d: where it is, where its socket faces.
    bar: its pupil lies flat. lid: how high above its middle its upper lid hangs, straight and leaning by `slant`."""
    z, w = np.meshgrid(np.linspace(0, 0.62 * np.pi, 96), np.linspace(0, 2 * np.pi, 220, endpoint=False), indexing="ij")
    e1 = unit(np.cross((0, 0, 1.0), d))
    e2 = np.cross(d, e1)
    n = (np.sin(z) * np.cos(w))[..., None] * e1 + (np.sin(z) * np.sin(w))[..., None] * e2 + np.cos(z)[..., None] * d
    g1 = unit(np.cross((0, 0, 1.0), gaze))
    g2 = np.cross(gaze, g1)
    a, b = np.arctan2(n @ g1, n @ gaze), np.arctan2(n @ g2, n @ gaze)
    rr, th = np.hypot(a, b), np.arctan2(b, a)
    fibre = fbm(np.stack([rr * 5, 9 * np.cos(th), 9 * np.sin(th)], -1), 1.0, 5, seed, True)
    if bar:
        a, b = b + 0.02 + 0.42 * slant * a, a
    slit = 0.105 * np.clip(1 - (np.abs(b) / 0.50) ** (5.0 if bar else 1.7), 0, 1)
    iris = step(0.60, 0.50, rr) * step(0.0, 0.05, np.abs(a) - slit * step(0.52, 0.48, np.abs(b)))
    near = np.exp(-np.maximum(np.abs(a) - slit, 0) / 0.17)
    fire = iris * np.clip(2.4 * (fibre - 0.40), 0.05, 1) * (0.16 + 0.95 * near)
    vein = np.clip(fbm(n, 0.35, 5, seed + 3, True) - 0.80, 0, 1) * 5 * step(0.55, 0.9, rr)
    C = SOOT * 0.25 + np.array(ember) * (fire + 0.05 * vein)[..., None]
    glass.add(pose(o + R * n), C, 1.0)
    k, t = np.meshgrid(np.linspace(0, 2 * np.pi, 260, endpoint=False), np.linspace(0, 1, 90), indexing="ij")
    top, low = np.clip(np.sin(k + slant), 0, 1), np.clip(-np.sin(k), 0, 1)
    open_ = 0.90 - 0.62 * top ** 1.2 - 0.26 * low ** 1.5 + 0.03 * np.cos(5 * k + seed)                       # how far the lids are from the middle
    if lid is not None:
        open_ = (0.90 ** -9.0 + (np.maximum(top, 1e-3) / lid) ** 9 + (low / 0.66) ** 9) ** (-1 / 9) + 0.015 * np.cos(9 * k + seed)
    rho = open_ + (2.35 + 0.35 * top - open_) * t ** 0.9
    rise = np.sqrt(np.clip(1 - open_ ** 2, 0, 1)) + 0.05 + (0.34 + 0.34 * top) * np.sin(np.pi * np.clip(t * 1.5, 0, 1)) - 1.75 * t ** 1.8 - 0.3 * t
    folds = 0.085 * np.cos(2 * np.pi * (3.6 * t - 0.15 * np.sin(3 * k))) * step(0.02, 0.12, t) * step(1.0, 0.6, t)
    P = o + R * ((rho * np.cos(k))[..., None] * e1 + (rho * np.sin(k))[..., None] * e2 + (rise + folds)[..., None] * d)
    g, lines = fbm(P, 0.55 * R, 6, seed + 5), fbm(np.stack([7 * np.cos(k), 7 * np.sin(k), 1.6 * t], -1), 1.0, 5, seed + 6, True)
    crack, own = crazed(P, 0.42 * R, seed + 7)
    P = P + (R * (0.30 * (g - 0.5) + 0.16 * (lines - 0.6) - 0.07 * bump(crack, 0, 0.08)) * step(0.0, 0.14, t))[..., None] * d
    C = np.asarray(colour) * (0.25 + 1.2 * g * step(-0.1, 0.35, t))[..., None] * ((1 - 0.75 * bump(crack, 0, 0.08)) * (0.45 + 0.8 * lines))[..., None]
    body.add(pose(P), C, 0.45)


# ---------------------------------------------------------- 2. the portcullis ---
def herse(seed=8):
    body, dark, glass = Parts(), Parts(), Parts()
    r = np.random.default_rng(seed)
    pitch, roll, c0 = math.radians(6), math.radians(-5), rgb(-8, 0, 62)
    turn = np.array([[math.cos(pitch), 0, -math.sin(pitch)], [0, 1, 0], [math.sin(pitch), 0, math.cos(pitch)]]) @ np.array([[1, 0, 0], [0, math.cos(roll), -math.sin(roll)], [0, math.sin(roll), math.cos(roll)]])
    pose, way = lambda V: np.asarray(V, float) @ turn.T + c0, lambda V: np.asarray(V, float) @ turn.T
    S = 104.0                                                                     # half of its span
    GAZE = unit(rgb(0.91, -0.17, -0.42)) @ turn                                   # it has seen those who stand on the crest
    fore = CubicSpline([0, 7, 32, 68, S], [74, 61, 38, 6, -46])
    aft = CubicSpline([0, 22, 45, 75, S], [-58, -50, -31, -27, -48])
    hang = lambda y: 13.0 * bump(np.abs(y), 44, 25) - 27.0 * (np.abs(y) / S) ** 2.3          # its shoulders stand higher than its prow

    def shield(e, y):
        """Its back. e: 0 at the front edge, 1 behind; y: across."""
        m = np.abs(y)
        a, b = fore(m), aft(m)
        x = a + (b - a) * e
        H = 33.0 * (1 - (m / S) ** 1.4) + 1.2
        rise = np.minimum(e / 0.30, 1.0)
        z = H * (np.sqrt(np.clip(rise * (2 - rise), 0, 1)) ** 0.85) * (1 - 0.62 * step(0.30, 1.05, e))
        ray = np.arctan2(m, 82 - x)                                                    # folds that start from the prow, like the fingers of a hand
        z = z + 3.4 * np.abs(np.cos(ray * 8.6)) ** 5 * step(0.05, 0.22, e) * step(1.0, 0.8, m / S)
        return np.stack([x, y, z + hang(y) + 6.0 * bump(y, 0, 2.6) * step(0.0, 0.25, e)], -1)
    rows = np.concatenate([np.linspace(0, 0.30, 170, endpoint=False), np.linspace(0.30, 1, 200)])
    ys = S * np.sin(np.linspace(-np.pi / 2, np.pi / 2, 1100)) * 0.5 + np.linspace(-S, S, 1100) * 0.5
    e, y = np.meshgrid(rows, ys, indexing="ij")
    V = shield(e, y)
    N = normals(V, False)
    N = np.where(N[..., 2:] < 0, -N, N)
    crack, own = crazed(V, 7.0, 21)
    small, _ = crazed(V, 2.4, 22)
    ray = np.arctan2(np.abs(y), 82 - V[..., 0])
    g, lines = fbm(V, 10.0, 7, 5), fbm(np.stack([e * 7, ray * 26 * np.sign(y), 0 * e], -1), 1.0, 5, 6, True)
    scar = np.zeros_like(g)
    for _ in range(11):                                                              # old wounds, long and nearly straight
        o = shield(r.uniform(0.08, 0.7), r.uniform(-70, 70))
        d = unit(np.array([r.normal(), r.normal(), 0.0]))
        q = V - o
        along = q @ d
        scar = np.maximum(scar, bump(np.linalg.norm((q - along[..., None] * d)[..., :2], axis=-1) + 0.8 * (fbm(V, 1.3, 3, 60) - 0.5), 0, r.uniform(0.4, 1.0)) * step(1, 0.7, np.abs(along) / r.uniform(9, 28)))
    thin = step(0, 0.05, e) * step(1, 0.93, np.abs(y) / S)
    h = 4.6 * (g - 0.5) + 1.7 * (own - 0.5) - 1.6 * bump(crack, 0, 0.055) - 0.45 * bump(small, 0, 0.10) + 1.3 * (lines - 0.6) - 1.7 * scar
    V = V + (h * thin)[..., None] * N
    flow = fbm(np.stack([e * 2.2, ray * 34 * np.sign(y), 0 * e], -1), 1.0, 5, 50)               # rust has run down from the cracks
    C = IVORY * 0.60 * (0.30 + 1.0 * g)[..., None]
    C = lay(C, RUST * 0.8 * (0.6 + 0.9 * g)[..., None], 4.5 * (flow - 0.44))
    C = lay(C, CHALK * 0.75, 3.0 * np.clip(lines - 0.76, 0, 1) + 0.7 * scar + 0.5 * step(0.012, 0.0, e))
    C = C * (1 - 0.88 * bump(crack, 0, 0.060))[..., None] * (1 - 0.45 * bump(small, 0, 0.09))[..., None]
    C = C * (1 - 0.50 * step(0.34, 0.02, e))[..., None]                              # its brow is darker: the sun falls right on it
    body.add(pose(V), C, 0.40, closed=False)
    # under it: the dark. A lip, then a hollow that goes up inside the shield
    u = np.concatenate([np.linspace(0, 0.08, 16), np.linspace(0.09, 1, 90)])
    top, tail_ = V[0], V[-1]
    k = step(0.02, 1.0, u)[:, None, None]
    U = top[None] * (1 - k) + tail_[None] * k
    H = np.clip(1 - (np.abs(ys) / S) ** 1.5, 0, 1)
    U[..., 2] += (-3.6 * np.sin(np.pi * np.clip(u / 0.09, 0, 1)) + 0.0)[:, None] + 15 * H[None] * (np.sin(np.pi * np.clip((u - 0.08) / 0.92, 0, 1)) ** 0.6)[:, None] * step(0.08, 0.3, u)[:, None]
    g = fbm(U, 3.0, 5, 71)
    U[..., 2] += 1.8 * (g - 0.5) * step(0, 0.05, u)[:, None]
    dark.add(pose(U), lay(RUST * (0.35 + 0.9 * g)[..., None], WINE * (0.6 + 0.9 * g)[..., None], np.broadcast_to(step(0.03, 0.11, u)[:, None], g.shape)), 0.65, closed=False)
    # thorns along its brow, swept back, and along the folds of its back
    n = 46
    a = np.linspace(-S * 0.95, S * 0.95, n) + r.normal(0, 0.8, n)
    root, sg = shield(np.full(n, 0.045), a), np.sign(a)
    L = (3.5 + 10.0 * r.random(n) ** 2.0) * (1 - 0.35 * np.abs(a) / S) + 5 * bump(a, 0, 6)
    out = unit(np.stack([0.75 - 0.4 * np.abs(a) / S, 0.55 * sg * np.abs(a) / S + 0.12 * sg, 0.62 + 0 * a], -1))
    spikes(body, pose(root - out * 1.2), way(out + 0.09 * r.normal(size=(n, 3))), L, 0.7 + 0.15 * L, IVORY * 0.6, CHALK, 3, bend=way(np.stack([-0.85 * L, 0.28 * sg * L, 0.12 * L], -1)), sides=20, rows=36, gloss=0.4)
    n = 60
    a, m = r.choice([-1, 1], n) * r.uniform(0, 72, n) ** 1.0, r.uniform(0.28, 0.85, n)
    a[:14], m[:14] = r.normal(0, 0.6, 14), np.linspace(0.12, 0.95, 14)
    L = r.uniform(4, 11, n) * np.where(np.arange(n) < 14, 1.35, 0.8)
    spikes(body, pose(shield(m, a) - (0, 0, 1.6)), way(np.array([[-0.35, 0.0, 1.0]]) + 0.10 * r.normal(size=(n, 3))), L, 0.16 * L, IVORY * 0.6, CHALK, 4, bend=way(np.array([[-1.0, 0, -0.1]]) * (0.45 * L)[:, None]), sides=18, rows=32, gloss=0.4, flat=0.6, across=way((1.0, 0, 0)))
    # its eyes, under the brow: large ones near the prow, then smaller and smaller, each in its socket of bone
    for side in (-1, 1):
        m = 10.0
        for i in range(7):
            R = 4.7 * 0.84 ** i
            o = shield(np.array(0.0), np.array(side * m)) + (-0.55 * R, 0, -0.6 - 0.25 * R)
            d = unit(np.array([0.90, side * 0.36, -0.20]))
            eye(glass, body, o, d, R, unit(0.55 * d + 0.45 * way(GAZE)), 300 + 10 * i + side, IVORY * 0.62, pose)
            m += 2.55 * R + 0.5
    # a ram on its prow, and two horns beside it
    o = shield(np.array(0.05), np.array(0.0))
    scythe(body, pose([o + (-9, 0, 2), o + (8, 0, 7), o + (24, 0, 7), o + (43, 0, 19)]), way((0.2, 0, 1.0)), lambda u: 6.2 * (1 - u) ** 0.75 + 0.04, lambda u: 5.0 * (1 - u) ** 0.8 + 0.04, 51, IVORY * 0.6, cols=100, gloss=0.4, chips=0.6, plates=2.2, fine=0.22)
    for side in (-1, 1):
        o = shield(np.array(0.12), np.array(side * 17.0))
        scythe(body, pose([o + (-6, 0, -1), o + (6, side * 3, 8), o + (15, side * 9, 21), o + (17, side * 12, 38)]), way((1.0, 0, -0.2)), lambda u: 4.0 * (1 - u) ** 0.75 + 0.04, lambda u: 3.2 * (1 - u) ** 0.8 + 0.04, 53 + side, IVORY * 0.6, cols=80, gloss=0.4, chips=0.6, plates=1.8, fine=0.22)
    # the portcullis: three rows of blades that hang under its front edge
    for row, (inside, long, n) in enumerate(((0.045, 42, 31), (0.110, 49, 23), (0.190, 41, 15))):
        a = np.linspace(-66, 66, n) + r.normal(size=n) * 0.35
        P = pose(shield(np.full(n, 0.0), a) * (1, 1, 1) + np.stack([inside * (aft(np.abs(a)) - fore(np.abs(a))), 0 * a, -1.5 + 0 * a + 4.0 * row], -1))
        L = long * (0.30 + 0.70 * np.cos(np.pi / 2 * np.abs(a) / 74) ** 0.9) * r.uniform(0.62, 1.15, n) * np.where(r.random(n) < 0.10, 0.40, 1.0)
        rows_, cols = 210, 28
        u, q = np.linspace(0, 1, rows_), np.linspace(0, 2 * np.pi, cols, endpoint=False)
        d = unit(np.stack([0.94 + 0 * a, 0.34 * np.sign(a) * np.minimum(np.abs(a) / 20, 1), 0 * a], -1))
        d = unit(way(d) * (1, 1, 0))
        side = np.stack([-d[:, 1], d[:, 0], 0 * a], -1)
        tw = r.normal(0, 0.16, n)[:, None]
        E, Sd = d * np.cos(tw) + side * np.sin(tw), side * np.cos(tw) - d * np.sin(tw)
        half = (2.25 - 0.15 * row) * (1 - 0.74 * u ** 0.9) * np.clip(1 - u ** 7, 0.015, 1) * (1 + 0.5 * bump(u, 0.0, 0.05) + 0.30 * bump(u, 0.42, 0.16))
        c = P[:, None] + np.array([0.0, 0, -1.0]) * (L[:, None] * u)[..., None] + (d[:, None] * (4.6 * np.sin(np.pi * 0.8 * u) - 9.0 * u ** 2.6)[None, :, None])
        teeth = 1 + 0.42 * (((u * 17) % 1) - 0.45) * step(0.08, 0.22, u)                          # its edge is a saw
        X = half[:, None] * np.cos(q)[None] * 0.27
        Y = 1.15 * half[:, None] * np.sin(q)[None] * np.where(np.cos(q) > 0, 1.0, 0.75) * teeth[:, None]
        V_ = c[:, :, None] + X[None, ..., None] * E[:, None, None] + Y[None, ..., None] * Sd[:, None, None]
        gg = fbm(V_ * (1, 1, 0.13), 0.75, 5, 500 + row, True)
        V_ = V_ + (0.55 * (gg - 0.6))[..., None] * E[:, None, None]
        rust = fbm(V_ * (1, 1, 0.4), 5.0, 5, 520 + row)
        C = lay((RUST * 0.45 + BASALT * 0.5) * (0.35 + 1.1 * gg)[..., None], COPPER * 0.75, 2.6 * (rust - 0.50))
        C = lay(C, CHALK * (0.45 + 0.7 * gg)[..., None], np.maximum(step(0.55, 1.0, u)[None, :, None] * (0.2 + 0.9 * gg), 0.85 * step(0.90, 0.99, np.abs(np.sin(q)))[None, None] * (0.2 + gg)))
        body.add(V_, C * r.uniform(0.7, 1.1, (n, 1, 1, 1)), 0.62)
    # its scythes: four, folded like those of a mantis, that it drives into the sand to pull itself along
    for side, bearing in ((-1, 0), (1, 0), (-1, 1), (1, 1)):
        if bearing == 0:
            j = [(12, side * 30, 58), (30, side * 74, 92 - 5 * side), (62, side * 96, 52), (80 + 6 * side, side * 78, -5)]
            big = 1.0
        else:
            j = [(-26, side * 40, 56), (-44, side * 88, 82), (-30, side * 118, 40), (-12, side * 122, -5)]
            big = 0.80
        j = [np.array(q, float) for q in j]
        bow = lambda a, b, f, k: a + (b - a) * f + np.array(k, float)
        lobe = lambda u: np.sqrt(np.clip(u / 0.05, 0, 1)) * np.sqrt(np.clip((1 - u) / 0.05, 0, 1))
        bone = IVORY * 0.62
        scythe(body, [j[0], bow(j[0], j[1], 0.45, (0, 0, 6)), j[1] + unit(j[1] - j[0]) * 2.5], (1, 0, 0.2), lambda u: big * (4.4 + 2.9 * bump(u, 0.30, 0.22) + 1.6 * bump(u, 0.96, 0.08)) * lobe(u) + 0.05, lambda u: big * (3.8 + 2.0 * bump(u, 0.30, 0.22) + 1.0 * bump(u, 0.96, 0.08)) * lobe(u) + 0.05, 60 + 3 * side + bearing, bone, cols=110, gloss=0.42, worn=0.6, fine=0.24, plates=3.6)
        scythe(body, [j[1] - unit(j[2] - j[1]) * 3 + (0, 0, 2.5), bow(j[1], j[2], 0.40, (3, side * 7, 6)), j[2] + unit(j[2] - j[1]) * 2], (0.7, -side * 0.7, 0), lambda u: big * (3.6 + 4.2 * bump(u, 0.22, 0.20) + 1.4 * bump(u, 0.95, 0.08)) * lobe(u) + 0.05, lambda u: big * (3.1 + 2.4 * bump(u, 0.22, 0.20) + 1.0 * bump(u, 0.95, 0.08)) * lobe(u) + 0.05, 70 + 3 * side + bearing, bone, cols=110, gloss=0.42, worn=0.6, fine=0.24, chips=0.5, plates=3.6)
        scythe(body, [j[2] - unit(j[3] - j[2]) * 7 + (-3, 0, 2), bow(j[2], j[3], 0.38, (10, side * 6, 3)), bow(j[2], j[3], 0.75, (6, side * 4, 0)), j[3]], (-0.3, -side, 0), lambda u: big * (7.6 * (1 - u) ** 0.62 + 1.4 * bump(u, 0.16, 0.08)) * np.sqrt(np.clip(u / 0.05, 0, 1)) + 0.05, lambda u: big * 3.2 * (1 - u) ** 0.75 * np.sqrt(np.clip(u / 0.05, 0, 1)) + 0.05, 80 + 3 * side + bearing, COPPER * 0.36 + SOOT, cols=120, gloss=0.6, fine=0.24, chips=0.8, plates=2.6)
        for q, o, L in ((j[1], (-0.5, side * 0.55, 0.9), 30), (j[1], (0.6, side * 0.75, 0.55), 15), (j[2], (0.2, side * 1.0, 0.55), 26), (j[2], (-0.7, side * 0.8, 0.0), 13)):                 # horns on each joint
            o = unit(np.array(o)) * L * big
            scythe(body, [q - 0.12 * o, q + 0.45 * o, q + o + (-0.22 * L * big, 0, 0.16 * L * big)], (1, 0, 0), lambda u: big * 0.155 * L * (1 - u) ** 0.8 + 0.04, lambda u: big * 0.12 * L * (1 - u) ** 0.8 + 0.04, 90 + side + L, bone, cols=40, gloss=0.42)
        # thorns under the arm, that point at what it catches
        for a, b, n in ((j[0], j[1], 7), (j[1], j[2], 9)):
            f = np.linspace(0.18, 0.90, n)[:, None]
            c = a + (b - a) * f + np.array([0, side * 3.0, 6.0 if a is j[0] else 5.0]) * (4 * f * (1 - f))
            w = np.array([0.55, -side * 0.45, -0.75]) if a is j[1] else np.array([0.7, 0, -0.75])
            L = big * r.uniform(5, 12, n)
            spikes(body, c + w * 2.6 * big, w + 0.12 * r.normal(size=(n, 3)), L, 0.17 * L, bone, CHALK, 95 + side, bend=np.array([[0.0, 0, -0.35]]) * L[:, None], sides=16, rows=26, gloss=0.42)
    # behind the shield: plates, each with its two spikes, that go down into the sand
    for i in range(10):
        w0, x0 = 44 * (1 - i / 13), -34 - 9.5 * i
        v, e = np.linspace(-1, 1, 161), np.linspace(-0.25, 1.1, 36)
        P = np.stack([x0 - 11.5 * e[:, None] - 9 * np.abs(v)[None] ** 1.7, w0 * v[None] * np.ones((36, 1)), 74 - 0.95 * i ** 1.95 + 22 * (1 - i / 14) * (1 - np.abs(v) ** 2.2)[None] - 22 * np.abs(v)[None] ** 3 + 2.6 * e[:, None] + 3.5 * bump(v, 0, 0.05)[None]], -1)
        g = fbm(P, 3.2, 6, 40 + i)
        crack, own = crazed(P, 4.0, 140 + i)
        P[..., 2] += 2.2 * (g - 0.5) - 0.8 * bump(crack, 0, 0.07) + 0.8 * (own - 0.5)
        C = lay(IVORY * (0.36 + 0.95 * g)[..., None], RUST, step(0.35, 1.0, e)[:, None] * (0.3 + 1.0 * g)) * (1 - 0.8 * bump(crack, 0, 0.07))[..., None]
        body.add(np.concatenate([P, (P - [0, 0, 2.4])[:, ::-1]], 1), np.concatenate([C, C[:, ::-1] * 0.4], 1), 0.4)
        o = np.array([[x0 - 18, sd * w0 * 0.97, 74 - 0.95 * i ** 1.95 - 20.0] for sd in (-1, 1)])
        spikes(body, o, [(-0.9, sd * 0.9, 0.1) for sd in (-1, 1)], 26 * (1 - i / 13), 3.0 * (1 - i / 13), IVORY * 0.6, CHALK, 50 + i, bend=np.array([[-6.0, 0, 7.0]]), sides=20, rows=40, gloss=0.4)
    tail = [(-74, 6, 58), (-100, 30, 84), (-104, 58, 126), (-84, 78, 164), (-46, 84, 184)]
    scythe(body, tail, (1.0, 0.1, 0.2), lambda u: 6.0 * (1 - u) ** 0.72 + 0.05, lambda u: 4.4 * (1 - u) ** 0.8 + 0.05, 99, IVORY * 0.65, cols=90, gloss=0.4, chips=0.5, plates=3.0)
    n = 24
    c, T, _ = curve(tail, 200)
    i = np.linspace(14, 176, n).astype(int)
    L = 9.5 * (1 - i / 215) * r.uniform(0.7, 1.2, n)
    spikes(body, c[i], np.cross(T[i], (0, 1.0, 0)) * -1 + 0.5 * T[i], L, 0.20 * L, IVORY * 0.6, CHALK, 6, sides=16, rows=26, gloss=0.4)
    a = np.linspace(-60, 60, 900)
    lip = pose(shield(np.zeros(900), a) + np.stack([-7 - 0.10 * np.abs(a), 0 * a, -6 + 0 * a], -1))
    return dict(body=body, dark=dark, glass=glass), dict(lamps=[], sand=0.55, pours=[(lip, 0.26, 22.0)])


# ------------------------------------------------------------- 3. the shell ---
def spire(seed=5):
    shell, flesh, glass = Parts(), Parts(), Parts()
    r = np.random.default_rng(seed)
    G, turns, R0, A0, H = math.log(1.46) / (2 * np.pi), 8.0, 33.0, 25.0, 136.0
    lean, spin = math.radians(-11), math.radians(-97)
    M = np.array([[math.cos(lean), 0, math.sin(lean)], [0, 1, 0], [-math.sin(lean), 0, math.cos(lean)]])
    c0 = rgb(-26, 22, 166)
    pose, way = lambda V: np.asarray(V) @ M.T + c0, lambda V: np.asarray(V) @ M.T
    grown = lambda f: np.exp(G * f)

    def centre(f):
        k = grown(f)
        a = f + spin
        return np.stack([R0 * k * np.cos(a), R0 * k * np.sin(a), -H * k], -1)

    def axes(f):
        a = f + spin
        o = np.stack([np.cos(a), np.sin(a), 0 * a], -1)
        T = unit(np.stack([-np.sin(a) + G * np.cos(a), np.cos(a) + G * np.sin(a), 0 * a - H / R0 * G], -1))
        return o, T, np.broadcast_to((0.0, 0.0, 1.0), o.shape)
    rows, cols = 5600, 260
    f = -turns * 2 * np.pi * (1 - np.linspace(0, 1, rows) ** 0.66)
    q = np.linspace(0, 2 * np.pi, cols, endpoint=False)
    k, (o, T, up) = grown(f), axes(f)
    beat = 7.0                                                                          # a flange every seventh of a turn
    w = (f * beat / (2 * np.pi)) % 1.0
    flange = np.maximum(bump(w, 1.0, 0.085), bump(w, 0.0, 0.050))
    outer = 0.5 + 0.5 * np.cos(q)
    a = A0 * k[:, None] * (1 + 0.17 * flange[:, None] * outer[None])
    a = a * (1 + 0.030 * np.cos(q * 17)[None] * outer[None] + 0.050 * np.maximum(np.cos(q * 6 + 0.4), 0)[None] ** 4 * outer[None])          # cords that run round it
    V = centre(f)[:, None] + (a * np.cos(q)[None])[..., None] * o[:, None] + (1.12 * a * np.sin(q)[None])[..., None] * up[:, None]
    V = V + (0.16 * a * outer[None])[..., None] * T[:, None]
    Q = np.stack([np.cos(f)[:, None] * k[:, None] * 40 + 9 * np.cos(q)[None] * k[:, None], np.sin(f)[:, None] * k[:, None] * 40 + 0 * q[None], 26 * np.sin(q)[None] * k[:, None] - H * k[:, None]], -1)
    g, lines = fbm(Q, 8.5, 7, 21), fbm(np.stack([f[:, None] * 30 + 0 * q[None], np.broadcast_to(q[None] * 1.6, (rows, cols)), 0 * f[:, None] + 0 * q[None]], -1), 1.0, 5, 23, True)
    crack, own = crazed(Q, 5.2, 24)
    N = unit(V - centre(f)[:, None])
    s = np.clip(k, 0.12, 1)[:, None]
    V = V + (s * (4.2 * (g - 0.5) + 1.5 * (lines - 0.6) - 0.55 * bump(crack, 0, 0.045) + 0.35 * (own - 0.5)))[..., None] * N
    band = 0.5 + 0.5 * np.sin(4.2 * np.sin(q)[None] + 5.5 * (g - 0.5) + 0.9 * np.sin(f * 1.7)[:, None])
    C = lay(PEARL * (0.38 + 1.0 * g)[..., None], ROSE * (0.6 + 0.8 * g)[..., None], 1.45 * band - 0.40)
    C = lay(C, SLATE * 0.5, 1.6 * step(0.74, 0.40, outer)[None] * (0.5 + g) + 0.6 * bump(w, 0.5, 0.20)[:, None] * (1 - g))
    C = lay(C, CHALK, flange[:, None] * outer[None] * (0.2 + g) * 0.9)
    C = C * (1 - 0.5 * bump(crack, 0, 0.045))[..., None] * (0.62 + 0.5 * lines)[..., None]
    shell.add(pose(V), C, 0.48)
    # the lances: a fan of them on each flange
    for j in range(int(turns * beat)):
        fj = -j * 2 * np.pi / beat
        kj, (oj, Tj, _) = float(grown(fj)), axes(np.array(fj))
        qs = np.radians([-78, -52, -27, -4, 19, 43, 68]) + r.normal(0, 0.06, 7)
        L = A0 * kj * np.array([1.55, 1.10, 0.90, 1.10, 1.45, 1.20, 0.80]) * r.uniform(0.72, 1.20, 7) * np.where(r.random(7) < 0.10, 0.35, 1.0)
        d = np.cos(qs)[:, None] * oj + np.sin(qs)[:, None] * np.array([0, 0, 1.0])
        root = centre(np.array(fj)) + A0 * kj * 1.06 * (np.cos(qs)[:, None] * oj + 1.12 * np.sin(qs)[:, None] * np.array([0, 0, 1.0])) + 0.16 * A0 * kj * Tj
        spikes(shell, pose(root - d * 0.10 * A0 * kj), way(d + 0.42 * Tj), L, 0.105 * A0 * kj + 0.045 * L, ROSE * 0.6 + PEARL * 0.25, CHALK * 1.05, 100 + j, bend=way(Tj)[None] * (0.42 * L)[:, None] + np.array([0, 0, 0.20]) * L[:, None], sides=18, rows=44, gloss=0.5, ridged=0.10)
    # the lip, flared, and the way in
    back = np.linspace(0, 1, 120)
    fb = -2.3 * step(0.10, 1, back)
    kb, (ob, Tb, ub) = grown(fb), axes(fb)
    flare = 1 + 0.30 * np.sin(np.pi * np.clip(back / 0.20, 0, 1)) - 0.10 * step(0.12, 0.3, back)
    wave = 1 + 0.07 * np.cos(q * 9)[None] * step(0.25, 0.05, back)[:, None]
    a = A0 * kb[:, None] * flare[:, None] * wave * 1.02
    W = centre(fb)[:, None] + (a * np.cos(q)[None])[..., None] * ob[:, None] + (1.12 * a * np.sin(q)[None])[..., None] * ub[:, None] + ((7.0 * np.sin(np.pi * np.clip(back / 0.20, 0, 1)) + 1.0)[:, None] + 0.16 * a * outer[None])[..., None] * Tb[:, None]
    g = fbm(W, 5.0, 6, 31)
    W = W + (1.5 * (g - 0.5))[..., None] * Tb[:, None]
    C = lay(PEARL * 1.05 * (0.6 + 0.7 * g)[..., None], INK, np.broadcast_to(step(0.10, 0.34, back)[:, None], g.shape))
    shell.add(pose(W), C, 0.72)
    # its door: leaves of stone in a ring, half drawn
    ct, (od, Td, _) = centre(np.array(-0.10)), axes(np.array(-0.10))
    zd = np.array([0, 0, 1.0])
    for i in range(9):
        a0 = 2 * np.pi * i / 9 + 0.2
        u, v = np.linspace(0, 1, 70), np.linspace(-1, 1, 51)
        reach = 0.52 + 0.10 * r.normal()
        rr = A0 * (1.02 - reach * u)
        ang = a0 + 0.62 * u[:, None] ** 1.3 + 0.40 * (1 - 0.92 * u[:, None] ** 1.5) * v[None]
        dome = 7.5 * np.sin(np.pi / 2 * u)[:, None] * (1 - 0.3 * v[None] ** 2) + 1.3 * v[None] + 1.4 * bump(v, 0, 0.07)[None]
        P = ct + (rr[:, None] * np.cos(ang))[..., None] * od + (1.12 * rr[:, None] * np.sin(ang))[..., None] * zd + dome[..., None] * Td
        g = fbm(P, 2.4, 6, 60 + i)
        P = P + (2.0 * (g - 0.5))[..., None] * Td
        C = lay(SLATE * (0.5 + 1.2 * g)[..., None], CHALK, bump(np.abs(v), 1, 0.07)[None] * (0.2 + g) + 0.9 * step(0.88, 1, u)[:, None])
        flesh.add(pose(np.concatenate([P, (P - 1.8 * Td)[:, ::-1]], 1)), np.concatenate([C, C[:, ::-1] * 0.4], 1), 0.6)
    # behind the leaves, somebody looks out
    side = np.cross(zd, Td)
    gaze = unit(rgb(0.936, -0.305, -0.176)) @ M
    eyes = []
    for sg, R_ in ((-1, 7.6), (1, 6.9)):
        o = ct + sg * 0.44 * A0 * side + (0.40 + 0.03 * sg) * A0 * zd + 3.5 * Td
        eye(glass, flesh, o, unit(Td + 0.25 * sg * side + 0.05 * zd), R_, unit(0.4 * unit(Td + 0.25 * sg * side) + 0.6 * gaze), 700 + sg, SLATE * 0.8, pose, ember=(0.40, 0.20, 0.045), bar=True, slant=-0.46 * sg, lid=0.22)
        eyes.append((pose(o), R_))
    # its arms: plates above, combs below. They come out of the door, haul, and two of them rise
    door, out = pose(ct + 4 * Td), unit(way(Td) * (1, 1, 0))
    left = np.array([-out[1], out[0], 0])
    place = lambda a, l, z: np.array([*(door + l * (math.cos(a) * out + math.sin(a) * left))[:2], z])
    arms = [(-1.85, 92, 1.0, None), (-1.35, 100, 1.1, "up"), (-0.80, 104, 1.1, None), (-0.36, 92, 1.0, None), (0.05, 104, 1.15, None), (0.45, 96, 1.05, None), (0.90, 108, 1.1, None), (1.35, 100, 1.15, "high"), (1.85, 86, 1.0, None)]
    for i, (a, L, size, kind) in enumerate(arms):
        bow = r.uniform(-0.25, 0.25)
        root = door - 14 * out + 15.0 * math.sin(a) * left + np.array([0, 0, -13.0 + 5.0 * abs(a)])
        if kind == "up":
            path = [root, place(a, 24, door[2] - 8), place(a, 50, 24), place(a - 0.02, 70, 40), place(a - 0.02, 80, 70), place(a + 0.04, 76, 100), place(a + 0.16, 66, 116), place(a + 0.30, 60, 106)]
        elif kind == "high":
            path = [root, place(a, 24, door[2] - 6), place(a, 48, 32), place(a - 0.02, 64, 64), place(a - 0.04, 66, 100), place(a - 0.12, 66, 130), place(a - 0.26, 74, 148), place(a - 0.36, 86, 142)]
        else:
            path = [root, place(a, 22, door[2] - 15 + 3 * abs(a)), place(a + 0.3 * bow, 0.36 * L, 15 + 8 * r.random()), place(a + 0.8 * bow, 0.56 * L, 4.0), place(a + bow, 0.74 * L, 7.5), place(a + 0.6 * bow, 0.90 * L, 2.0), place(a + 0.1 * bow, 1.02 * L, -5)]
        c, T, long = curve(path, 620)
        u = np.linspace(0, 1, 620)
        n = np.array([0, 0, 1.0]) - T * T[:, 2:]
        if kind:
            n = n * 0.15 + unit(np.gradient(T, axis=0)) * -1.0                                      # outside of its curl
            n = np.stack([np.convolve(np.pad(n[:, e], 30, mode="edge"), np.ones(61) / 61, "valid") for e in range(3)], 1)
        n = unit(n - T * (n * T).sum(1, keepdims=True))
        b = np.cross(T, n)
        R = size * (7.2 * (1 - u) ** 0.78 + 0.5) * (0.9 + 0.35 * bump(u, 0.05, 0.08))
        s = u * long
        per = 2.6 + 2.2 * (1 - u)
        beat_ = np.cumsum(np.gradient(s) / per)
        q2 = np.linspace(0, 2 * np.pi, 84, endpoint=False)
        lane = q2 / (2 * np.pi) * 12 + 0.5                                                        # scales in twelve lanes, each half a scale behind its neighbour
        side_ = np.abs((lane % 1.0) - 0.5) * 2
        saw = (beat_[:, None] + 0.5 * (np.floor(lane) % 2)[None] - 0.42 * side_[None] ** 2) % 1.0
        top = step(-0.10, 0.35, np.cos(q2))
        Q = np.stack([s[:, None] + 0 * q2[None], R[:, None] * np.cos(q2)[None], R[:, None] * np.sin(q2)[None]], -1) + 31.7 * i
        g, lines = fbm(Q, 2.4, 6, 200 + i), fbm(Q * (0.35, 1, 1), 0.9, 4, 230 + i, True)
        lift = (0.20 * saw * (1 - 0.55 * side_ ** 3)[None] * top[None] + 0.10 * bump(np.cos(q2), 1.0, 0.10)[None] * saw) * R[:, None]
        rad = R[:, None] * (1 + 0.05 * np.cos(6 * q2)[None] * (1 - top)[None]) + lift + (0.9 * (g - 0.5) + 0.35 * (lines - 0.6)) * np.clip(R[:, None] / 4, 0.15, 1)
        P = c[:, None] + (rad * np.cos(q2)[None])[..., None] * n[:, None] + (rad * np.sin(q2)[None])[..., None] * b[:, None]
        C = lay(INK * (0.7 + 1.6 * g)[..., None], ROSE * 0.55, step(0.62, 1.0, saw) * top[None] * (0.3 + g))
        C = lay(C, PEARL * 0.55 * np.array([1.0, 0.80, 0.76]), (1 - top)[None] * (0.35 + 0.8 * lines))
        C = lay(C, CHALK, 0.8 * step(0.86, 1.0, saw) * top[None] * g)
        C = C * (1 - 0.6 * step(0.86, 1.0, side_) * top)[None, :, None]
        flesh.add(P, C, 0.66)
        # hooks in two rows below, a crest of thorns above
        m = int(long / 3.4)
        j = np.linspace(40, 600, m).astype(int)
        for side in (-1, 1):
            d = -0.85 * n[j] + side * 0.62 * b[j]
            h = 0.62 * R[j] * r.uniform(0.7, 1.25, m)
            spikes(flesh, c[j] + d * (0.88 * R[j])[:, None], d - 0.25 * T[j], h, 0.24 * h, ROSE * 0.5, CHALK, 300 + 2 * i + side, bend=-T[j] * (0.55 * h)[:, None], sides=10, rows=14, gloss=0.6)
        m = int(long / 6.0)
        j = np.linspace(60, 560, m).astype(int)
        h = 0.95 * R[j] * r.uniform(0.6, 1.2, m)
        spikes(flesh, c[j] + n[j] * (1.0 * R[j])[:, None], n[j] - 0.5 * T[j] * -1, h, 0.26 * h, INK * 3, CHALK, 340 + i, bend=T[j] * (0.4 * h)[:, None], sides=12, rows=18, gloss=0.5)
    return dict(body=shell, flesh=flesh, glass=glass), dict(lamps=[], sand=0.45, clear=eyes)


SHAPES = dict(voute=voute, herse=herse, spire=spire)
