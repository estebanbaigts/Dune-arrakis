"""The ornithopter in the desert of Arrakis: a flat between two dunes, the star dune to the north-east.

    ground()   the sand of this place, ripples included, measured from above
    stand()    the craft on its feet, tilted like the ground under them
    bury()     drifts around the feet, sand lying on the craft
"""
from __future__ import annotations

import math
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector
from scipy.ndimage import gaussian_filter

import arrakis_layout as L
import leg_parts
import render_previews as RP
import sand_rest as S
import sand_shader
import thopter_plan as P
from bl_nodes import Tree, socket

ROOT = Path(__file__).resolve().parents[2]
PLACE = (579.0, 709.0)
YAW = -76.0                            # degrees: the nose into the wind, a little across it
SIZE, CELL = (30.0, 23.0), 0.0150      # the piece of ground worked by hand: metres, step of the grid
SOLES = P.GROUND                       # height of the ground under the craft, in its own axes


def open_desert(collection="ORNITHOPTER"):
    bpy.ops.wm.open_mainfile(filepath=str(ROOT / "scenes" / "arrakis_environment.blend"))
    scene = bpy.context.scene
    RP.apply_material("sand")
    col = bpy.data.collections.new(collection)
    scene.collection.children.link(col)
    return scene, col


# ---------------------------------------------------------------- the ground ---
def ground(place=PLACE, size=SIZE, cell=CELL, cache=None):
    """Heights of the finished sand on a grid: the terrain is rendered from straight above, and tells where it is."""
    nx, ny = int(size[0] / cell), int(size[1] / cell)
    x0, y0 = place[0] - 0.40 * size[0], place[1] - 0.5 * size[1]           # more room down the wind
    if cache is not None and Path(cache).exists():
        return np.load(cache), x0, y0
    scene = bpy.context.scene
    r, c, vl = scene.render, scene.cycles, scene.view_layers[0]
    kept = (scene.camera, r.resolution_x, r.resolution_y, r.resolution_percentage, r.filepath, c.samples, c.use_denoising, c.use_adaptive_sampling, c.pixel_filter_type,
            c.filter_width, scene.compositing_node_group, r.image_settings.file_format, r.image_settings.color_depth)
    cam = bpy.data.objects.new("_above", bpy.data.cameras.new("_above"))
    scene.collection.objects.link(cam)
    cam.data.type, cam.data.ortho_scale, cam.data.clip_end = "ORTHO", max(nx, ny) * cell, 2000
    cam.location = (x0 + (nx - 1) * cell / 2, y0 + (ny - 1) * cell / 2, 700)
    scene.camera = cam
    bpy.context.view_layer.update()
    RP.set_lods(cam)
    RP.set_close_detail(cam, radius=30, pixel_size=1.0)
    vl.use_pass_position = True
    ng = bpy.data.node_groups.new("_position", "CompositorNodeTree")
    socket(ng, "Image", "OUTPUT", "NodeSocketColor")
    t = Tree(ng)
    rl = t.n("CompositorNodeRLayers", "Render")
    t.l((rl, "Position"), (t.n("NodeGroupOutput", "Output"), 0))
    scene.compositing_node_group = ng
    r.resolution_x, r.resolution_y, r.resolution_percentage = nx, ny, 100
    c.samples, c.use_denoising, c.use_adaptive_sampling, c.pixel_filter_type, c.filter_width = 1, False, False, "BOX", 0.01
    r.image_settings.file_format, r.image_settings.color_depth = "OPEN_EXR", "32"
    r.filepath = str(ROOT / "cache" / "_ground.exr")
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(r.filepath, check_existing=False)
    im.colorspace_settings.name = "Non-Color"
    px = np.empty(nx * ny * 4, np.float32)
    im.pixels.foreach_get(px)
    G = px.reshape(ny, nx, 4)[:, :, 2].copy()
    bpy.data.images.remove(im)
    vl.use_pass_position = False
    (scene.camera, r.resolution_x, r.resolution_y, r.resolution_percentage, r.filepath, c.samples, c.use_denoising, c.use_adaptive_sampling, c.pixel_filter_type,
     c.filter_width, scene.compositing_node_group, r.image_settings.file_format, r.image_settings.color_depth) = kept
    bpy.data.node_groups.remove(ng)
    bpy.data.objects.remove(cam)
    # it comes just above the terrain, and slips under it at its border
    i, j = np.arange(ny)[:, None] * cell, np.arange(nx)[None] * cell
    e = np.clip(np.minimum(np.minimum(i, ny * cell - i), np.minimum(j, nx * cell - j)) / 3.5, 0, 1)
    G += 0.075 * e * e * (3 - 2 * e) - 0.030
    if cache is not None:
        np.save(cache, G)
    return G, x0, y0


# ------------------------------------------------------------------ the craft ---
def soles():
    """Where the six feet touch the ground, in the axes of the craft."""
    out = []
    for l in P.LEGS:
        j = leg_parts.frame(l)["joints"]
        out += [j[3], j[4], j[5]]
    q = np.array(out)
    q[:, 2] = SOLES
    return np.concatenate([q, q * (-1, 1, 1)])


def stand(rig, G, x0, y0, cell, place=PLACE, yaw=YAW, sunk=0.045):
    """Puts the craft on its feet."""
    flat = gaussian_filter(G, 0.10 / cell)
    q = soles()
    R = Matrix.Rotation(math.radians(yaw), 4, "Z")
    M = R
    for _ in range(3):
        w = q @ np.array(M.to_3x3()).T + (*place, 0)
        z = S.sample(flat, x0, y0, cell, w[:, 0], w[:, 1])
        a, b, c = np.linalg.lstsq(np.stack([w[:, 0] - place[0], w[:, 1] - place[1], np.ones(len(w))], 1), z, rcond=None)[0]
        M = Vector((0, 0, 1)).rotation_difference(Vector((-a, -b, 1)).normalized()).to_matrix().to_4x4() @ R
    w = q @ np.array(M.to_3x3()).T + (*place, 0)
    z = S.sample(flat, x0, y0, cell, w[:, 0], w[:, 1])
    up = float(np.mean(z - w[:, 2]) - sunk)
    rig.matrix_world = Matrix.Translation((*place, up)) @ M
    bpy.context.view_layer.update()
    print("ground slope %.1f %%, feet off by %.0f..%.0f mm" % (100 * math.hypot(a, b), *(1000 * np.percentile(z - w[:, 2] - up - sunk, [0, 100]))), flush=True)
    return up


def triangles(objects):
    """Everything as it stands now: points (world, metres from PLACE for precision) and triangles."""
    dg = bpy.context.evaluated_depsgraph_get()
    V, F, n = [], [], 0
    for o in objects:
        q = o.evaluated_get(dg)
        me = q.to_mesh()
        v = np.empty(len(me.vertices) * 3, np.float32)
        me.vertices.foreach_get("co", v)
        M = np.array(q.matrix_world)
        v = v.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
        me.calc_loop_triangles()
        k = np.empty(len(me.loop_triangles) * 3, np.int32)
        me.loop_triangles.foreach_get("vertices", k)
        V.append(v)
        F.append(k.reshape(-1, 3) + n)
        n += len(v)
        q.to_mesh_clear()
    return np.concatenate(V), np.concatenate(F)


def shadow_net(terrain, G, x0, y0, sun, cell=CELL, place=PLACE, reach=19.0):
    """The desert, in the pictures of the craft alone. Where its shadow can fall, a sheet that only catches this shadow (and hides what is
    under it), fine around the feet; everywhere, a plain sand that the camera does not see, for the light it throws back on the craft."""
    ny, nx = G.shape
    w, h = nx * cell, ny * cell
    gx = np.concatenate([np.arange(-90, -0.40 * w, 0.5) + place[0], np.arange(x0, x0 + w, 0.06), np.arange(0.60 * w, 40, 0.5) + place[0]])
    gy = np.concatenate([np.arange(-40, -0.5 * h, 0.5) + place[1], np.arange(y0, y0 + h, 0.06), np.arange(0.5 * h, 50, 0.5) + place[1]])
    X, Y = np.meshgrid(gx, gy)
    e = np.clip(np.minimum(np.minimum(X - x0, x0 + w - X), np.minimum(Y - y0, y0 + h - Y)) / 3.5, 0, 1)
    e = e * e * (3 - 2 * e)
    worked = S.sample(G, x0, y0, cell, X.ravel(), Y.ravel()).reshape(X.shape) - 0.075 * e + 0.030          # as ground() found it, before it was raised
    Z = np.where(e > 0, worked * e + terrain.height(X, Y) * (1 - e), terrain.height(X, Y))
    away_ = -np.array(sun[:2]) / np.hypot(*sun[:2])                      # the way shadows go
    px, py = X - place[0], Y - place[1]
    along = np.clip(px * away_[0] + py * away_[1], 0, None)
    near = np.hypot(px - along * away_[0], py - along * away_[1]) < reach
    mat = bpy.data.materials.new("MAT_Plain_Sand")
    t = Tree(mat.node_tree)
    t.nodes.clear()
    sand = t.n("ShaderNodeBsdfDiffuse", "Sand")
    sand.inputs["Color"].default_value = (0.60, 0.43, 0.26, 1.0)
    t.l((sand, 0), (t.n("ShaderNodeOutputMaterial", "Output"), "Surface"))
    net = _sheet("Shadow_Net", px, py, Z, near, mat)
    net.is_shadow_catcher = True
    q = np.linspace(-400, 400, 81)
    X, Y = np.meshgrid(q, q)
    under = _sheet("Sand_That_Lights", X, Y, terrain.height(X + place[0], Y + place[1]) - 0.2, np.ones(X.shape, bool), mat)
    under.visible_camera = False
    return net, under


def _sheet(name, X, Y, Z, keep, mat, place=PLACE):
    """A grid as an object: only the squares whose four corners are kept."""
    m, n = X.shape
    i = np.arange(m - 1)[:, None] * n + np.arange(n - 1)[None]
    quads = np.stack([i, i + 1, i + n + 1, i + n], -1).reshape(-1, 4)
    quads = quads[keep.ravel()[quads].all(1)]
    used = np.unique(quads)
    index = np.zeros(X.size, np.int32)
    index[used] = np.arange(len(used))
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(used))
    me.vertices.foreach_set("co", np.stack([X, Y, Z], -1).reshape(-1, 3)[used].astype(np.float32).ravel())
    me.loops.add(quads.size)
    me.loops.foreach_set("vertex_index", index[quads].ravel())
    me.polygons.add(len(quads))
    me.polygons.foreach_set("loop_start", np.arange(0, quads.size, 4, dtype=np.int32))
    me.update()
    me.shade_smooth()
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    ob.location = (*place, 0.0)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def away(wide, shape, level, place=PLACE):
    """How far from the craft's place is the ground seen by each pixel of a wide picture (see plates.wide_camera), metres. The sky: very far."""
    h, w = shape[:2]
    x = wide["centre"][0] + wide["half"][0] * ((np.arange(w) + 0.5) / w * 2 - 1)
    y = wide["centre"][1] - wide["half"][1] * ((np.arange(h) + 0.5) / h * 2 - 1)
    d = np.stack(np.broadcast_arrays(x[None], y[:, None], np.float64(-1.0)), -1) @ wide["axes"].T
    s = np.where(d[..., 2] < -1e-3, (level - wide["place"][2]) / np.minimum(d[..., 2], -1e-3), 1e6)
    return np.hypot(wide["place"][0] + s * d[..., 0] - place[0], wide["place"][1] + s * d[..., 1] - place[1])


def _uv(ob):
    """Position on the maps of the erg."""
    me = ob.data
    co = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)[:, :2] + np.array(ob.location[:2])
    me.attributes.new("UVMap", "FLOAT2", "POINT").data.foreach_set("vector", (co / L.HERO_EXTENT + 0.5).astype(np.float32).ravel())


def bury(collection, obs, G, x0, y0, cell=CELL, fine=0.008, much=1.0, place=PLACE):
    """Drifts around the feet, sand on the craft. Returns the two meshes and the grids."""
    legs = [o for n, o in obs.items() if n.startswith("leg_")]
    V, F = triangles(legs)
    o = np.array([*place, 0.0])
    ny, nx = G.shape
    low = float(np.median(G)) + 0.65
    feet = S.from_above(V - o, F, x0 - o[0], y0 - o[1], nx, ny, cell, low)
    H = S.drifted(G.astype(np.float32), feet, cell)
    origin = (*place, float(np.median(G)))
    field = S.sheet("Sand_Ground", H, np.ones(H.shape, bool), x0, y0, cell, origin, sand_calm=1.0)
    field["sand_displaced"] = 1.0
    field.data.materials.append(sand_shader.build_erg_sand())
    V, F = triangles(obs.values())
    V = V - o
    a, b = V[:, :2].min(0) - 0.1, V[:, :2].max(0) + 0.1
    nx, ny = (np.ceil((b - a) / fine)).astype(int)
    Z = S.from_above(V, F, a[0], a[1], nx, ny, fine)
    t = S.settled(Z, fine, much)
    Z = np.where(Z > S.NOTHING, Z, S.NOTHING)
    load = S.lying("Sand_On_The_Craft", Z, t, a[0] + o[0], a[1] + o[1], fine, origin)
    load["sand_displaced"] = 1.0
    load.data.materials.append(S.material())
    for ob in (field, load):
        _uv(ob)
        collection.objects.link(ob)
    print("sand on the craft: %.0f litres, thickest %.0f mm, %d faces; ground %d faces" % (1000 * t.sum() * fine ** 2, 1000 * t.max(), len(load.data.polygons), len(field.data.polygons)), flush=True)
    return field, load, dict(H=H, Z=Z, t=t, a=a + o[:2], fine=fine)


# --------------------------------------------------------------- cameras, light ---
def camera(name, eye, at, lens, stop=None, collection=None):
    """eye, at: metres from the craft's place, height above its ground."""
    cam = bpy.data.objects.get(name)
    if cam is None:
        cam = bpy.data.objects.new(name, bpy.data.cameras.new(name))
        (collection or bpy.context.scene.collection).objects.link(cam)
    cam.data.lens, cam.data.clip_start, cam.data.clip_end = lens, 0.05, 90000
    cam.location = eye
    cam.rotation_euler = (Vector(at) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
    if stop:
        cam.data.dof.use_dof = True
        cam.data.dof.aperture_fstop = stop
        cam.data.dof.focus_distance = (Vector(at) - Vector(eye)).length
    return cam


def hazy(mat):
    """Dust of the air between the camera and the sand, inside the material of the sand itself: whatever is seen
    through glass, or between the leaves of a wing, is veiled as it should be."""
    if "Veiled" in mat.node_tree.nodes:
        return
    mat.cycles.emission_sampling = "NONE"               # it glows, but lights nothing: millions of triangles are no lamps
    t = Tree(mat.node_tree)
    out = t.nodes["Output"]
    bare = out.inputs["Surface"].links[0].from_socket
    colour, vis = t.n("ShaderNodeRGB", "Haze Color"), t.n("ShaderNodeValue", "Visibility m")
    vis.outputs[0].default_value = 14000.0
    far = t.math("DIVIDE", t.math("MULTIPLY", (t.n("ShaderNodeCameraData", "From The Camera"), "View Distance"), -1.0), (vis, 0))
    path = t.n("ShaderNodeLightPath", "Who Looks")
    seen = t.math("MAXIMUM", (path, "Is Camera Ray"), (path, "Is Glossy Ray"))
    amount = t.math("MULTIPLY", t.math("SUBTRACT", 1.0, t.math("EXPONENT", far)), seen, label="Haze")
    glow, mix = t.n("ShaderNodeEmission", "Lit Dust"), t.n("ShaderNodeMixShader", "Veiled")
    t.l((colour, 0), (glow, "Color"))
    t.l(amount, mix.inputs[0])
    t.l(bare, mix.inputs[1])
    t.l((glow, 0), mix.inputs[2])
    t.l((mix, 0), (out, "Surface"))


def developed(scene, bloom=0.16):
    """The picture as a film would keep it: a little bloom around the sun on metal, a trace of grain. No passes needed."""
    import build_environment as E
    name = "COMP_Ornithopter"
    ng = bpy.data.node_groups.get(name)
    if ng is None:
        ng = bpy.data.node_groups.new(name, "CompositorNodeTree")
        socket(ng, "Image", "OUTPUT", "NodeSocketColor")
        t = Tree(ng)
        rl = t.n("CompositorNodeRLayers", "Render")
        rl.scene = scene
        glare = t.n("CompositorNodeGlare", "Sun On Metal")
        t.l((rl, "Image"), (glare, "Image"))
        for k, v in dict(Type="Bloom", Threshold=9.0, Clamp=True, Maximum=45.0, Strength=bloom, Size=0.45).items():
            glare.inputs[k].default_value = v
        t.l(E._film_grain(t, (glare, 0), 0.010), (t.n("NodeGroupOutput", "Output"), 0))
    scene.compositing_node_group = ng
    scene.render.film_transparent = False


def light(cam, name="arrakis", detail=1.5, **changes):
    """The sun and the sky of this moment; the sand near the camera in full relief (detail: size of its triangles in
    pixels; None: no relief, for the pictures where the ground is only a mask)."""
    scene = bpy.context.scene
    scene.camera = cam
    bpy.context.view_layer.update()
    p, power = RP.apply_light(name, cam, **changes)
    scene.world.node_tree.nodes["Sky"].sun_disc = False                    # lost in the glow of the dust: cut down to the brightest a sample may be, it would show as a dull dot
    RP.set_lods(cam)
    if detail:
        RP.set_close_detail(cam, radius=200, pixel_size=detail)
    developed(scene)
    haze = scene.world.node_tree.nodes["Dust Radiance"].outputs[0].default_value[:]
    for m in ("MAT_ErgSand", "MAT_Sand_At_Rest"):
        if m in bpy.data.materials:
            hazy(bpy.data.materials[m])
            n = bpy.data.materials[m].node_tree.nodes
            n["Haze Color"].outputs[0].default_value, n["Visibility m"].outputs[0].default_value = haze, p["vis"]
    return p, power
