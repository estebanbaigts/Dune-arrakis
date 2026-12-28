"""What the martinet is made with: curved skins, plates let into them, feathers of steel, scales, limbs. Everything is a grid of points,
so that light runs along a surface without a break and every edge is rounded.

Metres, Blender's axes: the nose towards -y, its left +x, z up."""
from __future__ import annotations

import math

import bpy
import numpy as np
from scipy.interpolate import PchipInterpolator


def unit(a, axis=-1):
    a = np.asarray(a, float)
    return a / np.maximum(np.linalg.norm(a, axis=axis, keepdims=True), 1e-12)


def grid(nu, nv, around=False):
    """Quads of a grid of points; around: the second way closes on itself."""
    i, j = np.meshgrid(np.arange(nu - 1), np.arange(nv if around else nv - 1), indexing="ij")
    k = (j + 1) % nv
    return np.stack([i * nv + j, (i + 1) * nv + j, (i + 1) * nv + k, i * nv + k], -1).reshape(-1, 4)


def spread(n, e=0.03):
    """0..1 with a close neighbour at both ends, so that a rounded edge does not bend the light in the middle."""
    return np.r_[0.0, e, np.linspace(e, 1 - e, max(n, 2))[1:-1], 1 - e, 1.0]


class Stock:
    """Everything drawn so far, by moving part and by matter."""

    def __init__(self):
        self.heaps, self.rng = {}, np.random.default_rng(5)

    def add(self, part, stuff, V, F, uv=None, tone=None):
        V = np.asarray(V, float).reshape(-1, 3)
        uv = np.zeros((len(V), 3)) if uv is None else np.asarray(uv, float).reshape(-1, 3)
        tone = self.rng.random() if tone is None else tone
        self.heaps.setdefault((part, stuff), []).append((V, np.asarray(F, np.int64), uv, np.full(len(V), tone)))

    def take(self, other, mirror=False, rename=None, M=None):
        """Everything of another stock: mirrored (x), renamed, moved."""
        for (part, stuff), heap in other.heaps.items():
            for V, F, uv, tone in heap:
                if M is not None:
                    V = V @ np.asarray(M)[:3, :3].T + np.asarray(M)[:3, 3]
                if mirror:
                    V, F = V * (-1, 1, 1), F[:, ::-1]
                self.heaps.setdefault((rename(part) if rename else part, stuff), []).append((V, F, uv, tone))

    def objects(self, collection, mats, parent=None):
        out = {}
        for part in dict.fromkeys(p for p, _ in self.heaps):
            keys = [k for k in self.heaps if k[0] == part]
            V, F, U, T, m, n = [], [], [], [], [], 0
            for i, k in enumerate(keys):
                for v, f, uv, tone in self.heaps[k]:
                    V.append(v), F.append(f + n), U.append(uv), T.append(tone), m.append(np.full(len(f), i))
                    n += len(v)
            V, F, U, T, m = map(np.concatenate, (V, F, U, T, m))
            me = bpy.data.meshes.new(part)
            me.vertices.add(len(V))
            me.vertices.foreach_set("co", V.astype(np.float32).ravel())
            me.loops.add(F.size)
            me.loops.foreach_set("vertex_index", F.astype(np.int32).ravel())
            me.polygons.add(len(F))
            me.polygons.foreach_set("loop_start", np.arange(0, F.size, 4, dtype=np.int32))
            for k in keys:
                me.materials.append(mats[k[1]])
            me.polygons.foreach_set("material_index", m.astype(np.int32))
            me.polygons.foreach_set("use_smooth", np.ones(len(F), bool))
            me.update(calc_edges=True)
            me.set_sharp_from_angle(angle=math.radians(40))
            me.attributes.new("piece", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", U.astype(np.float32).ravel())
            me.attributes.new("tone", "FLOAT", "POINT").data.foreach_set("value", T.astype(np.float32))
            me.attributes.new("rest", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", V.astype(np.float32).ravel())
            ob = bpy.data.objects.new(part, me)
            ob.parent = parent
            collection.objects.link(ob)
            out[part] = ob
        return out


# -------------------------------------------------------------------- skins ---
class Skin:
    """A surface given by a function of (u, v), arrays; metres."""

    def __init__(self, at, inside):
        self.at, self.inside = at, inside                                              # inside(u): a point the surface turns its back to

    def frame(self, u, v, e=2e-3):
        P = self.at(u, v)
        a, b = self.at(u + e, v) - self.at(u - e, v), self.at(u, v + e) - self.at(u, v - e)
        n = unit(np.cross(a, b))
        n *= np.where(((P - self.inside(u)) * n).sum(-1, keepdims=True) < 0, -1.0, 1.0)
        return P, n, a / (2 * e), b / (2 * e)


def curve(table):
    """{station: value} -> a smooth function."""
    x = sorted(table)
    f = PchipInterpolator(x, [table[k] for k in x])
    return lambda s: f(np.clip(s, x[0], x[-1]))


def egg(path, a, b, power=2.3, tilt=None, up=(0, 0, 1), low=1.0):
    """A long rounded body round a path(u), half as wide as a(u), as high as b(u); v goes round, 0 on top, 1 below, 2 on top again."""
    def basis(u):
        t = unit(path(u + 2e-3) - path(u - 2e-3))
        w = np.broadcast_to(np.asarray(up, float), t.shape)
        x = unit(np.cross(t, w))
        return x, np.cross(x, t)

    def at(u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        x, y = basis(u)
        c, s = np.cos(math.pi * v), np.sin(math.pi * v)
        p = 2.0 / power
        cx, cy = np.sign(s) * np.abs(s) ** p, np.sign(c) * np.abs(c) ** p
        cy = np.where(cy < 0, cy * low, cy)
        return path(u) + x * (cx * a(u))[..., None] + y * (cy * b(u))[..., None]
    return Skin(at, path)


# ------------------------------------------------------------------- plates ---
def plate(st, part, stuff, P, N, thick=0.02, bevel=0.005, back=False, uv=None, tone=None):
    """A grid of points made into a plate: its border falls in a rounded edge."""
    na, nb = P.shape[:2]
    loop = np.r_[np.arange(nb), np.arange(1, na) * nb + nb - 1, (na - 1) * nb + np.arange(nb - 2, -1, -1), np.arange(na - 2, 0, -1) * nb]
    p, n = P.reshape(-1, 3), N.reshape(-1, 3)
    out = np.zeros_like(P)
    out[0] += unit(P[0] - P[1])
    out[-1] += unit(P[-1] - P[-2])
    out[:, 0] += unit(P[:, 0] - P[:, 1])
    out[:, -1] += unit(P[:, -1] - P[:, -2])
    o = out.reshape(-1, 3)[loop]
    L, NL = p[loop], n[loop]
    o = unit(o - (o * NL).sum(-1, keepdims=True) * NL)
    rings = [L + o * bevel * math.sin(a) - NL * bevel * (1 - math.cos(a)) for a in (math.pi / 6, math.pi / 3, math.pi / 2)]
    if back:
        rings += [L + o * bevel - NL * (thick - bevel), L + o * bevel * 0.5 - NL * (thick - bevel * 0.13), L - NL * thick]
    else:
        rings += [L + o * bevel - NL * thick]
    m, V, F = len(loop), [p], [grid(na, nb)]
    k = np.arange(m)
    j = (k + 1) % m
    before, base = loop, na * nb
    for r in rings:
        now = base + k
        F.append(np.stack([before[k], before[j], now[j], now[k]], -1))
        V.append(r)
        before, base = now, base + m
    if back:
        V.append(p - n * thick)
        F.append(grid(na, nb)[:, ::-1] + base)
        F.append(np.stack([before[k], before[j], base + loop[j], base + loop[k]], -1))
    V, F = np.concatenate(V), np.concatenate(F)
    q = grid(na, nb)[len(grid(na, nb)) // 2]
    turned = np.cross(V[q[1]] - V[q[0]], V[q[3]] - V[q[0]]) @ n[q[0]] < 0
    if turned:                                                                         # the grid runs the other way round
        F = F[:, ::-1]
    # the ring faces were wound for one way of going round only
    fc = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    side = slice((na - 1) * (nb - 1), (na - 1) * (nb - 1) + m)
    if (fc[side] * o).sum(-1).mean() < 0:
        w = np.ones(len(F), bool)
        w[: (na - 1) * (nb - 1)] = False
        if back:
            w[(na - 1) * (nb - 1) + m * len(rings): (na - 1) * (nb - 1) * 2 + m * len(rings)] = False
        F = np.where(w[:, None], F[:, ::-1], F)
    if uv is None:
        U = np.zeros((na * nb, 3))
    else:
        U = uv.reshape(-1, 3)
    U = np.concatenate([U] + [U[loop]] * len(rings) + ([U] if back else []))
    st.add(part, stuff, V, F, U, tone)


def cell(skin, u0, u1, v0, v1, gap=0.006, rake0=0.0, rake1=0.0, step=0.16, lift=0.0):
    """A piece of a skin between two frames (stations u0, u1, raked) and two strakes (functions of u): its points, normals, and where they are."""
    f0 = v0 if callable(v0) else (lambda s: np.full(np.shape(s), float(v0)))
    f1 = v1 if callable(v1) else (lambda s: np.full(np.shape(s), float(v1)))

    def put(a, t):
        s = (u0 + rake0 * (t - 0.5)) * (1 - a) + (u1 + rake1 * (t - 0.5)) * a
        return s, f0(s) * (1 - t) + f1(s) * t
    A, T = np.meshgrid(np.linspace(0, 1, 9), np.linspace(0, 1, 9), indexing="ij")
    Q = skin.at(*put(A, T))
    lu = np.linalg.norm(np.diff(Q, axis=0), axis=-1).sum(0)
    lv = np.linalg.norm(np.diff(Q, axis=1), axis=-1).sum(1)
    na, nb = int(max(lu.max() / step, 2)) + 1, int(max(lv.max() / (step * 0.6), 3)) + 1
    a, t = np.meshgrid(spread(na, 0.02), spread(nb, 0.03), indexing="ij")
    wu = np.interp(t, np.linspace(0, 1, 9), lu)
    wv = np.interp(a, np.linspace(0, 1, 9), lv)
    ga, gt = np.minimum(gap / np.maximum(wu, 1e-3), 0.3), np.minimum(gap / np.maximum(wv, 1e-3), 0.3)
    a, t = ga + a * (1 - 2 * ga), gt + t * (1 - 2 * gt)
    s, v = put(a, t)
    P, N, _, _ = skin.frame(s, v)
    U = np.stack([a * wu, (t - 0.5) * wv, np.zeros_like(a)], -1)
    return P + N * lift, N, U


def bolts(st, part, P, N, r=0.007, stuff="steel", sides=10):
    """Fasteners: a low head with a hollow in the middle."""
    P, N = np.asarray(P, float).reshape(-1, 3), unit(np.asarray(N, float).reshape(-1, 3))
    if not len(P):
        return
    x = unit(np.cross(N, np.where(np.abs(N[:, 2:]) < 0.9, (0.0, 0, 1), (1.0, 0, 0))))
    y = np.cross(N, x)
    a = np.arange(sides) * math.tau / sides
    prof = ((1.0, -0.2), (1.0, 0.22), (0.86, 0.38), (0.46, 0.40), (0.40, 0.10), (0.02, 0.08))
    V = np.stack([P[:, None] + r * (k * (np.cos(a)[None, :, None] * x[:, None] + np.sin(a)[None, :, None] * y[:, None]) + h * N[:, None]) for k, h in prof], 1)
    f = grid(len(prof), sides, True)
    F = (f[None] + (np.arange(len(P)) * len(prof) * sides)[:, None, None]).reshape(-1, 4)
    st.add(part, stuff, V.reshape(-1, 3), F)


def row(P, N, every, inset=0.03):
    """Places along the border of a plate, a little inside."""
    out, nor = [], []
    for line, near, nl in ((P[0], P[2], N[0]), (P[-1], P[-3], N[-1]), (P[:, 0], P[:, 2], N[:, 0]), (P[:, -1], P[:, -3], N[:, -1])):
        q = line + unit(near - line) * inset
        d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
        n = int((d[-1] - 2 * inset) / every)
        if n < 1:
            continue
        t = np.linspace(inset, d[-1] - inset, n + 1)
        out.append(np.stack([np.interp(t, d, q[:, k]) for k in range(3)], -1))
        nor.append(np.stack([np.interp(t, d, nl[:, k]) for k in range(3)], -1))
    return (np.concatenate(out), np.concatenate(nor)) if out else (np.zeros((0, 3)), np.zeros((0, 3)))


# ----------------------------------------------------------- tubes, turned things ---
def tube(st, part, stuff, path, r, sides=14, flat=1.0, up=(0, 0, 1), tone=None, twist=0.0, ends=True):
    """Along a line of points; r: one radius or one for each; flat: height over width; the ends are rounded."""
    X = np.asarray(path, float)
    r = np.broadcast_to(np.asarray(r, float), len(X)).copy()
    if ends:
        t0, t1 = unit(X[0] - X[1]), unit(X[-1] - X[-2])
        X = np.r_[[X[0] + t0 * r[0] * 0.5], [X[0] + t0 * r[0] * 0.35], X, [X[-1] + t1 * r[-1] * 0.35], [X[-1] + t1 * r[-1] * 0.5]]
        r = np.r_[r[0] * 0.05, r[0] * 0.75, r, r[-1] * 0.75, r[-1] * 0.05]
    T = unit(np.gradient(X, axis=0))
    u = np.asarray(up, float)
    B = np.zeros_like(X)
    for i, t in enumerate(T):
        w = u - t * (u @ t)
        if np.linalg.norm(w) < 1e-3:
            w = np.cross(t, (1.0, 0.3, 0.1))
        u = B[i] = unit(w)
    S = np.cross(T, B)
    a = np.arange(sides) * math.tau / sides + twist
    V = X[:, None] + r[:, None, None] * (np.cos(a)[None, :, None] * S[:, None] + flat * np.sin(a)[None, :, None] * B[:, None])
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(X, axis=0), axis=1))]
    uv = np.stack(np.broadcast_arrays(d[:, None], (a * r.mean())[None], 0.0), -1)
    st.add(part, stuff, V, grid(len(X), sides, True), uv, tone)


def bend(points, n=40):
    """A smooth line through a few points."""
    P = np.asarray(points, float)
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    if len(P) == 2:
        return P[0] + np.linspace(0, 1, n)[:, None] * (P[1] - P[0])
    from scipy.interpolate import CubicSpline
    return CubicSpline(d, P)(np.linspace(0, d[-1], n))


def hose(st, part, points, r, stuff="rubber", ribs=None, n=None):
    """A hose; ribs: length of one ring of its braid. With n points, as many rings as they allow, however far it is pulled."""
    X = bend(points, 200)
    long = np.linalg.norm(np.diff(X, axis=0), axis=1).sum()
    n = n or max(int(long / (ribs / 6 if ribs else 0.03)), 12)
    X = bend(points, n)
    d = np.linspace(0, long, n)
    ribs = 6 * long / n if ribs else None
    rr = r * (1 - 0.13 * (0.5 + 0.5 * np.cos(math.tau * d / ribs)) ** 2) if ribs else r
    tube(st, part, stuff, X, rr, 12)


def turned(st, part, stuff, at, axis, profile, sides=48, tone=None, x=None):
    """(radius, height) turned round an axis through `at`; x: where its first line lies, so that it does not spin on itself when the piece moves."""
    ax = unit(axis)
    x = unit(np.cross(ax, (0.0, 0.0, 1.0) if abs(ax[2]) < 0.9 else (1.0, 0.0, 0.0))) if x is None else unit(x - ax * (np.asarray(x, float) @ ax))
    y = np.cross(ax, x)
    # every corner is rounded a little
    pr = []
    q = [np.array(p, float) for p in profile]
    for i, p in enumerate(q):
        if 0 < i < len(q) - 1:
            a, b = q[i - 1] - p, q[i + 1] - p
            e = min(0.25 * np.linalg.norm(a), 0.25 * np.linalg.norm(b), 0.008)
            pr += [p + unit(a) * e, p + (unit(a) + unit(b)) * e * 0.3, p + unit(b) * e]
        else:
            pr.append(p)
    pr = np.array(pr)
    a = np.arange(sides) * math.tau / sides
    V = np.asarray(at, float) + pr[:, None, :1] * (np.cos(a)[None, :, None] * x + np.sin(a)[None, :, None] * y) + pr[:, None, 1:] * ax
    F = grid(len(pr), sides, True)
    st.add(part, stuff, V, F, np.stack(np.broadcast_arrays(pr[:, 1:], a[None] * pr[:, :1], 0.0), -1), tone)


def ram(st, part, a, b, r, share=0.55, body=None, up=None):
    """A hydraulic ram from a to b: body, polished rod, eyes, collars. body: its length, when the rod slides; up: across its pins."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    d, L = unit(b - a), np.linalg.norm(b - a)
    k = body or L * share
    turned(st, part, "mech", a, d, [(0.0, r * 0.2), (r * 0.7, r * 0.2), (r * 0.8, r * 1.2), (r, r * 1.6), (r, k * 0.42), (r * 1.14, k * 0.42 + r * 0.1), (r * 1.14, k * 0.42 + r * 0.7), (r, k * 0.42 + r * 0.8),
                                  (r, k - r * 1.4), (r * 1.2, k - r * 1.2), (r * 1.2, k - r * 0.3), (r * 0.8, k), (0.0, k)], 24, x=up)
    turned(st, part, "chrome", a, d, [(0.0, k * 0.9), (r * 0.52, k * 0.9), (r * 0.52, L - r), (0.0, L - r)], 20, x=up)
    side = unit(np.cross(d, up if up is not None else (0.0, 0.0, 1.0) if abs(d[2]) < 0.9 else (1.0, 0.0, 0.0)))
    for p in (a, b):
        turned(st, part, "steel", p - side * r * 0.9, side, [(0.0, 0.0), (r * 1.1, 0.0), (r * 1.1, r * 1.8), (0.0, r * 1.8)], 20, x=None if up is None else d)
        turned(st, part, "mech", p - side * r * 1.15, side, [(0.0, 0.0), (r * 0.55, 0.0), (r * 0.55, r * 2.3), (0.0, r * 2.3)], 8, x=None if up is None else d)


# ---------------------------------------------------------- feathers and scales ---
def feather(st, part, root, way, up, long, wide, curve=0.0, lift=0.0, roll=0.0, stuff="blade", blunt=0.0, thick=0.022, cuts=0, lead=0.26, rachis=True, tone=None, hollow=0.05, n=64):
    """A blade shaped like a feather. way: where it points; up: the side one sees; curve: how much its end turns back (radians, towards the
    broad side); lift: how much its end rises (share of its length); lead: share of its width before the quill."""
    root, way = np.asarray(root, float), unit(way)
    up = unit(np.asarray(up, float) - way * (np.asarray(up, float) @ way))
    back = np.cross(up, way)                                                           # towards the broad side
    if roll:
        up, back = up * math.cos(roll) + back * math.sin(roll), back * math.cos(roll) - up * math.sin(roll)
    u = np.linspace(0, 1, n)
    ang = curve * u ** 1.6
    T = np.cos(ang)[:, None] * way + np.sin(ang)[:, None] * back
    X = root + np.concatenate([[np.zeros(3)], np.cumsum((T[1:] + T[:-1]) / 2 * np.diff(u)[:, None] * long, axis=0)]) + up * (lift * long * u ** 2.2)[:, None]
    T = unit(np.gradient(X, axis=0))
    B = unit(np.cross(np.broadcast_to(up, T.shape), T))
    Z = np.cross(T, B)
    grow = np.clip((u - 0.02) / 0.16, 0, 1)
    grow = 0.16 + 0.84 * grow * grow * (3 - 2 * grow)
    tip = lambda p, q: np.clip(1 - u ** p, 0, 1) ** q
    a = wide * lead * grow * (tip(5, 0.8) * (1 - blunt) + tip(9, 0.5) * blunt)
    b = wide * (1 - lead) * grow * (tip(2.6, 0.75) * (1 - blunt) + tip(7, 0.5) * blunt)
    rng = st.rng
    for c in range(cuts):                                                              # where the barbs have parted
        at, deep, w = rng.uniform(0.35, 0.92), rng.uniform(0.10, 0.34), rng.uniform(0.010, 0.022)
        x = (u - at) / w
        b *= 1 - deep * np.where(x < 0, np.clip(1 + x / 2.4, 0, 1), np.clip(1 - x / 0.5, 0, 1))
    w = np.array([-1, -0.965, -0.82, -0.5, -0.2, 0.0, 0.2, 0.5, 0.75, 0.9, 0.975, 1.0])
    W = np.where(w < 0, w[None] * a[:, None], w[None] * b[:, None])
    e = np.abs(w)
    bulge = thick * 0.5 * (1 - e ** 2.2) * (1 - 0.55 * u[:, None]) + 0.0016
    camber = -hollow * wide * (W / wide) ** 2 * 2.2
    top = X[:, None] + B[:, None] * W[..., None] + Z[:, None] * (camber + bulge)[..., None]
    low = X[:, None] + B[:, None] * W[..., None] + Z[:, None] * (camber - bulge)[..., None]
    ring = np.concatenate([top, low[:, ::-1]], 1)
    m = ring.shape[1]
    uv = np.stack(np.broadcast_arrays((u * long)[:, None], np.concatenate([W, W[:, ::-1]], 1), np.r_[e, e[::-1]][None]), -1)
    caps = np.array([[k, k + 1, m - 2 - k, m - 1 - k] for k in range(m // 2 - 1)])
    F = np.concatenate([grid(n, m, True), caps[:, ::-1], caps + (n - 1) * m])
    if np.cross(top[n // 2 + 1, 5] - top[n // 2, 5], top[n // 2, 6] - top[n // 2, 5]) @ Z[n // 2] < 0:
        F = F[:, ::-1]
    st.add(part, stuff, ring, F, uv, tone)
    if rachis:
        r = (0.030 * (1 - u) ** 0.8 + 0.005) * min(wide / 0.5, 1.15)
        k = u < 0.97
        tube(st, part, "steel", (X + Z * (thick * 0.42 * (1 - 0.55 * u))[:, None])[k], r[k], 10, flat=0.62, up=Z[0], tone=0.5)
    return X, T, Z


def scales(st, part, skin, rows, stuff="shell", overlap=1.65, lift=(0.012, 0.045), thick=0.014, keel=0.006, point=0.5, jitter=0.03, skip=None):
    """Rows of overlapping scales on a skin. rows: [(u, [v…], length, half width)], each next one farther down the skin."""
    for u0, vs, long, half in rows:
        for v0 in vs:
            if skip and skip(u0, v0):
                continue
            _, _, du, dv = skin.frame(np.array(u0), np.array(v0))
            su, sv = 1 / np.linalg.norm(du), 1 / np.linalg.norm(dv)
            a, w = np.meshgrid(spread(9, 0.02), np.linspace(-1, 1, 11), indexing="ij")
            shape = (0.80 + 0.20 * np.sin(np.clip(a / 0.45, 0, 1) * math.pi / 2)) * np.clip(1 - np.clip((a - 0.42) / 0.58, 0, 1) ** (1.7 + 1.2 * (1 - point)), 0, 1) ** (0.62)
            shape = np.maximum(shape, 0.035)
            k = 1 + st.rng.uniform(-jitter, jitter)
            tail = a * (1 - 0.10 * w ** 2 * (1 - a))
            P, N, _, _ = skin.frame(u0 + tail * long * k * su, v0 + w * shape * half * sv)
            rise = lift[0] + (lift[1] - lift[0]) * a ** 1.3 + keel * np.exp(-(w * 5.0) ** 2) * (1 - a ** 4) - 0.010 * w ** 2 * half / 0.2
            Q = P + N * rise[..., None]
            U = np.stack([a * long, w * shape * half, np.maximum(np.abs(w) ** 3, a ** 6)], -1)
            nn = unit(np.cross(np.gradient(Q, axis=0), np.gradient(Q, axis=1)))
            nn *= np.sign((nn * N).sum(-1, keepdims=True))
            plate(st, part, stuff, Q, nn, thick, 0.004, uv=U)
