"""The Gouffre, light enough for a browser: the same shapes as maw_body, by the same functions. Few triangles hold the shape; pictures hold the rest of the relief and
the colours. Plain numpy and numba, no Blender.

Its shell grows by the same share at every turn: a turn is the one before, larger. One strip is drawn, LOOP flanges long, that starts again where it ends, and the whole
shell takes it, smaller and smaller towards the tip. A turn has seven flanges and the strip five: the same piece never lies above itself.
Its nine arms share one strip of scales in the same way. What is seen only once (hide, lids, leaves, beak, lip, throat) has its place in two sheets, and everything that
ends in a point is on one more.

In the files: metres, the place where the axis of its shell meets the plain at the origin; x to its left, y up, z where it looks.
"""
from __future__ import annotations

import math

import numba as nb
import numpy as np
from scipy.ndimage import gaussian_filter, gaussian_filter1d, zoom

import maw_body as M
from gouffre_shapes import CHALK, INK, IVORY, PEARL, ROSE, RUST, SLATE, WINE, bump, crazed, fbm, lay, rgb, step, unit

TAU = 2 * np.pi
UNIT = 10.0                                                          # metres
SAND = rgb(0.50, 0.335, 0.19)
WORN = rgb(0.60, 0.54, 0.43)
TONES = 1.35                                                                      # the lightest shade of a piece: a colour of the file never goes above 1, so the pictures are lighter by that much
CALM = 0.80                                                          # small relief is laid a little flatter than it is: a browser sends one ray through a pixel, and it would sparkle


def site(V):
    """From the axes of maw_body (ahead, left, up; units) to those of the files (left, up, ahead; metres)."""
    return np.asarray(V)[..., [1, 2, 0]] * UNIT


def turned(V):
    """The same for a direction."""
    return np.asarray(V)[..., [1, 2, 0]]


def ramp(v, a, b, lo=0.0, hi=1.0):
    return lo + (hi - lo) * np.clip((v - a) / (b - a), 0, 1)


# -------------------------------------------------------------- its matter ---
# as in maw_shader: how far apart its cracks are (metres), how light and dark it gets, how deep its relief, how much sand it keeps, how pale its edges
KINDS = dict(
    body=dict(cracks=(38, 12), much=(0.35, 1.6), split=0.78, relief=9.0, sand=0.45, worn=0.55),
    pearl=dict(cracks=(52, 17), much=(0.38, 1.15), split=0.55, relief=3.5, sand=0.25, worn=0.25),
    flesh=dict(cracks=(21, 7), much=(0.40, 1.55), split=0.70, relief=5.0, sand=0.45, worn=0.32),
    tooth=dict(cracks=(30, 9), much=(0.70, 1.22), split=0.45, relief=1.6, sand=0.11, worn=0.15))


def matter(kind, rest, tint, gloss, proud, scale=1.0):
    """What maw_shader makes of a place: rest: where it is (metres), proud: how far it stands out of what is round it (metres). scale: everything finer (below 1).
    Returns its colour (linear, without the sand that lies on it), its roughness, how much sand it keeps (0..1), and the relief that is still to be added (metres)."""
    k = KINDS[kind]
    q = np.asarray(rest, float) / scale
    noise = lambda at, size, octaves, seed: 0.5 + 0.54 * (fbm(at, size, octaves, seed) - 0.5)                                # as spread as Blender's own
    broad, fine, grain, patch = noise(q, 130, 7, 51), noise(q, 16, 7, 52), noise(q, 4, 5, 53), noise(q, 74, 4, 54)
    bent = q + 22 * np.stack([fine - 0.5, noise(q, 16, 5, 55) - 0.5, noise(q, 16, 5, 56) - 0.5], -1)
    crack = lambda size, wide, seed: ramp(crazed(bent, size, seed)[0], 0, 2 * wide, 1, 0)
    split = np.maximum(crack(k["cracks"][0], 0.10, 61) * ramp(broad, 0.42, 0.58), crack(k["cracks"][1], 0.13, 64) * ramp(patch, 0.44, 0.60, 0, 0.60))
    shade = ramp(0.45 * broad + 0.55 * fine, 0.32, 0.68, *k["much"])
    if kind in ("body", "flesh"):
        shade = shade * ramp(noise(q * (1, 1, 0.11), 9.0, 6, 57), 0.36, 0.64, 0.62, 1.35)
    worn, deep = ramp(proud, 2.4 * scale, 8.0 * scale), ramp(proud, -4.5 * scale, -0.6 * scale, 0.30, 1.0)
    shade = shade * deep * (1 - k["split"] * split)
    C = lay(np.asarray(tint) * shade[..., None], WORN, k["worn"] * worn)
    keeps = 1.4 * (fine - 0.5) + 1.8 * (broad - 0.5)                                            # it lies where this, and how much it looks up, are more than 0.55 to 1.05
    rough = np.clip(0.88 - 0.80 * np.asarray(gloss) + 0.55 * (fine - 0.5) + 0.30 * split, 0.08, 1.0)
    relief = k["relief"] * scale * (fine + 0.35 * grain - 0.45 * split - 0.6)
    return C, rough, np.clip(0.5 + 0.5 * keeps, 0, 1), relief


# --------------------------------------------------------- a grid of points ---
def across(V, closed):
    """How V changes from a column to the next."""
    return 0.5 * (np.roll(V, -1, 1) - np.roll(V, 1, 1)) if closed else np.gradient(V, axis=1)


def along(V, closed):
    """How V changes from a row to the next."""
    return 0.5 * (np.roll(V, -1, 0) - np.roll(V, 1, 0)) if closed else np.gradient(V, axis=0)


def axes(V, wrap=(False, True), flip=False):
    """Out of a grid of points, along its rows, and the third one."""
    c, r = across(V, wrap[1]), along(V, wrap[0])
    N = unit(np.cross(r, c)) * (-1 if flip else 1)
    T = unit(c - N * (N * c).sum(-1, keepdims=True))
    return N.astype(np.float32), T.astype(np.float32), np.cross(N, T).astype(np.float32)


def smoothed(V, rows, cols, wrap=(False, True)):
    mode = lambda w: "wrap" if w else "nearest"
    V = np.asarray(V, np.float32)
    if cols:
        V = gaussian_filter1d(V, cols, axis=1, mode=mode(wrap[1]))
    return gaussian_filter1d(V, rows, axis=0, mode=mode(wrap[0])) if rows else V


def between(A, rows, cols, h, w):
    """Axes known at the points of a mesh, drawn between them as a graphics card does, on a picture of h by w pixels. rows, cols: which pixel each point is on."""
    def share(at, n):
        k = np.clip(np.searchsorted(at, np.arange(n), side="right") - 1, 0, len(at) - 2)
        return k, np.clip((np.arange(n) - at[k]) / np.maximum(at[k + 1] - at[k], 1e-9), 0, 1).astype(np.float32)
    (i, f), (j, g) = share(np.asarray(rows, float), h), share(np.asarray(cols, float), w)
    out = []
    for v in A:
        a = v[i] * (1 - f[:, None, None]) + v[i + 1] * f[:, None, None]
        out.append(a[:, j] * (1 - g[None, :, None]) + a[:, j + 1] * g[None, :, None])
    return out


def bent(high, low, mesh):
    """Where the fine surface looks, for the triangles of the browser. low: the axes of the smooth surface; mesh: the axes the graphics card draws between the points of the mesh."""
    high = unit(low[0] + CALM * (high - low[0]))
    N, T, O = (unit(v) for v in mesh)
    b, t, o = np.cross(T, O), np.cross(O, N), np.cross(N, T)
    n = np.stack([(high * t).sum(-1), (high * o).sum(-1), (high * b).sum(-1)], -1) / np.maximum((N * b).sum(-1, keepdims=True), 1e-6)
    n[..., 2] = np.maximum(n[..., 2], 0.12)                                        # an overhang cannot be told
    return unit(n).astype(np.float32)


# --------------------------------------------------- how much open air it sees ---
def directions(n):
    """n directions, evenly over the sphere."""
    i = np.arange(n) + 0.5
    z, a = 1 - 2 * i / n, i * np.pi * (3 - np.sqrt(5))
    r = np.sqrt(1 - z * z)
    return np.stack([r * np.cos(a), r * np.sin(a), z], -1).astype(np.float32)


def upright(N, least=0.30):
    """Directions of a picture of relief that never lie flatter than this."""
    return unit(np.concatenate([N[..., :2], np.maximum(N[..., 2:], least)], -1)).astype(np.float32)


class Air:
    """Triangles for rays to run into (units)."""

    def __init__(self):
        from embreex import rtcore_scene as rs
        self.scene = rs.EmbreeScene()

    def stands(self, V, F):
        from embreex.mesh_construction import TriangleMesh
        F = np.asarray(F)
        F = np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]]) if F.shape[1] == 4 else F
        TriangleMesh(self.scene, np.asarray(V, np.float32), F.astype(np.int32))

    def seen(self, P, N, rays=96, off=0.25, reach=400.0, ground=None):
        """Share of the open air before each point. ground: how high the plain is there: what comes from below it is lost."""
        shape = P.shape[:-1]
        p, n = np.asarray(P, np.float32).reshape(-1, 3), np.asarray(N, np.float32).reshape(-1, 3)
        free, all_ = np.zeros(len(p), np.float32), np.zeros(len(p), np.float32)
        for w in directions(rays):
            c = n @ w
            go = np.flatnonzero(c > 0.03)
            if ground is not None and w[2] < -0.02:
                all_[go] += c[go]
                continue
            if len(go):
                far = self.scene.run(p[go] + off * n[go], np.repeat(w[None], len(go), 0), dists=np.full(len(go), reach, np.float32), query="INTERSECT")
                free[go] += c[go] * (far < 0)
                all_[go] += c[go]
        return (free / np.maximum(all_, 1e-6)).reshape(shape)


def hollow(proud, scale=1.0):
    """The open air a small hollow loses, from how deep it is (metres)."""
    return ramp(proud, -4.5 * scale, 0.0, 0.35, 1.0)


# --------------------------------------------------------------- the shell ---
LOOP = 5                                                                          # flanges on its strip
ROUND = np.array([(-np.pi, 0.0), (-1.72, 0.12), (1.68, 0.955), (np.pi, 1.0)])           # round the tube (0: straight out): what looks out takes most of the picture
BEATS = int(M.TURNS * M.BEAT)


def around_shell(v):
    return np.interp(v, ROUND[:, 1], ROUND[:, 0])


def on_strip(q):
    return np.interp(q, ROUND[:, 0], ROUND[:, 1])


class Shell:
    """Its strip: columns go along the spiral, LOOP flanges, rows round the tube. Places are written beside the line the tube follows, at the door: how far away from the axis, up, ahead."""

    def __init__(self, wide=4096, high=2048):
        x, q = (np.arange(wide) + 0.5) / wide * LOOP, around_shell((np.arange(high) + 0.5) / high)
        self.wide, self.high = wide, high
        turn, f = TAU * x / LOOP, x * TAU / M.BEAT
        w = x % 1.0
        flange = np.maximum(bump(w, 1.0, 0.085), bump(w, 0.0, 0.050))[None]
        cq, sq = np.cos(q)[:, None], np.sin(q)[:, None]
        outer = 0.5 + 0.5 * cq
        a = M.THICK * (1 + 0.17 * flange * outer) * (1 + 0.030 * np.cos(q * 17)[:, None] * outer + 0.050 * np.maximum(np.cos(q * 6 + 0.4), 0)[:, None] ** 4 * outer)
        V = np.stack([a * cq, 1.12 * a * sq, 0.16 * a * outer], -1)
        ring = lambda R, r, z: np.stack([(R + r * cq) * np.cos(turn)[None], (R + r * cq) * np.sin(turn)[None], np.broadcast_to(z * sq, a.shape)], -1)        # it closes on itself
        Q = ring(40 * LOOP / M.BEAT, 9, 26)
        g = fbm(Q, 8.5, 7, 21)
        r = 30 * LOOP / M.BEAT
        lines = fbm(np.stack([np.broadcast_to(r * np.cos(turn), a.shape), np.broadcast_to(r * np.sin(turn), a.shape), np.broadcast_to(1.6 * q[:, None], a.shape)], -1), 1.0, 5, 23, True)
        crack, own = crazed(Q, 5.2, 24)
        N = unit(np.stack([a * cq, 1.12 * a * sq, 0 * a], -1))
        V = V + (4.2 * (g - 0.5) + 1.5 * (lines - 0.6) - 0.55 * bump(crack, 0, 0.045) + 0.35 * (own - 0.5))[..., None] * N
        band = 0.5 + 0.5 * np.sin(4.2 * sq + 5.5 * (g - 0.5) + 0.9 * np.sin(2 * turn + 1.0)[None])
        C = lay(PEARL * (0.38 + 1.0 * g)[..., None], ROSE * (0.6 + 0.8 * g)[..., None], 1.45 * band - 0.40)
        C = lay(C, SLATE * 0.5, 1.6 * step(0.74, 0.40, outer) * (0.5 + g) + 0.6 * bump(w, 0.5, 0.20)[None] * (1 - g))
        C = lay(C, CHALK, flange * outer * (0.2 + g) * 0.9)
        C = C * (1 - 0.5 * bump(crack, 0, 0.045))[..., None] * (0.62 + 0.5 * lines)[..., None]
        self.f, self.hand = f, -1
        away = np.hypot(V[..., 0], V[..., 1] / 1.12) * UNIT
        proud = away - smoothed(away, 0.013 * high, 0.0040 * wide, (False, True))
        self.colour, self.rough, self.keeps, relief = matter("body", ring(M.FAR * LOOP / M.BEAT, 25, 28) * UNIT, C, 0.48, proud)
        # its smooth shape, that the triangles hold
        local = smoothed(V, 0.0085 * high, 0.0026 * wide, (False, True))
        self.local = local
        self.axes = self.looks(local)
        round_it = unit(np.stack([np.broadcast_to(cq, a.shape), np.broadcast_to(sq / 1.12, a.shape), 0 * a], -1))
        cols, rows = self.cuts(12), on_strip(self.rounds(48))
        c = np.append(np.add.outer(np.arange(LOOP), cols).ravel(), LOOP) / LOOP * wide
        r_ = np.append(np.clip(rows * high, 0, high - 1)[:-1], high)
        pick = lambda A: A[np.clip(np.round(r_).astype(int), 0, high - 1)][:, np.round(c).astype(int) % wide]
        self.normal = bent(self.looks(V + (relief / UNIT)[..., None] * round_it)[0], self.axes, between([pick(A) for A in self.axes], r_, c, high, wide)) * np.float32((1, self.hand, 1))
        self.open = hollow(proud).astype(np.float32)

    def looks(self, V):
        """The axes of this surface: it is stood along the spiral first, at the door."""
        d = self.f[1] - self.f[0]
        V, f = np.concatenate([V[:, -1:], V, V[:, :1]], 1), np.concatenate([[self.f[0] - d], self.f, [self.f[-1] + d]])
        c, s = np.cos(f), np.sin(f)
        T = unit(np.stack([-s + M.GROWS * c, c + M.GROWS * s, 0 * f - M.HIGH / M.FAR * M.GROWS], -1))
        P = (M.FAR + V[..., :1]) * np.stack([c, s, 0 * f], -1) + V[..., 2:3] * T + (V[..., 1:2] - M.HIGH) * np.array([0, 0, 1.0])
        return tuple(A[:, 1:-1] for A in axes(np.exp(M.GROWS * f)[None, :, None] * P, (False, False), True))

    @staticmethod
    def cuts(n):
        """Where the rows of the mesh are between a flange and the next: more of them near its edge."""
        return {12: np.array([0, 0.030, 0.065, 0.11, 0.18, 0.28, 0.41, 0.55, 0.69, 0.81, 0.90, 0.955]), 9: np.array([0, 0.045, 0.10, 0.19, 0.34, 0.52, 0.70, 0.84, 0.93]),
                6: np.array([0, 0.07, 0.22, 0.48, 0.74, 0.91]), 4: np.array([0, 0.12, 0.48, 0.86]), 3: np.array([0, 0.25, 0.80])}[n]

    @staticmethod
    def rounds(n):
        """And round the tube, n + 1 of them: fewer where nobody looks."""
        back, under = max(int(n * 0.16), 2), max(int(n * 0.10), 1)
        return np.concatenate([np.linspace(-np.pi, -1.72, back + 1)[:-1], np.linspace(-1.72, 1.68, n - back - under + 1)[:-1], np.linspace(1.68, np.pi, under + 1)])

    def mesh(self, chunk, cut, round_):
        """LOOP flanges of the shell: chunk 0 ends at the door, the next one ends where it starts. Returns places (units, axes of the body), the way they look, tangents, places in the picture."""
        w, q = self.cuts(cut), self.rounds(round_)
        s = np.append(np.add.outer(np.arange(LOOP), w).ravel(), LOOP)
        x = s - LOOP * (chunk + 1)
        v = on_strip(q)
        i, j = np.clip(np.round(v * self.high - 0.5).astype(int), 0, self.high - 1), np.round(s / LOOP * self.wide).astype(int) % self.wide
        V = self.local[i][:, j]
        fp = self.f[j]
        P = placed(V, x)
        N, T = (placed_way(A[i][:, j], fp, x) for A in self.axes[:2])
        return P, N, T, np.stack(np.broadcast_arrays(s[None] / LOOP, v[:, None]), -1)


def placed(V, x):
    """Beside the line of the tube, x flanges from the door (below zero towards the tip): in the axes of the body."""
    f = np.asarray(x, float) * TAU / M.BEAT
    k, (o, T, up) = M.grown(f), M.along(f)
    return M.stand(M.middle(f) + k[..., None] * (V[..., :1] * o + V[..., 1:2] * up + V[..., 2:3] * T))


def placed_way(A, f, x):
    """A direction of the strip (on its ring, at the angle f) once it is x flanges from the door."""
    a = np.asarray(x, float) * TAU / M.BEAT + M.SPIN - f
    c, s = np.cos(a), np.sin(a)
    return M.tilt(np.stack([A[..., 0] * c - A[..., 1] * s, A[..., 0] * s + A[..., 1] * c, A[..., 2]], -1))


# ---------------------------------------------------------------- the arms ---
ROWS, LANES = 12, 12                                                              # scales on their strip: along, round
ARM = 5.0                                                                         # drawn as thick as this (units)
PER_ROW = 3.7                                                                     # and with rows this far apart


class Arm:
    """The strip its nine arms share: rows go along them (ROWS rows of scales, then it starts again), columns round them. As maw_body.arm draws it."""

    def __init__(self, wide=2048, high=2048):
        beat, q = (np.arange(high) + 0.5) / high * ROWS, (np.arange(wide) + 0.5) / wide * TAU
        self.wide, self.high, self.q = wide, high, q
        shape, turn = (high, wide), TAU * beat / ROWS
        lane = q / TAU * LANES + 0.5
        side = np.abs((lane % 1.0) - 0.5) * 2
        row = beat[:, None] + 0.5 * (np.floor(lane) % 2)[None] - 0.42 * side[None] ** 2
        saw = row % 1.0
        own = np.sin(127.1 * (np.floor(row) % ROWS) + 311.7 * (np.floor(lane) % LANES)[None]) * 43758.5
        own = own - np.floor(own)
        top = np.broadcast_to(step(-0.10, 0.35, np.cos(q)), shape)
        R1 = PER_ROW * ROWS / TAU                                                                # it closes on itself
        ring = np.stack([(R1 + 0.62 * ARM * np.cos(q))[None] * np.cos(turn)[:, None], (R1 + 0.62 * ARM * np.cos(q))[None] * np.sin(turn)[:, None], np.broadcast_to(ARM * np.sin(q)[None], shape)], -1)
        g = fbm(ring, 2.4, 6, 200)
        streak = lambda n, size, seed: fbm(np.stack([np.broadcast_to(n * np.cos(turn)[:, None], shape), np.broadcast_to(n * np.sin(turn)[:, None], shape), np.broadcast_to(ARM * np.cos(q)[None], shape)], -1)
                                           + np.broadcast_to(ARM * np.sin(q)[None, :, None] * (0.3, 0.5, 0.8), shape + (3,)), size, 4, seed, True)
        lines, fine_ = streak(0.35 * R1, 0.9, 230), streak(0.5 * R1, 0.42, 260)
        lift = (0.20 * saw * (1 - 0.55 * side ** 3)[None] * (0.8 + 0.4 * own) * top + 0.10 * bump(np.cos(q), 1.0, 0.10)[None] * saw) * ARM
        fold = 0.5 + 0.5 * np.cos(2 * np.pi * 2.0 * beat)[:, None]
        rad = ARM * (1 + 0.05 * np.cos(6 * q)[None] * (1 - top) - 0.045 * fold * (1 - top)) + lift + 0.9 * (g - 0.5) + 0.35 * (lines - 0.6) + 0.12 * (fine_ - 0.6)
        C = lay(INK * (0.7 + 1.6 * g)[..., None], ROSE * 0.55, step(0.62, 1.0, saw) * top * (0.3 + g))
        C = lay(C, PEARL * 0.55 * rgb(1.0, 0.80, 0.76), (1 - top) * (0.35 + 0.8 * lines))
        C = lay(C, CHALK, 0.8 * step(0.86, 1.0, saw) * top * g)
        shine = step(0.93, 0.95, own) * top
        C = lay(C, PEARL * 0.7 * rgb(1.0, 0.84, 0.76), 0.75 * shine * (0.4 + g))
        C = C * (1 - 0.6 * step(0.86, 1.0, side)[None] * top)[..., None] * (0.72 + 0.4 * fine_)[..., None]
        wrap = (True, True)

        def looks(r):
            """Its axes: the arm is laid straight, so its two ends are told apart by hand."""
            c = np.stack([across(r, True) * np.cos(q) - r * np.sin(q) * TAU / wide, across(r, True) * np.sin(q) + r * np.cos(q) * TAU / wide, 0 * r], -1)
            a = along(r, True)
            v = np.stack([a * np.cos(q), a * np.sin(q), np.full(shape, PER_ROW * ROWS / high)], -1)
            N = unit(np.cross(c, v))
            T = unit(c - N * (N * c).sum(-1, keepdims=True))
            return N.astype(np.float32), T.astype(np.float32), np.cross(N, T).astype(np.float32)
        proud = (rad - smoothed(rad, 0.010 * high, 0.010 * wide, wrap)) * UNIT
        self.colour, self.rough, self.keeps, relief = matter("flesh", ring * UNIT, C, 0.62 + 0.30 * shine, proud, 0.55)
        self.low = smoothed(rad, 0.012 * high, 0.016 * wide, wrap) / ARM                               # how thick it is, against its girth
        self.axes = looks(self.low * ARM)
        few = 24
        r_, c_ = np.linspace(0, high, 2 * ROWS + 1), np.linspace(0, wide, few + 1)
        pick = lambda A: A[np.round(r_).astype(int) % high][:, np.round(c_).astype(int) % wide]
        self.hand = -1
        self.normal = bent(looks(rad + relief / UNIT)[0], self.axes, between([pick(A) for A in self.axes], r_, c_, high, wide)) * np.float32((1, self.hand, 1))
        cavity = smoothed(rad, 0.022 * high, 0.022 * wide, wrap)
        self.open = (hollow(proud, 0.8) * ramp(rad - cavity, -0.55, 0.05, 0.55, 1.0)).astype(np.float32)

    def at(self, beat, q):
        """How thick it is there against its girth, and its axes (away, beside, along)."""
        i, j = np.round((np.asarray(beat) % ROWS) / ROWS * self.high).astype(int) % self.high, np.round(np.asarray(q) / TAU * self.wide).astype(int) % self.wide
        return self.low[i][:, j], [A[i][:, j] for A in self.axes[:2]]


def arm_mesh(strip, i, per_row, round_):
    """An arm, written along itself: places (how far along, above, beside; units), the way they look, tangents, places in the picture, and how far along each is rooted.
    per_row: points along a row of scales; round_: points round it."""
    _, long, size = M.ARMS[i]
    u = np.linspace(0, 1, 6000)
    beat = np.concatenate([[0], np.cumsum(np.diff(u) * long / (2.6 + 2.2 * (1 - 0.5 * (u[1:] + u[:-1]))))])
    many = int(beat[-1] * per_row)
    b = np.append(np.arange(many) / per_row, beat[-1])
    v, q = np.interp(b, beat, u), np.linspace(0, TAU, round_ + 1)
    lag = 3.0 * i                                                                                 # not the same scales beside one another
    k, (N, T) = strip.at(b + lag, q)
    girth = np.maximum(M.girth(v, size), 0.03)
    R = girth[:, None] * k
    P = np.stack([np.broadcast_to((v * long)[:, None], R.shape), R * np.cos(q)[None], R * np.sin(q)[None]], -1)
    slope = np.gradient(girth, v * long)[:, None]                                        # it gets thinner
    row = np.interp(v, u, 2.6 + 2.2 * (1 - u))[:, None]
    stretch = (row / PER_ROW) / (girth[:, None] / ARM)
    n = np.stack([N[..., 2] / np.maximum(stretch, 0.2), N[..., 0], N[..., 1]], -1)
    n[..., 0] -= slope
    n = unit(n)
    t = np.stack([T[..., 2], T[..., 0], T[..., 1]], -1)
    t = unit(t - n * (n * t).sum(-1, keepdims=True))
    uv = np.stack(np.broadcast_arrays(q[None] / TAU, (b + lag)[:, None] / ROWS), -1)
    return P, n, t, uv, P[..., 0]


# ------------------------------------------------- what is seen only once ---
GUTTER = 8                                                                        # pixels round each piece, so that it does not take the colour of its neighbours


class Sheet:
    """A picture shared by several pieces."""

    def __init__(self, wide, high):
        self.wide, self.high, self.x, self.y, self.tall = wide, high, 0, 0, 0
        self.colour, self.normal = np.zeros((high, wide, 3), np.float32), np.tile(np.array([0, 0, 1], np.float32), (high, wide, 1))
        self.rough, self.open, self.keeps = (np.ones((high, wide), np.float32) for _ in range(3))

    def put(self, p):
        h, w = p.colour.shape[:2]
        if self.x + w + 2 * GUTTER > self.wide:
            self.x, self.y, self.tall = 0, self.y + self.tall, 0
        assert self.x + w + 2 * GUTTER <= self.wide and self.y + h + 2 * GUTTER <= self.high, "no room left: %s" % ((self.x, self.y, w, h),)
        for name in ("colour", "normal", "rough", "open", "keeps"):
            a = getattr(p, name)
            a = np.pad(a, ((0, 0), (GUTTER, GUTTER)) + ((0, 0),) * (a.ndim - 2), mode="wrap" if p.closed else "edge")
            a = np.pad(a, ((GUTTER, GUTTER), (0, 0)) + ((0, 0),) * (a.ndim - 2), mode="edge")
            getattr(self, name)[self.y:self.y + h + 2 * GUTTER, self.x:self.x + w + 2 * GUTTER] = a
        p.sheet, p.corner = self, (self.x + GUTTER, self.y + GUTTER)
        self.x, self.tall = self.x + w + 2 * GUTTER, max(self.tall, h + 2 * GUTTER)
        return p


def grid_of(parts):
    """The first grid that was added to these Parts is known by its size: (rows, columns)."""
    return lambda rows, cols: (parts.v[0].reshape(rows, cols, 3).astype(float), parts.c[0].reshape(rows, cols, 3).astype(float), parts.g[0].reshape(rows, cols).astype(float))


class Piece:
    """One grid of points of maw_body: its picture, one pixel for each point, and its smooth shape."""

    def __init__(self, kind, V, C, gloss, rows, cols, closed=True, flip=False, scale=0.7, calm=(0.33, 0.33), edge=None):
        """rows, cols: how many points the triangles have each way. edge: the row where it folds back on itself, if it does."""
        h, w = V.shape[:2]
        self.closed, self.hand = closed, -1 if flip else 1
        wrap = (False, closed)
        r, c = calm[0] * h / rows, calm[1] * w / cols
        low = smoothed(V, r, c, wrap)
        N, _, _ = axes(low, wrap, flip)
        step_ = (np.linalg.norm(along(low, False), axis=-1).mean() * UNIT, np.linalg.norm(across(low, closed), axis=-1).mean() * UNIT)                # metres a pixel
        out = ((V - low) * N).sum(-1) * UNIT
        proud = out - smoothed(out, 9 * scale / step_[0], 9 * scale / step_[1], wrap)
        if edge is not None:
            proud = proud * (1 - bump(np.arange(h), edge, 0.05 * h))[:, None]
        self.colour, self.rough, self.keeps, relief = matter(kind, V * UNIT, C, gloss, proud, scale)
        self.low, self.axes, self.proud, self.real = low, axes(low, wrap, flip), proud, V
        self.at = np.round(np.linspace(0, h - 1, rows)).astype(int), np.round(np.linspace(0, w, cols + 1) if closed else np.linspace(0, w - 1, cols)).astype(int)
        i, j = self.at
        pick = lambda A: A[i][:, j % w]
        self.normal = bent(axes(V + (relief / UNIT)[..., None] * N, wrap, flip)[0], self.axes, between([pick(A) for A in self.axes], i, j, h, w))
        if edge is not None:
            fold = bump(np.arange(h), edge, 0.07 * h)[:, None, None]
            self.normal = self.normal * (1 - fold) + np.array([0, 0, 1.0]) * fold
        self.normal = upright(self.normal) * np.float32((1, self.hand, 1))
        self.open = hollow(proud, scale)

    def mesh(self, less=1.0):
        """Places, the way they look, tangents, places in the sheet. less: only this share of the points each way."""
        i, j = (a if less == 1 else a[np.unique(np.round(np.linspace(0, len(a) - 1, max(int(round((len(a) - 1) * less)), 2) + 1)).astype(int))] for a in self.at)
        w = self.low.shape[1]
        x, y = self.corner
        uv = np.stack(np.broadcast_arrays((x + j[None] + 0.5) / self.sheet.wide, (y + i[:, None] + 0.5) / self.sheet.high), -1)
        return (self.low[i][:, j % w], *(A[i][:, j % w] for A in self.axes[:2]), uv)


# ------------------------------------------------- everything that is pointed ---
class Cone:
    """One long cone, unrolled: columns round it, rows from its root to its tip. As maw_body.spikes and fangs draw them."""

    def __init__(self, kind, long, wide, colour, tip, seed, w, h, tooth=False, gloss=0.5, ridged=1.0):
        """long, wide: metres."""
        u, q = (np.arange(h) + 0.5) / h, np.arange(w) / w * TAU
        r = np.random.default_rng(seed)
        girth = wide * (1 - u) ** (0.72 if tooth else 0.80) + 0.004 * long
        P = np.stack([girth[:, None] * np.cos(q)[None], girth[:, None] * np.sin(q)[None], np.broadcast_to((u * long)[:, None], (h, w))], -1)
        rest = P + seed * 41.0
        knots = 0.5 + 0.5 * np.cos(TAU * (np.cumsum(1 + 1.1 * gaussian_filter1d(r.normal(size=h), 0.02 * h, mode="reflect") * 4) / h * 5.5 + 0.25 * fbm(rest, 0.25 * long, 3, seed)[:, :1].T)).T
        knots = np.broadcast_to(knots.reshape(h, -1)[:, :1], (h, w)) if knots.shape != (h, w) else knots
        g, lines = fbm(rest, 0.13 * long, 6, seed + 1), fbm(rest * (1, 1, 0.12), 0.16 * wide + 1, 5, seed + 2, True)
        grow = fbm(np.stack([0 * P[..., 0] + 0.4 * np.cos(q)[None], 0 * P[..., 0] + 0.4 * np.sin(q)[None], 60 * np.broadcast_to(u[:, None], (h, w))], -1), 1.0, 4, seed + 3)
        k = np.broadcast_to(u[:, None], (h, w))
        D = girth[:, None] * (0.26 * ridged * (knots - 0.5) * (1 - k) + 0.10 * (g - 0.5) + 0.10 * (lines - 0.6) + 0.05 * ridged * (grow - 0.5))
        if tooth:                                                                                 # a gum rises round it, then a ring of stains, then horn
            neck = 0.32 + 0.03 * np.cos(3 * q + seed)[None]
            x = k / neck
            sheath = np.clip(1.25 * (1 - x), 0, 1) ** 0.6 * 0.55 + 0.9 * np.exp(-(x / 0.30) ** 2)
            D = D + wide * (sheath - 0.25 * step(0.9, 1.05, x)) * 0.5 + girth[:, None] * 0.05 * np.cos(9 * q + 3 * np.sin(9 * x)) * step(1.0, 0.6, x)
            C = np.asarray(colour) * (0.45 + 0.9 * g)[..., None]
            C = lay(C, WINE * 1.6 + ROSE * 0.25, step(0.55, 0.95, x) * (0.5 + 0.8 * g))
            C = lay(C, lay(RUST * 0.9 + IVORY * 0.35, np.asarray(tip), step(1.0, 1.9, x)) * (0.70 + 0.5 * g)[..., None], step(0.97, 1.03, x))
            gloss = 0.80 + 0.17 * step(0.97, 1.05, x)
        else:
            C = lay(np.broadcast_to(np.asarray(colour), (h, w, 3)), np.asarray(tip), step(0.18, 0.95, k + 0.25 * (g - 0.5))) * (0.72 + 0.35 * grow + 0.10 * ridged * (knots - 0.5) * (1 - k))[..., None]
        self.closed, self.hand = True, -1
        step_ = long / h, TAU * girth.mean() / w
        proud = D - smoothed(D, 0.05 * wide / step_[0] + 2, 0.05 * wide / step_[1] + 2, (False, True))
        self.colour, self.rough, self.keeps, relief = matter(kind, rest, C, gloss, proud * 14 / max(wide, 14), 0.7)
        N0 = unit(np.stack([np.broadcast_to(np.cos(q)[None], (h, w)), np.broadcast_to(np.sin(q)[None], (h, w)), np.broadcast_to(-np.gradient(girth, u * long)[:, None], (h, w))], -1))
        T0 = np.broadcast_to(np.stack([-np.sin(q), np.cos(q), 0 * q], -1)[None], (h, w, 3))
        N = axes(P + (D + 0.5 * relief * min(wide / 40, 1.5))[..., None] * N0, (False, True), True)[0]
        N = np.where((N * N0).sum(-1, keepdims=True) < 0, -N, N)
        O0 = np.cross(N0, T0)
        flat = step(0.93, 0.985, k)[..., None]                                                        # nothing can be told at the very tip
        self.normal = unit(bent(N, [N0], [N0, T0, O0]) * (1 - flat) + np.array([0, 0, 1.0]) * flat).astype(np.float32) * np.float32((1, self.hand, 1))
        self.open = hollow(proud * 14 / max(wide, 14)).astype(np.float32) * (0.55 + 0.45 * step(0.0, 0.10, k)).astype(np.float32)


def cones(cell, at, bend, rows, sides, seed=1, tone=(0.75, 1.15), across_=None, power=0.80, flat=1.0, gum=0.0):
    """Many cones as few triangles: at: (roots, ways, lengths, widths); cell: the picture they share. Returns grids (n, rows, sides + 1): places, ways they look, tangents, places in the sheet; and a shade for each."""
    root, way, long, wide = at
    root, way = np.asarray(root, float), unit(np.asarray(way, float))
    n = len(root)
    long, wide, bend = np.broadcast_to(long, n).astype(float), np.broadcast_to(wide, n).astype(float), np.broadcast_to(bend, (n, 3))
    r = np.random.default_rng(seed)
    u = np.linspace(0, 1, rows) ** 0.85
    c = root[:, None] + way[:, None] * (long[:, None] * u)[..., None] + bend[:, None] * (u ** 2.1)[None, :, None]
    T = unit(np.gradient(c, axis=1))
    a = np.broadcast_to((0.31, 0.17, 0.93), (n, 3)) if across_ is None else across_
    A = unit(a[:, None] - T * (a[:, None] * T).sum(-1, keepdims=True))
    B = np.cross(T, A)
    q = np.linspace(0, TAU, sides + 1)
    k = np.clip(1.25 * (1 - u / 0.33), 0, 1) ** 0.6 * 0.55 + 0.9 * np.exp(-(u / 0.10) ** 2)
    R = wide[:, None] * ((1 - u[None]) ** power + gum * k[None]) + 0.002 * long[:, None]
    co, si = np.cos(q)[None, None, :, None], np.sin(q)[None, None, :, None]
    V = c[:, :, None] + R[:, :, None, None] * (co * A[:, :, None] + flat * si * B[:, :, None])
    slope = np.gradient(R, axis=1) / np.maximum(np.linalg.norm(np.gradient(c, axis=1), axis=-1), 1e-6)
    N = unit(co * A[:, :, None] + si * B[:, :, None] / flat - np.clip(slope, -1.2, 1.2)[:, :, None, None] * T[:, :, None])
    G = -si * A[:, :, None] + co * B[:, :, None]
    G = unit(G - N * (G * N).sum(-1, keepdims=True))
    h, w = cell.colour.shape[:2]
    x, y = cell.corner
    uv = np.stack(np.broadcast_arrays((x + np.linspace(0, w, sides + 1)[None, None] + 0.5) / cell.sheet.wide, (y + u[None, :, None] * (h - 1) + 0.5) / cell.sheet.high, 0 * R[:, :, None]), -1)[..., :2]
    return V, N, G, np.broadcast_to(uv, V.shape[:-1] + (2,)), r.uniform(*tone, n)


# ----------------------------------------------------------- all of it, laid out ---
def rows_kept(P, *of):
    """The same grid with other rows."""
    return tuple(a[P] for a in of)


def looks_out(V, away):
    """Whether the grid has to be turned inside out for its sides to look along `away` (one direction for each point)."""
    N = np.cross(along(V, False), across(V, True))
    return bool((unit(N) * away).sum(-1).mean() < 0)


def from_line(V):
    """Away from the middle of each row."""
    return unit(V - V.mean(1, keepdims=True))


def sheets(big=1.0):
    """Its pictures but those of the shell and of the arms, and the pieces that are on them: {name: Sheet}, {name: Piece or Cone}. big: 1 for the full size."""
    n = lambda v: int(round(v * big))
    head, pearl, horn = Sheet(n(2048) if big == 1 else n(2048) + 64, n(2048) if big == 1 else n(2048) + 160), Sheet(n(2048) if big == 1 else n(2048) + 64, n(1024) if big == 1 else n(1024) + 64), Sheet(n(2048) if big == 1 else n(2048) + 128, n(1024) if big == 1 else n(1024) + 32)
    p = {}
    S, U, A = M.DOOR[1:]

    # the hide between its mouth and the wall
    w = n(2032)
    V, C, g = M.hide((w + 0.5) / 900)
    keep = np.unique(np.round(np.linspace(0, len(V) - 1, n(745))).astype(int))
    V, C, g = rows_kept(keep, V, C, np.broadcast_to(g, V.shape[:2]))
    p["hide"] = head.put(Piece("flesh", V, C, g, 26, 112, flip=looks_out(V, A)))
    # three leaves of its door: the others are the same, further round
    for k in range(3):
        cols, rows = n(440), n(600)
        V, C, g = grid_of(M.leaf(k, cols, rows))(rows, cols)
        p["leaf_%d" % k] = head.put(Piece("flesh", V, C, g, 24, 12, flip=looks_out(V, from_line(V)), calm=(0.30, 0.25)))
    for k in M.EYES:
        fine = (n(300) + 0.5) / 220
        cols, rows = int(150 * fine), int(220 * fine)
        V, C, g = grid_of(M.eye(k, fine)["lid_" + k, "flesh"])(rows, cols)
        o, R = M.EYES[k]
        p["lid_" + k] = head.put(Piece("flesh", V, C, g, 13, 9, closed=False, flip=bool((unit(np.cross(along(V, False), across(V, False))) * unit(V - M.out_of(o))).sum(-1).mean() < 0), scale=0.35))
    for k in M.EYES:
        fine = (n(1000) + 0.5) / 620
        rows, cols = int(620 * fine), int(210 * fine)
        V, C, g = (np.swapaxes(a, 0, 1) for a in grid_of(M.eye(k, fine)["head", "flesh", k])(rows, cols))
        keep = np.unique(np.round(np.linspace(0, len(V) - 1, n(270))).astype(int))
        V, C, g = rows_kept(keep, V, C, g)
        p["folds_" + k] = head.put(Piece("flesh", V, C, g, 18, 48, flip=looks_out(V, A), scale=0.55, calm=(0.25, 0.25)))
    for k in range(3):
        cols, rows = n(360), n(360)
        V, C, g = grid_of(M.blade(k, cols, rows))(rows, cols)
        p["beak_%d" % k] = head.put(Piece("flesh", V, C, g, 16, 12, flip=looks_out(V, from_line(V)), scale=0.55, calm=(0.28, 0.25)))

    # its lip, from the outside, over the edge, inwards; and the wall of its throat
    (V, C, g), _ = M.lip((w + 0.5) / 900)
    far = len(V) - int(340 * (w + 0.5) / 900)
    keep = np.unique(np.round(np.concatenate([np.linspace(0.10 * far, far - 1, n(210)), np.linspace(far, far + 0.66 * (len(V) - far), n(350))])).astype(int))
    V, C, g = rows_kept(keep, V, C, g)
    p["lip"] = pearl.put(Piece("pearl", V, C, g, 34, 112, flip=looks_out(V[:n(60)], from_line(V[:n(60)])), scale=1.0, calm=(0.22, 0.30), edge=int(np.searchsorted(keep, far))))
    cols = n(1000)
    V, C, g = M.gorge((cols + 0.5) / 560)
    keep = np.unique(np.round(np.linspace(0, len(V) - 1, n(430))).astype(int))
    V, C, g = rows_kept(keep, V, C, np.broadcast_to(g, V.shape[:2]))
    p["gorge"] = pearl.put(Piece("pearl", V, C, g, 40, 54, flip=not looks_out(V, from_line(V)), scale=0.45, calm=(0.25, 0.30)))

    h, lance = n(1008), ROSE * 0.6 + PEARL * 0.25
    for name, c in dict(lance=("body", 330, 40, lance, CHALK * 1.05, 3, 496), lance_2=("body", 260, 34, lance, CHALK * 1.05, 4, 496), horn=("flesh", 110, 22, SLATE * 0.7, CHALK, 5, 304),
                        hook=("tooth", 45, 11, ROSE * 0.5, CHALK, 6, 240), thorn=("flesh", 65, 17, INK * 3, CHALK, 7, 176), tooth=("tooth", 60, 9.5, PEARL * 0.62 * rgb(1.0, 0.80, 0.74), IVORY * 1.10, 8, 240)).items():
        p[name] = horn.put(Cone(*c[:6], n(c[6]), h, tooth=name == "tooth", gloss=0.7 if name == "hook" else 0.55, ridged=dict(lance=0.65, lance_2=0.65, tooth=0.0).get(name, 1.0)))
    return dict(head=head, pearl=pearl, horn=horn), p


def glass(big=1.0):
    """Its two eyes and what still burns in its throat: a picture of its own light, and the grids. Returns the picture (linear), {name: (places, ways, tangents, places in the picture)}."""
    n = lambda v: int(round(v * big))
    picture, x, out = np.zeros((n(400) + 16, n(1024) + (0 if big == 1 else 64), 3), np.float32), 0, {}
    for k in M.EYES:
        fine = (n(400) + 0.5) / 480
        rows, cols = int(230 * fine), int(480 * fine)
        V, C, _ = grid_of(M.eye(k, fine)["eye_" + k, "glass"])(rows, cols)
        o, R = M.EYES[k]
        out["eye_" + k] = lay_glass(picture, x, V, C, unit(V - M.out_of(o)), 15, 26)
        x += cols + 2 * GUTTER
    V, C, _ = grid_of(M.throat((n(160) + 0.5) / 200)["throat", "glass"])(int(120 * (n(160) + 0.5) / 200), n(160))
    out["fire"] = lay_glass(picture, x, V, C, np.broadcast_to(M.DOOR[3], V.shape), 6, 18)
    return picture, out


def lay_glass(picture, x, V, C, N, rows, cols):
    h, w = C.shape[:2]
    padded = np.pad(np.pad(C, ((0, 0), (GUTTER, GUTTER), (0, 0)), mode="wrap"), ((GUTTER, GUTTER), (0, 0), (0, 0)), mode="edge")
    picture[:h + 2 * GUTTER, x:x + w + 2 * GUTTER] = padded
    i, j = np.round(np.linspace(0, h - 1, rows)).astype(int), np.round(np.linspace(0, w, cols + 1)).astype(int)
    T = unit(across(V, True) - N * (across(V, True) * N).sum(-1, keepdims=True))
    uv = np.stack(np.broadcast_arrays((x + GUTTER + j[None] + 0.5) / picture.shape[1], (GUTTER + i[:, None] + 0.5) / picture.shape[0]), -1)
    return tuple(a[i][:, j % w] for a in (V, N, T)) + (uv,)


# -------------------------------------------------------------- its bones ---
# one bone for each piece (axes of the body), and a row of them along each arm (written along itself: how far along, above, beside)
PIECES = ["body"] + ["leaf_%d" % i for i in range(M.LEAVES)] + ["head", "eye_l", "eye_r", "lid_l", "lid_r"] + ["beak_%d" % i for i in range(M.BLADES)] + ["throat"]
LINKS = 20                                                                        # bones of an arm: the first is before its root, the last after its tip
NAMES = [n.title().replace("_L", "_L").replace("_R", "_R") for n in PIECES] + ["Arm_%d_%02d" % (i, j) for i in range(len(M.ARMS)) for j in range(LINKS)]
PARENT = [None] + [0] * M.LEAVES + [0] + [1 + M.LEAVES] * (4 + M.BLADES + 1) + [0] * (len(M.ARMS) * LINKS)


def link(i):
    """How far along the arm i each of its bones is."""
    h = M.ARMS[i][1] / (LINKS - 3)
    return (np.arange(LINKS) - 1) * h


def pivots():
    """Where each bone is in the mesh, at rest."""
    p = {"body": rgb(0, 0, 0), "head": M.out_of(M.MOUTH), "throat": M.out_of(M.MOUTH)}
    p.update({"leaf_%d" % i: M.out_of(M.pin(i)[0]) for i in range(M.LEAVES)})
    p.update({"beak_%d" % i: M.out_of(M.hinge_of_blade(i)[0]) for i in range(M.BLADES)})
    p.update({a + "_" + k: M.out_of(M.EYES[k][0]) for a in ("eye", "lid") for k in "lr"})
    return np.concatenate([np.array([p[n] for n in PIECES])] + [np.stack([link(i), 0 * link(i), 0 * link(i)], -1) for i in range(len(M.ARMS))])


def still_inside(i, line, s, p, t):
    """What of an arm is still in the shell, deep enough for nobody to see it: its few bones keep to the middle of the tube, uncurled, and smaller, or its hooks would come out through the wall.
    s: how far along each bone is; p, t: where it is, the way it goes. Returns the same two, and sizes."""
    import maw_motion as K
    deep = line.inside - s
    if (deep <= 0).all():
        return p, t, np.ones(len(s))
    way = lambda V, d: np.stack([np.interp(d, np.arange(len(V)) * K.SPACING, V[:, e]) for e in range(3)], 1) @ line.within[:3, :3].T + line.within[:3, 3]
    wall, mid = K.INSIDE[i], MIDDLE.setdefault(i, K._inside(i, middle=True))
    k, small = step(0.0, 12.0, deep)[:, None], step(3.0, 24.0, deep)[:, None]
    at = lambda d: way(wall, d) * (1 - 0.85 * small) + way(mid, d) * 0.85 * small
    return p * (1 - k) + at(deep) * k, unit(t * (1 - k) + unit(at(deep - 0.5) - at(deep + 0.5)) * k), 1 - 0.55 * small[:, 0]


MIDDLE = {}


def matrices(now):
    """What each bone does to the mesh at rest, in the axes of the place: (n, 4, 4). now: maw_motion.Now."""
    out = [now.body] + [now.body @ now.bones[n] for n in PIECES[1:]]
    for i, line in enumerate(now.arms):
        s = link(i)
        x = np.clip(s / line.long, 0, 1) * (len(line.p) - 1)
        j = np.minimum(x.astype(int), len(line.p) - 2)
        k = (x - j)[:, None]
        p, t, n = (a[j] * (1 - k) + a[j + 1] * k for a in (line.p, line.t, line.n))
        p, t, size = still_inside(i, line, s, p + (s - np.clip(s, 0, line.long))[:, None] * unit(t), unit(t))
        n = unit(n - t * (n * t).sum(-1, keepdims=True))
        m = np.tile(np.eye(4), (LINKS, 1, 1))
        m[:, :3, 0], m[:, :3, 1], m[:, :3, 2] = t, n, np.cross(t, n)
        m[:, :3, :3] *= size[:, None, None]
        m[:, :3, 3] = p - s[:, None] * m[:, :3, 0]
        out += list(m)
    return np.array(out)


def nodes(world):
    """The same as each bone of the file wants it, against the one it hangs from: places (metres), turns (x y z w), sizes; axes of the site."""
    from scipy.spatial.transform import Rotation
    P = pivots()
    at = world.copy()
    at[:, :3, 3] = np.einsum("nij,nj->ni", world[:, :3, :3], P) + world[:, :3, 3]                          # the bone itself, once it has moved
    own = np.array([m if p is None else np.linalg.inv(at[p]) @ m for m, p in zip(at, PARENT)])
    size = np.cbrt(np.linalg.det(own[:, :3, :3]))
    turn = np.eye(3)[[1, 2, 0]]
    return own[:, :3, 3][:, [1, 2, 0]] * UNIT, Rotation.from_matrix(turn @ (own[:, :3, :3] / size[:, None, None]) @ turn.T).as_quat(), size


def held_by_arm(i, s):
    """Which bones hold a point that far along the arm i, and how much: a smooth curve through four of them."""
    x = np.clip(np.asarray(s, float) / (M.ARMS[i][1] / (LINKS - 3)), 0, LINKS - 3) + 1
    j = np.minimum(x.astype(int), LINKS - 3)
    f = x - j
    w = np.stack([(1 - f) ** 3, 3 * f ** 3 - 6 * f ** 2 + 4, -3 * f ** 3 + 3 * f ** 2 + 3 * f + 1, f ** 3], -1) / 6
    return len(PIECES) + i * LINKS + j[..., None] + np.arange(-1, 3), w


# ----------------------------------------------------------- the light meshes ---
MADE_FOR = {
    "computer": dict(shell=((12, 48), (12, 44), (9, 36), (9, 32), (6, 26), (6, 22), (4, 18), (4, 16), (3, 12), (3, 12), (3, 10), (3, 10)), lances=((9, 9), (7, 7), (5, 5), (4, 3)), less=1.0, arm=(3, 20),
                     horn=(7, 7), small=(4, 5), tooth=(7, 6), hook=(4, 4), thorn=(5, 5), every=1),
    "phone": dict(shell=((6, 28), (6, 24), (4, 20), (4, 18), (3, 14), (3, 12), (3, 10), (3, 10), (3, 8), (3, 8), (3, 8), (3, 8)), lances=((5, 5), (4, 4), (3, 4), (3, 3)), less=0.55, arm=(1.5, 10),
                  horn=(4, 4), small=(3, 3), tooth=(4, 4), hook=(3, 3), thorn=(3, 3), every=2)}


class Mesh:
    """Grids of points in one mesh, as they lie at rest (units; axes of the body, or along an arm)."""

    def __init__(self):
        self.parts, self.n = {k: [] for k in ("position", "normal", "tangent", "uv", "shade", "joints", "weights", "index")}, 0

    def add(self, P, N, T, uv, hand, joints, weights=(1.0, 0, 0, 0), shade=1.0):
        """P: (..., rows, columns, 3). joints, weights: for the whole grid, or for each point."""
        *many, r, c, _ = P.shape
        many = int(np.prod(many, dtype=int))
        i = np.arange(r - 1)[:, None] * c + np.arange(c - 1)[None]
        F = np.stack([i, i + 1, i + c + 1, i, i + c + 1, i + c], -1).reshape(-1, 3)
        F = (F[None] + np.arange(many)[:, None, None] * r * c).reshape(-1, 3)
        p, n = P.reshape(-1, 3), N.reshape(-1, 3)
        way = np.cross(p[F[:, 1]] - p[F[:, 0]], p[F[:, 2]] - p[F[:, 0]])
        size = np.linalg.norm(way, axis=1)
        pair = size.reshape(-1, 2)
        F, way = F[(pair > 0.02 * pair.max(1, keepdims=True)).reshape(-1)], way[(pair > 0.02 * pair.max(1, keepdims=True)).reshape(-1)]                   # nothing is left of a triangle at a tip
        if (way * n[F].sum(1)).sum() < 0:
            F = F[:, ::-1]
        flat = lambda a, k: np.broadcast_to(a, P.shape[:-1] + (k,)).reshape(-1, k)
        for key, v in dict(position=p, normal=n, tangent=np.concatenate([T.reshape(-1, 3), np.full((len(p), 1), float(hand))], 1), uv=uv.reshape(-1, 2), shade=flat(shade, 3), joints=flat(joints, 4), weights=flat(weights, 4),
                           index=F + self.n).items():
            self.parts[key].append(v)
        self.n += len(p)
        return self

    def all(self):
        return {k: np.concatenate(v) for k, v in self.parts.items()}


def one(name):
    return np.array([PIECES.index(name), 0, 0, 0])


def far_apart(P, seed, much=0.22):
    """Large patches, lighter and darker, so that nobody sees that a picture is used again and again."""
    g = fbm(np.asarray(P, float), 26.0, 4, seed)
    warm = fbm(np.asarray(P, float), 40.0, 3, seed + 1)
    return (1 + 2 * much * (g - 0.5))[..., None] * (1 + (warm - 0.5)[..., None] * np.array([0.22, 0.0, -0.22]))


def hooks_of(i, seed=5):
    """The hooks below an arm and the thorns above, as maw_body.arm plants them: how far along, above, beside; ways; how long; how wide; bends."""
    _, long, size = M.ARMS[i]
    r, out = np.random.default_rng(seed * 100 + i), []
    m = int(long / 3.4)
    w = np.linspace(0.065, 0.97, m)
    for sg in (-1, 1):
        n, b, Rw = -0.85, sg * 0.62, M.girth(w, size)
        h = 0.62 * Rw * r.uniform(0.7, 1.25, m)
        out.append(("hook", np.stack([w * long, n * 0.88 * Rw, b * 0.88 * Rw], 1), np.stack([0 * w - 0.25, 0 * w + n, 0 * w + b], 1), h, 0.24 * h, np.stack([-0.55 * h, 0 * h, 0 * h], 1)))
    m = int(long / 6.0)
    w = np.linspace(0.10, 0.90, m)
    Rw = M.girth(w, size)
    h = 0.95 * Rw * r.uniform(0.6, 1.2, m)
    out.append(("thorn", np.stack([w * long, 1.0 * Rw, 0 * w], 1), np.stack([0 * w + 0.5, 0 * w + 1, 0 * w], 1), h, 0.26 * h, np.stack([0.4 * h, 0 * h, 0 * h], 1)))
    return out


def tube_meshes(strip, plan):
    """The tube, LOOP flanges at a time from its door to its tip: grids. Where a finer one meets a coarser one, it follows its edge."""
    out = [list(strip.mesh(k, *how)) for k, how in enumerate(plan)]
    for k in range(len(out) - 1):
        a, b = out[k][0], out[k + 1][0]                                               # (round, along, 3): the end of one is the start of the other
        qa, qb = Shell.rounds(plan[k][1]), Shell.rounds(plan[k + 1][1])
        a[:, 0] = np.stack([np.interp(qa, qb, b[:, -1, e]) for e in range(3)], -1)
    last = out[-1]
    end = int(round(LOOP * (len(plan) - BEATS / LOOP)))                                # the shell stops before the strip does
    k = int(np.argmin(np.abs(last[3][0, :, 0] - end / LOOP)))
    last = [v[:, k:] for v in last]
    edge = last[0][:, :1]
    mid, back = edge.mean(0, keepdims=True), unit(edge.mean(0) - last[0][:, 1:2].mean(0))[None]
    wide = np.linalg.norm(edge - mid, axis=-1).mean()
    caps = [mid + (edge - mid) * r + back * wide * z for r, z in ((0.02, 0.95), (0.55, 0.78), (0.86, 0.42))]
    ways = [unit((edge - mid) / wide * r + back * z) for r, z in ((0.05, 1.0), (0.6, 0.8), (0.9, 0.42))]
    out[-1] = [np.concatenate([*caps, last[0]], 1), np.concatenate([*ways, last[1]], 1), np.concatenate([last[2][:, :1]] * 3 + [last[2]], 1), np.concatenate([last[3][:, :1] + np.array([0.004 * d, 0]) for d in (3, 2, 1)] + [last[3]], 1)]
    return out


def meshes(kind, shell, arms, p, lights):
    """{name: Mesh}. kind: of MADE_FOR; shell, arms: the two strips; p: the pieces of sheets(); lights: the grids of glass()."""
    K_, out = MADE_FOR[kind], {k: Mesh() for k in ("Shell", "Lances", "Lip", "Flesh", "Thorns", "Throat", "Glass", "Arms", "Hooks")}
    tube = tube_meshes(shell, K_["shell"])
    for P, N, T, uv in tube:
        out["Shell"].add(P, N, T, uv, shell.hand, one("body"), shade=far_apart(P, 71))
    P, N, T, uv = (a[::2, -2 * (2 * a.shape[1] // 7) - 1::2] for a in tube[0])                               # between its lip and the turn before, one sees the inside of it
    out["Shell"].add(P, -N, T, uv, -shell.hand, one("body"), shade=far_apart(P, 71))
    _, q = M.lip(0.3)
    fans = [dict(cone=l["cone"], bend=l["bend"], seed=l["seed"]) for l in M.lances()] + [q]
    for j, l in enumerate(fans):
        (root, way, long, wide), turn = l["cone"], (len(M.lances()) if j == len(fans) - 1 else j) / M.BEAT
        if j == len(fans) - 1:
            turn = 0.0
        rows, sides = K_["lances"][min(int(turn / 1.6), 3)]
        for c, name in enumerate(("lance", "lance_2")):
            at = slice(c, None, 2)
            V, N, T, uv, tone = cones(p[name], (root[at], way[at], np.asarray(long)[at], np.asarray(wide)[at]), l["bend"][at], rows, sides, l["seed"])
            out["Lances"].add(V, N, T, uv, -1, one("body"), shade=tone[:, None, None, None])
    less = K_["less"]
    put = lambda mesh, name, bone, m=None: (lambda P, N, T, uv: out[mesh].add(P if m is None else P @ m[:3, :3].T + m[:3, 3], N if m is None else N @ m[:3, :3].T, T if m is None else T @ m[:3, :3].T, uv, p[name].hand, one(bone)))(*p[name].mesh(less))
    put("Lip", "lip", "body")
    put("Throat", "gorge", "throat")
    put("Flesh", "hide", "head")
    for k in M.EYES:
        put("Flesh", "folds_" + k, "head")
        put("Flesh", "lid_" + k, "lid_" + k)
    import maw_motion as K
    ahead = M.turned(rgb(0, 0, 1.0))
    for i in range(M.LEAVES):
        put("Flesh", "leaf_%d" % (i % 3), "leaf_%d" % i, K.about(M.out_of(rgb(0, 0, 0)), ahead, TAU * (i - i % 3) / M.LEAVES))
    for i in range(M.BLADES):
        put("Flesh", "beak_%d" % (i % 3), "beak_%d" % i, K.about(M.out_of(M.MOUTH), ahead, TAU * (i - i % 3) / M.BLADES))
    for k, q in enumerate(M.horns()):
        rows, sides = K_["horn" if q["sides"] == 26 else "small"]
        V, N, T, uv, tone = cones(p["horn"], q["cone"], q["bend"], rows, sides, q["seed"])
        out["Thorns"].add(V, N, T, uv, -1, one("head"), shade=tone[:, None, None, None])
    q = M.rows_of_teeth()
    root, way, bend, long, wide, side = q["cone"]
    V, N, T, uv, tone = cones(p["tooth"], (root, way, long, wide), bend, *K_["tooth"], seed=11, tone=(0.85, 1.12), across_=side, power=0.72, flat=0.78, gum=1.0)
    out["Thorns"].add(V, N, T, uv, -1, one("throat"), shade=tone[:, None, None, None])
    for name, (P, N, T, uv) in lights.items():
        n = 1 if kind == "computer" else 2
        out["Glass"].add(P[::n, ::n], N[::n, ::n], T[::n, ::n], uv[::n, ::n], 1, one("throat" if name == "fire" else name))
    for i in range(len(M.ARMS)):
        P, N, T, uv, s = arm_mesh(arms, i, *K_["arm"])
        J, H = held_by_arm(i, s)
        out["Arms"].add(P, N, T, uv, arms.hand, J, H, shade=far_apart(P + 60.0 * i, 81))
        for name, root, way, long, wide, bend in hooks_of(i):
            at = slice(None, None, K_["every"])
            V, N, T, uv, tone = cones(p[name], (root[at], way[at], long[at], wide[at]), bend[at], *K_[name], seed=90 + i)
            J, H = held_by_arm(i, np.broadcast_to(root[at][:, None, None, 0], V.shape[:-1]))
            out["Hooks"].add(V, N, T, uv, -1, J, H, shade=tone[:, None, None, None])
    return {k: v.all() for k, v in out.items()}


def skinned(m, world):
    """A mesh once its bones have moved: places and ways."""
    V, N = np.zeros_like(m["position"]), np.zeros_like(m["normal"])
    for k in range(4):
        W, w = world[m["joints"][:, k]], m["weights"][:, k:k + 1]
        V += w * (np.einsum("nij,nj->ni", W[:, :3, :3], m["position"]) + W[:, :3, 3])
        N += w * np.einsum("nij,nj->ni", W[:, :3, :3], m["normal"])
    return V, unit(N)


def open_air(all_, rays=220):
    """How much open air each point sees between all the others: written in each mesh as `open`. It watches; its mouth is open, or nobody sees its teeth."""
    import maw_motion as K
    now = K.watch(0.0)
    now.bones = K.pieces(1.0, 0.36, (0.0, 0.0))
    world, air, posed = matrices(now), Air(), {}
    for k, m in all_.items():
        posed[k] = skinned(m, world)
        air.stands(posed[k][0], m["index"])
    for k, m in all_.items():
        V, N = posed[k]
        m["open"] = air.seen(V, N, rays, 0.30)
    return all_
