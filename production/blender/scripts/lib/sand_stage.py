"""A small stage of sand at sunset, to look closely at a craft of a few metres: ripples, what it leaves behind, dunes far away."""
from __future__ import annotations

import math

import bpy
import numpy as np
from mathutils import Vector

TAU = math.tau


def noise(x, y, seed=0):
    from scipy.ndimage import map_coordinates
    x, y = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float))
    G = np.random.default_rng(seed).uniform(-1, 1, (257, 257))
    return map_coordinates(G, [(x + 131.3) % 256, (y + 117.7) % 256], order=3, mode="wrap")


def furrow(z, x, y, x0, wide, y0, deep, kind):
    """One trail, from y0 on, behind what draws it: a smooth furrow with the line of the keel, or the steps of the paddles; the sand it pushes stays on its sides."""
    a = (x - x0 - 0.010 * noise(y * 1.3 + 9 * x0, 3.0, 11)) / (wide * 0.5)
    on = np.clip((y - y0) / 0.25, 0, 1)
    flat = np.clip((1.22 - np.abs(a)) / 0.30, 0, 1)
    flat = flat * flat * (3 - 2 * flat) * on
    side = np.exp(-((np.abs(a) - 1.42) / 0.26) ** 2) * on * (0.85 + 0.22 * noise(x * 2.0, y * 2.2 + 40 * x0, 12) + 0.10 * noise(x * 7, y * 6, 14))
    if kind == "skate":
        floor = -deep * (1 - 0.25 * a ** 2) - 0.022 * np.exp(-(a * wide * 0.5 / 0.016) ** 2) + 0.002 * noise(x * 22, y * 0.6, 13)
        crest = deep * 1.05
    else:
        w = ((y + 0.045 * np.abs(a) ** 1.5) / 0.19) % 1.0
        floor = -deep * (0.55 + 0.75 * np.where(w < 0.7, w / 0.7, (1 - w) / 0.3))
        crest = deep * 0.85
    return z * (1 - flat) + (np.minimum(floor, z)) * flat + crest * side


def ground(collection, trails=(), rings=860, around=1700):
    r = np.r_[np.linspace(0.0005, 0.21, 14), np.geomspace(0.22, 520, rings)]
    a = np.linspace(0, TAU, around, endpoint=False)
    R, A = np.meshgrid(r, a, indexing="ij")
    x, y = R * np.sin(A), -R * np.cos(A)
    w = ((y * 0.94 + x * 0.34) / 0.19 + 1.1 * noise(x * 0.55 + 40, y * 0.55 + 9, 1) + 0.35 * noise(x * 1.6, y * 1.6, 2)) % 1.0                 # a ripple every 19 cm
    ripple = np.where(w < 0.68, w / 0.68, (1 - w) / 0.32)
    ripple = ripple * ripple * (3 - 2 * ripple)
    z = 0.013 * (ripple - 0.5) / (1 + (R / 11) ** 4) * (0.75 + 0.45 * noise(x * 0.4, y * 0.4, 3)) + 0.06 * noise(x * 0.30 + 7, y * 0.30, 4) * np.clip((R - 1.2) / 3, 0, 1)
    far = np.clip((R - 9) / 70, 0, 1) ** 1.35
    z = z + far * (13 * np.abs(noise(x * 0.021 + 3, y * 0.028 + 80, 5)) ** 0.8 + 5 * noise(x * 0.05, y * 0.06, 6)) - 0.5 * np.clip((R - 6) / 20, 0, 1)
    for t in trails:
        near = 1 - np.clip((R - 25) / 15, 0, 1)
        z = z * (1 - near) + furrow(z, x, y, *t) * near
    i, j = np.meshgrid(np.arange(len(r) - 1), np.arange(around), indexing="ij")
    k = (j + 1) % around
    F = np.stack([i * around + j, (i + 1) * around + j, (i + 1) * around + k, i * around + k], -1).reshape(-1, 4)
    me = bpy.data.meshes.new("sand")
    me.vertices.add(x.size)
    me.vertices.foreach_set("co", np.stack([x, y, z], -1).ravel())
    me.loops.add(F.size)
    me.loops.foreach_set("vertex_index", F.ravel())
    me.polygons.add(len(F))
    me.polygons.foreach_set("loop_start", np.arange(0, F.size, 4))
    me.polygons.foreach_set("loop_total", np.full(len(F), 4))
    me.update()
    me.polygons.foreach_set("use_smooth", np.ones(len(F), bool))
    me.materials.append(sand())
    ob = bpy.data.objects.new("sand", me)
    collection.objects.link(ob)
    return ob


def sand():
    m = bpy.data.materials.new("sand")
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = 0.95
    geo, n, ramp, bump = (nt.nodes.new(k) for k in ("ShaderNodeNewGeometry", "ShaderNodeTexNoise", "ShaderNodeValToRGB", "ShaderNodeBump"))
    n.inputs["Scale"].default_value, n.inputs["Detail"].default_value = 420, 3
    e = ramp.color_ramp.elements
    e[0].position, e[0].color, e[1].position, e[1].color = 0.30, (0.30, 0.165, 0.075, 1), 0.72, (0.56, 0.35, 0.185, 1)
    bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = 0.35, 0.004
    for a, c in ((geo.outputs["Position"], n.inputs["Vector"]), (n.outputs[0], ramp.inputs[0]), (ramp.outputs[0], b.inputs["Base Color"]), (n.outputs[0], bump.inputs["Height"]), (bump.outputs[0], b.inputs["Normal"])):
        nt.links.new(a, c)
    return m


def evening(sc, az=-104, el=15, sun=6.5, fill=420, halo=0.0):
    """A low sun, a sky that glows at the horizon, a large soft light on the side of the camera. halo: how much of the sun itself is seen in the sky."""
    for o in [o for o in sc.objects if o.type == "LIGHT"]:
        bpy.data.objects.remove(o)
    nt = sc.world.node_tree
    bg = nt.nodes["Background"]
    co, sep, ramp = (nt.nodes.new(k) for k in ("ShaderNodeTexCoord", "ShaderNodeSeparateXYZ", "ShaderNodeValToRGB"))
    nt.links.new(co.outputs["Generated"], sep.inputs[0])
    nt.links.new(sep.outputs["Z"], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = 1.0
    e = ramp.color_ramp.elements
    e[0].position, e[0].color, e[1].position, e[1].color = 0.0, (1.05, 0.56, 0.28, 1), 1.0, (0.045, 0.060, 0.095, 1)
    for p, c in ((0.10, (0.74, 0.42, 0.27, 1)), (0.26, (0.30, 0.24, 0.24, 1)), (0.55, (0.10, 0.115, 0.155, 1))):
        e.new(p).color = c
    az, el = math.radians(az), math.radians(el)
    if halo:
        d = nt.nodes.new("ShaderNodeVectorMath")
        d.operation = "DOT_PRODUCT"
        d.inputs[1].default_value = (math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el))
        nt.links.new(co.outputs["Generated"], d.inputs[0])
        total = ramp.outputs[0]
        for power, color in ((9, (0.55, 0.27, 0.09)), (90, (1.3, 0.72, 0.28)), (9000, (26.0, 17.0, 8.5))):
            p, up = nt.nodes.new("ShaderNodeMath"), nt.nodes.new("ShaderNodeMath")
            p.operation, up.operation, up.inputs[1].default_value = "MAXIMUM", "POWER", power
            p.inputs[1].default_value = 0.0
            nt.links.new(d.outputs["Value"], p.inputs[0]), nt.links.new(p.outputs[0], up.inputs[0])
            k, add = nt.nodes.new("ShaderNodeVectorMath"), nt.nodes.new("ShaderNodeVectorMath")
            k.operation, add.operation = "SCALE", "ADD"
            k.inputs[0].default_value = tuple(halo * c for c in color)
            nt.links.new(up.outputs[0], k.inputs["Scale"]), nt.links.new(k.outputs[0], add.inputs[0]), nt.links.new(total, add.inputs[1])
            total = add.outputs[0]
        nt.links.new(total, bg.inputs[0])
    lamp = bpy.data.lights.new("sun", "SUN")
    lamp.energy, lamp.angle, lamp.color = sun, math.radians(1.2), (1.0, 0.66, 0.40)
    ob = bpy.data.objects.new("sun", lamp)
    ob.rotation_euler = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el))).to_track_quat("Z", "Y").to_euler()
    sc.collection.objects.link(ob)
    soft = bpy.data.lights.new("fill", "AREA")
    soft.energy, soft.size, soft.color = fill, 6, (1.0, 0.80, 0.62)
    ob = bpy.data.objects.new("fill", soft)
    ob.location = (9, -7, 6)
    ob.rotation_euler = (Vector((0, 0, 0.7)) - ob.location).to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(ob)
    sc.view_settings.exposure = 0.42
