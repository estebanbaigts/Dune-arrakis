"""Geometry Nodes for the erg: one node group builds every terrain chunk.

GN_ErgSurface
    Builds a chunk procedurally: a grid of `Resolution` x `Resolution`
    vertices, `Size` metres wide, centred on (Center X, Center Y) in world
    space, displaced by the erg heightmap (cubic sampling of a 16-bit image).
    Optional layers, all art-directable from the modifier panel:
      - Hero Sink   : lowers the far field under the hero square (no z-fight)
      - Planet Radius: curvature drop d^2 / 2R, so the horizon falls away
      - Ripple *    : geometric megaripples for foreground patches
    Writes two UV maps: UVMap (erg-wide 0..1, for macro maps) and
    UV_Chunk (0..1 per chunk, for per-chunk baked maps).
"""
from __future__ import annotations

import bpy

from bl_nodes import Tree, socket


def build_erg_surface() -> bpy.types.NodeTree:
    name = "GN_ErgSurface"
    if name in bpy.data.node_groups:
        bpy.data.node_groups.remove(bpy.data.node_groups[name])
    ng = bpy.data.node_groups.new(name, "GeometryNodeTree")
    ng.is_modifier = True
    socket(ng, "Geometry", "INPUT", "NodeSocketGeometry")
    socket(ng, "Center X", "INPUT", "NodeSocketFloat", 0.0)
    socket(ng, "Center Y", "INPUT", "NodeSocketFloat", 0.0)
    socket(ng, "Size", "INPUT", "NodeSocketFloat", 1024.0, 1.0)
    socket(ng, "Resolution", "INPUT", "NodeSocketInt", 257, 2, 4097)
    socket(ng, "Height Map", "INPUT", "NodeSocketImage")
    socket(ng, "Map Extent", "INPUT", "NodeSocketFloat", 8192.0, 1.0)
    socket(ng, "Height Min", "INPUT", "NodeSocketFloat", 0.0)
    socket(ng, "Height Max", "INPUT", "NodeSocketFloat", 250.0)
    socket(ng, "Hero Extent", "INPUT", "NodeSocketFloat", 0.0, 0.0)
    socket(ng, "Hero Sink", "INPUT", "NodeSocketFloat", 0.0)
    socket(ng, "Planet Radius", "INPUT", "NodeSocketFloat", 6.0e6, 1.0)
    socket(ng, "Ripple Height", "INPUT", "NodeSocketFloat", 0.0, 0.0)
    socket(ng, "Ripple Wavelength", "INPUT", "NodeSocketFloat", 0.9, 0.01)
    socket(ng, "Material", "INPUT", "NodeSocketMaterial")
    socket(ng, "Geometry", "OUTPUT", "NodeSocketGeometry")

    t = Tree(ng)
    gin = t.n("NodeGroupInput", "In", loc=(-1400, 0))
    gout = t.n("NodeGroupOutput", "Out", loc=(1600, 0))

    grid = t.n("GeometryNodeMeshGrid", "Chunk Grid", loc=(-1100, 300))
    t.l((gin, "Size"), (grid, "Size X"))
    t.l((gin, "Size"), (grid, "Size Y"))
    t.l((gin, "Resolution"), (grid, "Vertices X"))
    t.l((gin, "Resolution"), (grid, "Vertices Y"))

    pos = t.n("GeometryNodeInputPosition", "Position", loc=(-1100, -100))
    sep = t.n("ShaderNodeSeparateXYZ", "Local XY", loc=(-900, -100))
    t.l((pos, 0), (sep, 0))
    wx = t.math("ADD", sep.outputs["X"], gin.outputs["Center X"], label="World X")
    wy = t.math("ADD", sep.outputs["Y"], gin.outputs["Center Y"], label="World Y")

    # erg-wide UV: (world + extent/2) / extent
    half = t.math("MULTIPLY", gin.outputs["Map Extent"], 0.5, label="Half Extent")
    u = t.math("DIVIDE", t.math("ADD", wx, half), gin.outputs["Map Extent"], label="U")
    v = t.math("DIVIDE", t.math("ADD", wy, half), gin.outputs["Map Extent"], label="V")
    uvw = t.n("ShaderNodeCombineXYZ", "Erg UV")
    t.l(u, (uvw, "X"))
    t.l(v, (uvw, "Y"))

    img = t.n("GeometryNodeImageTexture", "Sample Height", interpolation="Cubic", extension="EXTEND")
    t.l((gin, "Height Map"), (img, "Image"))
    t.l((uvw, 0), (img, "Vector"))
    rgb = t.n("FunctionNodeSeparateColor", "Height R")
    t.l((img, "Color"), (rgb, 0))
    rng = t.math("SUBTRACT", gin.outputs["Height Max"], gin.outputs["Height Min"], label="Range")
    z = t.math("MULTIPLY_ADD", rgb.outputs[0], rng, gin.outputs["Height Min"], label="Height")

    # far field sinks under the hero square (smooth over 250 m at the border)
    edge = t.math(
        "SUBTRACT",
        t.math("MAXIMUM", t.math("ABSOLUTE", wx), t.math("ABSOLUTE", wy)),
        t.math("MULTIPLY", gin.outputs["Hero Extent"], 0.5),
        label="Hero Edge Distance",
    )
    inside = t.map_range(edge, 0.0, -250.0, 0.0, 1.0, label="Inside Hero")
    z = t.math("SUBTRACT", z, t.math("MULTIPLY", inside, gin.outputs["Hero Sink"]), label="Sunk")

    # planet curvature
    r2 = t.math("ADD", t.math("MULTIPLY", wx, wx), t.math("MULTIPLY", wy, wy), label="R2")
    drop = t.math("DIVIDE", r2, t.math("MULTIPLY", gin.outputs["Planet Radius"], 2.0), label="Curvature Drop")
    z = t.math("SUBTRACT", z, drop, label="Curved")

    # foreground megaripples: sinuous asymmetric crests across the wind (+X)
    wpos = t.n("ShaderNodeCombineXYZ", "World Pos")
    t.l(wx, (wpos, "X"))
    t.l(wy, (wpos, "Y"))
    warp = t.n("ShaderNodeTexNoise", "Ripple Warp", noise_dimensions="2D")
    warp.inputs["Scale"].default_value = 0.08
    warp.inputs["Detail"].default_value = 3.0
    t.l((wpos, 0), (warp, "Vector"))
    phase_x = t.math(
        "ADD",
        wx,
        t.math("MULTIPLY", t.math("SUBTRACT", warp.outputs["Factor"], 0.5), 9.0),
        label="Ripple Phase",
    )
    ph = t.math("DIVIDE", phase_x, gin.outputs["Ripple Wavelength"])
    frac = t.math("FRACT", ph)
    # asymmetric profile: 75 % gentle stoss, 25 % steep lee
    rise = t.math("DIVIDE", frac, 0.75)
    fall = t.math("DIVIDE", t.math("SUBTRACT", 1.0, frac), 0.25)
    saw = t.math("MINIMUM", rise, fall, label="Ripple Profile")
    amp_n = t.n("ShaderNodeTexNoise", "Ripple Amplitude", noise_dimensions="2D")
    amp_n.inputs["Scale"].default_value = 0.03
    t.l((wpos, 0), (amp_n, "Vector"))
    amp = t.math("MULTIPLY", gin.outputs["Ripple Height"], t.map_range(amp_n.outputs["Factor"], 0.3, 0.7, 0.35, 1.0))
    z = t.math("ADD", z, t.math("MULTIPLY", saw, amp), label="Final Height")

    newpos = t.n("ShaderNodeCombineXYZ", "New Position")
    t.l((sep, "X"), (newpos, "X"))
    t.l((sep, "Y"), (newpos, "Y"))
    t.l(z, (newpos, "Z"))
    setp = t.n("GeometryNodeSetPosition", "Displace", loc=(700, 300))
    t.l((grid, "Mesh"), (setp, "Geometry"))
    t.l((newpos, 0), (setp, "Position"))

    st_uv = t.n("GeometryNodeStoreNamedAttribute", "Store UVMap", data_type="FLOAT2", domain="CORNER")
    st_uv.inputs["Name"].default_value = "UVMap"
    t.l((setp, 0), (st_uv, "Geometry"))
    t.l((uvw, 0), (st_uv, "Value"))
    st_uv2 = t.n("GeometryNodeStoreNamedAttribute", "Store UV_Chunk", data_type="FLOAT2", domain="CORNER")
    st_uv2.inputs["Name"].default_value = "UV_Chunk"
    t.l((st_uv, 0), (st_uv2, "Geometry"))
    t.l((grid, "UV Map"), (st_uv2, "Value"))

    smooth = t.n("GeometryNodeSetShadeSmooth", "Smooth")
    t.l((st_uv2, 0), (smooth, "Mesh"))
    setm = t.n("GeometryNodeSetMaterial", "Material")
    t.l((smooth, 0), (setm, "Geometry"))
    t.l((gin, "Material"), (setm, "Material"))
    t.l((setm, 0), (gout, 0))
    return ng
