"""The sandworm, light enough for a browser. The same rings, head and teeth as worm_body, measured by the same functions: few triangles hold the shape,
two pictures hold the rest of the relief and the colours. Plain numpy, no Blender.

Rings: twelve of them are drawn once, each as a strip of the picture that goes three times round the body. Every ring of the worm takes one of the
twelve, turned by an angle of its own and mirrored or not: nobody finds the same one twice.
Head: every one of its 32 scutes has its own shape; the picture holds the detail of eight.

Its place at rest: straight, its lips at z = 0 and its tail towards -z, its back up (y), its left on x. Metres. A skeleton of flat bones, one every
80 m along its line: put each bone on a curve, z towards the lips, and the worm follows it.
"""
from __future__ import annotations

import numba as nb
import numpy as np
from scipy.ndimage import gaussian_filter1d, zoom

import worm_body as B
import worm_motion as K
import worm_plan as W

TAU = 2 * np.pi
SAND = np.array([0.60, 0.43, 0.26])
FEATURE = B.FEATURE
STRIPS, TURNS = 12, 3                                # rings drawn, times round
GREAT, AFTER = 3, 2                                  # how many of them are great ones, and how many come right behind a great one, in its shade
SHARE = (0.78, 0.16, 0.06)                           # of a strip: its back, its edge, its underside
FOLDS = 8                                            # scutes drawn
BONES = np.arange(-16.0, 449.0, 8.0)                 # where the bones are, along the body
# down the head, from the neck (0) to the throat (1): its share of the picture
DOWN = np.array([(0, 0), (0.37, 0.42), (0.56, 0.62), (0.74, 0.86), (1, 1)], float)


def _map(v, a, b, lo=0.0, hi=1.0):
    return lo + (hi - lo) * np.clip((v - a) / (b - a), 0, 1)


def _mix(k, a, b):
    return a + np.asarray(k)[..., None] * (np.asarray(b) - a)


def _noise(rest, scale, octaves, seed):
    x, y, z = (2.4 * scale * r for r in rest)
    return B._fbm(x, y, z, seed, octaves)


def paint(rest, m):
    """The colours of worm_shader.hide, from the same marks: what is under the sand, then the sand as it lies on a wall.
    Returns colour (linear), roughness, how much sand this place keeps, embers, and the relief too fine for the mesh (units)."""
    x, y, z = rest
    blotch, fine = _noise(rest, 0.11, 7, 51), _noise(rest, 2.2, 6, 52)
    score = _noise((0.55 * x, 0.55 * y, z), 1.3, 7, 53)
    shade = 0.6 * m["tone"] + 0.55 * blotch + 0.45 * (score - 0.5)
    slate = _mix(_map(shade, 0.30, 0.95), np.array([0.058, 0.043, 0.032]), np.array([0.235, 0.172, 0.115]))
    slate = _mix(0.35 * _map(_noise(rest, 0.31, 6, 54), 0.55, 0.72), slate, np.array([0.17, 0.085, 0.043]))
    slate = _mix(0.88 * _map(m["hollow"], 0.25, 0.95), slate, np.array([0.016, 0.010, 0.0075]))
    raw = _mix(_map(blotch, 0.35, 0.65), np.array([0.155, 0.058, 0.036]), np.array([0.078, 0.030, 0.023]))
    raw = _mix(0.45 * _map(np.abs(_noise(rest, 0.75, 5, 55) - 0.5), 0.0, 0.035, 1.0, 0.0), raw, np.array([0.045, 0.012, 0.012]))
    raw = _mix(0.8 * m["hollow"], raw, np.array([0.016, 0.0060, 0.0055]))
    raw = _mix(0.7 * m["deep"], raw, np.array([0.022, 0.0080, 0.0060]))
    flesh = _map(m["flesh"], 0.25, 0.75)
    keeps = 0.45 * m["hollow"] + 0.9 * (fine - 0.5) + 1.1 * (blotch - 0.5)
    dust = np.maximum(0.95 * _map(keeps, 0.25, 0.98), 0.5 * _map(blotch, -0.2, 1.5)) * (1 - 0.7 * m["flesh"])
    rough = _map(fine, 0.3, 0.7, 0.72, 0.94)
    rough = rough + flesh * (0.42 - rough)
    embers = m["deep"] ** 5 * _map(m["hollow"], 0.30, 0.80)
    edges, _ = B._cracks(*(2.4 * 9.0 * r + 0.9 * (score - 0.5) for r in rest), 57)
    relief = 0.14 * (0.20 * score + 0.60 * fine - 0.16 * _map(edges, 0.0, 0.18, 1.0, 0.0))
    return _mix(dust, _mix(flesh, slate, raw), SAND), rough + dust * (0.95 - rough), np.where(m["flesh"] > 0.6, -0.5, keeps), embers, relief


# --------------------------------------------------------------- one surface ---
def _across(v, wrap):
    """How v changes from a column to the next."""
    return (np.roll(v, -1, 1) - np.roll(v, 1, 1)) / 2 if wrap else np.gradient(v, axis=1)


def frame(S, R, A, wrap, inside_out):
    """The axes of a surface given by place along (S), distance (R) and angle (A): out of it, along the columns, and their product. In (away, round, along)."""
    turn = np.gradient(A, axis=1) if not wrap else np.full_like(A, (A[0, 1] - A[0, 0]))
    c = np.stack([_across(R, wrap), R * turn, _across(S, wrap)], -1)
    r = np.stack([np.gradient(R, axis=0), np.zeros_like(R), np.gradient(S, axis=0)], -1)
    N = np.cross(r, c) if inside_out else np.cross(c, r)
    N /= np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-9)
    T = c - N * (N * c).sum(-1, keepdims=True)
    T /= np.maximum(np.linalg.norm(T, axis=-1, keepdims=True), 1e-9)
    return N, T, np.cross(N, T)


CALM = 0.70                                                                       # small relief is laid flatter than it is: a browser looks at it through one ray a pixel, and it would sparkle


def bent(high, low, mesh):
    """Where the fine surface looks, for the triangles of the browser. low: the axes of the smooth surface; mesh: the same axes as the graphics card draws them between the points
    of the mesh (`between`): what the triangles leave out of the smooth shape comes back with the picture."""
    unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
    high = unit(low[0] + CALM * (high - low[0]))
    N, T, O = (unit(v) for v in mesh)
    b, t, o = np.cross(T, O), np.cross(O, N), np.cross(N, T)                      # the three do not quite make right angles any more
    n = np.stack([(high * t).sum(-1), (high * o).sum(-1), (high * b).sum(-1)], -1) / np.maximum((N * b).sum(-1, keepdims=True), 1e-6)
    n[..., 2] = np.maximum(n[..., 2], 0.12)                                       # an overhang cannot be told
    return unit(n)


def between(axes, rows_, cols, h, w):
    """Axes known at the points of a mesh, drawn between them. rows_, cols: where these points are in the picture, in pixels."""
    def fraction(at, n):
        k = np.clip(np.searchsorted(at, np.arange(n), side="right") - 1, 0, len(at) - 2)
        return k, np.clip((np.arange(n) - at[k]) / np.maximum(at[k + 1] - at[k], 1e-9), 0, 1)
    (i, f), (j, g) = fraction(np.asarray(rows_, float), h), fraction(np.asarray(cols, float), w)
    f, g = f[:, None, None], g[None, :, None]
    out = []
    for v in axes:
        a, b = v[i] * (1 - f) + v[i + 1] * f, None
        out.append((a[:, j] * (1 - g) + a[:, j + 1] * g).astype(np.float32))
    return out


def smaller(a, k):
    """The mean of k by k."""
    if k == 1:
        return a
    h, w = a.shape[0] // k, a.shape[1] // k
    return a[: h * k, : w * k].reshape(h, k, w, k, *a.shape[2:]).mean((1, 3))


# ------------------------------------------------- how much open air it sees ---
CELL = 0.0125                                        # along the body, in the outline below


@nb.njit(parallel=True, fastmath=True, cache=True)
def _outline(top, S, H):
    """Lays a ring on the outline of the body. S: along it, from the start of the outline; H: how much it stands out."""
    h, w = S.shape
    for j in nb.prange(w):
        for i in range(h - 1):
            a, b = S[i, j] / CELL, S[i + 1, j] / CELL
            for x in range(max(int(np.ceil(a)), 0), min(int(np.floor(max(b, a))), top.shape[0] - 1) + 1):
                f = (x - a) / max(b - a, 1e-6)
                top[x, j] = max(top[x, j], H[i, j] + f * (H[i + 1, j] - H[i, j]))


@nb.njit(parallel=True, fastmath=True, cache=True)
def _between_rings(top, S, H, N, step, deep):
    """Share of the open air seen from each point of the back of a ring, among its neighbours; and how high what stands before it, towards the head, hides the sky
    (rise over distance, from the hide itself). top: the outline of them all. N: where the hide looks there (away, round, along). step: from a column to the next, units.
    deep: the lowest the plate in front goes under its own back."""
    h, w = S.shape
    out, front = np.empty((h, w), np.float32), np.empty((h, w), np.float32)
    ways, last = 16, top.shape[0] - 1
    for i in nb.prange(h):
        for j in range(w):
            x = S[i, j] / CELL
            over = top[int(x), j] - H[i, j]
            if over > 0.12:                                                       # under the plate in front: only the slit is left
                d = 0.0
                while d < 1.8 and top[min(int(x + d / CELL), last), j] - H[i, j] > 0.12:
                    d += 0.05
                gap = max(over - deep, 0.10)
                out[i, j], front[i, j] = 0.5 * (1 - d / np.sqrt(d * d + gap * gap)), 20.0
                continue
            d, high = 0.03, -4.0
            while d < 6.0:
                high = max(high, (top[max(int(x - d / CELL), 0), j] - H[i, j]) / d)
                d *= 1.12
            lean = np.arctan(high) - np.arctan2(N[i, j, 2], max(N[i, j, 0], 0.05))      # from the slope of the hide there
            front[i, j] = np.tan(min(max(lean, 0.0), 1.52))
            s = 0.0
            for q in range(ways // 2):                                            # slices of the air: from the lowest it sees on one side to the lowest on the other
                a = (q + 0.5) * 2 * np.pi / ways
                along, across = np.cos(a), np.sin(a)
                to, off = N[i, j, 2] * along + N[i, j, 1] * across, N[i, j, 1] * along - N[i, j, 2] * across
                g, share = np.arctan2(to, N[i, j, 0]), np.sqrt(N[i, j, 0] ** 2 + to * to)
                for side in (-1.0, 1.0):
                    d, high = 0.07, -4.0
                    while d < 9.0:
                        k = min(max(int(np.floor(x + side * along * d / CELL)), 0), last)
                        c = int(np.floor(j + side * across * d / step + 0.5)) % w
                        high = max(high, (top[k, c] - H[i, j]) / d)
                        d *= 1.24
                    h_ = side * (np.pi / 2 - np.arctan(high))
                    h_ = g + min(max(h_ - g, -np.pi / 2), np.pi / 2)
                    s += share * 0.25 * (np.cos(g) - np.cos(2 * h_ - g) + 2 * h_ * np.sin(g))
            out[i, j] = min(max(s / (ways // 2), 0.0), 1.0)
    return out, front


def _directions(n):
    """n directions, evenly over the sphere."""
    i = np.arange(n) + 0.5
    z, a = 1 - 2 * i / n, i * np.pi * (3 - np.sqrt(5))
    r = np.sqrt(1 - z * z)
    return np.stack([r * np.cos(a), r * np.sin(a), z], -1).astype(np.float32)


class OpenAir:
    """The head and its teeth, wide open, for rays to run into: how much of the air around is seen from any point."""

    def __init__(self):
        from embreex import rtcore_scene as rs
        from embreex.mesh_construction import TriangleMesh
        self.scene = rs.EmbreeScene()
        k, q = np.repeat(np.arange(W.FOLDS), 48), np.tile(np.arange(48) / 48, W.FOLDS)
        S, A, R, _ = B.head(1.0, _angles(q, k), np.linspace(0, 1, 420))
        S, R = (gaussian_filter1d(gaussian_filter1d(np.asarray(v, float), 4.0, axis=0, mode="nearest"), 2.0, axis=1, mode="wrap") for v in (S, R))
        P = placed(S, A, R)
        P = np.concatenate([P, P[:, :1]], 1)
        TriangleMesh(self.scene, P.reshape(-1, 3).astype(np.float32), quads(*P.shape[:2]).astype(np.int32))
        shape, f = _blade(np.array((0, 0.34, 0.70, 1.0)))
        v = B.teeth(_Straight(), 1.0, (shape, f), None)[0] * W.SCALE
        F = (f[None] + (np.arange(len(v) // len(shape)) * len(shape))[:, None, None]).reshape(-1, 3)
        TriangleMesh(self.scene, v.astype(np.float32), F.astype(np.int32))

    def seen(self, p, n, rays=140, off=2.0):
        """Share of the open air before each point, places in metres."""
        p, n = np.asarray(p, np.float32), np.asarray(n, np.float32)
        free, all_ = np.zeros(len(p), np.float32), np.zeros(len(p), np.float32)
        for w in _directions(rays):
            c = n @ w
            go = np.flatnonzero(c > 0.03)
            if len(go):
                free[go] += c[go] * (self.scene.run(p[go] + off * n[go], np.repeat(w[None], len(go), 0), query="INTERSECT") < 0)
                all_[go] += c[go]
        return free / np.maximum(all_, 1e-6)


def placed(S, A, R):
    """From place along, angle and distance to the axes of the model, metres."""
    return np.stack([R * np.sin(A), R * np.cos(A), -S], -1) * W.SCALE


def lit_again(seen, colour):
    """What is hidden from the sky is still lit by what hides it, the more so as it is pale."""
    return seen / (1 - colour * (1 - seen))


# ----------------------------------------------------------------- the rings ---
def rows(high):
    """The cut of a ring, evenly along its strip."""
    a, b = int(high * SHARE[0]), int(high * SHARE[1])
    c = high - a - b
    turn = np.linspace(0, np.pi, b + 1)[1:]
    return (np.concatenate([np.linspace(0, 1, a), np.ones(b), np.linspace(1, 0.62, c + 1)[1:]]), np.concatenate([np.zeros(a), (1 - np.cos(turn)) / 2, np.ones(c)]),
            np.concatenate([np.zeros(a), np.sin(turn) * 0.55, np.zeros(c)]))


class Strip:
    """One of the rings that are drawn: its picture, and its smooth shape for the mesh."""
    AT = 96.0                                                                     # along the body: where its girth is the usual one
    beside = {}                                                                    # rings to stand on both sides of the one that is drawn

    @staticmethod
    def kind(j):
        """Its length, and how proud it stands."""
        return (4.0, 1.55 + 0.18 * j) if j < GREAT else (2.7, 0.75) if j < GREAT + AFTER else (2.7, 0.57 + 0.06 * (j - GREAT - AFTER))

    @classmethod
    def neighbour(cls, great, wide):
        """An ordinary ring, or a great one: its length, where its points are from its root, how much they stand out."""
        if (great, wide) not in cls.beside:
            long, proud = (4.0, 1.75) if great else (2.7, 0.78)
            S, _, R, _ = B.ring(977 + great, cls.AT, long, proud, np.arange(wide) * TAU / TURNS / wide, rows(130), TURNS)
            cls.beside[great, wide] = long, np.asarray(S - cls.AT, np.float64), np.asarray(R - W.radius(S), np.float64)
        return cls.beside[great, wide]

    def air(self, S, R, N, back, step):
        """How much open air the back of the ring sees, and how high what is in front of it stands."""
        o, f = self.neighbour(False, S.shape[1]), self.neighbour(self.after, S.shape[1])
        first = o[0] + f[0] + 0.6                                                  # where this one starts in the outline: two rings before it, two behind
        S, H = np.asarray(S - self.AT, np.float64), np.asarray(R - W.radius(S), np.float64)
        top = np.full((int((first + self.long + 2 * o[0] + 0.5) / CELL), S.shape[1]), -1e9, np.float32)
        for at, (s, h) in ((0.6, o[1:]), (0.6 + o[0], f[1:]), (first, (S, H)), (first + self.long, o[1:]), (first + self.long + o[0], o[1:])):
            _outline(top, s + at, h)
        top[top < -1e8] = -1.0
        seen, front = _between_rings(top, S[:back] + first, H[:back], N[:back], step, 0.35 * (1.75 if self.after else 0.78))
        front = front / (1 + front)
        return seen, gaussian_filter1d(gaussian_filter1d(front, 0.02 * len(S), axis=0, mode="nearest"), 0.0016 * S.shape[1], axis=1, mode="wrap")

    def __init__(self, j, wide, high, fine=2):
        self.long, self.proud = self.kind(j)
        self.after = GREAT <= j < GREAT + AFTER
        self.high, self.wide = high, wide
        a = np.arange(wide * fine) * TAU / TURNS / (wide * fine)
        S, A, R, m = B.ring(900 + 7 * j, self.AT, self.long, self.proud, a, rows(high * fine), TURNS)
        r0 = float(W.radius(self.AT)) / TURNS
        rest = (r0 * np.cos(A * TURNS), r0 * np.sin(A * TURNS), S + 40.0 * j)
        colour, rough, keeps, _, relief = paint([np.asarray(v, np.float64) for v in rest], m)
        # the smooth shape: what the triangles will hold
        r, c = 0.034 * high * fine, 0.0115 * wide * fine
        s0, r0 = (gaussian_filter1d(gaussian_filter1d(np.asarray(v, float), r, axis=0, mode="nearest"), c, axis=1, mode="wrap") for v in (S, R))
        axes = frame(s0, r0, A, True, False)
        high_, _, _ = frame(S, R + relief, A, True, False)
        H, V = high * fine, wide * fine
        at, m_ = np.round(CUTS[7] * (H - 1)).astype(int), 42                       # the mesh of a computer: 7 points along a ring, 126 round it
        c = np.arange(m_ + 1) * V / m_
        n = smaller(bent(high_, axes, between([v[at][:, np.round(c).astype(int) % V] for v in axes], at, c, H, V)), fine)
        self.normal = (n / np.linalg.norm(n, axis=-1, keepdims=True)).astype(np.float32)
        self.colour, self.keeps, self.rough = (smaller(v, fine).astype(np.float32) for v in (colour, keeps, rough))
        back, edge = int(high * fine * SHARE[0]), int(high * fine * SHARE[1])
        seen = np.full(S.shape, 0.05, np.float32)                                 # underneath
        front = np.zeros(S.shape, np.float32)
        seen[:back], front[:back] = self.air(S, R, axes[0], back, float(W.radius(self.AT)) * TAU / TURNS / (wide * fine))
        under = rows(high * fine)[1][back:back + edge, None]                       # round the edge it looks at the next ring more and more
        seen[back:back + edge] = np.maximum(seen[back - 1] * (1 - under), 0.05)
        self.open = smaller(lit_again(seen * (1 - 0.35 * m["hollow"] * (np.arange(len(S)) < back)[:, None]), 0.33), fine).astype(np.float32)
        self.front = smaller(front, fine).astype(np.float32)
        self.shaded(self.open)
        less = lambda v: v[::fine, ::fine].astype(np.float32)
        self.axes, self.dS, self.dR = [less(v) for v in axes], less((s0 - self.AT) / self.long), less(r0 - W.radius(np.clip(s0, 0, W.LENGTH)))

    def shaded(self, seen):
        """Where next to no air is seen, nothing shines: whatever the shadows of the browser let through."""
        self.colour = self.colour * _map(seen, 0.04, 0.40, 0.25, 1.0)[..., None]
        self.rough = self.rough + (0.96 - self.rough) * _map(seen, 0.10, 0.60, 1.0, 0.0)

    def at(self, w, u):
        """Its smooth shape at rows w (0..1) and columns u (0..1): place along, distance to the usual girth, and the axes there."""
        i, j = np.clip(np.round(np.asarray(w) * (self.high - 1)).astype(int), 0, self.high - 1), np.round(np.asarray(u) * self.wide).astype(int) % self.wide
        I, J = np.meshgrid(i, j, indexing="ij")
        return self.dS[I, J], self.dR[I, J], [v[I, J] for v in self.axes]


def _object(v, a):
    """From (away, round, along) at the angle a to the axes of the model."""
    s, c = np.sin(a), np.cos(a)
    return np.stack([v[..., 0] * s + v[..., 1] * c, v[..., 0] * c - v[..., 1] * s, -v[..., 2]], -1)


def weights(s):
    """The four bones that hold a point of the body, and how much each does."""
    q = np.clip((np.asarray(s, float) - BONES[0]) / (BONES[1] - BONES[0]), 1.0, len(BONES) - 2.0001)
    k = np.floor(q).astype(int)
    f = q - k
    w = np.stack([(1 - f) ** 3, 3 * f ** 3 - 6 * f ** 2 + 4, -3 * f ** 3 + 3 * f ** 2 + 3 * f + 1, f ** 3], -1) / 6
    return np.stack([k - 1, k, k + 1, k + 2], -1).clip(0, len(BONES) - 1), w


def quads(rows_, cols, flip=False):
    i = (np.arange(rows_ - 1)[:, None] * cols + np.arange(cols - 1)[None]).reshape(-1)
    t = np.stack([i, i + 1, i + cols, i + 1, i + cols + 1, i + cols], 1).reshape(-1, 3)
    return t[:, ::-1] if flip else t


BACK = SHARE[0]
CUTS = {7: np.array([0.0, 0.33 * BACK, 0.70 * BACK, 0.985 * BACK, BACK + 0.5 * SHARE[1], BACK + 0.97 * SHARE[1], 1.0]), 5: np.array([0.0, 0.52 * BACK, 0.99 * BACK, BACK + 0.6 * SHARE[1], 1.0]),
        4: np.array([0.0, 0.55 * BACK, 0.99 * BACK, BACK + 0.9 * SHARE[1]])}


def body(strips, columns, first=0.0, last=W.LENGTH, border=0):
    """The rings between two places of the body, as one mesh. columns(s): how many points round it (three times a whole number), and how many along a ring.
    border: rows of the picture left between two strips."""
    g, before = np.random.default_rng(4), (-1, -1)
    alike = lambda proud: sorted((j for j in range(GREAT + AFTER, STRIPS) if j not in before), key=lambda j: abs(strips[j].proud - proud))[:3]             # those that stand as high
    P, N, T, UV, S_, F, n = [], [], [], [], [], [], 0
    for i, (s0, long, proud) in enumerate(W.rings()):
        pool = [j for j in range(GREAT) if j not in before] if proud > 1.3 else range(GREAT, GREAT + AFTER) if 0 <= before[1] < GREAT else alike(proud)
        j, turned, mirror = int(g.choice(pool)), g.random(), g.random() < 0.5
        before = (before[1], j)
        if not first <= s0 < last:
            continue
        around, along = columns(s0)
        m = around // TURNS
        off = int(turned * m)
        c = np.arange(m + 1)
        w = CUTS[along]
        dS, dR, ax = strips[j].at(w, c / m)
        r0 = float(W.radius(s0 + long / 2))
        k = 0.35 + 0.65 * r0 / W.RADIUS
        for turn in range(TURNS):
            col = turn * m + c - off
            a = np.broadcast_to((-col if mirror else col) * TAU / around, dS.shape)
            S = s0 + long * dS
            stretch = long / strips[j].long
            rise = k * (0.72 + 0.28 * stretch)
            R = np.maximum(W.radius(np.clip(S, 0, W.LENGTH)) + dR * rise, 0.12)
            nn, tt = ax[0] * (1.0, rise, rise / stretch), ax[1].copy()             # shorter than the one that was drawn: steeper
            nn /= np.linalg.norm(nn, axis=-1, keepdims=True)
            tt -= nn * (nn * tt).sum(-1, keepdims=True)
            tt /= np.linalg.norm(tt, axis=-1, keepdims=True)
            if mirror:                                                             # the other way round: what looked to one side looks to the other
                nn[..., 1], tt[..., 1] = -nn[..., 1], -tt[..., 1]
            if along > 4:                                                          # its underside comes down on the root of the next ring: nothing is seen through the fold
                S = np.concatenate([S[:-1], np.maximum(S[-2:-1] - 0.10 * long, s0 + 1.04 * long)])
                R = np.concatenate([R[:-1], W.radius(np.clip(S[-1:], 0, W.LENGTH)) - 1.25 * k * FEATURE])
            P.append(placed(S, a, R).reshape(-1, 3))
            N.append(_object(nn, a).reshape(-1, 3))
            T.append(np.concatenate([_object(tt, a), np.full((*a.shape, 1), -1.0 if mirror else 1.0)], -1).reshape(-1, 4))
            v = (j * (strips[j].high + 0.0) + w * (strips[j].high - 1) + 0.5) / (STRIPS * strips[j].high)
            UV.append(np.stack([np.broadcast_to(c / m, a.shape), np.broadcast_to(v[:, None], a.shape)], -1).reshape(-1, 2))
            S_.append(S.reshape(-1))
            F.append(quads(len(w), m + 1, mirror) + n)
            n += a.size
    s = np.concatenate(S_)
    J, H = weights(s)
    return dict(position=np.concatenate(P), normal=np.concatenate(N), tangent=np.concatenate(T), uv=np.concatenate(UV), joints=J, weights=H, index=np.concatenate(F).reshape(-1))


# ------------------------------------------------------------------ the head ---
def down(u):
    """From the place down the cut of the head to its row in the picture (0..1)."""
    return np.interp(u, DOWN[:, 0], DOWN[:, 1])


def _angles(q, k):
    marks = W.creases()
    return marks[k] + q * (marks[k + 1] - marks[k])


def head_picture(wide, high):
    """The detail of eight scutes, wide open: colour, roughness, sand kept, embers, relief. One scute after the other: all at once would take 3 GB."""
    per = wide // FOLDS
    more = per // 6                                                               # drawn beyond both edges, then cut off
    air = OpenAir()
    parts = [_scute(k, per, more, high, air) for k in range(FOLDS)]
    return {key: np.concatenate([q[key] for q in parts], 1) for key in parts[0]}


def _scute(k, per, more, high, air):
    j = np.arange(-more, per + more)
    q = (j % per + 0.5) / per
    k = k + j // per
    a, u = _angles(q, k % W.FOLDS) - TAU * (k < 0), np.interp((np.arange(high) + 0.5) / high, DOWN[:, 1], DOWN[:, 0])
    S, A, R, m = B.head(1.0, a, u)
    rest = [np.asarray(v, np.float64) for v in (R * np.cos(A), R * np.sin(A), S)]
    colour, rough, keeps, embers, relief = paint(rest, m)
    S, R = np.asarray(S, float), np.asarray(R, float)
    smooth_ = [gaussian_filter1d(gaussian_filter1d(v, ROUND[0] * high, axis=0, mode="nearest"), ROUND[1] * per, axis=1, mode="nearest") for v in (S, R)]
    low = frame(*smooth_, A, False, True)
    out = low[0]
    high_, _, _ = frame(S + relief * out[..., 2], R + relief * out[..., 0], A, False, True)
    at = np.round(down(ALONG[36]) * (high - 1)).astype(int)                       # the mesh of a computer: 36 points down the head, 12 across a scute
    c = np.concatenate([(ACROSS[12] + n) * per + more for n in (-1, 0, 1)])
    c = np.round(c[(c >= 0) & (c < len(j))]).astype(int)
    c = np.unique(np.concatenate([[0], c, [len(j) - 1]]))
    mesh = between([v[at][:, c] for v in low], at, c, high, len(j))
    few = (slice(None, None, 4), slice(None, None, 4))
    s4, a4, r4 = smooth_[0][few], np.asarray(A, float)[few], smooth_[1][few]                            # large shapes by rays, cracks by their mark
    seen = air.seen(placed(s4, a4, r4).reshape(-1, 3), _object(low[0][few], a4).reshape(-1, 3)).reshape(s4.shape)
    seen = lit_again(zoom(seen, (high / s4.shape[0], len(j) / s4.shape[1]), order=1), 0.22) * (1 - 0.55 * m["hollow"])
    outside = _map(np.interp((np.arange(high) + 0.5) / high, DOWN[:, 1], DOWN[:, 0]), 0.50, 0.60, 1.0, 0.0)[:, None]                       # the throat stays wet; between the scutes nothing shines
    colour = colour * (1 - outside * _map(seen, 0.04, 0.40, 0.88, 0.0))[..., None]
    rough = rough + (0.96 - rough) * outside * _map(seen, 0.15, 0.75, 1.0, 0.0)
    return {key: v[:, more:-more].astype(np.float32) for key, v in dict(colour=colour, rough=rough, keeps=keeps, embers=embers, normal=bent(high_, low, mesh), open=seen).items()}


# where the points of the mesh are: across a scute, and down the head
ROUND = (0.0060, 0.030)                                                          # how much the mesh is rounded: share of the way down the head, share of a scute
ACROSS = {12: np.array([0, 2, 5, 9, 14, 19, 24, 29, 34, 39, 43, 46]) / 48, 4: np.array([0, 0.18, 0.5, 0.82])}
ALONG = {36: np.array([0, 0.045, 0.09, 0.135, 0.175, 0.21, 0.24, 0.265, 0.288, 0.308, 0.325, 0.340, 0.353, 0.365, 0.376, 0.387, 0.398, 0.409, 0.420, 0.432, 0.446, 0.462, 0.480, 0.500, 0.523, 0.549, 0.578, 0.610, 0.645,
                       0.685, 0.730, 0.780, 0.832, 0.885, 0.94, 1.0]),
         15: np.array([0, 0.09, 0.18, 0.26, 0.32, 0.365, 0.395, 0.42, 0.455, 0.505, 0.57, 0.65, 0.75, 0.87, 1.0])}


def head_shape(gape, across, along):
    """The head on its few points, mouth open by `gape`: places, directions, tangents, for 32 scutes."""
    dense = 48
    k = np.repeat(np.arange(W.FOLDS), dense)
    q = np.tile(np.arange(dense) / dense, W.FOLDS)
    a, u = _angles(q, k), np.linspace(0, 1, 640)
    S, A, R, _ = B.head(gape, a, u)
    S, R = (gaussian_filter1d(gaussian_filter1d(np.asarray(v, float), ROUND[0] * len(u), axis=0, mode="nearest"), ROUND[1] * dense, axis=1, mode="wrap") for v in (S, R))
    wide = lambda v, jump=0.0: np.concatenate([v[:, -3:] - jump, v, v[:, :3] + jump], 1)                         # the same goes on beyond both ends
    N, T, _ = (x[:, 3:-3] for x in frame(wide(S), wide(R), wide(np.asarray(A, float), TAU), False, True))
    i = np.round(ALONG[along] * (len(u) - 1)).astype(int)
    P, D, G, UV = [], [], [], []
    for part in range(W.FOLDS // FOLDS):                                                                        # a seam wherever the picture starts again
        kk = np.repeat(np.arange(FOLDS), across)
        qq = np.tile(ACROSS[across], FOLDS)
        kk, qq = np.append(kk, FOLDS), np.append(qq, 0.0)
        c = ((part * FOLDS + kk) * dense + np.round(qq * dense).astype(int))
        I, J = np.meshgrid(i, c % (W.FOLDS * dense), indexing="ij")
        ang = np.asarray(A, float)[I, J]
        P.append(np.stack([R[I, J] * np.sin(ang), R[I, J] * np.cos(ang), -S[I, J]], -1) * W.SCALE)
        D.append(_object(N[I, J], ang))
        G.append(np.concatenate([_object(T[I, J], ang), np.ones((*ang.shape, 1))], -1))
        UV.append(np.stack([np.broadcast_to((kk + qq) / FOLDS, ang.shape), np.broadcast_to(down(u[i])[:, None], ang.shape)], -1))
    return [np.stack(v) for v in (P, D, G, UV)]


def head(across=12, along=36):
    """The mesh of the head, wide open, and how it changes when the mouth is half open and when it is shut."""
    P, D, G, UV = head_shape(1.0, across, along)
    parts, rows_, cols = P.shape[:3]
    S = -P[..., 2].reshape(-1) / W.SCALE
    J, H = weights(S)
    F = np.concatenate([quads(rows_, cols, True) + k * rows_ * cols for k in range(parts)]).reshape(-1)
    flat = lambda v: v.reshape(-1, v.shape[-1])
    out = dict(position=flat(P), normal=flat(D), tangent=flat(G), uv=flat(UV), joints=J, weights=H, index=F, shapes=[])
    for g in (0.5, 0.0):
        p, d, _, _ = head_shape(g, across, along)
        out["shapes"].append(dict(position=flat(p) - out["position"], normal=flat(d) - out["normal"]))
    return out


# ----------------------------------------------------------------- the teeth ---
class _Straight:
    """The line of the worm at rest, in the axes of the model."""

    def at(self, s):
        o = np.zeros_like(s)
        n = np.ones_like(s)
        return np.stack([o, o, -W.SCALE * s], -1) / W.SCALE, np.stack([o, o, -n], -1), np.stack([o, n, o], -1), np.stack([n, o, o], -1)


def _blade(high, sides=4):
    """A curved tooth: two round faces that meet in two edges, up to a point."""
    v, _ = B.blade(sides, high)
    n, half = len(high), sides // 2
    v = v.reshape(n, sides, 3)
    V, F = [], []
    for face in range(2):
        at, c = sum(len(x) for x in V), (face * half + np.arange(half + 1)) % sides
        V.append(np.concatenate([v[:-1, c].reshape(-1, 3), v[-1].mean(0, keepdims=True)]))
        p = at + (np.arange(n - 1)[:, None] * (half + 1) + np.arange(half)[None])
        F.append(np.stack([p[:-1], p[:-1] + 1, p[1:], p[:-1] + 1, p[1:] + 1, p[1:]], -1).reshape(-1, 3))
        F.append(np.stack([p[-1], p[-1] + 1, np.full(half, at + (n - 1) * (half + 1))], -1))
    return np.concatenate(V), np.concatenate(F)


def teeth(great=(0, 0.18, 0.40, 0.62, 0.83, 1.0), middle=(0, 0.34, 0.70, 1.0), small=(0, 0.55, 1.0), sides=8, rows_=99, line=None):
    """All the crystal, wide open, and how it lies down when the mouth shuts. great, middle, small: where the points are along a tooth of the first four rows, of the four
    after them, and of the others. sides: of the great ones."""
    p, air = B.planted(), OpenAir()
    row = np.searchsorted([q[0] + 0.0085 for q in B.ROWS], p[:, 0])
    groups = [(np.flatnonzero(row < 4), great, sides), (np.flatnonzero((row >= 4) & (row < 8)), middle, 4), (np.flatnonzero((row >= 8) & (row < rows_)), small, 4)]
    out = dict(position=[], normal=[], colour=[], index=[], shapes=[[], []], s=[])
    n = 0
    for which, high, round_ in groups:
        if not len(which):
            continue
        shape, f = _blade(np.array(high), round_)
        every = [B.teeth(line or _Straight(), g, (shape, f), which) for g in (1.0, 0.5, 0.0)]
        F = (f[None] + (np.arange(len(which)) * len(shape))[:, None, None]).reshape(-1, 3)
        V = [v * W.SCALE for v, _, _ in every]
        D = []
        for v in V:
            d = np.zeros_like(v)
            c = np.cross(v[F[:, 1]] - v[F[:, 0]], v[F[:, 2]] - v[F[:, 0]])
            for k in range(3):
                np.add.at(d, F[:, k], c)
            D.append(d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9))
        m = every[0][2]
        at = m["up"] + 0.30 * (m["own"] - 0.5)
        col = _mix(_map(at, 0.02, 0.40), np.array([0.34, 0.165, 0.070]), np.array([0.60, 0.43, 0.25]))      # as it looks once light has gone through it
        col = _mix(_map(at, 0.35, 0.90), col, np.array([0.74, 0.67, 0.54]))
        col = col * lit_again(air.seen(V[0], D[0], 90, 0.3), 0.45)[:, None] ** (1.0 + 1.2 * _map(p[which, 0], 0.52, 0.70)).repeat(len(shape))[:, None]          # no light finds its way down the throat but through the mouth
        out["position"].append(V[0])
        out["normal"].append(D[0])
        out["colour"].append(col)
        out["index"].append(F + n)
        for k in (0, 1):
            out["shapes"][k].append((V[k + 1] - V[0], D[k + 1] - D[0]))
        foot = -V[0].reshape(len(which), -1, 3)[:, :1, 2].repeat(len(shape), 1).reshape(-1) / W.SCALE
        out["s"].append(foot)
        n += len(V[0])
    J, H = weights(np.concatenate(out["s"]))
    return dict(position=np.concatenate(out["position"]), normal=np.concatenate(out["normal"]), colour=np.concatenate(out["colour"]), index=np.concatenate(out["index"]).reshape(-1), joints=J, weights=H,
                shapes=[dict(position=np.concatenate([a for a, _ in q]), normal=np.concatenate([b for _, b in q])) for q in out["shapes"]])


# -------------------------------------------------------------- its movement ---
class Line(K.Line):
    """Its line for any height, bend and moment, as worm_motion draws it for the film."""

    def __init__(self, top, bend, t):
        own = K.out, K._bend, K.LASTS
        try:
            K.out, K._bend, K.LASTS = (lambda _: float(top)), (lambda _: float(bend)), 1e9
            super().__init__(float(t))
        finally:
            K.out, K._bend, K.LASTS = own


def bones(line):
    """Where each bone is and how it is turned, on this line. Site axes: x its left, y up, z ahead."""
    p, t, n, b = line.at(BONES)
    turn = lambda v: v[:, [1, 2, 0]]                                                # from the axes of worm_motion (ahead, left, up)
    M = np.stack([turn(b), turn(n), -turn(t)], -1)
    return turn(p) * W.SCALE, _quaternions(M)


def _quaternions(M):
    from scipy.spatial.transform import Rotation
    q = Rotation.from_matrix(M).as_quat()
    return q


def mouth(gape):
    """The weights of the two shapes, half open and shut."""
    g = gape * gape * (3 - 2 * gape)
    return (2 * (1 - g), 0.0) if g > 0.5 else (2 * g, 1 - 2 * g)


SWAY = TAU / 0.55                                                                  # seconds: after that it is where it was


def clips(rate=12):
    """Its movements: name -> (seconds, places, turns, mouth)."""
    S = W.smooth
    out = {}

    def add(name, seconds, state, loop=False):
        n = int(round(seconds * rate))
        t = np.linspace(0, seconds, n + 1)
        P, Q, M = [], [], []
        for v in t:
            top, bend, when, gape = state(v)
            p, q = bones(Line(top, bend, when))
            if Q:
                q = np.where((q * Q[-1]).sum(1, keepdims=True) < 0, -q, q)          # the short way round
            P.append(p)
            Q.append(q)
            M.append(mouth(float(np.clip(gape, 0, 1))))
        if loop:
            P[-1], Q[-1], M[-1] = P[0], np.where((Q[0] * Q[-1]).sum(1, keepdims=True) < 0, -Q[0], Q[0]), M[0]
        out[name] = t, np.array(P), np.array(Q), np.array(M)

    # as in the film: under the sand, through it, up, then over the plain, wide open
    add("Breach", K.LASTS, lambda t: (K.out(t), float(K._bend(t)), t, K.gape(t)))
    # it stands and looks for what called it; the end joins the beginning, which is where Breach stops
    add("Sway", SWAY, lambda t: (214.0 + 3.0 * np.sin(TAU * t / SWAY) , 1.015 - 0.10 * (1 - np.cos(TAU * t / SWAY)), K.LASTS + t, 1.0 - 0.30 * (0.5 - 0.5 * np.cos(2 * TAU * t / SWAY))), loop=True)
    # it goes back the way it came, mouth shut first
    add("Withdraw", 14.0, lambda t: (214.0 - 262.0 * S(0.4, 13.6, t) ** 1.15, 1.015 - 0.60 * S(1.0, 11.0, t), K.LASTS + SWAY + t, 1.0 - S(0.0, 4.5, t)))
    return out
