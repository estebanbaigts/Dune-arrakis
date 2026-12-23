"""Wind-blown sand for the Arrakis erg (Cycles).

Two phenomena, both driven by the real terrain and by a time value so they
can be animated later:

1. Spindrift: on a windy day the crests "smoke". Grains leave the brink of
   the dune, stream downwind over the slip face and the finest fraction stays
   aloft as a veil that widens and thins. Emitters are found on the actual
   heightfield (convex brinks with a lee drop downwind); each veil is a
   continuous procedural density in a box aligned with the wind (sheet
   leaving the brink, gusts, streamers, turbulence), with grey extinction,
   a coloured albedo and a three-lobe phase function of large grains.
   Render cost on a CPU: Cycles spends ~11 s per veil building its volume
   majorants whatever the resolution, then the sampling itself; the render
   script can render the veils at half resolution (they are soft) and lay
   them over the full-resolution ground.

2. Drift: saltating sand moves in a layer a few centimetres thick, gathered in
   braided streamers ("sand snakes") that run along the wind. Rendered as thin
   translucent sheets draped on the surface around the camera, with streamers
   advected along the wind.

Physical scales follow the aeolian literature: saltation stays within ~1-30 cm
of the bed and moves at one third to one half of the wind speed; dune sand is
~0.25 mm. Wind blows towards +X (Blender), as in the dune simulation.
"""
from __future__ import annotations

import math

import bpy
import numpy as np
from mathutils import Vector
from scipy.ndimage import gaussian_filter, maximum_filter

import arrakis_layout as L
from bl_nodes import Tree, set_modifier_inputs, socket

PLANET_RADIUS = 6.0e6


# --------------------------------------------------------------- terrain
class Terrain:
    """Hero heightfield (2 m / px, row 0 = south) with planet curvature."""

    def __init__(self, path):
        self.h = np.load(path).astype(np.float32)
        self.n = self.h.shape[0]
        self.step = L.HERO_EXTENT / self.n

    def height(self, x, y):
        f = (np.asarray(x) + L.HERO_EXTENT / 2) / self.step - 0.5
        g = (np.asarray(y) + L.HERO_EXTENT / 2) / self.step - 0.5
        j0 = np.clip(np.floor(f).astype(int), 0, self.n - 2)
        i0 = np.clip(np.floor(g).astype(int), 0, self.n - 2)
        tx = np.clip(f - j0, 0, 1)
        ty = np.clip(g - i0, 0, 1)
        h = self.h
        a = h[i0, j0] * (1 - tx) + h[i0, j0 + 1] * tx
        b = h[i0 + 1, j0] * (1 - tx) + h[i0 + 1, j0 + 1] * tx
        return a * (1 - ty) + b * ty - (np.asarray(x) ** 2 + np.asarray(y) ** 2) / (2 * PLANET_RADIUS)

    def crest_score(self):
        """Brinks exposed to the wind: convex, with the ground falling away downwind."""
        h = self.h
        convex = h - gaussian_filter(h, 5)
        lee = np.roll(h, 2, axis=1) - np.roll(h, -4, axis=1)      # h(x-4m) - h(x+8m): drop downwind (+x)
        score = np.clip(convex, 0, None) * np.clip(lee / 5.0, 0, 1.5)
        return gaussian_filter(score, 1.0)


# --------------------------------------------------------------- emitters
def crest_emitters(terrain, cam, count=48, near=60.0, far=2600.0, spacing=55.0, seed=3, percentile=97.5):
    """Strongest crest points visible from `cam`, at least `spacing` apart."""
    score = terrain.crest_score()
    win = max(int(spacing / terrain.step), 3)
    peaks = (score == maximum_filter(score, size=win)) & (score > np.percentile(score, percentile))
    iy, ix = np.nonzero(peaks)
    xs = -L.HERO_EXTENT / 2 + (ix + 0.5) * terrain.step
    ys = -L.HERO_EXTENT / 2 + (iy + 0.5) * terrain.step
    s = score[iy, ix]
    # inside the camera's horizontal field of view, at a useful distance
    fwd = cam.matrix_world.to_3x3() @ Vector((0, 0, -1))
    fx, fy = fwd.x, fwd.y
    norm = math.hypot(fx, fy) or 1.0
    fx, fy = fx / norm, fy / norm
    dx, dy = xs - cam.location.x, ys - cam.location.y
    dist = np.hypot(dx, dy)
    cos_a = (dx * fx + dy * fy) / np.maximum(dist, 1e-3)
    hfov = cam.data.angle_x if cam.data.sensor_fit != "VERTICAL" else cam.data.angle
    keep = (dist > near) & (dist < far) & (cos_a > math.cos(hfov / 2 + 0.25))
    xs, ys, s, dist = xs[keep], ys[keep], s[keep], dist[keep]
    # rank: strong crests first, slightly favouring the nearer ones
    rank = s / (1.0 + dist / 1500.0)
    order = np.argsort(-rank)[:count]
    rng = np.random.default_rng(seed)
    out = []
    for k in order:
        out.append(dict(x=float(xs[k]), y=float(ys[k]), z=float(terrain.height(xs[k], ys[k])),
                        strength=float(np.clip(s[k] / np.percentile(s, 90), 0.35, 1.0)),
                        phase=float(rng.random()), dist=float(dist[k])))
    return out


# --------------------------------------------------------------- veils
def brink_tangent(terrain, e, r=18.0):
    """Direction of the ridge through an emitter, as dx/dy (0 = brink running
    north-south, square to the wind). The ridge continues where the ground
    stays highest on both sides of the crest point."""
    best, best_h = 0.0, -1e9
    for ang in np.linspace(-0.9, 0.9, 37):            # angle from +y
        dx, dy = math.sin(ang) * r, math.cos(ang) * r
        hh = float(terrain.height(e["x"] + dx, e["y"] + dy) + terrain.height(e["x"] - dx, e["y"] - dy))
        if hh > best_h:
            best, best_h = ang, hh
    return float(np.clip(math.tan(best), -1.0, 1.0))


def veil_density(t, pos, s, phase, obliq, clock, speed, peak):
    """Spindrift as a continuous density field, in the veil's own metres.

    x runs downwind from the emitter, y along the crest, z up from the crest.
    The sheet leaves the brink thin and dense, climbs a few metres where the
    flow separates, then thickens, curls and thins downwind (e-folding length
    grows with the wind). Gusts travel downwind with the grains and the sheet
    is fibrous: noise stretched along the wind, advected at ~0.55 x wind speed.

    `t` wraps any node tree (the nodes used exist in geometry and shader
    trees); the other arguments are sockets or numbers. Returns the socket of
    the extinction coefficient (1/m).
    """
    p = t.n("ShaderNodeSeparateXYZ", "Local")
    t.l(pos, (p, 0))
    drift = t.math("MULTIPLY", t.math("MULTIPLY", speed, 0.55), clock, label="Drift m")
    a0 = t.math("SUBTRACT", (p, "X"), t.math("MULTIPLY", (p, "Y"), obliq), label="From Brink")

    def noise(vec_xyz, label, detail=2.0, rough=0.5):
        v = t.n("ShaderNodeCombineXYZ", label + " Coords")
        for k, comp in enumerate(vec_xyz):
            t._feed(v.inputs[k], comp)
        nz = t.n("ShaderNodeTexNoise", label, noise_dimensions="3D")
        nz.inputs["Scale"].default_value = 1.0
        nz.inputs["Detail"].default_value = detail
        nz.inputs["Roughness"].default_value = rough
        t.l((v, 0), (nz, "Vector"))
        return nz

    # turbulence: a domain warp whose reach grows downwind (the sheet curls);
    # it travels with the grains and turns over in a few seconds (third axis)
    adv = t.math("SUBTRACT", a0, drift)
    slide = t.math("ADD", t.math("MULTIPLY", phase, 10.0), t.math("MULTIPLY", clock, 0.22))
    warp = noise((t.math("MULTIPLY", adv, 0.03), t.math("MULTIPLY", (p, "Y"), 0.05),
                  t.math("ADD", t.math("MULTIPLY", (p, "Z"), 0.08), slide)), "Turbulence", detail=1.0)
    wsep = t.n("ShaderNodeSeparateXYZ", "Warp")
    t.l((warp, "Color"), (wsep, 0))
    grow = t.math("ADD", 1.0, t.math("MULTIPLY", t.math("MAXIMUM", a0, 0.0), 0.10), label="Warp Reach")

    def warped(base, chan, k):
        return t.math("ADD", base, t.math("MULTIPLY", t.math("MULTIPLY", t.math("SUBTRACT", (wsep, chan), 0.5), grow), k))
    a = warped(a0, "X", 1.0)
    c = warped((p, "Y"), "Y", 2.0)
    h = warped((p, "Z"), "Z", 1.2)
    ap = t.math("MAXIMUM", a, 0.0, label="Downwind")
    # along the wind: born at the brink, e-folding length 6 m + 1.6 s
    fold = t.math("ADD", 6.0, t.math("MULTIPLY", speed, 1.6), label="Fold Length")
    along = t.math("MULTIPLY", t.map_range(a, -1.5, 1.5), t.math("EXPONENT", t.math("DIVIDE", t.math("MULTIPLY", ap, -1.0), fold)),
                   label="Along Envelope")
    # vertical: the separated sheet climbs to R metres, sinks slowly, thickens
    rise = t.math("ADD", 1.2, t.math("MULTIPLY", s, 3.0), label="Rise")
    zc = t.math("SUBTRACT", t.math("MULTIPLY", rise, t.math("SUBTRACT", 1.0, t.math("EXPONENT", t.math("DIVIDE", ap, -8.0)))),
                t.math("MULTIPLY", ap, 0.03), label="Sheet Height")
    dz = t.math("SUBTRACT", h, zc)
    sz = t.math("ADD", 0.4, t.math("MULTIPLY", ap, 0.10), label="Sheet Thickness")
    core = t.math("EXPONENT", t.math("MULTIPLY", t.math("POWER", t.math("DIVIDE", dz, sz), 2.0), -1.0), label="Core")
    # the finest fraction diffuses up out of the sheet: a soft halo, short-lived
    halo = t.math("MULTIPLY", t.math("MULTIPLY", t.math("EXPONENT", t.math("DIVIDE", t.math("ABSOLUTE", dz), t.math(
        "MULTIPLY", t.math("ADD", 0.6, t.math("MULTIPLY", ap, 0.12)), -1.0))), 0.2), t.map_range(ap, 0.0, 8.0), label="Halo")
    vert = t.math("ADD", core, halo, label="Vertical Profile")
    # across: a curtain along the crest that widens downwind
    half = t.math("ADD", t.math("ADD", 10.0, t.math("MULTIPLY", s, 20.0)), t.math("MULTIPLY", ap, 0.25), label="Half Width")
    across = t.map_range(t.math("ABSOLUTE", c), half, t.math("MULTIPLY", half, 0.55), label="Across Envelope")
    # gusts: puffs that travel with the grains
    cadv = t.math("SUBTRACT", a, drift)
    gust = noise((t.math("MULTIPLY", cadv, 0.05), t.math("MULTIPLY", c, 0.04),
                  t.math("ADD", t.math("MULTIPLY", phase, 7.0), 3.0)), "Gusts", detail=0.0)
    gusts = t.map_range((gust, "Factor"), 0.35, 0.7, 0.12, 1.0, label="Gust Factor")
    # streamers: the brink sheds the sand in separate fingers a few metres
    # apart, long along the wind; they blur into one haze as they diffuse
    fib = noise((t.math("MULTIPLY", cadv, 0.03), t.math("MULTIPLY", c, 0.35), t.math("MULTIPLY", h, 0.6)), "Streamers",
                detail=2.0, rough=0.55)
    fibres = t.map_range((fib, "Factor"), 0.35, 0.7, 0.05, 1.0, label="Streamer Factor")
    fine = noise((t.math("MULTIPLY", cadv, 0.12), t.math("MULTIPLY", c, 1.6), t.math("MULTIPLY", h, 2.2)), "Fine Fibres",
                 detail=1.0)
    fines = t.map_range((fine, "Factor"), 0.35, 0.7, 0.5, 1.0, label="Fine Factor")
    texture = t.mix_float(t.map_range(ap, 0.0, 70.0), t.math("MULTIPLY", fibres, fines), 0.45, label="Diffusion")
    # keep clear of the box faces, so the volume never shows its bounds
    half_box = t.math("ADD", t.math("ADD", 16.0, t.math("MULTIPLY", s, 20.0)), t.math("MULTIPLY", fold, 0.75))
    fade = t.math("MULTIPLY", t.map_range((p, "X"), t.math("MULTIPLY", fold, 2.9), t.math("MULTIPLY", fold, 2.3)),
                  t.map_range(t.math("ABSOLUTE", (p, "Y")), t.math("SUBTRACT", half_box, 0.5), t.math("SUBTRACT", half_box, 5.0)))
    fade = t.math("MULTIPLY", fade, t.math("MULTIPLY", t.map_range((p, "Z"), 15.5, 11.0), t.map_range((p, "Z"), -7.5, -5.0)),
                  label="Box Fade")
    dens = t.math("MULTIPLY", peak, s)
    for f in (along, vert, across, gusts, texture, fade):
        dens = t.math("MULTIPLY", dens, f)
    # an exact zero outside the veil keeps the voxel grid sparse
    return t.math("MAXIMUM", t.math("SUBTRACT", dens, 0.0004), 0.0, label="Extinction")


def _drive_share(node):
    """Value node that follows the width of the render: 1 at 4K, 0.68 at 1080p,
    0.52 at a quarter of 4K. A plain expression: no permission needed."""
    drv = node.outputs[0].driver_add("default_value").driver
    drv.type = "SCRIPTED"
    for name, path in (("w", "render.resolution_x"), ("p", "render.resolution_percentage")):
        v = drv.variables.new()
        v.name, v.type = name, "CONTEXT_PROP"
        v.targets[0].context_property = "ACTIVE_SCENE"
        v.targets[0].data_path = path
    drv.expression = "min(1.0, 0.36 + 0.64 * w * p / 384000.0)"


def _veil_group():
    """GN_SandVeil: evaluates veil_density on a voxel grid (Volume Cube).

    Baking the field once per frame, instead of evaluating ~90 shader nodes at
    every step of every ray, is what makes an animation affordable. The wind
    runs with the timeline (Scene Time) plus `Time Offset`, so pressing play
    in Blender animates the veils."""
    name = "GN_SandVeil"
    ng = bpy.data.node_groups.get(name)
    if ng is not None:
        return ng
    ng = bpy.data.node_groups.new(name, "GeometryNodeTree")
    socket(ng, "Geometry", "INPUT", "NodeSocketGeometry")
    socket(ng, "Strength", "INPUT", "NodeSocketFloat", 1.0, 0.0, 2.0)
    socket(ng, "Phase", "INPUT", "NodeSocketFloat", 0.0)
    socket(ng, "Brink Tan", "INPUT", "NodeSocketFloat", 0.0, -2.0, 2.0)
    socket(ng, "Wind Speed", "INPUT", "NodeSocketFloat", 12.0, 0.0, 60.0)
    socket(ng, "Time Offset", "INPUT", "NodeSocketFloat", 0.0)
    socket(ng, "Extinction", "INPUT", "NodeSocketFloat", 0.5, 0.0, 10.0)
    socket(ng, "Min", "INPUT", "NodeSocketVector")
    socket(ng, "Max", "INPUT", "NodeSocketVector")
    for ax in "XYZ":
        socket(ng, f"Voxels {ax}", "INPUT", "NodeSocketInt", 64, 2, 2048)
    socket(ng, "Material", "INPUT", "NodeSocketMaterial")
    socket(ng, "Geometry", "OUTPUT", "NodeSocketGeometry")
    t = Tree(ng)
    gin = t.n("NodeGroupInput", "In")
    gout = t.n("NodeGroupOutput", "Out")
    stime = t.n("GeometryNodeInputSceneTime", "Scene Time")
    clock = t.math("ADD", (stime, "Seconds"), (gin, "Time Offset"), label="Wind Time")
    pos = t.n("GeometryNodeInputPosition", "Voxel Position")
    dens = veil_density(t, (pos, 0), (gin, "Strength"), (gin, "Phase"), (gin, "Brink Tan"), clock,
                        (gin, "Wind Speed"), (gin, "Extinction"))
    cube = t.n("GeometryNodeVolumeCube", "Veil Grid")
    t.l(dens, (cube, "Density"))
    t.l((gin, "Min"), (cube, "Min"))
    t.l((gin, "Max"), (cube, "Max"))
    # the full grid is meant for a 4K picture: a smaller render gets a coarser
    # one (half at 25 %, 8 x fewer voxels), the viewport half of that again, so
    # that the timeline can play
    seen = t.n("GeometryNodeIsViewport", "Is Viewport")
    size = t.n("ShaderNodeValue", "Share for this Picture")
    _drive_share(size)
    share = t.math("MULTIPLY", (size, 0), t.math("SUBTRACT", 1.0, t.math("MULTIPLY", (seen, 0), 0.5)), label="Resolution Share")
    for ax in "XYZ":
        t.l(t.math("MAXIMUM", t.math("MULTIPLY", (gin, f"Voxels {ax}"), share), 8.0), (cube, f"Resolution {ax}"))
    setm = t.n("GeometryNodeSetMaterial", "Veil Material")
    t.l((cube, "Volume"), (setm, "Geometry"))
    t.l((gin, "Material"), (setm, "Material"))
    t.l((setm, "Geometry"), (gout, "Geometry"))
    return ng


def veil_material(bank=False):
    """Optics of airborne sand; the density comes from the voxel grid.

    bank: thick enough to shade itself. Cycles follows the light from grain to grain two or three times, in a real bank it
    goes on through dozens, mostly forwards. So the light on its way in is weakened less than the view is (diffusion in a
    cloud: sqrt(3 (1 - albedo) (1 - albedo x mean cosine)) of the extinction), least in the red: its shadows stay warm."""
    name = "MAT_SandBank" if bank else "MAT_SpindriftVeil"
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    t = Tree(nt)
    grid = t.n("ShaderNodeAttribute", "Grid Density", attribute_name="density", attribute_type="GEOMETRY")
    dens = (grid, "Fac")
    # grains are far larger than the wavelength. Extinction is grey: the
    # absorption takes (1 - albedo) of the density, the scattering the rest,
    # so the colour lives in the single-scattering albedo (lower in the blue:
    # iron-oxide coatings). Phase function of large irregular grains, three
    # Henyey-Greenstein lobes: forward diffraction, a broad lobe of light
    # refracted through the grains and a backward lobe (the same shadow-hiding
    # opposition effect as on the sand surface), so a veil lit from behind the
    # camera keeps the brightness of the sand instead of turning to soot.
    albedo = (0.9, 0.76, 0.58, 1.0)
    seen, lobes = dens, []
    if bank:
        light = t.n("ShaderNodeLightPath", "Light On Its Way")
        seen = t.math("MULTIPLY", dens, t.math("SUBTRACT", 1.0, (light, "Is Shadow Ray")), label="Scatters")
    for label, g, wgt in (("Diffraction Lobe", 0.85, 0.45), ("Broad Lobe", 0.3, 0.4), ("Backward Lobe", -0.4, 0.15)):
        sc_ = t.n("ShaderNodeVolumeScatter", label)
        sc_.inputs["Color"].default_value = albedo
        sc_.inputs["Anisotropy"].default_value = g
        t.l(t.math("MULTIPLY", seen, wgt), sc_.inputs["Density"])
        lobes.append(sc_)
    ab = t.n("ShaderNodeVolumeAbsorption", "Grain Absorption")
    ab.inputs["Color"].default_value = albedo
    if bank:
        mix = t.n("ShaderNodeMix", "Weakened Less", data_type="RGBA")
        t.l((light, "Is Shadow Ray"), mix.inputs["Factor"])
        mix.inputs[6].default_value = albedo
        mix.inputs[7].default_value = (1 - 0.47, 1 - 0.63, 1 - 0.75, 1.0)
        t.l(mix.outputs[2], ab.inputs["Color"])
    t.l(dens, ab.inputs["Density"])
    vol = ab
    for k, lobe in enumerate(lobes):
        add = t.n("ShaderNodeAddShader", "Sand Veil" if k == len(lobes) - 1 else f"Add Lobe {k}")
        t.l((vol, 0), add.inputs[0])
        t.l((lobe, 0), add.inputs[1])
        vol = add
    out = t.n("ShaderNodeOutputMaterial", "Output")
    t.l((vol, 0), (out, "Volume"))
    return mat


def drift_material(layer, opacity, wind):
    """Sand snakes: saltating grains gathered in thin sinuous streamers that
    run over the ripples. An airborne grain has no slope: it faces the sun
    whatever the ground under it does, so the sheet is shaded with the sun
    direction as its normal (terrain shadows still fall on it)."""
    name = f"MAT_SandDrift_{layer}"
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    t = Tree(nt)
    geo = t.n("ShaderNodeNewGeometry", "Geometry")
    clock = t.n("ShaderNodeValue", "Wind Time")          # seconds, driven by the timeline
    sep = t.n("ShaderNodeSeparateXYZ", "Position")
    t.l((geo, "Position"), (sep, 0))
    run = t.math("SUBTRACT", (sep, "X"), t.math("MULTIPLY", (clock, 0), wind * (0.40 - 0.05 * layer)), label="Along Wind")
    y = (sep, "Y")

    def noise(x_, y_, z_, label, detail=1.0):
        v = t.n("ShaderNodeCombineXYZ", label + " Coords")
        for k, comp in enumerate((x_, y_, z_)):
            t._feed(v.inputs[k], comp)
        nz = t.n("ShaderNodeTexNoise", label, noise_dimensions="3D")
        nz.inputs["Scale"].default_value = 1.0
        nz.inputs["Detail"].default_value = detail
        t.l((v, 0), (nz, "Vector"))
        return (nz, "Factor")

    def turn(rate, seed):
        return t.math("ADD", t.math("MULTIPLY", (clock, 0), rate), seed + 7.3 * layer)
    # the snakes wander sideways, and change shape as they run
    sway = t.math("MULTIPLY", t.math("SUBTRACT", noise(t.math("MULTIPLY", run, 0.09), t.math("MULTIPLY", y, 0.12),
                                                       turn(0.25, 0.0), "Meander"), 0.5), 4.5)
    yy = t.math("ADD", y, sway, label="Across Wind")
    n1 = noise(t.math("MULTIPLY", run, 0.10), t.math("MULTIPLY", yy, 0.85), turn(0.30, 11.0), "Streamers", 2.0)
    ridge = t.math("SUBTRACT", 1.0, t.math("MULTIPLY", t.math("ABSOLUTE", t.math("SUBTRACT", n1, 0.5)), 5.0), label="Ridge")
    # each snake is a bundle of threads, a hand apart
    threads = noise(t.math("MULTIPLY", run, 0.55), t.math("MULTIPLY", yy, 6.5), turn(0.9, 31.0), "Threads", 2.0)
    snakes = t.math("MULTIPLY", t.map_range(ridge, 0.42, 1.0), t.map_range(threads, 0.36, 0.66, 0.12, 1.0), label="Snakes")
    # gusts: broad patches where the wind passes the threshold of motion
    gust = t.map_range(noise(t.math("MULTIPLY", run, 0.050), t.math("MULTIPLY", y, 0.095), turn(0.10, 23.0), "Gusts"),
                       0.44, 0.60, label="Gust Patches")
    # hardly anything between the snakes: there one must see the ripples
    body = t.math("MULTIPLY", t.math("ADD", 0.03, t.math("MULTIPLY", snakes, 0.97)), gust, label="Moving Sand")
    # fade out towards the rim of the sheet
    rim = t.n("ShaderNodeAttribute", "Rim Fade", attribute_name="fade", attribute_type="GEOMETRY")
    fac = t.math("MULTIPLY", t.math("MULTIPLY", body, opacity), (rim, "Fac"), label="Opacity")
    sun = t.n("ShaderNodeCombineXYZ", "Sun Direction")
    sand = t.n("ShaderNodeBsdfDiffuse", "Airborne Sand")
    # close to the ground the grains shade one another; the few that fly higher are in full sun
    sand.inputs["Color"].default_value = ((0.36, 0.255, 0.155, 1.0), (0.48, 0.35, 0.22, 1.0), (0.66, 0.50, 0.33, 1.0))[layer]
    t.l((sun, 0), (sand, "Normal"))
    clear = t.n("ShaderNodeBsdfTransparent", "Air")
    mix = t.n("ShaderNodeMixShader", "Coverage")
    t.l(fac, mix.inputs[0])
    t.l((clear, 0), mix.inputs[1])
    t.l((sand, 0), mix.inputs[2])
    out = t.n("ShaderNodeOutputMaterial", "Output")
    t.l((mix, 0), (out, "Surface"))
    return mat


def drive_seconds(socket_owner, fps, offset=0.0):
    """Value node that follows the timeline, in seconds. A plain expression of
    `frame`: Blender runs it without the Auto Run Python permission."""
    out = socket_owner.outputs[0]
    out.driver_remove("default_value")
    drv = out.driver_add("default_value").driver
    drv.type = "SCRIPTED"
    drv.expression = f"frame / {float(fps)!r} + {float(offset)!r}"


# --------------------------------------------------------------- objects
def fx_collection(name="FX_Wind"):
    coll = bpy.data.collections.get(name)
    if coll is None:
        coll = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(coll)
    return coll


def build_spindrift(terrain, cam, time=0.0, wind=11.0, count=48, density=1.0, detail=1.0, emitters=None, spacing=55.0,
                    percentile=97.5):
    """Smoking crests for the shot seen by `cam`: one GN_SandVeil per emitter.

    Voxels follow the distance (about two final pixels wide) and the shape of
    the sheet: long along the wind, fine across and above. `detail` scales the
    resolution. Returns the emitters used."""
    coll = fx_collection()
    for obj in [o for o in coll.objects if o.name.startswith("FX_Spindrift")]:
        bpy.data.objects.remove(obj)
    if emitters is None:
        emitters = crest_emitters(terrain, cam, count=count, spacing=spacing, percentile=percentile)
    mat = veil_material()
    ng = _veil_group()
    fold = 6.0 + 1.6 * wind
    voxels = 0
    for k, e in enumerate(emitters):
        s = e["strength"]
        e["tan"] = brink_tangent(terrain, e)
        length = 3.0 * fold
        half = 16.0 + 20.0 * s + 0.25 * length
        skew = half * abs(e["tan"])
        lo, hi = (-8.0 - skew, -half, -8.0), (length + skew, half, 16.0)
        # about four pixels of a 4K frame (40 mm lens): fibres survive at range
        unit = max(0.22, e["dist"] * 0.001) / detail
        cell = (2.6 * unit, 1.1 * unit, 0.9 * unit)
        res = [int(np.clip(math.ceil((hi[i] - lo[i]) / cell[i]), 8, 700)) for i in range(3)]
        voxels += res[0] * res[1] * res[2]
        name = f"FX_Spindrift_{k:02d}"
        me = bpy.data.meshes.get(name) or bpy.data.meshes.new(name)
        obj = bpy.data.objects.new(name, me)
        obj.location = (e["x"], e["y"], e["z"])
        coll.objects.link(obj)
        mod = obj.modifiers.new("Sand Veil", "NODES")
        mod.node_group = ng
        set_modifier_inputs(mod, Strength=s, Phase=e["phase"], Extinction=0.5 * density, Min=lo, Max=hi, Material=mat,
                            **{"Brink Tan": e["tan"], "Wind Speed": wind, "Time Offset": time,
                               "Voxels X": res[0], "Voxels Y": res[1], "Voxels Z": res[2]})
    print(f"veils: {len(emitters)} grids, {voxels / 1e6:.1f} M voxels")
    return emitters


def build_drift(terrain, cam, time=0.0, wind=11.0, radius=130.0, cell=1.0, sun=None):
    """Saltation sheets draped on the sand in front of the camera."""
    coll = fx_collection()
    fwd = cam.matrix_world.to_3x3() @ Vector((0, 0, -1))
    norm = math.hypot(fwd.x, fwd.y) or 1.0
    cx = cam.location.x + fwd.x / norm * radius * 0.75
    cy = cam.location.y + fwd.y / norm * radius * 0.75
    n = int(2 * radius / cell) + 1
    gx, gy = np.meshgrid(np.linspace(cx - radius, cx + radius, n), np.linspace(cy - radius, cy + radius, n))
    gz = terrain.height(gx, gy)
    edge = np.maximum(np.abs(gx - cx), np.abs(gy - cy)) / radius
    fade = np.clip((1.0 - edge) / 0.3, 0, 1).astype(np.float32)
    idx = np.arange(n * n).reshape(n, n)
    quads = np.stack([idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:], idx[1:, :-1]], -1).reshape(-1, 4)
    fps = bpy.context.scene.render.fps
    # height above the sand and peak opacity of each sheet
    for k, (hgt, op) in enumerate([(0.05, 0.80), (0.11, 0.42), (0.22, 0.20)]):
        name = f"FX_SandDrift_{k}"
        me = bpy.data.meshes.get(name) or bpy.data.meshes.new(name)
        me.clear_geometry()
        verts = np.stack([gx, gy, gz + hgt], -1).reshape(-1, 3).astype(np.float32)
        me.vertices.add(len(verts))
        me.vertices.foreach_set("co", verts.ravel())
        me.loops.add(quads.size)
        me.loops.foreach_set("vertex_index", quads.ravel().astype(np.int32))
        me.polygons.add(len(quads))
        me.polygons.foreach_set("loop_start", (np.arange(len(quads)) * 4).astype(np.int32))
        me.attributes.new("fade", "FLOAT", "POINT").data.foreach_set("value", fade.ravel())
        me.update()
        me.shade_smooth()
        obj = bpy.data.objects.get(name) or bpy.data.objects.new(name, me)
        obj.data = me
        if obj.name not in coll.objects:
            coll.objects.link(obj)
        mat = drift_material(k, op, wind)
        drive_seconds(mat.node_tree.nodes["Wind Time"], fps, time)
        if sun is not None:
            for i in range(3):
                mat.node_tree.nodes["Sun Direction"].inputs[i].default_value = sun[i]
        me.materials.clear()
        me.materials.append(mat)
        obj.visible_shadow = False
    return coll
