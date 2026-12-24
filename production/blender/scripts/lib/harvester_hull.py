"""The hull of the harvester, under its shell: a keel in flat armour, the ribs that hold the shell, walkways, doors, ladders, the tail."""
from __future__ import annotations

import numpy as np
from shapely.geometry import LineString, Point, Polygon, box as rect

import harvester_plan as P
import yard as K
from harvester_shell import SA, SHELL, lay, rng
from hull_parts import SCREW, stamp
from parts import Part, actuator, bolt, box, hose, largest, lathe, plate, ribbon, ring_of, rod, sheet, soften, tube, unit

X, Y, Z = np.eye(3)
IN = lambda y: np.array([0.0, y, 2.3])


def corner(i, k):
    """Corner k of section i of the hull, left side: 0 deck, 1 chine, 2 bilge, 3 keel."""
    y, *c, keel = P.HULL[i]
    return np.array([0.0, y, keel]) if k == 3 else np.array([c[k][0], y, c[k][1]])


def section(y):
    """The four corners at any station."""
    ys = [q[0] for q in P.HULL]
    return np.array([[np.interp(y, ys, [corner(i, k)[a] for i in range(len(ys))]) for a in range(3)] for k in range(4)])


def door(patch, u, v, wide=0.19, high=0.42):
    """A door for the crew, two metres high, with its frame, its lamp and its wheel. v: height of its sill along the patch."""
    g = soften(rect(u - wide / 2, v, u + wide / 2, v + high), 0.03)
    out = [sheet(patch.chart, Polygon(g.buffer(0.035).exterior, [g.exterior]), 0, 0, 0.006, 0.05, 0.034, h=0.2, mat="frame", tone=0.4), sheet(patch.chart, g, 0.006, 0.02, 0.006, 0.03, 0.012, h=0.2, mat="rust", tone=0.6)]
    c = patch.at(u, v + high * 0.5, 0.020)
    out.append(lathe([(0.028, 0), (0.036, 0), (0.036, 0.010), (0.028, 0.010), (0.028, 0)], 16, 0.002, "steel").move(c, z=patch.n))
    out.append(box((0.10, 0.022, 0.03), 0.003, "glow").move(patch.at(u, v + high + 0.085, 0.045), z=patch.n, x=patch.at(u + 0.1, v) - patch.at(u, v)))
    return Part.join(out), g.buffer(0.036)


def port(patch, u, v, r=0.045):
    """A round window."""
    c = patch.at(u, v, 0.012)
    return Part.join([lathe([(r, -0.02), (1.5 * r, -0.02), (1.5 * r, 0.022), (1.1 * r, 0.026), (r, 0.012)], 20, 0.003, "bronze").move(c, z=patch.n), lathe([(1.05 * r, 0.0), (0, 0.002)], 20, 0.0, "glow").move(c, z=patch.n)])


def flank():
    """The left side of the hull: plates, frames, doors, grilles, pipes. Between the legs it is what the crew sees from the sand."""
    out = []
    n = len(P.HULL)
    r = np.random.default_rng(5)
    for i in range(n - 1):
        a, b = [corner(i, k) for k in range(4)], [corner(i + 1, k) for k in range(4)]
        mid = IN((P.HULL[i][0] + P.HULL[i + 1][0]) / 2)
        for k, mat, row, brick in ((0, "paint", 0.42, 1.0), (1, "armour", 0.55, 1.25), (2, "armour", 0.8, 1.5)):
            q = K.Patch(a[k], b[k], b[k + 1], a[k + 1], mid)
            holes = []
            if k == 0 and i in (1, 2, 3):                              # doors open onto the walkway
                for t in ((0.55,) if i == 1 else (0.36, 0.80) if i == 2 else (0.60,)):
                    p, g = door(q, t * q.U, q.V - 0.58)
                    out.append(p)
                    holes.append(g)
                for t in np.arange(0.35, q.U - 0.2, 0.42):
                    if all(abs(t - (h.bounds[0] + h.bounds[2]) / 2) > 0.24 for h in holes):
                        out.append(port(q, t, 0.17))
                        holes.append(Point(t, 0.17).buffer(0.075))
            if k == 1 and i in (2, 3):                                 # radiators, low on the side
                for t in ((0.24, 0.70) if i == 2 else (0.52,)):
                    g = soften(rect(t * q.U - 0.42, 0.24 * q.V, t * q.U + 0.42, 0.72 * q.V), 0.04)
                    holes.append(g.buffer(0.045))
                    out.append(sheet(q.chart, Polygon(g.buffer(0.05).exterior, [g.exterior]), 0, 0, 0.008, 0.10, 0.030, h=0.3, mat="frame", tone=0.4))
                    out.append(K.grille(q, g, 9))
            cuts = K.bricks(q.region, row, brick, seed=10 * i + k)
            out.append(K.plates(q.chart, q.region, cuts, holes, mat, h=0.5, r=r))
            back = [q.at(np.array([0.0, q.U, q.U, 0.0]), np.array([0.0, 0.0, q.V, q.V]), -0.05)]
            out.append(K.outward(Part(back[0], np.tile(q.n, (4, 1)), None, [[0, 1, 2, 3]], "inside"), mid))
        for k in range(3):                                             # girders along the edges
            w = 0.055 if k else 0.07
            out.append(K.beam(np.array([a[k], b[k]]) + (0.010, 0, 0), w, w, mat="frame"))
    for y in np.r_[np.arange(-6.6, 7.8, 0.9)]:                         # frames across
        c = section(y)
        c = c + unit(np.array([[1, 0, 0.6], [1, 0, -0.1], [0.6, 0, -0.8], [0, 0, -1.0]])) * 0.012
        out.append(K.beam(c, 0.045, 0.040, up=Y, mat="frame"))
    return Part.join(out)


def keel():
    """The beam under the middle of the hull."""
    return K.beam(np.array([[0, q[0], q[-1] - 0.03] for q in P.HULL]), 0.16, 0.07, mat="frame")


def soffit():
    """Under the edge of the shell: brackets from the hull to the hem, a dark ceiling, pipes and lamps hung from it. Left side."""
    out = []
    s = np.linspace(0.5, P.SHELL_END - 0.4, 60)
    q = lay(s, 3.98)
    hem = SA.point(q[:, 0], q[:, 1])
    y = np.clip(hem[:, 1], P.HULL[0][0], P.HULL[-1][0])
    deck = np.array([section(k)[0] for k in y])
    a, b = deck + (-0.1, 0, 0.02), hem + (-0.06, 0, 0.04)
    c = ribbon(np.stack([a, b], 1), "inside", 0.4, ends=False)
    if c.n[:, 2].mean() > 0:
        c.n, c.faces = -c.n, [(m, t[:, ::-1], f[:, ::-1]) for m, t, f in c.faces]
    out.append(c)
    for i in range(2, 58, 3):                                          # brackets: a triangle each, with a round opening
        d, h = deck[i], hem[i]
        w = h[0] - d[0]
        if w < 0.35:
            continue
        foot = section(y[i])[1]
        g = Polygon([(0, 0), (w - 0.03, h[2] - d[2]), (w - 0.05, h[2] - d[2] - 0.09), (foot[0] - d[0] + 0.02, foot[2] - d[2] + 0.12), (foot[0] - d[0], foot[2] - d[2]), (-0.02, -0.12)])
        hole = largest(g.buffer(-0.075, join_style="mitre"))
        g = Polygon(g.exterior, [soften(hole, 0.03).exterior]) if hole.area > 0.01 else g
        out.append(plate(largest(g), 0.045, 0.008, "frame", 0.4, step=0.2).move((d[0], hem[i, 1], d[2]), x=X, y=Z))
    for k, (f, r, m) in enumerate(((0.30, 0.040, "metal"), (0.44, 0.060, "bronze"), (0.58, 0.035, "metal"), (0.68, 0.028, "steel"))):                  # pipes under the ceiling
        p = deck * (1 - f) + hem * f - Z * (0.09 + 0.02 * (k % 2))
        out.append(K.pipe(p[4:54:7], r, m, 70, 12, rings=5))
    for i in range(6, 56, 8):
        body, light = K.lamp(0.050, 0.07, cage=False)
        c = hem[i] * 0.86 + deck[i] * 0.14 - Z * 0.09
        z = unit(np.array([0.25, 0, -1.0]))
        out += [body.move(c, z=z), light.move(c, z=z)]
    return Part.join(out)


WALK = 2.72                   # height of the walkway along the hull


def walkways():
    """The crew's way round the hull, between the legs, and the ladders down to the sand. Left side."""
    out = []
    spans = [(-3.10, -0.80), (1.10, 3.25), (5.05, 7.4)]
    for a, b in spans:
        y = np.linspace(a, b, 14)
        x = np.array([np.interp(WALK, [section(k)[1][2], section(k)[0][2]], [section(k)[1][0], section(k)[0][0]]) for k in y])
        p = np.stack([x + 0.17, y, np.full(14, WALK - 0.02)], 1)
        w = K.catwalk(p, 0.26, rails=(True, False))
        out.append(w)
        for k in range(1, 14, 3):
            out.append(rod(p[k] + (0.10, 0, -0.02), p[k] + (-0.14, 0, -0.26), 0.014, 8, "frame", 0.0))
        for k in (0, 13):
            out.append(K.railing(np.array([p[k] + (-0.13, 0, 0), p[k] + (0.13, 0, 0)]), 0.26))
    for y in (-1.95, 2.20, 6.2):                                       # ladders to the sand
        x = float(np.interp(WALK, [section(y)[1][2], section(y)[0][2]], [section(y)[1][0], section(y)[0][0]])) + 0.36
        out.append(K.ladder((x, y, 0.06), (x, y, WALK), Y, stand=X))
        out.append(rod((x, y - 0.05, 1.5), (x - 0.75, y - 0.05, 2.1), 0.012, 6, "steel", 0.0))
    return Part.join(out)


FANS = [np.array([x, SHELL.point(np.array([P.SHELL_END - 0.42]), np.array([0.0]))[0, 1], 3.36]) for x in (-0.86, 0.0, 0.86)]


def fan():
    """What turns in a radiator of the tail: thirteen blades and their hub. About its own axis, y."""
    out = []
    for a in np.arange(13) * 2 * np.pi / 13:
        r, s = np.array([np.cos(a), 0, np.sin(a)]), np.array([-np.sin(a), 0, np.cos(a)])
        q, w = np.outer(np.array([0.09, 0.24, 0.385]), r), np.array([0.035, 0.055, 0.075])[:, None]
        out.append(ribbon(np.stack([q - s * w + Y * 0.02, q + s * w - Y * 0.05, q + s * w - Y * 0.035, q - s * w + Y * 0.035], 1), "frame", 0.4, closed=True))
    out.append(lathe([(0, -0.10), (0.10, -0.10), (0.10, 0.03), (0.06, 0.10), (0, 0.12)], 22, 0.006, "steel").move((0, 0, 0), z=Y))
    return Part.join(out)


def tail():
    """What closes the machine behind: radiators that glow under the last plate, the great door of the hold, two long spines."""
    out = []
    e = SHELL.point(np.full(61, P.SHELL_END - 0.42), np.linspace(-1, 1, 61) * SHELL.share(P.SHELL_END - 0.42, 4.0) * SHELL.girth(P.SHELL_END - 0.42))
    o = Polygon(np.r_[np.c_[e[:, 0], e[:, 2] - 0.05], [(e[-1, 0], 2.80), (e[0, 0], 2.80)]]).buffer(-0.04)
    y = e[0, 1]
    g = largest(o)
    fans = [Point(x, 3.36).buffer(0.40, quad_segs=14) for x in (-0.86, 0.0, 0.86)]
    face = g
    for f in fans:
        face = face.difference(f)
    out.append(plate(largest(face), 0.10, 0.015, "armour", 0.4, step=0.15).move((0, y, 0), x=-X, y=Z))
    for x in (-0.86, 0.0, 0.86):                                       # three great fans, hot behind
        c = np.array([x, y, 3.36])
        out.append(lathe([(0.40, -0.10), (0.45, -0.10), (0.45, 0.08), (0.40, 0.10), (0.385, 0.02), (0.385, -0.30)], 40, 0.010, "titan", heat=([-0.3, 0.1], [0.7, 0.2])).move(c, z=Y))
        out.append(lathe([(0.39, -0.24), (0, -0.24)], 30, 0.0, "glow").move(c, z=Y))
        for k in (0.16, 0.28):
            out.append(lathe([(k - 0.008, 0.075), (k + 0.008, 0.075), (k + 0.008, 0.09), (k - 0.008, 0.09), (k - 0.008, 0.075)], 30, 0.002, "steel").move(c, z=Y))
        for a in range(4):
            r = np.array([np.cos(a * np.pi / 2 + 0.4), 0, np.sin(a * np.pi / 2 + 0.4)])
            out.append(rod(c + Y * 0.085, c + Y * 0.085 + r * 0.42, 0.009, 6, "steel", 0.0))
    # the stern of the hull: the door of the hold, that comes down as a ramp
    c = section(P.HULL[-1][0])
    y = P.HULL[-1][0]
    o = Polygon([(c[0][0], c[0][2]), (c[1][0], c[1][2]), (c[2][0], c[2][2]), (-c[2][0], c[2][2]), (-c[1][0], c[1][2]), (-c[0][0], c[0][2])])
    ramp = soften(Polygon([(-0.74, 2.02), (0.74, 2.02), (0.82, 2.76), (-0.82, 2.76)]), 0.05)
    out.append(plate(largest(o.difference(ramp.buffer(0.02))), 0.12, 0.015, "armour", 0.35, step=0.2).move((0, y, 0), x=-X, y=Z))
    out.append(plate(ramp, 0.08, 0.012, "rust", 0.6, step=0.2).move((0, y - 0.02, 0), x=-X, y=Z))
    for x in np.linspace(-0.6, 0.6, 5):
        out.append(box((0.05, 0.05, 0.62), 0.008, "frame").move((x, y + 0.03, 2.39)))
    for s in (-1, 1):
        out.append(rod((0.92 * s, y + 0.05, 1.98), (0.92 * s, y + 0.06, 2.74), 0.030, 12, "chrome"))
        body, light = K.lamp(0.06, 0.08)
        out += [q.move((1.08 * s, y + 0.10, 2.66), z=(0.1 * s, 1.0, -0.35)) for q in (body, light)]
        # the two spines
        b = np.array([1.22 * s, 7.55, 3.62])
        q = K.spread([b, b + (0.30 * s, 0.75, 0.22), b + (0.62 * s, 1.75, 0.72), b + (0.74 * s, 2.80, 1.62)], 34)
        h = np.interp(np.linspace(0, 1, 34), [0, .10, .55, 1], [.17, .165, .085, .008])
        out.append(K.beam(q, 0.62 * h, h, cut=0.30, mat="armour", tone=0.4))
        for k in (3, 8, 13):
            out.append(K.beam(np.array([q[k] - (q[k + 1] - q[k]) * 0.35, q[k] + (q[k + 1] - q[k]) * 0.35]), 0.62 * h[k] + 0.018, h[k] + 0.018, cut=0.30, mat="bronze"))
        out.append(box((0.34, 0.46, 0.34), 0.03, "frame").move(b + (-0.02 * s, -0.10, -0.03), y=(0.35 * s, 1, 0.25), z=Z))
    return Part.join(out)


def barbs():
    """The rear corner of every plate of the shell goes on in a point, like the edge of a woodlouse. Left side."""
    from harvester_shell import _sweep, rib, rise
    out = []
    for i, (a, b, high) in enumerate(P.PLATES[:-1]):
        k = _sweep(i)[1]
        e = rib(b, 3.3, 3.99, k, 8)[-1]
        s, v = float(e[0]), float(e[1])
        p = SA.point(np.array([s]), np.array([v]))[0]
        n = SHELL.normal(np.array([s]), np.array([v]))[0]
        c = p + n * (high * 0.92) + (0, -0.06, 0.02)
        L = float(np.interp(i, [0, 4], [1.25, 0.85]))
        q = K.spread([c + (-0.03, -0.70 * L, 0.16), c + (0.03, -0.20, 0.06), c + (0.13, 0.32 * L, -0.10), c + (0.20, 0.98 * L, -0.12)], 22)
        t = np.linspace(0, 1, 22)
        out.append(K.beam(q, np.interp(t, [0, .3, .6, 1], [.03, .11, .09, .006]), np.interp(t, [0, .3, .6, 1], [.14, .29, .20, .008]), cut=0.32, mat="armour", tone=0.4))
        out += [bolt(0.022, 0.015).move(q[j] + (0.085, 0, 0.0), z=X) for j in (4, 7, 10)]
    return Part.join(out)


def masts():
    """Aerials, a crane, lamps on the back: small things that tell how large the rest is."""
    out = []
    for g, s, h in ((1.35, 2.6, 1.35), (-1.45, 3.1, 1.0), (1.5, 13.2, 1.5)):
        q = lay(np.array([s]), g)
        p = SA.point(q[:, 0], q[:, 1])[0]
        out.append(lathe([(0, 0), (0.07, 0), (0.05, 0.10), (0, 0.10)], 14, 0.004, "frame").move(p))
        out.append(rod(p + Z * 0.05, p + Z * h, 0.014, 8, "steel", 0.0, r2=0.004))
        for k in (0.45, 0.62, 0.75):
            out.append(rod(p + Z * h * k - X * 0.16 * (1.4 - k), p + Z * h * k + X * 0.16 * (1.4 - k), 0.005, 5, "steel", 0.0))
    for g, s in ((1.55, 3.45), (-1.55, 3.45), (2.0, 0.55), (-2.0, 0.55)):                                  # lights that look at the works
        q = lay(np.array([s]), g)
        p = SA.point(q[:, 0], q[:, 1])[0] + Z * (0.36 if s > 3 else 0.12)
        out.append(rod(p - Z * 0.2, p + Z * 0.22, 0.020, 8, "frame", 0.0))
        for dx in (-0.10, 0.10):
            body, light = K.lamp(0.070, 0.09)
            z = unit(np.array([0.25 * np.sign(g), -1.0, -0.45]))
            out += [k.move(p + (dx, -0.03, 0.26), z=z) for k in (body, light)]
    return Part.join(out)
