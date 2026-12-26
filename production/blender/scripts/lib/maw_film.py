"""The Gouffre in movement, for Blender: the plain that turns and opens under it, cut out of the desert and put back moment by moment; the sand that runs there."""
from __future__ import annotations

import math

import bpy
import numpy as np

import maw_ground as G
import maw_shots as S
import sand_shader
import thopter_desert as D
from bl_nodes import Tree, set_modifier_inputs, socket  # noqa: F401
from sand_shader import PALETTE
from worm_body import mesh

HALF, WIDE = 1404.0, 4.8                                             # the square that takes the place of the dunes: half its side, the size of its meshes (metres)
SIDE = 64.0                                                          # the same for the sand at the feet of the camera, cut as fine as a pixel


def cut(half=HALF):
    """The dunes are taken away where the plain moves."""
    ng = bpy.data.node_groups.get("Cut_For_The_Gouffre")
    if ng is None:
        ng = bpy.data.node_groups.new("Cut_For_The_Gouffre", "GeometryNodeTree")
        socket(ng, "Geometry", "INPUT", "NodeSocketGeometry")
        socket(ng, "Geometry", "OUTPUT", "NodeSocketGeometry")
        t = Tree(ng)
        came, gone, out = t.n("NodeGroupInput", "In"), t.n("GeometryNodeDeleteGeometry", "Cut", domain="FACE", mode="ALL"), t.n("NodeGroupOutput", "Out")
        me, info = t.n("GeometryNodeSelfObject", "This Object"), t.n("GeometryNodeObjectInfo", "Where It Is", transform_space="ORIGINAL")
        t.l((me, 0), (info, "Object"))
        at = t.vmath("ADD", (t.n("GeometryNodeInputPosition", "Position"), 0), (info, "Location"))
        away = t.vmath("ABSOLUTE", t.vmath("SUBTRACT", at, (*S.L.ARENA["center"], 0.0)))
        xyz = t.n("ShaderNodeSeparateXYZ", "Away")
        t.l(away, (xyz, 0))
        inside = t.math("MULTIPLY", t.math("LESS_THAN", (xyz, 0), half - 7), t.math("LESS_THAN", (xyz, 1), half - 7))
        t.l((came, 0), (gone, "Geometry"))
        t.l(inside, (gone, "Selection"))
        t.l((gone, 0), (out, 0))
    size = S.L.HERO_EXTENT / S.L.CHUNKS
    near = lambda ob: max(abs(ob.location.x - S.L.ARENA["center"][0]), abs(ob.location.y - S.L.ARENA["center"][1])) < half + size / 2
    for ob in [*(q for q in bpy.data.collections["Erg_Hero"].objects if near(q)), *(q for q in bpy.data.collections["Erg_Far"].objects if q.type == "MESH")]:        # the far desert goes on under the near one
        if "ForTheGouffre" not in ob.modifiers:
            m = ob.modifiers.new("ForTheGouffre", "NODES")
            m.node_group = ng
            ob.modifiers.move(len(ob.modifiers) - 1, 1)                                   # just after the dunes are made


def running():
    """The sand of the desert, where it runs. Of each point: flow, where it is on the whirl (maw_ground.drift); runs: how much it runs, how far it is from the
    middle (in 600 metres), how much of it has just been pushed there."""
    mat = bpy.data.materials.get("MAT_ErgSand_Running")
    if mat is not None:
        return mat
    mat = sand_shader.build_erg_sand().copy()
    mat.name = "MAT_ErgSand_Running"
    t = Tree(mat.node_tree)
    n = t.nodes
    sand, last, geo = n["Sand Surface"], n["Sand BSDF"], n["Geometry"]
    flow = t.n("ShaderNodeAttribute", "Flow", attribute_name="flow", attribute_type="GEOMETRY")
    runs = t.n("ShaderNodeSeparateXYZ", "How It Runs")
    t.l((t.n("ShaderNodeAttribute", "Runs", attribute_name="runs", attribute_type="GEOMETRY"), "Vector"), (runs, 0))
    much, far, fresh = (runs.outputs[k] for k in range(3))

    def threads(name, across, along, detail, rough=0.55):
        q = t.n("ShaderNodeTexNoise", name, noise_dimensions="3D")
        q.inputs["Scale"].default_value, q.inputs["Detail"].default_value, q.inputs["Roughness"].default_value = 1.0, detail, rough
        t.l(t.vmath("MULTIPLY", (flow, "Vector"), (across, across, along)), (q, "Vector"))
        return q.outputs["Factor"]
    # no ripples there
    still = t.math("SUBTRACT", 1.0, t.math("MINIMUM", t.math("ADD", t.math("MULTIPLY", much, 1.7), fresh), 1.0), label="Lies Still")
    for k in ("Ripple Mask", "Streak Mask", "Megaripple"):
        t.l(t.math("MULTIPLY", sand.inputs[k].links[0].from_socket, still), (sand, k))
    # its colours turn with it
    broad, veins, fine = threads("Great Bands", 2.4, 1.1, 5), threads("Veins", 13.0, 2.6, 6), threads("Threads Of Sand", 88.0, 8.0, 7, 0.62)
    c = t.mix_color(t.map_range(broad, 0.36, 0.64), (*PALETTE["beige"], 1), (*PALETTE["ochre"], 1), label="Running Beige-Ochre")
    c = t.mix_color(t.math("MULTIPLY", t.map_range(veins, 0.48, 0.70), 0.55), c, (*PALETTE["copper"], 1), label="Running Copper")
    c = t.mix_color(t.math("MULTIPLY", t.math("MULTIPLY", t.map_range(broad, 0.47, 0.60), t.map_range(veins, 0.36, 0.56)), 0.92), c, (*PALETTE["spice"], 1), label="Running Ember")
    c = t.mix_color(t.math("MULTIPLY", t.map_range(fine, 0.50, 0.74), 0.40), c, (*PALETTE["ivory"], 1), label="Dry Threads")
    c = t.mix_color(t.math("MULTIPLY", t.map_range(fine, 0.46, 0.26), 0.34), c, (*(0.55 * v for v in PALETTE["copper"][:3]), 1), label="Damp Threads")
    c = t.mix_color(1.0, c, (n["Opposition Gain"], 0), blend="MULTIPLY", label="Running, Seen From The Sun")
    amount = t.math("MINIMUM", t.math("MULTIPLY", much, 1.25), 1.0)
    t.l(t.mix_color(amount, last.inputs["Base Color"].links[0].from_socket, c, label="Still Or Running"), (last, "Base Color"))
    # its relief, in metres: threads, lumps, what has just fallen
    clods = t.n("ShaderNodeTexNoise", "Clods", noise_dimensions="3D")
    clods.inputs["Scale"].default_value, clods.inputs["Detail"].default_value, clods.inputs["Roughness"].default_value = 0.16, 7.0, 0.60
    t.l((geo, "Position"), (clods, "Vector"))
    high = t.math("MULTIPLY", t.math("MULTIPLY", t.math("ADD", fine, t.math("MULTIPLY", threads("Lumps", 70.0, 46.0, 5), 0.45)), far), t.math("MULTIPLY", much, 2.6))
    high = t.math("ADD", high, t.math("MULTIPLY", clods.outputs["Factor"], t.math("MULTIPLY", fresh, 1.9)), label="Relief")
    bump = t.n("ShaderNodeBump", "Running Relief")
    bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = 1.0, 1.0
    t.l(high, (bump, "Height"))
    t.l((sand, "Normal"), (bump, "Normal"))
    t.l((bump, 0), (last, "Normal"))
    return mat


def lines(eye, half, fine=0.7, wide=WIDE, every=105.0):
    """Lines of a grid: closer near the eye. From -half to half."""
    if eye is None:
        return np.linspace(-half, half, int(2 * half / wide) + 1)
    out = [[], []]
    for k, way in enumerate((1, -1)):
        x = eye
        while -half < x + 1e-6 and x - 1e-6 < half:
            out[k].append(x)
            x += way * min(max(abs(x - eye) / every, fine), wide)
    p = np.array(out[1][:0:-1] + out[0])
    p = p[(p > -half + 1) & (p < half - 1)]
    return np.concatenate([[-half], p, [half]])


class Ground:
    """The plain round it, as a mesh. eye: where the camera stands (desert, metres), if it stands on it."""

    def __init__(self, terrain, plain, shot, collection, eye=None):
        self.terrain, self.plain, self.shot = terrain, plain, shot
        o = np.array(S.L.ARENA["center"])
        self.o = o
        near = eye is not None and (np.abs(eye[:2] - o) < HALF - SIDE - 20).all()
        cut()
        self.pieces = [self.piece("Plain", *(lines(eye[k] - o[k] if near else None, HALF) for k in range(2)), collection)]
        self.near = None
        if near:
            self.near = eye[:2] - o
            p = self.piece("Plain_Near", *(self.near[k] + np.linspace(-SIDE, SIDE, 129) for k in range(2)), collection)
            m = p["ob"].modifiers.new("CloseDetail", "SUBSURF")
            m.subdivision_type, m.levels, m.render_levels, m.use_adaptive_subdivision, m.adaptive_space, m.adaptive_pixel_size = "SIMPLE", 0, 0, True, "PIXEL", 1.5
            p["ob"]["sand_displaced"] = 1.0
            c = bpy.context.scene.cycles
            c.dicing_rate, c.max_subdivisions, c.offscreen_dicing_scale = 1.5, 8, 8.0
            c.dicing_camera = bpy.context.scene.camera
            self.pieces.append(p)

    def piece(self, name, x, y, collection):
        X, Y = (v.astype(np.float64) for v in np.meshgrid(x, y))
        W = np.stack([X + self.o[0], Y + self.o[1]], -1)
        q = S.to_maw(0.0)(np.stack([W[..., 0], W[..., 1], 0 * X], -1))
        level = self.terrain.height(W[..., 0], W[..., 1]) + S.hump(self.shot, q[..., 0], q[..., 1])
        a, b = X.shape
        i = np.arange(a - 1)[:, None] * b + np.arange(b - 1)[None]
        F = np.stack([i, i + 1, i + b + 1, i + b], -1).reshape(-1, 4)
        ob = mesh(name, np.stack([W[..., 0], W[..., 1], level], -1).reshape(-1, 3), F, running(), collection, runs=np.zeros((X.size, 3), np.float32), flow=np.zeros((X.size, 3), np.float32))
        D._uv(ob)
        return dict(ob=ob, X=X, Y=Y, W=W, q=q[..., :2].astype(np.float32), level=level, r=np.hypot(q[..., 0], q[..., 1]))

    def pose(self, t):
        """t: seconds of Rise (30 and more: all is done)."""
        for p in self.pieces:
            x, y = p["q"][..., 0], p["q"][..., 1]
            h, pushed = self.plain.both(x, y, t)
            z = p["level"] + h
            edge = np.maximum(np.abs(p["X"]), np.abs(p["Y"]))
            if p is self.pieces[0]:
                z = z - 0.25 * G.step(HALF - 14, HALF - 2, edge)                               # it goes under the dunes all round
                if self.near is not None:                                                       # and under the finer sand at our feet
                    z = z - 0.6 * G.step(SIDE - 1, SIDE - 8, np.maximum(np.abs(p["X"] - self.near[0]), np.abs(p["Y"] - self.near[1])))
            me = p["ob"].data
            me.vertices.foreach_set("co", np.stack([p["W"][..., 0], p["W"][..., 1], z], -1).astype(np.float32).ravel())
            runs = np.stack([float(G._trace(t)) * G.caught(p["r"], t), p["r"] / 600, G.step(0.4, 5.0, pushed)], -1)
            me.attributes["runs"].data.foreach_set("vector", runs.astype(np.float32).ravel())
            me.attributes["flow"].data.foreach_set("vector", G.drift(x, y, t).astype(np.float32).ravel())
            me.update()

    def height(self, x, y, t):
        """How high the sand is at one place of the desert."""
        q = S.to_maw(0.0)(np.array([x, y, 0.0]))
        a, b = np.array([q[0]], np.float32), np.array([q[1]], np.float32)
        return float(self.terrain.height(x, y)) + float(S.hump(self.shot, a, b)[0]) + float(self.plain.height(a, b, t)[0])


def veiled(mats, p):
    """The dust of the air in these materials, as in the rest of the desert."""
    haze = bpy.context.scene.world.node_tree.nodes["Dust Radiance"].outputs[0].default_value[:]
    for m in mats:
        D.hazy(m)
        m.node_tree.nodes["Haze Color"].outputs[0].default_value, m.node_tree.nodes["Visibility m"].outputs[0].default_value = haze, p["vis"]
    return haze


def light(it, name, cam, detail):
    """The sun and the sky of a shot."""
    s = dict(S.SUN, **{k: v for k, v in S.SHOTS[name].items() if k in ("sun", "vis")})
    p, _ = D.light(cam, "arrakis", detail, az=(236 - s["sun"][0] - S.TURN) % 360, el=s["sun"][1], vis=s["vis"], **dict(dict(exposure=-0.75), **S.SHOTS[name].get("light", {})))
    return p, veiled([*(it.mats if it else ()), running()], p)
