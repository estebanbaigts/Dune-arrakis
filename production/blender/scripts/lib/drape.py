"""Cloth: a sheet cut flat, laid on somebody, and left to fall in the wind (Blender's cloth simulation)."""
from __future__ import annotations

import bpy
import numpy as np


def _mesh(name, p, f):
    me = bpy.data.meshes.new(name)
    me.from_pydata([], [], np.asarray(f).tolist()) if False else None
    p, f = np.asarray(p, np.float32), np.asarray(f, np.int32)
    me.vertices.add(len(p))
    me.vertices.foreach_set("co", p.ravel())
    me.loops.add(f.size)
    me.loops.foreach_set("vertex_index", f.ravel())
    me.polygons.add(len(f))
    me.polygons.foreach_set("loop_start", np.arange(len(f), dtype=np.int32) * f.shape[1])
    me.update(calc_edges=True)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def fall(sheets, body, frames=70, wind=((0, 0, 0), 0.0), quality=7, gap=0.006, hold=None, told=False):
    """sheets: [dict(p, f, pin (0..1 per point), mass, bend, stiff, sew)]. body: (points, faces). hold: {frame: strength of the wind}. Returns their points once settled."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.frame_start, sc.frame_end = 1, frames
    ob = _mesh("Body", *body)
    ob.modifiers.new("Collision", "COLLISION")
    c = ob.collision
    c.thickness_outer, c.thickness_inner, c.cloth_friction, c.damping = gap, 0.02, 22.0, 0.4
    way, strong = wind
    if strong:
        e = bpy.data.objects.new("Wind", None)
        sc.collection.objects.link(e)
        with bpy.context.temp_override(object=e, active_object=e, selected_objects=[e]):
            bpy.ops.object.forcefield_toggle()
        from mathutils import Vector
        e.field.type, e.field.strength, e.field.noise, e.field.flow = "WIND", strong, 2.0, 0.0
        e.rotation_euler = Vector(way).to_track_quat("Z", "Y").to_euler()
        for f, k in (hold or {}).items():
            e.field.strength = strong * k
            e.field.keyframe_insert("strength", frame=f)
    out = []
    for i, s in enumerate(sheets):
        o = _mesh(f"Cloth{i}", s["p"], s["f"])
        g = o.vertex_groups.new(name="pin")
        for v in np.flatnonzero(s["pin"] > 0):
            g.add([int(v)], float(s["pin"][v]), "REPLACE")
        m = o.modifiers.new("Cloth", "CLOTH")
        t, q = m.settings, m.collision_settings
        t.quality, t.mass, t.air_damping, t.time_scale = quality, s.get("mass", 0.25), 1.0, 1.0
        t.tension_stiffness = t.compression_stiffness = s.get("stiff", 18)
        t.shear_stiffness, t.bending_stiffness = s.get("stiff", 18) * 0.4, s.get("bend", 0.6)
        t.tension_damping = t.compression_damping = t.shear_damping = 8
        t.bending_damping = 0.6
        t.vertex_group_mass, t.pin_stiffness = "pin", 1.0
        q.collision_quality, q.distance_min, q.use_self_collision, q.self_distance_min, q.self_friction = 3, gap, True, gap * 0.8, 8.0
        m.point_cache.frame_start, m.point_cache.frame_end = 1, frames
        out.append(o)
    for f in range(1, frames + 1):
        sc.frame_set(f)
        if told and f % 10 == 0:
            print("cloth", f, flush=True)
    dg = bpy.context.evaluated_depsgraph_get()
    r = []
    for o in out:
        me = o.evaluated_get(dg).data
        a = np.empty(len(me.vertices) * 3, np.float32)
        me.vertices.foreach_get("co", a)
        r.append(a.reshape(-1, 3).astype(float))
    return r


def _played(ob, first, frames, path):
    """The points of an object follow a list of frames, from the frame `first` on (a .pc2 file read by a Mesh Cache modifier)."""
    a = np.asarray(frames, "<f4")
    with open(path, "wb") as f:
        f.write(b"POINTCACHE2\0" + np.array([1, a.shape[1]], "<i4").tobytes() + np.array([first, 1.0], "<f4").tobytes() + np.array([len(a)], "<i4").tobytes() + a.tobytes())
    m = ob.modifiers.new("Moves", "MESH_CACHE")
    m.cache_format, m.filepath, m.play_mode, m.frame_start, m.frame_scale, m.interpolation = "PC2", str(path), "SCENE", first, 1.0, "LINEAR"
    return m


def fall_moving(sheets, body, skins, moved, settle, wind, gusts, fps, quality=6, gap=0.008):
    """The same, on a body that moves: skins, moved: points of the body and of each sheet (only the pinned ones count), one list per frame after the first `settle` ones.
    gusts: [(seconds, share of the wind)]. Returns the sheets, frame after frame."""
    import tempfile
    from pathlib import Path
    folder = Path(tempfile.mkdtemp(prefix="cloth_"))
    end = settle + len(skins)
    fall(sheets, body, frames=1, wind=wind, quality=quality, gap=gap)
    sc = bpy.context.scene
    sc.render.fps, sc.frame_start, sc.frame_end = fps, 1, end
    b = bpy.data.objects["Body"]
    _played(b, settle + 1, skins, folder / "body.pc2")
    b.modifiers.move(1, 0)
    e = bpy.data.objects["Wind"]
    e.animation_data_clear()
    way, strong = wind
    for f, k in [(1, 0.0), (int(settle * 0.35), 0.0), (settle, gusts[0][1])] + [(settle + 1 + int(t * fps), k) for t, k in gusts]:
        e.field.strength = strong * k
        e.field.keyframe_insert("strength", frame=f)
    cloths = [bpy.data.objects[f"Cloth{i}"] for i in range(len(sheets))]
    for i, o in enumerate(cloths):
        _played(o, settle + 1, moved[i], folder / f"cloth{i}.pc2")
        o.modifiers.move(1, 0)
        o.modifiers["Cloth"].point_cache.frame_end = end
    out = [[] for _ in cloths]
    for f in range(1, end + 1):
        sc.frame_set(f)
        if f % 20 == 0:
            print("cloth", f, end, flush=True)
        if f > settle:
            dg = bpy.context.evaluated_depsgraph_get()
            for o, r in zip(cloths, out):
                me = o.evaluated_get(dg).data
                a = np.empty(len(me.vertices) * 3, np.float32)
                me.vertices.foreach_get("co", a)
                r.append(a.reshape(-1, 3))
    return out


def grid(nu, nv):
    i, j = np.meshgrid(np.arange(nv - 1), np.arange(nu - 1), indexing="ij")
    a = i * nu + j
    return np.stack([a, a + 1, a + nu + 1, a + nu], -1).reshape(-1, 4)
