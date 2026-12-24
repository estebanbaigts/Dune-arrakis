"""The sandworm in movement, for Blender: the body laid on its line at every frame, the ground that swells and opens, the pictures that
the sand in the air is added to afterwards (see sand_burst: it needs the light of the sun alone, and how far everything is)."""
from __future__ import annotations

import math

import bpy
import numpy as np
from mathutils import Euler

import sand_shader
import thopter_desert as D
import worm_body as B
import worm_ground as P
import worm_motion as K
import worm_plan as W
from bl_nodes import Tree, socket


def _move(ob, V, **marks):
    me = ob.data
    me.vertices.foreach_set("co", np.asarray(V, np.float32).ravel())
    for k, v in marks.items():
        me.attributes[k].data.foreach_set("value", np.asarray(v, np.float32).ravel())
    me.update()


class Animal:
    """The whole worm, as fine as a camera can show it from `eye` when it stands as at the moment `t`; pose() lays it on its line at any other."""

    def __init__(self, t, eye, pixel, skin, crystal, collection, move, coarse=0.14, reach=26.0):
        line, self.move = K.Line(t), move
        last = K.out(K.LASTS) + reach
        S, A, R, m = B.core(320)
        keep = S[:, 0] < last
        self.pieces = [(S[keep], A[keep], R[keep], {k: v[keep] for k, v in m.items()}, np.zeros(int(keep.sum()) * S.shape[1]))]
        for i, (s, long, proud) in enumerate(W.rings()):
            if s > last:
                break
            a, step = B._angles(line, s + long / 2, float(W.radius(s)), eye, pixel, coarse, 0.02)
            S, A, R, m = B.ring(i, s, long, proud, a, max(8, int(long / (2.0 * step))))
            self.pieces.append((S, A, R, m, (W.smooth(0.1, 1.0, (S - s) / long) * proud).ravel()))
        near = max(np.linalg.norm(eye - line.at(-5.0)[0]) - 28, 2.0)
        step = float(np.clip(1.15 * pixel * near, 0.035, coarse))
        self.fine, self.skin, self.crystal, self.col = (int(157 / step), int(40 / step)), skin, crystal, collection
        self.S, self.A, self.R = (np.concatenate([np.asarray(q[k], np.float64).ravel() for q in self.pieces]) for k in range(3))
        self.free = np.concatenate([q[4] for q in self.pieces])
        F, n = [], 0
        for q in self.pieces:
            F.append(B.grid(*q[0].shape) + n)
            n += q[0].size
        marks = {k: np.concatenate([np.asarray(q[3][k], np.float32).ravel() for q in self.pieces]) for k in self.pieces[0][3]}
        rest = np.stack([self.R * np.cos(self.A), self.R * np.sin(self.A), self.S], -1)
        self.body = B.mesh("Worm_Body", rest, np.concatenate(F), skin, collection, rest=rest, **marks)
        self.head = self.bite = self.gape = None
        print("worm in movement: %d rings, %d points, head %d x %d" % (len(self.pieces) - 1, n, *self.fine), flush=True)

    def pose(self, t):
        line, g = K.Line(t), round(K.gape(t), 4)
        lift = 0.55 * self.free * (0.5 + 0.5 * np.sin(self.S / 5.0 - 1.7 * t)) * W.smooth(4, 10, K.out(t) - self.S + 14)          # the rings breathe: their free edges rise in turn
        R = self.R * (1 + K.swell(self.S, t)) + lift
        _move(self.body, self.move(line.place(self.S, self.A, R)))
        if g != self.gape:
            self.gape, (S, A, R, m) = g, B.head(g, *self.fine)
            self.h = tuple(np.asarray(v, float).ravel() for v in (S, A, R))
            marks = {k: np.asarray(v, np.float32).ravel() for k, v in m.items()}
            if self.head is None:
                rest = np.stack([self.h[2] * np.cos(self.h[1]), self.h[2] * np.sin(self.h[1]), self.h[0]], -1)
                self.head = B.mesh("Worm_Head", rest, B.grid(*S.shape), self.skin, self.col, rest=rest, **marks)
            else:
                _move(self.head, np.zeros((len(self.h[0]), 3)), **marks)
        _move(self.head, self.move(line.place(*self.h)))
        v, f, m = B.teeth(line, g)
        if self.bite is None:
            self.bite = B.mesh("Worm_Teeth", self.move(v), f, self.crystal, self.col, **m)
            self.bite.data.set_sharp_from_angle(angle=0.75)
        else:
            _move(self.bite, self.move(v))
        return line


class Ground:
    """The plain above it, as a mesh: worm_ground tells its height."""

    def __init__(self, terrain, collection, step=0.25):
        self.p = P.Plain(step)
        self.level = terrain.height(self.p.X, self.p.Y)
        rows, cols = self.level.shape
        i = np.arange(rows - 1)[:, None] * cols + np.arange(cols - 1)[None]
        F = np.stack([i, i + 1, i + cols + 1, i + cols], -1).reshape(-1, 4)
        self.ob = B.mesh("Sand_Pushed_Up", np.stack([self.p.X, self.p.Y, self.level], -1).reshape(-1, 3), F, sand_shader.build_erg_sand(), collection)
        D._uv(self.ob)

    def pose(self, t):
        _move(self.ob, np.stack([self.p.X, self.p.Y, self.level + self.p.height(t) + 0.3 * self.p.e - 0.15], -1))


def passes(scene, folder, sun="SUN_Arrakis"):
    """What each frame keeps: everything, and the light of the sun alone, both cleaned; and how far each pixel is."""
    vl = scene.view_layers[0]
    for n in ("sun", "sky"):
        if n not in vl.lightgroups:
            vl.lightgroups.add(name=n)
    bpy.data.objects[sun].lightgroup = "sun"
    scene.world.lightgroup = "sky"
    vl.use_pass_z = True
    scene.cycles.use_denoising = True                                                       # for the passes that guide it; both pictures are cleaned below
    vl.cycles.denoising_store_passes = True
    ng = bpy.data.node_groups.new("COMP_Worm", "CompositorNodeTree")
    socket(ng, "Image", "OUTPUT", "NodeSocketColor")
    scene.compositing_node_group = ng
    t = Tree(ng)
    rl = t.n("CompositorNodeRLayers", "Render")
    rl.scene = scene
    out = t.n("CompositorNodeOutputFile", "To Files")
    out.format.media_type = "MULTI_LAYER_IMAGE"
    out.format.file_format, out.format.color_depth, out.format.exr_codec = "OPEN_EXR_MULTILAYER", "32", "ZIP"
    out.directory = str(folder)
    alone = t.n("CompositorNodeDenoise", "The Sun Alone, Clean")
    t.l((rl, "Combined_sun"), (alone, "Image"))
    t.l((rl, "Denoising Albedo"), (alone, "Albedo"))
    t.l((rl, "Denoising Normal"), (alone, "Normal"))
    for name, kind, src in (("all", "RGBA", (rl, "Image")), ("sun", "RGBA", (alone, 0)), ("far", "FLOAT", (rl, "Depth"))):
        out.file_output_items.new(kind, name)
        t.l(src, out.inputs[name])
    t.l((rl, "Image"), (t.n("NodeGroupOutput", "Output"), 0))


def render(scene, file):
    ng = scene.compositing_node_group
    ng.nodes["To Files"].file_name = file.stem + "_"
    scene.render.use_compositing = True
    bpy.ops.render.render(write_still=False)
    made = sorted(file.parent.glob(file.stem + "_*.exr"))
    made[-1].rename(file)


def camera_at(cam, eye, at, lens, shake=(0.0, 0.0)):
    """shake: degrees, across and up."""
    D.camera(cam.name, eye, at, lens)
    cam.rotation_euler = (cam.rotation_euler.to_matrix() @ Euler((math.radians(shake[1]), math.radians(shake[0]), 0)).to_matrix()).to_euler()
