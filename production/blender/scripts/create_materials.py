"""Sand material library + lookdev studio.

    python production/blender/scripts/create_materials.py [--render] [--res 1600x900]

Writes
  assets/materials/sand_library.blend   the 7 sand materials, marked as assets
  scenes/lookdev_studio.blend           sample board: 7 sand micro-dunes, grey
                                        card and chrome ball, sky + sun presets
  renders/lookdev/sand_library_<light>.png (with --render)

Each sample is a 2.4 m micro-dune with a gentle stoss slope and a 32 deg slip
face, so one render shows how a material behaves on both: ripples on the
stoss, grain-flow on the lee, and the crest between them.
"""
from __future__ import annotations

import argparse
import math
import sys
from pathlib import Path

import bpy
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "lib"))
import sand_shader  # noqa: E402
from image_out import dither_to_8bit, use_16bit_png  # noqa: E402

ROOT = HERE.parent
SCENES = ROOT / "scenes"
LIB = ROOT / "assets" / "materials" / "sand_library.blend"
RENDERS = ROOT / "renders" / "lookdev"

LIGHTS = {
    # name: (azimuth from north, elevation, sun strength scale, world flat mix, exposure)
    "neutral": (150.0, 50.0, 0.3, 1.0, 0.0),
    "hard": (170.0, 68.0, 1.0, 0.0, -0.5),
    "warm": (250.0, 9.0, 1.0, 0.0, 0.4),
    "backlight": (0.0, 6.0, 1.0, 0.0, 0.8),
    "arrakis": (105.0, 15.0, 1.0, 0.0, 0.2),
}


def micro_dune(name, size=2.4, res=220, crest_h=0.45, seed=0):
    rng = np.random.default_rng(seed)
    xs = np.linspace(-size / 2, size / 2, res)
    X, Y = np.meshgrid(xs, xs)
    phase = rng.uniform(0, 6.28)
    crest_x = 0.35 + 0.12 * np.sin(2.1 * Y + phase) + 0.05 * np.sin(5.3 * Y + phase * 2)
    stoss = np.clip((X + size / 2) / (crest_x + size / 2), 0, 1)
    stoss_h = crest_h * (1 - (1 - stoss) ** 1.6)          # convex towards the crest
    lee_h = crest_h - (X - crest_x) * math.tan(math.radians(32.0))
    Z = np.where(X < crest_x, stoss_h, np.maximum(lee_h, 0.0))
    Z = np.maximum(Z, 0.0)
    # soften the brink over a few centimetres, like real dry sand
    from scipy import ndimage

    Z = ndimage.gaussian_filter(Z, 0.008 * res / size)
    verts = np.stack([X.ravel(), Y.ravel(), Z.ravel()], -1).astype(np.float32)
    idx = np.arange(res * res).reshape(res, res)
    quads = np.stack([idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:], idx[1:, :-1]], -1).reshape(-1, 4)
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(verts))
    me.vertices.foreach_set("co", verts.ravel())
    me.loops.add(quads.size)
    me.loops.foreach_set("vertex_index", quads.ravel().astype(np.int32))
    me.polygons.add(len(quads))
    me.polygons.foreach_set("loop_start", np.arange(0, quads.size, 4, dtype=np.int32))
    me.polygons.foreach_set("loop_total", np.full(len(quads), 4, np.int32))
    me.update(calc_edges=True)
    me.validate()
    me.shade_smooth()
    uv = me.uv_layers.new(name="UVMap")
    uvs = ((verts[:, :2] / size) + 0.5)[quads.ravel()]
    uv.data.foreach_set("uv", uvs.ravel())
    obj = bpy.data.objects.new(name, me)
    return obj


def build_world(scene):
    world = bpy.data.worlds.new("WORLD_Lookdev")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    sky_cam = nt.nodes.new("ShaderNodeTexSky")
    sky_cam.name = "Sky"
    sky_cam.sky_type = "MULTIPLE_SCATTERING"
    sky_light = nt.nodes.new("ShaderNodeTexSky")
    sky_light.name = "Sky Lighting"
    sky_light.sky_type = "MULTIPLE_SCATTERING"
    sky_light.sun_disc = False
    lp = nt.nodes.new("ShaderNodeLightPath")
    pick = nt.nodes.new("ShaderNodeMix")
    pick.data_type = "RGBA"
    nt.links.new(lp.outputs["Is Camera Ray"], pick.inputs["Factor"])
    nt.links.new(sky_light.outputs[0], pick.inputs[6])
    nt.links.new(sky_cam.outputs[0], pick.inputs[7])
    flat = nt.nodes.new("ShaderNodeRGB")
    flat.name = "Flat Sky"
    # overcast radiance on the same physical scale as the sky model
    flat.outputs[0].default_value = (24.0, 24.0, 24.0, 1)
    mix = nt.nodes.new("ShaderNodeMix")
    mix.name = "Sky Or Flat"
    mix.data_type = "RGBA"
    nt.links.new(pick.outputs[2], mix.inputs[6])
    nt.links.new(flat.outputs[0], mix.inputs[7])
    tint = nt.nodes.new("ShaderNodeMix")
    tint.name = "Dust Tint"
    tint.data_type = "RGBA"
    tint.blend_type = "MULTIPLY"
    tint.inputs["Factor"].default_value = 1.0
    tint.inputs[7].default_value = (1.0, 0.9, 0.78, 1)
    nt.links.new(mix.outputs[2], tint.inputs[6])
    bg = nt.nodes.new("ShaderNodeBackground")
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(tint.outputs[2], bg.inputs["Color"])
    nt.links.new(bg.outputs[0], out.inputs["Surface"])
    return world


def apply_light(scene, name):
    az, el, scale, flat, exposure = LIGHTS[name]
    nt = scene.world.node_tree
    for key in ("Sky", "Sky Lighting"):
        n = nt.nodes[key]
        n.sun_elevation = math.radians(el)
        n.sun_rotation = math.radians(az)
        n.aerosol_density = 2.0
        n.sun_size = math.radians(0.62)
    nt.nodes["Sky Or Flat"].inputs["Factor"].default_value = flat
    sun = bpy.data.objects["SUN_Lookdev"]
    sun.rotation_euler = (math.pi / 2 - math.radians(el), 0.0, math.pi - math.radians(az))
    # same calibration as the environment: disc irradiance measured once per light
    import render_previews as rp

    strength = rp.sun_strength_for(nt.nodes["Sky"], el)
    nt.nodes["Sky Lighting"].sun_disc = False
    sun.data.energy = strength * scale
    scene.view_settings.exposure = rp.BASE_EXPOSURE + exposure


def build_studio():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = "Lookdev"
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.render.compositor_device = "CPU"
    scene.cycles.samples = 64
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.render.resolution_x, scene.render.resolution_y = 1600, 900

    mats = sand_shader.build_library()
    board = bpy.data.collections.new("Lookdev_Board")
    scene.collection.children.link(board)
    names = list(mats)
    for i, name in enumerate(names):
        row, col = divmod(i, 4)
        obj = micro_dune(f"Sample_{name}", seed=i)
        obj.location = ((col - 1.5) * 2.7 + (1.35 if row else 0.0), -row * 2.9 + 1.45, 0.0)
        obj.data.materials.append(mats[name])
        solid = obj.modifiers.new("Tray", "SOLIDIFY")
        solid.thickness = 0.25
        solid.offset = -1.0
        board.objects.link(obj)
    # references: 18 % grey card and chrome ball, the lookdev standards
    grey = bpy.data.materials.new("REF_Grey18")
    grey.use_nodes = True
    b = grey.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (0.18, 0.18, 0.18, 1)
    b.inputs["Roughness"].default_value = 0.9
    chrome = bpy.data.materials.new("REF_Chrome")
    chrome.use_nodes = True
    b = chrome.node_tree.nodes["Principled BSDF"]
    b.inputs["Metallic"].default_value = 1.0
    b.inputs["Roughness"].default_value = 0.05
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.32, location=(4.6, -1.45, 0.32), segments=64, ring_count=32)
    ball = bpy.context.active_object
    ball.name = "REF_ChromeBall"
    ball.data.materials.append(chrome)
    bpy.ops.object.shade_smooth()
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.32, location=(4.6, -2.35, 0.32), segments=64, ring_count=32)
    gball = bpy.context.active_object
    gball.name = "REF_GreyBall"
    gball.data.materials.append(grey)
    bpy.ops.object.shade_smooth()
    for o in (ball, gball):
        for c in o.users_collection:
            c.objects.unlink(o)
        board.objects.link(o)
    ground = bpy.data.materials.new("REF_Ground")
    ground.use_nodes = True
    ground.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.05, 0.04, 0.035, 1)
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, -0.002))
    floor = bpy.context.active_object
    floor.name = "REF_Floor"
    floor.data.materials.append(ground)

    build_world(scene)
    light = bpy.data.lights.new("SUN_Lookdev", "SUN")
    light.angle = math.radians(0.62)
    sun = bpy.data.objects.new("SUN_Lookdev", light)
    scene.collection.objects.link(sun)
    cam_d = bpy.data.cameras.new("CAM_Board")
    cam_d.lens = 50
    cam = bpy.data.objects.new("CAM_Board", cam_d)
    scene.collection.objects.link(cam)
    cam.location = (0.3, -12.5, 8.2)
    d = np.array([0.3, 0.0, 0.0]) - np.array(cam.location)
    cam.rotation_euler = (math.pi / 2 + math.atan2(d[2], math.hypot(d[0], d[1])), 0, math.atan2(d[1], d[0]) - math.pi / 2)
    scene.camera = cam
    # close-up camera on the wind-sculpted sample: judges ripples at eye level
    cam_c = bpy.data.objects.new("CAM_CloseUp", bpy.data.cameras.new("CAM_CloseUp"))
    cam_c.data.lens = 85
    scene.collection.objects.link(cam_c)
    target = bpy.data.objects["Sample_Sand_WindSculpted"].location
    cam_c.location = (target.x - 1.9, target.y - 1.0, 0.75)
    d = np.array(target) + np.array([0.3, 0.25, 0.25]) - np.array(cam_c.location)
    cam_c.rotation_euler = (math.pi / 2 + math.atan2(d[2], math.hypot(d[0], d[1])), 0, math.atan2(d[1], d[0]) - math.pi / 2)
    return scene, mats


def save_library(mats):
    """A clean .blend holding only the materials, marked as assets for reuse."""
    for m in mats.values():
        m.asset_mark()
        m.asset_data.description = "Arrakis sand material (Principled BSDF, NG_SandSurface)"
        m.asset_data.tags.new("arrakis")
        m.asset_data.tags.new("sand")
    LIB.parent.mkdir(parents=True, exist_ok=True)
    bpy.data.libraries.write(str(LIB), set(mats.values()), path_remap="RELATIVE", fake_user=True, compress=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--render", action="store_true")
    ap.add_argument("--res", default="1600x900")
    ap.add_argument("--lights", default="neutral,warm")
    ap.add_argument("--samples", type=int, default=64)
    args = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:])
    scene, mats = build_studio()
    save_library(mats)
    SCENES.mkdir(parents=True, exist_ok=True)
    for img in bpy.data.images:
        if img.filepath:
            img.filepath = bpy.path.relpath(bpy.path.abspath(img.filepath), start=str(SCENES))
    bpy.ops.wm.save_as_mainfile(filepath=str(SCENES / "lookdev_studio.blend"), compress=True, relative_remap=False)
    if args.render:
        RENDERS.mkdir(parents=True, exist_ok=True)
        w, h = (int(v) for v in args.res.split("x"))
        scene.render.resolution_x, scene.render.resolution_y = w, h
        scene.cycles.samples = args.samples
        for light in args.lights.split(","):
            apply_light(scene, light)
            for cam in ("CAM_Board", "CAM_CloseUp"):
                scene.camera = bpy.data.objects[cam]
                tag = "board" if cam == "CAM_Board" else "closeup"
                scene.render.filepath = str(RENDERS / f"sand_library_{tag}_{light}.png")
                use_16bit_png(scene)
                bpy.ops.render.render(write_still=True)
                dither_to_8bit(scene.render.filepath)
                print("RENDERED", scene.render.filepath)


if __name__ == "__main__":
    main()
