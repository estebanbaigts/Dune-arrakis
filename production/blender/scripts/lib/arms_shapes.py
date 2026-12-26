"""What the three arms are made with (their drawings: arms_breaker, arms_needle, arms_rattle; the fine work: arms_detail).

Millimetres from the middle of the right hand, x to the left, y up, z towards the muzzle. What the game holds on to stays where it was: both hands, the
line of sight, the muzzle, the drum, the box and the wheel, the lever, the hinge of the lid.

    parts = build(kind)      {part: Heap}, a heap being one mesh with a matter on each face"""
from __future__ import annotations

import math

import bmesh
import numpy as np
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

STUFF = ("bronze", "iron", "canvas", "hide", "glass", "ember", "cell", "steel", "armour", "accent")
# what they are now: armour black, gunmetal, edge of a blade, rubber, polymer
BLACK, METAL, BLADE, RUBBER, POLY, EMBER, CELL, GLASS = "iron", "steel", "bronze", "canvas", "hide", "ember", "cell", "glass"


class Heap:
    def __init__(self):
        self.points, self.faces, self.stuff, self.worn, self.along = [], [], [], [], []

    def take(self, bm, stuff, along=0.0):
        bm.verts.index_update()
        n = len(self.points)
        self.points += [tuple(v.co) for v in bm.verts]
        hard = bm.faces.layers.int.get("edge")
        for f in bm.faces:
            self.faces.append([n + v.index for v in f.verts])
            self.stuff.append(STUFF.index(stuff))
            self.worn.append(1.0 if hard and f[hard] else 0.08)
            self.along.append(along)
        bm.free()


class Maker:
    def __init__(self):
        self.parts = {}

    def heap(self, part):
        return self.parts.setdefault(part, Heap())

    def _finish(self, bm, part, stuff, bevel, along):
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        layer = bm.faces.layers.int.new("edge")
        if bevel:
            edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(28)]
            out = bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=2, profile=0.6, affect="EDGES", clamp_overlap=True)
            for f in out["faces"]:
                f[layer] = 1
        self.heap(part).take(bm, stuff, along)

    def plate(self, part, stuff, outline, wide, x=0.0, holes=(), bevel=1.1, along=0.0, taper=None):
        """A profile (z, y) cut out of a plate `wide` thick, centred on x. `taper`: (y0, y1, share) thins it from y0 to y1."""
        loops = [[Vector((z, y, 0)) for z, y in line] for line in (outline, *holes)]
        flat = [p for line in loops for p in line]
        tris = tessellate_polygon(loops)
        bm = bmesh.new()

        def width(y):
            if not taper:
                return wide
            y0, y1, share = taper
            return wide * (1 + (share - 1) * min(max((y - y0) / (y1 - y0), 0), 1))
        sides = [[bm.verts.new((x + s * width(p.y) / 2, p.y, p.x)) for p in flat] for s in (-1, 1)]
        for k, side in enumerate(sides):
            for t in tris:
                v = [side[i] for i in (t if k else t[::-1])]
                if len(set(v)) == 3 and not bm.faces.get(v):
                    bm.faces.new(v)
        o = 0
        for line in loops:
            n = len(line)
            for i in range(n):
                a, b = o + i, o + (i + 1) % n
                bm.faces.new((sides[0][a], sides[0][b], sides[1][b], sides[1][a]))
            o += n
        bmesh.ops.dissolve_limit(bm, angle_limit=0.001, verts=bm.verts, edges=bm.edges)
        self._finish(bm, part, stuff, bevel, along)

    def both(self, part, stuff, outline, wide, x, **kw):
        for s in (1, -1):
            self.plate(part, stuff, outline, wide, s * x, **kw)

    def lathe(self, part, stuff, outline, at=(0.0, 0.0), sides=8, turn=None, bevel=0.6, along=0.0):
        """(radius, z) turned about an axis along the arm, through `at`; few sides: faceted."""
        x, y = at
        turn = math.pi / sides if turn is None else turn
        bm = bmesh.new()
        rings = [[bm.verts.new((x + r * math.cos(turn + 2 * math.pi * i / sides), y + r * math.sin(turn + 2 * math.pi * i / sides), z)) for i in range(sides)] for r, z in outline]
        for a, b in zip(rings, rings[1:]):
            for i in range(sides):
                j = (i + 1) % sides
                bm.faces.new((a[i], a[j], b[j], b[i]))
        for ring in (rings[0][::-1], rings[-1]):
            bm.faces.new(ring)
        self._finish(bm, part, stuff, bevel, along)

    def disc(self, part, stuff, z, y, r, wide, x=0.0, sides=16, bevel=1.2, inner=0.0, along=0.0, turn=0.0):
        """A flat drum or ring seen from the side."""
        ring = lambda rr: [(z + rr * math.cos(turn + 2 * math.pi * i / sides), y + rr * math.sin(turn + 2 * math.pi * i / sides)) for i in range(sides)]
        self.plate(part, stuff, ring(r), wide, x, holes=(ring(inner),) if inner else (), bevel=bevel, along=along)

    def bar(self, part, stuff, a, b, r, sides=8, bevel=0.5, along=0.0):
        a, b = Vector(a), Vector(b)
        d = (b - a).normalized()
        u = d.orthogonal().normalized()
        v = d.cross(u)
        bm = bmesh.new()
        rings = [[bm.verts.new(p + (u * math.cos(2 * math.pi * i / sides) + v * math.sin(2 * math.pi * i / sides)) * r) for i in range(sides)] for p in (a, b)]
        for i in range(sides):
            j = (i + 1) % sides
            bm.faces.new((rings[0][i], rings[0][j], rings[1][j], rings[1][i]))
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[1])
        self._finish(bm, part, stuff, bevel, along)


def build(kind):
    from arms_breaker import breaker
    from arms_needle import needle
    from arms_rattle import rattle

    m = Maker()
    dict(breaker=breaker, needle=needle, rattle=rattle)[kind](m)
    return m.parts
