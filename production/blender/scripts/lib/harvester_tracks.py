"""Legs and tracks of the harvester: six legs bent like those of an insect, that hold the hull level; each stands on its own pair of belts."""
from __future__ import annotations

import numpy as np
from shapely.affinity import scale
from shapely.geometry import Point, Polygon, box as rect
from shapely.ops import linemerge

import harvester_plan as P
import yard as K
from parts import Part, actuator, bolt, box, hose, largest, lathe, plate, ram, ribbon, ring_of, rod, soften, tube, unit

X, Y, Z = np.eye(3)
T = P.TRACK
BELT = (T["gap"] + T["belt"]) / 2                                      # each belt runs this far from the middle of its unit
WHEEL, HIGH, REACH = T["big"], T["axle"], T["wheels"]
HALF = T["gap"] / 2 + T["belt"] + 0.06                                 # half width of a unit, up to its skirt
disc = lambda r, z, seg=32, mat="steel", c=0.004: lathe([(0, z[0]), (r, z[0]), (r, z[1]), (0, z[1])], seg, c, mat)


# ------------------------------------------------------------------------- the belts
def shoe():
    """One shoe: x across, y along the belt, z away from the wheels. It turns about the hinges at both ends."""
    w, p = T["belt"], P.PITCH
    out = [plate(soften(rect(-w / 2, -0.47 * p, w / 2, 0.45 * p), 0.010), 0.034, 0.006, "tread", 0.5, step=0.4).move((0, 0, 0.032))]
    for s in (-1, 1):                                                  # two bars that bite the sand, in an arrow
        out.append(box((0.50 * w, 0.040, 0.046), 0.010, "tread", 0.8).move((s * 0.245 * w, -0.004, 0.066), z=Z, x=(1, 0.20 * s, 0)))
        out.append(box((0.045, 0.72 * p, 0.050), 0.008, "tread", 0.7).move((s * 0.475 * w, 0, 0.040)))
        horn = Polygon([(-0.062, 0.02), (0.062, 0.02), (0.026, -0.110), (-0.026, -0.110)])
        out.append(plate(horn, 0.034, 0.006, "steel", step=0.3).move((s * 0.045, 0, 0), x=Y, y=Z))
    for y, spans in ((-0.5 * p, ((-0.92, -0.62), (-0.16, 0.16), (0.62, 0.92))), (0.5 * p, ((-0.58, -0.20), (0.20, 0.58)))):
        out += [rod((a * w / 2, y, 0), (b * w / 2, y, 0), 0.026, 8, "steel", 0.004) for a, b in spans]
    return Part.join(out)


def links(shift=0.0, n=T["shoes"]):
    """Where every shoe of a belt stands once it has run by `shift`: middle, way and outside, as (y, z)."""
    q, L = P.track_loop()
    u = (np.arange(n) * L / n + shift) % L
    k = np.linspace(0, L, len(q) + 1)
    h = np.stack([np.interp(u, k, np.r_[q[:, i], q[:1, i]]) for i in (0, 1)], 1)
    b = np.roll(h, -1, 0)
    d = unit(b - h)
    return (h + b) / 2, d, np.stack([d[:, 1], -d[:, 0]], 1)


def belts(shift=0.0):
    """Both belts of a unit, on its own axes: x outwards, y towards the tail, z up from the sand."""
    c, d, n = links(shift)
    flat = lambda q, x=0.0: np.c_[np.full(len(q), x), q]
    y, z = flat(d), flat(n)
    one = shoe()
    return Part.join([K.copies(one, flat(c, x), np.cross(y, z), y, z) for x in (-BELT, BELT)])


def toothed():
    """The wheel that drives a belt: two toothed crowns on a drum. Its axis is x."""
    n, r = T["teeth"], WHEEL
    a = 2 * np.pi / n
    pts = [((k + f) * a, q) for k in range(n) for f, q in ((0.0, r - 0.034), (0.20, r - 0.022), (0.36, r + 0.050), (0.64, r + 0.050), (0.80, r - 0.022))]
    g = Polygon([(q * np.cos(t), q * np.sin(t)) for t, q in pts])
    for k in range(7):
        t = 2 * np.pi * k / 7
        g = g.difference(Point(0.275 * np.cos(t), 0.275 * np.sin(t)).buffer(0.066, quad_segs=7))
    crown = plate(g, 0.055, 0.008, "steel", step=0.2)
    out = [crown.move((0, 0, z)) for z in (-0.165, 0.165)]
    out.append(lathe([(0, -0.23), (0.15, -0.23), (0.17, -0.20), (0.17, 0.20), (0.15, 0.23), (0, 0.23)], 28, 0.008, "frame"))
    out.append(ring_of(bolt(0.016, 0.012), 10, 0.195).move((0, 0, 0.192)))
    return Part.join(out).move((0, 0, 0), z=X)


def smooth():
    """The wheel in front, that keeps the belt tight: two rims on six spokes."""
    r = WHEEL - 0.028
    g = Point(0, 0).buffer(r - 0.02, quad_segs=14)
    for k in range(6):
        t = np.radians(np.linspace(k * 60 + 11, k * 60 + 49, 6))
        g = g.difference(soften(Polygon(np.r_[np.c_[0.335 * np.cos(t), 0.335 * np.sin(t)], np.c_[0.185 * np.cos(t), 0.185 * np.sin(t)][::-1]]), 0.02))
    out = [plate(g, 0.050, 0.006, "frame", step=0.2).move((0, 0, z)) for z in (-0.165, 0.165)]
    for s in (-1, 1):
        out.append(lathe([(r - 0.06, s * 0.165 - 0.075), (r, s * 0.165 - 0.075), (r, s * 0.165 + 0.075), (r - 0.06, s * 0.165 + 0.075), (r - 0.06, s * 0.165 - 0.075)], 44, 0.010, "steel"))
    out.append(lathe([(0, -0.24), (0.10, -0.24), (0.13, -0.21), (0.13, 0.21), (0.10, 0.24), (0, 0.24)], 26, 0.008, "steel"))
    return Part.join(out).move((0, 0, 0), z=X)


def roller(r, wide=0.23):
    """A double roller that runs on the inside of a belt."""
    p = []
    for s in (-1, 1):
        a, b = sorted((s * 0.080, s * wide))
        p.append(lathe([(0, a), (r - 0.03, a), (r, a + 0.02), (r, b - 0.02), (r - 0.03, b), (0.50 * r, b), (0.46 * r, b - 0.012), (0, b - 0.012)], 26, 0.006, "steel"))
        p.append(lathe([(0, 0), (0.30 * r, 0), (0.26 * r, 0.020), (0, 0.020)], 14, 0.003, "bronze").move((0, 0, s * wide - s * 0.012), z=(0, 0, s)))
    p.append(rod((0, 0, -0.10), (0, 0, 0.10), 0.36 * r, 14, "frame", 0.0))
    return Part.join(p).move((0, 0, 0), z=X)


ROWS = np.linspace(-T["span"], T["span"], T["rows"])
RETURN = (-0.92, 0.0, 0.92)


def wheels():
    """What turns in a unit: name -> (both wheels of an axle, where its axles stand as (y, z), radius on the belt)."""
    pair = lambda p: Part.join([p.move((BELT, 0, 0)), p.mirror().move((-BELT, 0, 0))])
    return dict(sprocket=(pair(toothed()), [(REACH, HIGH)], WHEEL), idler=(pair(smooth()), [(-REACH, HIGH)], WHEEL), roller=(pair(roller(T["small"] - 0.028)), [(y, T["low"]) for y in ROWS], T["small"]),
                back=(pair(roller(0.115)), [(y, HIGH + WHEEL - 0.028 - 0.115) for y in RETURN], 0.143))


# ------------------------------------------------------------------------- what carries the wheels
def over(gap, low, n=70):
    """Line of the guard over the belts, as (y, z): from the front to the tail, `gap` outside of the hinges, down to the height `low`."""
    q, _ = P.track_loop()
    g = Polygon(q).buffer(gap, quad_segs=30)
    top = g.exterior.intersection(rect(-9, low, 9, 9))
    line = top if top.geom_type == "LineString" else linemerge(top)
    line = max(getattr(line, "geoms", [line]), key=lambda k: k.length)
    c = np.array([line.interpolate(t, normalized=True).coords[0] for t in np.linspace(0, 1, n)])
    return c if c[0, 0] < c[-1, 0] else c[::-1]


def carriage():
    """The body of a unit: the frame between the belts, the beams and rockers inside them, the saddle on which the leg stands."""
    out = []
    y = REACH
    side = Polygon([(-y - 0.20, 0.58), (-y - 0.20, 0.88), (-1.02, 1.12), (-0.62, 1.42), (0.62, 1.42), (1.02, 1.12), (y + 0.20, 0.88), (y + 0.20, 0.58), (1.40, 0.44), (1.18, 0.20), (-1.18, 0.20), (-1.40, 0.44)])
    holes = [soften(Polygon(q), 0.05) for q in ([(-1.28, 0.60), (-1.28, 0.86), (-0.78, 1.02), (-0.78, 0.60)], [(-0.64, 0.60), (-0.64, 1.04), (-0.08, 1.20), (-0.08, 0.60)])]
    side = side.difference(holes[0]).difference(holes[1])
    side = side.difference(scale(holes[0], -1, 1, origin=(0, 0))).difference(scale(holes[1], -1, 1, origin=(0, 0)))
    out.append(plate(largest(side), 0.21, 0.014, "frame", 0.4, step=0.2).move((0, 0, 0), x=Y, y=Z))
    for s in (-1, 1):
        out += [bolt(0.020, 0.014).move((s * 0.106, q, z), z=X * s) for q in np.linspace(-1.05, 1.05, 8) for z in (0.50, 0.32)]
        for q in (-y, y):                                              # axles of the great wheels
            out.append(rod((s * 0.10, q, HIGH), (s * (BELT + 0.28), q, HIGH), 0.085, 20, "steel"))
        # beam inside the belt, and the rockers that hold the rollers two by two
        c = s * BELT
        out.append(box((0.30, 1.86, 0.24), 0.02, "frame").move((c, 0, 0.72)))
        out.append(rod((s * 0.10, -0.62, 0.72), (c, -0.62, 0.72), 0.09, 14, "frame", 0.0))
        out.append(rod((s * 0.10, 0.62, 0.72), (c, 0.62, 0.72), 0.09, 14, "frame", 0.0))
        for i in range(0, T["rows"], 2):
            m = (ROWS[i] + ROWS[i + 1]) / 2
            g = soften(Polygon([(ROWS[i] - 0.075, 0.27), (ROWS[i] + 0.02, 0.22), (m, 0.38), (ROWS[i + 1] - 0.02, 0.22), (ROWS[i + 1] + 0.075, 0.27), (ROWS[i + 1] + 0.05, 0.36), (m + 0.11, 0.66), (m - 0.11, 0.66), (ROWS[i] - 0.05, 0.36)]), 0.025)
            for k in (-1, 1):
                out.append(plate(g, 0.030, 0.006, "armour", 0.4, step=0.2).move((c + 0.262 * k, 0, 0), x=Y, y=Z))
                out.append(disc(0.060, (0, 0.034), 16, "bronze").move((c + 0.275 * k, m, 0.575), z=X * k))
            out.append(rod((c - 0.27, m, 0.575), (c + 0.27, m, 0.575), 0.045, 12, "chrome", 0.0))
        for q in RETURN:
            out.append(rod((s * 0.10, q, HIGH + WHEEL - 0.143), (c + 0.22, q, HIGH + WHEEL - 0.143), 0.036, 10, "steel", 0.0))
        for a, b in ((-0.95, -y + 0.16),):                             # the ram that keeps the belt tight
            out.append(actuator((c + 0.05, a + 0.45, 0.90), (c + 0.05, b, 0.80), 0.055, 0.6, X, "paint_dark"))
        # motor of the toothed wheel, on the outside
        out.append(lathe([(0, 0), (0.205, 0), (0.205, 0.045), (0.165, 0.070), (0.150, 0.150), (0.120, 0.165), (0, 0.165)], 30, 0.010, "paint_dark").move((c + 0.225 * s, y, HIGH), z=X * s))
        out.append(ring_of(bolt(0.017, 0.012), 9, 0.183).move((c + (0.225 + 0.047) * s, y, HIGH), z=X * s))
        out.append(lathe([(0, 0), (0.120, 0), (0.105, 0.045), (0.060, 0.060), (0, 0.060)], 24, 0.008, "bronze").move((c + 0.235 * s, -y, HIGH), z=X * s))
    # the saddle: it goes over both belts, and holds the socket of the leg
    out.append(K.beam(np.array([(-HALF + 0.02, 0, 1.385), (-0.36, 0, 1.40), (0.36, 0, 1.40), (HALF - 0.02, 0, 1.385)]), np.array([0.40, 0.52, 0.52, 0.40]), np.array([0.060, 0.085, 0.085, 0.060]), mat="armour", tone=0.45))
    out.append(lathe([(0.40, 1.44), (0.40, 1.50), (0.33, 1.56), (0.24, 1.58), (0.205, 1.53), (0, 1.40)], 36, 0.012, "steel"))
    out.append(ring_of(bolt(0.024, 0.017), 14, 0.365).move((0, 0, 1.505)))
    return Part.join(out)


def guards():
    """Armour of a unit: the guard over the belts, its treads and rails, the skirts, two spurs in front like the claws of a foot."""
    out = []
    c = over(0.125, 0.92)
    p = np.c_[np.zeros(len(c)), c]
    t = unit(np.gradient(p, axis=0))
    n = np.cross(X, t)
    n *= np.sign(n[len(n) // 2, 2])
    w = HALF
    for a, b in ((-w, -0.16), (0.16, w)):                              # two guards, one over each belt
        rows = np.stack([p + X * a, p + X * b, p + X * b + n * 0.034, p + X * a + n * 0.034], 1)
        out.append(ribbon(rows, "armour", 0.35, closed=True))
    flat = np.where(np.abs(n[:, 2]) > 0.985)[0]
    f0, f1 = p[flat[0], 1] + 0.10, p[flat[-1], 1] - 0.10
    for i in range(3, len(p) - 3, 5):                                  # ribs across
        for s in (-1, 1):
            if abs(p[i, 1]) < 0.60:
                continue
            out.append(box((w - 0.20, 0.030, 0.030), 0.005, "frame").move(p[i] + X * s * (w + 0.16) / 2 + n[i] * 0.044, x=X, z=n[i]))
    top = p[len(p) // 2, 2] + 0.034
    for s in (-1, 1):
        for a, b in ((f0, -0.60), (0.60, f1)):                         # treads for the crew, a rail outside
            out.append(box((0.34, b - a, 0.012), 0.002, "tread").move((s * (w - 0.24), (a + b) / 2, top + 0.016)))
            out.append(K.railing(np.array([(s * (w - 0.03), a, top), (s * (w - 0.03), b, top)]), 0.32))
        # skirts: five plates of armour that hang on the outside, higher at both ends so that the great wheels show
        cut = [-REACH - 0.40, -1.22, -0.42, 0.42, 1.22, REACH + 0.40]
        for i, (a, b) in enumerate(zip(cut[:-1], cut[1:])):
            m = 0.012
            lip = lambda q: float(np.interp(q, c[:, 0], c[:, 1])) + 0.02
            end = i in (0, 4)
            if end:
                k = np.linspace(a if i == 0 else a + m, b - m if i == 0 else b, 16)
                roof = np.c_[k, [lip(q) for q in k]]
                g = Polygon(np.r_[roof, [(b - m, 0.80), (b - 0.20, 0.96), (a + 0.05, 0.94)] if i == 0 else [(b - 0.05, 0.94), (a + 0.20, 0.96), (a + m, 0.80)]]).buffer(0)
            else:
                low = 0.60 if i == 2 else 0.66
                g = Polygon([(a + m, lip(a)), (b - m, lip(b)), (b - m, low + 0.12), (b - 0.14, low), (a + 0.14, low), (a + m, low + 0.12)])
            g = largest(g)
            out.append(plate(g, 0.050, 0.010, "armour", 0.3 + 0.1 * (i % 2), step=0.14).move((s * (w + 0.012), 0, 0), x=Y, y=Z))
            q = largest(g.buffer(-0.070, join_style="mitre"))
            if not q.is_empty and q.area > 0.05:
                out.append(plate(q, 0.034, 0.006, "paint", 0.25 + 0.5 * ((i * 7) % 5) / 5, step=0.14).move((s * (w + 0.046), 0, 0), x=Y, y=Z))
                e = largest(g.buffer(-0.036, join_style="mitre")).exterior
                k = max(int(e.length / 0.21), 4)
                out += [bolt(0.015, 0.010).move((s * (w + 0.037), *e.interpolate(u, normalized=True).coords[0]), z=X * s) for u in np.arange(k) / k]
        # the spurs
        x = s * BELT
        a = K.spread([(x, -REACH + 0.10, 1.42), (x, -REACH - 0.42, 1.36), (x * 1.02, -REACH - 0.74, 0.98), (x * 1.04, -REACH - 0.80, 0.50)], 26)
        h = np.interp(np.linspace(0, 1, 26), [0, .15, .55, 1], [.10, .125, .090, .010])
        out.append(K.beam(a, 1.25 * h, h, up=(0, -0.6, 0.8), cut=0.30, mat="armour", tone=0.45))
        out += [bolt(0.022, 0.016).move(a[i] + (0, -0.03, 0.105), z=(0, -0.1, 1)) for i in (1, 4)]
    # head lamps of the unit
    for s in (-1, 1):
        body, light = K.lamp(0.062, 0.10, cage=False)
        at, z = (s * 0.19, -REACH - 0.36, 1.27), unit(np.array([0.10 * s, -1.0, -0.30]))
        out += [body.move(at, z=z), light.move(at, z=z)]
    out.append(K.ladder((HALF + 0.055, REACH - 0.26, 0.10), (HALF + 0.055, REACH - 0.26, 1.34), Y, cage=False, stand=X))
    return Part.join(out)


# ------------------------------------------------------------------------- the leg
class Limb:
    """Axes of one bone of a leg: along it, across its pins, and `up`, the side turned away from the hull (or the sky)."""

    def __init__(self, a, b, pin, out):
        self.a, self.b = np.asarray(a, float), np.asarray(b, float)
        self.L = float(np.linalg.norm(self.b - self.a))
        self.x, self.n = unit(self.b - self.a), unit(pin)
        u = np.cross(self.n, self.x)
        self.u = u * np.sign(u @ np.asarray(out, float))

    def at(self, x, up=0.0, n=0.0):
        x, up, n = np.broadcast_arrays(*(np.asarray(k, float) for k in (x, up, n)))
        return self.a + x[..., None] * self.x + up[..., None] * self.u + n[..., None] * self.n


def limbs(which):
    f = P.leg_frame(which)
    return f, Limb(f["hip"], f["knee"], f["pin"], f["up"]), Limb(f["knee"], f["ankle"], f["pin"], f["out"])


def hip(which):
    """What is fixed to the hull: two heavy brackets that hold the king pin."""
    f, _, _ = limbs(which)
    k, o = f["king"], f["out"]
    out = []
    for z, h in ((1.42, 0.10), (2.66, 0.10)):
        a = k + Z * z
        ring = Point(0, 0).buffer(0.40, quad_segs=12)
        g = ring.union(Polygon([(-0.40, -0.05), (-1.15, -0.85), (-1.15, 0.85), (-0.40, 0.05)])).union(rect(-1.15, -0.55, 0.0, 0.55)).difference(Point(0, 0).buffer(0.17))
        out.append(plate(soften(largest(g), 0.05), 2 * h, 0.02, "armour", 0.4, step=0.12).move(a, x=X, y=Y))
        s = 1 if z > 2 else -1
        out.append(lathe([(0, 0), (0.245, 0), (0.245, 0.055), (0.17, 0.10), (0.17, 0.15), (0, 0.15)], 30, 0.010, "bronze").move(a + Z * s * h, z=Z * s))
        out.append(ring_of(bolt(0.026, 0.018), 10, 0.325).move(a + Z * s * h, z=Z * s))
    for s in (-1, 1):                                                  # gussets down to the hull
        out.append(K.beam(np.array([k + (-0.42, 0.50 * s, 2.60), k + (-1.00, 0.56 * s, 1.50)]), 0.06, 0.10, up=(1, 0, 0), mat="frame"))
    return Part.join(out)


def coxa(which):
    """Turns about the king pin: a drum, and the two cheeks that hold the pin of the thigh."""
    f, th, _ = limbs(which)
    k, o, n = f["king"], f["out"], f["pin"]
    out = [lathe([(0.17, 1.53), (0.31, 1.53), (0.33, 1.58), (0.33, 2.46), (0.31, 2.52), (0.17, 2.52)], 40, 0.012, "frame").move(k)]
    for z in (1.70, 1.90, 2.14, 2.34):
        out.append(lathe([(0.325, z - 0.022), (0.352, z - 0.022), (0.352, z + 0.022), (0.325, z + 0.022)], 40, 0.004, "steel").move(k))
    r, z = P.LEGS[which]["hip"]
    g = Point(r, z).buffer(0.27, quad_segs=12).union(Polygon([(0.0, 1.60), (0.62, 1.42), (0.78, 1.60), (r + 0.20, z - 0.14), (r - 0.05, z + 0.27), (0.0, 2.44)]))
    g = largest(g.difference(Point(0.66, 1.58).buffer(0.055))).difference(Point(r, z).buffer(0.10))
    for s in (-1, 1):
        out.append(plate(soften(g, 0.03), 0.10, 0.015, "armour", 0.45, step=0.12).move(k + n * s * 0.36, x=o, y=Z))
        out.append(lathe([(0, 0), (0.20, 0), (0.20, 0.05), (0.14, 0.085), (0, 0.085)], 28, 0.008, "bronze").move(f["hip"] + n * s * 0.41, z=n * s))
        out.append(ring_of(bolt(0.018, 0.013), 8, 0.165).move(f["hip"] + n * s * 0.455, z=n * s))
    out.append(rod(f["hip"] - n * 0.42, f["hip"] + n * 0.42, 0.10, 24, "chrome"))
    out.append(rod(f["at"]((0.66, 1.58)) - n * 0.40, f["at"]((0.66, 1.58)) + n * 0.40, 0.050, 16, "chrome"))
    return Part.join(out)


def _web(L, top, low, n, bar, r0, r1):
    """Outline of a girder with triangular openings, x along it."""
    x = np.linspace(0, L, 50)
    g = Polygon(np.r_[np.c_[x, top(x)], np.c_[x, low(x)][::-1]]).union(Point(0, 0).buffer(r0, quad_segs=10)).union(Point(L, 0).buffer(r1, quad_segs=10))
    k = np.linspace(r0 + 0.10, L - r1 - 0.10, n + 2)
    q = [(a, top(a) - 0.055) if i % 2 else (a, low(a) + 0.055) for i, a in enumerate(k)]
    for i in range(n):
        h = Polygon(q[i:i + 3]).buffer(-bar / 2, join_style="mitre").buffer(-0.022).buffer(0.022)
        g = g.difference(h) if not h.is_empty else g
    return largest(g)


def thigh(which):
    """Two trussed cheeks, a box between them, a ridged guard on top that ends in a spur over the knee."""
    f, m, s_ = limbs(which)
    L = m.L
    top = lambda x: np.interp(x, np.array([0, .16, .50, .85, 1]) * L, [.22, .33, .32, .24, .20])
    low = lambda x: -np.interp(x, np.array([0, .16, .50, .85, 1]) * L, [.22, .30, .27, .22, .20])
    g = _web(L, top, low, 6, 0.075, 0.25, 0.235).difference(Point(0, 0).buffer(0.105)).difference(Point(L, 0).buffer(0.095))
    out = []
    for s in (-1, 1):
        out.append(plate(largest(g), 0.075, 0.012, "frame", 0.4, step=0.12).move(m.at(0, 0, 0.25 * s), x=m.x, y=m.u))
    x = np.linspace(0.30, L - 0.32, 12)
    out.append(K.beam(m.at(x, 0.02), 0.13, np.interp(x, [0.3, L * 0.5, L - 0.3], [0.13, 0.17, 0.12]), side=m.n, up=m.u, mat="inside"))
    for q in np.linspace(0.35, L - 0.35, 6):
        for v in (top(q) - 0.05, low(q) + 0.05):
            out.append(rod(m.at(q, v, -0.25), m.at(q, v, 0.25), 0.032, 10, "steel", 0.0))
    t = np.linspace(0, 1, 40)                                          # the guard
    x = 0.20 + (L + 0.34 - 0.20) * t
    lift = np.interp(x, np.array([0, .16, .50, .85, 1, 1.14]) * L, [.26, .37, .36, .31, .33, .52])
    half = np.interp(t, [0, .06, .30, .70, .88, 1], [.20, .32, .40, .36, .25, .02])
    high = np.interp(t, [0, .08, .40, .80, 1], [.04, .11, .15, .13, .02])
    out.append(K.shield(m.at(x, lift), half, high, m.n, m.u, 0.045))
    for i in range(3, 34, 5):
        for s in (-1, 1):
            out.append(bolt(0.022, 0.015).move(m.at(x[i], lift[i] + 0.022, s * (half[i] - 0.055)), z=unit(m.u + m.n * s * 0.25)))
    q = np.linspace(0.34, L - 0.55, 9)                                 # plates over the flanks
    for s in (-1, 1):
        g2 = Polygon(np.r_[np.c_[q, [top(a) + 0.02 for a in q]], np.c_[q, [0.13 - 0.02 * np.sin(a * 3) for a in q]][::-1]])
        out.append(plate(g2, 0.040, 0.008, "paint", 0.4 + 0.2 * s, step=0.12).move(m.at(0, 0, 0.31 * s), x=m.x, y=m.u))
        out += [bolt(0.014, 0.010).move(m.at(a, 0.18, 0.332 * s), z=m.n * s) for a in np.linspace(0.42, L - 0.65, 7)]
    a = m.at(0.42 * L, -0.27)
    out.append(rod(m.at(0.50 * L, -0.23, -0.31), m.at(0.50 * L, -0.23, 0.31), 0.045, 14, "chrome"))
    return Part.join(out)


def shin(which):
    """The upper half of the shin: a sleeve that hangs from the knee, a ridged greave whose point goes past it, the horn that the rams push."""
    f, _, m = limbs(which)
    L = m.L
    out = []
    g = Point(0, 0).buffer(0.22, quad_segs=12).union(Polygon([(-0.02, -0.22), (0.45, -0.20), (0.45, 0.20), (-0.02, 0.22)])).union(Polygon([(-0.44, -0.44), (-0.24, -0.52), (0.10, -0.20), (0.05, 0.10), (-0.15, 0.10)]))
    g = largest(soften(g, 0.04).difference(Point(0, 0).buffer(0.095)).difference(Point(-0.32, -0.42).buffer(0.045)))
    for s in (-1, 1):
        out.append(plate(g, 0.080, 0.012, "armour", 0.45, step=0.12).move(m.at(0, 0, 0.145 * s), x=m.x, y=m.u))
        out.append(lathe([(0, 0), (0.185, 0), (0.185, 0.045), (0.13, 0.08), (0, 0.08)], 28, 0.008, "bronze").move(m.at(0, 0, 0.29 * s), z=m.n * s))
        out.append(ring_of(bolt(0.017, 0.012), 8, 0.155).move(m.at(0, 0, 0.332 * s), z=m.n * s))
    out.append(rod(m.at(0, 0, -0.30), m.at(0, 0, 0.30), 0.095, 24, "chrome"))
    x = np.linspace(0.28, 0.66 * L, 14)
    out.append(K.beam(m.at(x), np.interp(x, [0.28, 0.5, 0.66 * L], [0.20, 0.235, 0.205]), np.interp(x, [0.28, 0.5, 0.66 * L], [0.19, 0.225, 0.195]), side=m.n, up=m.u, cut=0.26, mat="paint", tone=0.35))
    for q in (0.44, 0.72, 1.02, 1.32, 0.645 * L):                      # hoops
        w = float(np.interp(q, [0.28, 0.5, 0.66 * L], [0.20, 0.235, 0.205])) + 0.022
        out.append(K.beam(m.at(np.array([q - 0.030, q + 0.030])), w, w - 0.010, side=m.n, up=m.u, cut=0.26, mat="frame"))
    t = np.linspace(0, 1, 40)                                          # the greave
    x = -0.52 + (0.80 * L + 0.52) * t
    lift = np.interp(x, [-0.52, -0.20, 0.10, 0.6, 0.80 * L], [0.17, 0.27, 0.28, 0.25, 0.23])
    half = np.interp(t, [0, .16, .34, .75, .92, 1], [.02, .22, .35, .27, .20, .05])
    high = np.interp(t, [0, .15, .40, .80, 1], [.02, .11, .15, .11, .02])
    out.append(K.shield(m.at(x, lift), half, high, m.n, m.u, 0.045, tone=0.4))
    for i in range(8, 36, 5):
        for s in (-1, 1):
            out.append(bolt(0.020, 0.014).move(m.at(x[i], lift[i] + 0.022, s * (half[i] - 0.05)), z=unit(m.u + m.n * s * 0.25)))
    return Part.join(out)


def foot(which):
    """The lower half of the shin: a polished column that slides in the sleeve, and the ball that stands in the saddle."""
    f, _, m = limbs(which)
    L = m.L
    out = [rod(m.at(0.50 * L), m.at(L - 0.20), 0.150, 30, "chrome")]
    for q in (0.10,):
        out.append(lathe([(0.15, -0.05), (0.205, -0.05), (0.205, 0.05), (0.15, 0.05)], 30, 0.010, "bronze").move(m.at(0.66 * L), z=m.x))
    out.append(lathe([(0, -0.02), (0.185, -0.02), (0.21, 0.02), (0.21, 0.10), (0.17, 0.16), (0, 0.16)], 30, 0.010, "frame").move(m.at(L - 0.34), z=m.x))
    a = np.linspace(-np.pi / 2, np.pi / 2, 15)
    out.append(lathe(np.c_[np.maximum(0.20 * np.cos(a), 0), 0.20 * np.sin(a)], 32, 0.0, "chrome").move(f["ankle"] + Z * 0.02))
    for s in (-1, 1):                                                  # four small rams that keep the unit level
        for q in (-1, 1):
            a_ = m.at(L - 0.52, 0.12 * q, 0.17 * s)
            b_ = f["ankle"] + (0.42 * s, 0.32 * q, -0.05)
            out.append(actuator(b_, a_, 0.042, 0.55, Y, "paint_dark"))
    return Part.join(out)


def rams(which):
    """(name, pin on the body side, pin on the rod side, radius, across): the pairs of rams of a leg."""
    f, th, sh = limbs(which)
    n = f["pin"]
    out = []
    for s in (-1, 1):
        out.append((f"lift{'a' if s < 0 else 'b'}", f["at"]((0.66, 1.58)) + n * 0.14 * s, th.at(0.50 * th.L, -0.23, 0.14 * s), 0.105, n))
        out.append((f"knee{'a' if s < 0 else 'b'}", th.at(0.30, 0.20, 0.14 * s) + th.u * 0.02, sh.at(-0.32, -0.42, 0.045 * s), 0.080, n))
    return out


def lines(which):
    """Hoses that follow the leg, with a loop at every joint."""
    f, th, sh = limbs(which)
    n, k = f["pin"], f["king"]
    out = []
    for i, s in enumerate((-1, 1, -1)):
        w = s * (0.44 + 0.055 * (i // 2))
        q = [k + n * w * 0.6 + Z * 2.30 - f["out"] * 0.45, f["hip"] + n * w * 1.05 + Z * 0.34, th.at(0.55, 0.05 + 0.10 * (i // 2), w * 0.94), th.at(0.62 * th.L, 0.02 + 0.10 * (i // 2), w * 0.90),
             th.at(0.92 * th.L, 0.10, w * 0.96) - th.u * 0.02, f["knee"] + n * w * 0.98 + f["out"] * 0.20 + Z * 0.24, sh.at(0.42, 0.10, w * 0.80), sh.at(0.62 * sh.L, 0.06, w * 0.66), f["ankle"] + n * w * 0.80 + Z * 0.10]
        out.append(hose(K.spread(q, 60), 0.030, "rubber", 60))
    return Part.join(out)


def leg(which):
    """Everything of a left leg but its tracks, in place: name -> part."""
    out = dict(hip=hip(which), coxa=coxa(which), thigh=thigh(which), shin=shin(which), foot=foot(which), lines=lines(which))
    for k in ("lift", "knee"):                                         # two rams side by side each: their bodies, their rods
        halves = [ram(a, b, r, 0.56, x, "paint_dark") for n, a, b, r, x in rams(which) if n.startswith(k)]
        out[k], out[k + "rod"] = (Part.join([h[i] for h in halves]) for i in (0, 1))
    f, th, sh = limbs(which)
    body, light = beacon()
    at, z = sh.at(-0.10, 0.44), unit(sh.u - sh.x * 0.8)
    out["lamp"] = Part.join([body.move(at, z=z), light.move(at, z=z)])
    return out


def beacon():
    """A flashing lamp under its cage."""
    out = [lathe([(0, 0), (0.075, 0), (0.075, 0.03), (0.055, 0.04), (0, 0.04)], 20, 0.004, "frame")]
    for a in np.arange(4) * np.pi / 2:
        c, s = np.cos(a), np.sin(a)
        out.append(tube(np.array([(0.062 * c, 0.062 * s, 0.03), (0.062 * c, 0.062 * s, 0.13), (0.03 * c, 0.03 * s, 0.165), (0, 0, 0.17)]), 0.006, 6, "steel", caps=False))
    return Part.join(out), lathe([(0.044, 0.035), (0.046, 0.10), (0.030, 0.135), (0, 0.145)], 18, 0.0, "beacon")


def unit_at(which):
    """Where the tracks of a left leg stand: under its ankle, straight ahead."""
    a = P.leg_frame(which)["ankle"]
    return np.array([a[0], a[1], 0.0])
