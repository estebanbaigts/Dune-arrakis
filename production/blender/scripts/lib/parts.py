"""The workshop: sheets, plates, turned parts, tubes, hoses, actuators, screws.

Every tool returns a Part: vertices, normals, faces, and per-vertex marks the materials read
(edge: metres to the border of the sheet; tone: shade of the sheet; heat; uv in metres).
Edges are always broken by a small rounded chamfer, as on real machined parts.
"""
from __future__ import annotations

import bpy
import numpy as np
import shapely
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt
from shapely.affinity import affine_transform
from shapely.geometry import LineString, Polygon
from shapely.geometry.polygon import orient

MARKS = ("edge", "tone", "heat")


class Part:
    def __init__(self, v, n, tris=None, quads=None, mat="paint", uv=None, **marks):
        self.v, self.n = np.asarray(v, float).reshape(-1, 3), np.asarray(n, float).reshape(-1, 3)
        t = np.zeros((0, 3), int) if tris is None else np.asarray(tris, int).reshape(-1, 3)
        q = np.zeros((0, 4), int) if quads is None else np.asarray(quads, int).reshape(-1, 4)
        self.faces = [(mat, t, q)]
        self.uv = np.zeros((len(self.v), 2)) if uv is None else np.asarray(uv, float)
        self.marks = {k: np.broadcast_to(np.asarray(marks.get(k, 0.06 if k == "edge" else 0.5 if k == "tone" else 0.0), float), (len(self.v),)).copy() for k in MARKS}

    @staticmethod
    def join(parts):
        parts = [p for p in _flat(parts) if p is not None and len(p.v)]
        out = Part(np.zeros((0, 3)), np.zeros((0, 3)))
        if not parts:
            return out
        k = np.cumsum([0] + [len(p.v) for p in parts])
        out.v, out.n = np.concatenate([p.v for p in parts]), np.concatenate([p.n for p in parts])
        out.uv = np.concatenate([p.uv for p in parts])
        out.marks = {m: np.concatenate([p.marks[m] for p in parts]) for m in MARKS}
        out.faces = [(m, t + o, q + o) for p, o in zip(parts, k) for m, t, q in p.faces]
        return out

    def copy(self):
        return Part.join([self])

    def move(self, at=(0, 0, 0), x=None, z=None, y=None):
        """Moves the part to `at`, its own axes turned to x, y, z (two are enough)."""
        M = frame(x, y, z)
        p = self.copy()
        p.v, p.n = self.v @ M + np.asarray(at, float), self.n @ M
        return p

    def mirror(self):
        p = self.copy()
        p.v, p.n = self.v * (-1, 1, 1), self.n * (-1, 1, 1)
        p.faces = [(m, t[:, ::-1], q[:, ::-1]) for m, t, q in p.faces]
        return p

    def scale(self, k):
        """The same part, k times as large."""
        p = self.copy()
        p.v, p.uv, p.marks["edge"] = self.v * k, self.uv * k, self.marks["edge"] * k
        return p

    def paint(self, mat=None, **marks):
        if mat:
            self.faces = [(mat, t, q) for _, t, q in self.faces]
        for k, v in marks.items():
            self.marks[k][:] = v
        return self


def _flat(x):
    for p in x:
        if isinstance(p, (list, tuple)):
            yield from _flat(p)
        else:
            yield p


def unit(a):
    a = np.asarray(a, float)
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)


def frame(x=None, y=None, z=None):
    """Rows: the part's x, y, z axes in the world. The first given axis among z, x, y wins."""
    if x is None and y is None and z is None:
        return np.eye(3)
    if z is not None:
        z = unit(z)
        h = x if x is not None else (np.cross(y, z) if y is not None else ((1, 0, 0) if abs(z[0]) < 0.9 else (0, 1, 0)))
        x = unit(np.asarray(h, float) - z * np.dot(h, z))
        return np.stack([x, np.cross(z, x), z])
    if x is not None:
        x = unit(x)
        h = np.asarray(y if y is not None else ((0, 0, 1) if abs(x[2]) < 0.9 else (0, 1, 0)), float)
        y = unit(h - x * np.dot(h, x))
        return np.stack([x, y, np.cross(x, y)])
    return frame(z=np.cross((1, 0, 0) if abs(unit(y)[0]) < 0.9 else (0, 0, 1), y), y=y)


# ------------------------------------------------------------------------- sheets on a surface
def metric(chart, u, v, e=1e-3):
    """2x2 matrix: flat map -> metres around (u, v); and the sign of the map's orientation."""
    c = chart.point(np.array([u, u + e, u - e, u, u]), np.array([v, v, v, v + e, v - e]))
    J = np.stack([(c[1] - c[2]) / (2 * e), (c[3] - c[4]) / (2 * e)], 1)
    w, V = np.linalg.eigh(J.T @ J)
    return V @ np.diag(np.sqrt(np.maximum(w, 1e-9))) @ V.T


def local(chart, poly):
    """The sheet laid flat, in metres, and the way back to the map."""
    c = np.array(poly.representative_point().coords[0] if poly.interiors else poly.centroid.coords[0])
    A = metric(chart, *c)
    B = np.linalg.inv(A)
    flat = affine_transform(poly, [A[0, 0], A[0, 1], A[1, 0], A[1, 1], *(-A @ c)])
    return flat, (lambda q: q @ B.T + c), A, c


def soften(poly, r):
    """Rounds the corners of an outline, inner ones too."""
    return poly.buffer(r, quad_segs=6).buffer(-2 * r, quad_segs=6).buffer(r, quad_segs=6) if r > 0 else poly


def largest(g):
    if g.geom_type == "Polygon":
        return g
    g = [k for k in getattr(g, "geoms", []) if k.geom_type == "Polygon"]
    return max(g, key=lambda k: k.area) if g else Polygon()


def shrink(chart, poly, d, corner=0.0):
    """The outline pulled in by d metres, corners rounded, still on the map."""
    flat, back, A, c = local(chart, poly)
    g = largest(soften(flat.buffer(-d, join_style="mitre"), corner))
    if g.is_empty:
        return g
    return Polygon(back(np.array(g.exterior.coords)), [back(np.array(h.coords)) for h in g.interiors])


def _ring(coords, step):
    """Closed outline as points no further apart than `step`, without doubles; inside on the left."""
    p = np.asarray(coords, float)[:, :2]
    p = p[:-1] if np.allclose(p[0], p[-1]) else p
    d = np.linalg.norm(np.roll(p, -1, 0) - p, axis=1)
    p, d = p[d > 2e-4], d[d > 2e-4]
    n = np.maximum(np.ceil(d / step).astype(int), 1)
    q = np.roll(p, -1, 0)
    return np.concatenate([p[i] + (q[i] - p[i]) * (np.arange(n[i])[:, None] / n[i]) for i in range(len(p))])


def _inward(p):
    """Offset direction of each point of a ring (mitre, bounded)."""
    e = unit(np.roll(p, -1, 0) - p)
    n = np.stack([-e[:, 1], e[:, 0]], 1)
    m = n + np.roll(n, 1, 0)
    return unit(m) / np.maximum(np.sqrt(0.5 * (1 + np.sum(n * np.roll(n, 1, 0), 1))), 0.6)[:, None]


def sheet(chart, poly, gap=0.010, corner=0.018, bevel=0.005, thick=0.020, lift=0.0, h=0.10, crown=0.0, rise=None, tone=0.5, mat="paint", step=0.045, heat=0.0, least=4e-4, folds=()):
    """A sheet of metal lying on a surface.

    gap: joint with its neighbours. lift: height above the surface. crown: how much it bulges.
    rise(q, u, v): extra height, for scoops and fairings. folds: lines of the map along which the sheet is creased.
    """
    if poly.is_empty:
        return None
    flat, to_map, A, c = local(chart, poly)
    g = largest(soften(flat, corner))
    g = largest(g.buffer(-gap / 2, quad_segs=6)) if gap > 0 else g
    if g.is_empty or g.area < least:
        return None
    g = orient(g.simplify(2e-4), 1.0)
    rings = [r for r in (_ring(k.coords, step) for k in [g.exterior, *g.interiors]) if len(r) >= 3]
    border = shapely.boundary(g)
    inner_r = max(np.sqrt(g.area) * 0.35, 1e-3)

    def surf(q):
        m = to_map(q)
        z = np.full(len(q), float(lift))
        if crown:
            d = np.minimum(shapely.distance(shapely.points(q), border) / inner_r, 1)
            z = z + crown * (1 - (1 - d) ** 2)
        if rise is not None:
            z = z + rise(q, m[:, 0], m[:, 1])
        return m, z

    e = 1.5e-3

    def solid(q, down=0.0):
        """Points and normals of the finished skin at q."""
        pts = np.concatenate([q, q + (e, 0), q - (e, 0), q + (0, e), q - (0, e)])
        m = to_map(pts)
        b = chart.point(m[:, 0], m[:, 1]).reshape(5, -1, 3)
        n0 = unit(np.cross(b[1] - b[2], b[3] - b[4]))
        flip = -1.0 if np.mean(np.sum(n0 * out(b[0]), 1)) < 0 else 1.0
        n0 = n0 * flip
        z = surf(pts)[1].reshape(5, -1)
        top = b + n0[None] * z[..., None]
        n = unit(np.cross(top[1] - top[2], top[3] - top[4])) * flip
        tx, ty = (b[1] - b[2]) / (2 * e), (b[3] - b[4]) / (2 * e)
        return top[0] - n0 * down, n, n0, tx, ty, flip

    out = getattr(chart, "out", None) or getattr(chart, "sense", lambda p: p)
    V, N, E, U, T, Q = [], [], [], [], [], []
    k = 0
    loops = []
    flip = 1.0
    for ring in rings:
        w = _inward(ring)
        P0, n, n0, tx, ty, flip = solid(ring)
        side = unit(-(tx * w[:, :1] + ty * w[:, 1:]))
        a = (1 - np.sin(np.pi / 4)) * bevel
        in1, in2 = ring + w * a, ring + w * bevel
        P1, n1 = solid(in1)[:2]
        P2, n2 = solid(in2)[:2]
        rows = [(P0 - n0 * thick, side, ring), (P0 - n0 * bevel, side, ring), (P1 - n1 * a, unit(n1 + side), in1), (P2, n2, in2)]
        m = len(ring)
        for P, nn, q in rows:
            V.append(P); N.append(nn); U.append(q); E.append(np.zeros(m) if q is ring else np.full(m, a if q is in1 else bevel))
        i, j = np.arange(m), (np.arange(m) + 1) % m
        for r_ in range(3):
            o = k + r_ * m
            Q.append(np.stack([o + i, o + j, o + m + j, o + m + i], 1))
        loops.append((k + 3 * m, in2))
        k += 4 * m
    ring_all = np.concatenate([q for _, q in loops])
    ids = np.concatenate([np.arange(len(q)) + o for o, q in loops])
    b = g.bounds
    gx, gy = np.meshgrid(np.arange(b[0], b[2] + h, h), np.arange(b[1], b[3] + h, h * 0.866))
    gx = gx + (np.arange(gx.shape[0])[:, None] % 2) * h / 2
    pts = np.stack([gx.ravel(), gy.ravel()], 1)
    pts = pts[shapely.contains(g, shapely.points(pts)) & (shapely.distance(shapely.points(pts), border) > max(0.42 * h, 1.6 * bevel))] if len(pts) else pts
    edges, o = [], 0
    for _, q in loops:
        m = len(q)
        edges += [(o + i, o + (i + 1) % m) for i in range(m)]
        o += m
    creased = []
    for f in folds:                                                    # the mesh has an edge along every crease
        f = affine_transform(LineString(f), [A[0, 0], A[0, 1], A[1, 0], A[1, 1], *(-A @ c)]).intersection(g.buffer(-1.8 * bevel - 1e-3))
        for k_ in getattr(f, "geoms", [f]):
            if k_.geom_type != "LineString" or k_.length < 2 * bevel:
                continue
            m = max(int(np.ceil(k_.length / (0.6 * h))), 1) + 1
            creased.append(np.array([k_.interpolate(u_, normalized=True).coords[0] for u_ in np.linspace(0, 1, m)]))
            edges += [(o + i, o + i + 1) for i in range(m - 1)]
            o += m
    if creased:
        near = shapely.union_all([LineString(q) for q in creased])
        pts = pts[shapely.distance(shapely.points(pts), near) > 0.45 * h] if len(pts) else pts
        pts = np.concatenate(creased + [pts])
    allp = np.concatenate([ring_all, pts])
    vo, _, fo, orig, *_ = delaunay_2d_cdt([Vector(p) for p in allp], edges, [], 0, 1e-7)
    if len(pts):
        P, n = solid(pts)[:2]
        V.append(P); N.append(n); U.append(pts); E.append(shapely.distance(shapely.points(pts), border))
        ids = np.concatenate([ids, np.arange(len(pts)) + k])
        k += len(pts)
    first = np.array([ids[x[0]] if x else -1 for x in orig])
    tri = np.array([[first[i] for i in f] for f in fo if len(f) == 3], int).reshape(-1, 3)
    vo = np.array([tuple(q) for q in vo])
    mid = np.array([vo[list(f)].mean(0) for f in fo if len(f) == 3]).reshape(-1, 2)
    inside = Polygon(loops[0][1], [q for _, q in loops[1:]])
    tri = tri[(tri >= 0).all(1) & shapely.contains(inside.buffer(1e-6), shapely.points(mid))]
    T.append(tri)
    V, N, U, E = np.concatenate(V), np.concatenate(N), np.concatenate(U), np.concatenate(E)
    Q = np.concatenate(Q)
    if flip < 0:
        T, Q = [t[:, ::-1] for t in T], Q[:, ::-1]
    p = Part(V, N, np.concatenate(T), Q, mat, U, edge=E, tone=tone, heat=heat)
    p.outline, p.chart, p.lift, p.rise = (g, to_map), chart, lift, rise
    return p


def plate(poly, depth, bevel=0.003, mat="metal", tone=0.5, corner=0.0, h=1.0, step=0.05):
    """A flat plate cut out along an outline: both faces, centred on z = 0."""
    from skin import plane
    c = plane((0, 0, depth / 2), (1, 0, 0), (0, 1, 0))
    c.out = lambda p: np.broadcast_to((0.0, 0.0, 1.0), p.shape)
    a = sheet(c, poly, 0, corner, bevel, depth / 2, h=h, step=step, tone=tone, mat=mat, least=0.0)
    b = a.copy()
    b.v, b.n = a.v * (1, 1, -1), a.n * (1, 1, -1)
    b.faces = [(m, t[:, ::-1], q[:, ::-1]) for m, t, q in a.faces]
    return Part.join([a, b])


def box(size, bevel=0.004, mat="metal", tone=0.5):
    x, y, z = size
    return plate(Polygon([(-x / 2, -y / 2), (x / 2, -y / 2), (x / 2, y / 2), (-x / 2, y / 2)]), z, bevel, mat, tone)


# ------------------------------------------------------------------------- turned parts and tubes
def _broken(profile, c):
    """Turned profile with every sharp corner rounded: points and their smooth groups."""
    p = np.asarray(profile, float)
    out = [p[0]]
    for a, b, d in zip(p[:-2], p[1:-1], p[2:]):
        la, lb = np.linalg.norm(a - b), np.linalg.norm(d - b)
        if la < 1e-6 or lb < 1e-6:
            continue
        ua, ub = (a - b) / la, (d - b) / lb
        turn = np.degrees(np.arccos(np.clip(-np.dot(ua, ub), -1, 1)))
        k = min(c, 0.42 * la, 0.42 * lb)
        if turn < 22 or k < 1e-5:
            out.append(b)
            continue
        for t in (0.0, 0.5, 1.0):
            out.append((b + ua * k) * (1 - t) ** 2 + 2 * b * t * (1 - t) + (b + ub * k) * t * t)
    return np.array(out + [p[-1]])


def lathe(profile, seg=40, chamfer=0.003, mat="metal", tone=0.5, a0=0.0, a1=360.0, heat=None):
    """Turns a profile [(radius, z) ...] around z. Listed from bottom to top, the outside is out."""
    p = _broken(profile, chamfer)
    d = np.diff(p, axis=0)
    fn = np.stack([d[:, 1], -d[:, 0]], 1)
    fn = unit(fn)
    L = np.linalg.norm(d, axis=1)
    nn = np.zeros_like(p)
    nn[:-1] += fn * np.minimum(L, 0.02)[:, None]
    nn[1:] += fn * np.minimum(L, 0.02)[:, None]
    for i in range(1, len(p) - 1):                                  # long flat runs keep their own normal
        if L[i - 1] > 3 * L[i]:
            nn[i] = fn[i - 1]
        elif L[i] > 3 * L[i - 1]:
            nn[i] = fn[i]
    nn[0], nn[-1] = fn[0], fn[-1]
    nn = unit(nn)
    full = abs(a1 - a0) >= 360
    a = np.radians(np.linspace(a0, a1, seg + 1))[: seg if full else seg + 1]
    m, k = len(a), len(p)
    c, s = np.cos(a), np.sin(a)
    V = np.stack([np.outer(p[:, 0], c), np.outer(p[:, 0], s), np.repeat(p[:, 1:], m, 1)], -1).reshape(-1, 3)
    N = np.stack([np.outer(nn[:, 0], c), np.outer(nn[:, 0], s), np.repeat(nn[:, 1:], m, 1)], -1).reshape(-1, 3)
    i, j = np.meshgrid(np.arange(k - 1), np.arange(m if full else m - 1), indexing="ij")
    j2 = (j + 1) % m
    Q = np.stack([i * m + j, i * m + j2, (i + 1) * m + j2, (i + 1) * m + j], -1).reshape(-1, 4)
    run = np.r_[0, np.cumsum(L)]
    uv = np.stack([np.tile(a, k) * np.repeat(np.maximum(p[:, 0], 0.01), m), np.repeat(run, m)], 1)
    part = Part(V, N, None, Q, mat, uv, tone=tone)
    if heat is not None:
        part.marks["heat"] = np.repeat(np.interp(p[:, 1], *heat), m)
    return part


def rod(a, b, r, seg=20, mat="metal", chamfer=0.003, tone=0.5, r2=None):
    """A straight round bar between two points."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    L = np.linalg.norm(b - a)
    r2 = r if r2 is None else r2
    return lathe([(0, 0), (r, 0), (r2, L), (0, L)], seg, chamfer, mat, tone).move(a, z=b - a)


def spline(points, n=40):
    """Smooth line through points."""
    from scipy.interpolate import make_interp_spline
    p = np.asarray(points, float)
    t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    return make_interp_spline(t, p, k=min(3, len(p) - 1), bc_type="natural" if len(p) > 3 else None)(np.linspace(0, t[-1], n))


def tube(path, r, seg=12, mat="metal", tone=0.5, up=None, flat=1.0, caps=True, uvscale=1.0):
    """A tube along a line. r: radius, or one per point. flat: height / width of its section, `up` its height axis."""
    p = np.asarray(path, float)
    n = len(p)
    r = np.broadcast_to(np.asarray(r, float), (n,))
    t = unit(np.gradient(p, axis=0))
    if up is not None:
        w = np.broadcast_to(np.asarray(up, float), (n, 3))
        w = unit(w - t * np.sum(w * t, 1, keepdims=True))
    else:
        w = np.empty((n, 3))
        h = np.eye(3)[np.argmin(np.abs(t[0]))]
        w[0] = unit(h - t[0] * np.dot(h, t[0]))
        for i in range(1, n):                                       # carried along without twisting
            w[i] = unit(w[i - 1] - t[i] * np.dot(w[i - 1], t[i]))
    s = np.cross(t, w)
    a = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    c, q = np.cos(a), np.sin(a)
    f = np.broadcast_to(np.asarray(flat, float), (n,))[:, None, None]
    V = p[:, None] + r[:, None, None] * (s[:, None] * c[None, :, None] + w[:, None] * q[None, :, None] * f)
    N = unit(s[:, None] * c[None, :, None] * f + w[:, None] * q[None, :, None])
    i, j = np.meshgrid(np.arange(n - 1), np.arange(seg), indexing="ij")
    j2 = (j + 1) % seg
    Q = np.stack([i * seg + j, (i + 1) * seg + j, (i + 1) * seg + j2, i * seg + j2], -1).reshape(-1, 4)
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    uv = np.stack([np.repeat(L, seg) * uvscale, np.tile(a, n) * np.repeat(r, seg)], 1)
    out = [Part(V.reshape(-1, 3), N.reshape(-1, 3), None, Q, mat, uv, tone=tone)]
    if caps:
        for e, sgn in ((0, -1.0), (n - 1, 1.0)):
            k = np.arange(1, seg + 1)
            tri = np.stack([np.zeros(seg, int), k, k % seg + 1], 1)
            out.append(Part(np.vstack([p[e], V[e]]), np.tile(t[e] * sgn, (seg + 1, 1)), tri[:, ::-1] if sgn > 0 else tri, None, mat, tone=tone))
    return Part.join(out)


def sweep(path, side, up, profile, closed=False, mat="rubber", tone=0.5):
    """Pulls an open profile [(across, height) ...] along a line, on its own axes at each point."""
    p, side, up, pr = (np.asarray(k, float) for k in (path, side, up, profile))
    d = unit(np.gradient(pr, axis=0))
    pn = np.stack([-d[:, 1], d[:, 0]], 1)
    V = p[:, None] + side[:, None] * pr[None, :, :1] + up[:, None] * pr[None, :, 1:]
    N = side[:, None] * pn[None, :, :1] + up[:, None] * pn[None, :, 1:]
    n, m = len(p), len(pr)
    i, j = np.meshgrid(np.arange(n if closed else n - 1), np.arange(m - 1), indexing="ij")
    i2 = (i + 1) % n
    Q = np.stack([i * m + j, i2 * m + j, i2 * m + j + 1, i * m + j + 1], -1).reshape(-1, 4)
    a, b = V.reshape(-1, 3)[Q[:, 0]], V.reshape(-1, 3)[Q[:, 1]]
    face = np.cross(b - a, V.reshape(-1, 3)[Q[:, 3]] - a)
    if np.sum(face * N.reshape(-1, 3)[Q[:, 0]]) < 0:
        Q = Q[:, ::-1]
    return Part(V.reshape(-1, 3), N.reshape(-1, 3), None, Q, mat, tone=tone)


def ribbon(rows, mat="paint", tone=0.5, keep=0.012, closed=False, ends=True, heat=0.0):
    """A plate pulled along a line, every corner of its section kept sharp. rows: (n along, m corners, 3); the section is
    listed anticlockwise when one looks along the line. closed: the last corner joins the first one again."""
    R = np.asarray(rows, float)
    n, m = R.shape[:2]
    out = []
    way = unit(np.gradient(R, axis=0))
    for k in range(m if closed else m - 1):
        a, b, da, db = R[:, k], R[:, (k + 1) % m], way[:, k], way[:, (k + 1) % m]
        L = np.linalg.norm(b - a, axis=1)
        w = float(np.median(L))
        if w < 1e-5:
            continue
        t = np.array([0.0, 1.0]) if w < 3 * keep else np.array([0.0, keep / w, 0.5, 1 - keep / w, 1.0])
        v = a[:, None] * (1 - t[None, :, None]) + b[:, None] * t[None, :, None]
        along = unit(da + db)
        nn = unit(np.cross(along, b - a + 1e-9))
        nn = np.repeat(nn[:, None], len(t), 1)
        j, i = np.meshgrid(np.arange(len(t) - 1), np.arange(n - 1))
        q = np.stack([i * len(t) + j, (i + 1) * len(t) + j, (i + 1) * len(t) + j + 1, i * len(t) + j + 1], -1).reshape(-1, 4)
        run = np.r_[0, np.cumsum(np.linalg.norm(np.diff((a + b) / 2, axis=0), axis=1))]
        edge = np.minimum(t, 1 - t)[None] * L[:, None]
        out.append(Part(v.reshape(-1, 3), nn.reshape(-1, 3), None, q, mat, np.stack([np.repeat(run, len(t)), (t[None] * L[:, None]).ravel()], 1), edge=edge.ravel(), tone=tone, heat=heat))
    if ends:
        for e, sgn in ((0, -1.0), (n - 1, 1.0)):
            c = R[e].mean(0)
            i = np.arange(1, m + 1)
            j = np.roll(i, -1)
            tri = np.stack([np.zeros(m, int), i, j], 1)
            nrm = unit(way[e].mean(0)) * sgn
            f = np.cross(R[e][0] - c, R[e][1] - c)
            tri = tri if np.dot(f, nrm) > 0 else tri[:, ::-1]
            out.append(Part(np.vstack([c, R[e]]), np.tile(nrm, (m + 1, 1)), tri, None, mat, edge=0.004, tone=tone, heat=heat))
    return Part.join(out)


def flatten(part, share=1.0):
    """Presses a small sheet onto its mean plane: flat armoured glass."""
    c = part.v.mean(0)
    top = part.v[part.marks["edge"] > 0]
    n = unit(np.linalg.svd((top if len(top) > 3 else part.v) - c, full_matrices=False)[2][2])
    n = n * np.sign(np.dot(n, part.n.mean(0)))
    c = (top if len(top) > 3 else part.v).mean(0)
    part.v = part.v - np.outer((part.v - c) @ n, n) * share
    inner = part.marks["edge"] > 0.003
    part.n[inner] = unit(part.n[inner] * (1 - share) + n * share)
    return part


# ------------------------------------------------------------------------- machine parts
def hexagon(r):
    a = np.radians(np.arange(0, 360, 60) + 30)
    return Polygon(np.c_[r * np.cos(a), r * np.sin(a)])


def bolt(r=0.012, head=0.010, mat="steel"):
    """Hexagon head on its washer; z out of the surface."""
    w = lathe([(1.45 * r, -0.004), (1.45 * r, 0.003), (0, 0.003)], 20, 0.001, mat)
    return Part.join([w, plate(hexagon(r * 1.1), head, 0.0012, mat).move((0, 0, 0.003 + head / 2)), rod((0, 0, 0.006), (0, 0, head + 0.007), 0.5 * r, 12, mat, 0.001)])


def ring_of(part, n, r, a0=0.0):
    """Copies of a part in a circle around z."""
    out = []
    for a in np.radians(a0 + np.arange(n) * 360 / n):
        out.append(part.move((r * np.cos(a), r * np.sin(a), 0), x=(np.cos(a), np.sin(a), 0), z=(0, 0, 1)))
    return Part.join(out)


def eye(r, bore, width, mat="steel"):
    """End of a rod: a ring around z = its pin's axis."""
    return Part.join([lathe([(bore, -width / 2), (r, -width / 2), (r, width / 2), (bore, width / 2), (bore, -width / 2)], 28, 0.003, mat),
                      lathe([(0, -width * 0.72), (bore * 0.96, -width * 0.72), (bore * 0.96, width * 0.72), (0, width * 0.72)], 20, 0.002, "chrome")])


def ram(a, b, r, share=0.55, axis=(1, 0, 0), mat="paint_dark", rodmat="chrome"):
    """A ram between two pins, as two pieces: the body, on a, and the polished rod, on b. axis: direction of the pins."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    d = b - a
    L = np.linalg.norm(d)
    u = d / L
    k = share * L
    body = lathe([(0, r * 0.7), (0.55 * r, r * 0.7), (0.55 * r, 1.2 * r), (r, 1.35 * r), (r, k - 1.4 * r), (1.12 * r, k - 1.35 * r), (1.12 * r, k - 0.35 * r), (0.62 * r, k), (0.5 * r, k + 0.06 * r), (0, k + 0.06 * r)], 28, 0.003, mat)
    collar = lathe([(1.06 * r, 0), (1.18 * r, 0.02 * L), (1.18 * r, 0.05 * L), (1.06 * r, 0.07 * L)], 28, 0.002, "bronze").move((0, 0, 1.6 * r))
    shaft = lathe([(0.44 * r, k - 0.1 * r), (0.44 * r, L - 0.9 * r), (0.62 * r, L - 0.85 * r), (0.62 * r, L - 0.4 * r), (0, L - 0.4 * r)], 22, 0.002, rodmat)
    x = unit(np.asarray(axis, float) - u * np.dot(axis, u))
    pin = eye(0.72 * r, 0.32 * r, 1.0 * r)
    side = np.cross(u, x)
    ports = [lathe([(0, 0), (0.30 * r, 0), (0.30 * r, 0.42 * r), (0.2 * r, 0.42 * r), (0.2 * r, 0.62 * r), (0, 0.62 * r)], 12, 0.0015, "bronze").move(a + u * t + side * 0.92 * r, z=side) for t in (2.6 * r, k - 2.2 * r)]
    return Part.join([Part.join([body, collar]).move(a, z=u), pin.move(a, z=x, x=u), ports]), Part.join([shaft.move(a, z=u), pin.move(b, z=x, x=u)])


def actuator(a, b, r, share=0.55, axis=(1, 0, 0), mat="paint_dark", rodmat="chrome"):
    """The same ram in one piece."""
    return Part.join(ram(a, b, r, share, axis, mat, rodmat))


def hose(points, r=0.012, mat="rubber", n=36, ends=True):
    """A flexible pipe through points, with its metal ends."""
    p = spline(points, n)
    out = [tube(p, r, 10, mat)]
    if ends:
        for q, d in ((p[0], p[1] - p[0]), (p[-1], p[-2] - p[-1])):
            out.append(lathe([(0, -0.6 * r), (1.55 * r, -0.6 * r), (1.55 * r, 1.4 * r), (1.3 * r, 1.6 * r), (1.3 * r, 4.4 * r), (r, 4.6 * r)], 12, 0.001, "bronze").move(q, z=d))
    return Part.join(out)


def collar(center, axis, bore, r, width, bolts=8, mat="metal", x=None):
    """A bearing block: ring, inner race, bolts on both faces."""
    out = [lathe([(bore, -width / 2), (r, -width / 2), (r, width / 2), (bore, width / 2), (bore, -width / 2)], 44, 0.004, mat),
           lathe([(bore * 1.18, width / 2), (bore * 1.18, width / 2 + 0.006), (bore * 1.0, width / 2 + 0.006), (bore * 1.0, -width / 2 - 0.006), (bore * 1.18, -width / 2 - 0.006), (bore * 1.18, -width / 2)], 40, 0.002, "bronze")]
    if not bolts:
        return Part.join(out).move(center, z=axis, x=x)
    b = bolt(min(0.011, 0.16 * (r - bore)))
    k = (r + bore * 1.18) / 2
    out.append(ring_of(b, bolts, k).move((0, 0, width / 2)))
    out.append(ring_of(b, bolts, k).move((0, 0, -width / 2), z=(0, 0, -1), x=(1, 0, 0)))
    return Part.join(out).move(center, z=axis, x=x)


# ------------------------------------------------------------------------- into Blender
def to_object(name, part, collection, materials):
    """Writes a Part as one Blender object. materials: name -> bpy material."""
    me = bpy.data.meshes.new(name)
    names = list(dict.fromkeys(m for m, t, q in part.faces if len(t) or len(q)))
    tri = [t for _, t, q in part.faces]
    quad = [q for _, t, q in part.faces]
    T, Q = np.concatenate(tri) if tri else np.zeros((0, 3), int), np.concatenate(quad) if quad else np.zeros((0, 4), int)
    mt = np.concatenate([np.full(len(t), names.index(m) if m in names else 0) for m, t, q in part.faces])
    mq = np.concatenate([np.full(len(q), names.index(m) if m in names else 0) for m, t, q in part.faces])
    me.vertices.add(len(part.v))
    me.vertices.foreach_set("co", part.v.astype(np.float32).ravel())
    me.loops.add(T.size + Q.size)
    me.loops.foreach_set("vertex_index", np.concatenate([T.ravel(), Q.ravel()]).astype(np.int32))
    me.polygons.add(len(T) + len(Q))
    me.polygons.foreach_set("loop_start", np.concatenate([np.arange(len(T)) * 3, T.size + np.arange(len(Q)) * 4]).astype(np.int32))
    me.polygons.foreach_set("material_index", np.concatenate([mt, mq]).astype(np.int32))
    me.polygons.foreach_set("use_smooth", np.ones(len(T) + len(Q), bool))
    me.update(calc_edges=True)
    lv = np.empty(T.size + Q.size, np.int32)
    me.loops.foreach_get("vertex_index", lv)
    uv = me.uv_layers.new(name="UVMap")
    uv.data.foreach_set("uv", part.uv[lv].astype(np.float32).ravel())
    for k in MARKS:
        me.attributes.new(k, "FLOAT", "POINT").data.foreach_set("value", part.marks[k].astype(np.float32))
    me.normals_split_custom_set_from_vertices(unit(part.n).astype(np.float32))
    for m in names:
        me.materials.append(materials[m])
    ob = bpy.data.objects.new(name, me)
    collection.objects.link(ob)
    return ob


def remember(ob, side=1, at=(0, 0, 0)):
    """Keeps, for the materials, where each point stands on the craft when nothing moves (attribute `rest`). side: -1 for
    a piece that shows its twin's mesh in a mirror, so that the wear differs from one side to the other. at: where a piece
    built around its own origin stands on the craft."""
    name = "GN_Rest"
    ng = bpy.data.node_groups.get(name)
    if ng is None:
        from bl_nodes import Tree, socket
        ng = bpy.data.node_groups.new(name, "GeometryNodeTree")
        ng.is_modifier = True
        socket(ng, "Geometry", "INPUT", "NodeSocketGeometry")
        socket(ng, "Side", "INPUT", "NodeSocketFloat", 1.0)
        socket(ng, "At", "INPUT", "NodeSocketVector")
        socket(ng, "Geometry", "OUTPUT", "NodeSocketGeometry")
        t = Tree(ng)
        i, o = t.n("NodeGroupInput", "In"), t.n("NodeGroupOutput", "Out")
        k = t.n("ShaderNodeCombineXYZ", "Mirror")
        t.l((i, "Side"), (k, 0))
        k.inputs[1].default_value = k.inputs[2].default_value = 1.0
        keep = t.n("GeometryNodeStoreNamedAttribute", "Rest", data_type="FLOAT_VECTOR", domain="POINT")
        keep.inputs["Name"].default_value = "rest"
        t.l((i, "Geometry"), (keep, "Geometry"))
        t.l(t.vmath("ADD", t.vmath("MULTIPLY", (t.n("GeometryNodeInputPosition", "Position"), 0), (k, 0)), (i, "At")), keep.inputs["Value"])
        t.l((keep, 0), (o, "Geometry"))
    from bl_nodes import set_modifier_inputs
    m = ob.modifiers.new("Rest", "NODES")
    m.node_group = ng
    set_modifier_inputs(m, Side=float(side), At=tuple(float(k) for k in at))
