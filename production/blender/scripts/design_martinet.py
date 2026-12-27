"""The martinet, looked at.

    python design_martinet.py look --pose flight --view front,top,side --out picture_%.png        # in a grey studio
    python design_martinet.py desert --shot chase --out picture_%.png                              # over the dunes of the game
"""
from __future__ import annotations

import argparse
import json
import math
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import swift_matter  # noqa: E402
import swift_shape as W  # noqa: E402

# round from the nose towards its left (degrees), up, how far, what is looked at, lens
VIEWS = dict(quarter=(38, 16, 24, (0, 0.6, 0.0), 45), top=(180, 89, 40, (0, 1.6, 0), 60), front=(0, 3, 22, (0, 0, 0.1), 60), side=(90, 4, 26, (0, 1.5, 0), 60), below=(50, -32, 24, (0, 0.8, 0), 45),
             head=(42, 7, 6.2, (0.1, -3.2, 0.0), 60), face=(8, 1, 6.0, (0.0, -3.6, -0.1), 60), back=(140, 24, 22, (0, 1.5, 0), 45), root=(64, 30, 7.0, (1.6, 0.2, 0.4), 50), foot=(60, 5, 5, (1.0, 0.4, -2.0), 50))


def craft(collection, pose, right=None, fire=1.0):
    t = time.time()
    root = bpy.data.objects.new("MARTINET", None)
    collection.objects.link(root)
    obs = W.build(pose, right).objects(collection, swift_matter.materials(fire), root)
    print("%d pieces, %.2f million quads, %.0f s" % (len(obs), sum(len(o.data.polygons) for o in obs.values()) / 1e6, time.time() - t), flush=True)
    return root, obs


def area(sc, name, at, to, size, watts, color):
    L = bpy.data.lights.new(name, "AREA")
    L.shape, L.size, L.size_y, L.energy, L.color = "RECTANGLE", size[0], size[1], watts, color
    ob = bpy.data.objects.new(name, L)
    ob.location = at
    ob.rotation_euler = (Vector(at) - Vector(to)).to_track_quat("Z", "Y").to_euler()
    ob.visible_camera = False
    sc.collection.objects.link(ob)


def studio(a):
    """A grey room, three lights, a camera."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    w = sc.world = bpy.data.worlds.new("W")
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.30, 0.31, 0.33, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.55
    area(sc, "key", (16, -16, 13), (0, 0, 0), (10, 10), 9000, (1.0, 0.90, 0.78))
    area(sc, "rim", (-14, 14, 9), (0, 0, 0), (12, 5), 9000, (0.80, 0.88, 1.0))
    area(sc, "low", (4, -10, -14), (0, 0, 0), (16, 16), 2600, (1.0, 0.82, 0.62))
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.engine = "CYCLES"
    c = sc.cycles
    c.samples, c.use_adaptive_sampling, c.adaptive_threshold, c.use_denoising, c.max_bounces, c.transparent_max_bounces = a.samples, True, 0.04, True, 5, 12
    sc.view_settings.view_transform, sc.view_settings.look = "AgX", "AgX - Medium High Contrast"
    sc.render.use_persistent_data = True
    sc.render.resolution_x, sc.render.resolution_y = a.size
    return sc, cam


def aim(cam, view):
    az, el, far, at, lens = VIEWS[view]
    az, el, at = math.radians(az), math.radians(el), Vector(at)
    d = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
    cam.location, cam.data.lens = at + d * far, lens
    cam.rotation_euler = d.to_track_quat("Z", "Y").to_euler()


def look(a):
    sc, cam = studio(a)
    craft(sc.collection, getattr(W, a.pose.upper()))
    for v in a.view.split(","):
        aim(cam, v)
        sc.render.filepath = str(Path(a.out.replace("%", v)).resolve())
        bpy.ops.render.render(write_still=True)


def moves(a):
    """The poses it goes through: perched, a stroke of the wings, legs that come out."""
    import swift_motion as M
    sc, cam = studio(a)
    ship = M.Craft(sc.collection)
    poses = dict(perch=W.PERCH, half=M.blend(W.PERCH, M.beat(0.0), 0.5))
    poses |= {f"beat{int(p * 100):02d}": M.beat(p) for p in (0.0, 0.25, 0.5, 0.75)}
    poses |= dict(legs=M.blend(W.FLIGHT, W.STRIKE, 0.5), strike=W.STRIKE)
    for n in (a.pose.split(",") if a.pose != "flight" else poses):
        t = time.time()
        k = dict(L=poses[n], R=poses[n], root=Matrix.Identity(4), fan=0.0)
        ship.play(k, k)
        t1 = time.time()
        for v in a.view.split(","):
            aim(cam, v)
            sc.render.filepath = str(Path(a.out.replace("%", n + "_" + v)).resolve())
            bpy.ops.render.render(write_still=True)
        print("%s: bent in %.1f s, seen in %.1f s" % (n, t1 - t, time.time() - t1), flush=True)


# place: metres on the erg; way: where the camera looks (degrees, clockwise from north); craft: across, ahead, height over the sand;
# turn: 0 it comes at the camera, 90 it goes to the left of the picture; pitch, bank in degrees; eye and at: across, ahead, height over the sand under the craft
EVENING = dict(name="arrakis", az=100, el=9, exposure=-0.45, vis=6000)
SHOTS = dict(
    # it wheels low over a dune, the near wing down
    chase=dict(place=(2300.0, -420.0), way=40, high=5.6, turn=-52, pitch=2, bank=46, eye=(1.0, -21.0, 3.0), at=(2.6, 0.0, 4.5), lens=22.5, stop=8, tilt=-5, skim=0.12, speed=40, cabin=60.0,
               pose="flight", light=EVENING | dict(az=145)),
    # it falls on something, talons first
    strike=dict(place=(2300.0, -420.0), way=70, high=5.4, turn=-24, pitch=9, bank=-9, eye=(1.0, -18.5, 1.6), at=(1.0, 0.0, 5.6), lens=26, stop=8, cabin=60.0, pose="strike", light=EVENING | dict(az=178, el=11)),
    # the head
    gaze=dict(place=(2300.0, -420.0), way=40, high=6.0, turn=-28, pitch=0, bank=10, eye=(-2.6, -11.5, 6.1), at=(-1.5, -1.6, 5.85), lens=50, stop=4, cabin=30.0, pose="flight", light=EVENING | dict(az=168, el=11)),
)


def wake(sc, tip, way, terrain, seed=2, much=1.0, long=26.0):
    """The sand a wing tip lifts as it skims the dune: it starts at the tip and swells behind it."""
    rng, mat = np.random.default_rng(seed), swift_matter.dust(0.9 * much)
    import bmesh
    me = bpy.data.meshes.new("puff")
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    d = 0.0
    while d < long:
        r = 0.35 + 0.115 * d * rng.uniform(0.8, 1.25)
        p = np.array(tip[:2]) - np.array(way[:2]) * d + rng.normal(0, 0.10 * r, 2)
        z = float(terrain.height(np.array([p[0]]), np.array([p[1]]))[0])
        ob = bpy.data.objects.new("puff", me)
        ob.location = (*p, z + 0.35 * r)
        ob.scale = (r * 1.5, r * 1.1, r * rng.uniform(0.6, 0.95))
        ob.rotation_euler.z = math.atan2(way[1], way[0]) + rng.uniform(-0.3, 0.3)
        ob.color = (1, 1, 1, float(np.exp(-d / (0.55 * long))))
        sc.collection.objects.link(ob)
        d += r * 0.75


def desert(a):
    import render_previews as RP
    import thopter_desert as D
    import wind_fx
    shot = SHOTS[a.shot]
    terrain = wind_fx.Terrain(D.ROOT / "cache" / "erg_hero_height.npy")
    sc, col = D.open_desert("MARTINET")
    shot = shot | {k: v for k, v in a.change.items() if k != "light"}
    shot["light"] = shot["light"] | a.change.get("light", {})
    w = math.radians(shot["way"])
    ahead, right = np.array([math.sin(w), math.cos(w)]), np.array([math.cos(w), -math.sin(w)])
    x, y = shot["place"]
    level = float(terrain.height(np.array([x]), np.array([y]))[0])
    put = lambda q: (*(np.array((x, y)) + right * q[0] + ahead * q[1]), level + q[2])
    root, obs = craft(col, getattr(W, shot["pose"].upper()), fire=shot["light"].get("fire", 7.0))
    M = Matrix.Rotation(-w + math.radians(shot["turn"]), 4, "Z") @ Matrix.Rotation(math.radians(-shot["pitch"]), 4, "X") @ Matrix.Rotation(math.radians(shot["bank"]), 4, "Y")
    root.matrix_world = Matrix.Translation((x, y, level + shot["high"])) @ M
    lamp = bpy.data.lights.new("cabin", "POINT")
    lamp.energy, lamp.color, lamp.shadow_soft_size = shot.get("cabin", 260.0), (1.0, 0.52, 0.22), 0.12
    ob = bpy.data.objects.new("cabin", lamp)
    ob.parent, ob.location = root, (0.0, 1.72 - W.CG, 0.12)
    col.objects.link(ob)
    if shot.get("skim") is not None:                                                   # as low as its wing allows
        me = obs[shot.get("lowest", "hand_L")].data
        v = np.empty(len(me.vertices) * 3, np.float32)
        me.vertices.foreach_get("co", v)
        v = v.reshape(-1, 3) @ np.array(M.to_3x3()).T + (x, y, level + shot["high"])
        over = v[:, 2] - terrain.height(v[:, 0], v[:, 1])
        k = int(np.argmin(over))
        shift = shot["skim"] - float(over[k])
        shot["high"] += shift
        root.matrix_world = Matrix.Translation((x, y, level + shot["high"])) @ M
        flight = np.array(M.to_3x3() @ Vector((0, -1, 0)))
        print("lowered by %.2f m: it flies %.2f m over the sand" % (-shift, shot["high"]), flush=True)
        if a.dust:
            wake(sc, v[k] + (0, 0, shift), flight / np.hypot(*flight[:2]), terrain, much=a.dust)
        lift = shift
    else:
        lift = 0.0
    eye = list(np.array(put(shot["eye"])) + (0, 0, lift))
    under = float(terrain.height(np.array([eye[0]]), np.array([eye[1]]))[0])
    print("sand under the craft %.1f m, under the camera %.1f m" % (level, under), flush=True)
    eye[2] = max(eye[2], under + 1.1)
    cam = D.camera("CAM_Martinet", eye, tuple(np.array(put(shot["at"])) + (0, 0, lift)), shot["lens"], shot["stop"])
    cam.rotation_euler = (cam.rotation_euler.to_matrix() @ Matrix.Rotation(math.radians(shot.get("tilt", 0)), 3, "Z")).to_euler()
    D.light(cam, detail=a.detail, **shot["light"])
    c = sc.cycles
    sc.render.engine, sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = "CYCLES", *a.size, 100
    c.samples, c.use_denoising, c.use_adaptive_sampling, c.adaptive_threshold = a.samples, True, True, 0.03
    c.max_bounces, c.transparent_max_bounces, c.glossy_bounces, c.volume_bounces, c.sample_clamp_direct = 6, 24, 3, 2, 45.0
    sc.view_settings.exposure = RP.BASE_EXPOSURE + shot["light"]["exposure"]
    sc.render.image_settings.file_format, sc.render.image_settings.color_depth = "PNG", "8"
    sc.render.filepath = str(Path(a.out.replace("%", a.shot)).resolve())
    c.volume_step_rate = 3.0
    if shot.get("speed"):                                                              # the camera flies beside it: the sand near them runs
        go = np.array(M.to_3x3() @ Vector((0, -1, 0))) * shot["speed"] / 48.0
        for o in (cam, root):
            here = o.location.copy()
            for f, k in ((0, -1), (2, 1)):
                o.location = here + Vector(go) * k
                o.keyframe_insert("location", frame=f)
            for layer in o.animation_data.action.layers:
                for strip in layer.strips:
                    for bag in strip.channelbags:
                        for fc in bag.fcurves:
                            for kp in fc.keyframe_points:
                                kp.interpolation = "LINEAR"
        sc.frame_set(1)
        sc.render.use_motion_blur, sc.render.motion_blur_shutter = True, 0.5
    t = time.time()
    bpy.ops.render.render(write_still=True)
    print("rendered in %.0f s" % (time.time() - t), flush=True)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("what", choices=["look", "moves", "desert"])
    ap.add_argument("--pose", default="flight")
    ap.add_argument("--view", default="quarter")
    ap.add_argument("--shot", default="chase")
    ap.add_argument("--res", dest="size", type=lambda s: tuple(map(int, s.split("x"))), default=(1280, 720))
    ap.add_argument("--samples", type=int, default=16)
    ap.add_argument("--change", type=json.loads, default={}, help="other values for the shot, as JSON")
    ap.add_argument("--detail", type=float, default=3.0)
    ap.add_argument("--dust", type=float, default=1.0)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    globals()[a.what](a)
