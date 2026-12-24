"""Materials of the spice harvester: the brushed armour of the same army as the ornithopter (lib/thopter_shader), on a machine as large as a
building that never leaves the sand. Its plates were enamelled once: the wind has eaten the paint from their edges. Stains run down from the seams,
the dust lies on its back, combed by the wind, and its belts throw the spice up its flanks."""
from __future__ import annotations

import bpy

import harvester_plan as P
import thopter_shader as TS
from bl_nodes import Tree, socket

UMBER, EARTH = (0.120, 0.076, 0.044), (0.150, 0.098, 0.060)
SHELL = ((0.0, TS.GUN), (0.22, EARTH), (0.40, TS.SMOKED), (0.54, (0.170, 0.108, 0.060)), (0.68, TS.OILED), (0.82, UMBER), (0.93, TS.WORN))
ARMOUR = ((0.0, TS.SMOKED), (0.40, (0.060, 0.050, 0.041)), (0.72, UMBER))
SPICE = (0.375, 0.135, 0.042)                                          # a thin layer of it on metal, mixed with sand


def weather():
    """What every material of the machine reads: the same marks as on the ornithopter, at the scale of a building. Sizes in metres."""
    name = "NG_Harvester_Weather"
    g = bpy.data.node_groups.get(name)
    if g:
        return g
    g = bpy.data.node_groups.new(name, "ShaderNodeTree")
    for k in ("Edge", "Tone", "Heat", "Up", "Front", "Cloud", "Fleck", "Grain", "Streak", "Wind", "Dust", "Lying", "Nook"):
        socket(g, k, "OUTPUT", "NodeSocketFloat")
    socket(g, "Soil", "OUTPUT", "NodeSocketColor")
    socket(g, "Rest", "OUTPUT", "NodeSocketVector")
    socket(g, "Sand", "INPUT", "NodeSocketFloat", 0.5, 0.0, 2.0)
    t = Tree(g)
    i, o = t.n("NodeGroupInput"), t.n("NodeGroupOutput")
    att = {k: t.n("ShaderNodeAttribute", f"Mesh: {k}", attribute_name=k) for k in ("edge", "tone", "heat", "rest")}
    rest = att["rest"].outputs["Vector"]
    fac = lambda k: att[k].outputs["Fac"] if "Fac" in att[k].outputs else att[k].outputs["Factor"]
    edge = fac("edge")
    at = t.n("ShaderNodeVectorMath", "Metres", operation="SCALE")
    t.l(rest, (at, 0))
    at.inputs["Scale"].default_value = P.UNIT
    place, uv = t.n("ShaderNodeSeparateXYZ", "Place on the Machine"), t.n("ShaderNodeSeparateXYZ", "Place on the Sheet")
    t.l((at, 0), (place, 0))
    t.l((t.n("ShaderNodeUVMap"), 0), (uv, 0))
    x, y, z = t.math("ABSOLUTE", place.outputs[0]), place.outputs[1], place.outputs[2]
    turn, s = t.n("ShaderNodeVectorTransform", "Normal of the Machine", vector_type="NORMAL", convert_from="WORLD", convert_to="OBJECT"), t.n("ShaderNodeSeparateXYZ")
    t.l((t.n("ShaderNodeNewGeometry"), "Normal"), (turn, 0))
    t.l((turn, 0), (s, 0))
    up, front = s.outputs["Z"], t.math("MULTIPLY", s.outputs["Y"], -1.0)

    def noise(label, scale, detail=4.0, rough=0.55):
        """scale: how many per metre, or how many along each axis."""
        n = t.n("ShaderNodeTexNoise", label)
        t.l(t.vmath("MULTIPLY", (at, 0), scale) if isinstance(scale, tuple) else (at, 0), (n, "Vector"))
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value, n.inputs["Roughness"].default_value = 1.0 if isinstance(scale, tuple) else scale, detail, rough
        return n.outputs[0]

    add = lambda *k: k[0] if len(k) == 1 else t.math("ADD", k[0], add(*k[1:]))
    mul = lambda *k: k[0] if len(k) == 1 else t.math("MULTIPLY", k[0], mul(*k[1:]))
    top = lambda *k: k[0] if len(k) == 1 else t.math("MAXIMUM", k[0], top(*k[1:]))
    cloud = add(mul(noise("Broad Patches", 0.28, 3.0), 0.42), mul(noise("Patches", 1.25, 4.0), 0.34), 0.12)
    fleck, grain = noise("Flecks", 3.0, 6.0, 0.62), noise("Grain", 32.0, 3.0, 0.6)
    under = t.map_range(uv.outputs[1], 0.0, 0.46, 1.0, 0.0, label="Under the Seam")
    streak = add(noise("Runs of Oil", (3.4, 3.4, 0.16), 4.0, 0.6), mul(under, 0.17), -0.07)
    wind = noise("Scoured by the Wind", (9.0, 0.5, 9.0), 3.0, 0.6)
    ao = t.n("ShaderNodeAmbientOcclusion", "Corners", samples=2)
    ao.inputs["Distance"].default_value = 1.5
    nook = t.map_range(ao.outputs["AO"], 0.25, 0.78, 1.0, 0.0, label="Corner")
    # where the sand lies
    comb = noise("Combed by the Wind", (1.7, 0.20, 1.7), 6.0, 0.62)
    laid = add(mul(comb, 0.55), mul(fleck, 0.30), mul(grain, 0.15))
    flat = mul(t.map_range(up, 0.42, 0.97), t.map_range(laid, 0.42, 0.60, 0.22, 1.0))
    seam = mul(t.map_range(edge, 0.0, 0.050, 1.0, 0.0), t.map_range(fleck, 0.36, 0.66, 0.05, 0.60), t.map_range(up, -0.30, 0.30, 0.30, 1.0))
    corner = mul(nook, t.map_range(up, -0.45, 0.25, 0.10, 0.95), t.map_range(fleck, 0.30, 0.60, 0.40, 1.0))
    reach = add(t.map_range(z, 0.0, 8.5, 0.90, 0.0, interp="LINEAR"), mul(t.math("SUBTRACT", fleck, 0.5), 1.15), mul(t.math("SUBTRACT", grain, 0.5), 0.55))
    low = mul(t.map_range(reach, 0.56, 1.06), t.map_range(up, -0.95, 0.25, 0.45, 1.0))
    slid = mul(t.map_range(noise("Slid down the Flanks", (5.2, 5.2, 0.20), 4.0, 0.6), 0.52, 0.72), t.map_range(uv.outputs[1], 0.0, 0.62, 1.0, 0.10), t.map_range(up, -0.55, 0.40, 0.10, 0.62))
    dust = t.math("MULTIPLY", top(flat, seam, corner, low, slid), (i, "Sand"), clamp=True, label="Dust")
    # what it is made of: spice below, round the snout, in the works and where the plume falls back; pale sand everywhere else
    works = mul(t.map_range(x, 4.8, 3.4), t.map_range(y, -15.0, -12.0), t.map_range(y, 27.0, 23.0), 0.85)
    where = top(t.map_range(z, 4.0, 12.5, 1.0, 0.12), t.map_range(y, -52.0, -60.0), works, t.map_range(y, 18.0, 36.0, 0.0, 0.62))
    where = mul(where, t.map_range(add(cloud, mul(t.math("SUBTRACT", fleck, 0.5), 0.6)), 0.34, 0.62, 0.55, 1.0))
    pale = t.mix_color(fleck, tuple(0.80 * c for c in TS.SAND) + (1,), tuple(min(1.14 * c, 1) for c in TS.SAND) + (1,))
    red = t.mix_color(fleck, tuple(0.72 * c for c in SPICE) + (1,), tuple(1.18 * c for c in SPICE) + (1,))
    soil = t.mix_color(where, pale, red, label="Sand or Spice")
    for k, v in dict(Edge=edge, Tone=fac("tone"), Heat=fac("heat"), Up=up, Front=front, Cloud=cloud, Fleck=fleck, Grain=grain, Streak=streak, Wind=wind, Dust=dust, Nook=nook, Soil=soil, Rest=rest).items():
        t.l(v, (o, k))
    return g


def enamel(colors, share, rough=0.50, thick=0.00016):
    """What is left of the paint of a sheet. colors: a ramp picked at random for each; share: how many sheets were ever painted."""
    def over(t, W):
        own = lambda k: t.math("FRACT", t.math("MULTIPLY", W["Tone"], k))
        worn = t.math("ADD", t.math("ADD", t.math("MULTIPLY", own(41.7), 0.17), 0.012), t.math("ADD", t.math("MULTIPLY", t.math("SUBTRACT", W["Fleck"], 0.5), 0.50), t.math("ADD", t.math("MULTIPLY", t.math("SUBTRACT", W["Wind"], 0.5), 0.30), t.math("MULTIPLY", t.math("SUBTRACT", W["Cloud"], 0.5), 0.62))), label="Eaten from the Edge")
        left = t.math("SUBTRACT", W["Edge"], worn)
        there = t.math("MULTIPLY", t.math("LESS_THAN", own(17.13), share), t.map_range(t.math("ADD", W["Fleck"], t.math("MULTIPLY", W["Grain"], 0.24)), 0.775, 0.785, 1.0, 0.0), label="Chips")
        keep = t.math("MULTIPLY", t.map_range(left, -0.0012, 0.0012), there, label="Paint")
        c = TS._ramp(t, own(5.9), colors, "Paint of the Sheet")
        c = t.mix_color(t.math("MULTIPLY", t.map_range(W["Up"], 0.05, 0.95), 0.26), c, (0.34, 0.245, 0.150, 1), label="Bleached by the Suns")
        c = t.mix_color(t.map_range(W["Cloud"], 0.36, 0.66, 0.0, 0.45), c, (0.72, 0.62, 0.50, 1), blend="MULTIPLY", label="Uneven")
        c = t.mix_color(t.map_range(left, 0.0040, 0.0110, 1.0, 0.0), c, (0.075, 0.048, 0.032, 1), label="Primer")
        return keep, c, t.map_range(W["Cloud"], 0.3, 0.7, rough - 0.05, rough + 0.12), thick
    return over


def floodlight(name, color, strength):
    """A lens over a hot wire. `heat`: 0 the wire .. 1 the rim."""
    mat, t = TS._new(name)
    a = t.n("ShaderNodeAttribute", "Mesh: heat", attribute_name="heat")
    heat = a.outputs["Fac"] if "Fac" in a.outputs else a.outputs["Factor"]
    b = t.n("ShaderNodeBsdfPrincipled", "Lens")
    b.inputs["Base Color"].default_value, b.inputs["Roughness"].default_value = (0.42, 0.29, 0.16, 1), 0.10
    t.l(t.mix_color(t.map_range(heat, 0.15, 0.80), (*color, 1), (1.0, 0.36, 0.07, 1)), (b, "Emission Color"))
    t.l(t.math("MULTIPLY", t.math("POWER", t.map_range(heat, 0.0, 1.0, 1.0, 0.22, interp="LINEAR"), 3.0), strength), (b, "Emission Strength"))
    t.l((b, 0), (t.n("ShaderNodeOutputMaterial"), 0))
    return mat


def materials():
    """name used by the parts -> material."""
    kept, p = dict(TS.CRAFT), "Harvester_"
    TS.CRAFT.update(name=weather().name, size=P.UNIT)
    try:
        c, a = TS.coat, TS.alloy
        old = enamel(((0.0, (0.168, 0.098, 0.050)), (0.40, (0.122, 0.077, 0.045)), (0.70, (0.205, 0.138, 0.082)), (0.90, (0.098, 0.062, 0.037))), 0.66)
        dark = enamel(((0.0, (0.090, 0.060, 0.038)), (0.6, (0.128, 0.080, 0.045))), 0.45)
        return dict(
            paint=TS.brushed(p + "Shell", SHELL, 0.36, sand=0.80, dents=0.30, heat=True, over=old), armour=TS.brushed(p + "Armour", ARMOUR, 0.40, sand=0.72, dents=0.35, heat=True, over=dark),
            paint_dark=c(p + "Dark", (0.040, 0.032, 0.025), 0.0, 0.46, (0.42, 0.34, 0.26), sand=0.75, dents=0.3), rust=c(p + "Rust", (0.255, 0.062, 0.024), 0.0, 0.46, (0.60, 0.50, 0.39), sand=0.70, dents=0.3),
            mark_rust=TS.film(p + "Mark_Rust", (0.255, 0.062, 0.024), sand=0.75), mark_dark=TS.film(p + "Mark_Ivory", (0.560, 0.475, 0.355), sand=0.75),
            frame=c(p + "Frame", (0.070, 0.054, 0.041), 0.45, 0.42, (0.50, 0.41, 0.32), sand=0.75, worn=0.9, primer=(0.09, 0.055, 0.035), dents=0.1),
            bronze=a(p + "Bronze", (0.560, 0.335, 0.165), 0.31, (0.200, 0.110, 0.055), 1.35, sand=0.65), metal=a(p + "Cast", (0.330, 0.285, 0.235), 0.42, (0.15, 0.122, 0.095), sand=0.65),
            steel=a(p + "Steel", (0.420, 0.370, 0.312), 0.30, (0.18, 0.148, 0.116), sand=0.50), chrome=a(p + "Chrome", (0.760, 0.715, 0.650), 0.08, (0.48, 0.41, 0.33), 1.1, sand=0.22, relief=0.25),
            titan=a(p + "Titan", (0.470, 0.400, 0.330), 0.34, (0.25, 0.200, 0.160), heat=True, sand=0.45), rubber=TS.plain(p + "Rubber", (0.020, 0.0165, 0.0140), 0.62, 0.75),
            inside=TS.plain(p + "Inside", (0.030, 0.0235, 0.0180), 0.85, 0.55), tread=a(p + "Shoes", (0.300, 0.255, 0.205), 0.46, (0.110, 0.085, 0.062), 1.5, sand=0.62), cloth=TS.plain(p + "Cloth", (0.115, 0.082, 0.054), 0.85, 0.60, sheen=0.3),
            glass=TS.glass(p + "Glass", (0.62, 0.42, 0.22), 0.8, lit=0.0), glow=TS.lamp(p + "Glow", (1.0, 0.50, 0.16), 95.0), beacon=TS.lamp(p + "Beacon", (1.0, 0.085, 0.012), 2.0, lit=420.0), lamp=floodlight(p + "Lamp", (1.0, 0.74, 0.40), 240.0), screen=TS.lamp(p + "Screen", (1.0, 0.45, 0.12), 14.0))
    finally:
        TS.CRAFT.update(kept)
