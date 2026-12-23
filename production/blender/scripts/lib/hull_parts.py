"""The body of the ornithopter, plate by plate: head and its slanted eyes, thorax, tail. Every plate ends on a crease."""
from __future__ import annotations

import numpy as np
import shapely
from shapely.geometry import LineString, Point, Polygon, box as rect
from shapely.ops import polygonize, unary_union

import thopter_plan as P
from parts import Part, flatten, lathe, largest, plate, ribbon, sheet, shrink, soften, sweep, unit
from skin import Dome, chart_of

HULL = P.hull()
SA = chart_of(HULL)
DOME = Dome(HULL, 1.95, -0.22, 1.5, 3.3)
SIDE, BAND = DOME.side(), DOME.band()
HALF = DOME.k * np.pi / 2                                              # the middle plane, on the side map
STRIP = 0.105                                                          # half width of the spine plate
RIM = 0.085                                                            # width of the frame around the eyes
NECK, REAR = P.NECK, P.REAR
rng = np.random.default_rng(11)


# ------------------------------------------------------------------------- drawing on the maps
def sg(points, n=24):
    """Line drawn on the facets, through points (s, g), as (s, a) on the skin's map."""
    p = np.asarray(points, float)
    t = np.linspace(0, len(p) - 1, n * (len(p) - 1) + 1)
    s, g = np.interp(t, range(len(p)), p[:, 0]), np.interp(t, range(len(p)), p[:, 1])
    return np.c_[s, HULL.share(s, g) * HULL.girth(s)]


def crease(k, s0, s1, n=160):
    """The edge where two facets meet: 2 brow, 3 cheekbone, 4 jaw."""
    s = np.linspace(s0, s1, n)
    return np.c_[s, HULL.share(s, k) * HULL.girth(s)]


def rib(s, g0=-0.3, g1=5.3, lean=P.LEAN, n=90):
    """A frame, from facet g0 to facet g1: it leans back towards the spine."""
    g = np.linspace(g0, g1, n)
    x = np.full(n, float(s))
    for _ in range(4):
        x = s + lean * (0.5 - HULL.share(x, np.clip(g, 0, 5)))
    f = np.where(g < 0, g * 0.1, np.where(g > 5, 1 + (g - 5) * 0.1, HULL.share(x, np.clip(g, 0, 5))))
    return np.c_[x, f * HULL.girth(x)]


def bay(k0, k1, g0, g1, r=0.05):
    """Outline between two leaning frames and two lines along the facets."""
    s = np.linspace(0, 1, 30)[1:-1, None]
    a, b = rib(k0, g0, g1, n=40), rib(k1, g0, g1, n=40)
    low = np.c_[(a[-1:, 0] + (b[-1:, 0] - a[-1:, 0]) * s[:, 0]), np.full(len(s), g1)]
    top = np.c_[(b[:1, 0] + (a[:1, 0] - b[:1, 0]) * s[:, 0]), np.full(len(s), g0)]
    lay = lambda q: np.c_[q[:, 0], HULL.share(q[:, 0], q[:, 1]) * HULL.girth(q[:, 0])]
    return soften(Polygon(np.r_[a, lay(low), b[::-1], lay(top)]).buffer(0), r)


on_side = lambda line: SIDE.locate(SA.point(*np.asarray(line).T))


def pieces(region, cuts, holes=(), least=0.02):
    """Cuts a region along lines, then takes the holes out of the pieces."""
    net = unary_union([region.boundary] + [LineString(c) for c in cuts])
    out = []
    h = unary_union(list(holes)) if len(holes) else None
    for g in polygonize(net):
        if not region.contains(g.representative_point()):
            continue
        g = g.difference(h) if h is not None else g
        for k in getattr(g, "geoms", [g]):
            if k.geom_type == "Polygon" and k.area > least:
                out.append(k)
    return out


def stamp(part, pos, nrm, turn=None, size=None):
    """Copies a small part at many places, its z along the normals."""
    pos, z = np.asarray(pos, float), unit(nrm)
    if not len(pos):
        return None
    h = np.where(np.abs(z[:, :1]) < 0.9, (1.0, 0, 0), (0, 1.0, 0))
    x = unit(h - z * np.sum(h * z, 1, keepdims=True))
    y = np.cross(z, x)
    a = rng.uniform(0, 2 * np.pi, len(pos)) if turn is None else np.broadcast_to(turn, (len(pos),))
    c, s = np.cos(a)[:, None], np.sin(a)[:, None]
    M = np.stack([x * c + y * s, y * c - x * s, z], 1)
    k = np.ones(len(pos)) if size is None else np.broadcast_to(size, (len(pos),))
    m = len(part.v)
    V = np.einsum("vi,nij->nvj", part.v, M) * k[:, None, None] + pos[:, None]
    N = np.einsum("vi,nij->nvj", part.n, M)
    o = (np.arange(len(pos)) * m)[:, None, None]
    out = Part(V.reshape(-1, 3), N.reshape(-1, 3))
    out.faces = [(mat, (t[None] + o).reshape(-1, 3), (q[None] + o).reshape(-1, 4)) for mat, t, q in part.faces]
    out.uv = np.tile(part.uv, (len(pos), 1))
    out.marks = {n: np.tile(v, len(pos)) for n, v in part.marks.items()}
    return out


SCREW = Part.join([lathe([(0.0104, -0.001), (0.0098, 0.0020), (0.0064, 0.0029), (0.0054, 0.0011), (0, 0.0011)], 10, 0.0, "steel")])


def screws(chart, part, inset=0.024, pitch=0.095, lift=0.0):
    """Places for screws along the border of a sheet."""
    g, back = part.outline
    out = []
    for i, ring in enumerate([g.exterior, *g.interiors]):
        line = largest(Polygon(ring).buffer(inset if i else -inset, join_style="mitre"))
        if line.is_empty or line.length < 3 * pitch:
            continue
        n = max(int(round(line.exterior.length / pitch)), 3)
        q = np.array([line.exterior.interpolate(t, normalized=True).coords[0] for t in np.arange(n) / n])
        out.append(q)
    if not out:
        return np.zeros((0, 3)), np.zeros((0, 3))
    q = np.concatenate(out)
    e = 2e-3
    pts = back(np.concatenate([q, q + (e, 0), q + (0, e)]))
    b = chart.point(pts[:, 0], pts[:, 1]).reshape(3, -1, 3)
    n = unit(np.cross(b[1] - b[0], b[2] - b[0]))
    from scipy.spatial import cKDTree
    k = cKDTree(part.v).query(b[0], k=3)[1][:, 0]                      # stand on the sheet itself, whatever its height
    n = n * np.sign(np.sum(n * part.n[k], 1))[:, None]
    h = np.sum((part.v[k] - b[0]) * n, 1)
    return b[0] + n * h[:, None], n


def along(chart, line, n=80):
    """Points, tangents, sideways axis and normal of a line drawn on a map."""
    c = np.asarray(line, float)
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))]
    t = np.linspace(0, d[-1], n)
    uv = np.c_[np.interp(t, d, c[:, 0]), np.interp(t, d, c[:, 1])]
    e = 1e-3
    p = chart.point(uv[:, 0], uv[:, 1])
    px, py = chart.point(uv[:, 0] + e, uv[:, 1]) - p, chart.point(uv[:, 0], uv[:, 1] + e) - p
    nrm = unit(np.cross(px, py))
    mid = np.array([0, p[:, 1].mean(), 0.2])
    if np.mean(np.sum(nrm * (p - mid) * (1, 0.2, 1), 1)) < 0:
        nrm = -nrm
    tan = unit(np.gradient(p, axis=0))
    return p, tan, unit(np.cross(tan, nrm)), nrm


def outwards(chart, middle):
    chart.sense = lambda p: (p - middle) * (1, 0.25, 1)
    return chart


for c_, m_ in ((SA, (0, 0, 0.15)), (SIDE, DOME.c), (BAND, DOME.c)):
    outwards(c_, np.asarray(m_, float))


# ------------------------------------------------------------------------- the head
def window(corners, ribs, split=None, r=0.06):
    """Outline of a group of panes on the side map, and its panes: flat glass between heavy frames."""
    a, b, c, d = (np.array(k, float) for k in corners)
    at = lambda t, h: (a + (b - a) * t) * (1 - h) + (d + (c - d) * t) * h
    region = soften(Polygon(on_side(sg([a, b, c, d, a]))).buffer(0), r)
    cuts = [on_side(sg([at(t, -0.15), at(t, 1.15)])) for t in ribs]
    if split:
        cuts.append(on_side(sg([at(t, split) for t in np.linspace(ribs[0] - 0.02, 1.08, 6)])))
    return region, pieces(region, cuts, least=0.004)


EYE, PANES = window(P.EYE, P.EYE_RIBS, 0.46)
CHEEK, LOW_PANES = window(P.CHEEK, (0.35, 0.68), None, 0.05)
HOLES = [EYE.buffer(RIM), CHEEK.buffer(RIM * 0.85)]


def head():
    glass, body, dark, bolts = [], [], [], []
    for cells, hole in ((PANES, HOLES[0]), (LOW_PANES, HOLES[1])):
        open_ = []
        for c in cells:
            w = shrink(SIDE, c, 0.034, 0.045)                          # what stays open between the frames
            open_.append(w)
            glass.append(flatten(sheet(SIDE, shrink(SIDE, c, 0.016, 0.03), 0, 0, 0.002, 0.022, -0.010, h=0.12, mat="glass", tone=rng.uniform())))
            seal = Polygon(shrink(SIDE, c, 0.024, 0.045).exterior, [shrink(SIDE, w, 0.010, 0.035).exterior])
            dark.append(sheet(SIDE, seal, 0, 0, 0.002, 0.012, 0.006, mat="rubber"))
        lid = Polygon(shrink(SIDE, largest(hole), 0.004, 0.05).exterior, [w.exterior for w in open_])
        f = sheet(SIDE, lid, 0, 0, 0.009, 0.060, 0.030, h=0.05, mat="bar", tone=0.4, step=0.03)
        body.append(f)
        bolts.append(screws(SIDE, f, 0.021, 0.085))
    # armour around the eyes: every plate ends on a crease
    neck = on_side(rib(NECK, 0.0, 5.0))
    neck = neck[np.hypot(*neck.T) < HALF + 0.4]
    disc = Point(0, 0).buffer(HALF - STRIP, quad_segs=90)
    for q, a in ((np.linspace(2.4, 4.5, 70), lambda q: STRIP + 0 * q), (np.linspace(2.2, 4.0, 70), lambda q: HULL.girth(q) - STRIP)):
        disc = disc.union(Polygon(np.r_[[(0, 0)], on_side(np.c_[q, a(q)])]).buffer(0))               # up to the plates of the back and belly
    front = Polygon(np.r_[neck, [(neck[-1, 0], -4.5), (-4.5, -4.5), (-4.5, 4.5), (neck[0, 0], 4.5)]]).buffer(0)
    shell = disc.intersection(front).difference(unary_union(HOLES)).buffer(-0.010, join_style="mitre").buffer(0.010, join_style="mitre")
    shell = unary_union([g for g in getattr(shell, "geoms", [shell]) if g.area > 0.01])
    cuts = [on_side(crease(k, 0.015, NECK + 0.6)) for k in (2, 3, 4)]
    cuts += [on_side(rib(s, g0, g1)) for s, g0, g1 in ((0.72, 0.0, 2.02), (1.72, 0.0, 2.02), (2.78, 0.0, 2.02), (3.25, 1.98, 3.02), (0.70, 2.98, 4.02), (2.72, 2.98, 4.02), (0.90, 3.98, 5.05), (1.95, 3.98, 5.05), (2.95, 3.98, 5.05))]
    for g in pieces(shell, cuts, least=0.012):
        p = sheet(SIDE, g, 0.012, 0.030, 0.007, 0.030, float(rng.choice([0, 0.003, 0.006])), h=0.08, tone=rng.uniform())
        if p is None:
            continue
        body.append(p)
        bolts.append(screws(SIDE, p, 0.026, 0.105))
    # the plate that runs over the nose, from the crown to the chin: a ridge like the beak of a raptor
    l0, l1 = (float(BAND.locate(SA.point(q, a)[None])[0, 0]) for q, a in ((SPINE, 0.0), (KEEL, HULL.girth(KEEL))))
    l1 += 2 * np.pi * DOME.k if l1 < 0 else 0.0                         # the belly lies past the chin
    keel = rect(l0, -STRIP, l1, STRIP)
    for g in pieces(keel, [[(x, -1), (x, 1)] for x in (-0.45, 0.62, 1.58, 2.22, 2.92, 3.85, 4.90)]):
        p = sheet(BAND, g, 0.010, 0.02, 0.007, 0.04, 0.016, h=0.05, tone=0.25 + 0.2 * rng.uniform(), mat="paint", folds=[[(-9, 0), (9, 0)]])
        body.append(p)
        bolts.append(screws(BAND, p, 0.024, 0.11))
    return dict(glass=glass, body=body, dark=dark, bolts=bolts)


# ------------------------------------------------------------------------- the thorax
SPINE, KEEL = 3.30, 3.15                                               # where the plates of the back and belly take over from those of the head


def around(which, ds, da, r):
    """Opening around a wing's hinge."""
    s, x, z = P.WINGS[which]["hinge"]
    f = np.linspace(0.05, 0.6, 400)
    q = SA.point(np.full(400, s), f * HULL.girth(s))
    k = np.argmin(np.hypot(q[:, 0] - x, q[:, 2] - z))
    a = f[k] * HULL.girth(s)
    return soften(rect(s - ds, a - da, s + ds, a + da), r)


def shield(i):
    """Region of the map covered by armour plate i of the shoulders: its front edge leans, its rear edge stops at a wing."""
    s0, s1, _ = P.SHIELDS[i]
    a, b = rib(s0, 0.98, 2.70, 0.55, 50), rib(s1, 0.98, 2.70, 0.10, 50)
    return Polygon(np.r_[a, b[::-1]]).buffer(0)


SOCKET = {w: around(w, 0.42, 0.38, 0.16) for w in P.WINGS}
SHIELD = [shield(i) for i in range(len(P.SHIELDS))]
DOOR = bay(P.DOOR[0][0], P.DOOR[1][0], P.DOOR[0][1], P.DOOR[2][1], 0.10)
GRILLE = [soften(Polygon(np.r_[sg([(a, 0.30), (b, 0.30)]), sg([(b - 0.10, 0.90), (a - 0.10, 0.90)])]).buffer(0), 0.04) for a, b in ((5.90, 6.66), (7.44, 8.24), (8.98, 9.60))]
HATCH = dict(ammunition=bay(4.80, 5.46, 3.40, 3.92), drive_fore=bay(5.58, 6.42, 3.40, 3.92), oxygen=bay(6.05, 6.55, 4.22, 4.62), belly_fore=bay(4.72, 5.72, 4.22, 4.72),
             drive_hind=bay(8.62, 9.30, 3.12, 3.62), louvre_fore=bay(7.24, 7.72, 2.50, 2.92, 0.03), louvre_hind=bay(8.10, 8.58, 2.50, 2.92, 0.03), drive_rear=bay(9.10, 9.74, 2.42, 2.86),
             belly_mid=bay(7.36, 8.64, 4.20, 4.72), waist=bay(10.92, 11.5, 2.30, 2.80), step_high=bay(7.86, 8.16, 4.06, 4.16, 0.02), step_low=bay(7.90, 8.20, 4.44, 4.54, 0.02))
QUARTER = Part.join([lathe([(0.0165, -0.001), (0.0160, 0.0026), (0.0130, 0.0036), (0.0118, 0.0018), (0, 0.0018)], 14, 0.0, "steel"),
                     plate(rect(-0.0095, -0.0018, 0.0095, 0.0018), 0.0032, 0.0006, "inside", 0.5).move((0, 0, 0.0012))])   # quarter-turn fastener
RIVET = Part.join([lathe([(0.0052, -0.0004), (0.0044, 0.0010), (0.0022, 0.0015), (0, 0.0016)], 8, 0.0, "paint")])


def rivet_lines():
    """Rows of flush rivets over the frames and stringers hidden under the plates, on the flank's map."""
    out = []
    for k in np.arange(3.98, 12.0, 0.47):
        c = rib(k, 0.0, 5.0)
        d = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]
        t = np.arange(0.02, d[-1], 0.042)
        out.append(np.c_[np.interp(t, d, c[:, 0]), np.interp(t, d, c[:, 1])])
    for g in (1.45, 2.22, 2.72, 3.25, 3.74, 4.45):
        s = np.arange(3.9, 12.0, 0.042)
        out.append(np.c_[s, HULL.share(s, g) * HULL.girth(s)])
    return np.concatenate(out)


def thorax():
    body, dark, bolts, glass, turns, rivets = [], [], [], [], [], []
    rows_ = rivet_lines()
    s = np.linspace(REAR, NECK - 0.6, 240)
    front = rib(NECK, -0.2, 5.2)
    region = Polygon(np.r_[front, [(front[-1, 0], 9.0), (REAR, 9.0), (REAR, -0.02)]]).buffer(0)
    band = Polygon(np.r_[np.c_[s[::-1], np.full(240, STRIP)], np.c_[s, HULL.girth(s) - STRIP]]).buffer(0)
    region = largest(region.intersection(band))
    rows = [crease(k, NECK - 0.8, REAR + 0.02) for k in (2, 3, 4)] + [sg([(NECK - 0.8, g), (REAR + 0.02, g)], 160) for g in (2.46, 3.50)]
    cuts = list(rows)
    for (g0, g1), S in (((-0.3, 2), (4.62, 5.72, 7.28, 8.84, 10.72)), ((2, 2.46), (4.62, 5.40, 6.92, 8.46, 9.86, 11.0)), ((2.46, 3), (4.36, 7.05, 8.80, 9.96, 11.1)), ((3, 3.5), (4.62, 5.50, 6.50, 7.40, 8.60, 10.05, 11.0)),
                        ((3.5, 4), (5.50, 6.50, 7.40, 8.60, 10.05, 11.0)), ((4, 5.3), (4.60, 5.84, 7.18, 8.78, 10.25))):
        cuts += [rib(k, g0, g1) for k in S]
    holes = [k.buffer(0.085) for k in SOCKET.values()] + [k.buffer(-0.02) for k in SHIELD] + [DOOR.buffer(0.005), *GRILLE, *HATCH.values()]
    for g in pieces(region, cuts, holes, 0.014):
        lift = float(rng.choice([0, 0, 0.003, 0.006]))
        p = sheet(SA, g, 0.012, 0.026, 0.006, 0.028, lift, h=0.10, tone=rng.uniform())
        if p is None:
            continue
        body.append(p)
        bolts.append(screws(SA, p, 0.026, 0.105))
        q = rows_[shapely.contains(g.buffer(-0.045), shapely.points(rows_))]
        if len(q):
            rivets.append((HULL.off(q[:, 0], q[:, 1], np.full(len(q), lift)), HULL.normal(q[:, 0], q[:, 1])))
    for n, h in HATCH.items():                                         # doors of the bays: flush, held by quarter-turns
        if n.startswith("step"):
            continue
        p = sheet(SA, h, 0.013, 0.0, 0.005, 0.034, 0.004, h=0.10, tone=rng.uniform(0.55, 0.95))
        body.append(p)
        turns.append(screws(SA, p, 0.036, 0.17 if "louvre" not in n else 0.13))
    # spine and keel plates, across the middle
    for lo, S in ((0, (SPINE, 4.30, 5.20, 6.40, 7.64, 8.86, 10.1, 11.1, REAR)), (1, (KEEL, 4.40, 5.60, 6.90, 8.20, 9.50, 10.8, REAR))):
        for a, b in zip(S[:-1], S[1:]):
            x = np.linspace(a, b, 30)
            m = HULL.girth(x) if lo else np.zeros(30)
            g = Polygon(np.r_[np.c_[x, m - STRIP], np.c_[x, m + STRIP][::-1]])
            p = sheet(SA, g, 0.010, 0.02, 0.006, 0.036, 0.014, h=0.06, tone=0.25 + 0.2 * rng.uniform())
            body.append(p)
            bolts.append(screws(SA, p, 0.024, 0.11))
    # collars around the wing roots
    for k in SOCKET.values():
        ring = Polygon(k.buffer(0.08).exterior, [k.exterior])
        fold = crease(2, k.bounds[0] - 0.3, k.bounds[2] + 0.3, 60)
        p = sheet(SA, ring, 0, 0, 0.012, 0.10, 0.034, h=0.04, tone=0.35, mat="frame", step=0.03, folds=[fold])
        body.append(p)
        bolts.append(screws(SA, p, 0.022, 0.080))
    # door, with its slit of armoured glass
    win = bay(7.80, 8.22, 3.24, 3.42, 0.05)
    p = sheet(SA, Polygon(DOOR.exterior, [win.exterior]), 0.014, 0.0, 0.008, 0.07, 0.010, h=0.09, tone=0.62)
    body.append(p)
    bolts.append(screws(SA, p, 0.034, 0.13))
    glass.append(flatten(sheet(SA, win.buffer(0.014), 0, 0, 0.002, 0.02, -0.012, h=0.08, mat="glass")))
    dark.append(sheet(SA, Polygon(win.buffer(0.004).exterior, [shrink(SA, win, 0.012, 0.03).exterior]), 0, 0, 0.003, 0.014, 0.010, mat="rubber"))
    # radiators of the drive, on both sides of the spine
    for g in GRILLE:
        ring = Polygon(g.exterior, [shrink(SA, g, 0.034, 0.03).exterior])
        body.append(sheet(SA, ring, 0.006, 0, 0.005, 0.06, 0.010, h=0.04, mat="frame", tone=0.4))
        inner = shrink(SA, g, 0.030, 0.02)
        for x in np.arange(g.bounds[0] + 0.02, g.bounds[2], 0.058):
            cut = inner.intersection(LineString([(x, 0), (x, 9)]))
            if cut.is_empty or cut.length < 0.05:
                continue
            v = np.linspace(cut.bounds[1] - 0.004, cut.bounds[3] + 0.004, 8)
            low, top = HULL.off(np.full(8, x), v, np.full(8, -0.050)), HULL.off(np.full(8, x + 0.040), v, np.full(8, 0.004))
            n = unit(np.cross(top - low, np.gradient(low, axis=0)))
            body.append(ribbon(np.stack([low - n * 0.0022, low + n * 0.0022, top + n * 0.0022, top - n * 0.0022], 1), "frame", 0.45, closed=True))
    body.append(stamp(RIVET, *(np.concatenate([r[i] for r in rivets]) for i in (0, 1)), size=1.25))
    body.append(stamp(QUARTER, *(np.concatenate([r[i] for r in turns]) for i in (0, 1)), size=1.25))
    return dict(glass=glass, body=body, dark=dark, bolts=bolts)


def liner():
    """Dark inner skin, so that joints and openings look onto depth and not onto the sky."""
    out = []
    n, m = 110, 60
    s, f = np.linspace(3.3, REAR, n), np.linspace(0, 1, m)
    openings = unary_union([*SOCKET.values(), *GRILLE, HATCH["step_high"], HATCH["step_low"]])
    S, Fg = np.meshgrid(s, f, indexing="ij")
    A = Fg * HULL.girth(S)
    V = HULL.off(S, A, np.full(S.shape, -0.036))
    i, j = np.meshgrid(np.arange(n - 1), np.arange(m - 1), indexing="ij")
    c = shapely.points((S[:-1, :-1] + S[1:, 1:]).ravel() / 2, (A[:-1, :-1] + A[1:, 1:]).ravel() / 2)
    keep = ~shapely.contains(openings, c)
    q = np.stack([i * m + j, (i + 1) * m + j, (i + 1) * m + j + 1, i * m + j + 1], -1).reshape(-1, 4)[keep]
    out.append(Part(V.reshape(-1, 3), HULL.normal(S, A).reshape(-1, 3), None, q, "inside"))
    g = np.linspace(-HALF, HALF, 130)                                  # head
    X, Y = np.meshgrid(g, g, indexing="ij")
    pt = SIDE.point(X, Y)
    nrm = unit(pt - DOME.c)
    c = np.stack([(X[:-1, :-1] + X[1:, 1:]).ravel() / 2, (Y[:-1, :-1] + Y[1:, 1:]).ravel() / 2], 1)
    ok = (np.hypot(*c.T) < HALF + 0.02) & ~shapely.contains(unary_union(HOLES).buffer(-0.03), shapely.points(c)) & ((pt[:-1, :-1, 1] + P.CG).ravel() < 3.8)
    i, j = np.meshgrid(np.arange(129), np.arange(129), indexing="ij")
    q = np.stack([i * 130 + j, (i + 1) * 130 + j, (i + 1) * 130 + j + 1, i * 130 + j + 1], -1).reshape(-1, 4)[ok]
    out.append(Part((pt - nrm * 0.045).reshape(-1, 3), nrm.reshape(-1, 3), None, q, "inside"))
    return Part.join(out)


# ------------------------------------------------------------------------- the tail
def tail_ring(i):
    """One ring of the tail: plates bent at the creases, a heavy lip behind, the pleated joint it hides in front."""
    skin, a, b = P.tail_segment(i)
    ch = outwards(chart_of(skin), np.array([0, (a + b) / 2 - P.CG, float(P.tail_axis((a + b) / 2))]))
    body, bolts, dark = [], [], []
    s = np.linspace(a - 0.05, b, 24)
    G = skin.girth(s)
    at = lambda g: skin.share(s, abs(g)) * G * np.sign(g) if g <= 5 else (2 - skin.share(s, 10 - g)) * G
    for g0, g1, tone in ((-1, 1, 0.3), (1, 2, rng.uniform()), (2, 3, 0.35), (3, 4, rng.uniform()), (4, 6, 0.4)):
        for sgn in ((1, -1) if 0 < g0 < 4 else (1,)):
            p = sheet(ch, Polygon(np.r_[np.c_[s, at(g0)], np.c_[s, at(g1)][::-1]]), 0.009, 0.012, 0.006, 0.022, 0.0, h=0.08, tone=tone)
            q = screws(ch, p, 0.022, 0.10)
            if sgn < 0:
                p, q = p.mirror(), (q[0] * (-1, 1, 1), q[1] * (-1, 1, 1))
            body.append(p)
            bolts.append(q)
    lip = np.c_[np.full(181, b - 0.05), np.linspace(0, 2, 181) * skin.girth(b - 0.05)]
    q = ch.point(lip[:, 0], lip[:, 1])
    nrm = skin.normal(lip[:, 0], lip[:, 1])
    back = np.broadcast_to((0, 1.0, 0), q.shape)
    body.append(sweep(q[:-1], back[:-1], nrm[:-1], [(-0.070, 0.000), (-0.062, 0.014), (-0.050, 0.022), (0.044, 0.026), (0.056, 0.018), (0.060, 0.0), (0.056, -0.050)], True, "frame", 0.4))
    z = np.linspace(a - 0.18, a + 0.10, 44)                            # pleats
    t = np.linspace(0, 2, 91)[:-1]
    U, T = np.meshgrid(z, t, indexing="ij")
    k = 0.062 + 0.014 * np.cos((U - a) / 0.28 * 2 * np.pi * 6)
    sk = np.clip(U, skin.s0, skin.s1)
    pt = skin.point(sk, T * skin.girth(sk)) - skin.normal(sk, T * skin.girth(sk)) * k[..., None]
    pt[..., 1] = U - P.CG
    n = len(t)
    i_, j_ = np.meshgrid(np.arange(43), np.arange(n), indexing="ij")
    j2 = (j_ + 1) % n
    Q = np.stack([i_ * n + j_, (i_ + 1) * n + j_, (i_ + 1) * n + j2, i_ * n + j2], -1).reshape(-1, 4)
    dn = np.gradient(pt, axis=0)
    dt = np.roll(pt, -1, 1) - np.roll(pt, 1, 1)
    nn = unit(np.cross(dt, dn))
    c = np.stack([np.zeros_like(U), U - P.CG, np.broadcast_to(P.tail_axis(U), U.shape)], -1)
    s_ = np.sign(np.sum(nn * (pt - c)))
    dark.append(Part(pt.reshape(-1, 3), (nn * s_).reshape(-1, 3), None, Q if s_ > 0 else Q[:, ::-1], "rubber"))
    return dict(body=body, dark=dark, bolts=bolts, glass=[])


def gather(parts):
    """Everything of a dict of pieces as one Part per kind, screws in place."""
    out = {k: Part.join(parts[k]) for k in ("body", "dark", "glass")}
    pos = np.concatenate([b[0] for b in parts["bolts"]]) if parts["bolts"] else np.zeros((0, 3))
    nrm = np.concatenate([b[1] for b in parts["bolts"]]) if parts["bolts"] else np.zeros((0, 3))
    out["body"] = Part.join([out["body"], stamp(SCREW, pos, nrm)])
    return out
