"""What the martinet is made of. Soot-brown armour worn to the metal along its edges, blades of dark titanium ribbed like feathers, a throat of
pale ceramic, burnt nozzles, smoked glass. Sand lies in every hollow.

Read from the pieces (swift_mesh): `rest` (metres, in the craft), `piece` (metres along and across the piece; third: 1 at its border), `tone`."""
from __future__ import annotations

import math

import bpy

from bl_nodes import Tree

SAND = (0.46, 0.29, 0.15)
FIRE = (1.0, 0.15, 0.022)


def _rgb(c):
    return (*c, 1.0) if isinstance(c, tuple) and len(c) == 3 else c


class Matter(Tree):
    def __init__(self, name):
        self.mat = bpy.data.materials.new("MAT_Swift_" + name)
        self.mat.use_nodes = True
        super().__init__(self.mat.node_tree)
        self.nodes.clear()

    def attr(self, name, out="Vector"):
        return self.n("ShaderNodeAttribute", attribute_name=name).outputs[out]

    def scaled(self, v, k):
        return self.vmath("MULTIPLY", v, k)

    def noise(self, v, scale, detail=3.0, rough=0.55):
        n = self.n("ShaderNodeTexNoise")
        self._feed(n.inputs["Vector"], v)
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value, n.inputs["Roughness"].default_value = scale, detail, rough
        return n.outputs["Factor"] if "Factor" in n.outputs else n.outputs["Fac"]

    def mix(self, k, a, b):
        return self.mix_color(k, _rgb(a), _rgb(b))

    def shell(self, color, rough, metal, height=None, distance=0.001, bevel=0.0, **more):
        b = self.n("ShaderNodeBsdfPrincipled")
        self._feed(b.inputs["Base Color"], _rgb(color))
        self._feed(b.inputs["Roughness"], rough)
        self._feed(b.inputs["Metallic"], metal)
        for k, v in more.items():
            self._feed(b.inputs[k.replace("_", " ")], _rgb(v))
        if height is not None:
            bump = self.n("ShaderNodeBump")
            bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = 1.0, distance
            self._feed(bump.inputs["Height"], height)
            self.l((bump, "Normal"), (b, "Normal"))
        self.l((b, 0), (self.n("ShaderNodeOutputMaterial"), "Surface"))
        return self.mat


BIG = [1.0]                                                                             # how much coarser the wear is: 1 for a craft of ten metres


def _age(t, reach=0.007, hollow=0.16):
    """Where a piece is rubbed (its edges), and where sand stays (hollows, and what faces the sky)."""
    rest, big = t.attr("rest"), BIG[0]
    if big != 1:
        rest, reach, hollow = t.scaled(rest, (1 / big,) * 3), reach * big, hollow * big
    bv = t.n("ShaderNodeBevel", samples=4)
    bv.inputs["Radius"].default_value = reach
    geo = t.n("ShaderNodeNewGeometry")
    sharp = t.math("SUBTRACT", 1.0, t.vmath("DOT_PRODUCT", (bv, 0), (geo, "Normal")))
    broad, fine = t.noise(rest, 1.7, 4.0), t.noise(rest, 34.0, 4.0, 0.65)
    edge = t.map_range(t.math("ADD", sharp, t.math("MULTIPLY", t.math("SUBTRACT", fine, 0.5), 0.16)), 0.035, 0.15)
    edge = t.math("MULTIPLY", edge, t.map_range(broad, 0.30, 0.62, 0.35, 1.0))
    ao = t.n("ShaderNodeAmbientOcclusion", samples=4)
    ao.inputs["Distance"].default_value = hollow
    deep = t.math("SUBTRACT", 1.0, ao.outputs["AO"])
    up = t.n("ShaderNodeSeparateXYZ")
    t.l((geo, "Normal"), (up, 0))
    lying = t.math("MULTIPLY", t.map_range(up.outputs[2], 0.35, 0.95), t.map_range(t.noise(t.scaled(rest, (5.0, 1.6, 5.0)), 1.6, 7.0, 0.72), 0.48, 0.80))
    dust = t.math("ADD", t.math("MULTIPLY", t.map_range(deep, 0.25, 0.85), 0.55), t.math("MULTIPLY", lying, 0.42))
    dust = t.math("MULTIPLY", dust, t.map_range(fine, 0.30, 0.60, 0.45, 1.0), clamp=True)
    flow = t.noise(t.scaled(rest, (9.0, 0.55, 9.0) if big == 1 else (9.0, 9.0, 0.55)), 1.0, 4.0)      # streaks the wind has drawn, from nose to tail; down the walls of the great ones
    return rest, edge, dust, broad, fine, flow


def _coat(name, dark, light, bare, rough, metal, worn=1.0, dusty=1.0, coat=0.0, pits=0.00025):
    t = Matter(name)
    rest, edge, dust, broad, fine, flow = _age(t)
    c = t.mix(t.math("ADD", t.math("MULTIPLY", t.attr("tone", "Fac"), 0.62), t.math("MULTIPLY", flow, 0.38)), dark, light)
    c = t.mix(t.math("MULTIPLY", t.map_range(flow, 0.56, 0.74), 0.30), c, tuple(x * 0.45 for x in dark))
    scratch = t.map_range(t.noise(t.scaled(rest, (60.0, 2.2, 60.0)), 1.0, 2.0), 0.69, 0.74)
    k = t.math("MULTIPLY", t.math("MAXIMUM", edge, t.math("MULTIPLY", scratch, 0.35)), worn, clamp=True)
    c = t.mix(k, c, bare)
    c = t.mix(t.math("MULTIPLY", dust, dusty), c, SAND)
    r = t.math("ADD", rough, t.math("MULTIPLY", t.math("SUBTRACT", flow, 0.5), 0.22))
    r = t.math("ADD", r, t.math("MULTIPLY", t.math("SUBTRACT", t.attr("tone", "Fac"), 0.5), 0.10))
    r = t.mix_float(k, r, 0.24)
    r = t.mix_float(t.math("MULTIPLY", dust, dusty), r, 0.9)
    m = t.mix_float(t.math("MULTIPLY", dust, dusty), t.mix_float(k, metal, 1.0), 0.0)
    return t.shell(c, r, m, height=t.math("ADD", fine, t.math("MULTIPLY", broad, 0.8)), distance=pits, Coat_Weight=coat, Coat_Roughness=0.25)


def _blade():
    t = Matter("blade")
    rest, edge, dust, broad, fine, flow = _age(t, reach=0.004, hollow=0.10)
    sep = t.n("ShaderNodeSeparateXYZ")
    t.l(t.attr("piece"), (sep, 0))
    along, over, rim = (t.math("ADD", (sep, k), 0.0) for k in (0, 1, 2))
    barb = t.math("SUBTRACT", along, t.math("MULTIPLY", t.math("ABSOLUTE", over), 1.25))          # lines that leave the quill at a slant
    fineb = t.math("SINE", t.math("MULTIPLY", barb, math.tau / 0.014))
    cell = t.math("FRACT", t.math("DIVIDE", barb, 0.105))
    groove = t.map_range(t.math("ABSOLUTE", t.math("SUBTRACT", cell, 0.5)), 0.455, 0.5)
    which = t.n("ShaderNodeTexWhiteNoise", noise_dimensions="2D")
    comb = t.n("ShaderNodeCombineXYZ")
    t.l(t.math("FLOOR", t.math("DIVIDE", barb, 0.105)), (comb, 0))
    t.l(t.math("ADD", t.math("SIGN", over), t.math("MULTIPLY", t.attr("tone", "Fac"), 91.0)), (comb, 1))
    t.l((comb, 0), (which, "Vector"))
    own = which.outputs["Value"]
    c = t.mix(t.math("ADD", t.math("MULTIPLY", t.attr("tone", "Fac"), 0.45), t.math("MULTIPLY", own, 0.55)), (0.062, 0.059, 0.058), (0.20, 0.185, 0.172))
    c = t.mix(t.math("MULTIPLY", groove, 0.8), c, (0.012, 0.011, 0.010))
    k = t.map_range(t.math("ADD", rim, t.math("MULTIPLY", t.math("SUBTRACT", fine, 0.5), 0.07)), 0.935, 0.975)
    c = t.mix(k, c, (0.52, 0.49, 0.45))
    d = t.math("MULTIPLY", dust, t.map_range(along, 0.0, 2.2, 0.9, 0.25))
    c = t.mix(d, c, SAND)
    r = t.math("ADD", 0.33, t.math("ADD", t.math("MULTIPLY", t.math("SUBTRACT", own, 0.5), 0.16), t.math("MULTIPLY", t.math("SUBTRACT", broad, 0.5), 0.2)))
    r = t.mix_float(d, t.mix_float(k, r, 0.2), 0.9)
    h = t.math("SUBTRACT", t.math("MULTIPLY", fineb, 0.16), groove)
    return t.shell(c, r, t.math("SUBTRACT", 1.0, d), height=h, distance=0.0016, Anisotropic=0.35)


def _burnt():
    t = Matter("burnt")
    rest, edge, dust, broad, fine, flow = _age(t)
    sep = t.n("ShaderNodeSeparateXYZ")
    t.l(rest, (sep, 0))
    ramp = t.n("ShaderNodeValToRGB")
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.0, (0.20, 0.165, 0.13, 1)
    e[1].position, e[1].color = 1.0, (0.055, 0.050, 0.050, 1)
    for p, c in ((0.25, (0.30, 0.19, 0.085, 1)), (0.45, (0.22, 0.095, 0.075, 1)), (0.62, (0.085, 0.075, 0.13, 1)), (0.8, (0.09, 0.105, 0.13, 1))):
        ramp.color_ramp.elements.new(p).color = c
    t.l(t.math("ADD", t.map_range((sep, 1), 3.55, 4.15, 0.0, 1.0, interp="LINEAR"), t.math("MULTIPLY", t.math("SUBTRACT", flow, 0.5), 0.35)), (ramp, 0))
    c = t.mix(t.math("MULTIPLY", edge, 0.6), (ramp, 0), (0.45, 0.40, 0.34))
    return t.shell(c, t.math("ADD", 0.26, t.math("MULTIPLY", fine, 0.22)), 1.0, height=fine, distance=0.0003)


def _glow(name, color, strength, spots=True):
    t = Matter(name)
    rest = t.attr("rest")
    e = t.n("ShaderNodeEmission")
    hot = t.map_range(t.noise(rest, 16.0, 5.0, 0.7), 0.32, 0.70)
    e.inputs["Color"].default_value = (*color, 1)
    v = t.n("ShaderNodeValue", "Power")
    v.outputs[0].default_value = strength
    t._feed(e.inputs["Strength"], t.math("MULTIPLY", (v, 0), t.math("ADD", 0.35, t.math("MULTIPLY", hot, 0.9))) if spots else (v, 0))
    t.l((e, 0), (t.n("ShaderNodeOutputMaterial"), "Surface"))
    return t.mat


def _glass():
    t = Matter("glass")
    rest = t.attr("rest")
    smear = t.map_range(t.noise(t.scaled(rest, (3.0, 1.0, 5.0)), 2.2, 6.0, 0.7), 0.42, 0.78)
    clear = t.n("ShaderNodeBsdfTransparent")
    clear.inputs["Color"].default_value = (0.52, 0.37, 0.24, 1)
    gloss = t.n("ShaderNodeBsdfGlossy")
    gloss.inputs["Color"].default_value = (1.0, 0.93, 0.84, 1)
    t._feed(gloss.inputs["Roughness"], t.math("ADD", 0.02, t.math("MULTIPLY", smear, 0.10)))
    f = t.n("ShaderNodeFresnel")
    f.inputs["IOR"].default_value = 1.55
    a, b = t.n("ShaderNodeMixShader"), t.n("ShaderNodeMixShader")
    t.l((f, 0), a.inputs[0]), t.l((clear, 0), a.inputs[1]), t.l((gloss, 0), a.inputs[2])
    sand = t.n("ShaderNodeBsdfDiffuse")
    sand.inputs["Color"].default_value = (*SAND, 1)
    t.l(t.math("MULTIPLY", smear, 0.045), b.inputs[0]), t.l((a, 0), b.inputs[1]), t.l((sand, 0), b.inputs[2])
    t.l((b, 0), (t.n("ShaderNodeOutputMaterial"), "Surface"))
    return t.mat


def _mark():
    """Old paint: it has flaked."""
    t = Matter("mark")
    rest = t.attr("rest")
    gone = t.map_range(t.math("ADD", t.noise(rest, 11.0, 6.0, 0.7), t.math("MULTIPLY", t.noise(t.scaled(rest, (50.0, 3.0, 50.0)), 1.0, 2.0), 0.35)), 0.72, 0.78)
    return t.shell((0.50, 0.44, 0.36), 0.6, 0.0, Alpha=t.math("SUBTRACT", 0.92, gone, clamp=True))


def dust(density=0.5):
    """Sand lifted by the wing: a soft lump of it (its own axes: a ball of radius 1)."""
    t = Matter("dust")
    at = (t.n("ShaderNodeTexCoord"), "Object")
    info = t.n("ShaderNodeObjectInfo")
    where = t.n("ShaderNodeNewGeometry")
    r = t.vmath("LENGTH", at)
    lump = t.map_range(t.noise((where, "Position"), 0.85, 7.0, 0.68), 0.44, 0.72)
    d = t.math("MULTIPLY", t.math("MULTIPLY", t.map_range(r, 0.15, 1.0, 1.0, 0.0), lump), t.math("MULTIPLY", (info, "Alpha"), density))
    v = t.n("ShaderNodeVolumePrincipled")
    v.inputs["Color"].default_value = (0.86, 0.66, 0.45, 1)
    v.inputs["Anisotropy"].default_value = 0.45
    t._feed(v.inputs["Density"], d)
    t.l((v, 0), (t.n("ShaderNodeOutputMaterial"), "Volume"))
    return t.mat


def puff(sun, lit, shade):
    """Lifted sand painted on a card that faces the camera (its own axes: x, y from -1 to 1), a thousand times cheaper than a volume.
    sun: where the light comes from, seen by the camera (x right, y up, z towards us). lit, shade: the light it sends back (radiance).
    Object properties: thick, seed, age, floor (height of the sand) and size: it thins out where it touches the ground."""
    t = Matter("puff")
    own = lambda name: t.n("ShaderNodeAttribute", attribute_type="OBJECT", attribute_name=name).outputs["Fac"]
    at = (t.n("ShaderNodeTexCoord"), "Object")
    seed, age = own("seed"), own("age")
    move = t.n("ShaderNodeCombineXYZ")
    t._feed(move.inputs[0], t.math("MULTIPLY", seed, 7.31)), t._feed(move.inputs[1], t.math("MULTIPLY", seed, 3.17)), t._feed(move.inputs[2], t.math("MULTIPLY", age, 0.55))
    q = t.vmath("ADD", t.scaled(at, (1.25, 1.25, 1.0)), (move, 0))
    n = t.noise(q, 0.9, 6.0, 0.50)
    toward = t.noise(t.vmath("ADD", q, tuple(0.16 * x for x in (sun[0], sun[1], 0.0))), 0.9, 4.0, 0.50)
    r = t.vmath("LENGTH", at)
    body = t.math("SUBTRACT", t.math("ADD", t.map_range(r, 0.0, 1.0, 0.62, -0.42, interp="LINEAR"), t.math("MULTIPLY", t.math("SUBTRACT", n, 0.5), 1.5)), 0.0)
    a = t.math("MULTIPLY", t.map_range(body, 0.0, 0.95), t.map_range(r, 0.70, 1.0, 1.0, 0.0))
    z = t.n("ShaderNodeSeparateXYZ")
    t.l((t.n("ShaderNodeNewGeometry"), "Position"), (z, 0))
    a = t.math("MULTIPLY", a, t.map_range(t.math("DIVIDE", t.math("SUBTRACT", (z, 2), own("floor")), own("size")), -0.02, 0.55))
    a = t.math("MULTIPLY", a, own("thick"), clamp=True)
    side = t.math("ADD", t.vmath("DOT_PRODUCT", at, (sun[0], sun[1], 0.0)), t.math("MULTIPLY", t.math("SUBTRACT", n, toward), 3.0))
    k = t.map_range(side, -0.75, 0.75, 0.10, 1.0, interp="LINEAR")
    e, clear, m = t.n("ShaderNodeEmission"), t.n("ShaderNodeBsdfTransparent"), t.n("ShaderNodeMixShader")
    t._feed(e.inputs["Color"], t.mix(k, tuple(shade), tuple(lit)))
    t._feed(m.inputs[0], a)
    t.l((clear, 0), m.inputs[1]), t.l((e, 0), m.inputs[2])
    t.l((m, 0), (t.n("ShaderNodeOutputMaterial"), "Surface"))
    t.mat.cycles.emission_sampling = "NONE"
    return t.mat


def materials(fire=1.0, big=1.0):
    BIG[0] = big
    plain = lambda name, c, r, m: Matter(name).shell(c, r, m)
    out = dict(
        shell=_coat("shell", (0.040, 0.0385, 0.038), (0.125, 0.118, 0.112), (0.55, 0.52, 0.48), 0.40, 0.74, worn=0.85, dusty=0.55, coat=0.15),
        bone=_coat("bone", (0.25, 0.215, 0.175), (0.42, 0.365, 0.30), (0.10, 0.09, 0.08), 0.46, 0.0, worn=0.8, dusty=0.7, coat=0.2),
        steel=_coat("steel", (0.24, 0.225, 0.205), (0.40, 0.375, 0.345), (0.68, 0.65, 0.60), 0.30, 1.0, worn=0.7, dusty=0.7),
        mech=_coat("mech", (0.040, 0.038, 0.036), (0.080, 0.075, 0.070), (0.42, 0.40, 0.37), 0.36, 0.95, worn=0.8, dusty=0.8),
        blade=_blade(), mark=_mark(), burnt=_burnt(), glass=_glass(),
        rubber=_coat("rubber", (0.010, 0.010, 0.010), (0.020, 0.019, 0.018), (0.05, 0.048, 0.045), 0.62, 0.0, worn=0.5),
        ember=_glow("ember", FIRE, 9.0 * fire), coal=_glow("coal", FIRE, 1.1 * fire), gaze=_glow("gaze", (1.0, 0.20, 0.03), 7.0 * fire, spots=False), lamp=_glow("lamp", (1.0, 0.50, 0.17), 1.2 * fire, spots=False),
    )
    out["chrome"] = plain("chrome", (0.72, 0.70, 0.67), 0.13, 1.0)
    out["dark"] = plain("dark", (0.0045, 0.0042, 0.004), 0.75, 0.0)
    out["liner"] = plain("liner", (0.055, 0.053, 0.052), 0.34, 1.0)
    out["cloth"] = plain("cloth", (0.12, 0.085, 0.052), 0.9, 0.0)
    return out
