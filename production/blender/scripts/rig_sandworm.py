"""The sandworm in its arena, ready to be played or animated by hand: scenes/sandworm.blend.

    python rig_sandworm.py [--detail 1] [--out FILE]

The rings, head and teeth of lib/worm_body, laid straight on the skeleton of lib/worm_light: the site moves the same bones in the same way.
Two ways to move it, both on RIG_Sandworm:
- its three movements, one after the other on the timeline: Breach, Sway, Withdraw. They play the property `mouth`: 0 shut, 1 wide open;
- a path. Set the property `on_path` to 1, bend the curve WORM_Path (Tab, then move its points): the worm lies along it. `advance` slides it, in metres,
  and `mouth_on_path` opens its mouth.
The sand in the air is not here: it belongs to the film (lib/sand_burst).
"""
from __future__ import annotations

import argparse
import math
import sys
import time
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parent / "lib")]
import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402
from scipy.spatial.transform import Rotation  # noqa: E402

import build_sandworm as S  # noqa: E402
import film_sandworm as F  # noqa: E402
import thopter_desert as D  # noqa: E402
import wind_fx  # noqa: E402
import worm_body as B  # noqa: E402
import worm_light as L  # noqa: E402
import worm_plan as W  # noqa: E402
import worm_shader as M  # noqa: E402

FPS = 24
AHEAD_LEFT_UP = [2, 0, 1]                                     # from the axes of the site (left, up, ahead) to those of the worm in Blender
MARKS = ("hollow", "flesh", "deep", "tone")


def lie(s, a, r):
    """From place along, angle and distance to the worm laid straight: ahead x, left y, up z, in metres."""
    return np.stack([-s, r * np.sin(a), r * np.cos(a)], -1).reshape(-1, 3) * W.SCALE


def rest(s, a, r):
    return np.stack([r * np.cos(a), r * np.sin(a), s], -1).reshape(-1, 3)


def hold(ob, s, rig):
    """Every point to the four bones that carry it. Weights in steps of 1/250: one call for all the points that share one."""
    J, H = L.weights(np.asarray(s, float).ravel())
    H = np.round(H * 250).astype(int)
    for bone in range(len(L.BONES)):
        g = ob.vertex_groups.new(name="Bone_%02d" % bone)
        i, k = np.nonzero((J == bone) & (H > 0))
        w = H[i, k]
        order = np.argsort(w, kind="stable")
        i, w = i[order], w[order]
        cuts = np.flatnonzero(np.diff(w)) + 1
        for part, much in zip(np.split(i, cuts), np.split(w, cuts)):
            if len(part):
                g.add(part.tolist(), float(much[0]) / 250, "REPLACE")
    ob.parent = rig
    m = ob.modifiers.new("Skeleton", "ARMATURE")
    m.object, m.use_vertex_groups = rig, True


def body(detail, hide, col):
    """All the rings, with the soft body under them."""
    pieces = [B.core(int(110 * detail), 1.6)]
    for i, (s, long, proud) in enumerate(W.rings()):
        near = s < 235
        around = int((330 if near else 190) * detail * (0.45 + 0.55 * float(W.radius(s)) / W.RADIUS))
        pieces.append(B.ring(i, s, long, proud, np.linspace(0, L.TAU, around, endpoint=False), B.cut(int((11 if near else 8) * detail), 3)))
    F_, n = [], 0
    for q in pieces:
        F_.append(B.grid(*q[0].shape) + n)
        n += q[0].size
    s, a, r = (np.concatenate([np.asarray(q[k], float).ravel() for q in pieces]) for k in range(3))
    marks = {k: np.concatenate([np.asarray(q[3][k], np.float32).ravel() for q in pieces]) for k in MARKS}
    return B.mesh("Worm_Body", lie(s, a, r), np.concatenate(F_)[:, ::-1], hide, col, rest=rest(s, a, r), **marks), s


def shapes(ob, half, shut):
    """The mouth: two shapes, played by the property `mouth` of the skeleton."""
    ob.shape_key_add(name="Wide Open", from_mix=False)
    for name, v in (("Half Open", half), ("Shut", shut)):
        ob.shape_key_add(name=name, from_mix=False).data.foreach_set("co", v.astype(np.float32).ravel())


def played(ob, rig):
    for name, how in (("Half Open", "1 - abs(2 * g - 1)"), ("Shut", "max(0, 1 - 2 * g)")):
        d = ob.data.shape_keys.key_blocks[name].driver_add("value").driver
        for var, what in (("m", "mouth"), ("h", "mouth_on_path"), ("p", "on_path")):
            v = d.variables.new()
            v.name, v.targets[0].id, v.targets[0].data_path = var, rig, '["%s"]' % what
        d.expression = how.replace("g", "(h if p > 0.5 else m)")


def head(detail, hide, col):
    size = int(560 * detail), int(150 * detail)
    q = [B.head(g, *size) for g in (1.0, 0.5, 0.0)]
    s, a, r, m = q[0]
    ob = B.mesh("Worm_Head", lie(s, a, r), B.grid(*s.shape), hide, col, rest=rest(s, a, r), **{k: np.asarray(m[k], np.float32).ravel() for k in MARKS})
    shapes(ob, *(lie(*p[:3]) for p in q[1:]))
    return ob, np.asarray(s, float).ravel()


def teeth(detail, crystal, col):
    blade = B.blade(8, 8 if detail < 1.5 else 14)
    q = [B.teeth(L._Straight(), g, blade) for g in (1.0, 0.5, 0.0)]
    ax = lambda v: v[:, AHEAD_LEFT_UP] * W.SCALE
    v, f, m = q[0]
    ob = B.mesh("Worm_Teeth", ax(v), f, crystal, col, **m)
    ob.data.set_sharp_from_angle(angle=0.75)
    shapes(ob, ax(q[1][0]), ax(q[2][0]))
    foot = -v.reshape(-1, len(blade[0]), 3)[:, 0, 2]                                 # a tooth is hard: one place of the body carries all of it
    return ob, np.repeat(foot, len(blade[0]))


def skeleton(col):
    """One flat bone every 80 m, all children of nothing: each one is put where it belongs."""
    arm = bpy.data.armatures.new("RIG_Sandworm")
    rig = bpy.data.objects.new("RIG_Sandworm", arm)
    col.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for k, s in enumerate(L.BONES):
        e = arm.edit_bones.new("Bone_%02d" % k)
        e.head, e.tail = (-s * W.SCALE, 0, 0), (-s * W.SCALE + 66.0, 0, 0)
        e.align_roll(Vector((0, 0, 1)))
    bpy.ops.object.mode_set(mode="OBJECT")
    arm.display_type, rig.show_in_front = "STICK", True
    for b in rig.pose.bones:
        b.rotation_mode = "QUATERNION"
    for name, value, low, high, what in (("mouth", 1.0, 0.0, 1.0, "Played by the movements: 0 shut, 1 wide open"),
                                         ("on_path", 0.0, 0.0, 1.0, "1: the worm lies along the curve WORM_Path instead of playing its movements"),
                                         ("advance", 0.0, -4000.0, 4000.0, "On the path: how far it has slid, in metres"),
                                         ("mouth_on_path", 0.7, 0.0, 1.0, "On the path: 0 shut, 1 wide open")):
        rig[name] = value
        rig.id_properties_ui(name).update(min=low, max=high, description=what)
    return rig


def movements(rig):
    """Breach, Sway, Withdraw: the same as in the files of the site, one key every other frame."""
    M0 = np.array([np.array(b.bone.matrix_local) for b in rig.pose.bones])
    at = 1
    rig.animation_data_create()
    for name, (t, P, Q, mouth) in L.clips(FPS // 2).items():
        act = bpy.data.actions.new("Worm_" + name)
        act.use_fake_user = True
        rig.animation_data.action = act
        n = len(t)
        frames = 1 + np.arange(n) * 2.0
        R = Rotation.from_quat(Q.reshape(-1, 4)).as_matrix().reshape(n, -1, 3, 3)[:, :, AHEAD_LEFT_UP]                 # its left, up, ahead
        R = np.stack([-R[..., 0], R[..., 2], R[..., 1]], -1)                                                          # the axes of a bone: right, along it, up
        P = P[..., AHEAD_LEFT_UP]
        turn = np.einsum("bji,tbjk->tbik", M0[:, :3, :3], R)
        move = np.einsum("bji,tbj->tbi", M0[:, :3, :3], P - M0[None, :, :3, 3])
        q = Rotation.from_matrix(turn.reshape(-1, 3, 3)).as_quat().reshape(n, -1, 4)[..., [3, 0, 1, 2]]
        for i in range(1, n):
            q[i] *= np.where((q[i] * q[i - 1]).sum(-1, keepdims=True) < 0, -1, 1)
        half, shut = mouth[:, 0], mouth[:, 1]
        g = np.where(shut > 0, half / 2, 1 - half / 2)
        curves = [('["mouth"]', 0, g, "Mouth")]
        for b in range(len(M0)):
            bone = 'pose.bones["Bone_%02d"].' % b
            curves += [(bone + "location", k, move[:, b, k], "Bone_%02d" % b) for k in range(3)] + [(bone + "rotation_quaternion", k, q[:, b, k], "Bone_%02d" % b) for k in range(4)]
        for path, k, v, group in curves:
            c = act.fcurve_ensure_for_datablock(rig, path, index=k, group_name=group)
            c.keyframe_points.add(n)
            c.keyframe_points.foreach_set("co", np.stack([frames, v], -1).astype(np.float32).ravel())
            for p in c.keyframe_points:
                p.interpolation, p.handle_left_type, p.handle_right_type = "BEZIER", "AUTO_CLAMPED", "AUTO_CLAMPED"
            c.update()
        act.use_frame_range = True
        act.frame_start, act.frame_end, act.use_cyclic = 1, frames[-1], name == "Sway"
        rig.animation_data.action = None
        track = rig.animation_data.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, at, act)
        strip.action_slot = act.slots[0]
        strip.extrapolation = "HOLD" if at == 1 else "HOLD_FORWARD"
        at += int(frames[-1]) - 1
        print("%s: %.1f s, up to frame %d" % (name, t[-1], at), flush=True)
    return at


def path(rig, meshes, col):
    """The curve it can lie along: out of the ground, over the plain, and down again."""
    c = bpy.data.curves.new("WORM_Path", "CURVE")
    c.dimensions, c.twist_mode, c.use_path, c.resolution_u, c.path_duration = "3D", "MINIMUM", True, 48, 100
    points = [(-3600, 0, -900), (-2700, 260, -420), (-1900, 160, 60), (-1150, -220, 330), (-350, -120, 210), (350, 240, 330), (900, 120, 820), (1250, 0, 1120)]
    spline = c.splines.new("BEZIER")
    spline.bezier_points.add(len(points) - 1)
    for p, at in zip(spline.bezier_points, points):
        p.co, p.handle_left_type, p.handle_right_type = at, "AUTO", "AUTO"
    ob = bpy.data.objects.new("WORM_Path", c)
    ob.parent = rig
    col.objects.link(ob)
    long = spline.calc_length()
    for m in meshes:
        d = m.modifiers.new("Path", "CURVE")
        d.object, d.deform_axis = ob, "POS_X"
        for mod, how in ((d, "p > 0.5"), (m.modifiers["Skeleton"], "p <= 0.5")):
            for where in ("show_viewport", "show_render"):
                e = mod.driver_add(where).driver
                v = e.variables.new()
                v.name, v.targets[0].id, v.targets[0].data_path = "p", rig, '["on_path"]'
                e.expression = how
        e = m.driver_add("location", 0).driver                                      # it is moved along its own length: the curve carries it
        for name in ("on_path", "advance"):
            v = e.variables.new()
            v.name, v.targets[0].id, v.targets[0].data_path = name[0], rig, '["%s"]' % name
        e.expression = "a + %.1f if o > 0.5 else 0" % (long - 20.0)
    return ob


def bank(terrain, col, first, last):
    """The sand pushed up round the hole: flat, then a dune, as the worm comes through."""
    ob = S.upheaval(terrain, W.breach(), col, 0.5)
    v = np.empty(len(ob.data.vertices) * 3, np.float32)
    ob.data.vertices.foreach_get("co", v)
    v = v.reshape(-1, 3)
    low = v.copy()
    low[:, 2] = terrain.height(v[:, 0].astype(float), v[:, 1].astype(float)) - 0.4
    ob.shape_key_add(name="Risen", from_mix=False)
    k = ob.shape_key_add(name="Flat", from_mix=False)
    k.data.foreach_set("co", low.ravel())
    for frame, value in ((first, 1.0), (last, 0.0)):
        k.value = value
        k.keyframe_insert("value", frame=frame)
    return ob


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--detail", type=float, default=1.0)
    ap.add_argument("--out", default=str(S.ROOT / "scenes" / "sandworm.blend"))
    args = ap.parse_args()
    t0 = time.time()
    scene, col = D.open_desert("SANDWORM")
    terrain = wind_fx.Terrain(S.ROOT / "cache" / "erg_hero_height.npy")
    ground = float(terrain.height(*S.HOLE))
    hide, crystal = M.hide(), M.crystal()
    rig = skeleton(col)
    made = [body(args.detail, hide, col), head(args.detail, hide, col), teeth(args.detail, crystal, col)]
    for ob, s in made:
        hold(ob, s, rig)
    for ob, _ in made[1:]:
        played(ob, rig)
    last = movements(rig)
    path(rig, [ob for ob, _ in made], col)
    rig.location, rig.rotation_euler = (S.HOLE[0], S.HOLE[1], ground), (0, 0, math.radians(W.HEADING))
    bank(terrain, col, round(4.3 * FPS), round(7.5 * FPS))
    print("built %.0f s: %s" % (time.time() - t0, ", ".join("%s %d points" % (ob.name, len(ob.data.vertices)) for ob, _ in made)), flush=True)

    shot = F.SHOTS["crest"]                                                          # somebody on the ring of dunes, a mile away
    q = F.along(shot["eye"], 0.0)
    e = S.world(q * (1, 1, 0), ground)
    e[2] = float(terrain.height(e[0], e[1])) + q[2]
    looks = [(4.5, (0, 0, 46)), (7.0, (2, 0, 56)), (9.0, (6, 0, 66)), (12.0, (18, 0, 71)), (19.0, (45, 0, 76)), (33.0, (45, 0, 76)), (40.0, (12, 0, 52)), (44.0, (0, 0, 42))]
    at = lambda t: Vector(S.world(F.along(looks, t), ground))
    cam = D.camera("CAM_Worm", Vector(e), at(4.5), 18)
    cam.rotation_mode, before = "QUATERNION", None
    for f in range(1, last + 1, 12):
        turn = (at((f - 1) / FPS) - Vector(e)).to_track_quat("-Z", "Y")
        if before:
            turn.make_compatible(before)
        cam.rotation_quaternion = before = turn
        cam.keyframe_insert("rotation_quaternion", frame=f)
    for name, eye, look, lens in (("CAM_Worm_Mouth", (262, -44, 80), (120, 0, 126), 30), ("CAM_Worm_Side", (60, -330, 40), (48, 0, 68), 28)):       # in the air
        D.camera(name, S.world(eye, ground), S.world(look, ground), lens)
    for x, y in shot["people"]:
        S.person((x, y, float(terrain.height(x, y))), math.atan2(S.HOLE[1] - y, S.HOLE[0] - x), col)
    p, _ = D.light(cam, "arrakis", **F.SUN)
    haze = scene.world.node_tree.nodes["Dust Radiance"].outputs[0].default_value[:]
    for m in (hide, crystal):
        D.hazy(m)
        m.node_tree.nodes["Haze Color"].outputs[0].default_value, m.node_tree.nodes["Visibility m"].outputs[0].default_value = haze, p["vis"]
    scene.frame_start, scene.frame_end, scene.render.fps = 1, last, FPS
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = 1920, 1080, 100
    scene.cycles.samples, scene.cycles.use_denoising = 32, True
    scene.camera = cam
    scene.frame_set(1)
    out = Path(args.out).resolve()
    bpy.ops.wm.save_as_mainfile(filepath=str(out), compress=True, relative_remap=True)
    bpy.ops.file.make_paths_relative()                                               # the textures are found on any machine
    bpy.ops.wm.save_mainfile(compress=True)
    print("%s, %.1f MB, %.0f s" % (out, out.stat().st_size / 1e6, time.time() - t0), flush=True)


if __name__ == "__main__":
    main()
