"""The arms one carries, in Blender.

    node production/blender/scripts/pull_arms.mjs <a checkout of main>        their measures, from the game, once
    python build_arms.py look --kind breaker --view hero --out picture.png    one of them laid on the sand
    python build_arms.py board --out board.png                                the three, seen from the side, one above another
"""
from __future__ import annotations

import argparse
import math
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import arms_model as M  # noqa: E402
import arms_studio as S  # noqa: E402

# view: where the camera is (degrees round from the muzzle, height in degrees), how much of the arm it sees, where along it, lens
VIEWS = dict(hero=(68, 46, 0.98, 0.0, 85), side=(90, 3, 1.08, 0.0, 135), left=(-68, 40, 1.0, 0.0, 85), detail=(76, 52, 0.50, -0.12, 100))


def bounds(arm):
    bpy.context.view_layer.update()
    p = np.array([o.matrix_world @ Vector(c) for o in arm.parts.values() for c in o.bound_box])
    return p.min(0), p.max(0)


def lay(sc, arm, lift=0.035, roll=0.0):
    """Laid on the sand (rolled onto its side by `roll` degrees), its middle at the origin."""
    arm.root.rotation_euler = (0, math.radians(roll), 0)
    lo, hi = bounds(arm)
    arm.root.location = (-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2] + lift)
    return (hi - lo)


def aim_camera(sc, arm, view, size, stop=5.6):
    w, h, much, along, lens = VIEWS[view]
    lo, hi = bounds(arm)
    c, L = (lo + hi) / 2, float(hi[1] - lo[1])
    at = Vector((c[0], c[1] - along * L, c[2]))
    fov = 2 * math.atan(18.0 / lens)
    far = much * L / (2 * math.tan(fov / 2))
    a, b = math.radians(w), math.radians(h)
    # 0 degrees: in front of the muzzle (-y); 90: on its left (+x)
    d = Vector((math.sin(a) * math.cos(b), -math.cos(a) * math.cos(b), math.sin(b)))
    S.camera(sc, at + d * far, at, lens, stop)


def studio_look(a):
    """Against the dark, as such things are shown."""
    sc = S.scene()
    arm = M.load(a.kind, sc.collection)
    d = lay(sc, arm, 0.0)
    bg = sc.world.node_tree.nodes["Background"]
    for link in list(bg.inputs["Color"].links):
        sc.world.node_tree.links.remove(link)
    bg.inputs["Color"].default_value = (0.05, 0.052, 0.06, 1)
    for o in sc.objects:
        if o.type == "LIGHT" and o.name == "sun":
            o.data.energy, o.data.color = 4.0, (1.0, 0.93, 0.86)
        elif o.type == "LIGHT":
            o.data.energy *= 4.0
            o.data.color = (0.75, 0.84, 1.0) if o.name == "rim" else (0.90, 0.93, 1.0)
    c = Vector((0, 0, float(d[2]) / 2))
    for i, (way, far, to) in enumerate((((0.90, -0.42, 0.17), 2.45, 0.0), ((0.86, -0.30, 0.34), 1.15, -0.18))):
        way = Vector(way).normalized()
        at = c + Vector((0, float(d[1]) * to, 0))
        S.camera(sc, at + way * float(d[1]) * far, at, 85, 11.0 if i == 0 else 5.6)
        S.settings(sc, a.size, a.samples, Path(a.out.replace("%", str(i))).resolve(), 0.2)
        bpy.ops.render.render(write_still=True)


def look(a):
    sc = S.scene()
    arm = M.load(a.kind, sc.collection)
    lay(sc, arm, -0.006, -80)
    S.sand(sc)
    for v in a.view.split(","):
        aim_camera(sc, arm, v, a.size, 8.0 if v == "side" else 4.0)
        S.settings(sc, a.size, a.samples, Path(a.out.replace("%", v)).resolve(), -0.15)
        bpy.ops.render.render(write_still=True)


# ------------------------------------------------------------------ played ---
def conj(m):
    """A matrix in the axes of the game, as one in Blender's."""
    C = np.array([[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0], [0, 0, 0, 1]], float)
    return C @ m @ C.T


# where the camera is and what it looks at, axes of the game; lens. Behind the shoulder and to one side, so that both hands are seen
CAMS = dict(breaker=((1.14, 0.52, -0.40), (0.0, -0.01, 0.10), 55), needle=((1.55, 0.70, -0.50), (0.0, -0.01, 0.24), 49), rattle=((0.92, 0.50, -0.33), (0.0, 0.02, 0.02), 55))
ELBOWS = dict(L=(0.26, -0.26, -0.10), R=(-0.20, -0.20, -0.34))
HIGH = 0.46                                                                             # how high above the sand it is held


class Stage:
    def __init__(self, kind):
        import json

        import arms_hands as AH
        import arms_play as AP
        self.sc = sc = S.scene()
        self.arm = arm = M.load(kind, sc.collection)
        common = json.loads((M.CACHE / "common.json").read_text())
        self.play = AP.Play(kind, arm.meta, common)
        arm.root.matrix_world = Matrix.Translation((0, 0, HIGH))
        self.hands = AH.Hands(sc.collection)
        S.sand(sc)
        store = arm.parts["store"]
        self.thrown = bpy.data.objects.new("thrown", store.data)
        sc.collection.objects.link(self.thrown)
        self.cases = []
        brass = arm.mats["bronze"]
        for i in range(14):
            bpy.ops.mesh.primitive_cylinder_add(radius=0.0055, depth=0.026, vertices=14)
            ob = bpy.context.object
            ob.data.materials.append(brass)
            self.cases.append(ob)
        # the flame at the mouth: petals of light, and the light they throw
        T = M.Tree("MAT_Flame")
        out = T.node("ShaderNodeOutputMaterial")
        e = T.node("ShaderNodeEmission")
        e.inputs["Color"].default_value, e.inputs["Strength"].default_value = (1.0, 0.45, 0.10, 1), 14.0
        T.link(e.outputs[0], out.inputs[0])
        pts, faces = [(0.0, 0.0, 0.0)], []
        for k in range(5):
            a, b = 2 * math.pi * k / 5, 0.32
            tip = (math.cos(a) * 0.055, -0.10, math.sin(a) * 0.055)
            l, r = [(math.cos(a + d) * 0.016, -0.03, math.sin(a + d) * 0.016) for d in (-b, b)]
            n = len(pts)
            pts += [l, tip, r]
            faces.append((0, n, n + 1, n + 2))
        n = len(pts)
        pts += [(0.012, -0.02, 0), (0, -0.20, 0), (-0.012, -0.02, 0)]
        faces.append((0, n, n + 1, n + 2))
        me = bpy.data.meshes.new("flame")
        me.from_pydata(pts, [], faces)
        me.materials.append(T.mat)
        self.flame = bpy.data.objects.new("flame", me)
        sc.collection.objects.link(self.flame)
        L = bpy.data.lights.new("flash", "POINT")
        L.color, L.shadow_soft_size = (1.0, 0.55, 0.2), 0.03
        self.light = bpy.data.objects.new("flash", L)
        sc.collection.objects.link(self.light)
        eye, at, lens = CAMS[kind]
        up = np.array((0, 0, HIGH))
        S.camera(sc, M.turn(np.array(eye)) + up, M.turn(np.array(at)) + up, lens, 5.6)

    def pose(self, t):
        s = self.play.at(t)
        base = Matrix.Translation((0, 0, HIGH)) @ Matrix(conj(s["arm"]).tolist())
        arm = self.arm
        arm.root.matrix_world = base
        for name, ob in arm.parts.items():
            ob.matrix_local = Matrix(conj(s["parts"].get(name, np.eye(4))).tolist())
        arm.parts["store"].hide_render = s["gone"]
        arm.charge(s["charge"])
        self.thrown.hide_render = s["thrown"] is None
        if s["thrown"] is not None:
            self.thrown.matrix_world = base @ Matrix(conj(s["thrown"]).tolist())
        B = np.array(base)
        place = lambda p: B[:3, :3] @ M.turn(p) + B[:3, 3]
        way = lambda p: B[:3, :3] @ M.turn(p)
        for side, key in (("L", "left"), ("R", "right")):
            h = s[key]
            elbow = M.turn(np.array(ELBOWS[side])) + (0, 0, HIGH) + (B[:3, 3] - (0, 0, HIGH)) * 0.6
            self.hands.put(side, place(h["at"]), way(h["thumb"]), way(h["along"]), h["was"], h["hold"], h["closed"], elbow)
        for i, ob in enumerate(self.cases):
            ob.hide_render = i >= len(s["cases"])
            if i < len(s["cases"]):
                p, a = s["cases"][i]
                ob.matrix_world = Matrix.Translation(Vector(place(p))) @ Matrix.Rotation(a, 4, "X") @ Matrix.Rotation(a * 0.7, 4, "Z")
        mouth = place(s["muzzle"])
        self.flame.hide_render = not s["flash"]
        self.flame.matrix_world = Matrix.Translation(Vector(mouth)) @ base.to_3x3().to_4x4() @ Matrix.Rotation(s["shot"] * 1.9, 4, "Y") @ Matrix.Scale(0.8 + 0.4 * ((s["shot"] * 0.618) % 1), 4)
        self.light.location = Vector(mouth) + Vector((0, -0.05, 0))
        self.light.data.energy = 4.0 if s["flash"] else 0.0
        return s


def film(a):
    """Frames of one arm played: out_dir/kind_0001.png …; with --times, only those moments."""
    st = Stage(a.kind)
    out = Path(a.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    times = [float(x) for x in a.times.split(",")] if a.times else [i / a.fps for i in range(int(st.play.long * a.fps))]
    S.settings(st.sc, a.size, a.samples, out / "x.png", -0.15)
    for i, t in enumerate(times):
        path = out / f"{a.kind}_{i:04d}.png"
        if path.exists() and not a.times:
            continue
        st.pose(t)
        st.sc.render.filepath = str(path)
        bpy.ops.render.render(write_still=True)


def sound(a):
    """Every sound by itself, and the sound of each arm played: out_dir/…wav."""
    import json

    import arms_play as AP
    import arms_sound as AS
    out = Path(a.out).resolve()
    bank = AS.sounds()
    for name, x in bank.items():
        AS.write(out / f"{name}.wav", x)
    common = json.loads((M.CACHE / "common.json").read_text())
    for kind in ("breaker", "needle", "rattle"):
        AS.write(out / "played" / f"{kind}.wav", AS.mix(AP.Play(kind, M.data(kind)[0], common), bank))


def board(a):
    sc = S.scene(sun=(38, 70))
    mats = M.materials()
    arms = [M.load(k, sc.collection, mats) for k in M.KINDS] if hasattr(M, "KINDS") else [M.load(k, sc.collection, mats) for k in ("breaker", "needle", "rattle")]
    bpy.context.view_layer.update()
    z, spans = 0.0, []
    for arm in reversed(arms):
        lo, hi = bounds(arm)
        arm.root.location = (0, -(lo[1] + hi[1]) / 2, z - lo[2])
        spans.append((arm.kind, z, z + hi[2] - lo[2], hi[1] - lo[1]))
        z += hi[2] - lo[2] + 0.075
    # a wall of sand-coloured plaster behind them
    bpy.ops.mesh.primitive_plane_add(size=8, location=(-0.45, 0, 0.5), rotation=(0, math.radians(90), 0))
    T = M.Tree("MAT_Wall")
    co = T.node("ShaderNodeTexCoord").outputs["Object"]
    bpy.context.object.data.materials.append(T.done(T.mix(T.noise(co, 9.0, 8.0), (0.20, 0.13, 0.08), (0.34, 0.23, 0.15)), 0.95, 0.0, height=T.mul(T.noise(co, 120.0, 4.0), 0.002), bevel=0.0))
    wide = max(s[3] for s in spans) + 0.14
    high = z - 0.075 + 0.16
    far = 135 / 36 * wide
    mid = Vector((0, 0, (z - 0.075) / 2))
    S.camera(sc, mid + Vector((far, 0, 0)), mid, 135, None)
    S.settings(sc, (a.size[0], int(a.size[0] * high / wide)), a.samples, Path(a.out).resolve(), -0.1)
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="do", required=True)
    for name, fn in (("look", look), ("board", board), ("film", film), ("sound", sound), ("studio", studio_look)):
        p = sub.add_parser(name)
        p.set_defaults(fn=fn)
        p.add_argument("--kind", default="breaker")
        p.add_argument("--view", default="hero")
        p.add_argument("--res", dest="size", type=lambda s: tuple(map(int, s.split("x"))), default=(1600, 900))
        p.add_argument("--samples", type=int, default=48)
        p.add_argument("--out", required=True)
        p.add_argument("--times", default="")
        p.add_argument("--fps", type=int, default=24)
    a = ap.parse_args()
    a.fn(a)
