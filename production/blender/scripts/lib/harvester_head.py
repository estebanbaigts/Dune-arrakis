"""The head of the harvester and what works in front of it: the bridge behind its slanted panes, the jointed snout, the funnel with its crown of
teeth, the two mandibles round which runs a chain of cutters."""
from __future__ import annotations

import numpy as np
import shapely
from scipy.ndimage import gaussian_filter1d
from shapely.geometry import LineString, Point, Polygon, box as rect
from shapely.ops import unary_union

import harvester_plan as P
import yard as K
from hull_parts import SCREW, outwards, pieces, screws, stamp
from parts import Part, bolt, box, flatten, largest, lathe, plate, ram, ribbon, ring_of, rod, sheet, soften, tube, unit
from skin import Chart, chart_of

HEAD = P.head()
HA = outwards(chart_of(HEAD), np.array([0, -8.2, 2.9]))
X, Y, Z = np.eye(3)
LONG = 3.6
rng = np.random.default_rng(17)


def lay(s, g):
    s, g = np.broadcast_arrays(np.asarray(s, float), np.asarray(g, float))
    return np.stack([s, np.sign(g) * HEAD.share(s, np.abs(g)) * HEAD.girth(s)], -1)


def rib(s, g0, g1, sweep=0.0, n=40):
    """A line across the head; sweep: how much further back it stands at the cheekbone than at the spine."""
    g = np.linspace(g0, g1, n)
    return lay(np.clip(s + sweep * (np.abs(g) - 2.5) / 2.5, 0.0, LONG), g)


def crease(g, s0=0.0, s1=LONG, n=60):
    return lay(np.linspace(s0, s1, n), g)


# ------------------------------------------------------------------------- the eyes: the windows of the bridge
_EYE = ((0.24, 2.84), (2.55, 2.90), (3.05, 2.14), (0.16, 2.24))        # front low, rear low, rear high, front high


def eyes():
    """Two rows of slanted panes between heavy frames. Left side."""
    a, b, c, d = (np.array(k, float) for k in _EYE)
    at = lambda t, h: (a + (b - a) * t) * (1 - h) + (d + (c - d) * t) * h
    line = lambda q: np.concatenate([lay(*np.linspace(q[i], q[i + 1], 14, endpoint=False).T) for i in range(len(q) - 1)])
    region = soften(Polygon(line([a, b, c, d, a])).buffer(0), 0.05)
    cuts = [lay(*np.array([at(t, h) for h in np.linspace(-0.1, 1.1, 8)]).T) for t in (0.13, 0.26, 0.39, 0.52, 0.65, 0.78, 0.90)]
    cuts.append(lay(*np.array([at(t, 0.40) for t in np.linspace(-0.05, 1.05, 30)]).T))
    cells = pieces(region, cuts, least=0.004)
    rim = region.buffer(0.085)
    out, open_ = [], []
    for q in cells:
        w = largest(soften(q.buffer(-0.026, join_style="mitre"), 0.022))
        if w.is_empty or w.area < 0.003:
            continue
        open_.append(w)
        out.append(flatten(sheet(HA, q.buffer(-0.010, join_style="mitre"), 0, 0.01, 0.003, 0.02, -0.020, h=0.2, mat="glass", tone=rng.uniform())))
    lid = Polygon(soften(rim, 0.04).exterior, [w.exterior for w in open_])
    f = sheet(HA, lid, 0, 0, 0.010, 0.09, 0.036, h=0.12, mat="frame", tone=0.4, step=0.05)
    out += [f, stamp(SCREW, *screws(HA, f, 0.024, 0.11), size=1.3)]
    return Part.join(out), rim


def cheeks(rim):
    """The plates of the head, both sides; the grilles of its jaws."""
    region = Polygon(np.r_[rib(0.0, -5, 5, 0, 90)[:, :], rib(LONG, -5, 5, 0, 90)[::-1]]).buffer(0)
    region = region.buffer(-0.004)
    holes, out = [], []
    r = np.random.default_rng(3)
    for m in (1, -1):
        holes.append(shapely.affinity.scale(rim, 1, m, origin=(0, 0)))
        for s0 in (1.00, 1.62, 2.24):                                  # gills in the jaw
            g = soften(Polygon(np.r_[rib(s0, m * 3.24, m * 3.80, 0.0, 8), rib(s0 + 0.40, m * 3.24, m * 3.80, 0.0, 8)[::-1]]).buffer(0), 0.03)
            holes.append(g.buffer(0.03))
            f = sheet(HA, Polygon(g.buffer(0.034).exterior, [g.exterior]), 0, 0, 0.008, 0.08, 0.026, h=0.2, mat="frame", tone=0.4, step=0.05)
            out.append(f)
            out.append(sheet(HA, g, 0, 0, 0.002, 0.005, -0.075, h=0.2, mat="inside"))
            b = g.bounds
            for v in np.linspace(b[1], b[3], 9)[1:-1]:
                cut = g.intersection(LineString([(b[0] - 1, v), (b[2] + 1, v)]))
                if cut.is_empty or cut.length < 0.05:
                    continue
                u = np.array([cut.bounds[0], cut.bounds[2]])
                p, q = HEAD.off(u, np.full(2, v), np.full(2, -0.05)), HEAD.off(u, np.full(2, v + 0.05 * m), np.full(2, 0.012))
                k = HEAD.normal(u, np.full(2, v)) * 0.004
                out.append(ribbon(np.stack([p - k, p + k, q + k, q - k], 1), "bronze", 0.5, closed=True))
    cuts = [crease(k * m) for k in (1, 2, 3, 4) for m in (1, -1)] + [crease(k * m) for k in (3.5,) for m in (1, -1)]
    for g0, g1, S in ((0, 1, (0.9, 2.0, 2.9)), (1, 2, (0.55, 1.30, 2.10, 2.85)), (2, 3, (3.2,)), (3, 4, (0.62, 1.50, 2.14, 2.80)), (4, 5, (0.8, 1.9, 2.8))):
        for s in S:
            for m in (1, -1):
                cuts.append(rib(s, m * (g0 - (0.02 if g0 else 0.0)), m * (g1 + 0.02), 0.25, 14))
    out.append(K.plates(HA, region, cuts, holes, "paint", h=0.16, r=r, least=0.002))
    n, m = 40, 90                                                      # a dark skin underneath
    s, g = np.meshgrid(np.linspace(0, LONG, n), np.linspace(-5, 5, m), indexing="ij")
    q = lay(s, g)
    keep = ~shapely.contains(unary_union(holes[:1] + [h for h in holes if h.area > 0.6]).buffer(-0.05), shapely.points(((q[:-1, :-1] + q[1:, 1:]) / 2).reshape(-1, 2)))
    V, N = HEAD.off(q[..., 0], q[..., 1], np.full(s.shape, -0.045)), HEAD.normal(q[..., 0], q[..., 1])
    i, j = np.meshgrid(np.arange(n - 1), np.arange(m - 1), indexing="ij")
    f = np.stack([i * m + j, (i + 1) * m + j, (i + 1) * m + j + 1, i * m + j + 1], -1).reshape(-1, 4)[keep]
    out.append(K.outward(Part(V.reshape(-1, 3), N.reshape(-1, 3), None, f, "inside"), (0, -8.2, 2.9)))
    return Part.join(out)


def brow():
    """The hard brow over the eyes, that goes on in a point behind them; and the blade along the cheekbone. Left side."""
    out = []
    for k, s, w0, thick, back, lift in ((2.0, np.linspace(0.02, 3.35, 50), 0.34, 0.10, 0.34, 1), (3.0, np.linspace(0.10, 3.40, 50), 0.24, 0.085, 0.10, -1)):
        q = lay(s, k)
        p = HA.point(q[:, 0], q[:, 1])
        up = HA.point(*lay(s, k - 0.12).T)
        o = unit(gaussian_filter1d(unit(p - up), 5, axis=0, mode="nearest"))
        p = gaussian_filter1d(p, 2.5, axis=0, mode="nearest") if lift > 0 else p
        way = unit(np.gradient(p, axis=0))
        o = unit(o - way * np.sum(o * way, 1, keepdims=True))
        if lift < 0:
            o = unit(X * 1.0 - way * way[:, :1])
        n = np.cross(o, way)
        n *= np.sign(n[:, 2:])
        t = np.linspace(0, 1, 50)
        w = (w0 * np.clip(np.minimum(t / 0.12, (1 - t) / 0.18), 0, 1) ** 0.6 + 0.015)[:, None]
        h = (thick * np.clip(np.minimum(t / 0.06, (1 - t) / 0.10), 0.3, 1))[:, None]
        row = lambda a, b: p + o * a + n * b
        rows = np.stack([row(-0.05, -h), row(0.7 * w, -0.62 * h), row(w, -0.10 * h), row(w, 0.10 * h), row(0.75 * w, 0.42 * h), row(-back + 0.05, 0.55 * h), row(-back, 0.1 * h)], 1)
        a = ribbon(rows, "armour", 0.35)
        b = ribbon(rows[:, ::-1], "armour", 0.35)
        c = p + o * w * 0.3
        far = lambda e: np.sum(e.n * (e.v - c[np.argmin(np.abs(e.v[:, 1:2] - c[None, :, 1]), 1)]))
        out.append(a if far(a) > far(b) else b)
        if lift > 0:
            for i in range(5, 46, 4):
                out.append(bolt(0.022, 0.015).move(row(-back + 0.09, 0.56 * h)[i], z=n[i]))
    return Part.join(out)


def face():
    """The front of the head: a thick mask round the root of the snout, with its lamps."""
    p = HEAD.point(np.full(81, 0.0), np.linspace(0, 2, 81) * HEAD.girth(0.0))
    g = Polygon(p[:, [0, 2]]).buffer(0)
    y = P.HEAD_FROM
    out = []
    c = np.array(P.SNOUT[0])
    hole = Point(0, 2.88).buffer(0.60, quad_segs=16)
    out.append(plate(largest(g.buffer(0.05).difference(hole)), 0.16, 0.02, "armour", 0.4, step=0.10).move((0, y - 0.02, 0), x=-X, y=Z))
    out.append(lathe([(0.60, -0.10), (0.80, -0.10), (0.80, 0.06), (0.74, 0.16), (0.60, 0.20), (0.60, -0.10)], 48, 0.015, "steel").move((0, y - 0.05, 2.88), z=-Y))
    out.append(ring_of(bolt(0.030, 0.020), 20, 0.70).move((0, y - 0.05 - 0.17, 2.88), z=-Y))
    for s in (-1, 1):
        for k, (x, z, r) in enumerate(((0.52, 2.36, 0.085), (0.33, 2.29, 0.060))):
            body, light = K.lamp(r, 0.12)
            out += [q.move((x * s, y - 0.14, z), z=(0.10 * s, -1.0, -0.22)) for q in (body, light)]
    return Part.join(out)


def bridge():
    """What shows behind the panes: a lit ceiling, a floor, desks, the backs of the chairs."""
    y = np.linspace(-9.75, -7.0, 24)
    b = HA.point(*lay(y - P.HEAD_FROM, 2.0).T)
    c = HA.point(*lay(y - P.HEAD_FROM, 2.9).T)
    roof = np.stack([b[:, 0] - 0.24, y, b[:, 2] - 0.10], 1)
    floor = np.stack([c[:, 0] - 0.10, y, c[:, 2] - 0.08], 1)
    out = []
    for e, m, d in ((roof, "glow", -1), (floor, "inside", 1)):
        r = ribbon(np.stack([e, e * (-1, 1, 1)], 1), m, 0.5, ends=False)
        if r.n[:, 2].mean() * d < 0:
            r.n, r.faces = -r.n, [(k, t[:, ::-1], f[:, ::-1]) for k, t, f in r.faces]
        out.append(r)
    for s in (-1, 1):
        for y in (-9.0, -8.55, -8.1, -7.7):
            x = s * float(np.interp(y, [-9.3, -7.5], [0.72, 1.35]))
            out.append(box((0.10, 0.30, 0.16), 0.01, "frame").move((x, y, 2.92)))
            out.append(box((0.012, 0.24, 0.10), 0.002, "screen").move((x - 0.03 * s, y, 3.05), z=Z, x=(1, 0, 0)))
            out.append(box((0.09, 0.09, 0.24), 0.02, "rubber").move((x - 0.24 * s, y, 2.98)))
    return Part.join(out)


# ------------------------------------------------------------------------- the snout
def snout_line(n):
    """Points of its middle line, its way and its top side."""
    p = K.spread(P.SNOUT, n)
    t = unit(np.gradient(p, axis=0))
    return p, t, np.cross(X, t) * -1.0


def ring(r, w):
    """One vertebra of the snout, z along it: a flared band with ribs, two hinges, guides for the lines."""
    out = [lathe([(0.86 * r, -0.62 * w), (0.97 * r, -0.62 * w), (1.00 * r, -0.50 * w), (1.05 * r, 0.02 * w), (1.115 * r, 0.40 * w), (1.115 * r, 0.52 * w), (0.99 * r, 0.52 * w), (0.94 * r, 0.10 * w)], 44, 0.008, "paint", 0.3 + 0.4 * rng.uniform()),
           lathe([(1.10 * r, 0.38 * w), (1.15 * r, 0.38 * w), (1.15 * r, 0.54 * w), (1.10 * r, 0.54 * w)], 44, 0.006, "frame")]
    a = np.radians(np.arange(0, 360, 30) + 15)
    out.append(K.copies(box((0.045, 0.030, 0.92 * w), 0.006, "frame"), np.c_[1.055 * r * np.cos(a), 1.055 * r * np.sin(a), np.full(12, -0.04 * w)], np.c_[np.cos(a), np.sin(a), 0 * a], np.c_[-np.sin(a), np.cos(a), 0 * a], np.tile(Z, (12, 1))))
    for s in (-1, 1):
        out.append(lathe([(0, -0.02), (0.105, -0.02), (0.105, 0.045), (0.075, 0.07), (0, 0.07)], 22, 0.006, "bronze").move((1.06 * r * s, 0, 0.46 * w), z=X * s))
        out.append(box((0.055, 0.14, 0.60 * w), 0.012, "armour").move((1.10 * r * s, 0, 0.12 * w)))
    return Part.join(out)


def snout():
    """The whole snout: rings, the pleated hose inside them, rams, lines. `bend`: which ring each point follows; between two of them it is a
    number between theirs."""
    n = P.RINGS
    p, t, u = snout_line(n * 8 + 1)
    out, bend = [], []
    L = float(np.sum(np.linalg.norm(np.diff(p, axis=0), axis=1)))
    w = L / n
    k = np.linspace(0, 1, len(p))
    r = np.interp(k, [0, 1], P.SNOUT_R)

    def add(part, follows=None):
        """follows: a ring; None: the nearest place on the middle line."""
        if follows is None:
            near = np.argmin(np.linalg.norm(part.v[:, None, 1:] - p[None, :, 1:], axis=2), 1)
            follows = np.clip(near / 8 - 0.5, 0, n - 1)
        out.append(part)
        bend.append(np.broadcast_to(np.asarray(follows, float), (len(part.v),)))

    pleat = 0.80 * r + 0.045 * np.cos(np.arange(len(p)) * 2 * np.pi / 4)
    add(tube(p, pleat, 40, "rubber", up=u, caps=False))
    mid = [i * 8 + 4 for i in range(n)]
    for j, i in enumerate(mid):
        add(ring(r[i], w).move(p[i], z=t[i], x=X), j)
    for j, (a, b) in enumerate(zip(mid[:-1], mid[1:])):                # rams between neighbours, above and below
        for s in (-1, 1):
            for v in (0.74, -0.74):
                q0 = p[a] + X * s * r[a] * 0.80 + u[a] * r[a] * v * 1.14 + t[a] * 0.10 * w
                q1 = p[b] + X * s * r[b] * 0.80 + u[b] * r[b] * v * 1.14 + t[b] * 0.20 * w
                for half, q in zip(ram(q0, q1, 0.046, 0.55, X, "paint_dark"), (j, j + 1)):
                    add(half, q)
    for s in (-1, 1):
        for v, m, d in ((0.32, "rubber", 0.040), (0.10, "bronze", 0.030), (-0.30, "rubber", 0.040)):
            q = [p[i] + X * s * (1.18 * r[i] + d) * np.sqrt(1 - v * v) + u[i] * v * 1.2 * r[i] for i in range(2, len(p), 4)]
            add(tube(K.spread(q, 90), d, 10, m, caps=False))
    whole = Part.join(out)
    whole.bend = np.concatenate(bend)
    return whole


# ------------------------------------------------------------------------- the funnel
_R, _H = np.array(P.FUNNEL_LINE).T
_D = np.r_[0, np.cumsum(np.hypot(np.diff(_R), np.diff(_H)))]
TURN = 1.2                    # radius at which the map of the funnel is true


def _bell(u, v, up=0.0):
    a = np.asarray(u, float) / TURN
    r, h = np.interp(v, _D, _R), np.interp(v, _D, _H)
    return np.stack([P.FUNNEL[0] + r * np.sin(a), P.FUNNEL[1] - r * np.cos(a), h], -1)


BELL = Chart(_bell)
BELL.out = lambda p: p - np.array([*P.FUNNEL, 0.0])


def funnel():
    """The bell that covers the sand it sucks: twelve plates between ribs, a heavy rim, motors, a walkway round its neck."""
    out = []
    n = 12
    step = 2 * np.pi * TURN / n
    end = _D[-1]
    for i in range(n):
        g = rect((i + 0.5) * step - step / 2 + 0.05, 0.02, (i + 0.5) * step + step / 2 - 0.05, end - 0.02)
        cuts = [[(-1, end * k), (20, end * k)] for k in ((0.36, 0.70) if i % 2 else (0.48, 0.80))]
        out.append(K.plates(BELL, g, cuts, (), "paint", h=0.12, gap=0.010, thick=0.04, r=rng))
        v = np.linspace(0, end, 16)                                    # ribs
        p = _bell(np.full(16, i * step), v)
        a = i * step / TURN
        o = np.array([np.sin(a), -np.cos(a), 0.0])
        side = np.array([np.cos(a), np.sin(a), 0.0])
        out.append(K.beam(p + Z * 0.02 + o * 0.02, 0.040, np.interp(v / end, [0, .5, 1], [.05, .085, .06]), side=side, mat="armour", tone=0.45))
        c = p[-1]
        out.append(lathe([(0, 0), (0.115, 0), (0.115, 0.05), (0.09, 0.08), (0.09, 0.26), (0.06, 0.30), (0, 0.30)], 22, 0.008, "paint_dark").move(np.array([*P.FUNNEL, 0.30]) + np.array([np.sin(a + 0.26), -np.cos(a + 0.26), 0]) * 1.77))
        q = np.array([*P.FUNNEL, 0.24]) + np.array([np.sin(a + 0.26), -np.cos(a + 0.26), 0]) * 1.895
        out.append(box((0.16, 0.020, 0.045), 0.004, "glow").move(q, y=np.array([np.sin(a + 0.26), -np.cos(a + 0.26), 0]), z=Z))
    c = (*P.FUNNEL, 0.0)
    out.append(lathe([(1.62, 0.16), (1.87, 0.16), (1.89, 0.20), (1.89, 0.29), (1.82, 0.34), (1.66, 0.36), (1.62, 0.16)], 84, 0.012, "armour", 0.4).move(c))
    out.append(ring_of(bolt(0.024, 0.017), 48, 1.755).move((c[0], c[1], 0.345)))
    out.append(lathe([(0.49, 1.40), (0.66, 1.40), (0.68, 1.44), (0.68, 1.54), (0.62, 1.60), (0.49, 1.60)], 48, 0.010, "steel").move(c))
    out.append(ring_of(bolt(0.024, 0.017), 18, 0.62).move((c[0], c[1], 1.60)))
    out.append(lathe([(1.70, 0.20), (1.40, 0.52), (0.46, 1.35)][::-1], 60, 0.0, "inside").move(c))
    a = np.linspace(0, 2 * np.pi, 49)                                  # the walkway, on the neck
    q = np.c_[c[0] + 0.98 * np.sin(a), c[1] - 0.98 * np.cos(a), np.full(49, 1.10)]
    out.append(K.catwalk(q, 0.20, rails=(True, True), every=0.26))
    for b in a[:-1:4]:
        o = np.array([np.sin(b), -np.cos(b), 0])
        out.append(rod(np.array(c) + o * 1.05 + Z * 1.08, np.array(c) + o * 0.98 + Z * 0.90, 0.014, 6, "frame", 0.0))
    o = np.array([1.0, 0.0, 0])
    out.append(K.ladder(np.array(c) + o * 1.93 + Z * 0.30, np.array(c) + o * 1.13 + Z * 1.10, Y, cage=False))
    return Part.join(out)


def crown():
    """The ring that turns under the funnel, and its teeth: they break the crust. About the funnel's axis, z from the sand."""
    out = [lathe([(1.62, 0.05), (1.80, 0.05), (1.84, 0.08), (1.84, 0.145), (1.62, 0.145), (1.62, 0.05)], 84, 0.010, "steel")]
    n = 36
    t = np.linspace(0, 1, 9)
    for i in range(n):
        a = 2 * np.pi * i / n
        o, s = np.array([np.cos(a), np.sin(a), 0]), np.array([-np.sin(a), np.cos(a), 0])
        q = np.array([o * (1.80 + 0.17 * k - 0.05 * k * k) + s * 0.15 * k * k + Z * (0.10 - 0.02 * k - 0.15 * k * k) for k in t])
        h = np.interp(t, [0, .3, 1], [.050, .052, .006])
        out.append(K.beam(q, 0.75 * h, h, cut=0.25, mat="titan" if i % 3 else "armour", tone=0.4))
        out.append(box((0.10, 0.12, 0.09), 0.012, "frame").move(o * 1.83 + Z * 0.10, x=o, z=Z))
    return Part.join(out)


# ------------------------------------------------------------------------- the mandibles
def jaw_line(n=200):
    """Middle line of the left mandible, its side (away from the funnel) and its half width."""
    p = K.spread(P.MANDIBLE, n)
    t = unit(np.gradient(p, axis=0))
    s = unit(np.cross(t, Z))
    s = s if s[n // 2, 0] > 0 else -s
    return p, t, s, np.interp(np.linspace(0, 1, n), *P.MANDIBLE_HALF)


def chain_path(lift=-0.10, out=0.045):
    """The closed line along which the cutters run: down one side of the mandible, round its point, back along the other."""
    p, t, s, w = jaw_line()
    k = int(P.MANDIBLE_DRIVE * len(p))
    a, b = p[k:-2] + s[k:-2] * (w[k:-2, None] + out), p[k:-2] - s[k:-2] * (w[k:-2, None] + out)
    tip = p[-1] + t[-1] * 0.10
    r = w[k] + out
    turn = np.array([p[k] - t[k] * r * np.sin(f) * 0.9 - s[k] * r * np.cos(f) for f in np.linspace(0, np.pi, 14)[1:-1]])
    q = np.concatenate([a, tip[None], b[::-1], turn]) + Z * lift
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.r_[q, q[:1]], axis=0), axis=1))]
    u = np.linspace(0, d[-1], 721)[:-1]
    e = np.r_[q, q[:1]]
    return np.stack([np.interp(u, d, e[:, i]) for i in range(3)], 1), d[-1]


def cutter():
    """One link of the chain: x along it, y out of the mandible, z up. Its tooth is a spade that throws the sand back."""
    link = soften(rect(-0.088, -0.042, 0.088, 0.042), 0.02)
    out = [plate(link, 0.026, 0.004, "steel", step=0.3).move((0, 0, z)) for z in (-0.045, 0.045)]
    out += [rod((x, 0, -0.065), (x, 0, 0.065), 0.020, 8, "chrome", 0.002) for x in (-0.066,)]
    g = Polygon([(-0.070, 0.0), (0.070, 0.0), (0.050, 0.16), (0.095, 0.27), (0.020, 0.235), (-0.045, 0.13)])
    out.append(plate(soften(g, 0.008), 0.080, 0.012, "titan", 0.4, step=0.3).move((0, 0.02, 0)))
    return Part.join(out)


CUTTERS = 64


def chain(shift=0.0):
    """The chain of the left mandible, in place, once it has run by `shift` (1: once round)."""
    q, L = chain_path()
    n = len(q)
    u = ((np.arange(CUTTERS) / CUTTERS + shift) % 1.0) * n
    f = lambda v: np.stack([np.interp(v % n, np.arange(n + 1), np.r_[q[:, i], q[:1, i]]) for i in range(3)], 1)
    c, d = f(u), unit(f(u + 2) - f(u - 2))
    y = unit(np.cross(Z, d))
    m = jaw_line()[0]
    near = m[np.argmin(np.linalg.norm(c[:, None, :2] - m[None, :, :2], axis=2), 1)]
    s = np.sign(np.sum(y * (c - near), 1))
    s = np.sign(np.sum(s)) if abs(np.sum(s)) > 0 else 1.0
    y = y * s
    return K.copies(cutter(), c, d, y, np.cross(d, y))


def mandible():
    """The left mandible: a curved bar, a ridged guard on top, tusks on its inner side, the motor of the chain, its root."""
    p, t, s, w = jaw_line()
    n = len(p)
    k = np.linspace(0, n - 1, 60).astype(int)
    out = [K.beam(p[k] - Z * 0.02, w[k], np.interp(k / n, [0, .3, 1], [.17, .15, .05]), side=None, cut=0.16, mat="frame", tone=0.4)]
    g = np.linspace(4, n - 1, 60).astype(int)
    out.append(K.shield(p[g] + Z * 0.15, np.maximum(w[g] * 0.94 - 0.01, 0.012), np.interp(g / n, [0, .15, .6, 1], [.12, .20, .15, .01]), s[g], np.tile(Z, (60, 1)), 0.045, tone=0.35))
    for i in range(6, 54, 4):
        for e in (-1, 1):
            q = g[i]
            out.append(bolt(0.020, 0.014).move(p[q] + Z * 0.165 + s[q] * e * (w[q] * 0.94 - 0.055), z=unit(Z + s[q] * e * 0.3)))
    for f, L in ((0.40, 0.52), (0.52, 0.62), (0.64, 0.62), (0.76, 0.52), (0.87, 0.38)):                          # tusks
        i = int(f * n)
        a = p[i] - s[i] * w[i] * 0.55 + Z * 0.13
        q = K.spread([a, a - s[i] * (w[i] * 0.45 + 0.42 * L) + t[i] * 0.10 * L + Z * 0.05, a - s[i] * (w[i] * 0.45 + 0.86 * L) + t[i] * 0.42 * L - Z * 0.02, a - s[i] * (w[i] * 0.45 + 1.0 * L) + t[i] * 0.86 * L - Z * 0.12], 18)
        h = np.interp(np.linspace(0, 1, 18), [0, .35, 1], [.105, .085, .006])
        out.append(K.beam(q, h, 0.8 * h, cut=0.28, mat="armour", tone=0.45))
    i = int(P.MANDIBLE_DRIVE * n)                                      # the drum that drives the chain
    c = p[i] + t[i] * 0.02
    out.append(lathe([(0, -0.20), (0.30, -0.20), (0.33, -0.17), (0.33, 0.0), (0, 0.0)], 34, 0.010, "steel").move(c))
    out.append(lathe([(0, 0.18), (0.25, 0.18), (0.25, 0.42), (0.20, 0.50), (0.11, 0.53), (0, 0.53)], 34, 0.012, "paint_dark").move(c))
    out.append(ring_of(box((0.03, 0.022, 0.20), 0.004, "frame"), 16, 0.255).move(c + Z * 0.32))
    # its root: the pin, the lever that the ram pushes
    r = np.array(P.MANDIBLE[0])
    out.append(lathe([(0, -0.30), (0.17, -0.30), (0.17, 0.42), (0, 0.42)], 28, 0.010, "chrome").move(r))
    out.append(lathe([(0.17, -0.19), (0.36, -0.19), (0.36, 0.19), (0.17, 0.19), (0.17, -0.19)], 34, 0.015, "armour").move(r))
    e = r + (0.62, 0.42, 0.0)
    out.append(K.beam(np.array([r + (0.10, 0.05, 0), e]), np.array([.20, .12]), np.array([.12, .10]), mat="frame"))
    out.append(rod(e - Z * 0.20, e + Z * 0.20, 0.055, 16, "chrome"))
    body, light = K.lamp(0.075, 0.11)
    for f in (0.20, 0.47):
        i = int(f * n)
        z = unit(-s[i] * 0.7 + t[i] * 0.7 - Z * 0.35)
        out += [q.move(p[i] + Z * 0.40 + s[i] * 0.05, z=z) for q in (body, light)]
        out.append(rod(p[i] + Z * 0.2 + s[i] * 0.05, p[i] + Z * 0.38 + s[i] * 0.05, 0.022, 8, "frame", 0.0))
    return Part.join(out)


JAW_RAM = np.array([(2.42, -6.70, 1.55), np.array(P.MANDIBLE[0]) + (0.62, 0.42, 0.0)])                      # its pins: on the hull, on the lever of the mandible


def jaw_mount():
    """What holds the pin of the left mandible, fixed under the head; the body of its ram; the rod of its ram."""
    r = np.array(P.MANDIBLE[0])
    out = []
    for z in (-0.27, 0.27):
        g = Point(0, 0).buffer(0.34, quad_segs=12).union(Polygon([(-0.34, 0.0), (-1.20, 0.40), (-1.20, 1.55), (0.30, 1.55), (0.34, 0.0)]))
        out.append(plate(soften(largest(g), 0.05), 0.11, 0.015, "armour", 0.4, step=0.14).move(r + Z * z, x=X, y=Y))
        out.append(lathe([(0, 0), (0.24, 0), (0.24, 0.05), (0.16, 0.09), (0, 0.09)], 28, 0.008, "bronze").move(r + Z * (z + 0.055 * np.sign(z)), z=Z * np.sign(z)))
    return Part.join(out), *ram(*JAW_RAM, 0.10, 0.56, Z, "paint_dark")
