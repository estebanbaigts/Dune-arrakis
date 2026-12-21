"""Export the erg terrain to glTF binary (GLB) chunks for the web.

    python production/blender/scripts/export_glb.py [--lods 257,129,65] [--chunks all|cx,cy;...]

For every chunk of Erg_Hero and every level of detail:
  1. evaluate GN_ErgSurface at that resolution (the procedural source of truth)
  2. bake the result to a plain mesh, add a 6 m skirt so neighbouring chunks
     at different LODs never show cracks
  3. export a GLB with positions, normals and both UV sets (UVMap = erg-wide,
     UV_Chunk = per chunk). The sand material is rebuilt in Three.js, so the
     GLB carries a named placeholder material only.
Then public/assets/models/erg/manifest.json lists chunks, bounds and LOD files.
Compression (meshopt + quantisation) is applied afterwards by optimize_assets.py.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import bpy  # must come first: bmesh is provided by bpy
import bmesh  # noqa: E402

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "lib"))
import arrakis_layout as L  # noqa: E402
from bl_nodes import set_modifier_inputs  # noqa: E402

ROOT = HERE.parent
REPO = ROOT.parent.parent
BLEND = ROOT / "scenes" / "arrakis_environment.blend"
OUT = REPO / "public" / "assets" / "models" / "erg" / "raw"
SKIRT_M = 6.0


def baked_chunk(obj, res):
    """Evaluate the chunk's geometry nodes at `res` and return a new standalone object."""
    set_modifier_inputs(obj.modifiers["ErgSurface"], Resolution=res)
    obj.data.update()
    dg = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=dg)
    me.name = f"{obj.name}_lod{res}"
    # promote the stored float2 corner attributes to real UV maps for glTF
    for uv_name in ("UVMap", "UV_Chunk"):
        attr = me.attributes.get(uv_name)
        if attr is not None and uv_name not in me.uv_layers:
            data = [0.0] * (len(attr.data) * 2)
            attr.data.foreach_get("vector", data)
            me.attributes.remove(attr)
            layer = me.uv_layers.new(name=uv_name)
            layer.data.foreach_set("uv", data)
    add_skirt(me)
    out = bpy.data.objects.new(me.name, me)
    out.location = obj.location
    bpy.context.scene.collection.objects.link(out)
    return out


def add_skirt(me):
    """Hang a 6 m curtain under the chunk border.

    The curtain borrows the normal of the border vertex above it, so where a
    sliver of it shows between two LODs it shades like the sand, not like a wall.
    """
    me.update()
    top_normals = [v.normal.copy() for v in me.vertices]
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    boundary = [e for e in bm.edges if e.is_boundary]
    res = bmesh.ops.extrude_edge_only(bm, edges=boundary)
    new_verts = [v for v in res["geom"] if isinstance(v, bmesh.types.BMVert)]
    # map each skirt vertex to the border vertex it was extruded from (same x, y)
    fresh = set(new_verts)
    by_xy = {(round(v.co.x, 3), round(v.co.y, 3)): v.index for v in bm.verts if v not in fresh}
    source = {v: by_xy.get((round(v.co.x, 3), round(v.co.y, 3))) for v in new_verts}
    for v in new_verts:
        v.co.z -= SKIRT_M
    bm.verts.index_update()
    skirt_src = {v.index: source.get(v) for v in new_verts}
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    me.update()
    normals = []
    for v in me.vertices:
        if v.index < len(top_normals):
            normals.append(top_normals[v.index])
        else:
            src = skirt_src.get(v.index)
            normals.append(top_normals[src] if src is not None else v.normal.copy())
    me.normals_split_custom_set_from_vertices(normals)


def export(obj, path):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
        export_materials="PLACEHOLDER",
        export_yup=True,
        export_extras=True,
    )


def export_far():
    """Far field (32.8 km, 64 m spacing) and horizon ring (140 km, 700 m spacing)."""
    far = bpy.data.objects["Erg_Far"]
    set_modifier_inputs(far.modifiers["ErgSurface"], Resolution=513)
    hor = bpy.data.objects["Erg_Horizon"]
    ring = bpy.data.node_groups["GN_HorizonDunes"].nodes["Ring Grid"]
    ring.inputs["Vertices X"].default_value = ring.inputs["Vertices Y"].default_value = 281
    for obj, name in ((far, "erg_far"), (hor, "erg_horizon")):
        obj.data.update()
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new_from_object(obj.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
        for uv_name in ("UVMap", "UV_Chunk"):
            attr = me.attributes.get(uv_name)
            if attr is not None:
                me.attributes.remove(attr)
        tmp = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(tmp)
        export(tmp, OUT / f"{name}.glb")
        bpy.data.objects.remove(tmp)
        print("exported", name, len(me.vertices), "vertices")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--lods", default="257,129,65")
    ap.add_argument("--chunks", default="all")
    ap.add_argument("--far-only", action="store_true")
    args = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:])
    lods = [int(v) for v in args.lods.split(",")]

    bpy.ops.wm.open_mainfile(filepath=str(BLEND))
    OUT.mkdir(parents=True, exist_ok=True)
    export_far()
    if args.far_only:
        return
    chunks = [o for o in bpy.data.collections["Erg_Hero"].objects]
    if args.chunks != "all":
        wanted = {tuple(int(v) for v in c.split(",")) for c in args.chunks.split(";")}
        chunks = [o for o in chunks if tuple(o["erg_chunk"]) in wanted]
    size = L.HERO_EXTENT / L.CHUNKS
    manifest = dict(
        extent_m=L.HERO_EXTENT,
        chunk_size_m=size,
        chunks_per_side=L.CHUNKS,
        skirt_m=SKIRT_M,
        lods=[dict(level=i, vertices_per_side=r, spacing_m=size / (r - 1)) for i, r in enumerate(lods)],
        axis="glTF Y-up: x = Blender X (east), y = Blender Z (up), z = -Blender Y (south)",
        chunks=[],
    )
    for obj in chunks:
        cx, cy = obj["erg_chunk"]
        entry = dict(id=f"{cx}_{cy}", cx=cx, cy=cy, center=[obj.location.x, obj.location.y], files=[])
        for lvl, res in enumerate(lods):
            tmp = baked_chunk(obj, res)
            zs = [v.co.z for v in tmp.data.vertices]
            path = OUT / f"erg_{cx}_{cy}_lod{lvl}.glb"
            export(tmp, path)
            entry["files"].append(f"erg_{cx}_{cy}_lod{lvl}.glb")
            entry.setdefault("height_range", [min(zs) + SKIRT_M, max(zs)])
            bpy.data.objects.remove(tmp)
        manifest["chunks"].append(entry)
        print("exported chunk", entry["id"])
    (OUT.parent / "manifest.json").write_text(json.dumps(manifest, indent=1))


if __name__ == "__main__":
    main()
