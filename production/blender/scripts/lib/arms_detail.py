"""What makes a thing look made: plates laid over a frame with a shadow gap, screws, louvres, rails, braided hoses, coils, stripes.
Built on arms_shapes.Maker; millimetres, x to the left, y up, z towards the muzzle."""
from __future__ import annotations

import math

import bmesh
import numpy as np
from mathutils import Vector
from shapely.geometry import Polygon

from arms_shapes import BLACK, METAL, RUBBER, Maker

# armour paint over the black of the frame, and the red that warns
ARMOUR, ACCENT = "armour", "accent"


def inset(outline, by):
    """The same outline, `by` millimetres inside."""
    p = Polygon(outline).buffer(-by, join_style="mitre", mitre_limit=2.0)
    if p.geom_type != "Polygon":
        p = max(p.geoms, key=lambda g: g.area)
    return list(p.exterior.coords)[:-1]


def screw(m, x, y, z, r=2.6, part="body", stuff=METAL):
    """A socket head, sunk in a washer, facing sideways."""
    s = 1 if x > 0 else -1
    m.bar(part, BLACK, (x - s * 0.6, y, z), (x + s * 0.5, y, z), r * 1.35, sides=16, bevel=0.3)
    m.bar(part, stuff, (x, y, z), (x + s * 1.3, y, z), r, sides=16, bevel=0.45)
    m.bar(part, BLACK, (x + s * 1.0, y, z), (x + s * 1.45, y, z), r * 0.48, sides=6, bevel=0)


def panel(m, outline, x, wide=3.0, part="body", stuff=ARMOUR, gap=3.0, screws=(), holes=()):
    """Armour on both flanks: a base plate, and a second one above it, a groove all round."""
    for s in (1, -1):
        m.plate(part, stuff, outline, wide, s * x, holes=holes, bevel=1.0)
        if not holes:
            try:
                m.plate(part, stuff, inset(outline, gap), 2.0, s * (x + wide / 2 + 0.5), bevel=0.8)
            except ValueError:
                pass
        for z, y in screws:
            screw(m, s * (x + wide / 2 + (1.6 if not holes else 0.2)), y, z, part=part)


def louvres(m, z, y, x, n, step=11.0, long=26.0, rake=14.0, part="body", stuff=BLACK):
    """Raked fins over an opening, both sides."""
    for s in (1, -1):
        for i in range(n):
            a = z + i * step
            m.plate(part, stuff, [(a, y), (a + 4.5, y), (a + 4.5 + rake, y + long), (a + rake, y + long)], 3.2, s * x, bevel=0.7)


def rail(m, z0, z1, y, wide=20.0, part="body"):
    m.plate(part, BLACK, [(z0, y - 6), (z1, y - 6), (z1, y - 1), (z0, y - 1)], wide - 7, bevel=0.6)
    for z in np.arange(z0 + 1, z1 - 7, 10.0):
        m.plate(part, METAL, [(z, y - 2), (z + 6.2, y - 2), (z + 6.2, y + 1.5), (z + 5, y + 3.2), (z + 1.2, y + 3.2), (z, y + 1.5)], wide, bevel=0.5)


def tube(m, part, stuff, points, r, sides=12, ribs=0.0, depth=0.0):
    """A hose along a smooth line through `points`; `ribs` millimetres apart, `depth` deep: braided."""
    P = [np.array(p, float) for p in points]
    P = [2 * P[0] - P[1], *P, 2 * P[-1] - P[-2]]
    line = []
    for i in range(1, len(P) - 2):
        a, b, c, d = P[i - 1], P[i], P[i + 1], P[i + 2]
        for t in np.linspace(0, 1, 24, endpoint=False):
            line.append(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    line.append(P[-2])
    line = np.array(line)
    long = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    n = max(int(long[-1] / (ribs / 4)) if ribs else len(line), 8)
    at = np.linspace(0, long[-1], n)
    line = np.stack([np.interp(at, long, line[:, k]) for k in range(3)], 1)
    bm = bmesh.new()
    rings, up = [], Vector((0.37, 0.61, 0.70)).normalized()
    for i, p in enumerate(line):
        way = Vector(line[min(i + 1, n - 1)] - line[max(i - 1, 0)]).normalized()
        u = (up - way * up.dot(way)).normalized()
        up = u
        v = way.cross(u)
        rr = r - (depth * (0.5 - 0.5 * math.cos(2 * math.pi * at[i] / ribs)) if ribs else 0)
        rings.append([bm.verts.new(Vector(p) + (u * math.cos(2 * math.pi * k / sides) + v * math.sin(2 * math.pi * k / sides)) * rr) for k in range(sides)])
    for a, b in zip(rings, rings[1:]):
        for k in range(sides):
            j = (k + 1) % sides
            bm.faces.new((a[k], a[j], b[j], b[k]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    m._finish(bm, part, stuff, 0, 0.0)


def collar(m, part, stuff, p, way, r, long):
    a, d = Vector(p), Vector(way).normalized()
    m.bar(part, stuff, a - d * long / 2, a + d * long / 2, r, sides=20, bevel=0.8)


def stripes(m, z, y, x, n, step=9.0, high=10.0, part="body", stuff=ACCENT):
    """Slanted warning bars, painted: thin as paint."""
    for s in (1, -1):
        for i in range(n):
            a = z + i * step
            m.plate(part, stuff, [(a, y), (a + 4.4, y), (a + 4.4 + high * 0.8, y + high), (a + high * 0.8, y + high)], 0.5, s * x, bevel=0)
