"""The Fremen made light: one skin around everything they wear, in three sizes.

    p, f = envelope(points, faces)         a closed skin at 3.5 mm around all the pieces, at rest
    p, t = lighter(p, f, 24000, keep)      fewer triangles, more of them where keep is high (the face, the hands)
"""
from __future__ import annotations

import numpy as np
from scipy import ndimage as ndi

import volume as V

CELL = 0.0035
AROUND = 0.0042         # gaps thinner than twice this are closed


def _sown(p, f, step):
    """Points sown on the triangles, no further than `step` from one another."""
    t = V.triangles(f)
    a, b, c = p[t[:, 0]], p[t[:, 1]], p[t[:, 2]]
    side = np.max([np.linalg.norm(b - a, axis=1), np.linalg.norm(c - b, axis=1), np.linalg.norm(a - c, axis=1)], 0)
    n = np.ceil(side / step).astype(int).clip(1, 400)
    out = [p]
    for k in np.unique(n):
        if k == 1:
            continue
        w = n == k
        u, v = np.meshgrid(np.arange(k + 1), np.arange(k + 1), indexing="ij")
        g = u + v <= k
        u, v = u[g] / k, v[g] / k
        out.append((a[w][:, None] * (1 - u - v)[None, :, None] + b[w][:, None] * u[None, :, None] + c[w][:, None] * v[None, :, None]).reshape(-1, 3))
    return np.concatenate(out)


def _hollow(air, h, wide):
    """The empty room inside wide clothes: a ball twice `wide` across fits in it, and cannot get there from outside."""
    deep = ndi.distance_transform_edt(air) * h > wide
    lab, _ = ndi.label(deep)
    out = lab == lab[0, 0, 0]
    room = deep & ~out
    if room.any():                                                             # both grow back to the walls, each as far as it meets the other
        for _ in range(int(np.ceil(1.8 * wide / h))):
            out |= ndi.binary_dilation(out, mask=air & ~room)
            room |= ndi.binary_dilation(room, mask=air & ~out)
    return room


def envelope(pieces, h=CELL, around=AROUND, hollow=None):
    """pieces: [(points, faces)]. What is inside is lost: only what the eye can reach is kept. hollow: the room inside wide clothes is filled too (see _hollow)."""
    lo = np.min([p.min(0) for p, _ in pieces], 0) - 6 * h - around
    hi = np.max([p.max(0) for p, _ in pieces], 0) + 6 * h + around
    shape = tuple(np.ceil((hi - lo) / h).astype(int)[::-1] + 1)
    full = np.zeros(shape, bool)
    for p, f in pieces:
        q = np.round((_sown(np.asarray(p, np.float32), f, 0.7 * h) - lo) / h).astype(np.int32)
        full[q[:, 2], q[:, 1], q[:, 0]] = True
    d = ndi.distance_transform_edt(~full).astype(np.float32) * h - around
    lab, _ = ndi.label(d > 0)
    air = lab == lab[0, 0, 0]
    del lab, full, d
    if hollow:
        air &= ~_hollow(air, h, hollow)
        lab, _ = ndi.label(air)
        air = lab == lab[0, 0, 0]
    # back by as much as it was swollen, seen from the air alone
    d = ndi.distance_transform_edt(~air).astype(np.float32) * h                                # inside: how far from the air
    solid = d > around - 0.5 * h
    del air
    phi = np.where(solid, 0.5 * h - ndi.distance_transform_edt(solid).astype(np.float32) * h, ndi.distance_transform_edt(~solid).astype(np.float32) * h - 0.5 * h)
    lab, n = ndi.label(solid)
    if n > 1:
        size = np.bincount(lab.ravel())
        size[0] = 0
        phi[(lab > 0) & (size[lab] < 0.02 * size.max())] = 0.5 * h
    phi = ndi.gaussian_filter(phi, 0.8)
    v = V.Volume(lo, hi, h)
    return v.skin(phi, 3)


def lighter(p, f, count, keep=None, name="light"):
    import bpy
    t = V.triangles(f)
    me = bpy.data.meshes.new(name)
    me.from_pydata([], [], [])
    me.vertices.add(len(p))
    me.vertices.foreach_set("co", np.asarray(p, np.float32).ravel())
    me.loops.add(t.size)
    me.loops.foreach_set("vertex_index", t.astype(np.int32).ravel())
    me.polygons.add(len(t))
    me.polygons.foreach_set("loop_start", np.arange(0, t.size, 3, dtype=np.int32))
    me.update(calc_edges=True)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    m = ob.modifiers.new("Fewer", "DECIMATE")
    m.ratio = min(count / len(t), 1.0)
    m.use_collapse_triangulate = True
    if keep is not None:
        g = ob.vertex_groups.new(name="keep")
        k = np.round(np.asarray(keep), 2)
        for w in np.unique(k):
            if w > 0:
                g.add(np.nonzero(k == w)[0].tolist(), float(w), "REPLACE")
        m.vertex_group, m.invert_vertex_group, m.vertex_group_factor = "keep", True, 4.0
    e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    q, i = np.empty(3 * len(e.vertices), np.float32), np.empty(len(e.loops), np.int32)
    e.vertices.foreach_get("co", q)
    e.loops.foreach_get("vertex_index", i)
    bpy.data.objects.remove(ob)
    return q.reshape(-1, 3).astype(float), i.reshape(-1, 3)
