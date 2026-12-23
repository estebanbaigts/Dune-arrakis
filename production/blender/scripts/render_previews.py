"""Render review images of the Arrakis environment (Cycles, CPU or GPU).

    python production/blender/scripts/render_previews.py \
        --shot CAM_Aerial --light arrakis --material sand \
        --out production/blender/renders/reviews/erg_aerial_arrakis.png \
        [--res 1600x900] [--samples 96]

--light    neutral | hard | warm | backlight | arrakis   (lookdev presets)
--material clay | sand
Chunks get a level of detail from their distance to the camera, so a single
CPU can render the 8 km erg at 2 m precision where the camera looks.
"""
from __future__ import annotations

import argparse
import math
import os
import sys
import time
from pathlib import Path

import bpy

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "lib"))
import arrakis_layout as L  # noqa: E402
from bl_nodes import set_modifier_inputs  # noqa: E402
from image_out import dither_to_8bit, use_16bit_png  # noqa: E402

ROOT = HERE.parent
BLEND = ROOT / "scenes" / "arrakis_environment.blend"

# sun azimuth: degrees clockwise from north; elevation: degrees above horizon
PRESETS = {
    # soft, colour-neutral light: judges form and albedo without drama
    "neutral": dict(az=150.0, el=48.0, sun=0.35, flat=1.0, flat_color=(24.0, 24.0, 24.0), tint=(1, 1, 1),
                    aerosol=1.0, haze=(0.78, 0.78, 0.78), vis=60000.0, exposure=0.0),
    # high, hard midday sun: the harshest test for the material
    "hard": dict(az=165.0, el=66.0, sun=1.0, flat=0.0, tint=(1.0, 0.96, 0.9), aerosol=1.2,
                 haze=(0.86, 0.80, 0.72), vis=45000.0, exposure=-0.4),
    # golden hour, raking from the west-south-west: long shadows, warm
    "warm": dict(az=248.0, el=8.0, sun=1.0, flat=0.0, tint=(1.0, 0.84, 0.66), aerosol=4.0,
                 haze=(0.92, 0.66, 0.42), vis=30000.0, exposure=0.3),
    # contre-jour: the sun sits just above the crest in front of the camera
    "backlight": dict(az=None, el=3.5, sun=1.0, flat=0.0, tint=(1.0, 0.82, 0.62), aerosol=5.0,
                      haze=(0.95, 0.70, 0.45), vis=26000.0, exposure=0.6),
    # Arrakis: dusty, ochre atmosphere, low morning sun from the east
    "arrakis": dict(az=105.0, el=14.0, sun=1.0, flat=0.0, tint=(1.0, 0.80, 0.58), aerosol=6.0,
                    haze=(0.84, 0.58, 0.36), vis=14000.0, exposure=-0.2),
}


BASE_EXPOSURE = -3.3


def lod_for(dist):
    if dist < 1300:
        return 513
    if dist < 2600:
        return 257
    if dist < 5000:
        return 129
    return 65


def set_lods(cam, ortho=False):
    cx, cy = cam.location.x, cam.location.y
    size = L.HERO_EXTENT / L.CHUNKS
    for obj in bpy.data.collections["Erg_Hero"].objects:
        mod = obj.modifiers["ErgSurface"]
        if ortho:
            res = 257
        else:
            dx = max(abs(obj.location.x - cx) - size / 2, 0)
            dy = max(abs(obj.location.y - cy) - size / 2, 0)
            res = lod_for(math.hypot(dx, dy))
        set_modifier_inputs(mod, Resolution=res)
        obj.data.update()


HEAT = {"neutral": 0.0, "hard": 1.0, "warm": 0.5, "backlight": 0.4, "arrakis": 0.85}


def set_heat(cam, level, phase=0.0):
    """Feed the compositor's hot-air layer: strength, where the horizon is in
    this frame and how many radians one normalised unit of height spans."""
    from bpy_extras.object_utils import world_to_camera_view
    from mathutils import Vector

    scene = bpy.context.scene
    nodes = scene.compositing_node_group.nodes
    if "Heat" not in nodes:
        return
    w, h = scene.render.resolution_x, scene.render.resolution_y
    data = cam.data
    if data.sensor_fit == "VERTICAL" or (data.sensor_fit == "AUTO" and h > w):
        vfov = data.angle_y
    else:
        vfov = 2 * math.atan(math.tan(data.angle_x / 2) * h / w)
    fwd = cam.matrix_world.to_3x3() @ Vector((0, 0, -1))
    flat = Vector((fwd.x, fwd.y, 0)).normalized()
    far = cam.location + flat * 50000.0
    far.z = cam.location.z
    v = world_to_camera_view(scene, cam, far)
    dip = math.sqrt(2 * max(cam.location.z, 1.0) / 6.0e6)      # the planet's horizon dips below level
    nodes["Heat"].outputs[0].default_value = level
    nodes["Horizon Y"].outputs[0].default_value = v.y - dip / vfov
    nodes["Radians Per Unit"].outputs[0].default_value = vfov
    nodes["Heat Time"].outputs[0].default_value = phase


def enable_fx_layer(far_m, shadows=False, coll_name="FX_Wind"):
    """Wind-blown sand goes to its own view layer (see build_environment._fx_layer):
    seen by the camera only in "FX", where the terrain is a holdout. In the ground
    layer it is left out, or, with `shadows`, kept as indirect only so it shades
    the sand (costly on a CPU: every sun ray near a veil is tracked through it)."""
    scene = bpy.context.scene
    fx = scene.view_layers.get("FX")
    if fx is None:
        return False
    fx.use = True
    for vl in scene.view_layers:
        for lc in vl.layer_collection.children:
            if lc.name == coll_name:
                lc.holdout = False
                lc.exclude = vl.name != "FX" and not shadows
                lc.indirect_only = vl.name != "FX" and shadows
            elif lc.name == "ARRAKIS_Environment":
                lc.holdout = vl.name == "FX"
                lc.indirect_only = False
    nodes = scene.compositing_node_group.nodes
    nodes["FX On"].outputs[0].default_value = 1.0
    nodes["FX Far m"].outputs[0].default_value = far_m
    return True


def render_fx_plate(scale, samples, path):
    """Render the wind layer alone at `scale` x the resolution into a multilayer
    EXR, and hand it to the compositor ("FX Plate"). Volumes are soft, so half
    resolution loses nothing visible and costs a quarter of the time; the ground
    is then rendered at full resolution with the plate laid over it."""
    scene = bpy.context.scene
    r = scene.render
    ground, fx = scene.view_layers[0], scene.view_layers["FX"]
    saved = (r.resolution_percentage, r.use_compositing, scene.cycles.samples)
    fmt = r.image_settings
    saved_fmt = (fmt.media_type, fmt.file_format, fmt.color_depth)
    r.resolution_percentage = max(1, int(round(100 * scale)))
    r.use_compositing = False
    ground.use, fx.use = False, True
    scene.cycles.samples = samples or scene.cycles.samples
    t0 = time.time()
    bpy.ops.render.render()
    fmt.media_type = "MULTI_LAYER_IMAGE"
    fmt.file_format = "OPEN_EXR_MULTILAYER"
    fmt.color_depth = "32"
    bpy.data.images["Render Result"].save_render(str(path), scene=scene)
    fmt.media_type = saved_fmt[0]
    fmt.file_format, fmt.color_depth = saved_fmt[1:]
    r.resolution_percentage, r.use_compositing, scene.cycles.samples = saved
    ground.use, fx.use = True, False
    use_fx_plate(path)
    return time.time() - t0


def use_fx_plate(path):
    """Composite the veils from a plate saved by render_fx_plate."""
    scene = bpy.context.scene
    ng = scene.compositing_node_group
    nodes = ng.nodes
    node = nodes["FX Plate"]
    node.image = bpy.data.images.load(str(path), check_existing=False)
    node.layer = "FX"
    # a multilayer image names its colour output after the pass ("Combined"):
    # link it again once the image is known
    rgb = node.outputs.get("Combined") or node.outputs.get("Image")
    ng.links.new(rgb, nodes["Use FX Plate"].inputs["On"])
    ng.links.new(node.outputs["Alpha"], nodes["Use FX Plate Alpha"].inputs["On"])
    nodes["Use FX Plate"].inputs["Switch"].default_value = True
    nodes["Use FX Plate Alpha"].inputs["Switch"].default_value = True
    scene.view_layers["FX"].use = False


def set_close_detail(cam, radius=260.0, pixel_size=1.5):
    """True micro-relief for close-ups: the chunks near the camera are diced by
    Cycles' adaptive subdivision down to `pixel_size` pixels and displaced by
    the sand height (ripples, megaripples, grain-flow streaks). The bump stack
    is switched off there (object property sand_displaced = 1) so the relief
    is not counted twice. Everything else keeps bump mapping."""
    scene = bpy.context.scene
    scene.cycles.dicing_rate = pixel_size
    scene.cycles.max_subdivisions = 9          # 2 m vertices -> ~4 mm micropolygons
    scene.cycles.offscreen_dicing_scale = 8.0
    scene.cycles.dicing_camera = cam
    size = L.HERO_EXTENT / L.CHUNKS
    n = 0
    for obj in bpy.data.collections["Erg_Hero"].objects:
        dx = max(abs(obj.location.x - cam.location.x) - size / 2, 0)
        dy = max(abs(obj.location.y - cam.location.y) - size / 2, 0)
        near = math.hypot(dx, dy) < radius
        sub = obj.modifiers.get("CloseDetail")
        if near and sub is None:
            sub = obj.modifiers.new("CloseDetail", "SUBSURF")
            sub.subdivision_type = "SIMPLE"
            sub.levels = 0
            sub.render_levels = 0
        if sub is not None:
            sub.use_adaptive_subdivision = near
            sub.adaptive_space = "PIXEL"
            sub.adaptive_pixel_size = pixel_size
        obj["sand_displaced"] = 1.0 if near else 0.0
        n += near
    return n


def sun_strength_for(sky_node, el_deg):
    """Irradiance of the sky's sun disc, measured on a white plane (W/m^2)."""
    scene = bpy.context.scene
    world = scene.world
    saved = (scene.camera, scene.render.resolution_x, scene.render.resolution_y, scene.cycles.samples,
             scene.render.filepath, scene.render.film_transparent, scene.cycles.use_denoising)
    me = bpy.data.meshes.new("_calib")
    me.from_pydata([(-1, -1, 0), (1, -1, 0), (1, 1, 0), (-1, 1, 0)], [], [(0, 1, 2, 3)])
    plane = bpy.data.objects.new("_calib", me)
    plane.location = (0, 0, 100000.0)
    mat = bpy.data.materials.new("_calib")
    mat.use_nodes = True
    mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (1, 1, 1, 1)
    mat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 1.0
    mat.node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = 0.0
    me.materials.append(mat)
    scene.collection.objects.link(plane)
    cd = bpy.data.cameras.new("_calib")
    cd.type = "ORTHO"
    cd.ortho_scale = 0.5
    cam = bpy.data.objects.new("_calib", cd)
    cam.location = (0, 0, 100001.0)
    scene.collection.objects.link(cam)
    hidden = [o for o in scene.objects if o.type in ("MESH", "LIGHT") and o not in (plane,)]
    bound = [(m, m.camera) for m in scene.timeline_markers if m.camera]      # markers that change the camera would take ours away
    for m, _ in bound:
        m.camera = None
    for o in hidden:
        o.hide_render = True
    scene.camera = cam
    scene.render.resolution_x = scene.render.resolution_y = 8
    scene.cycles.samples = 64
    scene.cycles.use_denoising = False
    scene.render.film_transparent = False
    comp = scene.render.use_compositing
    scene.render.use_compositing = False
    vals = []
    lighting_sky = world.node_tree.nodes.get("Sky Lighting", sky_node)
    for disc in (True, False):
        lighting_sky.sun_disc = disc
        scene.render.filepath = str(ROOT / "cache" / f"_calib_{os.getpid()}.exr")      # its own: several renders may start together
        scene.render.image_settings.file_format = "OPEN_EXR"
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(scene.render.filepath, check_existing=False)
        px = list(img.pixels)
        vals.append(sum(px[0::4]) / (len(px) / 4))
        bpy.data.images.remove(img)
        os.remove(scene.render.filepath)
    lighting_sky.sun_disc = lighting_sky is sky_node
    for o in hidden:
        o.hide_render = False
    for m, c in bound:
        m.camera = c
    bpy.data.objects.remove(plane)
    bpy.data.objects.remove(cam)
    bpy.data.meshes.remove(me)
    bpy.data.materials.remove(mat)
    (scene.camera, scene.render.resolution_x, scene.render.resolution_y, scene.cycles.samples,
     scene.render.filepath, scene.render.film_transparent, scene.cycles.use_denoising) = saved
    scene.render.use_compositing = comp
    scene.render.image_settings.file_format = "PNG"
    sun_strength_for.sky_irradiance = math.pi * vals[1]
    e_horizontal = math.pi * max(vals[0] - vals[1], 0.0)
    return e_horizontal / max(math.sin(math.radians(el_deg)), 0.02)


def apply_light(name, cam, **changes):
    p = dict(PRESETS[name], **changes)
    scene = bpy.context.scene
    world = scene.world
    nt = world.node_tree
    sky = nt.nodes["Sky"]
    if p["az"] is None:  # backlight: the sun sits in the camera's line of sight
        fwd = cam.matrix_world.to_3x3() @ __import__("mathutils").Vector((0, 0, -1))
        p["az"] = math.degrees(math.atan2(fwd.x, fwd.y)) + 6.0
    sky.sun_elevation = math.radians(p["el"])
    sky.sun_rotation = math.radians(p["az"])
    sky.aerosol_density = p["aerosol"]
    sky.air_density = 1.0
    sky.ozone_density = 0.6
    sky.sun_size = math.radians(0.62)
    sky.sun_intensity = 1.0
    nt.nodes["Sky Or Flat"].inputs["Factor"].default_value = p["flat"]
    if "flat_color" in p:
        nt.nodes["Flat Sky"].outputs[0].default_value = (*p["flat_color"], 1)
    nt.nodes["Dust Tint"].inputs[7].default_value = (*p["tint"], 1)
    _ensure_camera_only_disc(nt)

    sun = bpy.data.objects["SUN_Arrakis"]
    el, az = math.radians(p["el"]), math.radians(p["az"])
    sun.rotation_euler = (math.pi / 2 - el, 0.0, math.pi - az)
    # sand materials need the sun direction for the opposition hot spot
    to_sun = (math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el))
    for mat in bpy.data.materials:
        node = mat.node_tree.nodes.get("Sun Direction") if mat.node_tree else None
        if node is not None:
            for i in range(3):
                node.inputs[i].default_value = to_sun[i]
    nt.nodes["Dust Amount"].outputs[0].default_value = 0.0      # calibrate on the clear sky
    strength = sun_strength_for(sky, p["el"])
    # the lamp replaces the disc for lighting: hide the disc from non-camera rays
    nt.nodes["Sky Lighting"].sun_disc = False
    sun.data.energy = strength * p["sun"]
    # the lamp stands in for the disc: give it the colour of light that crossed
    # the dusty atmosphere at this elevation (warmer as the sun gets lower)
    warm = max(0.0, min(1.0, (30.0 - p["el"]) / 28.0))
    sun.data.color = (1.0, 0.93 - 0.13 * warm, 0.84 - 0.26 * warm)

    # Haze radiance. Seen through kilometres of dust, the horizon is a thick
    # scattering layer under the same light as the sand: it glows about like a
    # sunlit surface of albedo ~0.55, brighter towards the sun (forward peak).
    # The sky's dust layer and the terrain's aerial perspective share it, so
    # the far dunes melt into the horizon instead of standing out against it.
    e_ground = strength * p["sun"] * math.sin(el) + sun_strength_for.sky_irradiance
    fwd = (cam.matrix_world.to_3x3() @ __import__("mathutils").Vector((0, 0, -1))).normalized()
    towards = 0.5 + 0.5 * sum(fwd[i] * to_sun[i] for i in range(3))
    glow = 0.56 * e_ground / math.pi * (0.8 + 0.9 * towards ** 4)
    lum = 0.2126 * p["haze"][0] + 0.7152 * p["haze"][1] + 0.0722 * p["haze"][2]
    haze = [glow * (0.65 * c / lum + 0.35) for c in p["haze"]]     # paler than the sand
    if p["flat"] >= 1.0:                                              # studio sky: no dust
        haze = list(p["haze"])
    nt.nodes["Dust Radiance"].outputs[0].default_value = (*haze, 1)
    nt.nodes["Dust Visibility m"].outputs[0].default_value = p["vis"]
    nt.nodes["Dust Amount"].outputs[0].default_value = 0.0 if p["flat"] >= 1.0 else 1.0
    print("haze radiance", [round(c, 2) for c in haze], "ground irradiance %.1f" % e_ground, "sun %.1f" % sun.data.energy)
    comp = scene.compositing_node_group
    if comp and "Haze Color" in comp.nodes:                          # close-ups carry their haze in the material
        comp.nodes["Haze Color"].outputs[0].default_value = (*haze, 1)
        comp.nodes["Visibility m"].outputs[0].default_value = p["vis"]
    # physical sky radiance is large: -2.6 stops brings daylight to a filmic range
    scene.view_settings.exposure = BASE_EXPOSURE + p["exposure"]
    return p, strength


def _ensure_camera_only_disc(nt):
    """Light the scene with the disc-less sky + sun lamp; show the disc to the camera only."""
    if "Sky Lighting" in nt.nodes:
        src = nt.nodes["Sky"]
        dst = nt.nodes["Sky Lighting"]
        for attr in ("sky_type", "sun_elevation", "sun_rotation", "aerosol_density", "air_density",
                     "ozone_density", "sun_size", "sun_intensity", "altitude"):
            setattr(dst, attr, getattr(src, attr))
        dst.sun_disc = False
        return
    sky = nt.nodes["Sky"]
    light_sky = nt.nodes.new("ShaderNodeTexSky")
    light_sky.name = light_sky.label = "Sky Lighting"
    light_sky.location = (sky.location.x, sky.location.y + 300)
    light_sky.sky_type = sky.sky_type
    light_sky.sun_disc = False
    lp = nt.nodes.new("ShaderNodeLightPath")
    lp.location = (sky.location.x, sky.location.y + 600)
    pick = nt.nodes.new("ShaderNodeMix")
    pick.name = pick.label = "Camera Sees Disc"
    pick.data_type = "RGBA"
    pick.location = (sky.location.x + 200, sky.location.y + 300)
    nt.links.new(lp.outputs["Is Camera Ray"], pick.inputs["Factor"])
    nt.links.new(light_sky.outputs[0], pick.inputs[6])
    nt.links.new(sky.outputs[0], pick.inputs[7])
    mix = nt.nodes["Sky Or Flat"]
    nt.links.new(pick.outputs[2], mix.inputs[6])
    _ensure_camera_only_disc(nt)


def sun_direction():
    """Unit vector towards the sun lamp."""
    from mathutils import Vector
    lamp = bpy.data.objects["SUN_Arrakis"]
    bpy.context.view_layer.update()
    return (lamp.matrix_world.to_3x3() @ Vector((0, 0, 1))).normalized()


def apply_material(kind):
    if kind == "clay":
        mat = bpy.data.materials["MAT_Clay"]
    else:
        import sand_shader

        mat = sand_shader.build_erg_sand()
    for obj in list(bpy.data.collections["Erg_Hero"].objects) + list(bpy.data.collections["Erg_Far"].objects):
        for mod in obj.modifiers:
            if mod.type == "NODES":
                set_modifier_inputs(mod, Material=mat)
    return mat


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--shot", default="CAM_Aerial")
    ap.add_argument("--light", default="arrakis")
    ap.add_argument("--material", default="clay")
    ap.add_argument("--out", required=True)
    ap.add_argument("--res", default="1600x900")
    ap.add_argument("--samples", type=int, default=96)
    ap.add_argument("--save", action="store_true", help="save the .blend with this setup")
    ap.add_argument("--closeup", action="store_true", help="true displacement on the chunks near the camera")
    ap.add_argument("--wind", type=float, default=0.0, help="wind speed m/s: spindrift volumes and drift sheets (0 = calm)")
    ap.add_argument("--time", type=float, default=0.0, help="seconds: phase of the wind effects")
    ap.add_argument("--plumes", type=int, default=48, help="number of smoking crests")
    ap.add_argument("--no-drift", action="store_true", help="spindrift only, no saltation sheets")
    ap.add_argument("--border", default=None, help="x0,y0,x1,y1 (0..1, y up): render and crop to this region")
    ap.add_argument("--fx-scale", type=float, default=1.0, help="render the wind volumes at this fraction of the resolution")
    ap.add_argument("--fx-samples", type=int, default=0, help="samples for the wind volumes (0 = --samples)")
    ap.add_argument("--fx-plate", default=None, help="reuse a plate saved by an earlier --fx-scale render")
    ap.add_argument("--fx-only", action="store_true", help="profiling: render the wind layer alone")
    ap.add_argument("--volume-bounces", type=int, default=2)
    ap.add_argument("--veil-shadows", action="store_true", help="the veils shade the sand (slow on CPU)")
    ap.add_argument("--heat", type=float, default=None, help="hot air 0..1 (default: per light preset)")
    args = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:])

    bpy.ops.wm.open_mainfile(filepath=str(BLEND))
    scene = bpy.context.scene
    cam = bpy.data.objects[args.shot]
    scene.camera = cam
    scene.render.compositor_device = "CPU"
    w, h = (int(v) for v in args.res.split("x"))
    scene.render.resolution_x, scene.render.resolution_y = w, h
    scene.cycles.samples = args.samples
    if args.border:
        x0, y0, x1, y1 = (float(v) for v in args.border.split(","))
        r = scene.render
        r.use_border, r.use_crop_to_border = True, True
        r.border_min_x, r.border_min_y, r.border_max_x, r.border_max_y = x0, y0, x1, y1
    preset, strength = apply_light(args.light, cam)
    apply_material(args.material)
    set_lods(cam, ortho=cam.data.type == "ORTHO")
    if args.closeup:
        print("close-up detail on", set_close_detail(cam), "chunks")
    if args.wind > 0:
        import wind_fx
        terrain = wind_fx.Terrain(ROOT / "cache" / "erg_hero_height.npy")
        em = wind_fx.build_spindrift(terrain, cam, time=args.time, wind=args.wind, count=args.plumes)
        print(f"spindrift: {len(em)} crests, nearest {min((e['dist'] for e in em), default=0):.0f} m")
        if not args.no_drift:
            wind_fx.build_drift(terrain, cam, time=args.time, wind=args.wind, sun=sun_direction())
        scene.cycles.volume_bounces = args.volume_bounces
        enable_fx_layer(max((e["dist"] for e in em), default=2600.0), shadows=args.veil_shadows)
        if args.fx_only:
            scene.view_layers[0].use = False
        elif args.fx_plate:
            use_fx_plate(Path(args.fx_plate).resolve())
        elif args.fx_scale < 1.0 or args.fx_samples:
            plate = Path(args.out).resolve().with_suffix(".fx.exr")
            dt = render_fx_plate(args.fx_scale, args.fx_samples, plate)
            print(f"FX plate {plate.name} at {args.fx_scale:.2f}x in {dt:.0f}s")
    set_heat(cam, HEAT.get(args.light, 0.5) if args.heat is None else args.heat, phase=args.time)
    scene.render.filepath = str(Path(args.out).resolve())
    use_16bit_png(scene)
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    dither_to_8bit(scene.render.filepath)
    print(f"RENDERED {args.out} in {time.time() - t0:.0f}s (sun {strength:.2f} W/m2, light {args.light})")
    if args.save:
        bpy.ops.wm.save_mainfile(compress=True)


if __name__ == "__main__":
    main()
