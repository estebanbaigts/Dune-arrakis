"""OCRANE as six standing stones: the title of the arrival.

    python production/blender/scripts/simulate_rock.py          # once: the weathering
    python production/blender/scripts/simulate_boulders.py      # once: the fallen blocks
    python production/blender/scripts/simulate_rock_face.py     # once: the skin of the rock
    python production/blender/scripts/build_letters.py [--export DIR] [--renders DIR]

Six monoliths of bedded sandstone, 110 m from foot to top, cut along the
outlines of Ibarra Real Nova Bold (SIL Open Font License), a typeface with cut
apexes close to the profile of a dune, then weathered in a volume (lib/rock.py).

Writes scenes/ocrane_letters.blend (stones lightened to a size the repository
can hold). --export writes letters_raw.glb for the site: full surface, normals,
open sky in the vertex colours, height in the bedding, plus the strips of the
beds (strata.png, beds.png). --renders draws the reviews.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "lib"))
from bl_nodes import Tree  # noqa: E402

ROOT = HERE.parent
CACHE = ROOT / "cache" / "rock"
SKIN = ROOT / "textures" / "rock"
WORD = "OCRANE"
CAP = 110.0             # metres
BURIED = 0.088          # share of the height under the sand
GATE = 3                # the A under which one walks
ADVANCE = [1.12, 1.03, 1.00, 0.88, 1.06, 0.93]        # room each letter takes along the line, as in the site (src/experience/objects/Stones.ts)
BLOCKS = 6              # shapes of fallen blocks
KEEP = [40000, 40000, 60000, 130000, 60000, 40000]      # triangles in the .blend
SAND = (0.53, 0.33, 0.175, 1)


def strips(n=2048):
    """The beds from bottom to top, as pictures one pixel high: strata.png holds
    their colours (square roots), beds.png how the skin of the rock is laid on
    each of them (shift along, shift up, depth / 1.5)."""
    from PIL import Image
    d = np.load(CACHE / "strata.npz")
    lo, step, colour, skin = float(d["lo"]), float(d["step"]), d["colour"], d["skin"]
    hi = lo + step * (len(colour) - 1)
    at = lo + step * np.arange(len(colour))
    x = lo + (np.arange(n) + 0.5) / n * (hi - lo)
    rgb = np.stack([np.interp(x, at, colour[:, c]) for c in range(3)], 1)
    beds = skin[np.clip(np.round((x - lo) / step).astype(int), 0, len(skin) - 1)] / (1.0, 1.0, 1.5)
    SKIN.mkdir(parents=True, exist_ok=True)
    for name, v in (("strata", np.sqrt(np.clip(rgb, 0, 1))), ("beds", beds)):
        Image.fromarray((np.clip(v, 0, 1) * 255 + 0.5).astype(np.uint8)[None]).save(SKIN / f"{name}.png")
    return lo, hi


def sandstone_material(lo, hi):
    """MAT_Sandstone: beds, etched skin, desert varnish, sand on the ledges."""
    mat = bpy.data.materials.get("MAT_Sandstone") or bpy.data.materials.new("MAT_Sandstone")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    t = Tree(nt)
    skin_meta = json.loads((SKIN / "sandstone_height.json").read_text())
    coord = t.n("ShaderNodeTexCoord", "Coords")
    xyz = t.n("ShaderNodeSeparateXYZ", "XYZ")
    t.l((coord, "Object"), (xyz, 0))
    bed = t.n("ShaderNodeAttribute", "Height in the Bedding", attribute_name="bed")
    # colour of the beds
    where = t.n("ShaderNodeCombineXYZ", "Bed Coordinate")
    t.l(t.map_range((bed, "Fac"), lo, hi, interp="LINEAR"), where.inputs[0])
    where.inputs[1].default_value = 0.5

    def strip(name, how):
        n = t.n("ShaderNodeTexImage", name, interpolation=how, extension="EXTEND")
        n.image = bpy.data.images.load(str(SKIN / f"{name}.png"), check_existing=True)
        n.image.colorspace_settings.name = "Non-Color"
        t.l((where, 0), (n, "Vector"))
        return n
    img = strip("strata", "Linear")
    beds = t.vmath("MULTIPLY", (img, "Color"), (img, "Color"), label="Linear Colour")
    # the skin follows the bedding, not the horizon; each bed has its own piece of it
    laid = t.n("ShaderNodeSeparateColor", "Skin of the Bed")
    t.l((strip("beds", "Closest"), "Color"), (laid, 0))
    skin_at = t.n("ShaderNodeCombineXYZ", "Skin Coordinate")
    t.l((xyz, "X"), skin_at.inputs[0])
    t.l((xyz, "Y"), skin_at.inputs[1])
    t.l((bed, "Fac"), skin_at.inputs[2])
    shift = t.n("ShaderNodeCombineXYZ", "Shift of the Bed")
    t.l((laid, "Red"), shift.inputs[0])
    t.l((laid, "Red"), shift.inputs[1])
    t.l((laid, "Green"), shift.inputs[2])

    def skin(size, label, shifted):
        n = t.n("ShaderNodeTexImage", label, projection="BOX", projection_blend=0.35)
        n.image = bpy.data.images.load(str(SKIN / "sandstone_height.png"), check_existing=True)
        n.image.colorspace_settings.name = "Non-Color"
        at = t.vmath("SCALE", (skin_at, 0), None, label=f"{label} Scale")
        t.nodes[f"{label} Scale"].inputs["Scale"].default_value = 1.0 / size
        t.l(t.vmath("ADD", at, (shift, 0)) if shifted else at, (n, "Vector"))
        return (n, "Color")
    tile, deep = skin_meta["tile_m"], skin_meta["range_m"]
    near, far = skin(tile, "Skin", True), skin(tile * 4.3, "Broad Skin", False)
    bump = None
    for height, depth, label in ((far, deep * 4.3 * 0.35, "Broad Relief"), (near, t.math("MULTIPLY", (laid, "Blue"), 1.5 * deep), "Relief")):
        b = t.n("ShaderNodeBump", label)
        b.inputs["Strength"].default_value = 1.0
        t._feed(b.inputs["Distance"], depth)
        t.l(height, (b, "Height"))
        if bump:
            t.l((bump, "Normal"), (b, "Normal"))
        bump = b
    tone = t.map_range(near, 0.25, 0.85, 0.62, 1.16, interp="LINEAR", label="Dust in the Hollows")
    col = t.vmath("SCALE", beds, None, label="Etched Colour")
    t.l(tone, t.nodes["Etched Colour"].inputs["Scale"])
    # desert varnish: broad dark stains that run down some of the beds
    def slow(label, scale, detail):
        n = t.n("ShaderNodeTexNoise", label)
        n.inputs["Scale"].default_value = 1.0
        n.inputs["Detail"].default_value = detail
        n.inputs["Roughness"].default_value = 0.6
        t.l(t.vmath("MULTIPLY", (coord, "Object"), scale), (n, "Vector"))
        return (n, "Factor")
    runs = t.map_range(slow("Varnish Runs", (0.13, 0.13, 0.018), 3.0), 0.46, 0.64)
    place = t.map_range(slow("Varnish Places", (0.05, 0.05, 0.04), 2.0), 0.44, 0.62)
    some = t.map_range((laid, "Green"), 0.35, 0.65, label="Stained Beds")
    col = t.mix_color(t.math("MULTIPLY", t.math("MULTIPLY", runs, place), t.math("MULTIPLY", some, 0.42), label="Varnish"), col, (0.052, 0.030, 0.021, 1), label="Desert Varnish")
    # sand on what is flat; dust, then sand, towards the foot
    geo = t.n("ShaderNodeNewGeometry", "Geometry")
    up = t.n("ShaderNodeSeparateXYZ", "Facing Up")
    t.l((geo, "Normal"), (up, 0))
    ledge = t.math("MULTIPLY", t.map_range((up, "Z"), 0.62, 0.90), 0.85, label="Sand on Ledges")
    drifted = slow("Edge of the Drifts", (0.21, 0.21, 0.21), 6.0)
    ground = t.n("ShaderNodeAttribute", "Level of the Sand", attribute_type="OBJECT", attribute_name="sand_level")
    above = t.math("SUBTRACT", (xyz, "Z"), (ground, "Fac"), label="Above the Sand")
    reach = t.n("ShaderNodeAttribute", "Height of the Dust", attribute_type="OBJECT", attribute_name="dust_reach")
    dust = t.math("MULTIPLY", t.map_range(above, (reach, "Fac"), 0.0), t.map_range(drifted, 0.3, 0.7, 0.10, 0.50), label="Dust")
    col = t.mix_color(dust, col, SAND, label="Dusty Foot")
    # it climbs higher here than there, and fills the hollows of the rock first
    level = t.math("ADD", t.math("MULTIPLY_ADD", drifted, -5.0, above), t.math("MULTIPLY", near, 0.7))
    foot = t.map_range(level, -1.1, -2.1, label="Sand at the Foot")
    col = t.mix_color(t.math("MAXIMUM", ledge, foot), col, SAND, label="Sand")
    bsdf = t.n("ShaderNodeBsdfPrincipled", "Stone")
    t.l(col, (bsdf, "Base Color"))
    bsdf.inputs["Roughness"].default_value = 0.88
    bsdf.inputs["Diffuse Roughness"].default_value = 0.8
    bsdf.inputs["Specular IOR Level"].default_value = 0.22
    t.l((bump, "Normal"), (bsdf, "Normal"))
    out = t.n("ShaderNodeOutputMaterial", "Output")
    t.l((bsdf, 0), (out, "Surface"))
    return mat


def stone(kind, index, name, col, mat, sand_level):
    src = CACHE / f"{kind}_{index}.npz"
    if not src.exists():
        raise SystemExit(f"{src} is missing: run simulate_rock.py and simulate_boulders.py first")
    d = np.load(src)
    co, quads = d["co"], d["quads"]
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(co))
    me.vertices.foreach_set("co", co.ravel())
    me.loops.add(quads.size)
    me.loops.foreach_set("vertex_index", quads.ravel())
    me.polygons.add(len(quads))
    me.polygons.foreach_set("loop_start", np.arange(len(quads), dtype=np.int32) * 4)
    me.polygons.foreach_set("use_smooth", np.ones(len(quads), bool))
    me.update(calc_edges=True)
    a = me.attributes.new("bed", "FLOAT", "POINT")
    a.data.foreach_set("value", d["bed"].astype(np.float32))
    a = me.color_attributes.new("AO", "BYTE_COLOR", "POINT")
    o = np.clip(d["open"], 0, 1)
    a.data.foreach_set("color", np.column_stack([o, o, o, np.ones_like(o)]).astype(np.float32).ravel())
    me.color_attributes.active_color_index = me.color_attributes.render_color_index = 0
    me.materials.append(mat)
    ob = bpy.data.objects.new(me.name, me)
    ob["sand_level"] = float(sand_level)
    ob["dust_reach"] = 9.0 if kind == "letter" else 1.2
    col.objects.link(ob)
    return ob


def scatter(stones, seed=11):
    """Where the fallen blocks lie: around the feet, the big ones close, none in
    the way of whoever walks through the gate. Metres of each stone, from its
    axis; the height above the sand follows from `sunk`."""
    r = np.random.default_rng(seed)
    out = []
    for ob in stones:
        letter = int(ob.name.split("_")[1])
        co = np.empty(len(ob.data.vertices) * 3, np.float32)
        no = np.empty(len(ob.data.vertices) * 3, np.float32)
        ob.data.vertices.foreach_get("co", co)
        ob.data.vertices.foreach_get("normal", no)
        co, no = co.reshape(-1, 3), no.reshape(-1, 3)
        level = CAP * BURIED
        foot = np.nonzero((np.abs(co[:, 2] - level - 1.5) < 2.0) & (np.hypot(no[:, 0], no[:, 1]) > 0.8))[0]
        if not len(foot):
            continue
        gate = letter == GATE
        inside = np.sort(co[foot, 0])
        gap = int(np.argmax(np.diff(inside)))
        middle = 0.5 * (inside[gap] + inside[gap + 1])
        placed = []
        tries = 0
        while len(placed) < (96 if gate else 20) and tries < 4000:
            tries += 1
            size = min(0.10 * (1 - r.random()) ** -0.8, 1.35) if gate else min(0.32 * (1 - r.random()) ** -0.7, 1.35)
            big = [b for b in placed if b[2] > 1.8 * size]
            if big and r.random() < 0.6:            # splinters stay around the block they come from
                u, v, w = big[r.integers(len(big))]
                a, away = r.uniform(0, 2 * np.pi), 2.3 * w + 1.2 * size + r.exponential(0.5 + 1.1 * w)
                x, y = u + away * np.cos(a), v + away * np.sin(a)
            else:
                q = r.choice(foot)
                away = 1.6 * size + r.exponential(1.2 + 3.4 * (1.4 - size))
                n = no[q, :2] / np.hypot(*no[q, :2])
                x, y = co[q, :2] + n * away + r.normal(size=2) * 0.8
            if gate and abs(x - middle) < 8.0 and size > 0.35:
                continue
            if any(np.hypot(x - u, y - v) < 1.7 * (size + w) for u, v, w in placed):
                continue
            placed.append((x, y, size))
            out.append(dict(letter=letter, block=int(r.integers(0, BLOCKS)), at=[round(float(x), 2), round(float(y), 2)], size=round(float(size), 3),
                            turn=round(float(r.uniform(0, 2 * np.pi)), 3), lean=[round(float(v), 3) for v in r.normal(size=2) * 0.20], sunk=round(float(r.uniform(0.22, 0.5)), 2),
                            bed=round(float(r.uniform(-18, 30)), 1)))
    return out


def fallen(blocks, places, stones, col):
    """The scattered blocks around the stones, as linked copies."""
    out = []
    at = {int(s.name.split("_")[1]): s for s in stones}
    for k, p in enumerate(places):
        src = blocks[p["block"]]
        ob = bpy.data.objects.new(f"Fallen_{k:03d}", src.data)
        ob.scale = (p["size"],) * 3
        ob.rotation_euler = (*p["lean"], p["turn"])
        high = 0.5 * src.dimensions.z * (1 - 2 * p["sunk"])
        ob.location = (p["at"][0], p["at"][1], CAP * BURIED + high * p["size"])
        ob.parent = at[p["letter"]]
        ob["sand_level"], ob["dust_reach"] = -high, 1.2
        col.objects.link(ob)
        out.append(ob)
    return out


def build(only=None):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    col = bpy.data.collections.new("OCRANE_Letters")
    scene.collection.children.link(col)
    lo, hi = strips()
    mat = sandstone_material(lo, hi)
    stones = [stone("letter", i, f"Letter_{i}_{WORD[i]}", col, mat, CAP * BURIED) for i in range(len(WORD)) if only is None or i in only]
    blocks = [stone("boulder", i, f"Boulder_{i}", col, mat, -0.6) for i in range(BLOCKS)]
    places = scatter(stones)
    copies = fallen(blocks, places, stones, col)
    for ob in blocks:
        ob.hide_render = True
    print(f"{len(places)} fallen blocks", flush=True)
    for ob in stones:
        print(f"{ob.name}: {len(ob.data.polygons) * 2} triangles, {ob.dimensions.x:.0f} x {ob.dimensions.y:.0f} x {ob.dimensions.z:.0f} m", flush=True)
    return scene, stones, blocks, places, copies, (lo, hi)


# ------------------------------------------------------------------ export ---
def export(stones, blocks, places, span, out):
    """Everything the site needs, before compression (production/web/optimize_letters.mjs)."""
    import shutil
    out.mkdir(parents=True, exist_ok=True)
    for ob in stones + blocks:
        a = ob.data.attributes
        b = np.empty(len(ob.data.vertices), np.float32)
        a["bed"].data.foreach_get("value", b)
        a.new("_bed", "FLOAT", "POINT").data.foreach_set("value", np.clip(b, *span))         # the roots go deeper than the strips
    bpy.ops.object.select_all(action="DESELECT")
    for ob in stones + blocks:
        ob.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(out / "letters_raw.glb"), use_selection=True, export_format="GLB", export_materials="NONE",
                              export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_normals=True, export_texcoords=False,
                              export_yup=True, export_attributes=True, export_apply=False)
    for ob in stones + blocks:
        ob.data.attributes.remove(ob.data.attributes["_bed"])
    (out / "letters.json").write_text(json.dumps(dict(word=WORD, cap_height_m=CAP, beds=dict(from_m=span[0], to_m=span[1]),
                                              fallen=[[p["letter"], p["block"], *p["at"], p["size"], p["turn"], *p["lean"], p["sunk"], p["bed"]] for p in places])))
    for name in ("strata.png", "beds.png"):
        shutil.copy2(SKIN / name, out / name)
    # share of the sky each stone leaves to the sand around it, one under the other
    from PIL import Image
    around = np.concatenate([np.load(CACHE / f"letter_{i}.npz")["ground"] for i in range(len(WORD))])
    Image.fromarray((around * 255 + 0.5).astype(np.uint8), "L").save(out / "around.webp", quality=92, method=6)
    print("EXPORTED", out / "letters_raw.glb", round((out / "letters_raw.glb").stat().st_size / 1e6, 1), "MB", flush=True)


# ----------------------------------------------------------------- reviews ---
LIGHTS = {      # sun azimuth (0: behind the reader), height, strength, colour; sky strength and colour
    "matin": (-62, 22, 4.2, (1.0, 0.84, 0.64), 0.55, (0.66, 0.68, 0.74)),
    "midi": (-25, 68, 5.0, (1.0, 0.95, 0.88), 0.60, (0.62, 0.68, 0.78)),
    "contre-jour": (163, 11, 5.0, (1.0, 0.74, 0.48), 0.75, (0.84, 0.72, 0.60)),
    "voile de sable": (40, 40, 1.0, (1.0, 0.86, 0.70), 1.30, (0.80, 0.68, 0.54)),
    "soir": (38, 7, 4.6, (1.0, 0.62, 0.34), 0.42, (0.62, 0.60, 0.68)),
}


def studio(scene):
    ground = bpy.data.meshes.new("review_ground")
    z = CAP * BURIED
    ground.from_pydata([(-4000, -4000, z), (4000, -4000, z), (4000, 4000, z), (-4000, 4000, z)], [], [(0, 1, 2, 3)])
    g = bpy.data.objects.new("review_ground", ground)
    m = bpy.data.materials.new("review_sand")
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = SAND
    b.inputs["Roughness"].default_value = 1.0
    ground.materials.append(m)
    sun = bpy.data.objects.new("review_sun", bpy.data.lights.new("review_sun", "SUN"))
    sun.data.angle = math.radians(0.6)
    cam = bpy.data.objects.new("review_camera", bpy.data.cameras.new("review_camera"))
    cam.data.clip_end = 20000
    for o in (g, sun, cam):
        scene.collection.objects.link(o)
    scene.camera = cam
    scene.world = bpy.data.worlds.new("review_sky")
    scene.world.use_nodes = True
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 5
    return g, sun, cam


def light(scene, sun, name):
    az, el, power, colour, sky, tint = LIGHTS[name]
    sun.data.energy, sun.data.color = power, colour
    sun.rotation_euler = (math.radians(90 - el), 0, math.radians(az))
    bg = scene.world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (*tint, 1)
    bg.inputs[1].default_value = sky


def shoot(scene, cam, eye, at, lens, res, samples, path):
    cam.location = eye
    cam.data.lens = lens
    cam.rotation_euler = (Vector(at) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.cycles.samples = samples
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def reviews(scene, stones, blocks, copies, out, which):
    out.mkdir(parents=True, exist_ok=True)
    extra = studio(scene)
    _, sun, cam = extra
    gate = next((s for s in stones if s.name.startswith("Letter_3")), None)
    if "lights" in which and gate:
        for s in stones + copies:
            s.hide_render = s is not gate and s.parent is not gate
        for name in LIGHTS:
            light(scene, sun, name)
            shoot(scene, cam, (-96, -172, 24), (2, 0, 55), 46, (480, 600), 32, out / f"light_{name.replace(' ', '_')}.png")
    if "near" in which and gate:
        for s in stones + copies:
            s.hide_render = s is not gate and s.parent is not gate
        light(scene, sun, "matin")
        shoot(scene, cam, (-13, -27, 13.4), (24, 6, 29), 27, (1200, 800), 48, out / "stone_near.png")
    if "blocks" in which:
        for s in stones + copies:
            s.hide_render = True
        light(scene, sun, "matin")
        for k, s in enumerate(blocks):
            s.hide_render = False
            s.location = ((k - 2.5) * 6.6, 0, CAP * BURIED - min(c[2] for c in s.bound_box) - 0.15)     # laid on the sand
        shoot(scene, cam, (0, -40, 18), (0, 0, 9.6), 38, (1680, 420), 48, out / "stone_blocks.png")
        for s in blocks:
            s.hide_render = True
            s.location = (0, 0, 0)
    if "row" in which:
        x = 0.0
        for s in copies:
            s.hide_render = False
        for s in stones:
            s.hide_render = False
            w = 123.0 * ADVANCE[int(s.name.split("_")[1])]
            s.location.x = x + 0.5 * w
            x += w
        for s in stones:
            s.location.x -= 0.5 * x
        light(scene, sun, "matin")
        shoot(scene, cam, (0, -900, 30), (0, 0, 50), 37, (1920, 400), 32, out / "stone_row.png")
        for s in stones:
            s.location.x = 0
    for o in extra:
        bpy.data.objects.remove(o)


def lighten(scene, stones):
    """Same stones, fewer triangles, side by side: what the repository keeps."""
    x = 0.0
    for ob in stones:
        d = ob.modifiers.new("Repository Budget", "DECIMATE")
        d.ratio = min(1.0, KEEP[int(ob.name.split("_")[1])] / (2 * len(ob.data.polygons)))
    dg = bpy.context.evaluated_depsgraph_get()
    for ob in stones:
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
        old = ob.data
        ob.modifiers.clear()
        ob.data = me
        name = old.name
        bpy.data.meshes.remove(old)
        me.name = name
        w = ob.dimensions.x
        ob.location.x = x + 0.5 * w
        x += w + 9
    for ob in stones:
        ob.location.x -= 0.5 * (x - 9)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--export", default="")
    ap.add_argument("--renders", default="")
    ap.add_argument("--which", nargs="*", default=["lights", "near", "blocks", "row"])
    ap.add_argument("--only", type=int, nargs="*")
    ap.add_argument("--no-save", action="store_true")
    a = ap.parse_args()
    scene, stones, blocks, places, copies, span = build(a.only)
    if a.export:
        export(stones, blocks, places, span, Path(a.export))
    if a.renders:
        reviews(scene, stones, blocks, copies, Path(a.renders), a.which)
    if not a.no_save and a.only is None:
        lighten(scene, stones)
        for k, ob in enumerate(blocks):         # the six shapes, set aside in front of the word
            ob.location = ((k - 2.5) * 9, -70, CAP * BURIED)
        for img in bpy.data.images:
            if img.filepath:
                img.filepath = bpy.path.relpath(img.filepath, start=str(ROOT / "scenes"))
        path = ROOT / "scenes" / "ocrane_letters.blend"
        bpy.ops.wm.save_as_mainfile(filepath=str(path), compress=True)
        print("SAVED", path, round(path.stat().st_size / 1e6, 1), "MB", flush=True)


if __name__ == "__main__":
    main()
