"""The shell of the harvester: great plates that overlap towards the tail, the trench along its back with the cyclones that part the spice
from the sand, the arches the carrier takes it by, the horn, the pipes that throw the clean sand behind."""
from __future__ import annotations

import numpy as np
import shapely
from shapely.geometry import LineString, Point, Polygon, box as rect

import harvester_plan as P
import yard as K
from hull_parts import SCREW, outwards, pieces, screws, stamp
from parts import Part, bolt, box, largest, lathe, plate, ribbon, ring_of, rod, sheet, soften, tube, unit
from skin import chart_of

SHELL = P.shell()
SA = outwards(chart_of(SHELL), np.array([0, 0.4, 2.6]))
X, Y, Z = np.eye(3)
rng = np.random.default_rng(7)
HEM = 4.0
SWEEP = 0.95                  # the edges of the plates run back from the spine to the hem, like an arrow head


def lay(s, g):
    """A place given by station and facet, on the map of the shell; a negative facet is on the right side."""
    s, g = np.broadcast_arrays(np.asarray(s, float), np.asarray(g, float))
    return np.stack([s, np.sign(g) * SHELL.share(s, np.abs(g)) * SHELL.girth(s)], -1)


def rib(s, g0, g1, sweep=SWEEP, n=70):
    """A line across the shell at station s of the spine."""
    g = np.linspace(g0, g1, n)
    x = np.full(n, float(s))
    for _ in range(4):
        x = np.minimum(s + sweep * SHELL.share(x, np.abs(g)) / 0.62, P.SHELL_END - 0.02)
    return lay(x, g)


def crease(g, s0, s1, n=120):
    return lay(np.linspace(s0, s1, n), g)


def _sweep(i):
    """The first edge is square, for the head; the last one too, for the tail."""
    a, b, _ = P.PLATES[i]
    return 0.10 if i == 0 else SWEEP * min(1.0, 0.45 + 0.30 * i), 0.10 if i == len(P.PLATES) - 1 else SWEEP * min(1.0, 0.45 + 0.30 * (i + 1))


def rise(i):
    """How high plate i stands above the shell: nothing in front, more and more towards its free edge."""
    a, b, high = P.PLATES[i]
    k0, k1 = _sweep(i)

    def f(q, u, v):
        w = np.abs(v) / SHELL.girth(u) / 0.62
        t = np.clip((u - (a + k0 * w)) / ((b + k1 * w) - (a + k0 * w)), 0, 1)
        return 0.03 + high * t ** 1.5 + (0.10 * np.clip(1 - (u - a) / 0.55, 0, 1) ** 2 if i == 0 else 0.0)
    return f


def outline(i, side):
    """Region of plate i: over the back in one piece (side 0), or its left half along the trench."""
    a, b, _ = P.PLATES[i]
    k0, k1 = _sweep(i)
    g0 = 1.0 if side else -HEM
    f, r = rib(a, g0, HEM, k0), rib(b, g0, HEM, k1)
    return Polygon(np.r_[f, lay(np.linspace(f[-1, 0], r[-1, 0], 20)[1:-1], HEM), r[::-1], lay(np.linspace(r[0, 0], f[0, 0], 20)[1:-1], g0)]).buffer(0)


def whole(i):
    a, b, _ = P.PLATES[i]
    return b < P.TRENCH[0] or a > P.TRENCH[1] - 0.2


def great_plate(i):
    """One plate of the shell: thick armour bent at the creases, sheets riveted on it, a heavy lip, the wall and struts under its free edge."""
    side = 0 if whole(i) else 1
    g = outline(i, side)
    a, b, high = P.PLATES[i]
    k0, k1 = _sweep(i)
    up = rise(i)
    lines = [crease(k * m, a - 0.6, min(b + 1.6, P.SHELL_END), 90) for k in (2, 3) for m in ((1, -1) if not side else (1,))]
    out = [sheet(SA, g, 0.0, 0.07, 0.022, 0.12, 0.0, h=0.17, rise=up, tone=0.30 + 0.14 * (i % 2), mat="armour", step=0.09, folds=lines)]
    out.append(stamp(SCREW, *screws(SA, out[0], 0.055, 0.17), size=2.4))
    # sheets on top of it, in rows that follow the creases
    inner = largest(g.buffer(-0.125, join_style="mitre"))
    cuts = [list(map(tuple, c)) for c in lines]
    rows = [1.0, 1.52, 2.0, 2.5, 3.0, 3.52, 4.0]
    r = np.random.default_rng(100 + i)
    for m in ((1, -1) if not side else (1,)):
        for g0, g1 in zip(rows[:-1], rows[1:]):
            cuts.append(crease(g1 * m, a - 0.6, min(b + 1.6, P.SHELL_END), 90))
            n = int(r.integers(2, 5))
            for t in (np.arange(1, n) + r.uniform(-0.18, 0.18, n - 1)) / n:
                q = rib(a + (b - a) * t, m * (g0 - 0.02), m * (g1 + 0.02), k0 + (k1 - k0) * t, 24)
                cuts.append(q)
    if not side:
        cuts += [crease(k, a - 0.6, b + 0.6, 90) for k in (1.0, -1.0)]
    tiles, pos, nrm = [], [], []
    for q in pieces(inner, cuts, least=0.02):
        t = sheet(SA, q, 0.014, 0.022, 0.006, 0.026, 0.014 + float(r.choice([0, 0.004, 0.008])), h=0.15, rise=up, tone=r.uniform(), mat="paint", step=0.07)
        if t is None:
            continue
        tiles.append(K.hang(t))
        p, n = screws(SA, t, 0.032, 0.125)
        pos.append(p)
        nrm.append(n)
    out += tiles + [stamp(SCREW, np.concatenate(pos), np.concatenate(nrm), size=1.35)]
    out += free_edge(i, side)
    p = Part.join(out)
    p.tiles = tiles
    return p


def free_edge(i, side):
    a, b, high = P.PLATES[i]
    _, k1 = _sweep(i)
    up = rise(i)
    out = []
    q = rib(b, (1.02 if side else -HEM + 0.02), HEM - 0.02, k1, 160)
    h = up(None, q[:, 0], q[:, 1])
    base, n = SA.point(q[:, 0], q[:, 1]), SHELL.normal(q[:, 0], q[:, 1])
    p = base + n * h[:, None]
    way = unit(np.gradient(p, axis=0))
    back = unit(np.cross(way, n))
    back *= np.sign(back[:, 1:2])
    row = lambda x, z: p + back * x + n * z
    lip = ribbon(np.stack([row(-0.13, 0.030), row(0.020, 0.036), row(0.052, 0.010), row(0.052, -0.110), row(0.020, -0.150), row(-0.10, -0.150)], 1), "frame", 0.35)
    if np.mean(np.sum(lip.n * (lip.v - np.repeat(p.mean(0)[None], len(lip.v), 0)), 1)) < 0:
        lip = K.outward(lip, p.mean(0))
    out.append(lip)
    for k in range(4, 157, 4):
        out.append(bolt(0.024, 0.016).move(p[k] - back[k] * 0.05 + n[k] * 0.034, z=n[k]))
    # the wall under the free edge, set back, with ribs and slits of light; struts in front of it
    if high > 0.15:
        r = rib(b - 0.34, (1.04 if side else -HEM + 0.05), HEM - 0.04, k1, 120)
        hh = up(None, r[:, 0], r[:, 1])
        f, m = SA.point(r[:, 0], r[:, 1]), SHELL.normal(r[:, 0], r[:, 1])
        w = unit(np.cross(unit(np.gradient(f, axis=0)), m))
        w *= np.sign(w[:, 1:2])
        wall = ribbon(np.stack([f - w * 0.05 - m * 0.10, f - m * 0.10, f + m * (hh - 0.10)[:, None], f - w * 0.05 + m * (hh - 0.10)[:, None]], 1), "inside", 0.4, closed=True)
        out.append(wall)
        for k in range(3, 118, 3):
            out.append(box((0.022, 0.030, float(hh[k]) + 0.02), 0.004, "frame").move(f[k] + w[k] * 0.012 + m[k] * hh[k] * 0.45, z=m[k], y=w[k]))
        for k in range(6, 116, 12):
            c = f[k] + w[k] * 0.20 - m[k] * 0.05
            out.append(rod(c, c + m[k] * (hh[k] - 0.02), 0.034, 12, "chrome"))
            out.append(lathe([(0.062, -0.02), (0.062, 0.05), (0.042, 0.07), (0, 0.07)], 14, 0.003, "bronze").move(c, z=m[k]))
        for k in range(12, 112, 12):                                                         # lamps of the crew, between the ribs
            out.append(box((0.16, 0.010, 0.030), 0.002, "glow").move(f[k] + w[k] * 0.010 + m[k] * hh[k] * 0.62, z=m[k], y=w[k]))
    return out


def visor():
    """The front edge of the shield: a thick rim that comes forward in a beak over the head."""
    g = np.linspace(-3.97, 3.97, 181)
    q = lay(np.full(181, 0.03), g)
    p, n = SA.point(q[:, 0], q[:, 1]), SHELL.normal(q[:, 0], q[:, 1])
    n = unit(n * (1, 0, 1))
    a = np.abs(g)
    far = (0.16 + 0.80 * np.exp(-(a / 1.05) ** 2) + 0.22 * np.exp(-((a - 3.0) / 0.35) ** 2))[:, None]
    dip = (0.02 + 0.10 * np.exp(-(a / 1.05) ** 2))[:, None]
    row = lambda f, z: p - Y * f + n * z
    rows = np.stack([row(-0.36, 0.172), row(0.02, 0.182), row(far * 0.55, 0.135 - dip * 0.4), row(far, 0.03 - dip), row(far, -0.03 - dip), row(far * 0.6, -0.10 - dip * 0.6), row(-0.02, -0.17), row(-0.36, -0.10)], 1)
    out = [K.outward(ribbon(rows, "armour", 0.4, closed=True), p.mean(0))]
    v = out[0]
    near = p[np.argmin(np.linalg.norm(v.v[:, None, [0, 2]] - p[None, ::6][:, :, [0, 2]], axis=2), 1) * 6]
    if np.sum(v.n * (v.v - near)) < 0:
        v.n, v.faces = -v.n, [(m, t[:, ::-1], f[:, ::-1]) for m, t, f in v.faces]
    for k in range(5, 178, 5):
        out.append(bolt(0.028, 0.019).move(p[k] + n[k] * 0.178 + Y * 0.14, z=n[k]))
    return Part.join(out)


def fins():
    """Blades along the back, on the rear edge of every plate: they let the heat out, and make the machine look like what it is. Left side."""
    out = []
    for i, k in ((0, 1.05), (1, 1.28), (2, 1.36), (3, 1.18), (4, 0.92)):
        b, high = P.PLATES[i][1], P.PLATES[i][2]
        for g, m in ((1.22, 1.0), (1.72, 0.62)):
            s = b + _sweep(i)[1] * float(SHELL.share(b, g)) / 0.62 - 0.05
            q = lay(np.array([s, s - 0.95 * k * m]), g)
            up = rise(i)(None, q[:, 0], q[:, 1])
            n = SHELL.normal(q[:, 0], q[:, 1])
            foot = SA.point(q[:, 0], q[:, 1]) + n * (up[:, None] + 0.02)
            y = unit(foot[0] - foot[1])
            z = unit(n[0] - y * (n[0] @ y))
            L, h = float(np.linalg.norm(foot[0] - foot[1])), 0.92 * k * m
            o = Polygon([(-0.04, -0.06), (L, -0.06), (L + 0.10 * h, 0.16 * h), (L + 0.42 * h, h), (L + 0.20 * h, 0.90 * h), (0.42 * L, 0.42 * h), (0.10 * L, 0.10 * h)])
            for t in (0.42, 0.60, 0.78):
                c = np.array([(t * L, 0.10 * h), (t * L + 0.055, 0.10 * h), (t * L + 0.055 + 0.26 * h, (0.10 + 0.50 * t) * h), (t * L + 0.26 * h, (0.10 + 0.50 * t) * h)])
                o = o.difference(soften(Polygon(c), 0.012))
            out.append(plate(largest(o), 0.085 * m + 0.02, 0.022 * m + 0.004, "armour", 0.4, step=0.10).move(foot[1], x=y, y=z))
            for d in (-1, 1):
                x = np.cross(y, z) * d
                out.append(box((L * 0.96, 0.10, 0.045), 0.008, "frame").move(foot[1] + y * L * 0.5 + x * 0.085 + z * 0.02, x=y, z=unit(z + x * 0.35)))
                out += [bolt(0.018, 0.013).move(foot[1] + y * L * t + x * 0.095 + z * 0.042, z=unit(z + x * 0.35)) for t in (0.12, 0.38, 0.64, 0.90)]
    return Part.join(out)


def liner():
    """A dark skin under the plates."""
    n, m = 90, 80
    s, g = np.meshgrid(np.linspace(0.05, P.SHELL_END - 0.03, n), np.linspace(-HEM, HEM, m), indexing="ij")
    q = lay(s, g)
    V = SHELL.off(q[..., 0], q[..., 1], np.full(s.shape, -0.13))
    N = SHELL.normal(q[..., 0], q[..., 1])
    i, j = np.meshgrid(np.arange(n - 1), np.arange(m - 1), indexing="ij")
    keep = ~((s[:-1, :-1] > P.TRENCH[0] - 0.05) & (s[1:, 1:] < P.TRENCH[1] + 0.05) & (np.abs(g[:-1, :-1] + g[1:, 1:]) / 2 < 1.02)).ravel()
    f = np.stack([i * m + j, (i + 1) * m + j, (i + 1) * m + j + 1, i * m + j + 1], -1).reshape(-1, 4)[keep]
    return K.outward(Part(V.reshape(-1, 3), N.reshape(-1, 3), None, f, "inside"), (0, 0.4, 2.6))


def hem():
    """The girder that closes the shell at the bottom, all round, on the left side."""
    s = np.linspace(0.03, P.SHELL_END - 0.03, 120)
    q = lay(s, 3.98)
    p = SA.point(q[:, 0], q[:, 1])
    return Part.join([K.beam(p + (-0.04, 0, -0.02), 0.09, 0.15, mat="frame"), *[bolt(0.022, 0.014).move(p[k] + X * 0.055, z=X) for k in range(3, 118, 3)]])


# ------------------------------------------------------------------------- the trench
def spine(y):
    return float(SHELL.point(y - P.FRONT, 0.0)[2])


def trench():
    """Walls and floor of the trench, seen between the plates."""
    s = np.linspace(P.TRENCH[0] - 0.35, P.TRENCH[1] + 0.35, 60)
    e = SA.point(*lay(s, 1.0).T)
    floor = np.array([spine(k) for k in e[:, 1]]) - 1.05
    a = np.stack([e[:, 0] + 0.03, e[:, 1], e[:, 2] - 0.02], 1)
    c = np.stack([e[:, 0] - 0.05, e[:, 1], floor], 1)
    m = a * (-1, 1, 1), c * (-1, 1, 1)
    out = [ribbon(np.stack([a, c], 1), "inside", 0.4, ends=False), ribbon(np.stack([m[1], m[0]], 1), "inside", 0.4, ends=False), ribbon(np.stack([c, m[1]], 1), "inside", 0.4, ends=False)]
    for p in out:
        if np.mean(np.sum(p.n * (np.array([0, 0.5, 6.4]) - p.v), 1)) < 0:
            p.n = -p.n
            p.faces = [(q, t[:, ::-1], f[:, ::-1]) for q, t, f in p.faces]
    for k in range(3, 58, 3):
        for x in (-1, 1):
            out.append(box((0.05, 0.05, 0.98), 0.006, "frame").move(((e[k, 0] - 0.03) * x, e[k, 1], floor[k] + 0.5)))
    edge = np.stack([e[:, 0] - 0.01, e[:, 1], e[:, 2] + 0.03], 1)
    for x in (-1, 1):
        out.append(K.beam(edge * (x, 1, 1), 0.055, 0.075, mat="frame"))
    return Part.join(out)


def cyclone(y, r):
    """One of the drums in which the sand is spun: ribs, a hat, the elbow that takes the spice down, the hatch on top."""
    top = spine(y)
    z = lambda k: top + k
    out = [lathe([(0.86 * r, z(-1.0)), (r, z(-0.72)), (r, z(0.20)), (0.93 * r, z(0.24)), (0.93 * r, z(0.40)), (r, z(0.44)), (r, z(0.62)), (0.74 * r, z(0.82)), (0.40 * r, z(0.90)), (0.40 * r, z(0.98)), (0, z(0.98))], 48, 0.012, "paint", 0.3 + 0.4 * rng.uniform())]
    for k in (-0.35, 0.02, 0.22, 0.42, 0.60):
        out.append(lathe([(r * 0.99, z(k - 0.022)), (r * 1.055, z(k - 0.022)), (r * 1.055, z(k + 0.022)), (r * 0.99, z(k + 0.022))], 48, 0.004, "steel"))
    out.append(ring_of(box((0.030, 0.030, 0.15), 0.004, "frame"), 18, 0.975 * r).move((0, 0, z(0.32))))
    out.append(ring_of(bolt(0.020, 0.012), 16, 0.56 * r).move((0, 0, z(0.862))))
    out.append(lathe([(0.27 * r, z(0.98)), (0.27 * r, z(1.03)), (0.20 * r, z(1.06)), (0, z(1.06))], 24, 0.004, "bronze"))
    out = Part.join(out).move((0, y, 0))
    return out


def works():
    """What fills the trench: cyclones, the pipes between them, the walkway of the crew, valves."""
    out = [trench()] + [cyclone(y, r) for y, r in P.CYCLONES]
    for (y0, r0), (y1, r1) in zip(P.CYCLONES[:-1], P.CYCLONES[1:]):
        z = (spine(y0) + spine(y1)) / 2 + 0.36
        out.append(K.pipe([(0, y0 + 0.8 * r0, z), (0, (y0 + y1) / 2, z + 0.14), (0, y1 - 0.8 * r1, z)], 0.12, "metal", 16, 20, rings=1))
        for x in (-0.30, 0.30):
            out.append(K.pipe([(x, y0, z - 0.52), (x, (y0 + y1) / 2, z - 0.50), (x, y1, z - 0.52)], 0.055, "bronze", 12, 14, rings=2))
    y = np.linspace(P.CYCLONES[0][0] - 0.6, P.CYCLONES[-1][0] + 0.6, 40)
    for x in (-1, 1):
        s = y - P.FRONT
        e = SA.point(*lay(s, 1.0).T)
        out.append(K.catwalk(np.stack([x * (e[:, 0] - 0.15), y, e[:, 2] - 0.06], 1), 0.20, rails=(x > 0, x < 0)))
    return Part.join(out)


def arch(y):
    """One of the three arches by which the carrier lifts the machine."""
    s = y - P.FRONT
    e = SA.point(*lay(np.array([s]), 1.25).T)[0]
    top = spine(y) + 1.30
    x = np.array([e[0] + 0.16, e[0] + 0.05, 0.34, 0.0])
    z = np.array([e[2] - 0.10, e[2] + 0.62, top - 0.05, top])
    p = np.stack([np.r_[x, -x[-2::-1]], np.full(7, y), np.r_[z, z[-2::-1]]], 1)
    out = [K.beam(p, np.array([.17, .14, .13, .15, .13, .14, .17]), np.array([.17, .13, .13, .16, .13, .13, .17]), up=(0, 1, 0), mat="armour", tone=0.45)]
    for sx in (-1, 1):
        f = np.array([e[0] * sx + 0.16 * sx, y, e[2] - 0.02])
        out.append(box((0.62, 0.72, 0.12), 0.02, "frame").move(f, z=unit(np.array([0.35 * sx, 0, 1.0]))))
        out += [bolt(0.036, 0.024).move(f + (0.22 * a, 0.27 * b, 0.07 - 0.02 * a * sx), z=unit(np.array([0.35 * sx, 0, 1.0]))) for a in (-1, 1) for b in (-1, 0, 1)]
    out.append(lathe([(0.115, -0.07), (0.235, -0.07), (0.235, 0.07), (0.115, 0.07), (0.115, -0.07)], 40, 0.018, "steel").move((0, y, top + 0.24), z=Y))
    out.append(box((0.20, 0.17, 0.16), 0.015, "steel").move((0, y, top + 0.10)))
    return Part.join(out)


# ------------------------------------------------------------------------- the pipes of the plume
def plume_pipe(k):
    """A leaning pipe that throws the clean sand far behind. Left side."""
    (x, y, z), d, L, r = P.PIPES[k]
    a, d = np.array([x, y, z]), unit(np.array(d))
    out = [lathe([(1.40 * r, -0.10), (1.40 * r, 0.10), (1.12 * r, 0.20), (r, 0.26), (r, 0.62 * L), (1.05 * r, 0.64 * L), (1.05 * r, 0.80 * L), (1.24 * r, L - 0.05), (1.28 * r, L), (1.13 * r, L), (0.88 * r, 0.80 * L), (0.86 * r, 0.30 * L), (0, 0.30 * L)], 40, 0.010, "titan", 0.4,
                 heat=([0, 0.5 * L, L], [0.15, 0.30, 0.62]))]
    for t in (0.20, 0.34, 0.48):
        out.append(lathe([(r, t * L - 0.035), (1.10 * r, t * L - 0.035), (1.10 * r, t * L + 0.035), (r, t * L + 0.035)], 40, 0.006, "steel"))
    out.append(ring_of(box((0.035, 0.035, 0.40 * L), 0.005, "frame"), 8, 1.04 * r).move((0, 0, 0.44 * L)))
    out.append(ring_of(bolt(0.022, 0.014), 14, 1.26 * r).move((0, 0, 0.10)))
    p = Part.join(out).move(a, z=d)
    foot = a + d * 0.52 * L
    return Part.join([p, K.beam(np.array([foot - d * 0.02, foot + (0, -0.25, -0.95)]), 0.05, 0.07, mat="frame"), rod(foot + X * 0.10, foot + (0.10, -0.75, -0.85), 0.030, 12, "chrome")])


# ------------------------------------------------------------------------- the horn and its stays
def horn():
    """The horn of the beetle: two trussed cheeks that lean on the shield and meet over the snout. It carries the stays."""
    tip = np.array(P.HORN_TIP)
    f, r = np.array([0, -6.35, spine(-6.35)]), np.array([0, -4.05, spine(-4.05) + 0.32])
    L = float(np.hypot(tip[1] - f[1], tip[2] - f[2]))
    t = np.linspace(0, 1, 30)[:, None]
    low = f * (1 - t) + tip * t + np.array([0, -0.10, -0.42]) * np.sin(np.pi * t) * 0.9
    top = r * (1 - t) + tip * t + np.array([0, 0.10, 0.52]) * np.sin(np.pi * t ** 0.85) * 0.75
    g = Polygon(np.r_[low[:, 1:], top[::-1, 1:]]).buffer(0)
    holes = []
    n = 6
    k = np.linspace(0.07, 0.83, n + 1)
    at = lambda q, line: np.array([np.interp(q, t[:, 0], line[:, 1]), np.interp(q, t[:, 0], line[:, 2])])
    for i in range(n):
        a, b = k[i], k[i + 1]
        w = 0.105 * (1 - 0.45 * (a + b) / 2)
        tri = [Polygon([at(a, low), at(b, low), at(b, top)]), Polygon([at(a, low), at(b, top), at(a, top)])]
        holes += [soften(q.buffer(-w / 2, join_style="mitre"), 0.03) for q in tri]
    holes = [q for q in holes if not q.is_empty and q.area > 0.004]
    out = []
    for sx in (-1, 1):
        lean = unit(np.array([-0.26 * sx, -(tip[1] - f[1]) * 0, 0]) + np.array([0, -1.0, 0]) * 0)
        flat = g
        for q in holes:
            flat = flat.difference(q)
        p = plate(largest(flat), 0.10, 0.012, "armour", 0.35, step=0.10)                       # drawn in (y, z), then splayed from the foot to the tip
        y, z = p.v[:, 0].copy(), p.v[:, 1].copy()
        far = np.clip((f[1] + 1.2 - y) / (f[1] + 1.2 - tip[1]), 0, 1)
        v = np.stack([sx * (0.50 - 0.40 * far) + p.v[:, 2] * sx, y, z], 1)
        m = np.stack([p.n[:, 2] * sx, p.n[:, 0], p.n[:, 1]], 1)
        w = Part(v, m, mat="armour")
        w.faces = [(q, a if sx > 0 else a[:, ::-1], b if sx > 0 else b[:, ::-1]) for q, a, b in p.faces]
        w.uv, w.marks = p.uv, p.marks
        out.append(w)
    for q in np.linspace(0.05, 0.88, 7):                                                     # tubes between the cheeks
        for line in (low, top):
            c = at(q, line)
            far = np.clip((f[1] + 1.2 - c[0]) / (f[1] + 1.2 - tip[1]), 0, 1)
            w = 0.50 - 0.40 * far
            out.append(rod((-w, c[0], c[1] + (0.05 if line is low else -0.05)), (w, c[0], c[1] + (0.05 if line is low else -0.05)), 0.042, 14, "steel"))
    for sx in (-1, 1):                                                                       # the fork at its end
        c = K.spread([tip + (0.09 * sx, 0.30, -0.14), tip + (0.15 * sx, -0.25, 0.10), tip + (0.30 * sx, -0.72, 0.52), tip + (0.34 * sx, -0.86, 1.02)], 26)
        h = np.interp(np.linspace(0, 1, 26), [0, .3, .8, 1], [.17, .15, .07, .012])
        out.append(K.beam(c, 0.62 * h, h, up=(0, 0.7, 0.7), cut=0.30, mat="armour", tone=0.4))
    out.append(lathe([(0, -0.20), (0.15, -0.20), (0.15, 0.20), (0, 0.20)], 28, 0.012, "steel").move(tip + (0, 0.10, -0.14), z=X))
    for x in (-0.12, 0.0, 0.12):                                                             # sheaves
        out.append(lathe([(0.05, -0.030), (0.215, -0.030), (0.180, -0.008), (0.180, 0.008), (0.215, 0.030), (0.05, 0.030)], 32, 0.003, "steel").move(tip + (x, -0.02, -0.22), z=X))
    return Part.join(out)


STAY = dict(snout=((0.52, -12.62, 3.42), 0.020), funnel=((0.55, -13.95, 1.50), 0.017))                  # where the cables of the left side end; their radius
STAY_TOP = np.array(P.HORN_TIP) + (0.12, -0.02, -0.22)


def stay(which):
    """A cable from the horn to the snout, or to the funnel. Left side."""
    q, r = STAY[which]
    return Part.join([rod(STAY_TOP, q, r, 10, "steel", 0.0), lathe([(0.030, 0), (0.046, 0.02), (0.046, 0.20), (0.026, 0.26), (0, 0.26)], 12, 0.003, "bronze").move(q, z=unit(STAY_TOP - np.array(q)))])


def backstays():
    """The cables that hold the horn from behind: to the shoulders of the shell."""
    tip = np.array(P.HORN_TIP) + (0, -0.02, -0.22)
    out = []
    for sx in (-1, 1):
        b = SA.point(*lay(np.array([3.55]), 1.92).T)[0] * (sx, 1, 1) + Z * 0.40
        out.append(rod(tip + (0.06 * sx, 0.1, 0.05), b, 0.022, 10, "steel", 0.0))
        out.append(box((0.20, 0.34, 0.30), 0.02, "frame").move(b - Z * 0.12))
        out.append(lathe([(0.034, 0), (0.052, 0.03), (0.052, 0.30), (0.028, 0.38), (0, 0.38)], 12, 0.003, "bronze").move(b, z=unit(tip - b)))
    return Part.join(out)
