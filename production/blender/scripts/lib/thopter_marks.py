"""Markings of the ornithopter, cut to the sheets they are painted on.

A number, claw marks on the shoulder, a collar of rust, spots along the tail like those of a dragonfly, stencils in a
made-up script, an emblem of our own: a sun going down behind two dunes. Each mark is a film of
paint half a millimetre thick, laid over the sheets; its material wears it off.
"""
from __future__ import annotations

import numpy as np
import shapely
from shapely.affinity import rotate, scale, translate
from shapely.geometry import LineString, Point, Polygon, box as rect
from shapely.ops import unary_union

import thopter_plan as P
from hull_parts import HATCH, HULL, SA, SIDE, on_side, rib, sg
from parts import Part, _flat, sheet, soften


# ------------------------------------------------------------------------- drawing
def stroke(points, w, cap="flat"):
    return LineString(points).buffer(w / 2, cap_style=cap, join_style="mitre", quad_segs=6)


def arc(cx, cy, r, a0, a1, n=14):
    t = np.radians(np.linspace(a0, a1, n))
    return np.c_[cx + r * np.cos(t), cy + r * np.sin(t)]


def digit(d):
    """Stencil figures, one unit high."""
    w = 0.165
    if d == "0":
        o = soften(rect(0, 0, 0.60, 1), 0.26)
        return o.difference(soften(rect(w, w * 0.92, 0.60 - w, 1 - w * 0.92), 0.13)).difference(rect(0.272, -1, 0.328, 2))
    if d == "4":
        g = unary_union([Polygon([(0.30, 1), (0.47, 1), (0.165, 0.375), (0.0, 0.375)]), rect(0.0, 0.225, 0.66, 0.375), rect(0.37, 0, 0.37 + w, 0.62)])
        return g.difference(rect(0.315, 0.1, 0.355, 0.5))
    raise KeyError(d)


W_ = 0.115
_GLYPHS = [                                                            # strokes of the made-up script, in a cell one unit high
    [((0.10, 0), (0.10, 1)), arc(0.10, 0.62, 0.34, 90, -40)], [((0.5, 0), (0.5, 0.62)), arc(0.28, 0.62, 0.22, 0, 180), "d0.28,0.18"],
    [((0, 0.06), (0.55, 0.06)), ((0.28, 0.06), (0.28, 0.70)), "d0.28,0.95"], [arc(0.32, 0.36, 0.30, 40, 320), "d0.40,0.92"],
    [((0, 0.94), (0.52, 0.94), (0.10, 0.06))], [((0.06, 0), (0.06, 0.72)), ((0.50, 0.28), (0.50, 1)), ((0.06, 0.40), (0.50, 0.62))],
    [arc(0.28, 0.70, 0.24, -90, 180), ((0.28, 0.46), (0.28, 0))], [((0, 0.5), (0.56, 0.5)), "d0.14,0.86", "d0.42,0.14"],
    [((0.06, 1), (0.06, 0.30)), arc(0.30, 0.30, 0.24, 180, 360), ((0.54, 0.30), (0.54, 0.55))], [((0.28, 0), (0.28, 1)), ((0, 0.72), (0.28, 0.72)), ((0.28, 0.28), (0.56, 0.28))],
    [arc(0.0, 0.5, 0.46, -80, 80), ((0.10, 0.5), (0.46, 0.5))], [((0, 0.06), (0.28, 0.94), (0.56, 0.06)), "d0.28,0.30"]]


def script(n, seed):
    """n signs in a row, one unit high."""
    rng = np.random.default_rng(seed)
    out, x = [], 0.0
    for k in rng.integers(0, len(_GLYPHS) + 2, n):
        if k >= len(_GLYPHS):
            x += 0.34
            continue
        for s in _GLYPHS[k]:
            g = Point([float(v) for v in s[1:].split(",")]).buffer(0.075, quad_segs=5) if isinstance(s, str) else stroke(s, W_)
            out.append(translate(g, x, 0))
        x += 0.80
    return unary_union(out)


def emblem():
    """The sun behind two dunes, two units across."""
    sun = Point(0, 0.10).buffer(0.62, quad_segs=24).intersection(rect(-2, 0.06, 2, 2))
    ray = unary_union([stroke([(0.72 * np.cos(a), 0.10 + 0.72 * np.sin(a)), (0.96 * np.cos(a), 0.10 + 0.96 * np.sin(a))], 0.075) for a in np.radians(np.arange(18, 163, 24))])
    x = np.linspace(-1, 1, 41)
    a = Polygon(np.r_[np.c_[x, -0.02 - 0.20 * np.sin(1.5 * x + 0.6)], np.c_[x, -0.20 - 0.24 * np.sin(1.5 * x + 0.45)][::-1]]).buffer(0)
    b = Polygon(np.r_[np.c_[x * 0.72 + 0.10, -0.42 - 0.13 * np.sin(2.2 * x)], np.c_[x * 0.72 + 0.10, -0.56 - 0.15 * np.sin(2.2 * x - 0.2)][::-1]]).buffer(0)
    dune = unary_union([a, b])
    return unary_union([sun, ray]).difference(a.buffer(0.075)).union(dune)


def arrow():
    return Polygon([(0, 0.17), (0.62, 0.17), (0.62, 0.42), (1.25, 0), (0.62, -0.42), (0.62, -0.17), (0, -0.17)])


def at_(g, size, x, y, side, down=False, turn=0.0):
    """Sets a drawing on a map: size, place of its lower left corner, side of the craft (so that it reads both ways)."""
    g = scale(rotate(g, turn, origin=(0, 0)), side * size, -size if down else size, origin=(0, 0))
    return translate(g, x, y)


def level(chart, x, y):
    """Turn, on a map, that sets a drawing level at this place (degrees), for the left side."""
    e = 1e-3
    p, a, b = (chart.point(np.array([x + i]), np.array([y + j]))[0] for i, j in ((0, 0), (e, 0), (0, e)))
    J = np.stack([a - p, b - p], 1) / e
    return float(np.degrees(np.arctan2(*np.linalg.lstsq(J, np.array([0, 1.0, 0]), rcond=None)[0][::-1])))


# ------------------------------------------------------------------------- painting
def paint(sheets, chart, shape, mat, over=0.0006):
    """Lays a shape drawn on a map over the sheets of that map."""
    out = []
    shapely.prepare(shape)
    for p in _flat(sheets):
        if getattr(p, "chart", None) is not chart or p.faces[0][0] not in ("paint", "paint_dark", "armour"):
            continue
        g, back = p.outline
        to = lambda r: back(np.array(r.coords)[:-1])
        g = g.buffer(-0.0065)
        for g in getattr(g, "geoms", [g]):
            if g.is_empty:
                continue
            m = Polygon(to(g.exterior.segmentize(0.03)), [to(k.segmentize(0.03)) for k in g.interiors]).buffer(0)
            if not shape.intersects(m):
                continue
            k = shape.intersection(m)
            for c in getattr(k, "geoms", [k]):
                if c.geom_type == "Polygon" and c.area > 2e-5:
                    q = sheet(chart, c, 0, 0, 0.0002, 0.0003, p.lift + over, h=0.06, rise=p.rise, tone=float(p.marks["tone"][0]), mat=mat, step=0.022, least=0.0)
                    if q is not None:
                        out.append(q)
    return out


def _band(k0, k1, g0, g1):
    return Polygon(np.r_[rib(k0, g0, g1), rib(k1, g0, g1)[::-1]]).buffer(0)


def hull(head, thorax, shields, side):
    """Marks of one flank. side: 1 left, -1 right (drawn on the left maps, mirrored afterwards)."""
    out = []
    rust, dark = [], []
    place = lambda s, g: (s + P.LEAN * (0.5 - float(HULL.share(s, g))), float(HULL.share(s, g) * HULL.girth(s)))
    # head: the number behind the low windows, a line of script under it
    number = unary_union([digit("0"), translate(digit("4"), 0.76, 0)])
    number = translate(number, -0.71, -0.5)
    signs = script(9, 3)
    signs = translate(signs, -signs.bounds[2] / 2, -0.5)
    for g, size, s, f in ((number, 0.36, 2.92, 3.40), (signs, 0.046, 2.94, 3.72)):
        x, y = on_side(sg([(s, f), (s, f)], 1))[0]
        out += paint(head, SIDE, translate(rotate(scale(g, side * size, size, origin=(0, 0)), level(SIDE, x, y), origin=(0, 0)), x, y), "mark_dark")
    # a collar of rust behind the neck, claw marks on the first plate of the shoulder
    rust.append(_band(4.02, 4.17, 1.06, 2.94))
    dark.append(_band(4.20, 4.225, 1.06, 2.94))
    claws = []
    for k in range(3):
        a = 4.92 + 0.20 * k
        claws.append(Polygon(np.r_[rib(a, 1.30, 2.55, 0.30, 40), rib(a + 0.105, 1.42, 2.40, 0.30, 40)[::-1]]).buffer(0))
    out += paint(shields[:1], SA, unary_union(claws), "mark_rust")
    # emblem behind the gills
    s, a = place(9.70, 3.30)
    dark.append(at_(emblem(), 0.215, s, a, side, True))
    # door: frame around the handle, arrow, script; the stencils of the bays
    s, a = place(8.30, 3.58)
    dash = Polygon(soften(rect(-0.145, -0.205, 0.145, 0.205), 0.04).exterior, [soften(rect(-0.130, -0.190, 0.130, 0.190), 0.03).exterior])
    cuts = unary_union([rect(-1, y - 0.012, 1, y + 0.012) for y in np.arange(-0.17, 0.18, 0.085)] + [rect(x - 0.012, -1, x + 0.012, 1) for x in (-0.06, 0.06)])
    rust.append(translate(dash.difference(cuts), s, a))
    dark.append(at_(script(6, 8), 0.036, s - 0.115 * side, a + 0.275, side, True))
    rust.append(at_(arrow(), 0.090, s - 0.125 * side, a + 0.350, side, True))
    for i, (n, g) in enumerate(HATCH.items()):
        if n.startswith(("step", "louvre")):
            continue
        b = g.bounds
        c = g.centroid
        x0 = g.intersection(LineString([(b[0] - 1, b[1] + 0.110), (b[2] + 1, b[1] + 0.110)])).bounds
        k = 5 + i % 3
        dark.append(at_(script(k, 20 + i), 0.036, x0[0] + 0.085 if side > 0 else x0[2] - 0.085, b[1] + 0.130, side, True))
        dark.append(at_(script(k + 3, 40 + i), 0.022, x0[0] + 0.082 if side > 0 else x0[2] - 0.088, b[1] + 0.172, side, True))
        if n.startswith("drive"):                                      # turning machinery behind this door
            tri = Polygon([(0, 0), (1.1, 0), (0.55, 0.95)])
            tri = tri.difference(tri.buffer(-0.12, join_style="mitre")).union(stroke([(0.55, 0.30), (0.55, 0.60)], 0.10)).union(Point(0.55, 0.20).buffer(0.055))
            rust.append(at_(tri, 0.120, c.x - 0.066 * side, c.y + 0.06, side, True))
    for s, g in ((4.36, 1.42), (10.42, 1.40)):                         # filler caps
        a = float(HULL.share(s, g) * HULL.girth(s))
        rust.append(Point(s, a).buffer(0.118, quad_segs=20).difference(Point(s, a).buffer(0.103, quad_segs=20)).difference(rect(s - 0.02, a - 1, s + 0.02, a + 1)))
        dark.append(at_(script(4, int(s * 10)), 0.028, s - 0.048 * side, a + 0.165, side, True))
    # hips: a ring that tells how far the leg swings
    for l, d in P.LEGS.items():
        s, a = d["s"], d["f"] * HULL.girth(d["s"])
        k = P.LEG_SCALE
        ring = Point(s, a).buffer(0.330 * k, quad_segs=24).difference(Point(s, a).buffer(0.316 * k, quad_segs=24))
        tick = unary_union([rotate(rect(s + 0.300 * k, a - 0.004, s + 0.346 * k, a + 0.004), t, origin=(s, a)) for t in range(0, 360, 15)])
        dark.append(unary_union([ring.difference(rect(s - 1, a, s + 1, a + 1)), tick.difference(rect(s - 1, a, s + 1, a + 1))]))
    out += paint(thorax, SA, unary_union(rust), "mark_rust") + paint(thorax, SA, unary_union(dark).difference(unary_union(rust).buffer(0.004)), "mark_dark")
    return Part.join(out)


def tail(i, sheets):
    """Spots of ring i, on its left half: long drops, shorter towards the end."""
    p0 = next(p for p in _flat(sheets) if getattr(p, "chart", None) is not None and p.faces[0][0] == "paint")
    chart, skin = p0.chart, P.tail_segment(i)[0]
    a = P.TAIL_FROM + sum(P.TAIL_LENGTHS[:i])
    L = P.TAIL_LENGTHS[i]
    t = np.linspace(0, 1, 40)
    s = a + 0.13 + (L - 0.30) * t
    w = 0.060 * np.sin(np.pi * t ** 0.62) ** 0.8
    G = skin.girth(s)
    m = 0.5 * (skin.share(s, 1.0) + skin.share(s, 2.0))
    drop = Polygon(np.r_[np.c_[s, (m - w) * G], np.c_[s, (m + w * 0.9) * G][::-1]]).buffer(0)
    out = paint(sheets, chart, drop, "mark_rust") if i < 6 else []
    if i == 2:
        k = Polygon(np.r_[np.c_[s, 0.62 * G], np.c_[s, 0.632 * G][::-1]]).buffer(0)
        out += paint(sheets, chart, k, "mark_dark")
    return Part.join(out)
