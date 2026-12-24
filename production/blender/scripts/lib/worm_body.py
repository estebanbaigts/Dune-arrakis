"""The sandworm in volume: rings, head, teeth, laid along a line (see worm_plan). Points and faces in numpy, then one Blender object each.

Marks written on the points, read by the material: hollow (0 on a ridge, 1 deep in a crack), flesh (0 armour, 1 the skin
between the plates), deep (0 at the lips, 1 far down the throat), tone (shade of the plate), rest (the place of the point on the animal lying straight).
"""
from __future__ import annotations

import bpy
import numpy as np

import worm_plan as W
from rock import fbm
import numba as nb

TAU = 2 * np.pi


@nb.njit(parallel=True, fastmath=True)
def _fbm(x, y, z, s, o):
    out = np.empty(x.size, np.float32)
    for i in nb.prange(x.size):
        out[i] = fbm(x.flat[i], y.flat[i], z.flat[i], s, o)
    return out.reshape(x.shape)


_cracks = W.cracks


def _round(a, r, z=0.0, scale=1.0):
    """Noise coordinates on the skin of a cylinder: no seam where the angle comes back to its start."""
    return r * np.cos(a) / scale, r * np.sin(a) / scale, np.broadcast_to(z / scale, np.broadcast(a, r).shape).copy()


def _periodic(a, marks):
    """Which piece an angle falls in, where in it (0..1), and how wide it is."""
    a = np.mod(a, TAU)
    k = np.clip(np.searchsorted(marks, a, side="right") - 1, 0, len(marks) - 2)
    w = marks[k + 1] - marks[k]
    return k, (a - marks[k]) / w, w


def skin(a, r, s, k, seed):
    """The hide of something very old: creased across like a trunk, cracked in plates of every size, worn round by the sand.
    Its relief and how hollow it is. a: angle, r: distance to the axis, s: along the body, k: size of the pattern."""
    x, y, z = _round(a, r, s, k)
    broad = _fbm(x * 0.15, y * 0.15, z * 0.17, seed + 2, 5) - 0.5
    bend = [2.2 * (_fbm(x * 0.22, y * 0.22, z * 0.22, seed + 6 + i, 4) - 0.5) for i in range(3)]
    fold = np.abs(_fbm(x * 0.14 + bend[0] * 0.2, y * 0.14, z * 0.62 + bend[1], seed + 3, 4) - 0.5) * 2                 # creases that run round the body
    slant = np.abs(_fbm(x * 0.34 + bend[1] * 0.5, y * 0.34 + bend[2] * 0.5, z * 0.30, seed + 4, 4) - 0.5) * 2
    great, one = _cracks(x * 0.40 + 0.6 * bend[0], y * 0.40 + 0.6 * bend[1], z * 0.52 + 0.6 * bend[2], seed + 9)
    small, two = _cracks(x * 1.35 + bend[1], y * 1.35 + bend[2], z * 1.60 + bend[0], seed + 13)
    tiny, _ = _cracks(x * 4.4 + 1.5 * bend[2], y * 4.4 + 1.5 * bend[0], z * 5.0 + 1.5 * bend[1], seed + 17)
    grain = _fbm(x * 3.0, y * 3.0, z * 3.0, seed + 20, 6) - 0.5
    where = W.smooth(0.34, 0.66, _fbm(x * 0.09, y * 0.09, z * 0.09, seed + 5, 3))                                       # deeper here, nearly worn away there
    f, l, g, m = 1 - W.smooth(0, 0.20, fold), 1 - W.smooth(0, 0.09, slant), 1 - W.smooth(0, 0.085, great), 1 - W.smooth(0, 0.11, small)
    c = 1 - W.smooth(0, 0.15, tiny)
    slab = (one - 0.5) * W.smooth(0.03, 0.22, great) * (0.35 + where) + 0.40 * (two - 0.5) * W.smooth(0.03, 0.22, small) * where          # each plate has settled at its own height
    H = k * (0.85 * broad + 0.62 * slab - 0.42 * f - 0.14 * l - (0.12 + 0.30 * where) * g - (0.04 + 0.12 * where) * m - (0.015 + 0.035 * where) * c + 0.055 * grain)
    return H, np.clip(0.75 * f + 0.45 * l + (0.3 + 0.5 * where) * g + 0.35 * where * m + 0.22 * where * c, 0, 1), broad


# ------------------------------------------------------------------ one ring ---
FEATURE = 0.45                     # size of the pattern of the hide, in units: small, on something this large


def cut(along, edge=5):
    """Along the cut of a ring: over its back, round its thick edge, and back underneath. How far along, how far under, how far past the edge."""
    turn = np.linspace(0, np.pi, edge + 1)[1:]
    return (np.concatenate([np.linspace(0, 1, along) ** 0.9, np.ones(edge), [0.62]]), np.concatenate([np.zeros(along), (1 - np.cos(turn)) / 2, [1.0]]),
            np.concatenate([np.zeros(along), np.sin(turn) * 0.55, [0.0]]))


def ring(i, s0, long, proud, a, along, turns=1):
    """A collar of hide as hard as stone: its root under the collar in front, its thick free edge standing over the next one, split and
    broken here and there. Returns s, angle, radius and the marks, on a grid (along, around).
    along: how many points along its back, or its `cut`. turns: the same pattern comes back so many times round the body."""
    r0 = float(W.radius(s0 + long / 2))
    g = np.random.default_rng(100 + i)
    k = FEATURE * (0.35 + 0.65 * r0 / W.RADIUS)
    t, under, past = cut(along) if np.isscalar(along) else along
    T, A = np.meshgrid(t, np.asarray(a) * turns, indexing="ij")
    whole, r0 = r0, r0 / turns                                                     # a smaller cylinder, gone round `turns` times: the pattern keeps its size
    U = np.broadcast_to(under[:, None], T.shape)
    # splits: they start at the free edge and die out on the way to the root, one goes right through now and then
    n = max(3 if turns > 1 else 6, int(round(g.uniform(9, 17) * (0.4 + 0.6 * whole / W.RADIUS) / turns)))
    w = g.uniform(0.3, 1.8, n)
    marks = np.concatenate([[0], np.cumsum(w / w.sum())]) * TAU
    x, y, z = _round(A, r0, T * long, 4.0 * k)
    wander = (_fbm(x, y, z, 300 + i, 4) - 0.5) * 4.0 / r0 * k
    p, q, wide = _periodic(A + wander + g.uniform(0, TAU), marks)
    start, gap = np.where(g.random(n) < 0.22, -0.4, g.uniform(0.2, 0.92, n)), g.uniform(0.10, 0.50, n) * k
    near = np.where(q < 0.5, p, (p + 1) % n)                                       # the split closest to this point
    side = np.minimum(q, 1 - q) * wide * r0
    runs = W.smooth(0.0, 1.0, (T - start[near]) / np.maximum(1.02 - start[near], 0.1))
    split = runs ** 0.5 * (1 - W.smooth(0.30, 1.0, side / (gap[near] * runs + 0.02 * k)))
    # the free edge: it waves, pieces have broken off, the sand has worn it round
    x, y, z = _round(A, r0, i * 9.0, k)
    wave = _fbm(x * 0.07, y * 0.07, z, 500 + i, 3) - 0.5
    bite = W.smooth(0.57, 0.63, _fbm(x * 0.20, y * 0.20, z, 520 + i, 5))
    worn = _fbm(x * 0.7, y * 0.7, z, 540 + i, 4) - 0.5
    end = 1.16 + 0.30 * wave - 0.24 * bite + 0.025 * worn - 0.10 * split
    old = W.smooth(0.10, 0.95, T)
    thick = k * (1.1 + 0.8 * wave) * (0.55 + 0.45 * proud) * (1 - 0.35 * bite)
    S = s0 + long * (T * (end + 0.13) - 0.13) + past[:, None] * thick
    fine, hollow, broad = skin(A, r0, S, k, 700)
    dome = np.sin(np.pi * np.clip(0.04 + 0.70 * T, 0, 1)) ** 0.7
    H = k * (-1.1 + proud * (2.1 * dome + 0.55 * T)) + 0.25 * long * proud * (T - 0.4) * 0.5
    H = H + fine * (0.55 + 0.45 * old) + k * (g.uniform(-0.30, 0.30, n)[p] * old * W.smooth(0.0, 2.2 * k, side) - 1.1 * split * (0.25 + 0.75 * old))
    R = np.maximum(W.radius(np.clip(S, 0, W.LENGTH)), 0.15) + H - U * thick * 1.25
    hollow = np.clip(hollow * (1 - U) + 0.9 * split + 0.85 * U + 0.6 * (1 - W.smooth(0.0, 0.28, T)), 0, 1)
    return S, A / turns, R, dict(hollow=hollow, flesh=np.zeros_like(R), deep=np.zeros_like(R), tone=np.clip(0.5 + 0.30 * (g.random(n)[p] - 0.5) * W.smooth(0, 1.2 * k, side) + 0.9 * broad + 0.35 * (g.random() - 0.5), 0, 1))


def core(around, step=0.8):
    """The soft body under the rings, seen in the gaps."""
    s = np.arange(W.NECK - 6, W.LENGTH, step)
    S, A = np.meshgrid(s, np.linspace(0, TAU, around, endpoint=False), indexing="ij")
    R = W.radius(S) * 0.965
    x, y, z = _round(A, R, S, 1.0)
    pleat = _fbm(x * 0.35, y * 0.35, z * 2.2, 40, 3) - 0.5
    return S, A, R + 0.3 * pleat - 0.45, dict(hollow=np.full_like(R, 0.8), flesh=np.ones_like(R), deep=np.zeros_like(R), tone=0.5 + pleat)


# ------------------------------------------------------------------ the head ---
def head(gape, around, along):
    """From the neck, over the lips, down the throat. around, along: how many points, or the angles and the places down the cut themselves."""
    u = np.concatenate([np.linspace(0, W.RIM, int(along * 0.45), endpoint=False), W.RIM + (1 - W.RIM) * np.linspace(0, 1, along - int(along * 0.45)) ** 1.25]) if np.isscalar(along) else along
    U, A = np.meshgrid(u, np.linspace(0, TAU, around, endpoint=False) if np.isscalar(around) else around, indexing="ij")
    ahead, r, wide = W.lips(u, gape)
    d = np.gradient(np.stack([ahead, r], 1), axis=0)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    n = np.stack([-d[:, 1], d[:, 0]], 1)                                      # away from the flesh: outside at the neck, into the mouth in the throat
    marks = W.creases()
    out = 1 - W.smooth(W.RIM - 0.015, W.RIM + 0.055, U)                      # 1 outside, 0 within
    x, y, z = _round(A, 20.0, U * 60, 6.0)
    p, q, w = _periodic(A + (_fbm(x, y, z, 60, 4) - 0.5) * 0.10, marks)
    side = np.minimum(q, 1 - q) * w * np.maximum(r, 5.0)[:, None]
    # the folds that close the mouth: round backs, sharp valleys
    depth = W.folding(r, wide)[:, None]
    valley = 1 - np.sqrt(np.clip(1 - (2 * np.abs(q - 0.5)) ** 2.6, 0, 1))
    g = np.random.default_rng(31)
    lift, shade, reach = g.uniform(-0.35, 0.55, W.FOLDS)[p], g.random(W.FOLDS)[p], g.uniform(-1.0, 1.0, W.FOLDS)[p]
    fine, hollow, broad = skin(A, 20.0, U * 62, 1.4 * FEATURE, 760)
    # scutes outside: each a pile of two or three slates, the front one the oldest, its tip hooked over the lip
    order = U / W.RIM * 3.4 + g.random(W.FOLDS)[p] * 0.9 + 0.5 * broad
    f = np.mod(order, 1.0)
    slate = 0.75 * f ** 1.5 - 0.30
    ledge = 1 - W.smooth(0.0, 0.10, f)
    tongue = 0.5 * w * np.maximum(r, 5.0)[:, None] * (0.50 + 0.25 * shade) * W.smooth(W.RIM - 0.17, W.RIM + 0.035, U) ** 2          # they narrow to a blunt tip
    plate = W.smooth(0.05, 0.8, side - tongue) * W.smooth(0.0, 0.05, U)
    rim = np.exp(-((U - W.RIM + 0.015) / 0.055) ** 2)
    H = out * (plate * (0.95 + 0.7 * lift + slate) + fine)
    # within: gums that swell between the teeth, then muscle in hoops
    hoops = 0.5 + 0.5 * np.cos(TAU * np.broadcast_to(ahead[:, None], U.shape) / 2.6 + 3 * broad)
    H = H + (1 - out) * (0.6 * hoops * W.smooth(W.RIM, 0.6, U) + 0.7 * fine) + rim * (0.7 + 1.3 * reach + 0.9 * broad) * W.smooth(0.0, 1.0, side - tongue)
    H = H + (1 - out) * gums(U, A)
    Z = ahead[:, None] + n[:, :1] * H
    R = np.maximum(r[:, None] + n[:, 1:] * H - depth * valley, 0.12)
    hollow = np.clip(0.85 * valley * np.minimum(depth / 1.5, 1) + hollow * (0.4 + 0.6 * out) + 0.6 * ledge * out * plate + (1 - out) * (0.15 + 0.5 * (1 - hoops)) + out * (1 - plate) * 0.6, 0, 1)
    return -Z, A, R, dict(hollow=hollow, flesh=1 - out * plate, deep=W.smooth(0.62, 0.97, U), tone=np.clip(0.5 + 0.35 * (shade - 0.5) + 0.9 * broad, 0, 1))


# ----------------------------------------------------------------- the teeth ---
def blade(sides=14, high=20):
    """A crystal tooth, one unit long: a curved blade with two edges, as the knives they make from it. high: how many points along it, or where they are."""
    t = np.linspace(0, 1, high) ** 0.9 if np.isscalar(high) else np.asarray(high, float)
    high = len(t)
    a = np.linspace(0, TAU, sides, endpoint=False)
    w = 0.100 * (1 - t ** 1.6) ** 0.80 * (1 + 0.45 * np.exp(-t * 9)) + 0.0012        # half width
    e = w * (0.66 - 0.24 * t)                                                       # half thickness
    x = np.sign(np.cos(a)) * np.abs(np.cos(a)) ** 0.9
    y = np.sign(np.sin(a)) * np.abs(np.sin(a)) ** 1.35                               # two sides that meet in an edge
    bend = 0.30 * t ** 2
    v = np.stack([w[:, None] * x, e[:, None] * y + bend[:, None], np.broadcast_to((t - 0.10 * t ** 3)[:, None], (high, sides))], -1).reshape(-1, 3)
    return v, grid(high, sides)


# where down the throat, how many to a fold, how long (units)
ROWS = [(0.452, 2, 8.4), (0.470, 3, 6.4), (0.488, 4, 5.4), (0.507, 3, 5.4), (0.527, 4, 4.6), (0.548, 3, 4.6), (0.570, 4, 4.0), (0.593, 3, 3.9), (0.617, 4, 3.4),
        (0.642, 3, 3.3), (0.668, 4, 2.9), (0.695, 3, 2.8), (0.723, 3, 2.6), (0.752, 3, 2.4), (0.782, 3, 2.2), (0.813, 2, 2.1), (0.845, 2, 2.0), (0.880, 2, 1.9)]


def planted(seed=9):
    """Where every tooth stands, whatever the mouth does: down the throat, round it, in which fold, how long, how it is turned, where it broke."""
    g, marks, out = np.random.default_rng(seed), W.creases(), []
    for row, (u, many, long) in enumerate(ROWS):
        k = np.repeat(np.arange(W.FOLDS), many)
        q = np.clip((np.tile(np.arange(many), W.FOLDS) + 0.5 + g.uniform(-0.26, 0.26, len(k))) / many, 0.04, 0.96)
        n = len(k)
        out.append(np.stack([np.clip(u + g.uniform(-0.007, 0.007, n), 0, 1), marks[k] + q * (marks[k + 1] - marks[k]), q, long * g.uniform(0.58, 1.22, n),
                             g.uniform(-0.4, 0.4, n), np.where(g.random(n) < 0.07, g.uniform(0.35, 0.75, n), 2.0), g.uniform(-0.12, 0.12, n), g.random(n)], 1)[g.random(n) > 0.03])
    return np.concatenate(out)


def gums(U, A):
    """How the flesh swells round the foot of each tooth. U, A: a grid down the throat and round it."""
    from scipy.spatial import cKDTree
    u = np.linspace(0, 1, 2000)
    z, r, _ = W.lips(u, 1.0)
    d = np.concatenate([[0], np.cumsum(np.hypot(np.diff(z), np.diff(r)))])
    p = planted()
    R, D = np.interp(p[:, 0], u, r), np.interp(p[:, 0], u, d)
    around = float(np.median(R))                                                # one scale round the throat: enough for the flesh between neighbours
    foot = np.stack([p[:, 1] * around, D * around / R], 1)
    tree = cKDTree(np.concatenate([foot + (s * TAU * around, 0) for s in (-1, 0, 1)]))
    own = np.tile(p[:, 3] * around / R, 3)
    rr = np.interp(U, u, r)
    far, which = tree.query(np.stack([(A * around).ravel(), (np.interp(U, u, d) * around / rr).ravel()], 1), workers=-1)
    size = own[which]
    out = 0.13 * size * np.exp(-(np.maximum(far - 0.13 * size, 0) / (0.12 * size)) ** 2) * rr.ravel() / around
    return out.reshape(U.shape) * W.smooth(0.415, 0.450, U)


def teeth(spine, gape, shape=None, which=None):
    """All the crystal of the mouth. Returns points, faces, and marks: how far up its tooth a point is, its place on it, and a number of its own.
    shape: another blade than the full one. which: only these teeth."""
    shape, f = shape or blade()
    p = planted()
    p = p if which is None else p[which]
    uu, a, q, long, twist, broken, tilt, own = p.T
    z0, r0, wide = W.lips(uu, gape)
    z1, r1, _ = W.lips(uu + 0.004, gape)
    d = np.stack([z1 - z0, r1 - r0], 1)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    inward = np.stack([-d[:, 1], d[:, 0]], 1)                                  # out of the flesh, into the mouth
    stand = 0.25 + 0.75 * W.smooth(0.1, 0.85, gape)
    lean = inward * stand + d * (0.35 + 0.75 * (1 - stand) + tilt[:, None])        # leaning down the throat
    lean /= np.linalg.norm(lean, axis=1, keepdims=True)
    valley = 1 - np.sqrt(np.clip(1 - (2 * np.abs(q - 0.5)) ** 2.6, 0, 1))
    r = np.maximum(r0 - W.folding(r0, wide) * valley, 0.2)
    P, T, N, B = spine.at(-z0)
    radial = np.cos(a)[:, None] * N + np.sin(a)[:, None] * B
    root = P + r[:, None] * radial
    z_ = -T * lean[:, :1] + radial * lean[:, 1:]                                    # the tooth's own axes: along it, towards the throat, across
    y_ = -T * d[:, :1] + radial * d[:, 1:]
    y_ = y_ - z_ * (z_ * y_).sum(1, keepdims=True)
    y_ /= np.linalg.norm(y_, axis=1, keepdims=True)
    x_ = np.cross(y_, z_)
    size = long * (0.55 + 0.45 * stand)
    c, s = np.cos(twist)[:, None], np.sin(twist)[:, None]
    x_, y_ = x_ * c + y_ * s, y_ * c - x_ * s
    root = root - z_ * (0.07 * size)[:, None]
    own_shape = np.broadcast_to(shape, (len(p), *shape.shape)).copy()
    g = np.random.default_rng(77)
    cut = broken[:, None] + 0.35 * own_shape[..., 0] * g.uniform(-1, 1, (len(p), 1)) + g.uniform(-0.012, 0.012, own_shape.shape[:2])       # where it snapped: a slanting, uneven face
    own_shape[..., 2] = np.minimum(own_shape[..., 2], cut)
    v = root[:, None] + size[:, None, None] * (own_shape[..., :1] * x_[:, None] + own_shape[..., 1:2] * y_[:, None] + own_shape[..., 2:] * z_[:, None])
    F = (f[None] + (np.arange(len(p)) * len(shape))[:, None, None]).reshape(-1, 4)
    rest = own_shape * size[:, None, None] / stand ** 0 + (own * 97)[:, None, None]
    return v.reshape(-1, 3), F, dict(up=own_shape[..., 2].ravel(), rest=rest.reshape(-1, 3), own=np.repeat(own, len(shape)))


# -------------------------------------------------------------------- meshes ---
def grid(rows, cols):
    i = np.arange(rows - 1)[:, None] * cols + np.arange(cols)[None]
    j = np.arange(rows - 1)[:, None] * cols + (np.arange(cols)[None] + 1) % cols
    return np.stack([i, i + cols, j + cols, j], -1).reshape(-1, 4)


def mesh(name, V, F, mat=None, collection=None, **marks):
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(V))
    me.vertices.foreach_set("co", V.astype(np.float32).ravel())
    me.loops.add(F.size)
    me.loops.foreach_set("vertex_index", F.astype(np.int32).ravel())
    me.polygons.add(len(F))
    me.polygons.foreach_set("loop_start", np.arange(0, F.size, F.shape[1], dtype=np.int32))
    me.update()
    me.shade_smooth()
    for k, v in marks.items():
        v = np.asarray(v, np.float32)
        me.attributes.new(k, "FLOAT_VECTOR" if v.ndim == 2 else "FLOAT", "POINT").data.foreach_set("vector" if v.ndim == 2 else "value", v.ravel())
    if mat:
        me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    (collection or bpy.context.scene.collection).objects.link(ob)
    return ob


def _angles(spine, s, r, eye, pixel, coarse, fine=0.010):
    """Angles round a ring, as close to each other as the picture can show from `eye`, few on the side it does not see.
    Also the finest step met, for the points along."""
    q = np.linspace(0, TAU, 720, endpoint=False)
    p, _, n, b = spine.at(np.full(len(q), s))
    out = np.cos(q)[:, None] * n + np.sin(q)[:, None] * b
    to = eye - (p + r * out)
    d = np.linalg.norm(to, axis=1)
    step = np.clip(1.15 * pixel * d, fine, coarse)
    step = np.where((to * out).sum(1) / d < -0.30, np.maximum(step * 4, 0.6 * coarse), step)
    c = np.concatenate([[0], np.cumsum(r * TAU / len(q) / step)])
    return np.interp(np.arange(int(c[-1])) * c[-1] / int(c[-1]), c, np.linspace(0, TAU, len(q) + 1)), float(step.min())


def build(spine, gape=1.0, eye=None, pixel=0.0008, skin=None, crystal=None, collection=None, move=lambda v: v, deepest=-25.0, coarse=0.10):
    """The whole animal along this line, without what lies deeper than `deepest`, as fine as a picture taken from `eye` can show
    (pixel: the angle of one of its pixels). Without an eye: a point every metre."""
    V, F, M, rest, n = [], [], [], [], 0
    eye = np.array([0, 0, 1e5]) if eye is None else np.asarray(eye, float)
    seen = [(i, *q) for i, q in enumerate(W.rings()) if spine.at(q[0])[0][2] > deepest]
    last = seen[-1][1] + 2
    S, A, R, m = core(384)
    keep = S[:, 0] < last
    pieces = [(S[keep], A[keep], R[keep], {k: v[keep] for k, v in m.items()})]
    near = max(np.linalg.norm(eye - spine.at(-5.0)[0]) - 28, 2.0)
    step = float(np.clip(1.15 * pixel * near, 0.03, 0.10))
    pieces.append(head(gape, int(157 / step), int(40 / step)))
    for i, s, l, h in seen:
        a, step = _angles(spine, s + l / 2, float(W.radius(s)), eye, pixel, coarse)
        pieces.append(ring(i, s, l, h, a, max(8, int(l / (2.0 * step)))))
    for S, A, R, m in pieces:
        V.append(move(spine.place(S, A, R).reshape(-1, 3)))
        F.append(grid(*S.shape) + n)
        M.append(m)
        rest.append(np.stack([R * np.cos(A), R * np.sin(A), S], -1).reshape(-1, 3).astype(np.float32))
        n += S.size
    marks = {k: np.concatenate([np.asarray(m[k], np.float32).ravel() for m in M]) for k in M[0]}
    body = mesh("Worm_Body", np.concatenate(V), np.concatenate(F), skin, collection, rest=np.concatenate(rest), **marks)
    v, f, m = teeth(spine, gape)
    bite = mesh("Worm_Teeth", move(v), f, crystal, collection, **m)
    bite.data.set_sharp_from_angle(angle=0.75)
    print("worm: %d rings, %d points, %d teeth" % (len(pieces) - 2, n + len(v), len(v) // len(blade()[0])), flush=True)
    return body, bite
