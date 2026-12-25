"""Matters of the Fremen: woven cloth, waxed hide, rubber, brushed dark metal, old bronze, skin, eyes of the spice, hair. All of it has lived in the sand.
The meshes tell each material where it is on the figure at rest ("rest", metres), how far the border is ("edge", metres) and a tone of their own ("tone")."""
from __future__ import annotations

import bpy

import thopter_shader as TS
from bl_nodes import Tree, socket

SAND = (0.56, 0.37, 0.205)
add = lambda t, *k: k[0] if len(k) == 1 else t.math("ADD", k[0], add(t, *k[1:]))
mul = lambda t, *k: k[0] if len(k) == 1 else t.math("MULTIPLY", k[0], mul(t, *k[1:]))
shade = lambda c, k: tuple(min(q * k, 1.0) for q in c) + (1,)


def wear():
    """What the desert did to them, the same for every matter."""
    name = "NG_Fremen_Wear"
    if name in bpy.data.node_groups:
        return bpy.data.node_groups[name]
    g = bpy.data.node_groups.new(name, "ShaderNodeTree")
    for k in ("Edge", "Tone", "Cloud", "Fleck", "Grain", "Dust", "Ridge", "Nook"):
        socket(g, k, "OUTPUT", "NodeSocketFloat")
    socket(g, "Rest", "OUTPUT", "NodeSocketVector")
    socket(g, "Sand", "INPUT", "NodeSocketFloat", 0.5, 0.0, 2.0)
    t = Tree(g)
    i, o = t.n("NodeGroupInput"), t.n("NodeGroupOutput")
    att = {k: t.n("ShaderNodeAttribute", f"Mesh: {k}", attribute_name=k) for k in ("edge", "tone", "rest", "lap")}
    fac = lambda k: att[k].outputs["Fac"] if "Fac" in att[k].outputs else att[k].outputs["Factor"]
    rest = att["rest"].outputs["Vector"]
    at = t.n("ShaderNodeSeparateXYZ")
    t.l(rest, (at, 0))
    up = t.n("ShaderNodeSeparateXYZ")
    t.l((t.n("ShaderNodeNewGeometry"), "Normal"), (up, 0))

    def noise(label, scale, detail=4.0, rough=0.55):
        n = t.n("ShaderNodeTexNoise", label)
        t.l(rest, (n, "Vector"))
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value, n.inputs["Roughness"].default_value = scale, detail, rough
        return n.outputs[0]
    cloud, fleck, grain = noise("Broad Patches", 5.0), noise("Flecks", 46.0, 6.0, 0.62), noise("Grain", 620.0, 3.0, 0.6)
    ao = t.n("ShaderNodeAmbientOcclusion", "Folds", samples=3, only_local=False)
    ao.inputs["Distance"].default_value = 0.022
    nook = t.map_range(ao.outputs["AO"], 0.30, 0.85, 1.0, 0.0, label="Fold")
    curve = t.n("ShaderNodeNewGeometry").outputs["Pointiness"]
    ridge = t.map_range(curve, 0.505, 0.56, label="Ridge")
    low = mul(t, t.map_range(add(t, at.outputs["Z"], mul(t, t.math("SUBTRACT", cloud, 0.5), 0.55), mul(t, t.math("SUBTRACT", fleck, 0.5), 0.30)), 0.03, 0.40, 1.0, 0.0), 0.72)
    top = mul(t, t.map_range(up.outputs["Z"], 0.25, 0.98), t.map_range(add(t, cloud, mul(t, fleck, 0.6)), 0.55, 1.0, 0.10, 0.80))
    fold = mul(t, nook, t.map_range(fleck, 0.32, 0.62, 0.25, 0.80))
    dust = t.math("MULTIPLY", t.math("MAXIMUM", low, t.math("MAXIMUM", top, fold)), (i, "Sand"), clamp=True, label="Dust")
    for k, v in dict(Edge=fac("edge"), Tone=fac("tone"), Cloud=cloud, Fleck=fleck, Grain=grain, Dust=dust, Ridge=ridge, Nook=nook, Rest=rest).items():
        t.l(v, (o, k))
    return g


def _wear(t, sand):
    n = t.n("ShaderNodeGroup", "Wear", node_tree=wear())
    n.inputs["Sand"].default_value = sand
    return n.outputs


def _finish(t, W, color, rough, metal=0.0, height=None, **more):
    d = W["Dust"]
    sand = t.mix_color(W["Grain"], shade(SAND, 0.72), shade(SAND, 1.20), label="Sand")
    b = t.n("ShaderNodeBsdfPrincipled", "Surface")
    t.l(t.mix_color(d, color, sand, label="Dusted"), (b, "Base Color"))
    t._feed(b.inputs["Metallic"], t.math("MULTIPLY", t.math("SUBTRACT", 1.0, d), metal))
    t._feed(b.inputs["Roughness"], t.mix_float(d, rough, 0.95))
    for k, v in more.items():
        t._feed(b.inputs[k.replace("_", " ")], v)
    if height is not None:
        k = t.n("ShaderNodeBump", "Relief")
        k.inputs["Distance"].default_value = 1.0
        t.l(height, (k, "Height"))
        t.l((k, "Normal"), (b, "Normal"))
    out = t.n("ShaderNodeOutputMaterial", "Output")
    t.l((b, 0), (out, 0))
    return b, out


def _weave(t, W, size, rough=0.3, flat=False):
    """Threads over and under. On a body the three axes share the cloth; a flat sheet has its own map. Gives 0..1."""
    k = 3.14159 / size

    def cloth(a, b):
        wob = mul(t, t.math("SUBTRACT", W["Fleck"], 0.5), 5.0)
        x, y = t.math("SINE", add(t, mul(t, a, k), wob)), t.math("SINE", add(t, mul(t, b, k), wob))
        warp, weft = t.math("ABSOLUTE", x), t.math("ABSOLUTE", y)
        over = t.map_range(mul(t, x, y), -0.25, 0.25)
        return t.mix_float(over, warp, weft)
    if flat:
        s = t.n("ShaderNodeSeparateXYZ")
        t.l((t.n("ShaderNodeUVMap", "Cut of the Cloth"), 0), (s, 0))
        return cloth(s.outputs[0], s.outputs[1])
    s, n = t.n("ShaderNodeSeparateXYZ"), t.n("ShaderNodeSeparateXYZ")
    t.l(W["Rest"], (s, 0))
    t.l((t.n("ShaderNodeAttribute", "Mesh: way", attribute_name="way"), "Vector"), (n, 0))
    x, y, z = s.outputs
    a = [t.math("POWER", t.math("ABSOLUTE", q), 6.0) for q in n.outputs]
    whole = add(t, *a, 1e-4)
    return t.math("DIVIDE", add(t, mul(t, cloth(y, z), a[0]), mul(t, cloth(x, z), a[1]), mul(t, cloth(x, y), a[2])), whole, label="Weave")


def cloth(name, color, size=0.0011, sand=0.55, rough=0.86, sheen=0.30, flat=False, thin=0.0, deep=0.00016, faded=1.35, fray=0.0):
    mat, t = TS._new(name)
    W = _wear(t, sand)
    w = _weave(t, W, size, flat=flat)
    c = t.mix_color(t.map_range(W["Cloud"], 0.32, 0.68), shade(color, 0.78), shade(color, 1.14), label="Uneven Dye")
    c = t.mix_color(mul(t, W["Tone"], 0.35), c, shade(color, 0.60), label="Tone of the Piece")
    c = t.mix_color(mul(t, W["Ridge"], 0.55), c, shade(tuple(0.75 * q + 0.10 * s for q, s in zip(color, (1, 0.85, 0.65))), faded), label="Faded on the Folds")
    c = t.mix_color(t.map_range(W["Edge"], 0.0, 0.010, 0.45, 0.0), c, shade(color, 0.42), label="Dirty Hem")
    c = t.mix_color(t.map_range(w, 0.05, 0.65, 0.75, 0.0), c, shade(color, 0.32), label="Between the Threads")
    h = add(t, mul(t, w, deep), mul(t, W["Fleck"], 0.0010), mul(t, W["Cloud"], 0.0030))
    if flat:                                                                     # a sewn hem
        h = add(t, h, mul(t, t.map_range(W["Edge"], 0.013, 0.016, 1.0, 0.0), 0.0008))
    b, out = _finish(t, W, c, rough, height=h, Sheen_Weight=sheen, Sheen_Roughness=0.45, Specular_IOR_Level=0.18)
    if thin:                                                                     # the sun glows through
        tr, mix = t.n("ShaderNodeBsdfTranslucent", "Sun through the Cloth"), t.n("ShaderNodeMixShader")
        t.l(t.mix_color(0.5, c, shade(color, 1.8)), (tr, 0))
        mix.inputs[0].default_value = thin
        t.l((b, 0), mix.inputs[1])
        t.l((tr, 0), mix.inputs[2])
        last = mix
        if fray:
            clear, cut = t.n("ShaderNodeBsdfTransparent"), t.n("ShaderNodeMixShader", "Worn through at the Border")
            t.l(t.math("LESS_THAN", W["Edge"], mul(t, t.map_range(add(t, W["Cloud"], mul(t, W["Fleck"], 0.45)), 0.62, 0.95), fray)), cut.inputs[0])
            t.l((mix, 0), cut.inputs[1])
            t.l((clear, 0), cut.inputs[2])
            last = cut
        t.l((last, 0), (out, 0))
    return mat


def hide(name, color, rough=0.52, sand=0.45, grain=1.0, worn=1.8):
    """Waxed skin or rubbered cloth: fine cells, creases, pale where it rubs."""
    mat, t = TS._new(name)
    W = _wear(t, sand)
    v = t.n("ShaderNodeTexVoronoi", "Grain of the Skin", feature="DISTANCE_TO_EDGE")
    t.l(W["Rest"], (v, "Vector"))
    v.inputs["Scale"].default_value = 520.0
    cell = t.map_range((v, "Distance"), 0.0, 0.16)
    c = t.mix_color(t.map_range(add(t, mul(t, W["Cloud"], 0.7), mul(t, W["Fleck"], 0.3)), 0.35, 0.65), shade(color, 0.70), shade(color, 1.20))
    c = t.mix_color(mul(t, W["Tone"], 0.30), c, shade(color, 0.55))
    c = t.mix_color(t.math("MULTIPLY", W["Ridge"], t.map_range(W["Fleck"], 0.35, 0.6, 0.3, 0.9)), c, shade(tuple(0.8 * q + 0.03 for q in color), worn), label="Rubbed")
    c = t.mix_color(t.map_range(W["Edge"], 0.0, 0.0035, 0.6, 0.0), c, shade(color, 0.35), label="Cut Edge")
    r = t.map_range(W["Fleck"], 0.3, 0.7, rough - 0.10, rough + 0.14)
    h = add(t, mul(t, cell, 0.00007 * grain), mul(t, W["Fleck"], 0.0012 * grain), mul(t, W["Grain"], 0.00005))
    _finish(t, W, c, r, height=h, Specular_IOR_Level=0.45)
    return mat


def metal(name, color, rough=0.32, brushed=1.0, patina=None, sand=0.40, bright=2.4):
    """Brushed, oiled, scratched; bare on the edges."""
    mat, t = TS._new(name)
    W = _wear(t, sand)
    n = t.n("ShaderNodeTexNoise", "Brushed")
    t.l(t.vmath("MULTIPLY", W["Rest"], (2600.0, 2600.0, 60.0)), (n, "Vector"))
    n.inputs["Scale"].default_value, n.inputs["Detail"].default_value = 1.0, 3.0
    line = n.outputs[0]
    c = t.mix_color(line, shade(color, 0.72), shade(color, 1.35))
    c = t.mix_color(mul(t, W["Tone"], 0.30), c, shade(color, 0.60))
    if patina:
        c = t.mix_color(t.math("MULTIPLY", t.map_range(add(t, W["Cloud"], mul(t, W["Fleck"], 0.8)), 0.72, 1.02), 0.85), c, (*patina, 1), label="Patina")
    bare = t.math("MULTIPLY", t.map_range(add(t, W["Edge"], mul(t, W["Fleck"], 0.0028)), 0.0012, 0.0024, 1.0, 0.0), 0.8, label="Bare Edge")
    c = t.mix_color(bare, c, shade(tuple(0.6 * q + 0.10 for q in color), bright))
    r = add(t, t.map_range(W["Fleck"], 0.3, 0.7, rough - 0.08, rough + 0.16), mul(t, t.math("SUBTRACT", line, 0.5), 0.22))
    _finish(t, W, c, r, 1.0, add(t, mul(t, line, 0.000018 * brushed), mul(t, W["Fleck"], 0.0003)), Anisotropic=0.4)
    return mat


def skin(name, color, blood=1.0, age=0.0):
    mat, t = TS._new(name)
    W = _wear(t, 0.13)
    pores = t.n("ShaderNodeTexVoronoi", "Pores", feature="F1")
    t.l(W["Rest"], (pores, "Vector"))
    pores.inputs["Scale"].default_value = 780.0
    pore = t.map_range((pores, "Distance"), 0.0, 0.42)
    lines = t.n("ShaderNodeTexVoronoi", "Fine Lines", feature="DISTANCE_TO_EDGE")
    t.l(t.vmath("MULTIPLY", W["Rest"], (95.0, 95.0, 300.0)), (lines, "Vector"))
    lines.inputs["Scale"].default_value = 1.0
    line = t.map_range((lines, "Distance"), 0.0, 0.09)
    spot = lambda k: t.n("ShaderNodeAttribute", f"Mesh: {k}", attribute_name=k)
    fac = lambda n: n.outputs["Fac"] if "Fac" in n.outputs else n.outputs["Factor"]
    red, shut = fac(spot("red")), fac(spot("shut"))
    c = t.mix_color(t.map_range(W["Cloud"], 0.3, 0.7), shade(color, 0.86), shade(color, 1.10))
    c = t.mix_color(t.map_range(W["Fleck"], 0.54, 0.74, 0.0, 0.45), c, shade((color[0] * 0.72, color[1] * 0.58, color[2] * 0.50), 1), label="Freckles of the Sun")
    c = t.mix_color(mul(t, red, 0.34 * blood), c, shade((color[0] * 0.92, color[1] * 0.50, color[2] * 0.42), 1), label="Blood")
    c = t.mix_color(mul(t, shut, 0.65), c, shade((color[0] * 0.40, color[1] * 0.27, color[2] * 0.22), 1), label="Rims")
    h = add(t, mul(t, pore, 0.00005), mul(t, line, 0.00001 + 0.00017 * age), mul(t, W["Fleck"], 0.0004 + 0.0008 * age))
    b, _ = _finish(t, W, c, t.map_range(W["Fleck"], 0.3, 0.7, 0.40, 0.56), height=h, Subsurface_Weight=0.85, Subsurface_Scale=0.0016, Specular_IOR_Level=0.42)
    b.inputs["Subsurface Radius"].default_value = (1.0, 0.44, 0.27)
    return mat


def eye(name="MAT_Fremen_Eye"):
    """Blue within blue: no white is left. "heat": angle from the gaze."""
    mat, t = TS._new(name)
    a = t.n("ShaderNodeAttribute", "Mesh: heat", attribute_name="heat")
    ang = a.outputs["Fac"] if "Fac" in a.outputs else a.outputs["Factor"]
    r = t.n("ShaderNodeAttribute", "Mesh: rest", attribute_name="rest")
    n = t.n("ShaderNodeTexNoise", "Fibres")
    t.l((r, "Vector"), (n, "Vector"))
    n.inputs["Scale"].default_value, n.inputs["Detail"].default_value = 900.0, 4.0
    white = t.mix_color(t.map_range(n.outputs[0], 0.35, 0.65), (0.030, 0.066, 0.165, 1), (0.060, 0.120, 0.250, 1), label="What was White")
    iris = t.mix_color(t.map_range(n.outputs[0], 0.35, 0.7), (0.008, 0.050, 0.230, 1), (0.035, 0.190, 0.560, 1), label="Iris")
    iris = t.mix_color(t.map_range(ang, 0.36, 0.43), iris, (0.004, 0.012, 0.050, 1), label="Ring")
    c = t.mix_color(t.map_range(ang, 0.41, 0.47), iris, white)
    c = t.mix_color(t.map_range(ang, 0.155, 0.185, 1.0, 0.0), c, (0.001, 0.001, 0.002, 1), label="Pupil")
    b = t.n("ShaderNodeBsdfPrincipled", "Wet")
    t.l(c, (b, "Base Color"))
    b.inputs["Roughness"].default_value, b.inputs["Coat Weight"].default_value, b.inputs["Coat Roughness"].default_value = 0.35, 1.0, 0.03
    t.l((b, 0), (t.n("ShaderNodeOutputMaterial"), 0))
    return mat


def hair(name, melanin, red=0.5):
    mat, t = TS._new(name)
    b = t.n("ShaderNodeBsdfHairPrincipled", "Hair", parametrization="MELANIN")
    b.inputs["Melanin"].default_value, b.inputs["Melanin Redness"].default_value = melanin, red
    b.inputs["Random Color"].default_value, b.inputs["Roughness"].default_value = 0.35, 0.34
    t.l((b, 0), (t.n("ShaderNodeOutputMaterial"), 0))
    return mat


def crystal(name="MAT_Fremen_Crystal"):
    mat, t = TS._new(name)
    b = t.n("ShaderNodeBsdfPrincipled", "Tooth of the Worm")
    b.inputs["Base Color"].default_value, b.inputs["Roughness"].default_value = (0.72, 0.56, 0.36, 1), 0.16
    b.inputs["Transmission Weight"].default_value, b.inputs["IOR"].default_value = 0.65, 1.52
    t.l((b, 0), (t.n("ShaderNodeOutputMaterial"), 0))
    return mat


CLOAKS = dict(sentinel=(0.350, 0.238, 0.140), bearer=(0.170, 0.066, 0.036), elder=(0.150, 0.132, 0.112))
SKINS = dict(sentinel=(0.360, 0.238, 0.176), bearer=(0.275, 0.182, 0.136), elder=(0.340, 0.222, 0.163))


def materials(who):
    """matter used by the pieces -> material."""
    F = "MAT_Fremen_"
    dye = dict(sentinel=1.0, bearer=0.88, elder=1.12)[who]
    q = lambda c: tuple(dye * k for k in c)
    out = dict(quilt=cloth(F + "Quilt_" + who, q((0.092, 0.067, 0.045)), 0.0010, 0.42, 0.78, 0.22), hide=hide(F + "Hide_" + who, q((0.118, 0.070, 0.038)), 0.50),
               cap=cloth(F + "Cap_" + who, q((0.130, 0.090, 0.056)), 0.0012, 0.25, 0.85, 0.30), skin=skin(F + "Skin_" + who, SKINS[who], 1.0, 1.0 if who == "elder" else 0.15),
               cloak=cloth(F + "Cloak_" + who, CLOAKS[who], 0.0016, 0.62, 0.92, 0.35, True, 0.22, 0.00030, fray=0.006),
               panel=cloth(F + "Panel_" + who, tuple(0.55 * k for k in CLOAKS[who]), 0.0014, 0.55, 0.92, 0.35, True, 0.10, 0.00026, fray=0.014),
               strap=hide(F + "Strap", (0.165, 0.112, 0.064), 0.62), bladder=hide(F + "Bladder", (0.200, 0.092, 0.032), 0.34, 0.40, 0.6), wrap=cloth(F + "Wrap", (0.330, 0.250, 0.165), 0.0014, 0.70, 0.92, 0.35),
               rubber=hide(F + "Rubber", (0.026, 0.023, 0.020), 0.50, 0.45, 0.6, 2.2), mask=hide(F + "Mask", (0.030, 0.026, 0.022), 0.44, 0.35, 0.7, 2.4), sole=hide(F + "Sole", (0.040, 0.030, 0.022), 0.72, 1.1),
               glove=hide(F + "Glove", (0.060, 0.040, 0.026), 0.56, 0.5), boot=hide(F + "Boot", (0.090, 0.056, 0.032), 0.60, 0.8), thread=cloth(F + "Thread", (0.300, 0.210, 0.120), 0.0006, 0.35, 0.80, 0.2, deep=0.00005),
               steel=metal(F + "Steel", (0.165, 0.145, 0.125), 0.34), metal=metal(F + "Gunmetal", (0.062, 0.054, 0.047), 0.38), bronze=metal(F + "Bronze", (0.330, 0.190, 0.085), 0.36, patina=(0.075, 0.060, 0.040)),
               brass=metal(F + "Brass", (0.480, 0.310, 0.130), 0.33, patina=(0.120, 0.080, 0.040)), wood=hide(F + "Wood", (0.105, 0.062, 0.034), 0.60, 0.25, 0.5), crystal=crystal(), eye=eye(),
               brow=hair(F + "Hair", 0.92, 0.45), beard=hair(F + "Beard", 0.05, 0.20))
    return out
