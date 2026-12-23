"""Inside the glass: floor, seats, instruments, sticks, frames of the cabin."""
from __future__ import annotations

import numpy as np
from shapely.geometry import Point, Polygon, box as rect

import thopter_plan as P
from gear_parts import loft
from hull_parts import HULL
from parts import Part, box, lathe, largest, plate, rod, sheet, soften, spline, sweep, tube, unit
from skin import Chart, plane

rng = np.random.default_rng(31)
FLOOR = -0.95
BACK = 0.35                   # seats and instruments stand this far behind the place where they are drawn
X, Y, Z = np.eye(3)


def half_width(s, z, inset=0.07):
    """Free half width of the cabin at a height."""
    s = np.atleast_1d(np.asarray(s, float))
    o = np.stack([np.zeros_like(s), s - P.CG, np.full_like(s, z)], -1)
    return HULL.cast(o, np.broadcast_to(X, o.shape), 2.5) - inset


def lining():
    """Floor in treads, hoops of the neck, rear bulkhead, sills under the glass."""
    out = []
    s = np.linspace(0.62, 4.95, 60)
    w = half_width(s, FLOOR)
    ch = Chart(lambda u, v: np.stack([v, u - P.CG, np.full_like(np.asarray(u, float), FLOOR)], -1))
    ch.out = lambda p: np.broadcast_to(Z, p.shape)
    area = Polygon(np.r_[np.c_[s, w], np.c_[s, -w][::-1]])
    for a, b in ((0.62, 1.65), (1.65, 2.75), (2.75, 3.75), (3.75, 4.95)):
        for c, d in ((-2, -0.18), (-0.18, 0.18), (0.18, 2)):
            g = largest(area.intersection(rect(a, c, b, d)))
            if g.area > 0.02:
                out.append(sheet(ch, g, 0.008, 0.02, 0.004, 0.02, 0, h=0.2, mat="tread" if abs(c + d) < 1 else "inside", tone=0.4))
    for k in (3.42, 3.92, 4.42, 4.92):                                 # hoops
        f = np.linspace(-1.0, 1.0, 121)
        q = np.abs(f)
        sv = k + 0.35 * (0.5 - q)
        a = q * HULL.girth(sv)
        n = HULL.normal(sv, a) * np.where(f < 0, -1, 1)[:, None] ** np.array([1, 0, 0])
        p = HULL.point(sv, a) * np.stack([np.where(f < 0, -1, 1), np.ones(121), np.ones(121)], 1)
        out.append(sweep(p - n * 0.045, np.tile(Y, (121, 1)), -n, [(-0.045, -0.02), (-0.045, 0.040), (-0.036, 0.050), (0.036, 0.050), (0.045, 0.040), (0.045, -0.02)], False, "frame", 0.5))
    y = 4.98 - P.CG                                                    # bulkhead behind the passengers
    a = np.linspace(0, 1, 60)
    c = HULL.point(np.full(60, 4.98), a * HULL.girth(4.98))
    g = Polygon(np.r_[c[:, [0, 2]], (c[:, [0, 2]] * (-1, 1))[::-1]]).buffer(-0.05)
    w = plane((0, y, 0), X, Z)
    w.out = lambda p: np.broadcast_to(-Y, p.shape)
    hatch = soften(rect(-0.40, -0.80, 0.40, 0.72), 0.14)
    out.append(sheet(w, Polygon(g.exterior, [hatch.exterior]), 0, 0, 0.004, 0.03, 0, h=0.2, mat="inside"))
    out.append(sheet(w, hatch, 0.012, 0, 0.006, 0.03, 0.01, h=0.2, mat="paint_dark", tone=0.6))
    for sgn in (-1, 1):                                                # padded sills
        s = np.linspace(0.85, 3.3, 40)
        z = np.interp(s, [0.85, 1.6, 2.4, 3.3], [-0.60, -0.52, -0.42, -0.30])
        x = np.array([half_width(a_, b_, 0.085)[0] for a_, b_ in zip(s, z)])
        out.append(tube(np.c_[x * sgn, s - P.CG, z], 0.052, 12, "fabric", tone=0.3, up=Z, flat=1.4))
        for d in (0.12, 0.17):
            x1 = np.array([half_width(a_, b_ - d, 0.100)[0] for a_, b_ in zip(s, z)])
            out.append(tube(np.c_[x1 * sgn, s - P.CG, z - d], 0.011, 8, "rubber" if d > 0.15 else "bronze"))
    return Part.join(out)


def cushion(w, h, d, mat="fabric", tone=0.5, puff=0.5, channels=4):
    """Upholstered pad: width x, height y, thickness z, with sewn channels."""
    nx, ny = 26, 30
    u, v = np.linspace(-1, 1, nx), np.linspace(-1, 1, ny)
    U, V = np.meshgrid(u, v, indexing="ij")
    edge = np.clip(1 - np.abs(U) ** 6, 0, 1) ** 0.5 * np.clip(1 - np.abs(V) ** 6, 0, 1) ** 0.5
    groove = 0.10 * np.exp(-((((V + 1) / 2 * channels) % 1.0 - 0.5) / 0.055) ** 2) if channels else 0
    zz = d * (0.42 + 0.58 * edge * (1 - puff * 0.12 * (U ** 2 + V ** 2))) - d * groove * edge
    out = []
    for sgn in (1, -1):
        p = np.stack([U * w / 2, V * h / 2, (zz - 0.42 * d) * sgn if sgn > 0 else -(zz - 0.42 * d) * 0.6], -1)
        n = unit(np.cross(np.gradient(p, axis=0), np.gradient(p, axis=1))) * sgn
        i, j = np.meshgrid(np.arange(nx - 1), np.arange(ny - 1), indexing="ij")
        q = np.stack([i * ny + j, (i + 1) * ny + j, (i + 1) * ny + j + 1, i * ny + j + 1], -1).reshape(-1, 4)
        out.append(Part(p.reshape(-1, 3), n.reshape(-1, 3), None, q if sgn > 0 else q[:, ::-1], mat, np.c_[U.ravel() * w, V.ravel() * h], tone=tone))
    return Part.join(out)


def seat(s, x, z=-0.60, pilot=True):
    """Shell of metal, pads, headrest, belts, on two rails."""
    y = s - P.CG
    lean = np.radians(20 if pilot else 12)
    up = np.array([0, np.sin(lean), np.cos(lean)])                     # along the back
    fwd = np.array([0, -np.cos(lean), np.sin(lean)])                   # out of the back, towards the nose
    hip = np.array([x, y, z])
    out = []
    pan = np.array([0, -np.cos(np.radians(10)), np.sin(np.radians(10))])
    pn = np.array([0, np.sin(np.radians(10)), np.cos(np.radians(10))])
    out.append(cushion(0.46, 0.46, 0.10, channels=3).move(hip + pan * 0.22 + pn * 0.02, x=X, z=pn))
    out.append(cushion(0.46, 0.62, 0.09, channels=5).move(hip + up * 0.34 + fwd * 0.05, x=X, z=fwd))
    out.append(cushion(0.28, 0.17, 0.08, channels=0).move(hip + up * 0.80 + fwd * 0.06, x=X, z=fwd))
    back = soften(Polygon([(-0.25, -0.04), (0.25, -0.04), (0.27, 0.30), (0.22, 0.64), (0.13, 0.74), (0.13, 0.92), (-0.13, 0.92), (-0.13, 0.74), (-0.22, 0.64), (-0.27, 0.30)]), 0.04)
    for q in ((0, 0.18), (0, 0.42)):
        back = back.difference(Point(q).buffer(0.07))
    out.append(plate(largest(back), 0.016, 0.004, "frame", step=0.04).move(hip - fwd * 0.012, x=np.cross(up, fwd), z=fwd))
    for d in (-0.19, 0.19):
        out.append(tube(spline([hip + X * d + pan * 0.40 - pn * 0.05, hip + X * d - pn * 0.07, hip + X * d + up * 0.18 - fwd * 0.05, hip + X * d + up * 0.62 - fwd * 0.04], 20), 0.014, 10, "steel"))
        for e in (0.05, 0.36):
            out.append(rod(hip + X * d + pan * e - pn * 0.05, np.array([x + d, (hip + pan * e)[1], FLOOR + 0.03]), 0.014, 12, "steel"))
        out.append(box((0.045, 0.62, 0.035), 0.004, "metal").move((x + d, y - 0.18, FLOOR + 0.02)))
        out.append(tube(spline([hip + X * d * 0.55 + up * 0.66 + fwd * 0.10, hip + X * d * 0.62 + up * 0.36 + fwd * 0.115, hip + X * d * 0.45 + up * 0.12 + fwd * 0.12, hip + pan * 0.10 + pn * 0.10], 22), 0.020, 8, "belt", up=fwd, flat=0.14))
    out.append(lathe([(0, 0), (0.030, 0), (0.030, 0.012), (0.012, 0.018), (0, 0.018)], 18, 0.002, "steel").move(hip + pan * 0.10 + pn * 0.10, z=pn))
    return Part.join(out)


def cockpit():
    out = []
    # dashboard: one curved shell from side to side
    x = np.linspace(-0.98, 0.98, 41)
    prof = np.array([(0.98, -0.62), (0.98, -0.34), (1.04, -0.23), (1.16, -0.185), (1.30, -0.195), (1.385, -0.235), (1.365, -0.265), (1.29, -0.285), (1.23, -0.47), (1.25, -0.62)])
    pr = spline(prof, 44)
    R = []
    for a in x:
        k = 1 - 0.30 * abs(a) ** 2.4
        dz = 0.075 * np.exp(-((abs(a) - 0.47) / 0.24) ** 2)            # a hood above each pilot's instruments
        q = pr.copy()
        q[:, 1] = np.where(q[:, 1] > -0.42, q[:, 1] + dz * np.interp(q[:, 1], [-0.42, -0.25], [0, 1]), q[:, 1])
        q[:, 0] = 1.25 + (q[:, 0] - 1.25) * k + 0.22 * abs(a) ** 2.2
        R.append(np.c_[np.full(44, a), q[:, 0] - P.CG, q[:, 1]])
    out.append(loft(np.array(R), "paint_dark", 0.35))
    # its face, turned to the pilots, and the instruments on it
    nrm = unit(np.array([0, 0.94, 0.34]))
    upv = unit(np.cross(nrm, X))
    face = lambda a, b: np.array([a, 1.262 + 0.22 * abs(a) ** 2.2 - P.CG, -0.375]) + upv * b * (1 if upv[2] > 0 else -1) + nrm * 0.010
    for c in (-0.47, 0.47):
        out.append(plate(soften(rect(-0.27, -0.105, 0.27, 0.105), 0.03), 0.018, 0.004, "frame").move(face(c, 0), x=X, z=nrm))
        for a, b, r in ((-0.165, 0.0, 0.080), (0.0, 0.0, 0.090), (0.165, 0.0, 0.080)):
            m = face(c + a, b) + nrm * 0.008
            out.append(lathe([(r * 0.86, 0.0), (r, 0.0), (r, 0.012), (r * 0.92, 0.018), (r * 0.86, 0.010), (r * 0.86, 0.0)], 40, 0.001, "steel").move(m, x=X, z=nrm))
            d = lathe([(r * 0.88, 0.003), (0, 0.003)], 40, 0, "screen").move(m, x=X, z=nrm)
            d.uv = np.c_[(d.v - m) @ X, (d.v - m) @ np.cross(nrm, X)] / r
            d.paint(tone=float(rng.uniform()))
            out.append(d)
    for i in range(9):                                                 # switches between the two places
        for j in range(3):
            q = face(-0.13 + 0.0325 * i, -0.055 + 0.045 * j)
            out.append(lathe([(0, 0), (0.007, 0), (0.007, 0.010), (0.004, 0.013), (0.0035, 0.030), (0, 0.032)], 10, 0.001, "steel" if (i + j) % 4 else "bronze").move(q, z=nrm))
    # pedestal between the seats, throttles
    b = Polygon([(1.30, FLOOR), (2.46, FLOOR), (2.46, -0.60), (2.10, -0.52), (1.52, -0.47), (1.30, -0.44)])
    side = plate(soften(b, 0.03), 0.26, 0.012, "paint_dark", 0.5).move((0, -P.CG, 0), x=Y, z=X)
    out.append(side)
    for i, a in enumerate((-0.075, -0.025, 0.025, 0.075)):
        r0 = np.array([a, 1.78 - P.CG, -0.50])
        d = unit(np.array([0, -0.45 + 0.25 * i, 1.0]))
        out.append(rod(r0, r0 + d * 0.14, 0.006, 10, "steel"))
        out.append(lathe([(0, 0), (0.017, 0.004), (0.020, 0.018), (0.016, 0.034), (0, 0.038)], 16, 0, "bronze" if i % 2 else "rubber").move(r0 + d * 0.13, z=d))
    for i in range(5):
        for j in range(4):
            q = np.array([-0.08 + 0.053 * j, 2.02 + 0.075 * i - P.CG, -0.512 - 0.017 * i])
            out.append(box((0.034, 0.040, 0.012), 0.003, "rubber" if (i * j) % 3 else "lamp").move(q))
    for x0 in (-0.47, 0.47):                                           # sticks, pedals
        p = spline([(x0, 1.62 - P.CG, FLOOR), (x0, 1.60 - P.CG, -0.80), (x0, 1.72 - P.CG, -0.58), (x0, 1.74 - P.CG, -0.42)], 24)
        out.append(tube(p, 0.014, 12, "steel"))
        out.append(lathe([(0, -0.01), (0.021, 0), (0.019, 0.05), (0.022, 0.09), (0.019, 0.125), (0, 0.135)], 18, 0, "rubber").move(p[-1], z=p[-1] - p[-4]))
        out.append(lathe([(0.055, 0), (0.062, 0.01), (0.030, 0.08), (0.016, 0.10)], 24, 0, "rubber").move((x0, 1.62 - P.CG, FLOOR)))
        for d in (-0.11, 0.11):
            q = np.array([x0 + d, 0.98 - P.CG, FLOOR + 0.20])
            out.append(box((0.09, 0.012, 0.16), 0.004, "metal").move(q, x=X, z=unit(np.array([0, 0.45, 1.0]))))
            out.append(rod(q, q + (0, -0.02, -0.20), 0.010, 10, "steel"))
        m = 1 if x0 > 0 else -1
        c = np.array([x0 + m * 0.33, 2.02 - P.CG, -0.72])               # lever beside the seat
        e = c + unit(np.array([0, -1.0, 0.62])) * 0.42
        out.append(tube(np.linspace(c, e, 8), 0.015, 12, "steel"))
        out.append(tube(np.linspace(c + (e - c) * 0.68, e + (e - c) * 0.04, 8), 0.021, 14, "rubber"))
    # overhead console on the spine
    out.append(plate(soften(rect(-0.13, 1.95, 0.13, 3.0), 0.03), 0.045, 0.008, "paint_dark", 0.5).move((0, -P.CG - BACK, 0.76), x=X, z=Z, y=None))
    for i in range(10):
        for j in range(4):
            out.append(lathe([(0, 0), (0.008, 0), (0.008, -0.010), (0.004, -0.030), (0, -0.032)][::-1], 8, 0, "steel" if (i + 2 * j) % 5 else "bronze").move((-0.075 + 0.05 * j, 2.06 + 0.09 * i - P.CG - BACK, 0.737)))
    return Part.join(out)


def eyes():
    """What lights up behind the slanted panes of one side when the craft wakes: a bar of light, a softer one along the roof."""
    out = []
    s = np.linspace(0.52, 3.02, 48)
    f = HULL.share(s, np.linspace(2.80, 2.50, 48)) * HULL.girth(s)
    r = 0.030 * np.clip(np.minimum(np.linspace(0, 8, 48), np.linspace(8, 0, 48)), 0.25, 1)
    out.append(tube(HULL.off(s, f, np.full(48, -0.17)), r, 12, "eye"))
    out.append(tube(HULL.off(s, f, np.full(48, -0.205)), r * 1.5, 12, "frame"))
    s = np.linspace(1.7, 4.6, 40)
    f = HULL.share(s, 1.35) * HULL.girth(s)
    out.append(tube(HULL.off(s, f, np.full(40, -0.12)), 0.016, 10, "eye"))
    return Part.join(out)


def cabin():
    seats = [seat(2.12, sgn * 0.47) for sgn in (-1, 1)] + [seat(3.12, sgn * 0.44, -0.58, False) for sgn in (-1, 1)] + [seat(4.02, sgn * 0.36, -0.58, False) for sgn in (-1, 1)]
    return Part.join([lining(), Part.join([cockpit(), seats]).move((0, BACK, 0))])
