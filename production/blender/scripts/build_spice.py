"""Build production/blender/scenes/spice.blend: the spice, on the sand of Arrakis.

    python production/blender/scripts/build_spice.py                     save the scene
    python production/blender/scripts/build_spice.py --shoot veins ...   render a view
    python production/blender/scripts/build_spice.py --shoot veins --film 1-96 --out wind.mp4

Two Blender scenes share the same grains and materials:

  Spice          a few hand-widths of ripples where the spice has settled, grains
                 torn off by the wind, and the great star dune far behind
  Spice Sample   a heap of it on plain sand, to judge the matter itself

    Grain_Shapes     19 grains: round quartz, broken amber, thin scales
    Spice_Grains     every grain near the camera, settled by simulate_spice.py
    Spice_Desert     the ground beyond them, from the ripples to the horizon
    Spice_Wind       grains hopping in the wind (Geometry Nodes, any instant)
    Spice_Glitter    the lightest scales, adrift in the air
"""
from __future__ import annotations

import argparse
import hashlib
import inspect
import math
import subprocess
import sys
import time
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE / "lib"))
import build_environment as E  # noqa: E402
import render_previews as R  # noqa: E402
import simulate_spice as S  # noqa: E402
import spice_shader  # noqa: E402
from bl_nodes import Tree, set_modifier_inputs, socket  # noqa: E402

ROOT = HERE.parent
CACHE = ROOT / "cache" / "spice"
FRAMES = 144
SLOW = 1 / 20                          # the wind is seen twenty times slower
PLACE = (1589.0, -1600.0)              # where we kneel in the erg, metres
CREST = 0.9                            # mm: how thick the settled grains lie
VIEWS = {
    # eye and aim (mm), lens, f-stop, focus (mm), sun azimuth and height
    "veins": dict(eye=(-34, -152, 42), at=(6, 0, 22), lens=35, stop=9.0, focus=138, az=57, el=13, reach=270),
    "grains": dict(eye=(4, -58, 21), at=(16, 0, 3.5), lens=50, stop=17.0, focus=58, az=57, el=13, reach=170),
}


# ---------------------------------------------------------------- the data ---
def settled(name, make, *args):
    """Grains already at rest: the fall is only computed once, until its recipe changes."""
    CACHE.mkdir(parents=True, exist_ok=True)
    recipe = [name, repr(args[1:]), Path(S.__file__).read_text(), inspect.getsource(make), inspect.getsource(in_view)]
    path = CACHE / f"{name}_{hashlib.md5(''.join(recipe).encode()).hexdigest()[:10]}.npz"
    if not path.is_file():
        t = time.time()
        np.savez(path, **make(*args))
        print(f"settled {name} in {time.time() - t:.0f} s", flush=True)
    return dict(np.load(path))


def in_view(view, margin=9.0):
    """Which points of the ground a view can show, near enough to need real grains."""
    ex, ey, _ = view["eye"]
    dx, dy = view["at"][0] - ex, view["at"][1] - ey
    n = math.hypot(dx, dy)
    dx, dy = dx / n, dy / n
    half = 18.0 / view["lens"]

    def where(x, y):
        u, v = (x - ex) * dx + (y - ey) * dy, (x - ex) * dy - (y - ey) * dx
        return (u > 14) & (u < view["reach"]) & (np.abs(v) < u * half * 1.06 + margin)
    return where


def carpet(ground, view, seed=1):
    step, where, (ex, ey, _) = 1.0, in_view(view), view["eye"]
    r = view["reach"] + 4
    a, b = np.meshgrid(np.arange(-r, r + step, step), np.arange(-r, r + step, step))
    ok = where(a + ex, b + ey)
    cols, rows = np.flatnonzero(ok.any(0)), np.flatnonzero(ok.any(1))
    x0, y0 = a[0, cols[0]] + ex - 4, b[rows[0], 0] + ey - 4
    nx, ny = cols[-1] - cols[0] + 9, rows[-1] - rows[0] + 9
    x, y = np.meshgrid(x0 + step * np.arange(nx), y0 + step * np.arange(ny))
    return S.settle(ground.height(x, y), x0, y0, step, where, ground.share, seed=seed)


def pile(seed=3):
    """A handful of sand let go over the sand, with the spice in its heart and in loose patches."""
    step, wide, near, deep = 0.8, 170.0, 102.0, 176.0
    x, y = np.meshgrid(np.arange(-wide, wide + step, step), np.arange(-near, deep + step, step))

    def noise(x, y, size, k):
        return S._fbm2(np.ravel(x).astype(S.F) / size, np.ravel(y).astype(S.F) / size, k, 3).reshape(np.shape(x)) - 0.5

    def share(x, y):
        w = 24 * noise(x, y, 29, 21)
        r = np.hypot((x + 3 + w) / 1.25, y + 5 - w)
        patch = S._step(noise(x, y, 13, 33), -0.15, 0.13)
        return 0.035 + (0.60 * np.exp(-(r / 19) ** 2) + 0.26 * np.exp(-(r / 42) ** 2)) * (0.30 + 0.95 * patch)

    def height(x, y):
        from scipy.ndimage import gaussian_filter
        r = np.hypot(x / 1.16, y) + 18 * noise(x, y, 38, 8)
        return gaussian_filter(np.maximum(27 - 0.60 * r, 0), 4.5).astype(S.F)
    base = height(x, y)
    return S.settle(base, -wide, -near, step, lambda x, y: np.abs(x) < 66 + 0.38 * (y + near), share, seed=seed, travel=3.2)


# ----------------------------------------------------------- Blender pieces ---
def mesh(name, co, quads=None, smooth=True, **attributes):
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(co))
    me.vertices.foreach_set("co", np.asarray(co, np.float32).ravel())
    if quads is not None:
        quads = np.asarray(quads, np.int32)
        me.loops.add(quads.size)
        me.loops.foreach_set("vertex_index", quads.ravel())
        me.polygons.add(len(quads))
        me.polygons.foreach_set("loop_start", np.arange(0, quads.size, 4, dtype=np.int32))
        me.polygons.foreach_set("use_smooth", np.full(len(quads), smooth))
    for key, v in attributes.items():
        kind = {("f", 1): "FLOAT", ("f", 2): "FLOAT_VECTOR", ("i", 1): "INT8"}[(v.dtype.kind, v.ndim)]
        at = me.attributes.new(key, kind, "POINT")
        at.data.foreach_set("vector" if v.ndim == 2 else "value", v.ravel())
    me.update()
    return me


def shape_collection():
    col = bpy.data.collections.get("Grain_Shapes")
    if col:
        return col
    col = bpy.data.collections.new("Grain_Shapes")
    mats = spice_shader.grains()
    for k, (name, co, quads) in enumerate(S.shapes()):
        me = mesh(name, co, quads)
        me.materials.append(mats[name.split("_")[0]])
        ob = bpy.data.objects.new(f"{k:02d}_{name}", me)        # Geometry Nodes sorts them by name
        light = ob.modifiers.new("Light In The 3D View", "DECIMATE")
        light.ratio, light.show_render = 0.03, False            # a render uses the whole shape
        col.objects.link(ob)
    return col


def _named(t, name, kind="FLOAT"):
    n = t.n("GeometryNodeInputNamedAttribute", name.capitalize(), data_type=kind)
    n.inputs["Name"].default_value = name
    return n.outputs[0]


def _start(name, extra=()):
    ng = bpy.data.node_groups.new(name, "GeometryNodeTree")
    ng.is_modifier = True
    socket(ng, "Geometry", "OUTPUT", "NodeSocketGeometry")
    socket(ng, "Geometry", "INPUT", "NodeSocketGeometry")
    socket(ng, "Shapes", "INPUT", "NodeSocketCollection")
    for args in extra:
        socket(ng, args[0], "INPUT", *args[1:])
    socket(ng, "Viewport Share", "INPUT", "NodeSocketFloat", 0.10, 0.0, 1.0)
    t = Tree(ng)
    return ng, t, t.n("NodeGroupInput", "Inputs")


def _instances(t, gi, points, turn, scale):
    """One shape per point; the 3D view only draws a share of them."""
    draw = t.n("GeometryNodeSwitch", "All Of Them In A Render", input_type="FLOAT")
    t.l((t.n("GeometryNodeIsViewport"), 0), draw.inputs[0])
    draw.inputs[1].default_value = 1.0
    t.l((gi, "Viewport Share"), draw.inputs[2])
    pick = t.n("FunctionNodeRandomValue", "Drawn", data_type="BOOLEAN")
    t.l((draw, 0), (pick, "Probability"))
    pick.inputs["Seed"].default_value = 7
    shapes = t.n("GeometryNodeCollectionInfo", "Grain Shapes")
    t.l((gi, "Shapes"), (shapes, "Collection"))
    shapes.inputs["Separate Children"].default_value = True
    shapes.inputs["Reset Children"].default_value = True
    tone = t.n("GeometryNodeStoreNamedAttribute", "Tone Of Each Grain", data_type="FLOAT", domain="POINT")
    tone.inputs["Name"].default_value = "tone"
    any_ = t.n("FunctionNodeRandomValue", "Tone", data_type="FLOAT")
    any_.inputs["Seed"].default_value = 3
    t.l(points, (tone, "Geometry"))
    t.l([o for o in any_.outputs if o.enabled][0], (tone, "Value"))
    put = t.n("GeometryNodeInstanceOnPoints", "Grains")
    put.inputs["Pick Instance"].default_value = True
    t.l((tone, 0), (put, "Points"))
    t.l([o for o in pick.outputs if o.enabled][0], (put, "Selection"))
    t.l((shapes, 0), (put, "Instance"))
    t.l(_named(t, "shape", "INT"), (put, "Instance Index"))
    t.l(turn, (put, "Rotation"))
    t.l(scale, (put, "Scale"))
    out = t.n("NodeGroupOutput", "Output")
    t.l((put, 0), (out, 0))


def grains_group():
    name = "GN_SpiceGrains"
    if name in bpy.data.node_groups:
        return bpy.data.node_groups[name]
    ng, t, gi = _start(name)
    turn = t.n("FunctionNodeRandomValue", "Any Side Up", data_type="FLOAT_VECTOR")
    turn.inputs[1].default_value = (math.tau,) * 3
    _instances(t, gi, (gi, "Geometry"), turn.outputs[0], _named(t, "radius"))
    return ng


def wind_group():
    """The closed form of simulate_spice.flown, evaluated by Blender at every instant."""
    name = "GN_SpiceWind"
    if name in bpy.data.node_groups:
        return bpy.data.node_groups[name]
    ng, t, gi = _start(name, [("Slow Motion", "NodeSocketFloat", SLOW, 0.0, 1.0), ("Turns Per Second", "NodeSocketFloat", 2.2, 0.0, 50.0)])
    clock = t.n("GeometryNodeInputSceneTime", "Time")
    now = t.math("MULTIPLY", (clock, "Seconds"), (gi, "Slow Motion"), label="Real Time")
    period, life, drag, breeze = (_named(t, k) for k in ("period", "life", "drag", "breeze"))
    u = t.math("MULTIPLY", t.math("FRACT", t.math("ADD", t.math("DIVIDE", now, period), _named(t, "phase"))), period, label="Since Take-off")
    k = t.math("MULTIPLY", drag, t.math("SUBTRACT", 1.0, t.math("EXPONENT", t.math("DIVIDE", t.math("MULTIPLY", u, -1.0), drag))), label="Carried")
    speed = t.n("ShaderNodeSeparateXYZ", "Speed")
    t.l(_named(t, "speed", "FLOAT_VECTOR"), (speed, 0))
    fall = t.math("MULTIPLY", t.math("MULTIPLY", drag, 9.81), _named(t, "weight"), label="Falling Speed")
    x = t.math("ADD", t.math("MULTIPLY", breeze, u), t.math("MULTIPLY", t.math("SUBTRACT", (speed, 0), breeze), k))
    y = t.math("MULTIPLY", (speed, 1), k)
    z = t.math("SUBTRACT", t.math("MULTIPLY", t.math("ADD", (speed, 2), fall), k), t.math("MULTIPLY", fall, u))
    by = t.n("ShaderNodeCombineXYZ", "Path")
    for i, v in enumerate((x, y, z)):
        t.l(v, by.inputs[i])
    # stable identities, or the shutter would blur one grain into another
    ident = t.n("GeometryNodeSetID", "Same Grain In Every Frame")
    t.l((gi, "Geometry"), (ident, "Geometry"))
    t.l((t.n("GeometryNodeInputIndex"), 0), (ident, "ID"))
    move = t.n("GeometryNodeSetPosition", "Fly")
    t.l((ident, 0), (move, "Geometry"))
    t.l((by, 0), (move, "Offset"))
    gone = t.n("GeometryNodeDeleteGeometry", "Landed", domain="POINT")
    t.l((move, 0), (gone, "Geometry"))
    done = t.n("FunctionNodeCompare", "Has Landed", data_type="FLOAT", operation="GREATER_THAN")
    t.l(u, done.inputs[0])
    t.l(life, done.inputs[1])
    t.l((done, 0), (gone, "Selection"))
    turn = t.n("FunctionNodeRandomValue", "First Side", data_type="FLOAT_VECTOR")
    turn.inputs[1].default_value = (math.tau,) * 3
    spin = t.n("FunctionNodeRandomValue", "Spin", data_type="FLOAT_VECTOR")
    spin.inputs[0].default_value = (-math.tau,) * 3
    spin.inputs[1].default_value = (math.tau,) * 3
    spin.inputs["Seed"].default_value = 5
    around = t.n("ShaderNodeVectorMath", "Turned", operation="SCALE")
    t.l(spin.outputs[0], around.inputs[0])
    t.l(t.math("MULTIPLY", (clock, "Seconds"), (gi, "Turns Per Second")), (around, "Scale"))
    side = t.vmath("ADD", turn.outputs[0], around.outputs[0])
    # the light ones appear and vanish softly
    age = t.math("DIVIDE", u, life)
    edge = t.math("MINIMUM", age, t.math("SUBTRACT", 1.0, age))
    soft = t.map_range(edge, 0.0, _named(t, "soft"), 0.0, 1.0)
    _instances(t, gi, (gone, 0), side, t.math("MULTIPLY", _named(t, "radius"), soft, label="Size"))
    return ng


def put(scene, name, me, group, **inputs):
    ob = bpy.data.objects.new(name, me)
    link(scene, ob)
    mod = ob.modifiers.new(group.name, "NODES")
    mod.node_group = group
    set_modifier_inputs(mod, Shapes=shape_collection(), **inputs)
    return ob


def link(scene, ob):
    """Everything a scene shows sits in one collection of its name."""
    col = bpy.data.collections.get(scene.name) or bpy.data.collections.new(scene.name)
    if col.name not in scene.collection.children:
        scene.collection.children.link(col)
    col.objects.link(ob)


def grains_object(scene, name, g):
    fine = 2.0 ** 18                                   # 4 microns: nobody can tell, and the file is a quarter lighter
    me = mesh(name, np.round(g["co"] * 0.001 * fine) / fine, radius=(np.round(g["radius"] * 0.001 * 2 * fine) / (2 * fine)).astype(np.float32),
              shape=g["shape"].astype(np.int8))
    return put(scene, name, me, grains_group())


# -------------------------------------------------------------- the desert ---
def desert(scene, ground, view, material):
    """The ground around the eye, from the ripples at hand to the dunes on the horizon."""
    ex, ey, _ = (0.001 * v for v in view["eye"])
    dx, dy = view["at"][0] - view["eye"][0], view["at"][1] - view["eye"][1]
    ahead = math.atan2(dy, dx)
    half = math.atan(18 / view["lens"]) + 0.10
    a = np.concatenate([np.arange(-half, half, 0.0045), np.arange(half, math.tau - half, 0.05)]) + ahead
    r = np.concatenate([np.geomspace(0.012, 2.6, 420), np.geomspace(2.7, 15000, 300)])
    rr, aa = np.meshgrid(r, a, indexing="ij")
    x, y = ex + rr * np.cos(aa), ey + rr * np.sin(aa)
    near = np.clip((2.6 - rr) / 1.4, 0, 1)
    ripples = ground.height(x * 1000, y * 1000) * 0.001
    covered = in_view(view, 6.0)(x * 1000, y * 1000) & (rr * 1000 < view["reach"] - 5)
    level = np.where(covered, -0.15, CREST) * 0.001
    z = ripples * near * near * (3 - 2 * near) + level
    # the erg itself, seen from PLACE
    hero, far = np.load(ROOT / "cache" / "erg_hero_height.npy"), np.load(ROOT / "cache" / "erg_far_height.npy")

    def lookup(h, extent, x, y):
        from scipy.ndimage import map_coordinates
        step = extent / h.shape[0]
        return map_coordinates(h, [(y + extent / 2) / step - 0.5, (x + extent / 2) / step - 0.5], order=1, mode="nearest")
    wx, wy = x + PLACE[0], y + PLACE[1]
    inside = np.maximum(np.abs(wx), np.abs(wy)) < E.L.HERO_EXTENT / 2 - 10
    h = np.where(inside, lookup(hero, E.L.HERO_EXTENT, wx, wy), lookup(far, E.L.FAR_EXTENT, wx, wy))
    h -= lookup(hero, E.L.HERO_EXTENT, np.array([[PLACE[0]]]), np.array([[PLACE[1]]]))[0, 0]
    blend = np.clip((rr - 0.8) / 14.0, 0, 1)
    z = z + h * blend * blend * (3 - 2 * blend) - rr ** 2 / (2 * 6.0e6)
    n, m = rr.shape
    i = np.arange(n - 1)[:, None] * m + np.arange(m)[None]
    j = np.arange(n - 1)[:, None] * m + (np.arange(m)[None] + 1) % m
    quads = np.stack([i, i + m, j + m, j], -1).reshape(-1, 4)
    spice = np.where(rr < 60, ground.share(x * 1000, y * 1000), 0.10)
    me = mesh("Spice_Desert", np.stack([x, y, z], -1).reshape(-1, 3), quads, spice=spice.astype(np.float32).ravel())
    me.materials.append(material)
    ob = bpy.data.objects.new("Spice_Desert", me)
    link(scene, ob)
    return ob


# ---------------------------------------------------------------- the wind ---
def wind(scene, ground, view, count=15000, glitter=15000):
    ex, ey, ez = view["eye"]
    dx, dy = view["at"][0] - ex, view["at"][1] - ey
    n = math.hypot(dx, dy)
    dx, dy, half = dx / n, dy / n, 18.0 / view["lens"]
    reach = view["reach"] * 1.7

    def around(rng, count):
        u = 20 + (reach - 20) * np.sqrt(rng.random(count))
        v = (rng.random(count) * 2 - 1) * (u * half * 1.1 + 10)
        return ex + u * dx + v * dy - 45, ey + u * dy - v * dx                    # they come from upwind
    f = S.flights(ground, around, count, floor=CREST)
    f["period"] = np.maximum(f["period"], f["life"] + 0.004).astype(np.float32)
    f["weight"], f["soft"] = np.ones(count, np.float32), np.full(count, 0.02, np.float32)
    rng = np.random.default_rng(8)
    x, y = around(rng, glitter)
    up = 0.8 + 1.15 * ez * rng.random(glitter) ** 1.7
    d = dict(start=np.stack([x, y, ground.height(x, y) + up], 1), breeze=rng.uniform(0.35, 1.0, glitter), life=rng.uniform(0.10, 0.24, glitter),
             speed=np.stack([rng.uniform(0.2, 0.9, glitter), rng.normal(0, 0.08, glitter), rng.normal(0.02, 0.05, glitter)], 1),
             drag=np.full(glitter, 0.05), weight=np.full(glitter, 0.04), soft=np.full(glitter, 0.25), phase=rng.random(glitter),
             radius=np.clip(np.exp(rng.normal(math.log(0.075), 0.36, glitter)), 0.03, 0.16),
             shape=np.where(rng.random(glitter) < 0.75, S.FIRST["flake"] + rng.integers(0, S.KINDS["flake"], glitter),
                            S.FIRST["spice"] + rng.integers(0, S.KINDS["spice"], glitter)))
    d["period"] = d["life"] * 1.04
    out = []
    for name, g in (("Spice_Wind", f), ("Spice_Glitter", d)):
        keep = {k: g[k].astype(np.float32) for k in ("speed", "breeze", "drag", "life", "period", "phase", "weight", "soft")}
        me = mesh(name, g["start"] * 0.001, radius=(g["radius"] * 0.001).astype(np.float32), shape=g["shape"].astype(np.int8), **keep)
        out.append(put(scene, name, me, wind_group(), **{"Viewport Share": 1.0, "Slow Motion": SLOW}))
    # a slab of air over the ripples, for the powder
    far = view["reach"] * 2.4
    p = [(ex + u * dx + v * dy, ey + u * dy - v * dx, z) for z in (-5.0, 48.0) for u, v in
         ((70, -90 * half - 40), (far, -far * half * 1.15 - 40), (far, far * half * 1.15), (70, 90 * half))]
    me = mesh("Spice_Veil", np.array(p) * 0.001, [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], smooth=False)
    me.materials.append(spice_shader.veil(SLOW))
    ob = bpy.data.objects.new("Spice_Veil", me)
    ob.display_type = "WIRE"
    link(scene, ob)
    return out + [ob]


# --------------------------------------------------------- light and camera ---
def camera(scene, name, view):
    cam = bpy.data.objects.new(name, bpy.data.cameras.new(name))
    link(scene, cam)
    d = cam.data
    d.lens, d.clip_start, d.clip_end = view["lens"], 0.002, 60000
    eye, at = Vector(view["eye"]) * 0.001, Vector(view["at"]) * 0.001
    cam.location = eye
    cam.rotation_euler = (at - eye).to_track_quat("-Z", "Y").to_euler()
    d.dof.use_dof = True
    d.dof.focus_distance = view["focus"] * 0.001
    d.dof.aperture_fstop = view["stop"]
    d.dof.aperture_blades = 7
    d.dof.aperture_rotation = 0.3
    return cam


def finish(scene):
    """Sun on the scales: a small bloom, then a trace of film grain."""
    name = "COMP_" + scene.name.replace(" ", "_")       # one each: the first node reads a given scene
    ng = bpy.data.node_groups.get(name)
    if ng is None:
        ng = bpy.data.node_groups.new(name, "CompositorNodeTree")
        socket(ng, "Image", "OUTPUT", "NodeSocketColor")
        t = Tree(ng)
        rl = t.n("CompositorNodeRLayers", "Render")
        rl.scene = scene
        warm = t.mix_color(1.0, (rl, "Image"), (1.035, 0.985, 0.895, 1), blend="MULTIPLY", label="Heat Of The Day")
        glare = t.n("CompositorNodeGlare", "Glints")
        t.l(warm, (glare, "Image"))
        glare.inputs["Type"].default_value = "Bloom"
        glare.inputs["Threshold"].default_value = 14.0
        glare.inputs["Strength"].default_value = 0.22
        glare.inputs["Size"].default_value = 0.35
        out = t.n("NodeGroupOutput", "Output")
        t.l(E._film_grain(t, (glare, 0), 0.010), (out, 0))
    scene.compositing_node_group = ng


def render_settings(scene, res=(1920, 1080), samples=96):
    E.setup_render(scene)
    r, c = scene.render, scene.cycles
    r.film_transparent = False
    r.resolution_x, r.resolution_y = res
    c.samples = samples
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces = 14, 6, 4, 10     # light travels far in clear sand
    c.caustics_reflective = c.caustics_refractive = False
    c.sample_clamp_indirect = 40.0
    c.adaptive_threshold = 0.015
    r.use_motion_blur = True
    r.motion_blur_shutter = 0.5
    r.use_persistent_data = True
    r.fps = 24
    scene.frame_start, scene.frame_end = 1, FRAMES
    scene.unit_settings.length_unit = "MILLIMETERS"


def daylight(scene, cam, view, name="arrakis", **changes):
    """The sky and the sun of the desert, seen from here."""
    if "WORLD_Arrakis" not in bpy.data.worlds:
        E.build_world()
        E.build_sun()
    bpy.context.view_layer.update()
    p, _ = R.apply_light(name, cam, az=view["az"], el=view["el"], tint=(1.0, 0.78, 0.50), **changes)
    scene.view_settings.exposure += 0.2
    world = scene.world.node_tree.nodes
    spice_shader.set_haze([c for c in world["Dust Radiance"].outputs[0].default_value][:3], p["vis"])


# ------------------------------------------------------------- the sample ---
LIGHTS = {      # sun azimuth from the camera's back, height, strength, colour; sky strength and colour
    "photo": (-52, 40, 3.4, (1.0, 0.95, 0.86), 0.62, (0.92, 0.89, 0.83)),         # the owner's picture: from the upper left
    "neutre": (-40, 50, 1.6, (1.0, 1.0, 1.0), 0.95, (0.90, 0.90, 0.90)),
    "dure": (-60, 62, 5.2, (1.0, 0.96, 0.90), 0.42, (0.78, 0.82, 0.88)),
    "chaude": (-78, 14, 5.4, (1.0, 0.76, 0.50), 0.40, (0.82, 0.74, 0.70)),
    "contre-jour": (158, 16, 6.0, (1.0, 0.80, 0.56), 0.50, (0.88, 0.76, 0.62)),
    "desert": (128, 27, 7.4, (1.0, 0.94, 0.83), 0.78, (0.90, 0.86, 0.78)),
}
SOLID = {"Spice_Quartz": (0.72, 0.56, 0.36), "Spice_Amber": (0.52, 0.18, 0.05), "Spice_Flake": (0.80, 0.45, 0.16),
         "Spice_Ground": (0.55, 0.38, 0.22), "Spice_Plain_Sand": (0.55, 0.38, 0.22)}
SAMPLE_EYE, SAMPLE_AT = (0, -202, 139), (0, -8, 7.2)


def sample():
    """The heap in a second Blender scene, on sand that goes on to the horizon."""
    scene = bpy.data.scenes.get("Spice Sample") or bpy.data.scenes.new("Spice Sample")
    render_settings(scene)
    scene.render.use_motion_blur = False
    finish(scene)
    grains_object(scene, "Sample_Grains", settled("pile", pile))
    # the sand further away: a plain sheet, under the grains
    me = mesh("Sample_Sand", np.array([(-40, -40, -0.0002), (40, -40, -0.0002), (40, 40, -0.0002), (-40, 40, -0.0002)]), [(0, 1, 2, 3)])
    me.materials.append(spice_shader.plain_sand())
    link(scene, bpy.data.objects.new("Sample_Sand", me))
    sun = bpy.data.objects.new("SUN_Sample", bpy.data.lights.new("SUN_Sample", "SUN"))
    sun.data.angle = math.radians(0.6)
    link(scene, sun)
    cam = camera(scene, "CAM_Sample", dict(eye=SAMPLE_EYE, at=SAMPLE_AT, lens=62, stop=10.0, focus=220))
    scene.camera = cam
    world = bpy.data.worlds.get("Sample_Sky") or bpy.data.worlds.new("Sample_Sky")
    world.use_nodes = True
    scene.world = world
    scene.view_settings.exposure = 0.0
    sample_light(scene, "photo")
    return scene, cam


def sample_light(scene, name):
    az, el, power, colour, sky, tint = LIGHTS[name]
    sun = bpy.data.objects["SUN_Sample"]
    sun.data.energy, sun.data.color = power, colour
    sun.rotation_euler = (math.radians(90 - el), 0, math.radians(az))
    bg = scene.world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (*tint, 1)
    bg.inputs[1].default_value = sky


# ------------------------------------------------------------------- scenes ---
def build(shoot="veins", with_wind=True):
    """The first view decides where every grain is needed; the others look at the same sand."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = "Spice"
    render_settings(scene)
    finish(scene)
    ground = S.Ground()
    first = VIEWS["veins"]
    g = settled("carpet", carpet, ground, {k: first[k] for k in ("eye", "at", "lens", "reach")})
    grains_object(scene, "Spice_Grains", g)
    desert(scene, ground, first, spice_shader.desert())
    if with_wind:
        wind(scene, ground, first)
    cams = {name: camera(scene, f"CAM_{name.capitalize()}", v) for name, v in VIEWS.items()}
    scene.camera = cams[shoot]
    print(len(g["co"]), "grains", flush=True)
    daylight(scene, cams[shoot], VIEWS[shoot])
    return scene, cams[shoot]


def save(path):
    """Both scenes in one file, opened on the first one, through its camera."""
    main, second = bpy.data.scenes["Spice"], bpy.data.scenes["Spice Sample"]
    for scene in (main, second):
        r = scene.render
        r.resolution_x, r.resolution_y, r.resolution_percentage = 3840, 2160, 100
        scene.cycles.device = "GPU"                 # Cycles falls back to the CPU when no GPU is set up
        scene.cycles.samples = 128
        scene.cycles.denoising_use_gpu = True
        r.filepath = "//rendus/" + scene.name.lower().replace(" ", "_") + "_"
        scene.frame_set(1)
    second.frame_end = 1                            # nothing moves in the sample
    bpy.context.window.scene = main
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                space = area.spaces.active
                space.clip_start, space.clip_end = 0.001, 1000.0
                space.shading.type = "SOLID"
                space.shading.color_type = "MATERIAL"
                space.overlay.show_floor = space.overlay.show_axis_x = space.overlay.show_axis_y = False
                space.region_3d.view_perspective = "CAMERA"
    for mat in bpy.data.materials:                   # what the solid view shows
        if mat.name in SOLID:
            mat.diffuse_color = (*SOLID[mat.name], 1)
    path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(path), compress=True)
    for img in bpy.data.images:
        if img.filepath and not img.filepath.startswith("//"):
            img.filepath = bpy.path.relpath(img.filepath, start=str(path.parent))
    bpy.ops.wm.save_mainfile(compress=True)
    print("SAVED", path, round(path.stat().st_size / 1e6, 1), "MB", flush=True)


def board(out, samples=64):
    """The same heap under the five lights, side by side."""
    from PIL import Image
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene, _ = sample()
    bpy.context.window.scene = scene
    scene.render.resolution_x, scene.render.resolution_y = 560, 700
    scene.camera.data.sensor_fit = "HORIZONTAL"
    scene.camera.data.sensor_width = 16.2               # the middle of the usual frame
    scene.cycles.samples = samples
    tiles = []
    for name in ("neutre", "dure", "chaude", "contre-jour", "desert"):
        sample_light(scene, name)
        path = CACHE / f"light_{name}.png"
        scene.render.filepath = str(path)
        bpy.ops.render.render(write_still=True, scene=scene.name)
        tiles.append(np.asarray(Image.open(path).convert("RGB")))
        print("LIGHT", name, flush=True)
    gap = np.full((tiles[0].shape[0], 6, 3), 18, np.uint8)
    row = [x for t in tiles for x in (t, gap)][:-1]
    Image.fromarray(np.hstack(row)).save(out)
    print(f"RENDERED {out}", flush=True)


def shoot(scene, a):
    if a.res:
        scene.render.resolution_x, scene.render.resolution_y = (int(v) for v in a.res.split("x"))
    scene.render.resolution_percentage = round(100 * a.scale)
    scene.cycles.samples = a.samples
    scene.view_settings.exposure += a.exposure
    scene.frame_set(a.frame)
    scene.render.filepath = a.out
    t = time.time()
    bpy.ops.render.render(write_still=True, scene=scene.name)
    print(f"RENDERED {a.out} in {time.time() - t:.0f} s", flush=True)


def film(scene, a, stride=4):
    """A few seconds of wind, in three layers: the sand at rest, rendered once with care;
    the powder, soft and slow, every few images and at half the size; the flying grains, for
    every image. The compositor lays the last one over the others and finishes the picture."""
    from scipy.ndimage import gaussian_filter, zoom
    first, last = (int(v) for v in a.film.split("-"))
    folder = CACHE / f"film_{Path(a.out).stem}"
    folder.mkdir(parents=True, exist_ok=True)
    r, ng, thing = scene.render, scene.compositing_node_group, bpy.data.objects
    if a.res:
        r.resolution_x, r.resolution_y = (int(v) for v in a.res.split("x"))
    r.resolution_percentage = 100
    wide, high = r.resolution_x // 2 * 2, r.resolution_y // 2 * 2
    r.resolution_x, r.resolution_y = wide, high
    scene.view_settings.exposure += a.exposure
    powder, grains = thing["Spice_Veil"], [thing["Spice_Wind"], thing["Spice_Glitter"]]

    def layer(name, samples, hidden=(), share=100):
        """Linear colours and coverage of what is not hidden."""
        for ob in (powder, *grains):
            ob.hide_render = ob in hidden
        r.resolution_percentage, scene.cycles.samples = share, samples
        r.filepath = str(folder / f"{name}.exr")
        bpy.ops.render.render(write_still=True, scene=scene.name)
        img = bpy.data.images.load(r.filepath)
        v = np.empty(len(img.pixels), np.float32)
        img.pixels.foreach_get(v)
        v = v.reshape(img.size[1], img.size[0], 4)
        bpy.data.images.remove(img)
        return v
    r.use_compositing = False
    r.image_settings.file_format, r.image_settings.color_mode, r.image_settings.color_depth = "OPEN_EXR", "RGBA", "32"
    sand = layer("sand", 6 * a.samples, (powder, *grains))
    print("SAND", flush=True)
    thing["Spice_Grains"].hide_render = True            # the ground under them hides as much, and loads faster
    thing["Spice_Desert"].is_holdout = True
    r.film_transparent = True
    veils = {}
    for f in range(first, last + stride, stride):
        scene.frame_set(f)
        v = gaussian_filter(layer("veil", 2 * a.samples, grains, 50), (2.5, 2.5, 0))
        veils[f] = np.clip(zoom(v, (2, 2, 1), order=1, mode="nearest", grid_mode=True), 0, None)
        print(f"VEIL {f}", flush=True)
    # the picture behind the grains is handed to the compositor
    r.use_compositing, r.resolution_percentage = True, 100
    behind = bpy.data.images.new("Behind The Grains", wide, high, alpha=True, float_buffer=True)
    behind.colorspace_settings.name = "Linear Rec.709"
    t = Tree(ng)
    flying = ng.nodes["Render"]
    after = [link.to_socket for link in flying.outputs["Image"].links]
    back = t.n("CompositorNodeImage", "Behind")
    back.image = behind
    cover = t.n("CompositorNodeDenoise", "Clean Coverage")               # a render only cleans its colours
    t.l((flying, "Alpha"), (cover, "Image"))
    clear = t.mix_color(1.0, (1, 1, 1, 1), (cover, 0), blend="SUBTRACT", label="Between The Grains")
    seen = t.mix_color(1.0, (back, "Image"), clear, blend="MULTIPLY", label="Seen Between Them")
    both = t.mix_color(1.0, seen, (flying, "Image"), blend="ADD", label="Grains Over It")
    for goal in after:
        ng.links.new(both, goal)
    r.image_settings.file_format, r.image_settings.color_mode, r.image_settings.color_depth = "PNG", "RGB", "8"
    powder.hide_render, grains[0].hide_render, grains[1].hide_render = True, False, False
    scene.cycles.samples = 5 * a.samples
    for f in range(first, last + 1):
        clock = time.time()
        k = first + (f - first) // stride * stride
        w = (f - k) / stride
        v = veils[k] * (1 - w) + veils[k + stride] * w
        now = np.concatenate([sand[..., :3] * (1 - np.clip(v[..., 3:], 0, 1)) + v[..., :3], np.ones_like(v[..., 3:])], -1)
        behind.pixels.foreach_set(now.astype(np.float32).ravel())
        behind.update()
        scene.frame_set(f)
        r.filepath = str(folder / f"{f:04d}.png")
        bpy.ops.render.render(write_still=True, scene=scene.name)
        print(f"FRAME {f} in {time.time() - clock:.0f} s", flush=True)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(r.fps), "-start_number", str(first), "-i", str(folder / "%04d.png"),
                    "-frames:v", str(last - first + 1), "-c:v", "libx264", "-crf", "15", "-preset", "slow", "-pix_fmt", "yuv420p",
                    "-movflags", "+faststart", a.out], check=True)
    print(f"RENDERED {a.out}", flush=True)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--shoot", default="")
    ap.add_argument("--out", default="")
    ap.add_argument("--res", default="", help="WIDTHxHEIGHT")
    ap.add_argument("--scale", type=float, default=1.0)
    ap.add_argument("--samples", type=int, default=96)
    ap.add_argument("--frame", type=int, default=40)
    ap.add_argument("--exposure", type=float, default=0.0)
    ap.add_argument("--calm", action="store_true", help="no wind")
    ap.add_argument("--film", default="", metavar="FIRST-LAST", help="these images as an MP4, for veins or grains")
    ap.add_argument("--light", default="photo", choices=list(LIGHTS), help="light on the sample")
    a = ap.parse_args()
    if a.shoot == "lights":
        board(a.out, a.samples)
    elif a.shoot == "sample":
        bpy.ops.wm.read_factory_settings(use_empty=True)
        scene, cam = sample()
        bpy.context.window.scene = scene
        sample_light(scene, a.light)
        shoot(scene, a)
    elif a.shoot:
        scene, cam = build(a.shoot, not a.calm)
        (film if a.film else shoot)(scene, a)
    else:
        build()
        sample()
        save(ROOT / "scenes" / "spice.blend")


if __name__ == "__main__":
    main()
