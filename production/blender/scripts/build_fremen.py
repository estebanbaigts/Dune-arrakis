"""The Fremen in Blender.

    python build_fremen.py portrait --who sentinel [--light side] [--res 1200x1500] [--samples 48]     a figure alone, in a studio of sand
    python build_fremen.py desert   --shot trio                                                        in the desert of Arrakis
"""
from __future__ import annotations

import argparse
import math
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import fremen as F  # noqa: E402
import fremen_shader as S  # noqa: E402
from bl_nodes import Tree  # noqa: E402

ROOT = HERE.parent


def mesh(name, p, f, mat, smooth=True, corner=None, **marks):
    """marks: one value, or three, for each point."""
    f = np.asarray(f)
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(p))
    me.vertices.foreach_set("co", np.asarray(p, np.float32).ravel())
    me.loops.add(f.size)
    me.loops.foreach_set("vertex_index", f.astype(np.int32).ravel())
    me.polygons.add(len(f))
    me.polygons.foreach_set("loop_start", np.arange(0, f.size, f.shape[1], dtype=np.int32))
    me.update(calc_edges=True)
    for k, v in marks.items():
        v = np.asarray(v, np.float32)
        if k == "uv":
            me.uv_layers.new(name="UVMap").uv.foreach_set("vector", v[f.ravel()].ravel())
        elif v.ndim == 2:
            me.attributes.new(k, "FLOAT_VECTOR", "POINT").data.foreach_set("vector", v.ravel())
        else:
            me.attributes.new(k, "FLOAT", "POINT").data.foreach_set("value", np.broadcast_to(v, (len(p),)).copy())
    me.shade_smooth()
    if corner:
        me.set_sharp_from_angle(angle=math.radians(corner))
    me.materials.append(mat)
    return bpy.data.objects.new(name, me)


def normals(p, f):
    n = np.zeros((len(p), 3))
    c = np.cross(p[f[:, 2]] - p[f[:, 0]], p[f[:, -1]] - p[f[:, 1]])
    for i in range(f.shape[1]):
        np.add.at(n, f[:, i], c)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def _blush(d, rest):
    """Where the blood shows; where the lids meet."""
    k, eye, chin = d["k"], d["eye"], d["chin"]
    x, y, z = np.abs(rest[:, 0]) / k, (rest[:, 1] - eye[1]) / k, (rest[:, 2] - eye[2]) / k
    g = lambda a, s: np.exp(-(a / s) ** 2)
    mouth = (0.60 * chin[2] + 0.40 * eye[2] - eye[2]) / k
    red = 0.55 * g(x - 0.045, 0.020) * g(z + 0.040, 0.020) + 0.65 * g(x, 0.014) * g(z + 0.043, 0.014) * (y < 0) + 0.9 * g(x / 0.024, 0.9) * g(z - mouth, 0.0080)
    lid = np.hypot((x - 0.0315) / 0.0170, z / 0.0072)
    return np.clip(red, 0, 1), np.clip(0.75 * g(lid - 1.0, 0.33), 0, 1)


def figure(who, collection, place=(0, 0, 0), yaw=0.0):
    """Everything of one of them, under one empty."""
    d, M = F.dressed(who), S.materials(who)
    root = bpy.data.objects.new("FREMEN_" + who, None)
    root.location, root.rotation_euler = place, (0, 0, yaw)
    collection.objects.link(root)
    hard = {"steel", "metal", "bronze", "brass", "wood", "crystal", "rubber", "sole"}
    out = {}

    def keep(ob):
        ob.parent = root
        collection.objects.link(ob)
        out.setdefault(ob.name.split(".")[0], ob)
        return ob
    order = 0
    for name, mat, p, f, rest, marks in d["pieces"]:
        m = {k: v for k, v in marks.items() if k in ("edge", "tone")}
        m.setdefault("edge", 0.02)
        m.setdefault("tone", 0.3)
        ob = keep(mesh(f"{who}_{name}_{mat}", p, f, M[mat], corner=40 if mat in hard else None, rest=rest, way=np.abs(normals(rest, f)) if mat in ("quilt", "cap", "wrap", "thread") else 0.0, **m))
        ob["order"] = order
        order += 1
    p, f, rest = d["face"]
    red, shut = _blush(d, rest)
    ob = keep(mesh(who + "_Face", p, f, M["skin"], rest=rest, edge=0.02, tone=0.0, red=red, shut=shut))
    sub = ob.modifiers.new("Finer", "SUBSURF")
    sub.levels = sub.render_levels = 1
    for i, (p, f, a) in enumerate(d["eyes"]):
        keep(mesh(f"{who}_Eye_{'LR'[i]}", p, f, M["eye"], heat=a, rest=p))
    for (p, flat, shape), name in zip(d["cloth"], ("Cloak", "Panel_Front", "Panel_Back")):
        q, f, uv, e = F.fine(p, flat, shape)
        rest = np.c_[uv, np.zeros(len(uv))] + (0, 0, 1.0)
        ob = keep(mesh(f"{who}_{name}", q, f, M["cloak" if name == "Cloak" else "panel"], rest=rest, edge=e, tone=0.3, uv=uv))
        hem = ob.modifiers.new("Hem", "SOLIDIFY")
        hem.thickness, hem.offset, hem.use_rim_only = 0.0022, 0.0, True
    h = d["hairs"]
    brow = 1340 if who == "elder" else 1140
    for name, part, mat, r in (("Brows", h[:brow], M["beard" if who == "elder" else "brow"], 0.00010), ("Beard", h[brow:], M["beard"], 0.00010)):
        if len(part):
            cu = bpy.data.hair_curves.new(f"{who}_{name}")
            cu.add_curves([5] * len(part))
            cu.attributes["position"].data.foreach_set("vector", part.reshape(-1, 3).astype(np.float32).ravel())
            cu.attributes.new("radius", "FLOAT", "POINT").data.foreach_set("value", np.tile(np.array([1, 1, 0.85, 0.6, 0.15], np.float32) * r, len(part)))
            cu.materials.append(mat)
            keep(bpy.data.objects.new(cu.name, cu))
    return root, d, out


# ------------------------------------------------------------------ the studio ---
LIGHTS = dict(side=dict(el=34, az=-52, sun=3.6, sky=0.42), high=dict(el=62, az=25, sun=4.0, sky=0.45), low=dict(el=9, az=118, sun=3.6, sky=0.50), front=dict(el=30, az=12, sun=3.2, sky=0.45))


def studio(light="side", facing=0.0):
    """A field of sand and a dusty sky. az: the sun, degrees from the way the figure looks."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    L = LIGHTS[light]
    w = bpy.data.worlds.new("Dusty Sky")
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes.clear()
    t = Tree(w.node_tree)
    s = t.n("ShaderNodeSeparateXYZ")
    t.l((t.n("ShaderNodeTexCoord"), "Generated"), (s, 0))
    c = t.mix_color(t.map_range(s.outputs["Z"], -0.02, 0.55), (0.86, 0.66, 0.46, 1), (0.36, 0.40, 0.46, 1))
    c = t.mix_color(t.map_range(s.outputs["Z"], -0.05, 0.0, 1.0, 0.0), c, (0.42, 0.28, 0.16, 1))
    bg = t.n("ShaderNodeBackground")
    t.l(c, (bg, 0))
    bg.inputs[1].default_value = L["sky"] * 1.7
    t.l((bg, 0), (t.n("ShaderNodeOutputWorld"), 0))
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sun.data.energy, sun.data.angle, sun.data.color = L["sun"], math.radians(0.6), (1.0, 0.86, 0.68)
    a = math.radians(L["az"]) + facing
    to = Vector((math.sin(a) * math.cos(math.radians(L["el"])), -math.cos(a) * math.cos(math.radians(L["el"])), math.sin(math.radians(L["el"]))))
    sun.rotation_euler = to.to_track_quat("Z", "Y").to_euler()
    sc.collection.objects.link(sun)
    m, t = S.TS._new("MAT_Studio_Sand")
    g = t.n("ShaderNodeNewGeometry")
    n1, n2, wv = t.n("ShaderNodeTexNoise"), t.n("ShaderNodeTexNoise"), t.n("ShaderNodeTexWave")
    for q, k in ((n1, 900.0), (n2, 0.7)):
        t.l((g, "Position"), (q, "Vector"))
        q.inputs["Scale"].default_value = k
    t.l((g, "Position"), (wv, "Vector"))
    wv.inputs["Scale"].default_value, wv.inputs["Distortion"].default_value, wv.inputs["Detail"].default_value, wv.inputs["Detail Scale"].default_value = 2.6, 5.0, 3.0, 0.5
    b, k = t.n("ShaderNodeBsdfPrincipled"), t.n("ShaderNodeBump")
    t.l(t.mix_color(n1.outputs[0], S.shade(S.SAND, 0.7), S.shade(S.SAND, 1.2)), (b, 0))
    b.inputs["Roughness"].default_value = 0.95
    t.l(S.add(t, S.mul(t, wv.outputs["Factor"] if "Factor" in wv.outputs else wv.outputs[1], 0.008), S.mul(t, n1.outputs[0], 0.0006), S.mul(t, n2.outputs[0], 0.05)), (k, "Height"))
    k.inputs["Distance"].default_value = 1.0
    t.l((k, "Normal"), (b, "Normal"))
    t.l((b, 0), (t.n("ShaderNodeOutputMaterial"), 0))
    q = 400.0
    sc.collection.objects.link(mesh("Sand", np.array([[-q, -q, 0], [q, -q, 0], [q, q, 0], [-q, q, 0]]), np.array([[0, 1, 2, 3]]), m))
    return sc


def settings(sc, size, samples, out, exposure=0.0):
    r, c = sc.render, sc.cycles
    r.engine, r.resolution_x, r.resolution_y, r.resolution_percentage = "CYCLES", *size, 100
    r.film_transparent, r.filepath, r.image_settings.file_format = False, str(out), "PNG"
    c.device, c.samples, c.use_denoising, c.denoiser, c.use_adaptive_sampling, c.adaptive_threshold = "CPU", samples, True, "OPENIMAGEDENOISE", True, 0.03
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces, c.transparent_max_bounces, c.sample_clamp_indirect = 6, 3, 3, 4, 8, 6.0
    sc.view_settings.view_transform, sc.view_settings.exposure = "AgX", exposure
    sc.view_settings.look = "AgX - Medium High Contrast"


def view(sc, eye, at, lens, stop=None):
    cam = bpy.data.objects.new("CAM", bpy.data.cameras.new("CAM"))
    sc.collection.objects.link(cam)
    cam.data.lens, cam.data.clip_start = lens, 0.02
    cam.location = eye
    cam.rotation_euler = (Vector(at) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
    if stop:
        cam.data.dof.use_dof, cam.data.dof.aperture_fstop, cam.data.dof.focus_distance = True, stop, (Vector(at) - Vector(eye)).length
    sc.camera = cam
    return cam


def portrait(a):
    sc = studio(a.light)
    root, d, _ = figure(a.who, sc.collection)
    h = d["joints"]["head"]
    f = h[2] @ np.array([0, -1.0, 0])
    f[2] = 0
    f /= np.linalg.norm(f)
    side = np.array([-f[1], f[0], 0])
    mid = d["face"][0].mean(0)
    top = d["skin"][0][:, 2].max()
    eyes = np.mean([p.mean(0) for p, _, _ in d["eyes"]], 0)
    shots = dict(face=(eyes + f * 1.05 + side * 0.42 + (0, 0, 0.0), eyes + (0, 0, -0.045), 85, 4.0), bust=(eyes + f * 2.1 + side * 0.7 + (0, 0, -0.08), eyes + (0, 0, -0.22), 75, 5.6), body=(mid * (1, 1, 0) + f * 4.6 + side * 1.6 + (0, 0, 1.15), mid * (1, 1, 0) + (0, 0, top * 0.50), 58, None),
                 back=(mid * (1, 1, 0) - f * 4.6 + side * 1.6 + (0, 0, 1.25), mid * (1, 1, 0) + (0, 0, top * 0.50), 58, None), belt=(mid * (1, 1, 0) + f * 1.9 + side * 0.5 + (0, 0, 1.25), mid * (1, 1, 0) + (0, 0, top * 0.56), 60, 5.6), feet=(mid * (1, 1, 0) + f * 1.9 + side * 0.9 + (0, 0, 0.75), mid * (1, 1, 0) + (0, 0, 0.28), 55, None))
    view(sc, *shots[a.view])
    settings(sc, a.size, a.samples, a.out, 0.35)
    bpy.ops.render.render(write_still=True)


# ------------------------------------------------------------------ the desert ---
PLACE, SIZE, CELL = (1609.0, -567.0), (16.0, 14.0), 0.008                             # a flat in front of a great dune; the ground worked by hand, metres
CORNER = (PLACE[0] - 0.40 * SIZE[0], PLACE[1] - 0.5 * SIZE[1])
MORNING = dict(name="arrakis", az=7, el=12, exposure=-0.55, vis=9000)


def ground():
    """Heights of the sand there: measured once, in a scene of its own."""
    import thopter_desert as D
    f = ROOT / "cache" / "fremen_ground.npy"
    if not f.exists():
        D.open_desert("GROUND")
        D.ground(PLACE, SIZE, CELL, f)
    return np.load(f)


# way: where the camera looks (degrees from north, clockwise); who: place across and beyond, metres, and turn from facing the camera
SHOTS = dict(trio=dict(way=255, eye=(0.35, -6.2, 0.62), at=(0.10, 0.0, 1.28), lens=40, stop=8, light=MORNING,
                       who=dict(sentinel=(-0.15, -0.5, 14), bearer=(1.40, 0.35, 12), elder=(-1.75, 0.75, 24))),
             watch=dict(way=275, eye=(1.5, -4.4, 1.55), at=(0.25, 0.0, 1.35), lens=38, stop=8, light=MORNING, who=dict(sentinel=(-0.5, 0.0, 165))))


def desert(a):
    import render_previews as RP
    import sand_rest as R
    import sand_shader
    import thopter_desert as D
    shot = SHOTS[a.shot]
    for who in shot["who"]:                                                       # the cloth is computed in a scene of its own: before this one opens
        F.dressed(who)
    G, (x0, y0) = ground(), CORNER
    sc, col = D.open_desert("FREMEN")
    w = math.radians(shot["way"])
    ahead, right = np.array([math.sin(w), math.cos(w)]), np.array([math.cos(w), -math.sin(w)])
    at = lambda q: np.array(PLACE) + right * q[0] + ahead * q[1]
    boots = []
    for who, q in shot["who"].items():
        x, y = at(q)
        turn = -w + math.radians(q[2])                                            # at rest they look along -y
        d = F.dressed(who)
        c, s_ = math.cos(turn), math.sin(turn)
        feet = [(p @ np.array([[c, s_, 0], [-s_, c, 0], [0, 0, 1]]), f) for n, m, p, f, *_ in d["pieces"] if "Sole" in n or m == "sole"]
        v = np.concatenate([p for p, _ in feet])
        tread = v[v[:, 2] < 0.03]
        z = float(np.percentile(R.sample(G, x0, y0, CELL, tread[:, 0] + x, tread[:, 1] + y), 60)) - 0.022
        figure(who, col, (x, y, z), turn)
        boots += [(p + (x, y, z), f) for p, f in feet]
    n, V, T = 0, [], []
    for p, f in boots:
        V.append(p), T.append(f + n)
        n += len(p)
    low = float(np.median(G)) + 0.65
    held = R.from_above(np.concatenate(V) - (*PLACE, 0.0), np.concatenate(T), x0 - PLACE[0], y0 - PLACE[1], G.shape[1], G.shape[0], CELL, low)
    H = R.drifted(G.astype(np.float32), held, CELL)
    field = R.sheet("Sand_Ground", H, np.ones(H.shape, bool), x0, y0, CELL, (*PLACE, float(np.median(G))), sand_calm=1.0)
    field["sand_displaced"] = 1.0
    field.data.materials.append(sand_shader.build_erg_sand())
    D._uv(field)
    col.objects.link(field)
    level = float(R.sample(G, x0, y0, CELL, *[np.array([k]) for k in at((0, 0))])[0])
    put = lambda q: (*at(q), level + q[2])
    cam = D.camera("CAM_" + a.shot, put(shot["eye"]), put(shot["at"]), shot["lens"], shot.get("stop"))
    look = dict(shot["light"])
    D.light(cam, detail=1.2, **look)
    c = sc.cycles
    sc.render.engine, sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = "CYCLES", *a.size, 100
    c.samples, c.use_denoising, c.use_adaptive_sampling, c.adaptive_threshold = a.samples, True, True, 0.03
    c.max_bounces, c.transparent_max_bounces, c.glossy_bounces, c.volume_bounces, c.sample_clamp_direct = 6, 24, 3, 2, 45.0
    if a.threads:
        sc.render.threads_mode, sc.render.threads = "FIXED", a.threads
    sc.view_settings.exposure = RP.BASE_EXPOSURE + look["exposure"]
    sc.render.image_settings.file_format, sc.render.image_settings.color_depth, sc.render.filepath = "PNG", "8", str(a.out)
    bpy.ops.render.render(write_still=True)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("mode", choices=["portrait", "desert"])
    p.add_argument("--who", default="sentinel")
    p.add_argument("--view", default="bust")
    p.add_argument("--light", default="side")
    p.add_argument("--shot", default="trio")
    p.add_argument("--res", default="800x1000")
    p.add_argument("--samples", type=int, default=24)
    p.add_argument("--threads", type=int, default=0)
    p.add_argument("--out", default=str(ROOT / "renders" / "fremen.png"))
    a = p.parse_args()
    a.size, t = tuple(int(v) for v in a.res.split("x")), time.time()
    globals()[a.mode](a)
    print("done", a.out, "%.0f s" % (time.time() - t), flush=True)


if __name__ == "__main__":
    main()
