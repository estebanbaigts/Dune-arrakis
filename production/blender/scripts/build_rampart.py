"""The North Rampart in Blender.

    python build_rampart.py --shot front [--res 1600x900] [--samples 48] [--out file.png] [--bare]

The rock and the sand come from simulate_rampart.py.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from scipy.ndimage import map_coordinates  # noqa: E402

import arrakis_layout as L  # noqa: E402

ROOT = HERE.parent
CACHE, TERRAIN, SKIN = ROOT / "cache" / "rampart", ROOT / "textures" / "terrain", ROOT / "textures" / "rock"
LEVEL = 34.0
EVENING = dict(name="arrakis", az=246, el=13, exposure=-0.6, vis=9000)
DEEP = dict(EVENING, exposure=0.55)
# eye, at: in the axes of the rampart; eye[2] above the sand there when `stand`
SHOTS = dict(
    front=dict(eye=(-863, -1814, 3), at=(110, 0, 205), lens=24, light=EVENING, stand=True),
    mouth=dict(eye=(330, -930, 3.0), at=(20, 200, 235), lens=19, light=EVENING, stand=True, ride=(302, -905, 12)),
    bridge=dict(eye=(-118, 470, 2.4), at=(20, 755, 136), lens=18, light=DEEP, stand=True, ride=(-104, 500, -28)),
    cirque=dict(eye=(330, 1150, 7), at=(185, 1540, 150), lens=17, light=DEEP, stand=True),
    tower=dict(eye=(-801, -572, 1.8), at=(-759, -546, 13), lens=20, light=EVENING, stand=True, ride=(-785, -568, 100)),
    fallen=dict(eye=(-300, 296, 1.8), at=(-222, 301, 13), lens=24, light=EVENING, stand=True, ride=(-268, 291, 20)),
    air=dict(eye=(1150, -2100, 1250), at=(-60, 1250, 60), lens=25, light=dict(EVENING, vis=14000)),
    slit=dict(eye=(-446, 1712, 2.6), at=(-552, 1838, 34), lens=17, light=dict(EVENING, exposure=4.9, vis=16000), stand=True, ride=(-479, 1743, 45)),
)


def desert():
    import thopter_desert as D
    from PIL import Image
    scene, col = D.open_desert("RAMPART")
    for name, file in (("erg_hero_height", "sand"), ("erg_far_height", "sand_far")):
        m = json.loads((TERRAIN / f"{name}.json").read_text())
        lo, hi = m["height_min_m"], m["height_max_m"]
        H = np.load(CACHE / f"{file}.npy")
        f = CACHE / f"{file}.png"
        if not f.exists() or f.stat().st_mtime < (CACHE / f"{file}.npy").stat().st_mtime:
            Image.fromarray((np.clip((H[::-1] - lo) / (hi - lo), 0, 1) * 65535 + 0.5).astype(np.uint16)).save(f)
        im = bpy.data.images[name]
        im.filepath = str(f)
        im.reload()
    # what the sand is made of follows this ground, not the first one: crests, hollows and slip faces are found again (the wind comes from the other side), the rest turns with it
    from generate_dunes import relief_maps
    f = CACHE / "relief.png"
    if not f.exists() or f.stat().st_mtime < (CACHE / "sand.npy").stat().st_mtime:
        H = np.load(CACHE / "sand.npy")[::-1, ::-1]
        Image.fromarray((relief_maps(H, L.HERO_EXTENT / len(H))[:, ::-1] * 255).astype(np.uint8), "RGB").save(f)
        Image.open(TERRAIN / "erg_hero_masks.png").rotate(180).save(CACHE / "masks.png")
    for name in ("relief", "masks"):
        im = bpy.data.images[f"erg_hero_{name}"]
        im.filepath = str(CACHE / f"{name}.png")
        im.reload()
    root = bpy.data.objects.new("RAMPART", None)
    root.location = (0, 0, LEVEL)
    col.objects.link(root)
    bpy.context.view_layer.update()
    return scene, col, root


def height(x, y):
    H = np.load(CACHE / "sand.npy", mmap_mode="r")
    px = L.HERO_EXTENT / H.shape[0]
    i, j = (np.array([y, x], float) + L.HERO_EXTENT / 2) / px - 0.5
    return float(map_coordinates(np.asarray(H[int(i) - 2:int(i) + 4, int(j) - 2:int(j) + 4]), [[i - int(i) + 2], [j - int(j) + 2]], order=1)[0]) - LEVEL


def stone():
    import build_letters as B
    from PIL import Image
    d = np.load(CACHE / "strata.npz")
    lo, step, colour, skin = float(d["lo"]), float(d["step"]), d["colour"], d["skin"]
    n, hi = 8192, lo + step * (len(colour) - 1)
    at, x = lo + step * np.arange(len(colour)), lo + (np.arange(n) + 0.5) / n * (hi - lo)
    rgb = np.stack([np.interp(x, at, colour[:, c]) for c in range(3)], 1)
    beds = skin[np.clip(np.round((x - lo) / step).astype(int), 0, len(skin) - 1)] / (1.0, 1.0, 1.5)
    mat = B.sandstone_material(lo, hi)
    for node, v in (("strata", np.sqrt(np.clip(rgb, 0, 1))), ("beds", beds)):
        f = SKIN / f"{CACHE.name}_{node}.png"
        Image.fromarray((np.clip(v, 0, 1) * 255 + 0.5).astype(np.uint8)[None]).save(f)
        mat.node_tree.nodes[node].image = bpy.data.images.load(str(f), check_existing=True)
        mat.node_tree.nodes[node].image.colorspace_settings.name = "Non-Color"
    # a wall of seven hundred metres: its stains are larger than those of a standing stone, and it has a face of its own, columns and cracks (simulate_face.py)
    nt, n = mat.node_tree, mat.node_tree.nodes
    face = json.loads((SKIN / "cliff_height.json").read_text())
    cliff = n["Broad Skin"]
    cliff.image = bpy.data.images.load(str(SKIN / "cliff_height.png"), check_existing=True)
    cliff.image.colorspace_settings.name = "Non-Color"
    n["Broad Skin Scale"].inputs["Scale"].default_value = 1.0 / face["tile_m"]
    n["Broad Relief"].inputs["Distance"].default_value = face["range_m"]

    def add(kind, name, **k):
        q = n.new(kind)
        q.name = q.label = name
        for a, v in k.items():
            setattr(q, a, v)
        return q
    # the skin of the stone twice, at two sizes that never fall together: nobody sees it repeat
    skin = n["Skin"]
    outs = [k.to_socket for k in skin.outputs["Color"].links]
    n["Skin Scale"].inputs["Scale"].default_value /= 1.9
    second, wide = add("ShaderNodeTexImage", "Skin Again", image=skin.image, projection="BOX", projection_blend=0.35), add("ShaderNodeVectorMath", "Skin Again Scale", operation="SCALE")
    wide.inputs["Scale"].default_value = 2.37
    nt.links.new(skin.inputs["Vector"].links[0].from_socket, wide.inputs[0])
    nt.links.new(wide.outputs[0], second.inputs["Vector"])
    both = add("ShaderNodeMath", "Both Skins", operation="MULTIPLY_ADD")
    both.inputs[1].default_value = 0.6
    nt.links.new(skin.outputs["Color"], both.inputs[0])
    half = add("ShaderNodeMath", "Fine Skin", operation="MULTIPLY")
    half.inputs[1].default_value = 0.4
    nt.links.new(second.outputs["Color"], half.inputs[0])
    nt.links.new(half.outputs[0], both.inputs[2])
    for to in outs:
        nt.links.new(both.outputs[0], to)
    # the cracks are dark, what has just come off is a little lighter
    tone = n["Dust in the Hollows"]
    outs = [k.to_socket for k in tone.outputs["Result"].links]
    deep, dark = add("ShaderNodeMapRange", "Dark Cracks"), add("ShaderNodeMath", "Tone", operation="MULTIPLY")
    for i, v in enumerate((0.05, 0.72, 0.52, 1.13)):
        deep.inputs[i + 1].default_value = v
    nt.links.new(cliff.outputs["Color"], deep.inputs[0])
    nt.links.new(tone.outputs["Result"], dark.inputs[0])
    nt.links.new(deep.outputs["Result"], dark.inputs[1])
    for to in outs:
        nt.links.new(dark.outputs[0], to)
    for name in ("Varnish Runs", "Varnish Places"):
        k = n[name].inputs["Vector"].links[0].from_node.inputs[1]
        k.default_value = [q / 4.5 for q in k.default_value]
    mat.cycles.emission_sampling = "NONE"
    return mat


def blocks(col, root, mat):
    """What has fallen from the walls."""
    from rock import fallen
    d = np.load(CACHE / "fallen.npz")
    meshes, sizes = {}, np.array((0.4, 0.8, 1.6, 3.0, 5.0))         # the grain of the rock keeps its size on the large ones
    for k in range(len(d["kind"])):
        c = int(np.abs(np.log(sizes / d["size"][k])).argmin())
        key = int(d["kind"][k]), int(d["tint"][k]), c
        if key not in meshes:
            b = fallen(CACHE, key[0])
            me = bpy.data.meshes.new("Block_%d_%d_%d" % key)
            me.from_pydata((b["co"] * sizes[c]).tolist(), [], b["quads"].tolist())
            me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), bool))
            me.attributes.new("bed", "FLOAT", "POINT").data.foreach_set("value", (b["bed"] * sizes[c] + (96.0, 222.0, 490.0)[key[1]]).astype(np.float32))
            me.materials.append(mat)
            meshes[key] = me
        ob = bpy.data.objects.new(f"Fallen_{k:04d}", meshes[key])
        by = float(d["size"][k] / sizes[c])
        ob.parent, ob.location, ob.scale = root, d["at"][k].tolist(), (by,) * 3
        ob.rotation_euler = (*d["lean"][k].tolist(), float(d["turn"][k]))
        ob["sand_level"], ob["dust_reach"] = float(-d["high"][k] / by), 2.0
        col.objects.link(ob)


def ride(col, root, at):
    """The Lame, to tell how high all this is."""
    f = CACHE / "lame.glb"
    if not f.exists():
        return
    old = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(f))
    new = [o for o in bpy.data.objects if o not in old]
    hold = bpy.data.objects.new("Ride", None)
    col.objects.link(hold)
    hold.parent = root
    hold.location, hold.rotation_euler = (at[0], at[1], height(at[0], at[1])), (0, 0, np.radians(180 + at[2]))
    for o in new:
        if o.name.split(".")[0].endswith("_far"):
            bpy.data.objects.remove(o)
        elif o.parent is None:
            o.parent = hold


def settings(sc, res, samples, exposure, out):
    c = sc.cycles
    sc.render.engine, sc.render.resolution_percentage = "CYCLES", 100
    sc.render.resolution_x, sc.render.resolution_y = map(int, res.split("x"))
    c.samples, c.use_denoising, c.use_adaptive_sampling, c.adaptive_threshold = samples, True, True, 0.03
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transparent_max_bounces, c.sample_clamp_direct, c.sample_clamp_indirect = 6, 5, 3, 24, 45.0, 12.0
    sc.view_settings.exposure = exposure
    sc.render.image_settings.file_format, sc.render.image_settings.color_depth, sc.render.filepath = "PNG", "8", str(out.resolve())


def main():
    import render_previews as RP
    import sietch_scene as C
    import thopter_desert as D
    from build_sietch import haze
    C.CACHE = CACHE
    ap = argparse.ArgumentParser()
    ap.add_argument("--shot", default="front", choices=list(SHOTS))
    ap.add_argument("--res", default="1600x900")
    ap.add_argument("--samples", type=int, default=48)
    ap.add_argument("--parts", nargs="*", default=("pass", "front", "wings"))
    ap.add_argument("--detail", type=float, default=2.5)
    ap.add_argument("--out", type=Path, default=Path("rampart.png"))
    a = ap.parse_args()
    t, shot = time.time(), SHOTS[a.shot]
    sc, col, root = desert()
    mat = stone()
    for n in a.parts:
        if (CACHE / f"{n}.npz").exists():
            C.rock_object(n, col, root, mat)["dust_reach"] = 14.0
    blocks(col, root, mat)
    if "ride" in shot:
        ride(col, root, shot["ride"])
    e = np.array(shot["eye"], float)
    if shot.get("stand"):
        e[2] += height(e[0], e[1])
    o = np.array(root.location)
    cam = D.camera("CAM_Rampart", tuple(o + e), tuple(o + shot["at"]), shot["lens"])
    look = dict(shot["light"])
    D.light(cam, detail=a.detail, **look)
    haze(sc, look["vis"])
    settings(sc, a.res, a.samples, RP.BASE_EXPOSURE + look["exposure"], a.out)
    print(f"ready in {time.time() - t:.0f} s, {sum(len(q.data.polygons) for q in col.objects if q.type == 'MESH')} faces", flush=True)
    bpy.ops.render.render(write_still=True)
    print(f"done in {time.time() - t:.0f} s", flush=True)


if __name__ == "__main__":
    main()
