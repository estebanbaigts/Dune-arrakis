"""What the sandworm is made of: a hide like old slate, polished by the sand on its ridges and full of sand in its hollows;
raw flesh between the plates and down the throat; teeth of milky crystal. Read from the marks of worm_body, at rest: nothing slides on the skin when it moves."""
from __future__ import annotations

import bpy

from bl_nodes import Tree

SAND = (0.60, 0.43, 0.26, 1.0)


def _material(name):
    old = bpy.data.materials.get(name)
    if old:
        bpy.data.materials.remove(old)
    mat = bpy.data.materials.new(name)
    if not mat.node_tree:
        mat.use_nodes = True
    mat.node_tree.nodes.clear()
    return mat, Tree(mat.node_tree)


def _noise(t, at, scale, detail=6.0, rough=0.55, label=None):
    n = t.n("ShaderNodeTexNoise", label)
    n.inputs["Scale"].default_value, n.inputs["Detail"].default_value, n.inputs["Roughness"].default_value = scale, detail, rough
    t.l(at, (n, "Vector"))
    return n.outputs[0]


def hide(sand=1.0):
    mat, t = _material("MAT_Worm_Hide")
    rest = t.vmath("MULTIPLY", t.n("ShaderNodeAttribute", "Rest", attribute_name="rest").outputs["Vector"], (2.4, 2.4, 2.4), label="Size Of The Pattern")
    hollow, flesh, tone = (t.n("ShaderNodeAttribute", k, attribute_name=k).outputs["Fac"] for k in ("hollow", "flesh", "tone"))
    deep = t.n("ShaderNodeAttribute", "deep", attribute_name="deep").outputs["Fac"]
    along = t.vmath("MULTIPLY", rest, (0.55, 0.55, 1.0), label="Creased Across")
    blotch, score, fine = _noise(t, rest, 0.11, 7, label="Blotches"), _noise(t, along, 1.3, 9, 0.62, "Creases"), _noise(t, rest, 2.2, 10, 0.62, "Grain")
    # slate: dark varnish, ochre where it is worn through, iron stains
    shade = t.math("ADD", t.math("MULTIPLY", tone, 0.6), t.math("ADD", t.math("MULTIPLY", blotch, 0.55), t.math("MULTIPLY", t.math("SUBTRACT", score, 0.5), 0.45)), label="Shade")
    slate = t.mix_color(t.map_range(shade, 0.30, 0.95), (0.058, 0.043, 0.032, 1), (0.235, 0.172, 0.115, 1), label="Slate")
    slate = t.mix_color(t.math("MULTIPLY", t.map_range(_noise(t, rest, 0.31, 6), 0.55, 0.72), 0.35), slate, (0.17, 0.085, 0.043, 1), label="Iron")
    slate = t.mix_color(t.math("MULTIPLY", t.map_range(hollow, 0.25, 0.95), 0.88), slate, (0.016, 0.010, 0.0075, 1), label="Crevice")
    # flesh: dull red brown, veined, darker in its folds and as it goes down
    raw = t.mix_color(t.map_range(blotch, 0.35, 0.65), (0.155, 0.058, 0.036, 1), (0.078, 0.030, 0.023, 1), label="Raw")
    vein = t.map_range(t.math("ABSOLUTE", t.math("SUBTRACT", _noise(t, rest, 0.75, 5, 0.6, "Veins"), 0.5)), 0.0, 0.035, 1.0, 0.0)
    raw = t.mix_color(t.math("MULTIPLY", vein, 0.45), raw, (0.045, 0.012, 0.012, 1))
    raw = t.mix_color(t.math("MULTIPLY", hollow, 0.8), raw, (0.016, 0.0060, 0.0055, 1))
    raw = t.mix_color(t.math("MULTIPLY", deep, 0.7), raw, (0.022, 0.0080, 0.0060, 1))
    col = t.mix_color(t.map_range(flesh, 0.25, 0.75), slate, raw, label="Hide")
    # sand: lies on what looks up, stays in hollows, never on the undersides
    geo = t.n("ShaderNodeNewGeometry", "Geometry")
    up = t.n("ShaderNodeSeparateXYZ", "Up")
    t.l((geo, "Normal"), (up, 0))
    lies = t.math("ADD", t.math("ADD", up.outputs["Z"], t.math("MULTIPLY", hollow, 0.45)), t.math("ADD", t.math("MULTIPLY", t.math("SUBTRACT", fine, 0.5), 0.9), t.math("MULTIPLY", t.math("SUBTRACT", blotch, 0.5), 1.1)))
    dust = t.math("MULTIPLY", t.map_range(lies, 0.25, 0.98), 0.95 * sand, label="Sand Lying")
    film = t.math("MULTIPLY", t.map_range(t.math("ADD", up.outputs["Z"], blotch), -0.2, 1.5), 0.50 * sand, label="Dust Film")
    outside = t.math("SUBTRACT", 1.0, t.math("MULTIPLY", flesh, 0.7))
    dust = t.math("MULTIPLY", t.math("MAXIMUM", dust, film), outside, label="Sand")
    col = t.mix_color(dust, col, SAND, label="Colour")
    warp = t.n("ShaderNodeTexNoise", "Warp")
    warp.inputs["Scale"].default_value, warp.inputs["Detail"].default_value = 3.0, 5.0
    t.l(rest, (warp, "Vector"))
    bump = t.n("ShaderNodeBump", "Fine Relief")
    bump.inputs["Distance"].default_value, bump.inputs["Strength"].default_value = 0.55, 0.8
    relief = t.math("ADD", t.math("MULTIPLY", score, 0.20), t.math("MULTIPLY", fine, 0.60))
    for size, deep_ in ((9.0, 0.16), (31.0, 0.06)):                               # cracks too fine for the mesh: 50 cm, 15 cm
        c = t.n("ShaderNodeTexVoronoi", "Cracks %g" % size, feature="DISTANCE_TO_EDGE")
        c.inputs["Scale"].default_value = size
        t.l(t.vmath("ADD", rest, t.vmath("MULTIPLY", (warp, 1), (0.16, 0.16, 0.16))), (c, "Vector"))
        relief = t.math("SUBTRACT", relief, t.math("MULTIPLY", t.map_range((c, "Distance"), 0.0, 0.09, 1.0, 0.0), deep_))
    t.l(relief, (bump, "Height"))
    b = t.n("ShaderNodeBsdfPrincipled", "Hide BSDF")
    t.l(col, (b, "Base Color"))
    t.l(t.mix_float(dust, t.mix_float(t.map_range(flesh, 0.25, 0.75), t.map_range(fine, 0.3, 0.7, 0.72, 0.94), 0.42), 0.95), (b, "Roughness"))
    b.inputs["Specular IOR Level"].default_value = 0.25
    t.l((bump, 0), (b, "Normal"))
    # far down, the furnace the novel speaks of: embers behind the folds
    b.inputs["Emission Color"].default_value = (1.0, 0.20, 0.035, 1)
    t.l(t.math("MULTIPLY", t.math("MULTIPLY", t.math("POWER", deep, 5.0), t.map_range(hollow, 0.30, 0.80)), 0.55, label="Embers"), (b, "Emission Strength"))
    t.l((b, 0), (t.n("ShaderNodeOutputMaterial", "Output"), "Surface"))
    return mat


def crystal():
    """Teeth: milky quartz, amber at the root, chipped into scallops like a knapped flint, with cracks and veils inside."""
    mat, t = _material("MAT_Worm_Crystal")
    up, own = (t.n("ShaderNodeAttribute", k, attribute_name=k).outputs["Fac"] for k in ("up", "own"))
    rest = t.n("ShaderNodeAttribute", "Rest", attribute_name="rest").outputs["Vector"]
    long = t.vmath("MULTIPLY", rest, (1.0, 1.0, 0.45), label="Drawn Out")
    flaw = _noise(t, long, 2.6, 6, 0.6, "Veils")
    chips = t.n("ShaderNodeTexVoronoi", "Knapped", feature="SMOOTH_F1")
    chips.inputs["Scale"].default_value, chips.inputs["Smoothness"].default_value, chips.inputs["Detail"].default_value = 1.15, 0.05, 1.0
    t.l(long, (chips, "Vector"))
    crack = t.n("ShaderNodeTexVoronoi", "Cracks Inside", feature="DISTANCE_TO_EDGE")
    crack.inputs["Scale"].default_value = 1.1
    t.l(t.vmath("ADD", long, t.vmath("MULTIPLY", (t.n("ShaderNodeTexNoise", "Warp"), 1), (0.5, 0.5, 0.5))), (crack, "Vector"))
    veins = t.math("MULTIPLY", t.map_range((crack, "Distance"), 0.0, 0.016, 1.0, 0.0), t.map_range(_noise(t, long, 0.8, 4, label="Here And There"), 0.52, 0.66))
    at = t.math("ADD", up, t.math("ADD", t.math("MULTIPLY", t.math("SUBTRACT", flaw, 0.5), 0.55), t.math("MULTIPLY", t.math("SUBTRACT", own, 0.5), 0.30)))
    col = t.mix_color(t.map_range(at, 0.02, 0.50), (0.15, 0.058, 0.022, 1), (0.60, 0.42, 0.25, 1), label="Amber Root")
    col = t.mix_color(t.map_range(at, 0.35, 0.95), col, (0.80, 0.71, 0.57, 1), label="Milky Blade")
    col = t.mix_color(t.math("MULTIPLY", veins, 0.75), col, (0.16, 0.070, 0.028, 1), label="Stained Cracks")
    bump = t.n("ShaderNodeBump", "Knapping")
    bump.inputs["Distance"].default_value, bump.inputs["Strength"].default_value = 1.6, 0.45
    t.l(t.math("SUBTRACT", (chips, "Distance"), t.math("MULTIPLY", veins, 0.12)), (bump, "Height"))
    b = t.n("ShaderNodeBsdfPrincipled", "Crystal BSDF")
    t.l(col, (b, "Base Color"))
    t.l(t.map_range(flaw, 0.35, 0.75, 0.05, 0.24), (b, "Roughness"))
    b.inputs["IOR"].default_value = 1.55
    t.l(t.math("MULTIPLY", t.map_range(at, 0.05, 0.80, 0.15, 0.82), 1.0), (b, "Transmission Weight"))
    b.inputs["Subsurface Weight"].default_value, b.inputs["Subsurface Scale"].default_value = 0.25, 7.0
    b.inputs["Subsurface Radius"].default_value = (1.0, 0.62, 0.34)
    t.l((bump, 0), (b, "Normal"))
    t.l((b, 0), (t.n("ShaderNodeOutputMaterial", "Output"), "Surface"))
    return mat
