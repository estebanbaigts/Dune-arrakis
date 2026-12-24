"""Materials of the ornithopter: brushed sheet metal, dark forged frames, bronze, gauze wings, amber glass.

Every material reads the same weather: marks written on the mesh by lib/parts.py (`edge`: metres
to the border of the sheet, `tone`: a random number per sheet, `heat`, `rest`: position on the
craft at rest) and the direction of the surface. Paint chips along the edges, sand scours what
faces the wind and settles on what faces the sky.

A scene that holds the number `thopter_dust` (0..1) shows a craft that stood in the desert for days.
"""
from __future__ import annotations

import bpy

from bl_nodes import Tree, socket

SAND = (0.52, 0.335, 0.175)
# the machine the materials are made for: its weather, the heights between which the sand it kicks up lies on it, how many metres one of its units is
CRAFT = dict(name="NG_Thopter_Weather", low=(-3.55, -1.2), size=1.0)
GUN, SMOKED, OILED, BURNT, WORN = (0.128, 0.110, 0.092), (0.082, 0.069, 0.057), (0.170, 0.142, 0.112), (0.150, 0.102, 0.066), (0.270, 0.232, 0.188)
LIVERY = {
    # brushed plates of gunmetal: smoked, oiled, burnt by the heat, a few of them worn down to the steel
    "military": dict(tones=((0.0, GUN), (0.34, SMOKED), (0.54, OILED), (0.76, BURNT), (0.90, WORN)), plates=((0.0, SMOKED), (0.45, (0.060, 0.050, 0.041)), (0.75, GUN)), dark=(0.040, 0.032, 0.025), rust=(0.255, 0.062, 0.024), mark=(0.560, 0.475, 0.355), bare=(0.60, 0.50, 0.39)),
    "ivory": dict(shell=(0.640, 0.545, 0.420), shell_metal=0.0, shell_rough=0.40, dark=(0.055, 0.041, 0.030), rust=(0.270, 0.066, 0.024), mark=(0.040, 0.030, 0.022), bare=(0.47, 0.37, 0.27)),
    "bronze": dict(shell=(0.150, 0.092, 0.052), shell_metal=0.55, shell_rough=0.40, dark=(0.038, 0.029, 0.022), rust=(0.330, 0.082, 0.028), mark=(0.600, 0.500, 0.370), bare=(0.66, 0.44, 0.24)),
}


def _new(name):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.node_tree.nodes.clear()
    return mat, Tree(mat.node_tree)


def weather():
    """The group every material reads."""
    name = CRAFT["name"]
    g = bpy.data.node_groups.get(name)
    if g:
        return g
    g = bpy.data.node_groups.new(name, "ShaderNodeTree")
    for k in ("Edge", "Tone", "Heat", "Up", "Front", "Cloud", "Fleck", "Grain", "Streak", "Wind", "Dust", "Lying"):
        socket(g, k, "OUTPUT", "NodeSocketFloat")
    socket(g, "Rest", "OUTPUT", "NodeSocketVector")
    socket(g, "Sand", "INPUT", "NodeSocketFloat", 0.5, 0.0, 2.0)
    t = Tree(g)
    i, o = t.n("NodeGroupInput"), t.n("NodeGroupOutput")
    att = {k: t.n("ShaderNodeAttribute", f"Mesh: {k}", attribute_name=k) for k in ("edge", "tone", "heat", "rest")}
    rest = att["rest"].outputs["Vector"]
    edge = att["edge"].outputs["Fac"] if "Fac" in att["edge"].outputs else att["edge"].outputs["Factor"]
    fac = lambda k: att[k].outputs["Fac"] if "Fac" in att[k].outputs else att[k].outputs["Factor"]
    geo = t.n("ShaderNodeNewGeometry")
    turn = t.n("ShaderNodeVectorTransform", "Normal of the Craft", vector_type="NORMAL", convert_from="WORLD", convert_to="OBJECT")
    t.l((geo, "Normal"), (turn, 0))
    sep = t.n("ShaderNodeSeparateXYZ")
    t.l((turn, 0), (sep, 0))
    up, front = sep.outputs["Z"], t.math("MULTIPLY", sep.outputs["Y"], -1.0)

    def noise(label, scale, detail=4.0, rough=0.55, stretch=None):
        v = rest if stretch is None else t.vmath("MULTIPLY", rest, stretch)
        n = t.n("ShaderNodeTexNoise", label)
        t.l(v, (n, "Vector"))
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value, n.inputs["Roughness"].default_value = scale, detail, rough
        return n.outputs[0]

    cloud = noise("Broad Patches", 1.15, 4.0)
    fleck = noise("Flecks", 15.0, 6.0, 0.62)
    grain = noise("Grain", 150.0, 3.0, 0.6)
    streak = noise("Runs of Oil and Rain", 1.0, 4.0, 0.6, (15.0, 15.0, 1.5))
    wind = noise("Scoured by the Wind", 1.0, 3.0, 0.6, (52.0, 2.4, 52.0))
    z = t.n("ShaderNodeSeparateXYZ")
    t.l(rest, (z, 0))
    flow = noise("Drawn out by the Flight", 1.0, 6.0, 0.64, (8.5, 0.75, 8.5))
    laid = t.math("ADD", t.math("MULTIPLY", cloud, 0.45), t.math("ADD", t.math("MULTIPLY", flow, 0.80), t.math("MULTIPLY", grain, 0.22)))
    top = t.math("MULTIPLY", t.map_range(up, 0.25, 0.97), t.map_range(laid, 0.66, 0.92, 0.06, 1.0), label="Lies on Top")
    seam = t.math("MULTIPLY", t.map_range(edge, 0.0, 0.045, 1.0, 0.0), t.map_range(fleck, 0.36, 0.66, 0.05, 0.55), label="Fills the Seams")
    low = t.math("MULTIPLY", t.map_range(z.outputs["Z"], *CRAFT["low"], 1.0, 0.0), t.map_range(fleck, 0.30, 0.62, 0.15, 0.85), label="Kicked up from the Ground")
    dust = t.math("MULTIPLY", t.math("MAXIMUM", top, t.math("MAXIMUM", seam, low)), (i, "Sand"), clamp=True, label="Dust")
    att["days"] = t.n("ShaderNodeAttribute", "Scene: thopter_dust", attribute_type="VIEW_LAYER", attribute_name="thopter_dust")
    film = t.math("MULTIPLY", t.map_range(up, -0.40, 0.85, 0.06, 0.80), t.map_range(t.math("ADD", cloud, t.math("MULTIPLY", fleck, 0.5)), 0.55, 0.95, 0.35, 1.0), label="Thin Film")
    slid = t.math("MULTIPLY", t.map_range(streak, 0.45, 0.68), t.map_range(up, -0.55, 0.35, 0.10, 0.75), label="Slid down the Flanks")
    lying = t.math("MULTIPLY", t.math("MAXIMUM", t.math("MAXIMUM", film, slid), t.math("MULTIPLY", seam, 1.6)), fac("days"), clamp=True, label="Days in the Desert")
    dust = t.math("MAXIMUM", dust, lying)
    for k, v in dict(Lying=lying, Edge=edge, Tone=fac("tone"), Heat=fac("heat"), Up=up, Front=front, Cloud=cloud, Fleck=fleck, Grain=grain, Streak=streak, Wind=wind, Dust=dust, Rest=rest).items():
        t.l(v, (o, k))
    return g


def _weather(t, sand):
    n = t.n("ShaderNodeGroup", "Weather", node_tree=weather())
    n.inputs["Sand"].default_value = sand
    return n.outputs


def _ramp(t, fac, stops, label=None):
    n = t.n("ShaderNodeValToRGB", label)
    e = n.color_ramp.elements
    while len(e) > 1:
        e.remove(e[-1])
    e[0].position, e[0].color = stops[0][0], (*stops[0][1], 1)
    for at, c in stops[1:]:
        e.new(at).color = (*c, 1)
    t.l(fac, (n, 0))
    return n.outputs[0]


def _finish(t, W, color, metal, rough, height=None, dust=True, **more):
    """Dust over everything, then the surface itself."""
    if "Nook" in W:                                                    # some machines know where their corners are
        color = t.mix_color(W["Nook"], color, (0.34, 0.25, 0.17, 1), blend="MULTIPLY", label="Grease in the Corners")
    if dust:
        d = W["Dust"]
        sand = W["Soil"] if "Soil" in W else t.mix_color(W["Fleck"], tuple(0.80 * c for c in SAND) + (1,), tuple(min(1.16 * c, 1) for c in SAND) + (1,), label="Sand")
        color = t.mix_color(d, color, sand, label="Dusted")
        metal = t.math("MULTIPLY", metal, t.math("SUBTRACT", 1.0, d))
        rough = t.mix_float(d, rough, 0.94)
    b = t.n("ShaderNodeBsdfPrincipled", "Surface")
    t.l(color, (b, "Base Color"))
    t._feed(b.inputs["Metallic"], metal)
    t._feed(b.inputs["Roughness"], rough)
    for k, v in more.items():
        t._feed(b.inputs[k.replace("_", " ")], v)
    if height is not None:
        k = t.n("ShaderNodeBump", "Relief")
        k.inputs["Distance"].default_value = CRAFT["size"]
        t.l(height, (k, "Height"))
        t.l((k, "Normal"), (b, "Normal"))
    o = t.n("ShaderNodeOutputMaterial")
    t.l((b, 0), (o, 0))
    return b, o


def coat(name, color, metal=0.0, rough=0.42, bare=(0.45, 0.36, 0.27), sand=0.60, worn=1.0, primer=(0.17, 0.066, 0.034), dents=1.0):
    """Paint over metal: tone of each sheet, runs, chips with their primer, scouring, dents."""
    mat, t = _new(name)
    W = _weather(t, sand)
    c = t.mix_color(W["Tone"], tuple(0.86 * k for k in color) + (1,), tuple(min(1.09 * k, 1) for k in color) + (1,), label="Tone of the Sheet")
    c = t.mix_color(t.map_range(W["Cloud"], 0.30, 0.72, 0.0, 0.55), c, (0.86, 0.78, 0.66, 1), blend="MULTIPLY", label="Yellowed")
    run = t.math("MULTIPLY", t.map_range(W["Streak"], 0.50, 0.74), t.map_range(W["Edge"], 0.0, 0.32, 0.62, 0.10), label="Runs")
    c = t.mix_color(run, c, (0.30, 0.21, 0.13, 1), blend="MULTIPLY", label="Stained")
    grime = t.math("MULTIPLY", t.map_range(W["Edge"], 0.0, 0.028, 1.0, 0.0), t.map_range(W["Fleck"], 0.32, 0.70, 0.25, 0.85))
    c = t.mix_color(grime, c, (0.36, 0.26, 0.17, 1), blend="MULTIPLY", label="Dirt in the Joints")
    front = t.map_range(W["Front"], 0.15, 0.95)
    reach = t.math("MULTIPLY", t.math("ADD", t.map_range(W["Fleck"], 0.50, 0.74, 0.0, 0.0125), t.math("MULTIPLY", front, 0.0035)), worn, label="How far the Chips reach")
    edge = t.math("ADD", W["Edge"], t.math("MULTIPLY", t.math("SUBTRACT", W["Grain"], 0.5), 0.0030))
    chip = t.map_range(t.math("SUBTRACT", edge, reach), -0.0006, 0.0006, 1.0, 0.0, label="Chips along the Edge")
    rim = t.map_range(t.math("SUBTRACT", edge, t.math("ADD", t.math("MULTIPLY", reach, 1.22), 0.0004)), -0.0006, 0.0006, 1.0, 0.0)
    hit = t.math("ADD", W["Fleck"], t.math("ADD", t.math("MULTIPLY", W["Grain"], 0.22), t.math("MULTIPLY", front, 0.050)))
    spot = t.map_range(hit, 0.845 + 0.03 * (1 - worn), 0.853 + 0.03 * (1 - worn), label="Pits of Gravel")
    chip, rim = t.math("MAXIMUM", chip, spot), t.math("MAXIMUM", rim, t.map_range(hit, 0.828 + 0.03 * (1 - worn), 0.836 + 0.03 * (1 - worn)))
    scour = t.math("MULTIPLY", t.map_range(W["Wind"], 0.54, 0.80), t.map_range(W["Front"], -0.5, 0.8, 0.18, 0.75), label="Scoured")
    c = t.mix_color(t.math("MULTIPLY", scour, 0.55), c, tuple(min(1.25 * k + 0.05, 1) for k in color) + (1,), label="Bleached")
    c = t.mix_color(rim, c, (*primer, 1), label="Primer")
    c = t.mix_color(chip, c, t.mix_color(W["Fleck"], tuple(0.72 * k for k in bare) + (1,), (*bare, 1)), label="Bare Metal")
    m = t.mix_float(chip, t.mix_float(rim, metal, 0.0), 1.0)
    r = t.math("ADD", t.map_range(W["Cloud"], 0.25, 0.75, rough - 0.06, rough + 0.10, interp="LINEAR"), t.math("MULTIPLY", scour, 0.16))
    r = t.mix_float(chip, t.mix_float(rim, r, 0.72), 0.36)
    h = t.math("ADD", t.math("MULTIPLY", W["Cloud"], 0.010 * dents), t.math("MULTIPLY", W["Fleck"], 0.00030))
    h = t.math("SUBTRACT", t.math("ADD", h, t.math("MULTIPLY", W["Grain"], 0.000022)), t.math("ADD", t.math("MULTIPLY", chip, 0.00022), t.math("MULTIPLY", rim, 0.00010)))
    _finish(t, W, c, m, r, h)
    return mat


def brushed(name, tones, rough=0.33, sand=0.28, dents=0.6, heat=False, over=None):
    """Bare sheet metal, brushed: each sheet has its own alloy and its own grain, so that the light slides
    over the hull from panel to panel. Oil in the joints, scratches, straw and blue tints near the drives.
    over(t, W): what is left of a paint on it, as (where, colour, roughness, thickness)."""
    mat, t = _new(name)
    W = _weather(t, sand)
    uv, s = t.n("ShaderNodeUVMap"), t.n("ShaderNodeSeparateXYZ")
    t.l((uv, 0), (s, 0))
    any_ = t.math("FRACT", t.math("MULTIPLY", W["Tone"], 7.31), label="Alloy of the Sheet")
    lean = t.math("MULTIPLY", t.math("SUBTRACT", t.math("FRACT", t.math("MULTIPLY", W["Tone"], 23.7)), 0.5), 0.10, label="Hand of the Worker")
    cross = t.math("LESS_THAN", t.math("FRACT", t.math("MULTIPLY", W["Tone"], 13.9)), 0.24, label="Brushed Across")
    x, y = t.mix_float(cross, s.outputs["X"], s.outputs["Y"]), t.mix_float(cross, s.outputs["Y"], s.outputs["X"])
    y = t.math("ADD", y, t.math("MULTIPLY", x, lean))

    def lines(label, along, across, detail, rough_):
        v = t.n("ShaderNodeCombineXYZ")
        t.l(t.math("MULTIPLY", x, along), (v, 0)); t.l(t.math("MULTIPLY", y, across), (v, 1)); t.l(t.math("MULTIPLY", W["Tone"], 91.0), (v, 2))
        n = t.n("ShaderNodeTexNoise", label)
        t.l((v, 0), (n, "Vector"))
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value, n.inputs["Roughness"].default_value = 1.0, detail, rough_
        return n.outputs[0]

    fine = lines("Brushing", 3.2, 520.0, 5.0, 0.72)
    broad = lines("Passes of the Brush", 0.9, 34.0, 3.0, 0.60)
    deep = t.map_range(lines("Scratches", 2.1, 95.0, 2.0, 0.5), 0.735, 0.765, label="Scratches")
    c = _ramp(t, any_, tones, "Alloy")
    c.node.color_ramp.interpolation = "CONSTANT"
    c = t.mix_color(t.map_range(fine, 0.30, 0.70, 0.0, 1.0, interp="LINEAR"), t.mix_color(1.0, c, (0.80, 0.78, 0.75, 1), blend="MULTIPLY"), t.mix_color(1.0, c, (1.14, 1.12, 1.08, 1), blend="MULTIPLY"), label="Brushed")
    c = t.mix_color(t.map_range(broad, 0.38, 0.66, 0.0, 0.40), c, (0.72, 0.68, 0.62, 1), blend="MULTIPLY", label="Uneven Passes")
    c = t.mix_color(t.map_range(W["Cloud"], 0.42, 0.74, 0.0, 0.52), c, (0.70, 0.59, 0.46, 1), blend="MULTIPLY", label="Tarnish")
    paint = over(t, W) if over else None
    if paint:
        c = t.mix_color(paint[0], c, paint[1], label="Paint that is left")
    run = t.math("MULTIPLY", t.map_range(W["Streak"], 0.50, 0.74), t.map_range(W["Edge"], 0.0, 0.34, 0.62, 0.04), label="Runs of Oil")
    c = t.mix_color(run, c, (0.42, 0.32, 0.23, 1), blend="MULTIPLY", label="Stained")
    grime = t.math("MULTIPLY", t.map_range(W["Edge"], 0.0, 0.030, 1.0, 0.0), t.map_range(W["Fleck"], 0.32, 0.70, 0.25, 0.90))
    c = t.mix_color(grime, c, (0.30, 0.22, 0.15, 1), blend="MULTIPLY", label="Dirt in the Joints")
    if heat:
        tint = _ramp(t, W["Heat"], ((0.0, (1, 1, 1)), (0.35, (1.0, 0.86, 0.62)), (0.55, (0.86, 0.55, 0.30)), (0.72, (0.52, 0.34, 0.30)), (0.86, (0.36, 0.31, 0.31)), (1.0, (0.22, 0.19, 0.17))), "Tint of the Heat")
        c = t.mix_color(1.0, c, tint, blend="MULTIPLY")
    bright = t.math("MULTIPLY", t.map_range(W["Edge"], 0.0010, 0.0075, 1.0, 0.0), t.map_range(W["Fleck"], 0.36, 0.60, 0.25, 1.0), label="Rubbed Edges")
    front = t.map_range(W["Front"], 0.15, 0.95)
    blast = t.map_range(t.math("ADD", W["Fleck"], t.math("ADD", t.math("MULTIPLY", W["Grain"], 0.22), t.math("MULTIPLY", front, 0.04))), 0.855, 0.875, label="Pits of Gravel")
    shine = t.math("MAXIMUM", t.math("MAXIMUM", bright, t.math("MULTIPLY", deep, 0.8)), blast)
    c = t.mix_color(shine, c, (0.66, 0.58, 0.48, 1), label="Bare")
    rgh = t.math("ADD", t.map_range(fine, 0.25, 0.75, rough - 0.07, rough + 0.10, interp="LINEAR"), t.math("ADD", t.map_range(W["Cloud"], 0.3, 0.75, 0.0, 0.10), t.math("MULTIPLY", t.math("MULTIPLY", front, t.map_range(W["Wind"], 0.45, 0.78)), 0.18)))
    rgh = t.mix_float(paint[0], rgh, paint[2]) if paint else rgh
    rgh = t.mix_float(t.math("MAXIMUM", run, grime), rgh, 0.62)
    rgh = t.mix_float(shine, rgh, 0.30)
    h = t.math("ADD", t.math("MULTIPLY", W["Cloud"], 0.010 * dents), t.math("ADD", t.math("MULTIPLY", W["Fleck"], 0.00022), t.math("MULTIPLY", fine, 0.000035)))
    h = t.math("SUBTRACT", h, t.math("MULTIPLY", deep, 0.00010))
    h = t.math("ADD", h, t.math("MULTIPLY", paint[0], paint[3])) if paint else h
    tan = t.n("ShaderNodeTangent", "Along the Sheet", direction_type="UV_MAP")
    metal = t.math("SUBTRACT", 1.0, t.math("MULTIPLY", t.math("MAXIMUM", run, grime), 0.45))
    metal = t.math("MULTIPLY", metal, t.math("SUBTRACT", 1.0, t.math("MULTIPLY", paint[0], t.math("SUBTRACT", 1.0, shine)))) if paint else metal
    b, _ = _finish(t, W, c, metal, rgh, h, Anisotropic=t.math("MULTIPLY", t.math("SUBTRACT", 1.0, W["Dust"]), 0.78), Anisotropic_Rotation=t.math("MULTIPLY", cross, 0.25))
    t.l((tan, 0), (b, "Tangent"))
    return mat


def film(name, color, rough=0.55, sand=0.50, metal=0.0):
    """A painted mark: worn from its edges, scratched by the sand, gone where the sheet under it lost its paint."""
    mat, t = _new(name)
    W = _weather(t, sand)
    c = t.mix_color(W["Tone"], tuple(0.84 * k for k in color) + (1,), tuple(min(1.10 * k, 1) for k in color) + (1,))
    c = t.mix_color(t.map_range(W["Cloud"], 0.30, 0.72, 0.0, 0.55), c, (0.80, 0.70, 0.60, 1), blend="MULTIPLY", label="Faded")
    front = t.map_range(W["Front"], 0.15, 0.95)
    edge = t.math("ADD", W["Edge"], t.math("MULTIPLY", t.math("SUBTRACT", W["Grain"], 0.5), 0.0024))
    reach = t.math("ADD", t.map_range(W["Fleck"], 0.50, 0.78, 0.0, 0.0085), t.math("MULTIPLY", front, 0.0020), label="Worn from the Edge")
    keep = t.map_range(t.math("SUBTRACT", edge, reach), -0.0005, 0.0005)
    rub = t.math("ADD", t.math("MULTIPLY", W["Wind"], 0.62), t.math("ADD", t.math("MULTIPLY", W["Fleck"], 0.42), t.math("MULTIPLY", front, 0.06)), label="Rubbed by the Sand")
    keep = t.math("MULTIPLY", keep, t.map_range(rub, 0.655, 0.700, 1.0, 0.0), label="Paint that is left")
    keep = t.math("MULTIPLY", keep, t.map_range(t.math("ADD", W["Fleck"], t.math("MULTIPLY", W["Grain"], 0.22)), 0.800, 0.812, 1.0, 0.0))
    h = t.math("ADD", t.math("MULTIPLY", W["Fleck"], 0.00030), t.math("MULTIPLY", W["Grain"], 0.000022))
    _finish(t, W, c, metal, t.map_range(W["Cloud"], 0.25, 0.75, rough - 0.05, rough + 0.10, interp="LINEAR"), h, Alpha=keep)
    return mat


def alloy(name, color, rough=0.34, patina=None, polish=1.18, sand=0.40, metal=1.0, relief=1.0, heat=False):
    """Bare metal: tarnish in patches, bright edges, fine scratches."""
    mat, t = _new(name)
    W = _weather(t, sand)
    patina = patina or tuple(0.45 * k for k in color)
    p = t.map_range(t.math("ADD", W["Cloud"], t.math("MULTIPLY", t.math("SUBTRACT", W["Fleck"], 0.5), 0.8)), 0.36, 0.68, label="Tarnish")
    c = t.mix_color(p, tuple(k * (0.94 if k > 0 else 1) for k in color) + (1,), (*patina, 1))
    c = t.mix_color(W["Tone"], c, t.mix_color(1.0, c, (0.80, 0.78, 0.76, 1), blend="MULTIPLY"), label="Tone")
    bright = t.math("MULTIPLY", t.map_range(W["Edge"], 0.0008, 0.0065, 1.0, 0.0), t.map_range(W["Fleck"], 0.40, 0.62, 0.20, 1.0), label="Rubbed Edges")
    c = t.mix_color(bright, c, tuple(min(polish * k, 1) for k in color) + (1,))
    if heat:
        tint = _ramp(t, W["Heat"], ((0.0, (1, 1, 1)), (0.30, (0.98, 0.84, 0.60)), (0.52, (0.80, 0.48, 0.24)), (0.70, (0.42, 0.24, 0.21)), (0.84, (0.34, 0.27, 0.27)), (1.0, (0.20, 0.17, 0.15))), "Tint of the Heat")
        c = t.mix_color(1.0, c, tint, blend="MULTIPLY")
    r = t.math("ADD", t.mix_float(p, rough, min(rough + 0.20, 1.0)), t.math("MULTIPLY", t.map_range(W["Wind"], 0.45, 0.75), 0.08))
    r = t.mix_float(bright, r, max(rough - 0.10, 0.05))
    h = t.math("ADD", t.math("MULTIPLY", W["Fleck"], 0.00035 * relief), t.math("MULTIPLY", W["Grain"], 0.000030 * relief))
    _finish(t, W, c, t.math("SUBTRACT", metal, t.math("MULTIPLY", p, 0.12)), r, h)
    return mat


def plain(name, color, rough, sand=0.5, relief=0.0003, sheen=0.0):
    mat, t = _new(name)
    W = _weather(t, sand)
    c = t.mix_color(W["Fleck"], tuple(0.70 * k for k in color) + (1,), tuple(1.25 * k for k in color) + (1,))
    h = t.math("ADD", t.math("MULTIPLY", W["Fleck"], relief), t.math("MULTIPLY", W["Grain"], relief * 0.12))
    _finish(t, W, c, 0.0, rough, h, Sheen_Weight=sheen)
    return mat


def leather(name, color, weave=0.0032):
    """Woven or waxed cloth, darker where it is sewn, paler where it is rubbed."""
    mat, t = _new(name)
    W = _weather(t, 0.28)
    uv = t.n("ShaderNodeUVMap")
    s = t.n("ShaderNodeSeparateXYZ")
    t.l((uv, 0), (s, 0))
    k = 6.2832 / weave
    a, b = (t.math("SINE", t.math("MULTIPLY", s.outputs[q], k)) for q in ("X", "Y"))
    w = t.math("MULTIPLY", a, b, label="Weave")
    c = t.mix_color(W["Tone"], tuple(0.82 * q for q in color) + (1,), tuple(1.12 * q for q in color) + (1,))
    c = t.mix_color(t.map_range(W["Fleck"], 0.40, 0.72, 0.0, 0.6), c, tuple(1.7 * q for q in color) + (1,), label="Rubbed")
    h = t.math("ADD", t.math("MULTIPLY", w, 0.00012), t.math("MULTIPLY", W["Fleck"], 0.0008))
    _finish(t, W, c, 0.0, 0.70, h, Sheen_Weight=0.35)
    return mat


def gauze(name="Thopter_Leaf"):
    """Leaves of the wings: beaten bronze, thin enough for the sun to glow through."""
    mat, t = _new(name)
    W = _weather(t, 0.0)
    c = _ramp(t, W["Tone"], ((0.0, (0.120, 0.052, 0.022)), (0.18, (0.200, 0.098, 0.042)), (0.55, (0.300, 0.165, 0.076)), (0.88, (0.420, 0.255, 0.125)), (1.0, (0.56, 0.38, 0.21))), "Age of the Leaf")
    uv = t.n("ShaderNodeUVMap")
    s = t.n("ShaderNodeSeparateXYZ")
    t.l((uv, 0), (s, 0))
    fold = t.math("SINE", t.math("MULTIPLY", s.outputs["X"], 6.2832 / 0.021), label="Hammered Folds")
    n = t.n("ShaderNodeTexNoise", "Beaten")
    t.l(W["Rest"], (n, "Vector"))
    n.inputs["Scale"].default_value, n.inputs["Detail"].default_value = 9.0, 5.0
    dark = t.map_range(n.outputs[0], 0.42, 0.72, 0.0, 0.62)
    c2 = t.mix_color(dark, c, (0.52, 0.36, 0.24, 1), blend="MULTIPLY", label="Tarnished")
    hem = t.map_range(W["Edge"], 0.0015, 0.0040, 1.0, 0.0, label="Hem")
    c2 = t.mix_color(t.math("MULTIPLY", hem, 0.6), c2, (0.86, 0.62, 0.36, 1))
    b = t.n("ShaderNodeBsdfPrincipled", "Beaten Bronze")
    t.l(c2, (b, "Base Color"))
    b.inputs["Metallic"].default_value = 0.92
    t.l(t.map_range(n.outputs[0], 0.35, 0.70, 0.26, 0.50), (b, "Roughness"))
    k = t.n("ShaderNodeBump", "Relief")
    k.inputs["Distance"].default_value = 1.0
    t.l(t.math("ADD", t.math("MULTIPLY", fold, 0.00022), t.math("MULTIPLY", n.outputs[0], 0.0030)), (k, "Height"))
    t.l((k, 0), (b, "Normal"))
    glow = t.n("ShaderNodeBsdfTranslucent", "Sun behind the Leaf")
    t.l(t.mix_color(0.55, c, (0.95, 0.50, 0.17, 1)), (glow, 0))
    clear = t.n("ShaderNodeBsdfTransparent", "Open Weave")
    clear.inputs[0].default_value = (1.0, 0.90, 0.74, 1)
    m1, m2 = t.n("ShaderNodeMixShader"), t.n("ShaderNodeMixShader")
    m1.inputs[0].default_value = 0.36
    t.l((b, 0), (m1, 1)); t.l((glow, 0), (m1, 2))
    t.l(t.mix_float(hem, 0.17, 0.0), (m2, 0))
    t.l((m1, 0), (m2, 1)); t.l((clear, 0), (m2, 2))
    veil, m3 = t.n("ShaderNodeBsdfDiffuse", "Sand on the Leaf"), t.n("ShaderNodeMixShader")
    veil.inputs[0].default_value = (*SAND, 1)
    t.l(t.math("MULTIPLY", W["Lying"], 0.75), (m3, 0))
    t.l((m2, 0), (m3, 1)); t.l((veil, 0), (m3, 2))
    o = t.n("ShaderNodeOutputMaterial")
    t.l((m3, 0), (o, 0))
    return mat


def glass(name, tint, dusty=1.0, shade=0.6, lit=0.0):
    """Tinted pane: mirror at a grazing look, dust along the frames, wiped by the wind. lit: light of the film inside the panes of the
    eyes when the object says `glow` = 1; it is made of small cells, like the eye of an insect."""
    mat, t = _new(name)
    W = _weather(t, 0.0)
    tr = t.n("ShaderNodeBsdfTransparent", "Tint")
    c = t.mix_color(W["Tone"], tuple(0.88 * k for k in tint) + (1,), tuple(min(1.08 * k, 1) for k in tint) + (1,))
    c = t.mix_color(t.map_range(W["Up"], 0.35, 1.0, 0.0, shade), c, (0.42, 0.33, 0.24, 1), blend="MULTIPLY", label="Sunshade")
    t.l(c, (tr, 0))
    gl = t.n("ShaderNodeBsdfGlossy", "Reflection")
    gl.inputs["Roughness"].default_value = 0.025
    fr = t.n("ShaderNodeFresnel")
    fr.inputs["IOR"].default_value = 1.62
    m = t.n("ShaderNodeMixShader")
    t.l((fr, 0), (m, 0)); t.l((tr, 0), (m, 1)); t.l((gl, 0), (m, 2))
    df, tl, dm = t.n("ShaderNodeBsdfDiffuse", "Dust"), t.n("ShaderNodeBsdfTranslucent", "Dust lit from behind"), t.n("ShaderNodeMixShader")
    df.inputs[0].default_value = tl.inputs[0].default_value = (*SAND, 1)
    dm.inputs[0].default_value = 0.45
    t.l((df, 0), (dm, 1)); t.l((tl, 0), (dm, 2))
    rim = t.math("MULTIPLY", t.map_range(W["Edge"], 0.004, 0.125, 1.0, 0.0), t.map_range(W["Fleck"], 0.30, 0.66, 0.25, 1.0))
    film = t.math("ADD", t.math("MULTIPLY", rim, 0.30), t.math("ADD", t.map_range(W["Streak"], 0.50, 0.78, 0.0, 0.07), t.map_range(W["Cloud"], 0.45, 0.75, 0.006, 0.030)))
    film = t.math("ADD", film, t.math("MULTIPLY", W["Lying"], t.map_range(W["Up"], -0.2, 0.9, 0.35, 0.95)), label="And of the Days at Rest")
    f = t.n("ShaderNodeMixShader")
    t.l(t.math("MULTIPLY", film, dusty, clamp=True, label="Film of Dust"), (f, 0))
    t.l((m, 0), (f, 1)); t.l((dm, 0), (f, 2))
    o = t.n("ShaderNodeOutputMaterial")
    if not lit:
        t.l((f, 0), (o, 0))
        return mat
    at, s = t.n("ShaderNodeTexCoord"), t.n("ShaderNodeSeparateXYZ")
    t.l((at, "Object"), (s, 0))
    cells = t.n("ShaderNodeTexVoronoi", "Cells", feature="DISTANCE_TO_EDGE")
    cells.inputs["Scale"].default_value, cells.inputs["Randomness"].default_value = 15.0, 0.55
    t.l((at, "Object"), (cells, "Vector"))
    k = t.math("MULTIPLY", t.map_range(cells.outputs["Distance"], 0.02, 0.16, 0.30, 1.0), t.map_range(W["Edge"], 0.0, 0.10, 0.25, 1.0))
    k = t.math("MULTIPLY", k, t.map_range((s, "Z"), -0.55, -0.32, 0.06, 1.0), label="The Eyes, Not The Low Windows")
    e, add = t.n("ShaderNodeEmission", "Light of the Eye"), t.n("ShaderNodeAddShader")
    e.inputs[0].default_value = (1.0, 0.33, 0.040, 1)
    t.l(t.math("MULTIPLY", t.math("MULTIPLY", k, told(t, "glow")), lit), (e, 1))
    t.l((f, 0), (add, 0)); t.l((e, 0), (add, 1)); t.l((add, 0), (o, 0))
    return mat


def told(t, key):
    """A number written on the object itself (0..1): how far a lamp or a jet is lit."""
    a = t.n("ShaderNodeAttribute", f"Object: {key}", attribute_type="OBJECT", attribute_name=key)
    return a.outputs["Fac"] if "Fac" in a.outputs else a.outputs["Factor"]


def lamp(name="Thopter_Lamp", color=(1.0, 0.74, 0.42), strength=0.6, lit=0.0):
    """Lamp glass. strength: always; lit: what it adds when the object says `glow` = 1. Made for the sun of Arrakis: indoors a tenth is enough."""
    mat, t = _new(name)
    b = t.n("ShaderNodeBsdfPrincipled", "Lamp Glass")
    b.inputs["Base Color"].default_value = (0.78, 0.56, 0.32, 1)
    b.inputs["Roughness"].default_value = 0.16
    b.inputs["Emission Color"].default_value = (*color, 1)
    if lit:
        dim = t.n("ShaderNodeAttribute", "Mesh: heat", attribute_name="heat")                # 0 the filament .. 1 the glass around it
        full = t.map_range(dim.outputs["Fac"] if "Fac" in dim.outputs else dim.outputs["Factor"], 0.0, 1.0, 1.0, 0.12)
        t.l(t.math("ADD", strength, t.math("MULTIPLY", t.math("MULTIPLY", told(t, "glow"), full), lit)), (b, "Emission Strength"))
    else:
        b.inputs["Emission Strength"].default_value = strength
    o = t.n("ShaderNodeOutputMaterial")
    t.l((b, 0), (o, 0))
    return mat


def fire(name="Thopter_Fire", strength=60.0):
    """Hot metal and gas inside the jets: soot when they are cold, white amber at full thrust. `heat`: 1 the core .. 0 the lip."""
    mat, t = _new(name)
    k = told(t, "glow")
    at = t.n("ShaderNodeAttribute", "Mesh: heat", attribute_name="heat")
    heat = at.outputs["Fac"] if "Fac" in at.outputs else at.outputs["Factor"]
    hot = t.math("MULTIPLY", heat, t.map_range(k, 0.0, 1.0, 0.25, 1.0, interp="LINEAR"))
    c = _ramp(t, hot, ((0.0, (0.60, 0.040, 0.001)), (0.22, (1.0, 0.200, 0.004)), (0.55, (1.0, 0.50, 0.040)), (1.0, (1.0, 0.80, 0.34))), "Colour of the Heat")
    b = t.n("ShaderNodeBsdfPrincipled", "Hot Metal")
    b.inputs["Base Color"].default_value = (0.030, 0.023, 0.018, 1)
    b.inputs["Roughness"].default_value = 0.7
    t.l(c, (b, "Emission Color"))
    t.l(t.math("MULTIPLY", t.math("MULTIPLY", t.math("POWER", heat, 3.4), t.math("POWER", k, 1.2)), strength), (b, "Emission Strength"))
    o = t.n("ShaderNodeOutputMaterial")
    t.l((b, 0), (o, 0))
    return mat


def flame(name="Thopter_Plume", strength=5.0):
    """The exhaust: seen through, brighter where the look goes deeper into it, with the diamonds of a gas that leaves faster
    than sound. uv: along the flame, sheath (0) or core (1). `glow`: thrust. What is behind is seen through amber gas: in full
    sun a flame that only added its light would be a pale veil."""
    mat, t = _new(name)
    k = told(t, "glow")
    uv, s = t.n("ShaderNodeUVMap"), t.n("ShaderNodeSeparateXYZ")
    t.l((uv, 0), (s, 0))
    x, core = s.outputs["X"], s.outputs["Y"]
    lw = t.n("ShaderNodeLayerWeight", "Depth of the Gas")
    lw.inputs["Blend"].default_value = 0.5
    deep = t.math("POWER", t.math("SUBTRACT", 1.0, lw.outputs["Facing"]), 1.8)
    at = t.n("ShaderNodeTexCoord")
    v = t.n("ShaderNodeVectorMath", "Streams out", operation="MULTIPLY_ADD")
    v.inputs[1].default_value = (6.0, 1.6, 6.0)
    t.l((at, "Object"), (v, 0))
    c = t.n("ShaderNodeCombineXYZ")
    t.l(t.math("MULTIPLY", told(t, "run"), -1.0), (c, 1))
    t.l((c, 0), (v, 2))
    n = t.n("ShaderNodeTexNoise", "Turbulence")
    t.l((v, 0), (n, "Vector"))
    n.inputs["Scale"].default_value, n.inputs["Detail"].default_value = 1.0, 4.0
    fade = t.math("POWER", t.math("SUBTRACT", 1.0, x, clamp=True), t.mix_float(core, 2.2, 1.5))
    diamond = t.math("MULTIPLY", t.math("POWER", t.math("ADD", 0.5, t.math("MULTIPLY", 0.5, t.math("COSINE", t.math("MULTIPLY", x, 6.2832 * 7.5)))), 2.0), core, label="Diamonds")
    d = t.math("MULTIPLY", t.math("MULTIPLY", deep, fade), t.map_range(n.outputs[0], 0.30, 0.72, 0.45, 1.15))
    d = t.math("MULTIPLY", d, t.math("ADD", t.mix_float(core, 0.34, 0.55), t.math("MULTIPLY", diamond, 0.9)))
    tint = t.mix_color(core, _ramp(t, x, ((0.0, (1.0, 0.42, 0.030)), (0.35, (1.0, 0.27, 0.010)), (1.0, (0.80, 0.110, 0.002))), "Sheath"), _ramp(t, x, ((0.0, (1.0, 0.80, 0.34)), (0.6, (1.0, 0.54, 0.09)), (1.0, (1.0, 0.32, 0.02))), "Core"))
    e, tr, add = t.n("ShaderNodeEmission", "Light of the Gas"), t.n("ShaderNodeBsdfTransparent", "Seen through the Gas"), t.n("ShaderNodeAddShader")
    t.l(t.mix_color(t.math("MULTIPLY", t.math("MULTIPLY", d, 2.0), t.math("POWER", k, 0.6), clamp=True), (1, 1, 1, 1), (0.62, 0.22, 0.035, 1)), (tr, 0))
    t.l(tint, (e, 0))
    t.l(t.math("MULTIPLY", t.math("MULTIPLY", d, t.math("POWER", k, 1.4)), strength), (e, 1))
    t.l((tr, 0), (add, 0)); t.l((e, 0), (add, 1))
    o = t.n("ShaderNodeOutputMaterial")
    t.l((add, 0), (o, 0))
    return mat


def dial(name="Thopter_Dial"):
    """Instruments: ticks and a needle drawn on the disc, softly lit."""
    mat, t = _new(name)
    W = _weather(t, 0.0)
    uv, s = t.n("ShaderNodeUVMap"), t.n("ShaderNodeSeparateXYZ")
    t.l((uv, 0), (s, 0))
    x, y = s.outputs["X"], s.outputs["Y"]
    r = t.math("SQRT", t.math("ADD", t.math("MULTIPLY", x, x), t.math("MULTIPLY", y, y)))
    a = t.math("DIVIDE", t.math("ADD", t.math("ARCTAN2", y, x), 3.14159), 6.28318)
    band = lambda lo, hi: t.math("MULTIPLY", t.math("GREATER_THAN", r, lo), t.math("LESS_THAN", r, hi))
    tick = lambda n, w: t.math("LESS_THAN", t.math("ABSOLUTE", t.math("SUBTRACT", t.math("FRACT", t.math("ADD", t.math("MULTIPLY", a, float(n)), 0.5)), 0.5)), w)
    ink = t.math("MAXIMUM", t.math("MULTIPLY", tick(48, 0.10), band(0.70, 0.80)), t.math("MULTIPLY", tick(12, 0.05), band(0.56, 0.80)))
    k = t.math("MULTIPLY", W["Tone"], 5.2)
    cx, cy = t.math("COSINE", k), t.math("SINE", k)
    along = t.math("ADD", t.math("MULTIPLY", x, cx), t.math("MULTIPLY", y, cy))
    off = t.math("ABSOLUTE", t.math("SUBTRACT", t.math("MULTIPLY", y, cx), t.math("MULTIPLY", x, cy)))
    needle = t.math("MULTIPLY", t.math("LESS_THAN", off, t.map_range(along, 0.0, 0.72, 0.040, 0.012, interp="LINEAR")), t.math("MULTIPLY", t.math("GREATER_THAN", along, -0.16), t.math("LESS_THAN", along, 0.72)))
    c = t.mix_color(ink, (0.012, 0.009, 0.007, 1), (0.80, 0.66, 0.44, 1), label="Ticks")
    c = t.mix_color(needle, c, (0.85, 0.26, 0.07, 1), label="Needle")
    b = t.n("ShaderNodeBsdfPrincipled", "Dial")
    t.l(c, (b, "Base Color")); t.l(c, (b, "Emission Color"))
    b.inputs["Emission Strength"].default_value = 0.7
    b.inputs["Roughness"].default_value = 0.35
    b.inputs["Coat Weight"].default_value = 1.0
    o = t.n("ShaderNodeOutputMaterial")
    t.l((b, 0), (o, 0))
    return mat


def materials(livery="military"):
    """name used by the parts -> material."""
    L = LIVERY[livery]
    p = "Thopter_" if livery == "military" else f"Thopter_{livery}_"
    return dict(
        paint=brushed(p + "Shell", L["tones"], heat=True) if "tones" in L else coat(p + "Shell", L["shell"], L["shell_metal"], L["shell_rough"], L["bare"], sand=0.62),
        armour=brushed(p + "Armour", L.get("plates", LIVERY["military"]["plates"]), 0.36, dents=0.9, heat=True),
        paint_dark=coat(p + "Shell_Dark", L["dark"], 0.0, 0.46, (0.42, 0.34, 0.26), sand=0.55),
        rust=coat(p + "Rust", L["rust"], 0.0, 0.46, L["bare"], sand=0.55),
        mark_rust=film(p + "Mark_Rust", L["rust"]), mark_dark=film(p + "Mark_Dark", L["mark"]),
        frame=coat(p + "Frame", (0.070, 0.054, 0.041), 0.45, 0.42, (0.50, 0.41, 0.32), sand=0.50, worn=0.75, primer=(0.09, 0.055, 0.035), dents=0.2),
        bar=coat(p + "Bar", (0.040, 0.031, 0.024), 0.0, 0.72, (0.36, 0.29, 0.22), sand=0.45, worn=0.7, primer=(0.09, 0.055, 0.035), dents=0.2),     # around the panes: blackened, dull, no glare for the crew
        spar=coat(p + "Spar", (0.092, 0.066, 0.046), 0.55, 0.38, (0.58, 0.44, 0.30), sand=0.30, worn=1.1, primer=(0.10, 0.060, 0.036), dents=0.2),
        bronze=alloy(p + "Bronze", (0.560, 0.335, 0.165), 0.31, (0.200, 0.110, 0.055), 1.35),
        metal=alloy(p + "Cast", (0.400, 0.350, 0.295), 0.42, (0.17, 0.140, 0.110)),
        steel=alloy(p + "Steel", (0.520, 0.470, 0.410), 0.28, (0.23, 0.190, 0.150)),
        chrome=alloy(p + "Chrome", (0.760, 0.715, 0.650), 0.08, (0.48, 0.41, 0.33), 1.1, sand=0.18, relief=0.25),
        titan=alloy(p + "Titan", (0.470, 0.400, 0.330), 0.34, (0.25, 0.200, 0.160), heat=True, sand=0.15),
        rubber=plain(p + "Rubber", (0.020, 0.0165, 0.0140), 0.62, 0.45),
        inside=plain(p + "Inside", (0.030, 0.0235, 0.0180), 0.85, 0.25),
        tread=plain(p + "Tread", (0.045, 0.036, 0.028), 0.60, 0.9),
        fabric=leather(p + "Leather", (0.215, 0.098, 0.040)),
        belt=leather(p + "Belt", (0.150, 0.092, 0.045), 0.005),
        leaf=gauze(p + "Leaf"), glass=glass(p + "Glass", (0.50, 0.345, 0.190), lit=4.5), lens=glass(p + "Lens", (0.96, 0.92, 0.84), 0.6, 0.0),
        lamp=lamp(p + "Lamp"), glow=lamp(p + "Glow", (1.0, 0.70, 0.36), 0.05, 520.0), eye=lamp(p + "Eye", (1.0, 0.40, 0.095), 0.02, 72.0), fire=fire(p + "Fire", 420.0), plume=flame(p + "Plume", 62.0), screen=dial(p + "Dial"))
