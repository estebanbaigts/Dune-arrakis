"""The three arms of Ocrane in Blender: the Breaker, the Needle, the Rattle. Their pieces come from pull_arms.mjs (cache/arms), so that
how they move
and where the hands go are the game's; their shapes (lib/arms_shapes) and what they are made of are here.

    arm = load("breaker", collection)      an empty ARM_breaker, one object under it for each thing that moves (body store bolt trigger spin lid)
    arm.charge(k)                          0..1, how many of the ember windows are lit

Axes: the game has x to the left, y up, z to the muzzle, millimetres; here metres, z up, the muzzle towards -y."""
from __future__ import annotations

import json
import math
from pathlib import Path

import bpy
import numpy as np

import arms_shapes

CACHE = Path(__file__).resolve().parents[2] / "cache" / "arms"
NAMES = dict(breaker="le Ressac", needle="l'Aiguille", rattle="la Crécelle")
STUFF = ("bronze", "iron", "canvas", "hide", "glass", "ember", "cell", "steel", "armour", "accent")
EMBER = (1.0, 0.085, 0.012)


def turn(p):
    """From the axes of the game to those of Blender."""
    p = np.asarray(p, float)
    return np.stack([p[..., 0], -p[..., 2], p[..., 1]], -1)


def data(kind):
    if not (CACHE / f"{kind}.bin").exists():
        raise SystemExit("no pieces yet: node production/blender/scripts/pull_arms.mjs <a checkout of main>")
    meta = json.loads((CACHE / f"{kind}.json").read_text())
    raw = np.fromfile(CACHE / f"{kind}.bin", np.float32)
    parts, o = {}, 0
    for p in meta["parts"]:
        n = p["corners"]
        a, o = raw[o:o + 3 * n].reshape(n, 3), o + 3 * n
        b, o = raw[o:o + 3 * n].reshape(n, 3), o + 3 * n
        c, o = raw[o:o + 4 * n].reshape(n, 4), o + 4 * n
        parts[p["part"]] = (a.astype(float), b.astype(float), c.astype(float))
    return meta, parts


# ------------------------------------------------------------------ matter ---
class Tree:
    def __init__(self, name):
        self.mat = bpy.data.materials.new(name)
        self.mat.use_nodes = True
        self.t = self.mat.node_tree
        self.t.nodes.clear()

    def node(self, kind, **kw):
        n = self.t.nodes.new(kind)
        for k, v in kw.items():
            setattr(n, k, v)
        return n

    def link(self, a, b):
        self.t.links.new(a, b)

    def put(self, socket, v):
        if isinstance(v, bpy.types.NodeSocket):
            self.link(v, socket)
        else:
            socket.default_value = v

    def math(self, op, a, b=0.0, c=None, clamp=False):
        n = self.node("ShaderNodeMath", operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b, c)):
            if v is not None:
                self.put(n.inputs[i], v)
        return n.outputs[0]

    def add(self, a, *more):
        for b in more:
            a = self.math("ADD", a, b)
        return a

    def mul(self, a, *more):
        for b in more:
            a = self.math("MULTIPLY", a, b)
        return a

    def step(self, v, lo, hi, a=0.0, b=1.0):
        n = self.node("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP", clamp=True)
        for i, x in ((0, v), (1, lo), (2, hi), (3, a), (4, b)):
            self.put(n.inputs[i], x)
        return n.outputs[0]

    def mix(self, k, a, b):
        n = self.node("ShaderNodeMix", data_type="RGBA")
        self.put(n.inputs[0], k)
        for i, v in ((6, a), (7, b)):
            self.put(n.inputs[i], v if isinstance(v, bpy.types.NodeSocket) or len(v) == 4 else (*v, 1.0))
        return n.outputs[2]

    def attr(self, name, out="Fac"):
        return self.node("ShaderNodeAttribute", attribute_name=name).outputs[out]

    def noise(self, vec, scale, detail=3.0, rough=0.55):
        n = self.node("ShaderNodeTexNoise")
        if vec is not None:
            self.link(vec, n.inputs["Vector"])
        for k, v in (("Scale", scale), ("Detail", detail), ("Roughness", rough)):
            n.inputs[k].default_value = v
        return n.outputs["Fac"]

    def stretch(self, vec, way):
        n = self.node("ShaderNodeVectorMath", operation="MULTIPLY")
        self.link(vec, n.inputs[0])
        n.inputs[1].default_value = way
        return n.outputs[0]

    def done(self, color, rough, metal, height=None, emit=None, strength=0.0, coat=0.0, bevel=0.0007, **more):
        b = self.node("ShaderNodeBsdfPrincipled")
        for k, v in (("Base Color", color), ("Roughness", rough), ("Metallic", metal), ("Coat Weight", coat), *more.items()):
            self.put(b.inputs[k], v if not isinstance(v, tuple) or len(v) != 3 else (*v, 1.0))
        normal = None
        if bevel:                                                                      # every edge catches the light
            bv = self.node("ShaderNodeBevel", samples=4)
            bv.inputs["Radius"].default_value = bevel
            normal = bv.outputs["Normal"]
        if height is not None:
            bp = self.node("ShaderNodeBump")
            bp.inputs["Strength"].default_value, bp.inputs["Distance"].default_value = 1.0, 1.0
            self.link(height, bp.inputs["Height"])
            if normal is not None:
                self.link(normal, bp.inputs["Normal"])
            normal = bp.outputs["Normal"]
        if normal is not None:
            self.link(normal, b.inputs["Normal"])
        if emit is not None:
            self.put(b.inputs["Emission Color"], (*emit, 1.0))
            self.put(b.inputs["Emission Strength"], strength)
        out = self.node("ShaderNodeOutputMaterial")
        self.link(b.outputs[0], out.inputs[0])
        return self.mat


def _wear(T):
    """What all of them share: where the point is (mm), how rubbed, how much sand has stayed there."""
    at = T.attr("at", "Vector")                                                        # millimetres, in the axes of the arm, carried by the piece
    worn, open_ = T.attr("worn"), T.attr("open")
    broad, grain, fleck = T.noise(at, 0.022, 4.0), T.noise(at, 0.22, 3.0), T.noise(at, 0.9, 2.0)
    # long scratches, two ways
    s1 = T.step(T.noise(T.stretch(at, (0.04, 0.9, 0.035)), 1.0, 1.0), 0.66, 0.72)
    s2 = T.step(T.noise(T.stretch(at, (0.04, 0.05, 0.75)), 1.0, 1.0), 0.68, 0.74)
    scratch = T.math("MAXIMUM", s1, T.mul(s2, 0.7))
    rubbed = T.step(T.add(worn, T.mul(T.add(grain, -0.5), 1.3), T.mul(T.add(broad, -0.5), 0.8)), 0.45, 0.95)
    geo = T.node("ShaderNodeNewGeometry")
    up = T.node("ShaderNodeSeparateXYZ")
    T.link(geo.outputs["Normal"], up.inputs[0])
    dust = T.add(T.mul(T.add(1.0, T.mul(open_, -1.0)), 1.1), T.mul(T.step(up.outputs["Z"], 0.45, 1.0), T.step(broad, 0.46, 0.66), 0.4))
    dust = T.mul(T.math("MINIMUM", dust, 0.75), T.step(T.add(grain, T.mul(T.add(1.0, T.mul(open_, -1.0)), 0.4)), 0.42, 0.66))
    return dict(at=at, worn=worn, open=open_, broad=broad, grain=grain, fleck=fleck, scratch=scratch, rubbed=rubbed, dust=dust, along=T.attr("along"))


SAND = (0.42, 0.25, 0.125)


def materials():
    out = {}

    def coat(name, dark, light, bare, rough, metal, brush=0.0, pits=0.00004, bevel=0.0006):
        T = Tree("MAT_Arm_" + name)
        W = _wear(T)
        brushed = T.noise(T.stretch(W["at"], (1.8, 1.8, 0.025)), 1.0, 2.0)
        c = T.mix(T.step(W["broad"], 0.35, 0.65), dark, light)
        # bare only where it is rubbed: the borders, a few scratches
        k = T.math("MAXIMUM", T.mul(W["rubbed"], T.step(W["grain"], 0.42, 0.66)), T.mul(W["scratch"], 0.10))
        c = T.mix(T.mul(k, 0.85), c, bare)
        c = T.mix(T.mul(W["dust"], 0.22), c, SAND)
        r = T.add(T.step(k, 0.0, 1.0, rough, 0.22), T.mul(T.add(brushed, -0.5), brush), T.mul(T.add(W["grain"], -0.5), 0.12), T.mul(W["dust"], 0.2))
        h = T.add(T.mul(W["fleck"], pits), T.mul(brushed, brush * 0.0001), T.mul(W["scratch"], -0.000008))
        out[name] = T.done(c, r, T.add(metal, T.mul(k, 1.0 - metal)), height=h, bevel=bevel)

    coat("iron", (0.006, 0.0065, 0.007), (0.012, 0.012, 0.013), (0.23, 0.22, 0.21), 0.40, 0.75)          # armour black
    coat("steel", (0.045, 0.047, 0.052), (0.085, 0.086, 0.092), (0.45, 0.44, 0.42), 0.32, 1.0, brush=0.4)  # gunmetal
    coat("bronze", (0.16, 0.165, 0.17), (0.28, 0.28, 0.285), (0.70, 0.68, 0.66), 0.22, 1.0, brush=0.5)   # the edge of a blade
    coat("canvas", (0.006, 0.006, 0.006), (0.013, 0.012, 0.011), (0.035, 0.032, 0.03), 0.72, 0.0, pits=0.00035)  # rubber
    coat("hide", (0.028, 0.020, 0.015), (0.048, 0.035, 0.025), (0.12, 0.09, 0.07), 0.62, 0.0, pits=0.00018)       # polymer
    coat("armour", (0.040, 0.043, 0.048), (0.075, 0.078, 0.084), (0.42, 0.41, 0.39), 0.42, 0.55, brush=0.15, pits=0.00008)
    coat("accent", (0.22, 0.008, 0.004), (0.34, 0.016, 0.006), (0.30, 0.20, 0.18), 0.45, 0.1)
    T = Tree("MAT_Arm_glass")
    out["glass"] = T.done((0.05, 0.004, 0.002), 0.03, 0.6, coat=1.0, bevel=0.0)
    # the ember itself, and the little windows on it
    T = Tree("MAT_Arm_ember")
    at = T.attr("at", "Vector")
    hot = T.step(T.noise(at, 0.09, 5.0, 0.7), 0.40, 0.66)
    beat = T.node("ShaderNodeValue", name="Beat")
    beat.outputs[0].default_value = 1.0
    c = T.mix(hot, (0.12, 0.004, 0.0), (1.0, 0.13, 0.012))
    out["ember"] = T.done((0.02, 0.006, 0.002), 0.5, 0.0, emit=None, bevel=0.0)
    b = next(n for n in T.t.nodes if n.type == "BSDF_PRINCIPLED")
    T.link(c, b.inputs["Emission Color"])
    T.link(T.mul(T.add(0.2, T.mul(hot, 3.0)), beat.outputs[0]), b.inputs["Emission Strength"])
    T = Tree("MAT_Arm_cell")
    share, charge = T.attr("along"), T.node("ShaderNodeValue", name="Charge")
    charge.outputs[0].default_value = 1.0
    lit = T.math("LESS_THAN", share, T.add(charge.outputs[0], 0.001))
    out["cell"] = T.done((0.10, 0.025, 0.006), 0.06, 0.0, emit=EMBER, strength=T.add(0.03, T.mul(lit, 5.0)), coat=1.0, bevel=0.0)
    return out


# ------------------------------------------------------------------ pieces ---
def mesh(name, heap, mats):
    pos = np.asarray(heap.points, float) * 1e-3
    me = bpy.data.meshes.new(name)
    me.from_pydata(turn(pos).tolist(), [], heap.faces)
    stuff = np.asarray(heap.stuff)
    used = sorted(set(stuff.tolist()))
    for k in used:
        me.materials.append(mats[STUFF[k]])
    me.polygons.foreach_set("material_index", np.array([used.index(k) for k in stuff], np.int32))
    sizes = np.array([len(f) for f in heap.faces])
    for key, values in (("worn", np.repeat(heap.worn, sizes)), ("open", np.ones(sizes.sum())), ("along", np.repeat(heap.along, sizes))):
        me.attributes.new(key, "FLOAT", "CORNER").data.foreach_set("value", np.asarray(values, np.float32))
    me.attributes.new("at", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", (pos * 1000).astype(np.float32).ravel())
    me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), bool))
    me.set_sharp_from_angle(angle=math.radians(38))
    return me


class Arm:
    def __init__(self, kind, root, parts, meta, mats):
        self.kind, self.root, self.parts, self.meta, self.mats = kind, root, parts, meta, mats

    def charge(self, k):
        self.mats["cell"].node_tree.nodes["Charge"].outputs[0].default_value = float(k)


def load(kind, collection, mats=None):
    meta = data(kind)[0]
    mats = materials() if mats is None else mats
    root = bpy.data.objects.new("ARM_" + kind, None)
    collection.objects.link(root)
    obs = {}
    for name, heap in arms_shapes.build(kind).items():
        ob = bpy.data.objects.new(f"{kind}_{name}", mesh(f"{kind}_{name}", heap, mats))
        ob.parent = root
        collection.objects.link(ob)
        obs[name] = ob
    return Arm(kind, root, obs, meta, mats)
