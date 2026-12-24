"""What is bolted and painted on the harvester once its body stands: hatches, vents, rungs, conduits, the two turrets that keep raiders away, the
crew, and the marks of its army: a number that is read from afar, claws, a collar of rust, stencils in the same made-up script as the ornithopter."""
from __future__ import annotations

import numpy as np
from shapely.affinity import rotate, scale, translate
from shapely.geometry import Polygon, box as rect
from shapely.ops import unary_union

import harvester_plan as P
import harvester_tracks as T
import thopter_marks as M
import yard as K
from harvester_shell import SA, SHELL, lay, rib, rise, spine
from hull_parts import SCREW, screws, stamp
from parts import Part, bolt, box, lathe, plate, ribbon, ring_of, rod, sheet, soften, tube, unit

X, Y, Z = np.eye(3)
TOP = 0.040                   # what lies on the plates stands this high above them


def seat(i, s, g, up=0.0):
    """Points on plate i, on top of its sheets, and the way out of it."""
    q = lay(s, g)
    q = q.reshape(-1, 2)
    n = SHELL.normal(q[:, 0], q[:, 1])
    return SA.point(q[:, 0], q[:, 1]) + n * (rise(i)(None, q[:, 0], q[:, 1]) + TOP + up)[:, None], n


def pane(s, g, a, b, r=0.03):
    """A rectangle on the map of the shell, a along the machine, b across (half sizes)."""
    x, y = lay(np.array([s]), g)[0]
    return soften(rect(x - a, y - b, x + a, y + b), r)


def hatch(i, s, g, a=0.17, b=0.20, mat="armour"):
    """A door in the shell: its frame, its hinges, the wheel that locks it, a step under it."""
    on = dict(h=0.2, rise=rise(i), step=0.05)
    door = pane(s, g, a, b)
    f = sheet(SA, Polygon(door.buffer(0.050).exterior, [door.buffer(0.004).exterior]), 0, 0, 0.007, 0.05, TOP + 0.022, mat="frame", tone=0.4, **on)
    d = sheet(SA, door, 0.010, 0.02, 0.008, 0.04, TOP + 0.030, mat=mat, tone=0.65, **on)
    c, n = (k[0] for k in seat(i, np.array([s]), g, 0.034))
    x = unit(seat(i, np.array([s + 0.05]), g)[0][0] - seat(i, np.array([s - 0.05]), g)[0][0])
    y = np.cross(n, x)
    out = [f, d, stamp(SCREW, *screws(SA, f, 0.024, 0.10), size=1.4)]
    out.append(lathe([(0.052, 0.020), (0.064, 0.020), (0.064, 0.032), (0.052, 0.032), (0.052, 0.020)], 22, 0.002, "steel").move(c, z=n))
    out.append(rod(c, c + n * 0.030, 0.016, 10, "bronze", 0.002))
    out += [rod(c + n * 0.026 - k * 0.058, c + n * 0.026 + k * 0.058, 0.006, 6, "steel", 0.0) for k in (x, y)]
    for e in (-0.6, 0.6):
        q = c + y * e * b + x * (a + 0.012)
        out.append(rod(q - y * 0.035, q + y * 0.035, 0.016, 10, "steel", 0.002))
    p = c - x * (a + 0.075)                                            # a grab bar beside it
    out.append(tube(np.array([p - y * 0.12, p - y * 0.12 + n * 0.045, p + y * 0.12 + n * 0.045, p + y * 0.12]), 0.008, 6, "steel"))
    return Part.join(out)


def vent(i, s, g, a=0.30, b=0.20, n=7):
    """Slats that let the heat out, in a frame."""
    on = dict(h=0.2, rise=rise(i), step=0.05)
    hole = pane(s, g, a, b, 0.025)
    f = sheet(SA, Polygon(hole.buffer(0.045).exterior, [hole.exterior]), 0, 0, 0.008, 0.07, TOP + 0.040, mat="frame", tone=0.4, **on)
    out = [f, stamp(SCREW, *screws(SA, f, 0.022, 0.11), size=1.3), sheet(SA, hole, 0, 0, 0.001, 0.004, TOP + 0.002, mat="inside", **on)]
    x0, y0, x1, y1 = hole.bounds
    u = np.linspace(x0 + 0.004, x1 - 0.004, 7)
    e = (y1 - y0) / n
    for v in y0 + e * (np.arange(n) + 0.12):
        low, high = np.full(7, v), np.full(7, v + 0.80 * e)
        k, m = SHELL.normal(u, low), rise(i)
        p, q = SA.point(u, low) + k * (m(None, u, low) + TOP + 0.036)[:, None], SA.point(u, high) + k * (m(None, u, high) + TOP + 0.008)[:, None]
        out.append(ribbon(np.stack([p - k * 0.005, p + k * 0.005, q + k * 0.005, q - k * 0.005], 1), "bronze" if g < 2 else "steel", 0.45, closed=True))
    return Part.join(out)


def rungs(i, s, g0=3.92, g1=1.10, wide=0.11):
    """Rungs up the flank, from the hem to the trench, between two rails."""
    g = np.linspace(g0, g1, 90)
    p, n = seat(i, np.full(90, s), g, 0.034)
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    u = np.arange(0.04, d[-1], 0.060)
    at, up = (np.stack([np.interp(u, d, q[:, k]) for k in range(3)], 1) for q in (p, n))
    y = unit(np.cross(unit(np.gradient(p, axis=0)), n))
    out = [tube(p + y * e * wide / 2, 0.0075, 6, "steel") for e in (-1, 1)]
    side = np.stack([np.interp(u, d, y[:, k]) for k in range(3)], 1)
    out += [rod(a - b * wide / 2, a + b * wide / 2, 0.0050, 5, "steel", 0.0) for a, b in zip(at, side)]
    out += [rod(a + b * e * wide / 2, a + b * e * wide / 2 - c * 0.045, 0.006, 5, "steel", 0.0) for a, b, c in zip(at[::6], side[::6], up[::6]) for e in (-1, 1)]
    return Part.join(out)


def conduit(i, g, r, mat, s0=0.30, s1=0.40, n=40):
    """A pipe laid along a plate, held by clamps."""
    a, b, _ = P.PLATES[i]
    e = [float(rib(a, g, g + 1e-3, k)[0, 0]) for k in (0.0,)]
    lo, hi = max(e[0], a) + s0 + 0.9 * SHELL.share(a, g), b + 0.9 * SHELL.share(b, g) - s1
    p, k = seat(i, np.linspace(lo, hi, n), g, r + 0.012)
    out = [tube(p, r, 10, mat, tone=0.5)]
    for j in range(2, n - 1, 6):
        t = unit(p[min(j + 1, n - 1)] - p[j - 1])
        out.append(box((2.9 * r, 0.030, 0.5 * r + 0.03), 0.004, "frame").move(p[j] - k[j] * 0.4 * r, z=k[j], y=t))
    for j in (0, n - 1):
        out.append(lathe([(0, -0.02), (1.7 * r, -0.02), (1.7 * r, 0.02), (0, 0.02)], 14, 0.003, "steel").move(p[j], z=p[1] - p[0]))
    return Part.join(out)


# plate, station, facet
HATCHES = ((0, 3.30, 2.52, 0.17, 0.20), (1, 5.05, 1.46, 0.16, 0.18), (3, 10.55, 1.46, 0.16, 0.18), (3, 11.05, 2.62, 0.17, 0.20), (5, 14.05, 1.55, 0.15, 0.16))
VENTS = ((0, 0.85, 2.52, 0.26, 0.22), (2, 7.45, 1.50, 0.22, 0.24), (2, 8.10, 1.50, 0.22, 0.24), (2, 7.62, 2.62, 0.20, 0.26), (4, 12.35, 1.50, 0.20, 0.20), (4, 12.80, 2.55, 0.30, 0.18), (4, 13.10, 3.45, 0.30, 0.14))
RUNGS = ((3, 9.62),)


def shell_fittings():
    """Left side."""
    out = [hatch(*h) for h in HATCHES] + [vent(*v) for v in VENTS] + [rungs(*r) for r in RUNGS]
    for i in range(5):
        out += [conduit(i, 1.86, 0.034, "metal"), conduit(i, 1.93, 0.020, "bronze", 0.45, 0.55)]
    for i, s, g in ((0, 0.75, 1.75), (1, 5.9, 1.25), (2, 8.6, 1.25), (4, 12.2, 1.20)):                       # rings to tie it down when it flies under the carrier
        c, n = (k[0] for k in seat(i, np.array([s]), g))
        out.append(box((0.15, 0.09, 0.03), 0.006, "frame").move(c, z=n))
        a = np.linspace(-0.25 * np.pi, 1.25 * np.pi, 15)
        out.append(tube(c + n * 0.062 + np.outer(np.cos(a) * 0.050, unit(np.cross(n, Y))) + np.outer(np.sin(a) * 0.050, n), 0.011, 8, "steel"))
    return Part.join(out)


# ------------------------------------------------------------------------- the turrets
TURRET = (1.62, 1.50)         # station and facet of its middle


def turret_foot():
    p, n = seat(0, np.array([TURRET[0]]), TURRET[1], 0.0)
    return p[0] + Z * 0.02


def turret_base():
    """The barbette, fixed to the shell. Left side."""
    c = turret_foot()
    out = [lathe([(0, -0.30), (0.47, -0.30), (0.47, 0.03), (0.42, 0.09), (0.36, 0.11), (0, 0.11)], 44, 0.012, "armour", 0.45).move(c), ring_of(bolt(0.022, 0.016), 18, 0.435).move(c + Z * 0.070)]
    a = np.linspace(np.radians(35), np.radians(205), 26)
    out.append(K.railing(np.c_[c[0] + 0.62 * np.cos(a), c[1] + 0.62 * np.sin(a), np.full(26, c[2] - 0.02) - 0.20 * np.cos(a) * 0.62], 0.26))
    return Part.join(out)


def turret():
    """Two long guns in an armoured box. About its own axis, they shoot towards -y."""
    body = np.array([(0, 0.46, 0.27), (0, 0.20, 0.30), (0, -0.16, 0.28), (0, -0.44, 0.23)])
    out = [K.beam(body, np.array([.20, .31, .29, .15]), np.array([.12, .17, .155, .09]), side=X, up=Z, cut=0.24, mat="paint", tone=0.3)]
    out.append(lathe([(0.20, 0.10), (0.34, 0.10), (0.33, 0.16), (0.22, 0.17)], 40, 0.008, "steel"))
    for s in (-1, 1):
        out.append(plate(Polygon([(-0.42, 0.10), (0.36, 0.12), (0.42, 0.26), (0.20, 0.44), (-0.18, 0.41), (-0.46, 0.26)]), 0.05, 0.010, "armour", 0.4, step=0.1).move((0.335 * s, 0, 0), x=Y, y=Z))
        out += [bolt(0.017, 0.012).move((0.362 * s, y, z), z=X * s) for y, z in ((-0.36, 0.15), (0.30, 0.17), (0.16, 0.37), (-0.14, 0.36))]
        x = 0.105 * s
        out.append(lathe([(0, 0), (0.060, 0), (0.060, 0.30), (0.043, 0.34), (0.034, 0.36), (0.030, 1.18), (0.046, 1.20), (0.046, 1.36), (0.030, 1.38), (0.020, 1.38), (0.018, 1.30), (0, 1.30)], 22, 0.004, "steel").move((x, -0.36, 0.245), z=unit((0, -1.0, 0.06))))
        for k in (0.16, 0.24):
            out.append(lathe([(0.060, k), (0.072, k), (0.072, k + 0.03), (0.060, k + 0.03)], 22, 0.002, "bronze").move((x, -0.36, 0.245), z=unit((0, -1.0, 0.06))))
        out.append(lathe([(0, -0.11), (0.115, -0.11), (0.115, 0.11), (0, 0.11)], 26, 0.010, "paint_dark").move((0.46 * s, 0.10, 0.20), z=X))             # drums of shells
    out.append(box((0.30, 0.10, 0.17), 0.02, "armour").move((0, -0.47, 0.245)))
    house, light = K.lamp(0.050, 0.07, cage=False)
    out += [house.move((0, -0.50, 0.40), z=(0, -1, 0.05)), light.move((0, -0.50, 0.40), z=(0, -1, 0.05)), rod((0.16, 0.24, 0.44), (0.16, 0.24, 1.02), 0.008, 6, "steel", 0.0, r2=0.003)]
    return Part.join(out)


# ------------------------------------------------------------------------- the crew: 1.80 m, 0.36 of a unit
def somebody(reach=(0.28, 0.30, 1.08), lean=0.0, step=0.10, mat="cloth"):
    """A man of the crew in his still suit, in metres; he looks along +y, his hands at `reach` (aside, ahead, up)."""
    out = []
    for s in (-1, 1):
        k = s * step
        out.append(tube(np.array([(0.10 * s, k + 0.10, 0.03), (0.10 * s, k, 0.08), (0.10 * s, 0.7 * k + 0.02, 0.48), (0.09 * s, lean * 0.5, 0.90)]), np.array([0.050, 0.062, 0.075, 0.100]), 10, mat))
        out.append(tube(np.array([(0.20 * s, lean, 1.42), (0.27 * s, lean - 0.02 + 0.3 * reach[1], 1.16), (reach[0] * s, reach[1], reach[2])]), np.array([0.062, 0.052, 0.040]), 8, mat))
    z = np.array([0.82, 0.95, 1.12, 1.32, 1.45, 1.52])
    out.append(tube(np.c_[0 * z, lean * (z - 0.82) / 0.7, z], np.array([0.15, 0.165, 0.150, 0.185, 0.150, 0.065]), 14, mat, up=Y, flat=0.68))
    out.append(tube(np.c_[np.zeros(6), lean + np.array([0.0, 0.012, 0.018, 0.012, 0.0, -0.01]), [1.50, 1.55, 1.64, 1.73, 1.79, 1.815]], np.array([0.060, 0.095, 0.112, 0.105, 0.070, 0.012]), 12, mat, up=Y, flat=1.12))
    out.append(box((0.26, 0.13, 0.36), 0.03, "rubber").move((0, lean - 0.17, 1.26)))
    out.append(tube(np.array([(0, lean - 0.10, 1.48), (0.02, lean - 0.21, 1.16), (0.03, lean - 0.26, 0.78), (0.04, lean - 0.30, 0.42)]), np.array([0.13, 0.20, 0.23, 0.26]), 12, "cloth", up=Y, flat=0.22))
    return Part.join(out).scale(1 / P.UNIT)


def crew_hull():
    """Those on the walkways of the hull: both sides, each his own way."""
    from harvester_hull import WALK, section
    x = lambda y: float(np.interp(WALK, [section(y)[1][2], section(y)[0][2]], [section(y)[1][0], section(y)[0][0]])) + 0.17
    out = []
    for side, y, turn, reach, lean, step in ((1, -2.55, 8, (0.30, 0.34, 1.10), 0.10, 0.06), (1, -2.36, -25, (0.24, 0.22, 1.00), 0.02, 0.08), (1, 1.75, 95, (0.24, 0.12, 0.86), 0.05, 0.24), (1, 6.6, 15, (0.30, 0.34, 1.10), 0.12, 0.05),
                                             (-1, -1.30, -80, (0.24, 0.12, 0.86), 0.05, 0.22), (-1, 2.65, 5, (0.30, 0.34, 1.10), 0.10, 0.06), (-1, 5.7, 20, (0.26, 0.30, 1.20), 0.04, 0.10)):
        a = np.radians(turn)
        o = np.array([np.cos(a) * side, np.sin(a), 0.0])                                   # he looks out over the rail, more or less
        out.append(somebody(reach, lean, step).move((side * (x(y) + 0.03), y, WALK - 0.018), y=o, z=Z))
    return Part.join(out)


def crew_funnel():
    """Two men on the walkway of the funnel."""
    out = []
    for a, reach, lean in ((0.62, (0.30, 0.34, 1.10), 0.12), (0.86, (0.26, 0.20, 1.30), 0.03), (-1.9, (0.30, 0.34, 1.10), 0.10)):
        o = np.array([np.sin(a), -np.cos(a), 0.0])
        out.append(somebody(reach, lean, 0.07).move(np.array([*P.FUNNEL, 1.102]) + o * 1.00, y=o, z=Z))
    return Part.join(out)


# ------------------------------------------------------------------------- the marks
def digit(d):
    """Stencil figures that the ornithopter does not have, one unit high."""
    if d == "1":
        g = Polygon([(0.10, 0), (0.31, 0), (0.31, 1), (0.17, 1), (0.0, 0.85), (0.0, 0.70), (0.10, 0.78)])
        return g.difference(rect(-1, 0.475, 2, 0.525))
    if d == "7":
        g = Polygon([(0, 1), (0.64, 1), (0.64, 0.84), (0.33, 0), (0.135, 0), (0.425, 0.83), (0, 0.83)])
        return g.difference(rotate(rect(0.10, 0.44, 0.70, 0.49), 0, origin=(0.35, 0.46)))
    return M.digit(d)


def number(text="17", gap=0.17):
    out, x = [], 0.0
    for d in text:
        g = digit(d)
        out.append(translate(g, x, 0))
        x += g.bounds[2] + gap
    return centred(unary_union(out))


def centred(g):
    a, b, c, d = g.bounds
    return translate(g, -(a + c) / 2, -(b + d) / 2)


def put(g, size, s, facet, side, turn=0.0):
    """A drawing laid on the left map of the shell so that it reads well on the given side."""
    x, y = lay(np.array([s]), facet)[0]
    return M.at_(g, size, x, y, side, True, turn)


def band(s0, s1, g0, g1, k):
    return Polygon(np.r_[rib(s0, g0, g1, k), rib(s1, g0, g1, k)[::-1]]).buffer(0)


def shell_marks(plates, side):
    """Everything painted on one side of the shell. plates: the great plates (their sheets are in `tiles`). side: 1 left, -1 right."""
    out = []
    lay_on = lambda i, g, mat: out.extend(M.paint([t for t in plates[i].tiles if t.v[:, 0].mean() > 0], SA, g, mat))
    lay_on(1, put(number(), 1.52, 5.72, 2.50, side), "mark_dark")
    lay_on(1, put(centred(M.script(11, 5)), 0.105, 5.72, 3.22, side), "mark_dark")
    claws = [Polygon(np.r_[rib(a, 2.10, 3.75, 1.9), rib(a + 0.20, 2.22, 3.60, 1.9)[::-1]]).buffer(0) for a in (0.05, 0.43, 0.81)]
    lay_on(0, unary_union(claws), "mark_rust")
    lay_on(0, put(M.emblem(), 0.44, 2.92, 1.52, side), "mark_dark")
    lay_on(2, band(6.82, 7.16, 1.02, 3.98, 0.95), "mark_rust")
    lay_on(2, band(7.215, 7.255, 1.02, 3.98, 0.95), "mark_dark")
    lay_on(3, put(centred(M.script(8, 9)), 0.085, 10.62, 3.24, side), "mark_dark")
    lay_on(4, put(M.emblem(), 0.34, 12.35, 2.42, side), "mark_dark")
    lay_on(4, put(number(), 0.42, 11.9, 1.50, side), "mark_dark")
    lay_on(5, band(13.35, 13.62, 1.02, 3.98, 0.10), "mark_rust")
    for i, s, g, _, b in HATCHES:
        lay_on(i, put(centred(M.script(5, 20 + i)), 0.050, s, g - 0.36, side), "mark_dark")
    p = Part.join(out)
    return p.mirror() if side < 0 else p


def film(shape, x, y, z, at, mat="mark_dark", tone=0.5):
    """A flat drawing, half a millimetre thick, on any flat side."""
    out = [plate(k, 0.0010, 0.0003, mat, tone, step=0.05) for k in getattr(shape, "geoms", [shape]) if k.geom_type == "Polygon" and k.area > 1e-5]
    p = Part.join(out).move(at, x=x, y=y)
    keep = p.n @ np.asarray(z, float) > 0.5
    p.faces = [(m, t[keep[t].all(1)], q[keep[q].all(1)]) for m, t, q in p.faces]
    return p


def track_marks(side):
    """The number on the skirt of a pair of tracks, bars of warning on the plates beside it. On the axes of the unit; the right one is mirrored afterwards."""
    x = T.HALF + 0.046 + 0.017 + 0.0008
    out = [film(translate(scale(number(), side * 0.42, 0.42, origin=(0, 0)), 0, 1.04), Y, Z, X, (x, 0, 0)), film(translate(scale(centred(M.script(7, 31)), side * 0.045, 0.045, origin=(0, 0)), 0, 0.775), Y, Z, X, (x, 0, 0))]
    for y in (-0.82, 0.82):
        bars = unary_union([Polygon([(k, 0.735), (k + 0.055, 0.735), (k + 0.125, 0.845), (k + 0.070, 0.845)]) for k in np.arange(-0.60, 0.60, 0.11)])
        out.append(film(translate(bars, y, 0).intersection(rect(y - 0.27, 0.70, y + 0.27, 0.90)), Y, Z, X, (x, 0, 0), "mark_rust"))
    p = Part.join(out)
    return p.mirror() if side < 0 else p


def tail_marks():
    """The ramp of the hold: bars of warning, the emblem."""
    y = P.HULL[-1][0] + 0.024 + 0.0008
    bars = unary_union([Polygon([(k, 2.06), (k + 0.075, 2.06), (k + 0.175, 2.20), (k + 0.100, 2.20)]) for k in np.arange(-0.95, 0.80, 0.15)]).intersection(rect(-0.72, 2.05, 0.72, 2.21))
    return film(bars, -X, Z, Y, (0, y, 0))


# ------------------------------------------------------------------------- the alarm
def alerts():
    """Seven large beacons, seen from the far side of the arena: two on each arch by which the carrier lifts it, one at the top of the horn."""
    one = Part.join(T.beacon()).scale(2.1)
    out = [one.move((x, y, spine(y) + 1.31)) for y in P.LUGS for x in (-0.36, 0.36)]
    return Part.join(out + [one.move(np.array(P.HORN_TIP) + (0, 0.24, 0.10))])
