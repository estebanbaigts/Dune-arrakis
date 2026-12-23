"""Sand materials for Arrakis (Cycles / EEVEE, Principled BSDF based).

build_erg_sand()      the terrain material: reads the erg masks and relief maps
                      produced by generate_dunes.py and layers, from far to near:
                      macro colour zones, crest / trough / slip-face response,
                      reg and spice deposits, megaripples, wind ripples (only
                      on gentle stoss slopes), grain-flow streaks (only on slip
                      faces) and grain-scale micro relief.
build_library()       the seven named sand materials of the brief, as
                      parameter sets of one shared node group (NG_SandSurface),
                      so they stay consistent and can be baked to PBR maps.

Colours are linear albedo. Real desert sand sits around 0.3-0.45 albedo:
keeping it there is what stops the sand from glowing like plastic.
"""
from __future__ import annotations

import json
from pathlib import Path

import bpy

from bl_nodes import Tree, socket

ROOT = Path(__file__).resolve().parents[2]
TEX = ROOT / "textures" / "terrain"
MEGA = 38.0             # the same tile, on ripples a stride long

PALETTE = {
    # very fine, well-sorted aeolian sand: pale, peach-ivory, little contrast
    "ivory": (0.67, 0.51, 0.34),
    "beige": (0.58, 0.385, 0.215),
    "ochre": (0.51, 0.29, 0.13),
    "copper": (0.38, 0.18, 0.075),
    "brown": (0.21, 0.12, 0.07),
    "compact": (0.33, 0.215, 0.13),
    "spice": (0.30, 0.085, 0.02),
}

# The seven materials of the library: one node group, seven parameter sets
LIBRARY = {
    "Sand_Fine": dict(color_a="beige", color_b="ivory", ripple=0.35, ripple_len=0.11, grain=0.35,
                      rough=0.92, sheen=0.25, streaks=0.0, mottling=0.25),
    "Sand_WindSculpted": dict(color_a="beige", color_b="ochre", ripple=1.0, ripple_len=0.14, grain=0.3,
                              rough=0.93, sheen=0.22, streaks=0.0, mottling=0.35),
    "Sand_Compact": dict(color_a="compact", color_b="copper", ripple=0.08, ripple_len=0.2, grain=0.9,
                         rough=0.8, sheen=0.12, streaks=0.0, mottling=0.6),
    "Sand_DuneCrest": dict(color_a="ivory", color_b="beige", ripple=0.15, ripple_len=0.1, grain=0.25,
                           rough=0.9, sheen=0.35, streaks=0.8, mottling=0.15),
    "Sand_DarkShadow": dict(color_a="copper", color_b="brown", ripple=0.6, ripple_len=0.15, grain=0.5,
                            rough=0.95, sheen=0.15, streaks=0.0, mottling=0.4),
    "Sand_SpiceInfused": dict(color_a="spice", color_b="ochre", ripple=0.4, ripple_len=0.13, grain=0.6,
                              rough=0.85, sheen=0.3, streaks=0.0, mottling=0.7),
    "Sand_StormSurface": dict(color_a="ochre", color_b="beige", ripple=0.0, ripple_len=0.2, grain=0.45,
                              rough=0.96, sheen=0.4, streaks=1.0, mottling=0.5),
}


def _rgba(c):
    return (*c, 1.0)


def _image(name, colorspace="Non-Color"):
    path = TEX / f"{name}.png"
    img = bpy.data.images.get(name)
    if img is None:
        img = bpy.data.images.load(str(path), check_existing=True)
        img.name = name
    img.colorspace_settings.name = colorspace
    return img


# --------------------------------------------------------- shared micro surface
def build_sand_surface_group():
    """NG_SandSurface: ripples, streaks, grain -> colour modulation, normal, roughness.

    Inputs are physical: ripple wavelength in metres, masks in 0..1. The same
    group is used by the erg material and by the 7 library materials, and is
    what gets baked to tileable textures for the web.
    """
    name = "NG_SandSurface"
    if name in bpy.data.node_groups:
        return bpy.data.node_groups[name]
    ng = bpy.data.node_groups.new(name, "ShaderNodeTree")
    socket(ng, "Position", "INPUT", "NodeSocketVector")
    socket(ng, "Ripple Mask", "INPUT", "NodeSocketFloat", 1.0, 0.0, 2.0)
    socket(ng, "Ripple Wavelength", "INPUT", "NodeSocketFloat", 0.13, 0.01, 2.0)
    socket(ng, "Streak Mask", "INPUT", "NodeSocketFloat", 0.0, 0.0, 1.0)
    socket(ng, "Grain", "INPUT", "NodeSocketFloat", 0.4, 0.0, 1.0)
    socket(ng, "Megaripple", "INPUT", "NodeSocketFloat", 0.5, 0.0, 2.0)
    socket(ng, "Normal", "INPUT", "NodeSocketVector")
    # 0 where the relief is real geometry (adaptive displacement), else 1
    socket(ng, "Bump Scale", "INPUT", "NodeSocketFloat", 1.0, 0.0, 1.0)
    socket(ng, "Height", "OUTPUT", "NodeSocketFloat")
    socket(ng, "Ripple Crest", "OUTPUT", "NodeSocketFloat")
    socket(ng, "Speckle", "OUTPUT", "NodeSocketFloat")
    socket(ng, "Normal", "OUTPUT", "NodeSocketVector")
    t = Tree(ng)
    gin = t.n("NodeGroupInput", "In", loc=(-1400, 0))
    gout = t.n("NodeGroupOutput", "Out", loc=(1400, 0))

    # wind ripples: a tile where grains really hopped and crept downwind
    # (simulate_ripples.py). It is laid in patches that never line up: from one
    # patch to the next it is shifted, and the highest crest wins, as where two
    # trains of ripples meet
    meta = json.loads((TEX / "ripples_height.json").read_text())
    slow = t.n("ShaderNodeTexNoise", "Wind Turns", noise_dimensions="3D")
    slow.inputs["Scale"].default_value = 0.022
    slow.inputs["Detail"].default_value = 1.0
    t.l((gin, "Position"), (slow, "Vector"))
    bend = t.vmath("MULTIPLY", t.vmath("SUBTRACT", slow.outputs["Color"], (0.5, 0.5, 0.5)), (9.0, 3.0, 0.0), label="Bend")
    warped = t.vmath("ADD", gin.outputs["Position"], bend, label="Bent Position")
    patch = t.n("ShaderNodeTexNoise", "Patches", noise_dimensions="3D")
    patch.inputs["Scale"].default_value = 0.13
    patch.inputs["Detail"].default_value = 1.0
    t.l((gin, "Position"), (patch, "Vector"))

    def tile(size, many, label):
        """Height of the simulated tile (0..1); `size`: metres across."""
        at = t.n("ShaderNodeVectorMath", f"{label} Tile", operation="SCALE")
        t.l(warped, at.inputs[0])
        t._feed(at.inputs["Scale"], t.math("DIVIDE", 1.0, size))
        pick = t.math("MULTIPLY", (patch, "Factor"), many, label=f"{label} Pick")
        first = t.math("FLOOR", pick)
        f = t.math("SUBTRACT", pick, first, label=f"{label} Between")
        heights = []
        for k in range(2):
            hop = t.n("ShaderNodeVectorMath", f"{label} Hop {k}", operation="SCALE")
            hop.inputs[0].default_value = (0.754877666, 0.569840291, 0.0)
            t.l(t.math("ADD", first, float(k)), hop.inputs["Scale"])
            im = t.n("ShaderNodeTexImage", f"{label} {k}", interpolation="Cubic", extension="REPEAT")
            im.image = _image("ripples_height")
            t.l(t.vmath("ADD", (at, 0), (hop, 0)), (im, "Vector"))
            heights.append(im.outputs["Color"])
        higher = t.math("MULTIPLY", t.math("MULTIPLY", f, t.math("SUBTRACT", 1.0, f)), t.math("MULTIPLY", t.math("SUBTRACT", heights[1], heights[0]), 0.9))
        return t.mix_float(t.map_range(t.math("ADD", f, higher), 0.52, 0.88), heights[0], heights[1], label=f"{label} Height")

    longer = t.math("DIVIDE", gin.outputs["Ripple Wavelength"], meta["wavelength_m"], label="Ripple Scale")
    ripple = tile(t.math("MULTIPLY", longer, meta["tile_m"]), 26.0, "Ripples")
    ripple_h = t.math("MULTIPLY", ripple, gin.outputs["Ripple Mask"], label="Ripple Height")
    ripple_m = t.math("MULTIPLY", longer, meta["range_m"], label="Ripple Metres")      # a ripple keeps its proportions

    # megaripples: the same wind on ripples a stride long, here and there, over
    # the broad undulations of the sand sheet
    mega = t.n("ShaderNodeTexNoise", "Megaripples", noise_dimensions="3D")
    mega.inputs["Scale"].default_value = 0.35
    mega.inputs["Detail"].default_value = 3.0
    mega.inputs["Roughness"].default_value = 0.45
    stretch = t.vmath("MULTIPLY", gin.outputs["Position"], (1.0, 0.45, 1.0), label="Mega Stretch")
    t.l(stretch, (mega, "Vector"))
    where = t.map_range(slow.outputs["Factor"], 0.42, 0.60, label="Mega Places")
    stride = t.math("MULTIPLY", t.math("MULTIPLY", tile(MEGA * meta["tile_m"], 5.0, "Mega"), where), MEGA * meta["range_m"] / 0.12)
    mega_h = t.math("MULTIPLY", t.math("ADD", stride, t.math("MULTIPLY", mega.outputs["Factor"], 0.6)), gin.outputs["Megaripple"])

    # grain-flow streaks on slip faces: constant down the dip, varying along strike
    streak = t.n("ShaderNodeTexNoise", "Grainflow", noise_dimensions="3D")
    streak.inputs["Scale"].default_value = 1.0
    streak.inputs["Detail"].default_value = 5.0
    streak.inputs["Roughness"].default_value = 0.6
    t.l(t.vmath("MULTIPLY", gin.outputs["Position"], (0.8, 9.0, 0.35), label="Streak Stretch"), (streak, "Vector"))
    streak_h = t.math("MULTIPLY", streak.outputs["Factor"], gin.outputs["Streak Mask"])

    # grains: very fine relief, mostly felt as roughness in close-ups
    grain = t.n("ShaderNodeTexNoise", "Grains", noise_dimensions="3D")
    grain.inputs["Scale"].default_value = 420.0
    grain.inputs["Detail"].default_value = 1.0
    t.l((gin, "Position"), (grain, "Vector"))
    grain_h = t.math("MULTIPLY", grain.outputs["Factor"], gin.outputs["Grain"])

    # bump stack, each at its physical amplitude (metres)
    b1 = t.n("ShaderNodeBump", "Bump Megaripples")
    t.l((gin, "Bump Scale"), (b1, "Strength"))
    b1.inputs["Distance"].default_value = 0.12
    t.l(mega_h, (b1, "Height"))
    t.l((gin, "Normal"), (b1, "Normal"))
    b2 = t.n("ShaderNodeBump", "Bump Streaks")
    t.l((gin, "Bump Scale"), (b2, "Strength"))
    b2.inputs["Distance"].default_value = 0.025
    t.l(streak_h, (b2, "Height"))
    t.l((b1, "Normal"), (b2, "Normal"))
    b3 = t.n("ShaderNodeBump", "Bump Ripples")
    t.l((gin, "Bump Scale"), (b3, "Strength"))
    t.l(ripple_m, (b3, "Distance"))
    t.l(ripple_h, (b3, "Height"))
    t.l((b2, "Normal"), (b3, "Normal"))
    b4 = t.n("ShaderNodeBump", "Bump Grains")
    b4.inputs["Strength"].default_value = 1.0
    b4.inputs["Distance"].default_value = 0.0003
    t.l(grain_h, (b4, "Height"))
    t.l((b3, "Normal"), (b4, "Normal"))

    # physical height (metres), same amplitudes as the bump stack: drives the
    # true displacement of close-up geometry
    height = t.math("ADD",
                    t.math("ADD", t.math("MULTIPLY", ripple_h, ripple_m), t.math("MULTIPLY", mega_h, 0.12)),
                    t.math("ADD", t.math("MULTIPLY", streak_h, 0.025), t.math("MULTIPLY", grain_h, 0.0003)),
                    label="Physical Height")
    t.l(height, (gout, "Height"))
    t.l(ripple_h, (gout, "Ripple Crest"))
    # mineral speckle: a few dark lithic grains and bright quartz among the ochre
    vor = t.n("ShaderNodeTexVoronoi", "Grain Cells", voronoi_dimensions="3D", feature="F1")
    vor.inputs["Scale"].default_value = 900.0
    vor.inputs["Randomness"].default_value = 1.0
    t.l((gin, "Position"), (vor, "Vector"))
    sep = t.n("ShaderNodeSeparateColor", "Grain Colour")
    t.l((vor, "Color"), (sep, 0))
    t.l(sep.outputs[0], (gout, "Speckle"))
    t.l((b4, "Normal"), (gout, "Normal"))
    return ng


def _speckle(t, col, speckle):
    """~6 % dark lithic grains, ~10 % pale quartz grains; averages out with distance."""
    dark = t.map_range(speckle, 0.06, 0.0, 0.0, 1.0, interp="LINEAR")
    light = t.map_range(speckle, 0.88, 1.0, 0.0, 1.0, interp="LINEAR")
    col = t.mix_color(t.math("MULTIPLY", dark, 0.3), col, _rgba(PALETTE["brown"]))
    return t.mix_color(t.math("MULTIPLY", light, 0.25), col, (0.80, 0.72, 0.60, 1.0))


# ---------------------------------------------------------------- erg material
def build_erg_sand():
    name = "MAT_ErgSand"
    mat = bpy.data.materials.get(name)
    if mat is not None:
        return mat
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    t = Tree(nt)
    surf = build_sand_surface_group()

    geo = t.n("ShaderNodeNewGeometry", "Geometry", loc=(-2200, 0))
    uv = t.n("ShaderNodeAttribute", "Erg UV", attribute_name="UVMap", attribute_type="GEOMETRY", loc=(-2200, -400))
    masks = t.n("ShaderNodeTexImage", "Erg Masks", interpolation="Cubic", extension="EXTEND", loc=(-1900, -400))
    masks.image = _image("erg_hero_masks")
    t.l((uv, "Vector"), (masks, "Vector"))
    relief = t.n("ShaderNodeTexImage", "Erg Relief", interpolation="Cubic", extension="EXTEND", loc=(-1900, -700))
    relief.image = _image("erg_hero_relief")
    t.l((uv, "Vector"), (relief, "Vector"))
    msep = t.n("ShaderNodeSeparateColor", "Masks RGB")
    t.l((masks, "Color"), (msep, 0))
    rsep = t.n("ShaderNodeSeparateColor", "Relief RGB")
    t.l((relief, "Color"), (rsep, 0))
    bare = t.mix_float(0.0, msep.outputs[1], msep.outputs[1], label="Bare Reg")
    spice = msep.outputs[2]
    crest = rsep.outputs[0]       # convexity at 6-20 m
    trough = rsep.outputs[1]      # concavity / sheltered hollows
    slip = rsep.outputs[2]        # lee slip faces (steep, facing downwind)

    nz = t.n("ShaderNodeSeparateXYZ", "Normal XYZ")
    t.l((geo, "Normal"), (nz, 0))
    gentle = t.map_range(nz.outputs["Z"], 0.90, 0.985, 0.0, 1.0, label="Gentle Slope")
    steep = t.map_range(nz.outputs["Z"], 0.93, 0.84, 0.0, 1.0, label="Steep Slope")

    # ---- micro surface
    ripple_mask = t.math("MULTIPLY", gentle, t.math("SUBTRACT", 1.0, t.math("MULTIPLY", bare, 0.85)), label="Ripple Mask")
    streak_mask = t.math("MAXIMUM", t.math("MULTIPLY", steep, 0.9), t.math("MULTIPLY", slip, 0.6), label="Streak Mask")
    g = t.n("ShaderNodeGroup", "Sand Surface", loc=(-600, -900))
    g.node_tree = surf
    t.l((geo, "Position"), (g, "Position"))
    t.l(ripple_mask, (g, "Ripple Mask"))
    t.l(streak_mask, (g, "Streak Mask"))
    t.l((geo, "Normal"), (g, "Normal"))
    displaced = t.n("ShaderNodeAttribute", "Is Displaced", attribute_name="sand_displaced", attribute_type="OBJECT")
    t.l(t.math("SUBTRACT", 1.0, (displaced, "Fac")), (g, "Bump Scale"))
    # fine sand: short, low ripples (8-9 cm) and an almost invisible grain
    g.inputs["Ripple Wavelength"].default_value = 0.085
    g.inputs["Grain"].default_value = 0.25
    # megaripples are made of the coarse grains the wind leaves behind: on flat
    # ground between the dunes, never on a crest, or its edge ends up torn
    flat = t.math("MULTIPLY", t.map_range(nz.outputs["Z"], 0.950, 0.990), t.math("SUBTRACT", 1.0, t.math("MAXIMUM", crest, slip)), label="Flat Ground")
    t.l(t.math("MULTIPLY", flat, 0.6), (g, "Megaripple"))

    # ---- colour
    macro = t.n("ShaderNodeTexNoise", "Macro Colour", noise_dimensions="3D")
    macro.inputs["Scale"].default_value = 0.0016
    macro.inputs["Detail"].default_value = 5.0
    macro.inputs["Roughness"].default_value = 0.55
    t.l((geo, "Position"), (macro, "Vector"))
    meso = t.n("ShaderNodeTexNoise", "Meso Colour", noise_dimensions="3D")
    meso.inputs["Scale"].default_value = 0.03
    meso.inputs["Detail"].default_value = 6.0
    t.l((geo, "Position"), (meso, "Vector"))

    col = t.mix_color(t.map_range(macro.outputs["Factor"], 0.35, 0.65), _rgba(PALETTE["beige"]), _rgba(PALETTE["ochre"]), label="Beige-Ochre")
    col = t.mix_color(t.math("MULTIPLY", t.map_range(meso.outputs["Factor"], 0.4, 0.7), 0.35), col, _rgba(PALETTE["copper"]), label="Copper Patches")
    col = t.mix_color(t.math("MULTIPLY", crest, 0.75), col, _rgba(PALETTE["ivory"]), label="Crest Ivory")
    col = t.mix_color(t.math("MULTIPLY", slip, 0.3), col, _rgba(PALETTE["ivory"]), label="Slip Face Sorting")
    col = t.mix_color(t.math("MULTIPLY", trough, 0.55), col, _rgba(PALETTE["copper"]), label="Trough Lag")
    col = t.mix_color(t.math("MULTIPLY", bare, 0.85), col, _rgba(PALETTE["compact"]), label="Reg")
    col = t.mix_color(t.math("MULTIPLY", spice, 0.92), col, _rgba(PALETTE["spice"]), label="Spice")
    # coarse grains gather on ripple crests: they read slightly darker
    rip_dark = t.math("SUBTRACT", 1.0, t.math("MULTIPLY", g.outputs["Ripple Crest"], 0.10))
    col = t.mix_color(1.0, col, t.n("ShaderNodeCombineColor", "Ripple Shade").outputs[0], blend="MULTIPLY", label="Ripple Darkening")
    shade = t.nodes["Ripple Shade"]
    t.l(rip_dark, shade.inputs[0])
    t.l(rip_dark, shade.inputs[1])
    t.l(rip_dark, shade.inputs[2])

    col = _speckle(t, col, g.outputs["Speckle"])
    rough = t.math("ADD", 0.9, t.math("MULTIPLY", t.math("SUBTRACT", meso.outputs["Factor"], 0.5), 0.08))
    rough = t.mix_float(t.math("MULTIPLY", bare, 0.8), rough, 0.78, label="Roughness")

    col = _opposition(t, col, geo)
    bsdf = t.n("ShaderNodeBsdfPrincipled", "Sand BSDF", loc=(900, 0))
    t.l(col, (bsdf, "Base Color"))
    t.l(rough, (bsdf, "Roughness"))
    t.l((g, "Normal"), (bsdf, "Normal"))
    # a bed of grains is a rough diffuser: energy-preserving Oren-Nayar (EON),
    # flatter than Lambert, brighter towards the light at grazing angles
    bsdf.inputs["Diffuse Roughness"].default_value = 1.0
    # seen at a grazing angle the grains hide one another: no mirror survives,
    # or a low sun draws a wet-looking streak across the desert
    openness = _openness(t, geo)
    t.l(t.math("MULTIPLY", openness, 0.32), bsdf.inputs["Specular IOR Level"])
    # the spice is oily: its grains do not carry the pale velvet of dry sand, which would hide its colour from low down
    t.l(t.math("MULTIPLY", t.math("SUBTRACT", 1.0, t.math("MULTIPLY", spice, 0.85)), 0.25), bsdf.inputs["Sheen Weight"])
    bsdf.inputs["Sheen Roughness"].default_value = 0.45
    bsdf.inputs["Sheen Tint"].default_value = (1.0, 0.86, 0.66, 1.0)
    shader = _glints(t, (bsdf, 0), geo, g, openness)
    out = t.n("ShaderNodeOutputMaterial", "Output", loc=(1500, 0))
    t.l(shader, (out, "Surface"))
    # true relief for close-ups: displacement where the object is diced
    # (adaptive subdivision on the near chunks), bump everywhere else
    disp = t.n("ShaderNodeDisplacement", "Sand Displacement", loc=(1200, -300))
    disp.inputs["Midlevel"].default_value = 0.0
    disp.inputs["Scale"].default_value = 1.0
    calm = t.n("ShaderNodeAttribute", "Relief Already In The Mesh", attribute_name="sand_calm", attribute_type="GEOMETRY")
    t.l(t.math("MULTIPLY", (g, "Height"), t.math("SUBTRACT", 1.0, (calm, "Fac"))), (disp, "Height"))
    t.l((disp, 0), (out, "Displacement"))
    # true displacement only: chunks that are not subdivided move by a few
    # millimetres (invisible) and keep the explicit bump stack for their detail
    mat.displacement_method = "DISPLACEMENT"
    return mat


def _sun_dir_node(t):
    """Sun direction (towards the sun, world space); set by the lighting presets."""
    node = t.nodes.get("Sun Direction")
    if node is None:
        node = t.n("ShaderNodeCombineXYZ", "Sun Direction", loc=(-2200, 400))
        node.inputs[0].default_value, node.inputs[1].default_value, node.inputs[2].default_value = 0.0, -0.6, 0.8
    return node


def _opposition(t, col, geo):
    """Opposition effect (hot spot): with the sun behind the viewer the grains
    hide their own shadows and the sand brightens sharply. Two-lobe fit of the
    Hapke shadow-hiding term: a narrow peak (~5 deg) over a broad shoulder."""
    dot = t.n("ShaderNodeVectorMath", "View Sun Dot", operation="DOT_PRODUCT")
    t.l((geo, "Incoming"), dot.inputs[0])
    t.l((_sun_dir_node(t), 0), dot.inputs[1])
    phase = t.math("SQRT", t.math("MAXIMUM", t.math("MULTIPLY", t.math("SUBTRACT", 1.0, dot.outputs["Value"]), 2.0), 0.0),
                   label="Phase Angle")          # radians, small-angle form
    narrow = t.math("EXPONENT", t.math("DIVIDE", phase, -0.09))
    broad = t.math("EXPONENT", t.math("DIVIDE", phase, -0.5))
    boost = t.math("ADD", 1.0, t.math("ADD", t.math("MULTIPLY", narrow, 0.45), t.math("MULTIPLY", broad, 0.12)),
                   label="Opposition Boost")
    gain = t.n("ShaderNodeCombineColor", "Opposition Gain")
    for i in range(3):
        t.l(boost, gain.inputs[i])
    return t.mix_color(1.0, col, (gain, 0), blend="MULTIPLY", label="Opposition Effect")


def _openness(t, geo):
    """0 when the bed is seen edge-on, 1 when seen from above (mutual masking of the grains)."""
    facing = t.math("ABSOLUTE", t.vmath("DOT_PRODUCT", (geo, "Incoming"), (geo, "Normal")), label="Facing")
    return t.map_range(facing, 0.06, 0.50, label="Grain Openness")


def _glints(t, base_shader, geo, g, openness=1.0):
    """Sparse quartz and mica facets: ~2 % of the grains act as tiny mirrors
    tilted at random. Resolved only in close-ups; they average out further."""
    vor = t.n("ShaderNodeTexVoronoi", "Glint Cells", voronoi_dimensions="3D", feature="F1")
    vor.inputs["Scale"].default_value = 1400.0
    vor.inputs["Randomness"].default_value = 1.0
    t.l((geo, "Position"), (vor, "Vector"))
    sep = t.n("ShaderNodeSeparateColor", "Glint Random")
    t.l((vor, "Color"), (sep, 0))
    pick = t.map_range(sep.outputs[0], 0.979, 0.985, 0.0, 1.0, label="Glint Pick")
    tilt = t.vmath("SUBTRACT", (vor, "Color"), (0.5, 0.5, 0.5), label="Glint Tilt")
    facet = t.n("ShaderNodeVectorMath", "Glint Normal", operation="NORMALIZE")
    t.l(t.vmath("ADD", (g, "Normal"), t.vmath("SCALE", tilt, None, label="Glint Tilt Scaled")), facet.inputs[0])
    t.nodes["Glint Tilt Scaled"].inputs["Scale"].default_value = 1.4
    mirror = t.n("ShaderNodeBsdfGlossy", "Quartz Facet")
    mirror.inputs["Roughness"].default_value = 0.08
    mirror.inputs["Color"].default_value = (1.0, 0.96, 0.9, 1.0)
    t.l((facet, 0), (mirror, "Normal"))
    mix = t.n("ShaderNodeMixShader", "Glints")
    t.l(t.math("MULTIPLY", t.math("MULTIPLY", pick, 0.7), openness), mix.inputs[0])
    t.l(base_shader, mix.inputs[1])
    t.l((mirror, 0), mix.inputs[2])
    return (mix, 0)


# ------------------------------------------------------------ material library
def build_library_material(name, p):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    t = Tree(nt)
    surf = build_sand_surface_group()
    tc = t.n("ShaderNodeTexCoord", "Coords", loc=(-1600, 0))
    geo = t.n("ShaderNodeNewGeometry", "Geometry", loc=(-1600, -300))
    g = t.n("ShaderNodeGroup", "Sand Surface", loc=(-800, -400))
    g.node_tree = surf
    t.l((tc, "Object"), (g, "Position"))
    t.l((geo, "Normal"), (g, "Normal"))
    g.inputs["Ripple Mask"].default_value = p["ripple"]
    g.inputs["Ripple Wavelength"].default_value = p["ripple_len"]
    g.inputs["Streak Mask"].default_value = p["streaks"]
    g.inputs["Grain"].default_value = p["grain"]
    g.inputs["Megaripple"].default_value = 0.3
    mot = t.n("ShaderNodeTexNoise", "Mottling", noise_dimensions="3D")
    mot.inputs["Scale"].default_value = 1.6
    mot.inputs["Detail"].default_value = 6.0
    t.l((tc, "Object"), (mot, "Vector"))
    fac = t.math("MULTIPLY", t.map_range(mot.outputs["Factor"], 0.35, 0.65), p["mottling"])
    col = t.mix_color(fac, _rgba(PALETTE[p["color_a"]]), _rgba(PALETTE[p["color_b"]]))
    rip_dark = t.math("SUBTRACT", 1.0, t.math("MULTIPLY", g.outputs["Ripple Crest"], 0.1))
    shade = t.n("ShaderNodeCombineColor", "Ripple Shade")
    for i in range(3):
        t.l(rip_dark, shade.inputs[i])
    col = t.mix_color(1.0, col, shade.outputs[0], blend="MULTIPLY")
    col = _speckle(t, col, g.outputs["Speckle"])
    bsdf = t.n("ShaderNodeBsdfPrincipled", "Sand BSDF", loc=(600, 0))
    t.l(col, (bsdf, "Base Color"))
    bsdf.inputs["Roughness"].default_value = p["rough"]
    t.l((g, "Normal"), (bsdf, "Normal"))
    bsdf.inputs["Specular IOR Level"].default_value = 0.32
    bsdf.inputs["Sheen Weight"].default_value = p["sheen"]
    bsdf.inputs["Sheen Roughness"].default_value = 0.45
    bsdf.inputs["Sheen Tint"].default_value = (1.0, 0.86, 0.66, 1.0)
    out = t.n("ShaderNodeOutputMaterial", "Output", loc=(900, 0))
    t.l((bsdf, 0), (out, "Surface"))
    mat["arrakis_library"] = True
    return mat


def build_library():
    return {name: build_library_material(name, p) for name, p in LIBRARY.items()}
