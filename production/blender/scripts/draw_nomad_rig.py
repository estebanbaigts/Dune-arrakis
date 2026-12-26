"""The skeleton of the nomads and their hands, drawn to be judged before anybody is dressed.

    python draw_nomad_rig.py hands    --out planche.png          every pose of a hand, seen from the palm and from the side
    python draw_nomad_rig.py skeleton --out squelette.png        the body seen through, and its bones
    python draw_nomad_rig.py grab     --out folder               the frames of a hand that opens, takes, and closes finger by finger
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
from mathutils import Vector  # noqa: E402

import build_fremen as B  # noqa: E402
import fremen as F  # noqa: E402
import human as H  # noqa: E402
import nomad_rig as R  # noqa: E402

LABELS = dict(rest="repos", open="ouverte", rake="râteau", cup="creux", handful="poignée pleine", staff="bâton", rope="corde", fist="poing", point="index pointé", trigger="détente")


def material(name, colour, rough=0.55, alpha=1.0, glow=0.0, sss=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    q = m.node_tree.nodes["Principled BSDF"]
    q.inputs["Base Color"].default_value = (*colour, 1)
    q.inputs["Roughness"].default_value = rough
    q.inputs["Alpha"].default_value = alpha
    q.inputs["Subsurface Weight"].default_value = sss
    q.inputs["Subsurface Scale"].default_value = 0.004
    q.inputs["Emission Color"].default_value = (*colour, 1)
    q.inputs["Emission Strength"].default_value = glow
    return m


def scene(size, samples):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.20, 0.16, 0.13, 1)
    bg.inputs[1].default_value = 1.0
    for name, energy, colour, to in (("key", 3.2, (1.0, 0.88, 0.74), (0.5, -0.7, 0.6)), ("fill", 0.7, (0.72, 0.80, 1.0), (-0.8, -0.4, 0.2)), ("rim", 2.0, (1.0, 0.75, 0.5), (-0.2, 0.8, 0.4))):
        o = bpy.data.objects.new(name, bpy.data.lights.new(name, "SUN"))
        o.data.energy, o.data.color, o.data.angle = energy, colour, math.radians(20)
        o.rotation_euler = Vector(to).to_track_quat("Z", "Y").to_euler()
        sc.collection.objects.link(o)
    B.settings(sc, size, samples, "/tmp/unused.png")
    sc.view_settings.look = "AgX - Base Contrast"
    return sc


def add(sc, ob):
    sc.collection.objects.link(ob)
    return ob


def rod(sc, a, b, r, mat, r2=None, sides=12):
    a, b = np.asarray(a, float), np.asarray(b, float)
    d = R.unit(b - a)
    u = R.unit(np.cross(d, (0.3, 0.5, 0.8)))
    v = np.cross(d, u)
    t = np.linspace(0, 2 * math.pi, sides, endpoint=False)
    ring = np.cos(t)[:, None] * u + np.sin(t)[:, None] * v
    p = np.concatenate([a + ring * r, b + ring * (r if r2 is None else r2)])
    i = np.arange(sides)
    j = (i + 1) % sides
    f = np.stack([i, j, j + sides, i + sides], 1)
    return add(sc, B.mesh("rod", p, f, mat, corner=40))


class Model:
    def __init__(self, who="sentinel"):
        self.h = H.Human(**F.WHO[who])
        self.bones = R.skeleton(self.h)
        self.names, self.W = R.weights(self.h, self.bones)

    def posed(self, spins=None, aims=None, twists=None):
        mv = R.turns(self.bones, aims or {}, twists, None, spins)
        return H.bend(self.h.points, self.W, self.names, mv), mv

    def body(self, sc, p, mat, only=None, finer=2):
        q = self.h.quads
        if only is not None:
            q = q[only[q].all(1)]
        used, back = np.unique(q, return_inverse=True)
        ob = add(sc, B.mesh("body", p[used], back.reshape(-1, 4), mat))
        m = ob.modifiers.new("finer", "SUBSURF")
        m.levels = m.render_levels = finer
        return ob

    def arm_only(self, side):
        keys = [i for i, n in enumerate(self.names) if n.endswith("." + side) and n.split(".")[0].rstrip("12345") in ("finger", "hand", "forearm", "wristtwist", "elbow", "fingers", "thumb")]
        return self.W[:, keys].sum(1) > 0.5


def held(sc, m, pose, mv, metal, cord):
    """What the hand holds in that pose, to judge the contact."""
    t, at = mv["hand.L"]
    hs = m.bones["socket.L"]
    a, b = t @ hs[1] + at, t @ hs[2] + at
    d = R.unit(b - a)
    along, across, palm = R.frame(m.bones, "L")
    out = t @ palm
    if pose == "staff":
        c = a
        rod(sc, c - d * 0.16, c + d * 0.14, 0.017, metal)
    if pose == "rope":
        rod(sc, a - d * 0.16 - out * 0.009, a + d * 0.14 - out * 0.009, 0.008, cord)


def shoot(sc, m, pose, view, out, mats, spins=None):
    skin, metal, cord = mats
    p, mv = m.posed(spins or R.hand(m.bones, "L", pose))
    for o in [o for o in sc.collection.objects if o.type in ("MESH", "CAMERA")]:
        bpy.data.objects.remove(o)
    m.body(sc, p, skin, m.arm_only("L"))
    held(sc, m, pose, mv, metal, cord)
    along, across, palm = R.frame(m.bones, "L")
    mid = m.bones["hand.L"][1] + along * 0.085 + palm * 0.015
    way = dict(palm=R.unit(palm * 1.0 - across * 0.25 + along * 0.15), side=R.unit(-across * 1.0 + palm * 0.25 + along * 0.1), top=R.unit(-across * 0.7 + along * 0.75))[view]
    cam = bpy.data.objects.new("CAM", bpy.data.cameras.new("CAM"))
    sc.collection.objects.link(cam)
    cam.data.lens, cam.data.clip_start = 135, 0.02
    eye = mid + way * 1.02
    # fingers up in the picture
    z = Vector(way)
    y = Vector(along) - z * Vector(along).dot(z)
    y.normalize()
    x = y.cross(z)
    from mathutils import Matrix
    cam.rotation_euler = Matrix((x, y, z)).transposed().to_euler()
    cam.location = eye
    sc.camera = cam
    sc.render.filepath = str(out)
    bpy.ops.render.render(write_still=True)


def hand_mats():
    return material("skin", (0.36, 0.17, 0.10), 0.52, sss=0.6), material("metal", (0.05, 0.05, 0.055), 0.35), material("cord", (0.45, 0.33, 0.18), 0.85)


def hands(a):
    from PIL import Image, ImageDraw, ImageFont
    sc = scene((430, 500), a.samples)
    m, mats = Model(), hand_mats()
    tmp = Path(a.tmp)
    poses = list(R.POSES)
    for pose in poses:
        for view in ("palm", "side"):
            shoot(sc, m, pose, view, tmp / f"h_{pose}_{view}.png", mats)
    W, Ht = 430, 500
    sheet = Image.new("RGB", (W * 2 * 2 + 30, (Ht + 46) * 5), (20, 17, 15))
    d = ImageDraw.Draw(sheet)
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 30)
    for i, pose in enumerate(poses):
        x, y = (i % 2) * (W * 2 + 30), (i // 2) * (Ht + 46)
        d.text((x + 16, y + 6), LABELS[pose], font=font, fill=(236, 212, 176))
        for j, view in enumerate(("palm", "side")):
            sheet.paste(Image.open(tmp / f"h_{pose}_{view}.png").convert("RGB"), (x + j * W, y + 46))
    sheet.save(a.out, quality=90)


def skeleton(a):
    sc = scene((2100, 1600), a.samples)
    m = Model()
    # arms a little down, one hand open, so that each bone is seen
    p, mv = m.posed({**R.hand(m.bones, "L", "open"), **R.hand(m.bones, "R", "open")})
    glass = material("glass", (0.55, 0.40, 0.32), 0.6, alpha=0.16)
    colours = dict(main=material("bone", (0.85, 0.72, 0.50), 0.4, glow=0.25), finger=material("finger", (0.90, 0.45, 0.14), 0.4, glow=0.45), helper=material("helper", (0.16, 0.62, 0.85), 0.4, glow=0.8), socket=material("socket", (0.35, 0.85, 0.30), 0.4, glow=0.8))
    for k, (shift, turn) in enumerate(((-0.55, 0.0), (0.88, math.radians(72)))):
        c, s = math.cos(turn), math.sin(turn)
        T = lambda q: np.asarray(q) @ np.array([[c, s, 0], [-s, c, 0], [0, 0, 1]]) + (shift, 0, 0)
        m.body(sc, T(p), glass, finer=1)
        for n, (parent, head, tail) in m.bones.items():
            if n == "held" or n.split(".")[0] in ("fingers1", "fingers2", "thumb1"):
                continue
            Rn, t = mv[n]
            h0, h1 = T(Rn @ head + t), T(Rn @ tail + t)
            base = n.split(".")[0]
            kind = "finger" if n.startswith("finger") else "helper" if base in ("elbow", "knee", "wristtwist", "pauldron") else "socket" if base == "socket" else "main"
            r = dict(finger=0.0042, helper=0.006, socket=0.004, main=0.017)[kind]
            if base in ("clavicle", "hand", "toe", "foot"):
                r = 0.010
            if kind == "helper":
                rod(sc, h0, h1, 0.019 if base != "wristtwist" else 0.008, colours[kind], 0.004)
                continue
            mid = h0 + 0.16 * (h1 - h0)
            rod(sc, h0, mid, r * 0.55, colours[kind], r)
            rod(sc, mid, h1, r, colours[kind], r * 0.25)
    cam = B.view(sc, (0.04, -8.6, 1.05), (0.04, 0.0, 0.905), 112)
    sc.render.filepath = str(a.out)
    bpy.ops.render.render(write_still=True)


def grab(a):
    sc = scene((640, 720), a.samples)
    m, mats = Model(), hand_mats()
    steps = [("rest", "open", 14), ("open", "open", 4), ("open", "cup", 14), ("cup", "handful", 30), ("handful", "handful", 8), ("handful", "rest", 16)]
    i = 0
    for x, y, n in steps:
        for k in range(n):
            shoot(sc, m, "grab", "palm", Path(a.out) / f"{i:03d}.png", mats, spins=R.between(m.bones, "L", x, y, (k + 1) / n))
            i += 1


def main():
    p = argparse.ArgumentParser()
    p.add_argument("mode", choices=["hands", "skeleton", "grab"])
    p.add_argument("--out", required=True)
    p.add_argument("--tmp", default="/tmp")
    p.add_argument("--samples", type=int, default=24)
    a = p.parse_args()
    globals()[a.mode](a)
    print("done", a.out, flush=True)


if __name__ == "__main__":
    main()
