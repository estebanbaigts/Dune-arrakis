"""Where the arms are looked at: raked sand, a low warm sun, a pale sky."""
from __future__ import annotations

import math

import bpy
import numpy as np
from mathutils import Vector

import arms_model as M


def scene(sun=(34.0, 62.0)):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    w = bpy.data.worlds.new("W")
    sc.world = w
    w.use_nodes = True
    t = w.node_tree
    bg = t.nodes["Background"]
    co = t.nodes.new("ShaderNodeTexCoord")
    sep = t.nodes.new("ShaderNodeSeparateXYZ")
    ramp = t.nodes.new("ShaderNodeValToRGB")
    t.links.new(co.outputs["Generated"], sep.inputs[0])
    t.links.new(sep.outputs["Z"], ramp.inputs[0])
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.0, (0.20, 0.11, 0.055, 1)
    e[1].position, e[1].color = 0.10, (0.80, 0.55, 0.36, 1)
    for p, c in ((0.45, (0.36, 0.40, 0.48, 1)), (1.0, (0.10, 0.15, 0.27, 1))):
        ramp.color_ramp.elements.new(p).color = c
    t.links.new(ramp.outputs[0], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 0.85

    def light(name, kind, energy, color, az, el, far=2.5, size=0.3):
        L = bpy.data.lights.new(name, kind)
        L.energy, L.color = energy, color
        ob = bpy.data.objects.new(name, L)
        sc.collection.objects.link(ob)
        a, b = math.radians(az), math.radians(el)
        d = Vector((math.sin(a) * math.cos(b), -math.cos(a) * math.cos(b), math.sin(b)))
        ob.location = d * far
        ob.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
        if kind == "SUN":
            L.angle = math.radians(1.2)
        else:
            L.size = size
        return ob

    light("sun", "SUN", 4.2, (1.0, 0.72, 0.46), sun[1], sun[0])
    light("strip", "AREA", 22.0, (1.0, 0.86, 0.70), -115, 30, 1.6, 1.2)
    light("rim", "AREA", 20.0, (0.62, 0.72, 1.0), 165, 25, 1.4, 0.5)
    return sc


def sand(sc, z=0.0, size=6.0):
    """Ripples, fine grain: metres."""
    n = 500
    t = np.linspace(-1, 1, n)
    x = size / 2 * np.sign(t) * np.abs(t) ** 1.8                                       # fine near the middle
    X, Y = np.meshgrid(x, x, indexing="ij")
    wob = 0.035 * np.sin(X * 7.1 + 1.3) + 0.025 * np.sin(X * 17.0 - Y * 3.0)
    u = (Y + 0.35 * X + wob) / 0.085
    Z = z + 0.009 * (np.abs(np.sin(np.pi * u)) ** 0.7 - 0.6) + 0.006 * np.sin(X * 2.3) * np.sin(Y * 3.1)
    pts = np.stack([X, Y, Z], -1).reshape(-1, 3)
    i, j = np.meshgrid(np.arange(n - 1), np.arange(n - 1), indexing="ij")
    a = (i * n + j).ravel()
    me = bpy.data.meshes.new("sand")
    me.from_pydata(pts.tolist(), [], np.stack([a, a + n, a + n + 1, a + 1], 1).tolist())
    me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), bool))
    T = M.Tree("MAT_Sand")
    co = T.node("ShaderNodeTexCoord").outputs["Object"]
    grain, broad = T.noise(co, 700.0, 2.0), T.noise(co, 5.0, 5.0)
    c = T.mix(T.step(broad, 0.35, 0.65), (0.36, 0.185, 0.085), (0.55, 0.32, 0.155))
    c = T.mix(T.step(grain, 0.56, 0.70), c, (0.72, 0.50, 0.30))
    c = T.mix(T.step(grain, 0.30, 0.42, 0.8, 0.0), c, (0.13, 0.07, 0.035))
    me.materials.append(T.done(c, 0.86, 0.0, height=T.add(T.mul(grain, 0.0007), T.mul(broad, 0.002)), bevel=0.0))
    ob = bpy.data.objects.new("sand", me)
    sc.collection.objects.link(ob)
    return ob


def camera(sc, eye, at, lens=70.0, stop=None):
    cam = sc.camera
    if cam is None:
        cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
        sc.collection.objects.link(cam)
        sc.camera = cam
    cam.data.lens, cam.data.clip_start = lens, 0.01
    cam.location = Vector(eye)
    d = Vector(at) - Vector(eye)
    cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    cam.data.dof.use_dof = stop is not None
    if stop:
        cam.data.dof.focus_distance, cam.data.dof.aperture_fstop = d.length, stop
    return cam


def settings(sc, size, samples, out, exposure=0.0):
    sc.render.engine = "CYCLES"
    cy = sc.cycles
    cy.samples, cy.use_adaptive_sampling, cy.adaptive_threshold = samples, True, 0.02
    cy.use_denoising, cy.denoiser = True, "OPENIMAGEDENOISE"
    cy.max_bounces, cy.diffuse_bounces, cy.glossy_bounces = 6, 2, 4
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.render.image_settings.file_format = "PNG"
    sc.render.filepath = str(out)
    sc.view_settings.view_transform, sc.view_settings.look = "AgX", "AgX - Medium High Contrast"
    sc.view_settings.exposure = exposure
    sc.render.use_persistent_data = True
