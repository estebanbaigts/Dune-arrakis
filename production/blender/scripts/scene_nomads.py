"""The three nomads in one .blend, to look at them in Blender: the near meshes of the game, the whole skeleton, one action per move.

    python production/blender/scripts/scene_nomads.py --out nomads.blend        (after export_nomads.py near, skin, light, bake and pack --out production/blender/cache/nomads/light/pack, for the three)

Built from the same caches as the files of the website. The pictures are packed into the .blend."""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]
import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import export_nomads as X  # noqa: E402
import nomad_mount as NM  # noqa: E402

FR = dict(spires="Spires", voiles="Voiles", muets="Muets")


def material(who, sheet):
    m = bpy.data.materials.new(f"{FR[who]}_{sheet}")
    m.use_nodes = True
    t = m.node_tree
    b = t.nodes["Principled BSDF"]

    def picture(kind, colour):
        n = t.nodes.new("ShaderNodeTexImage")
        n.image = bpy.data.images.load(str(X.KEEP / "pack" / f"fremen_{X.GAME[who]}_near_{sheet}_{kind}.png"))
        n.image.colorspace_settings.name = "sRGB" if colour else "Non-Color"
        n.image.pack()
        return n
    t.links.new(picture("colour", True).outputs["Color"], b.inputs["Base Color"])
    split = t.nodes.new("ShaderNodeSeparateColor")
    t.links.new(picture("shine", False).outputs["Color"], split.inputs["Color"])
    t.links.new(split.outputs["Green"], b.inputs["Roughness"])
    t.links.new(split.outputs["Blue"], b.inputs["Metallic"])
    bump = t.nodes.new("ShaderNodeNormalMap")
    t.links.new(picture("relief", False).outputs["Color"], bump.inputs["Color"])
    t.links.new(bump.outputs["Normal"], b.inputs["Normal"])
    return m


def worn(n, me, rig, idx, w):
    """One mesh on the skeleton."""
    ob = bpy.data.objects.new(me.name, me)
    bpy.context.scene.collection.objects.link(ob)
    groups = [ob.vertex_groups.new(name=q) for q in n.names]
    for i in range(len(idx)):
        for j, v in zip(idx[i], w[i]):
            if v > 0:
                groups[j].add([i], float(v), "ADD")
    ob.parent = rig
    ob.modifiers.new("Skeleton", "ARMATURE").object = rig


def nomad(who, x):
    n = NM.mounted(who)
    z = X.read(who, "near")
    arm = bpy.data.armatures.new(FR[who])
    rig = bpy.data.objects.new(FR[who], arm)
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for name in n.names:
        _, a, b = n.bones[name]
        if name == "held":
            a, b = n.sock, n.sock + (0, 0, 0.25)
        e = arm.edit_bones.new(name)
        e.head, e.tail = Vector(a), Vector(b if np.linalg.norm(np.subtract(b, a)) > 0.01 else np.add(a, (0, 0, 0.03)))
    for name in n.names:
        up = n.bones[name][0]
        if up and name != "held":
            arm.edit_bones[name].parent = arm.edit_bones[up]
    bpy.ops.object.mode_set(mode="OBJECT")
    for sheet, parts in X.SHEETS.items():
        for part in parts:
            m = z["part"] == X.L.PARTS.index(part)
            if not m.any():
                continue
            used, t = np.unique(z["t"][m], return_inverse=True)
            me = bpy.data.meshes.new(f"{FR[who]}_{part}")
            me.from_pydata(z["p"][used].tolist(), [], t.reshape(-1, 3).tolist())
            me.uv_layers.new(name="UVMap").data.foreach_set("uv", z["uv"][m].astype(np.float32).ravel())
            me.materials.append(bpy.data.materials.get(f"{FR[who]}_{sheet}") or material(who, sheet))
            me.shade_smooth()
            me.set_sharp_from_angle(angle=np.radians(48))
            worn(n, me, rig, z["idx"][used], z["w"][used])
    rest = {q: arm.bones[q].matrix_local.copy() for q in n.names}
    e = NM.CARRY[who] or "R"
    rig.animation_data_create()
    for act in reversed(X.ACTS):                                                   # idle last: it is the one left on
        moves = NM.Moves(n, act)
        keys = int(round(moves.long * X.FPS))
        action = bpy.data.actions.new(f"{FR[who]}_{act}")
        action.use_fake_user = True
        rig.animation_data.action = action
        before = {}
        for f in range(keys + 1):
            time = (f % keys) / X.FPS
            mv = moves.at(time)
            D = {q: Matrix.Translation(Vector(mv[q][1])) @ Matrix(mv[q][0].tolist()).to_4x4() for q in n.names}
            U = moves.holds(time) if moves.carry and act != "gather" else np.eye(3)
            at = mv[f"socket.{e}"][0] @ n.sock + mv[f"socket.{e}"][1]
            if act == "gather":
                at[2] = n.sock[2]
            D["held"] = Matrix.Translation(Vector(at - U @ n.sock)) @ Matrix(U.tolist()).to_4x4()
            for q in n.names:
                up = n.bones[q][0] if q != "held" else None
                loc, rot, _ = (rest[q].inverted() @ (D[up].inverted() if up else Matrix()) @ D[q] @ rest[q]).decompose()
                if q in before:
                    rot.make_compatible(before[q])
                before[q] = rot
                bone = rig.pose.bones[q]
                bone.location, bone.rotation_quaternion = loc, rot
                bone.keyframe_insert("location", frame=f + 1, group=q)
                bone.keyframe_insert("rotation_quaternion", frame=f + 1, group=q)
                if q == "held":
                    bone.scale = (0, 0, 0) if moves.stowed else (1, 1, 1)
                    bone.keyframe_insert("scale", frame=f + 1, group=q)
    rig.location.x = x
    print(who, "in the scene", flush=True)
    return rig


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", type=Path, required=True)
    a = ap.parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    for who, x in (("spires", -1.3), ("voiles", 0.0), ("muets", 1.3)):
        nomad(who, x)
    sc.render.fps, sc.frame_start, sc.frame_end = X.FPS, 1, int(4 * X.FPS)
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sun.data.energy, sun.data.color, sun.rotation_euler = 3.5, (1.0, 0.89, 0.74), (0.85, 0.0, 0.6)
    w = bpy.data.worlds.new("Sky")
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.55, 0.50, 0.45, 1)
    sc.world = w
    cam = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
    cam.data.lens, cam.location, cam.rotation_euler = 55, (0, -7.0, 1.4), (1.52, 0, 0)
    floor = bpy.data.meshes.new("Sand")
    floor.from_pydata([(-12, -12, 0), (12, -12, 0), (12, 12, 0), (-12, 12, 0)], [], [(0, 1, 2, 3)])
    sand = bpy.data.materials.new("Sand")
    sand.use_nodes = True
    sand.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.48, 0.31, 0.16, 1)
    sand.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 1.0
    floor.materials.append(sand)
    for o in (sun, cam, bpy.data.objects.new("Sand", floor)):
        sc.collection.objects.link(o)
    sc.camera = cam
    bpy.ops.wm.save_as_mainfile(filepath=str(a.out.resolve()), compress=True)
    print("saved", a.out, flush=True)


if __name__ == "__main__":
    main()
