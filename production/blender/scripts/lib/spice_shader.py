"""Materials of the spice, one per family of grains.

Colours are linear albedo, of one grain: light bounces from grain to grain and
loses some each time, so that a bed of them looks much darker and warmer than
each of them (grains at 0.90 make sand at about 0.35). Every grain is an
instance and carries `tone`, a random number that picks its hue, so that no two
neighbours look alike. Quartz is frosted but lets light through, amber is clear,
flakes are mirrors.
"""
from __future__ import annotations

from pathlib import Path

import bpy

from bl_nodes import Tree
from sand_shader import PALETTE, _sun_dir_node

RIPPLES = Path(__file__).resolve().parents[2] / "textures" / "terrain" / "ripples_height.png"

QUARTZ = ((0.00, (0.77, 0.515, 0.240)), (0.30, (0.865, 0.665, 0.385)), (0.64, (0.925, 0.775, 0.520)),
          (0.93, (0.955, 0.855, 0.670)), (0.965, (0.64, 0.34, 0.145)), (0.992, (0.12, 0.085, 0.06)))
AMBER = ((0.00, (0.28, 0.078, 0.023)), (0.28, (0.53, 0.188, 0.048)), (0.60, (0.76, 0.365, 0.097)),
         (0.86, (0.89, 0.565, 0.180)), (1.00, (0.95, 0.76, 0.40)))
GOLD = ((0.00, (0.42, 0.130, 0.032)), (0.45, (0.74, 0.340, 0.095)), (0.80, (0.88, 0.520, 0.180)), (1.00, (0.94, 0.67, 0.33)))


def _new(name):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.node_tree.nodes.clear()
    return mat, Tree(mat.node_tree)


def _hue(t, stops, constant_from=None):
    tone = t.n("ShaderNodeAttribute", "Tone of the Grain", attribute_type="INSTANCER", attribute_name="tone")
    ramp = t.n("ShaderNodeValToRGB", "Hue")
    e = ramp.color_ramp.elements
    while len(e) > 1:
        e.remove(e[-1])
    e[0].position, e[0].color = stops[0][0], (*stops[0][1], 1)
    for at, c in stops[1:]:
        n = e.new(at)
        n.color = (*c, 1)
    t.l((tone, "Factor"), (ramp, "Factor" if "Factor" in ramp.inputs else 0))
    return ramp.outputs[0], tone.outputs["Factor"]


def _polish(t, tone, best, worst):
    """Some faces are fresh and flash, others are worn and only shimmer."""
    return t.map_range(t.math("FRACT", t.math("MULTIPLY", tone, 53.0)), 0.0, 1.0, best, worst, interp="LINEAR", label="Polish")


def quartz():
    """Frosted by the wind: matte, a soft sheen, a little light through it."""
    mat, t = _new("Spice_Quartz")
    hue, tone = _hue(t, QUARTZ)
    b = t.n("ShaderNodeBsdfPrincipled", "Frosted Quartz")
    t.l(hue, (b, "Base Color"))
    b.inputs["Roughness"].default_value = 0.44
    b.inputs["Specular IOR Level"].default_value = 0.55
    through = t.n("ShaderNodeBsdfTranslucent", "Light Through")
    t.l(hue, (through, "Color"))
    mix = t.n("ShaderNodeMixShader", "Body")
    mix.inputs[0].default_value = 0.42
    t.l((b, 0), mix.inputs[1])
    t.l((through, 0), mix.inputs[2])
    # one grain in ten is clear: against the light it throws the sun forward, like a spark
    clear = t.n("ShaderNodeBsdfRefraction", "Clear Quartz")
    clear.inputs["Color"].default_value = (1.0, 0.90, 0.72, 1)
    clear.inputs["Roughness"].default_value = 0.22
    clear.inputs["IOR"].default_value = 1.46
    pick = t.math("LESS_THAN", t.math("FRACT", t.math("MULTIPLY", tone, 37.0)), 0.10, label="One In Ten")
    some = t.n("ShaderNodeMixShader", "Some Are Clear")
    t.l(t.math("MULTIPLY", pick, 0.75), some.inputs[0])
    t.l((mix, 0), some.inputs[1])
    t.l((clear, 0), some.inputs[2])
    out = t.n("ShaderNodeOutputMaterial", "Output")
    t.l((some, 0), (out, "Surface"))
    return mat


def amber():
    """Resin: deep copper to gold, clear enough for the sun to light it from inside."""
    mat, t = _new("Spice_Amber")
    hue, tone = _hue(t, AMBER)
    b = t.n("ShaderNodeBsdfPrincipled", "Amber")
    t.l(hue, (b, "Base Color"))
    t.l(_polish(t, tone, 0.08, 0.16), (b, "Roughness"))
    b.inputs["IOR"].default_value = 1.55
    b.inputs["Specular Tint"].default_value = (1.0, 0.80, 0.55, 1)          # even a reflection of the sky stays warm
    t.l(t.map_range(tone, 0.0, 1.0, 0.25, 0.70, interp="LINEAR"), (b, "Transmission Weight"))
    out = t.n("ShaderNodeOutputMaterial", "Output")
    t.l((b, 0), (out, "Surface"))
    return mat


def gold():
    """Scales of spice: small mirrors, thin enough to glow when the sun is behind them."""
    mat, t = _new("Spice_Flake")
    hue, tone = _hue(t, GOLD)
    b = t.n("ShaderNodeBsdfPrincipled", "Flake")
    t.l(hue, (b, "Base Color"))
    b.inputs["Metallic"].default_value = 0.75
    t.l(_polish(t, tone, 0.17, 0.25), (b, "Roughness"))
    through = t.n("ShaderNodeBsdfTranslucent", "Light Through")
    t.l(hue, (through, "Color"))
    mix = t.n("ShaderNodeMixShader", "Scale")
    mix.inputs[0].default_value = 0.18
    t.l((b, 0), mix.inputs[1])
    t.l((through, 0), mix.inputs[2])
    out = t.n("ShaderNodeOutputMaterial", "Output")
    t.l((mix, 0), (out, "Surface"))
    return mat


def grains():
    return {"Quartz": quartz(), "Spice": amber(), "Flake": gold()}


# ------------------------------------------------- the ground beyond them ---
# what many grains look like together, measured on the grains themselves with the
# light in front of the camera, the way the desert is seen here
BED = {"sand": (0.655, 0.395, 0.190), "spice": (0.355, 0.142, 0.040)}


def desert():
    """The sand out of reach: one surface, with the spice as a stain and the haze."""
    mat, t = _new("Spice_Ground")
    geo = t.n("ShaderNodeNewGeometry", "Geometry")
    eye = t.n("ShaderNodeCameraData", "Eye")
    away = eye.outputs["View Distance"]
    stain = t.n("ShaderNodeAttribute", "Spice Here", attribute_type="GEOMETRY", attribute_name="spice")
    broad = t.n("ShaderNodeTexNoise", "Broad Colour")
    broad.inputs["Scale"].default_value = 0.0016
    broad.inputs["Detail"].default_value = 5.0
    t.l((geo, "Position"), (broad, "Vector"))
    dune = t.mix_color(t.map_range(broad.outputs[0], 0.35, 0.65), (*PALETTE["beige"], 1), (*PALETTE["ochre"], 1), label="Dunes")
    hue = t.mix_color(t.map_range(away, 1.5, 60.0), (*BED["sand"], 1), dune, label="Sand")
    hue = t.mix_color((stain, "Factor"), hue, (*BED["spice"], 1), label="With Spice")
    grain = t.n("ShaderNodeTexNoise", "Grain")
    grain.inputs["Scale"].default_value = 2300.0
    grain.inputs["Detail"].default_value = 1.0
    t.l((geo, "Position"), (grain, "Vector"))
    hue = t.mix_color(1.0, hue, t.map_range(grain.outputs[0], 0.3, 0.7, 0.72, 1.28, interp="LINEAR"), blend="MULTIPLY", label="Speckle")
    # with the sun behind the viewer a bed of grains does not brighten as much as matt paint
    facing = t.n("ShaderNodeVectorMath", "Sun Behind Us", operation="DOT_PRODUCT")
    t.l((geo, "Incoming"), facing.inputs[0])
    t.l((_sun_dir_node(t), 0), facing.inputs[1])
    hue = t.mix_color(1.0, hue, t.map_range(facing.outputs["Value"], -0.3, 0.9, 1.0, 0.68), blend="MULTIPLY", label="Phase")
    # the same ripples, as a bump, where the mesh has become too coarse for them
    tile = t.n("ShaderNodeTexImage", "Ripples", extension="REPEAT", interpolation="Cubic")
    tile.image = bpy.data.images.load(str(RIPPLES), check_existing=True)
    tile.image.colorspace_settings.name = "Non-Color"
    where = t.n("ShaderNodeVectorMath", "Tile", operation="SCALE")
    t.l((geo, "Position"), where.inputs[0])
    where.inputs["Scale"].default_value = 1 / 4.335
    t.l((where, 0), (tile, "Vector"))
    ripple = t.n("ShaderNodeBump", "Ripples Beyond")
    ripple.inputs["Distance"].default_value = 0.0086
    t.l((tile, "Color"), (ripple, "Height"))
    t.l(t.math("MULTIPLY", t.map_range(away, 1.2, 2.6), t.map_range(away, 90.0, 20.0)), (ripple, "Strength"))
    bump = t.n("ShaderNodeBump", "Grains")
    bump.inputs["Distance"].default_value = 0.00035
    t.l((grain, 0), (bump, "Height"))
    t.l(t.map_range(away, 1.5, 0.4), (bump, "Strength"))
    t.l((ripple, 0), (bump, "Normal"))
    b = t.n("ShaderNodeBsdfPrincipled", "Sand")
    t.l(hue, (b, "Base Color"))
    b.inputs["Roughness"].default_value = 0.92
    b.inputs["Diffuse Roughness"].default_value = 1.0
    b.inputs["Specular IOR Level"].default_value = 0.10
    t.l((bump, 0), (b, "Normal"))
    # far dunes melt into the sky's own dust
    haze = t.n("ShaderNodeEmission", "Haze")
    vis = t.n("ShaderNodeValue", "Visibility m")
    vis.outputs[0].default_value = 14000.0
    veil = t.math("SUBTRACT", 1.0, t.math("EXPONENT", t.math("DIVIDE", t.math("MULTIPLY", away, -1.0), (vis, 0))), label="Veil")
    ray = t.n("ShaderNodeLightPath", "Ray")
    mix = t.n("ShaderNodeMixShader", "Aerial Perspective")
    t.l(t.math("MULTIPLY", veil, (ray, "Is Camera Ray")), mix.inputs[0])
    t.l((b, 0), mix.inputs[1])
    t.l((haze, 0), mix.inputs[2])
    out = t.n("ShaderNodeOutputMaterial", "Output")
    t.l((mix, 0), (out, "Surface"))
    return mat


def plain_sand():
    """Sand around the sample: the colour of many grains, no haze, no ripples."""
    mat, t = _new("Spice_Plain_Sand")
    geo = t.n("ShaderNodeNewGeometry", "Geometry")
    grain = t.n("ShaderNodeTexNoise", "Grain")
    grain.inputs["Scale"].default_value = 2300.0
    t.l((geo, "Position"), (grain, "Vector"))
    hue = t.mix_color(1.0, (*[0.76 * c for c in BED["sand"]], 1), t.map_range(grain.outputs[0], 0.3, 0.7, 0.72, 1.28, interp="LINEAR"), blend="MULTIPLY", label="Speckle")
    b = t.n("ShaderNodeBsdfPrincipled", "Sand")
    t.l(hue, (b, "Base Color"))
    b.inputs["Roughness"].default_value = 0.92
    b.inputs["Diffuse Roughness"].default_value = 1.0
    b.inputs["Specular IOR Level"].default_value = 0.10
    out = t.n("ShaderNodeOutputMaterial", "Output")
    t.l((b, 0), (out, "Surface"))
    return mat


def veil(slow, density=19.0):
    """The finest powder, carried just above the ground in threads along the wind."""
    mat, t = _new("Spice_Veil")
    geo = t.n("ShaderNodeNewGeometry", "Geometry")
    clock = t.n("ShaderNodeValue", "Seconds")
    clock.outputs[0].driver_add("default_value").driver.expression = f"frame / 24 * {slow:g}"
    sep = t.n("ShaderNodeSeparateXYZ", "Where")
    t.l((geo, "Position"), (sep, 0))
    x = t.math("SUBTRACT", (sep, 0), t.math("MULTIPLY", (clock, 0), 1.3), label="Carried By The Wind")

    def threads(name, sx, sy, sz, detail, change):
        at = t.n("ShaderNodeCombineXYZ", name + " Place")
        for i, (v, s) in enumerate(((x, sx), ((sep, 1), sy), ((sep, 2), sz))):
            t.l(t.math("DIVIDE", v, s), at.inputs[i])
        n = t.n("ShaderNodeTexNoise", name, noise_dimensions="4D")
        n.inputs["Scale"].default_value = 1.0
        n.inputs["Detail"].default_value = detail
        n.inputs["Distortion"].default_value = 0.4
        t.l((at, 0), (n, "Vector"))
        t.l(t.math("MULTIPLY", (clock, 0), change), (n, "W"))
        return n.outputs[0]
    fine = t.map_range(threads("Threads", 0.085, 0.017, 0.013, 3.0, 9.0), 0.44, 0.74)
    gust = t.map_range(threads("Gusts", 0.34, 0.16, 0.30, 1.0, 3.0), 0.36, 0.64)
    low = t.math("EXPONENT", t.math("DIVIDE", t.math("MAXIMUM", (sep, 2), 0.0), -0.0085), label="Close To The Ground")
    d = t.math("MULTIPLY", t.math("MULTIPLY", fine, gust), t.math("MULTIPLY", low, density), label="Density")
    vol = t.n("ShaderNodeVolumeScatter", "Powder")
    vol.inputs["Color"].default_value = (0.98, 0.64, 0.30, 1)
    vol.inputs["Anisotropy"].default_value = 0.62
    t.l(d, (vol, "Density"))
    out = t.n("ShaderNodeOutputMaterial", "Output")
    t.l((vol, 0), (out, "Volume"))
    return mat


def set_haze(radiance, visibility):
    nodes = bpy.data.materials["Spice_Ground"].node_tree.nodes
    nodes["Haze"].inputs["Color"].default_value = (*radiance, 1)
    nodes["Visibility m"].outputs[0].default_value = visibility
