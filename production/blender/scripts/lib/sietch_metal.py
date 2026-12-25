"""What is made of metal in the sietch: the great door, the harp that gathers the dew, the blades of the wind catchers, the lift, rails, lamps, doors.
Metres, in the axes of the sietch. The metal is the dark brushed one of the machines."""
from __future__ import annotations

import numpy as np
from shapely.geometry import LineString, Polygon

import sietch as S
from parts import Part, actuator, bolt, box, collar, lathe, plate, ring_of, rod, tube, unit
from yard import beam, copies, ladder, tank

X, Y, Z = np.eye(3)
MID = -0.9                     # the axis of the portal
DOOR_Y, HIGH, HALF = 58.0, 21.0, 5.55
OPEN = dict(L=74.0, R=57.0)    # degrees


def rail(path, high=1.05, every=1.6, r=0.028):
    p = np.asarray(path, float)
    out = [tube(p + Z * high * k, w, 6, "steel", caps=False) for k, w in ((1.0, r), (0.55, 0.7 * r))]
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    for q in np.linspace(0, d[-1], max(int(round(d[-1] / every)), 1) + 1):
        c = np.array([np.interp(q, d, p[:, k]) for k in range(3)])
        out.append(rod(c - Z * 0.1, c + Z * high, 0.9 * r, 6, "steel", 0.0))
    return Part.join(out)


# ------------------------------------------------------------------------- the great door ---
def _seam(z):
    """The line where the two leaves meet: it bends, so that one holds the other."""
    t = np.asarray(z) / HIGH
    return 0.95 * np.sin(np.pi * 1.5 * t + 0.35) * (1 - 0.25 * t)


def leaf(side):
    """One leaf, its hinge along z at the origin, reaching towards +x when it is shut; its face looks to -y."""
    m = 1 if side == "L" else -1
    zs = np.linspace(0.12, HIGH - 0.12, 46)
    edge = HALF + m * _seam(zs) - 0.02
    outline = Polygon([(0.0, 0.12)] + list(zip(edge, zs)) + [(0.0, HIGH - 0.12)])
    face = lambda y: dict(at=(0, y, 0), x=X, y=Z)
    out = [plate(outline, 0.24, 0.03, "paint_dark", 0.35, step=0.4, h=2.0).move(**face(0.0))]
    inner = outline.buffer(-0.42, join_style=1)
    # sheets between the veins: five fields, each its own shade
    foot = np.array([0.0, 2.2])
    veins = []
    for k, (z1, bow) in enumerate(((1.6, -0.6), (5.2, -0.9), (9.4, -0.8), (13.8, -0.2), (17.6, 0.7), (20.2, 1.3))):
        end = np.array([np.interp(z1, zs, edge) - 0.25, z1])
        t = np.linspace(0, 1, 26)[:, None]
        c = 0.5 * (foot + end) + np.array([-0.9 - 0.35 * k, bow + 1.7 * k * 0.55])
        veins.append((1 - t) ** 2 * foot + 2 * t * (1 - t) * c + t * t * end)
    cuts = LineString(veins[0]).buffer(0.16)
    for v in veins[1:]:
        cuts = cuts.union(LineString(np.r_[v, v[-1:] + (v[-1:] - v[-2:-1]) * 4]).buffer(0.16))
    for y, turn in ((-0.17, 1), (0.17, -1)):
        for k, q in enumerate(getattr(inner.difference(cuts), "geoms", [inner.difference(cuts)])):
            if q.area < 0.5:
                continue
            bands = np.arange(q.bounds[1], q.bounds[3], 2.3 + 0.25 * k)
            for n, b in enumerate(bands):
                w = q.intersection(Polygon([(-1, b), (9, b + 0.9), (9, b + 3.02 + 0.25 * k), (-1, b + 2.12 + 0.25 * k)]))
                for g in getattr(w, "geoms", [w]):
                    if g.geom_type == "Polygon" and g.area > 0.12:
                        out.append(plate(g, 0.10, 0.018, "armour", (0.37 * n + 0.21 * k) % 1.0, corner=0.06, step=0.3, h=1.5).move(**face(y)))
    for y, d in ((-0.24, -1), (0.24, 1)):
        for k, v in enumerate(veins):
            n = len(v)
            t = np.linspace(0, 1, n)
            p = np.c_[v[:, 0], np.full(n, y), v[:, 1]]
            out.append(beam(p, 0.13 * (1.25 - 0.6 * t), 0.20 * (1.3 - 0.75 * t), up=Y * d, cut=0.3, mat="frame", tone=0.3 + 0.05 * k, side=None))
            q = p[2:-1:3] + Y * d * 0.20
            for s in (-0.34, 0.34):
                w = unit(np.gradient(p, axis=0))[2:-1:3]
                out.append(copies(bolt(0.045, 0.03), q + np.cross(w, Y) * s - Y * d * 0.03, X, np.cross(Y * d, X), Y * d))
        # the frame of the leaf
        rim = np.array(outline.buffer(-0.20, join_style=1).exterior.coords)[::1]
        out.append(tube(np.c_[rim[:, 0], np.full(len(rim), y), rim[:, 1]], 0.15, 8, "frame", tone=0.4, caps=False))
    # the bars that lock it, and the wheel that throws them
    hub = np.array([2.35, -0.55, 8.9])
    wheel = [lathe([(0, -0.10), (1.30, -0.10), (1.38, -0.04), (1.38, 0.10), (1.10, 0.14), (1.02, 0.06), (0.52, 0.06), (0.46, 0.26), (0.20, 0.32), (0, 0.32)], 60, 0.012, "bronze"),
             ring_of(box((0.20, 0.13, 0.17), 0.012, "steel"), 36, 1.45), ring_of(bolt(0.05, 0.04), 10, 0.76).move((0, 0, 0.07))]
    out.append(Part.join(wheel).move(hub, z=-Y, x=X))
    for i, z in enumerate((3.4, 6.6, 9.9, 13.3, 17.0)):
        e = np.interp(z, zs, edge)
        a, b = np.array([e - 1.9, -0.52, z]), np.array([e + 0.42, -0.52, z])
        out += [rod(a, b, 0.105, 16, "chrome", 0.012)] + [collar(a + (b - a) * k, X, 0.115, 0.21, 0.22, 6, "metal") for k in (0.35, 0.72)]
        w = hub + 0.82 * np.array([np.cos(0.5 + i * 1.25), 0, np.sin(0.5 + i * 1.25)]) - Y * 0.18
        out.append(rod(w, a - Y * 0.02, 0.055, 10, "steel", 0.006))
        out.append(lathe([(0, -0.09), (0.13, -0.09), (0.13, 0.09), (0, 0.09)], 18, 0.01, "bronze").move(a, z=Y, x=X))
    # hinges
    for z in (1.5, 7.2, 13.0, 19.2):
        out += [lathe([(0, -0.62), (0.40, -0.62), (0.40, 0.62), (0, 0.62)], 30, 0.03, "metal").move((-0.05, 0, z)),
                beam([(0.1, 0, z), (1.9, 0, z), (2.6, 0, z)], np.array([0.33, 0.33, 0.24]), np.array([0.46, 0.24, 0.10]), up=Z, mat="frame", tone=0.25)]
    return Part.join(out)


def ram_at(m, angle):
    """A ram of the leaf m (-1 left, 1 right), open by so many degrees: its foot (x, y), the way it points (radians), its length."""
    a, foot = np.radians(angle), np.array([MID + m * (HALF + 0.35), DOOR_Y + 3.3])
    d = np.array([MID + m * HALF, DOOR_Y]) + 2.5 * np.array([-m * np.cos(a), np.sin(a)]) + 0.38 * np.array([m * np.sin(a), np.cos(a)]) - foot
    return foot, float(np.arctan2(d[1], d[0])), float(np.hypot(*d))


def door():
    """name -> part, and where the two leaves turn: {name: (hinge, degrees)}."""
    out, turn = {}, {}
    for side, m in (("L", -1), ("R", 1)):
        p = leaf(side)
        if m > 0:                                          # shut, the right leaf reaches towards -x, its face still to -y
            p = p.mirror()
        out[f"door_{side}"] = p
        turn[f"door_{side}"] = ((MID + m * HALF, DOOR_Y, 0.0), -OPEN[side] * m)
    # posts and lintel, sunk in the stone
    f = []
    for m in (-1, 1):
        x = MID + m * (HALF + 0.75)
        f.append(beam([(x, DOOR_Y, -1.0), (x, DOOR_Y, HIGH + 2.4)], 0.62, 0.75, up=Y, mat="paint", tone=0.3, side=X))
        for z in np.arange(1.0, HIGH + 1, 1.25):
            f.append(copies(bolt(0.07, 0.05), [(x + k, DOOR_Y - 0.75, z) for k in (-0.34, 0.34)], X, Z, -Y))
        for q, z in enumerate((4.4, 16.0)):                  # the rams that move it, each from its own foot
            foot, a, l = ram_at(m, OPEN["L" if m < 0 else "R"])
            n = f"door_ram_{'L' if m < 0 else 'R'}{q}"
            out[n], turn[n] = actuator((0, 0, 0), (l, 0, 0), 0.17, 0.6, Z), ((*foot, z), np.degrees(a))
            f.append(collar((*foot, z), Z, 0.12, 0.34, 0.5, 6, "frame"))
    t = np.linspace(-1, 1, 21)
    arch = np.c_[MID + t * (HALF + 1.4), np.full(21, DOOR_Y), HIGH + 0.75 + 0.55 * (1 - t * t)]
    f.append(beam(arch, 0.72, 0.62 + 0.25 * (1 - t * t), up=Z, mat="paint", tone=0.45))
    for y in (-0.76, 0.76):
        f.append(beam(arch + Y * y - Z * 0.35, 0.10, 0.16, up=Z, mat="frame", tone=0.2))
        f.append(beam(arch + Y * y + Z * 0.55, 0.10, 0.16, up=Z, mat="frame", tone=0.2))
    # the sill, and the half ring of blades over the lintel
    f.append(beam([(MID - HALF - 1, DOOR_Y, -0.02), (MID + HALF + 1, DOOR_Y, -0.02)], 0.55, 0.10, mat="tread", tone=0.5))
    for a in np.linspace(12, 168, 21):
        d = np.array([np.cos(np.radians(a)), 0, np.sin(np.radians(a))])
        o = np.array([MID, DOOR_Y, HIGH + 1.6])
        q = np.linspace(1.5, 5.6 if 40 < a < 140 else 5.0, 12)[:, None]
        s = (q[:, 0] - 1.5) / 4.1
        f.append(beam(o + d * q + Y * (0.7 * s[:, None] ** 2), 0.055, 0.42 * np.sin(np.pi * (0.12 + 0.76 * s)) ** 0.7, up=Y, cut=0.3, mat="armour", tone=0.3 + 0.4 * ((a * 7) % 1), side=np.cross(d, Y)))
    f.append(lathe([(0, -0.55), (1.35, -0.55), (1.55, -0.35), (1.55, 0.35), (1.35, 0.55), (0, 0.55)], 60, 0.03, "bronze", a0=0, a1=180).move((MID, DOOR_Y, HIGH + 1.6), z=-Y, x=X))
    out["door_frame"] = Part.join(f)
    return out, turn


# ------------------------------------------------------------------------- water ---
TOP, LOW = np.array([-1.3, 139.7, 43.0]), np.array([-2.0, 138.0, 4.4])


def harp(n=72):
    """Wires hung in the shaft of light under the great well: the night air leaves its dew on them, and it runs down to the basin. Returns the metal and the drops."""
    out, drops, r = [], [], np.random.default_rng(3)
    ring = lambda c, q, w, mat: out.append(lathe([(q, -w), (q + w, 0), (q, w), (q - w, 0), (q, -w)], 72, 0.01, mat).move(c))
    ring(TOP, 5.7, 0.20, "metal"), ring(TOP + Z * 0.7, 5.3, 0.10, "steel"), ring(LOW, 1.45, 0.12, "bronze")
    ring(0.52 * TOP + 0.48 * LOW, 2.62, 0.06, "steel")
    out.append(ring_of(box((0.55, 0.22, 0.30), 0.02, "frame"), 24, 5.7).move(TOP + Z * 0.1))
    for sense, twist in ((1, 118), (-1, 118)):
        for i in range(n):
            a = 2 * np.pi * i / n
            b = a + sense * np.radians(twist)
            p, q = TOP + 5.65 * np.array([np.cos(a), np.sin(a), 0]), LOW + 1.45 * np.array([np.cos(b), np.sin(b), 0])
            out.append(tube(np.linspace(p, q, 2), 0.013, 5, "chrome", caps=False))
            t = np.sort(r.uniform(0.05, 1.0, 16) ** 0.8)
            drops += [(*(p + (q - p) * k), r.uniform(0.020, 0.040)) for k in t]
    # it hangs from the rock
    for a in np.radians(np.arange(6) * 60 + 20):
        d = np.array([np.cos(a), np.sin(a), 0.0])
        o = TOP + 5.75 * d + Z * 0.2
        w = unit(d + Z * 0.75)
        L = float(S.probe(o[None], w[None], 40.0)[0])
        out += [tube(np.linspace(o, o + w * (L + 0.5), 2), 0.045, 8, "steel", caps=False), lathe([(0, -0.2), (0.42, -0.2), (0.36, 0.05), (0.12, 0.30), (0, 0.30)], 24, 0.02, "metal").move(o + w * L, z=-w)]
    # the basin over the pool
    out.append(lathe([(0, 2.35), (0.5, 2.40), (1.6, 2.75), (2.3, 3.45), (2.45, 3.95), (2.60, 3.95), (2.42, 3.30), (1.7, 2.55), (0.55, 2.15), (0.42, 1.0), (0.42, -4), (0, -4)][::-1], 72, 0.02, "bronze").move(LOW * (1, 1, 0)))
    for a in np.radians(np.arange(3) * 120 + 50):
        d = np.array([np.cos(a), np.sin(a), 0])
        o = LOW * (1, 1, 0)
        out.append(tube(np.array([o + d * 0.5 + Z * 2.6, o + d * 2.6 + Z * 2.9, o + d * 4.1 + Z * 2.2, o + d * 4.5 + Z * 1.1]), np.array([0.16, 0.12, 0.10, 0.09]), 12, "bronze"))
    return Part.join(out), np.array(drops)


def tanks():
    """Where the water is kept, by the pool: tall tanks and their pipes."""
    out = []
    for x, y, h, r in ((-25.5, 121.5, 5.2, 1.15), (-28.3, 123.8, 6.1, 1.25), (24.0, 125.5, 5.6, 1.2)):
        z = float(S.floor(x, y, 4.0)[0])
        out += [tank(h, r, "paint", 0.4, 4).move((x, y, z + 0.6 + h / 2)), rod((x, y, z - 0.2), (x, y, z + 0.8), 0.8 * r, 24, "frame", 0.03)]
        c = LOW * (1, 1, 0)
        d = unit(c - (x, y, 0))
        out.append(tube(np.array([(x, y, z + 0.9), *[np.array([x, y, z + 0.35]) + d * k for k in (1.6, 5.0, 8.0)]]), 0.12, 12, "metal"))
        out.append(ladder(np.array([x, y, z]) - d * (r + 0.1) + Z * 0.2, np.array([x, y, z + h]) - d * (r + 0.1), np.cross(d, Z), 0.5, 0.2, cage=False))
    return Part.join(out)


# ------------------------------------------------------------------------- wind ---
def catchers():
    """Blades across the mouths of the great fins, a mast on each."""
    out = []
    for px, py, foot, high, chord, turn in S.CATCHERS:
        c, s = np.cos(turn), np.sin(turn)
        ex, ey = np.array([c, s, 0]), np.array([-s, c, 0])
        o = np.array([px, py, foot])

        def at(p, q, t):
            return o + ex * (p - 0.15 * high * t ** 1.8) + ey * q + Z * t * high
        for t in np.arange(0.415, 0.915, 0.85 / high):
            half, thick = 0.5 * chord * (1 - 0.34 * t ** 1.5), 0.20 * chord * (1 - 0.38 * t)
            q = 0.70 * thick * 0.78
            m = at(-0.86 * half, 0, t)
            out.append(beam([m - ey * q, m - ey * 0.4 * q - ex * 0.10, m + ey * 0.4 * q - ex * 0.10, m + ey * q], 0.42, 0.035, up=unit(Z + 0.75 * ex), cut=0.3, mat="armour", tone=(t * 37) % 1))
        for k in (-0.5, 0.0, 0.5):
            t = np.linspace(0.40, 0.93, 22)
            half, thick = 0.5 * chord * (1 - 0.34 * t ** 1.5), 0.20 * chord * (1 - 0.38 * t)
            out.append(tube(np.array([at(-0.86 * h - 0.45, k * w, q) for h, w, q in zip(half, thick, t)]), 0.09, 8, "steel", caps=False))
        tip = at(0, 0, 0.98)
        out += [tube(np.linspace(tip, tip + Z * 0.17 * high - ex * 0.02 * high, 8), np.linspace(0.20, 0.05, 8), 10, "metal")]
        for k in (0.35, 0.7):
            out.append(lathe([(0, -0.05), (0.75 - 0.4 * k, -0.05), (0.75 - 0.4 * k, 0.05), (0, 0.05)], 24, 0.01, "bronze").move(tip + (Z * 0.17 - ex * 0.02) * high * k))
    return Part.join(out)


# ------------------------------------------------------------------------- the court ---
LIFT = 0.585                  # its angle on the curve of the front


def lift(stop=38.5, top=79.0):
    e, s = np.array([np.sin(LIFT), np.cos(LIFT), 0]), np.array([np.cos(LIFT), -np.sin(LIFT), 0])
    at = lambda z, r, q=0.0: e * (S.COURT + 0.045 * z - r) + s * q + Z * z
    out = []
    for q in (-1.35, 1.35):
        p = np.array([at(z, 4.9, q) for z in np.linspace(-0.5, top, 12)])
        out += [beam(p, 0.13, 0.17, up=e, mat="frame", tone=0.3), beam(p + e * 1.1, 0.09, 0.10, up=e, mat="frame", tone=0.5)]
        z = np.arange(1.0, top, 2.2)
        for a, b in zip(z[:-1], z[1:]):
            out.append(rod(at(a, 4.9, q), at(b, 3.8, q), 0.045, 6, "steel", 0))
            out.append(rod(at(b, 4.9, q), at(b, 3.8, q), 0.045, 6, "steel", 0))
        for w in (10.0, 27.0, 36.0, 47.5, 57.8, 70.4, 77.5):
            o = at(w, 3.8, q)
            L = float(S.probe(o[None], e[None], 9.0)[0])
            out += [rod(o, o + e * (L + 0.4), 0.09, 10, "metal", 0.01), lathe([(0, -0.02), (0.34, -0.02), (0.30, 0.09), (0, 0.09)], 20, 0.01, "metal").move(o + e * L, z=-e)]
    for w in np.arange(3.0, top, 4.4):
        out.append(rod(at(w, 4.9, -1.35), at(w, 4.9, 1.35), 0.05, 6, "steel", 0))
    # the cage
    c = at(stop, 6.2)
    for z in (0.0, 2.9):
        out.append(box((2.5, 2.2, 0.14), 0.02, "tread", 0.5).move(c + Z * z, x=s, z=Z))
    for a in (-1.18, 1.18):
        for b in (-1.02, 1.02):
            out.append(rod(c + s * a + e * b, c + s * a + e * b + Z * 2.9, 0.05, 8, "steel", 0))
    for z in (0.5, 1.05):
        out.append(tube(np.array([c + s * a + e * b + Z * z for a, b in ((1.18, 1.02), (1.18, -1.02), (-1.18, -1.02), (-1.18, 1.02))]), 0.03, 6, "steel"))
    for q in (-0.35, 0.35):
        out.append(tube(np.linspace(c + s * q + Z * 2.9, at(top + 0.6, 6.2, q), 2), 0.025, 6, "steel", caps=False))
    # its winch
    h = at(top + 0.8, 0)
    for q in (-1.0, 1.0):
        out.append(beam([h + s * q + e * 2.0, h + s * q - e * 4.5, h + s * q - e * 7.6], 0.16, np.array([0.45, 0.32, 0.18]), mat="paint", tone=0.4))
    out.append(lathe([(0, -0.5), (0.85, -0.5), (0.85, -0.38), (0.70, -0.32), (0.70, 0.32), (0.85, 0.38), (0.85, 0.5), (0, 0.5)], 44, 0.02, "bronze").move(at(top + 1.0, 6.2), z=s, x=e))
    return Part.join(out)


def small_door(w=1.15, h=2.25):
    """A door of the galleries, tight against the dry air: its frame, its leaf, the wheel. Its face looks to -y, its foot is at the origin."""
    c = lambda a, b, r: Polygon([(-a / 2, 0), (a / 2, 0), (a / 2, b), (-a / 2, b)]).buffer(-r).buffer(r, quad_segs=6)
    out = [plate(c(w + 0.42, h + 0.22, 0.4).difference(c(w, h, 0.32)), 0.34, 0.02, "frame", 0.3, step=0.2).move((0, 0, 0), x=X, y=Z),
           plate(c(w, h, 0.32), 0.12, 0.02, "paint", 0.6, step=0.2).move((0, 0.02, 0), x=X, y=Z)]
    out += [lathe([(0.20, -0.02), (0.235, 0), (0.20, 0.02), (0.165, 0), (0.20, -0.02)], 28, 0.004, "steel").move((0.12, -0.16, 0.52 * h), z=-Y, x=X), rod((0.12, -0.02, 0.52 * h), (0.12, -0.2, 0.52 * h), 0.035, 12, "bronze")]
    out += [box((w * 0.86, 0.07, 0.07), 0.01, "metal").move((0, -0.06, z), x=X, z=Z) for z in (0.22 * h, 0.80 * h)]
    return Part.join(out)


def lamp(r=0.16):
    """A lamp of the sietch: a globe held in three ribs, hung by its crown. What shines is a part of its own."""
    out = [lathe([(0, 0.95 * r), (0.42 * r, 0.95 * r), (0.52 * r, 1.10 * r), (0.20 * r, 1.45 * r), (0.07 * r, 1.6 * r), (0, 1.6 * r)], 20, 0.004, "bronze"),
           lathe([(0, -1.32 * r), (0.10 * r, -1.28 * r), (0.34 * r, -1.02 * r), (0.30 * r, -0.92 * r), (0, -0.92 * r)], 20, 0.004, "bronze")]
    t = np.linspace(-1.25, 1.25, 11)
    for a in np.radians((0, 120, 240)):
        d = np.array([np.cos(a), np.sin(a), 0])
        out.append(tube(np.outer(np.cos(t) * 1.12 * r, d) + np.outer(np.sin(t) * 1.12 * r, Z), 0.055 * r, 5, "bronze", caps=False))
    n = np.linspace(-np.pi / 2, np.pi / 2, 13)
    return Part.join(out), lathe(list(zip(np.cos(n) * r, np.sin(n) * r)), 24, 0.0, "globe")


def bridge_rails():
    """Rails on the blade of stone between the two prows of the mouth, and the watcher's mast."""
    out = []
    x = np.linspace(-76, -26, 41)
    v = (x + 50) / 30
    for k in (-1, 1):
        y = S.GATE_WALL + 0.10 * S.BRIDGE - 4.0 - k * (3.3 + 3.6 * v * v)
        z = S.floor(x, y, S.BRIDGE + 3.5, 8.0)
        ok = z > S.BRIDGE - 4
        if ok.sum() > 6:
            out.append(rail(np.c_[x, y, z][ok]))
    return Part.join(out)


def shelf():
    """The place where a craft lands: lights sunk along its lip, two arms that hold it, a mast with its vane."""
    sx, sy, sz, sr = S.SHELF
    out, lights = [], []
    for a in np.radians(np.arange(200, 341, 11.5)):
        x, y = sx + (sr - 1.4) * np.cos(a), sy + (sr - 1.4) / 0.94 * np.sin(a)
        z = float(S.floor(x, y, sz + 3.0, 6.0)[0])
        if z > sz - 2:
            out.append(lathe([(0, -0.1), (0.30, -0.1), (0.30, 0.05), (0.20, 0.14), (0.17, 0.10), (0, 0.10)], 24, 0.01, "metal").move((x, y, z)))
            lights.append((x, y, z + 0.13))
    for m in (-1, 1):
        x, y = sx + m * 17.0, sy + 2.0
        z = float(S.floor(x, y, sz + 3.0, 6.0)[0])
        p = np.array([(x, y, z - 0.3), (x + m * 0.4, y, z + 2.2), (x - m * 1.2, y - 0.5, z + 4.6), (x - m * 4.4, y - 1.0, z + 5.0)])
        out += [beam(p, np.array([0.55, 0.42, 0.34, 0.20]), np.array([0.7, 0.5, 0.42, 0.24]), up=Y, mat="paint", tone=0.4), collar(p[1], Y, 0.22, 0.62, 1.3, 8, "metal"), collar(p[2], Y, 0.18, 0.5, 1.1, 8, "metal"), actuator(p[0] + (m * 1.1, 0, 0.5), p[2] + (m * 0.2, 0, -0.2), 0.15, 0.6, Y)]
    return Part.join(out), np.array(lights)


# ------------------------------------------------------------------------- where the lamps are ---
def globes():
    """Lamps: (x, y, z, power share). In the galleries, along the portal, in the hall."""
    r = np.random.default_rng(4)
    out = []
    for k, (lo, high) in enumerate(S.LEVELS):
        for u in np.arange(-63, 64, 4.7) + r.uniform(-1.4, 1.4, 28):
            if abs(u + 1) < 9 or abs(u) > 100 - lo * 0.9 or r.random() < 0.22:
                continue
            a = u / S.COURT
            for deep in (4.6, 3.6, 2.6, 5.6):
                rho = S.COURT + 0.045 * lo + deep
                p = np.array([np.sin(a) * rho, np.cos(a) * rho, lo + 0.55 * high])
                if S.solid(*p) > 0.45:
                    up = float(S.probe(p[None], Z[None], 6.0)[0])
                    out.append((*(p + Z * max(up - 0.75, 0.0)), 1.0, up))
                    break
    for x, y, z in ((-6.2, 52.5, 12), (4.4, 52.5, 12), (-5.6, 56, 26), (3.8, 56, 26), (-0.9, 74, 19), (-0.9, 88, 21), (-5.5, 66, 9), (3.7, 66, 9), (-4, 60, 40), (2.4, 62, 44)):
        out.append((x, y, z, 2.2, 0.0))
    # along the cleft, now on one side, now on the other
    for i, y in enumerate((-158, -141, -126, -112, -97, -82, -68, -55)):
        x = float(np.interp(y, S.CLEFT[:, 1], S.CLEFT[:, 0]))
        o, d = np.array([[x, y, 4.6]]), np.array([[1.0 if i % 2 else -1.0, 0, 0]])
        if S.solid(*o[0]) > 0:
            far = float(S.probe(o, d, 20.0)[0])
            out.append((*(o + d * max(far - 0.9, 0))[0], 2.2, 0.0))
    cx, cy, hw, hl, hh = S.HALL
    for z, k, n, o in ((13.0, 0.93, 15, 0.2), (25.5, 0.86, 13, 0.5), (38.0, 0.77, 10, 0.1)):
        for a in o + np.arange(n) * 2 * np.pi / n:
            for q in np.arange(1.02, 0.4, -0.03):
                p = np.array([cx + np.sin(a) * hw * k * q, cy + np.cos(a) * hl * k * q, z])
                if S.solid(*p) > 0.8:
                    out.append((*p, 1.5, 0.0))
                    break
    for x, y, z in ((-20, 104, 4.6), (16, 103, 5.4), (-21, 148, 5.2), (20, 150, 4.6), (-9, 171, 5.2), (9, 172, 4.8), (-14, 120, 8.5), (13, 124, 9.5), (6, 158, 7.0)):
        if S.solid(x, y, z) > 0.6:
            out.append((x, y, z, 2.0, 0.0))
    return np.array(out)


def gallery_doors():
    """Where the small doors stand in the walls at the back of the galleries: foot and the way out."""
    r, out = np.random.default_rng(8), []
    for k, (lo, high) in enumerate(S.LEVELS):
        for u in np.arange(-60, 61, 8.3) + r.uniform(-2, 2, 15):
            if abs(u + 1) < 8 or abs(u) > 98 - lo * 0.9 or r.random() < 0.25:
                continue
            a = u / S.COURT
            e = np.array([np.sin(a), np.cos(a), 0.0])
            p = e * (S.COURT + 0.045 * lo + 4.5) + Z * (lo + 0.5 * high)
            if S.solid(*p) < 0.7:
                continue
            far = float(S.probe(p[None], e[None], 7.0)[0])
            q = p + e * (far - 0.10)
            z = float(S.floor(*(q - e * 0.6), 6.0)[0])
            if far < 6.5 and high - 2 < 5 and q[2] - z < 4:
                out.append((q[0], q[1], z, a))
    return np.array(out)


def steps():
    """The stairs cut on the ledge that climbs the court's side: blocks of the rock itself (points, faces)."""
    V, F, n = [], [], 170
    for i in range(n):
        t0, t1 = i / n, (i + 1.06) / n
        z = 29.0 * (i + 1) / n + 0.42
        a0, a1 = 2.72 - 1.55 * t0, 2.72 - 1.55 * t1
        c = []
        for q in (z - 1.2, z):
            for a, rho in ((a0, 41.7), (a1, 41.7), (a1, 48.4), (a0, 48.4)):
                c.append((np.sin(a) * rho, np.cos(a) * rho, q))
        b = 8 * i
        V += c
        F += [(b + 4, b + 5, b + 6, b + 7), (b + 0, b + 1, b + 5, b + 4), (b + 1, b + 2, b + 6, b + 5), (b + 3, b + 0, b + 4, b + 7)]
    return np.array(V), np.array(F)
