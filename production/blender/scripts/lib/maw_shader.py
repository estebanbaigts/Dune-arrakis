"""What the Gouffre is made of, for Cycles. Every mesh carries: tint (its colour), gloss (how polished it is) and rest (where each point is when nothing moves, in
metres): the grain of its matter follows it, it does not swim through it.

    body     the shell: stone that grew, line after line; cracked, worn on its edges, sand in its hollows
    pearl    the inside of it: nacre, that changes with the light
    flesh    hide as hard as slate; its scales are wet, or polished by the sand
    tooth    horn: the light goes in a little way
    glass    its eyes, and what burns at the bottom of its throat
"""
from __future__ import annotations

import bpy

from bl_nodes import Tree

EMBER = 30.0                                                                    # how much brighter than its colour what burns is


def matter(kind, sand=0.45, name=None):
    mat = bpy.data.materials.new(name or "MAT_Gouffre_" + kind)
    mat.use_nodes = True
    mat.node_tree.nodes.clear()
    t = Tree(mat.node_tree)
    tint = t.n("ShaderNodeAttribute", "Tint", attribute_name="tint").outputs["Vector"]
    gloss = t.n("ShaderNodeAttribute", "Gloss", attribute_name="gloss").outputs["Fac"]
    rest = t.n("ShaderNodeAttribute", "Rest", attribute_name="rest").outputs["Vector"]

    def noise(size, detail, rough=0.6, at=None, label=None):
        n = t.n("ShaderNodeTexNoise", label or "Noise %g" % size)
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value, n.inputs["Roughness"].default_value = 1 / size, detail, rough
        t.l(at or rest, (n, "Vector"))
        return n.outputs[0]
    b = t.n("ShaderNodeBsdfPrincipled", "BSDF")
    out = t.n("ShaderNodeOutputMaterial", "Output")
    if kind == "glass":
        t.l(tint, (b, "Base Color"))
        b.inputs["Roughness"].default_value, b.inputs["Coat Weight"].default_value, b.inputs["Coat Roughness"].default_value = 0.30, 0.10, 0.02
        b.inputs["Specular IOR Level"].default_value = 0.05                             # its pupil stays black, but for the sun in it
        t.l(t.vmath("MULTIPLY", tint, (1.0, 0.8, 0.6)), (b, "Emission Color"))
        b.inputs["Emission Strength"].default_value = EMBER
        t.l((b, 0), (out, "Surface"))
        return mat
    broad, fine, grain = noise(130, 9), noise(16, 10, 0.68), noise(4, 8, 0.66)
    geo = t.n("ShaderNodeNewGeometry", "Geometry")
    up = t.n("ShaderNodeSeparateXYZ", "Up")
    t.l((geo, "Normal"), (up, 0))
    bent = t.vmath("ADD", rest, t.vmath("SCALE", t.vmath("SUBTRACT", t.nodes["Noise 16"].outputs["Color"], (0.5, 0.5, 0.5)), None, label="Wander"))
    t.nodes["Wander"].inputs["Scale"].default_value = 22.0

    def cracks(size, wide):
        n = t.n("ShaderNodeTexVoronoi", "Cracks %g" % size, feature="DISTANCE_TO_EDGE")
        n.inputs["Scale"].default_value = 1 / size
        t.l(bent, (n, "Vector"))
        return t.map_range(n.outputs[0], 0.0, wide, 1.0, 0.0)
    wide, small = {"body": (38, 12), "pearl": (52, 17), "flesh": (21, 7), "tooth": (30, 9)}[kind]
    split = t.math("MAXIMUM", t.math("MULTIPLY", cracks(wide, 0.10), t.map_range(broad, 0.42, 0.58)), t.math("MULTIPLY", cracks(small, 0.13), t.map_range(noise(74, 5), 0.44, 0.60, 0.0, 0.60)))   # by patches: not one net all over it
    # what the sand and the years have run down its sides
    runs = t.map_range(noise(9.0, 7, 0.62, t.vmath("MULTIPLY", rest, (1.0, 1.0, 0.11)), "Runs"), 0.36, 0.64, 0.62, 1.35)
    worn = t.map_range(geo.outputs["Pointiness"], 0.505, 0.560, 0.0, 1.0)
    deep = t.map_range(geo.outputs["Pointiness"], 0.440, 0.497, 0.30, 1.0)
    lies = t.math("ADD", up.outputs["Z"], t.math("ADD", t.math("MULTIPLY", t.math("SUBTRACT", fine, 0.5), 1.4), t.math("MULTIPLY", t.math("SUBTRACT", broad, 0.5), 1.8)))
    dust = t.math("MULTIPLY", t.map_range(lies, 0.55, 1.05), {"body": sand, "pearl": 0.55 * sand, "flesh": sand, "tooth": 0.25 * sand}[kind], label="Sand")
    much = {"body": (0.35, 1.6), "pearl": (0.38, 1.15), "flesh": (0.40, 1.55), "tooth": (0.70, 1.22)}[kind]
    shade = t.map_range(t.math("ADD", t.math("MULTIPLY", broad, 0.45), t.math("MULTIPLY", fine, 0.55)), 0.32, 0.68, *much)
    if kind in ("body", "flesh"):
        shade = t.math("MULTIPLY", shade, runs)
    shade = t.math("MULTIPLY", shade, t.math("MULTIPLY", deep, t.math("SUBTRACT", 1.0, t.math("MULTIPLY", split, {"body": 0.78, "pearl": 0.55, "flesh": 0.70, "tooth": 0.45}[kind]))))
    col = t.vmath("SCALE", tint, None, label="Shaded")
    t.l(shade, t.nodes["Shaded"].inputs["Scale"])
    col = t.mix_color(t.math("MULTIPLY", worn, {"body": 0.55, "pearl": 0.25, "flesh": 0.32, "tooth": 0.15}[kind]), col, (0.60, 0.54, 0.43, 1), label="Worn")
    col = t.mix_color(dust, col, (0.50, 0.335, 0.19, 1), label="Colour")
    t.l(col, (b, "Base Color"))
    rough = t.math("ADD", t.math("SUBTRACT", 0.88, t.math("MULTIPLY", gloss, 0.80)), t.math("MULTIPLY", t.math("SUBTRACT", fine, 0.5), 0.55))
    rough = t.math("ADD", rough, t.math("MULTIPLY", split, 0.30))
    t.l(t.mix_float(dust, rough, 0.95), (b, "Roughness"))
    b.inputs["Specular IOR Level"].default_value = 0.6
    relief = t.n("ShaderNodeBump", "Relief")
    relief.inputs["Distance"].default_value, relief.inputs["Strength"].default_value = {"body": 9.0, "pearl": 3.5, "flesh": 5.0, "tooth": 1.6}[kind], 1.0
    t.l(t.math("SUBTRACT", t.math("ADD", fine, t.math("ADD", t.math("MULTIPLY", grain, 0.35), t.math("MULTIPLY", noise(0.9, 6, 0.62), 0.10))), t.math("MULTIPLY", split, 0.45)), (relief, "Height"))
    t.l((relief, 0), (b, "Normal"))
    if kind == "flesh":
        b.inputs["Coat Weight"].default_value, b.inputs["Coat Roughness"].default_value = 0.40, 0.20
    if kind == "pearl":                                                          # thin leaves of it, as thick as a wave of light
        b.inputs["Coat Weight"].default_value, b.inputs["Coat Roughness"].default_value = 0.55, 0.12
        film = t.map_range(t.math("ADD", t.math("MULTIPLY", broad, 0.5), t.math("MULTIPLY", fine, 0.5)), 0.3, 0.7, 260.0, 620.0)
        t.l(film, (b, "Thin Film Thickness"))
        b.inputs["Thin Film IOR"].default_value = 1.75
    if kind in ("tooth", "pearl"):
        b.inputs["Subsurface Weight"].default_value = 0.22 if kind == "tooth" else 0.10
        b.inputs["Subsurface Radius"].default_value, b.inputs["Subsurface Scale"].default_value = (1.0, 0.42, 0.22), 6.0
    t.l((b, 0), (out, "Surface"))
    return mat
