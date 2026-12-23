"""Builds the ornithopter, sheet by sheet.

    python production/blender/scripts/build_ornithopter.py [--livery military|ivory|bronze] [--out FILE]

Output: scenes/ornithopter.blend: the craft, its skeleton, its movements, in a studio of pale sand.
The plan (dimensions, sections, wings) is in lib/thopter_plan.py.
"""
from __future__ import annotations

import argparse
import math
import sys
import time
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "lib"))
import armour_parts as A  # noqa: E402
import cabin_parts as C  # noqa: E402
import detail_parts as D  # noqa: E402
import flight as F  # noqa: E402
import gear_parts as G  # noqa: E402
import hull_parts as H  # noqa: E402
import leg_parts as L  # noqa: E402
import rig as R  # noqa: E402
import thopter_marks as M  # noqa: E402
import thopter_plan as P  # noqa: E402
import thopter_shader as TS  # noqa: E402
import wing_parts as W  # noqa: E402
from parts import Part, remember, to_object  # noqa: E402


def morph(ob, name, points):
    """A second shape of the same mesh."""
    ob.shape_key_add(name="Basis")
    key = ob.shape_key_add(name=name, from_mix=False)
    key.value = 0.0
    key.data.foreach_set("co", np.asarray(points, np.float32).ravel())


def assemble(mats, collection):
    """Every piece in place on its bone. Returns the rig and the objects."""
    rig = R.build(collection)
    obs = {}

    def put(name, part, bone="body", both=False, twins=True):
        """both: also on the right, where it shows the same mesh in a mirror (twins=False: a mesh of its own)."""
        for side in ("L", "R") if both else ("",):
            n = f"{name}_{side}" if side else name
            b = f"{bone}_{side}" if both and bone != "body" else bone
            twin = side == "R" and twins
            if twin:
                ob = bpy.data.objects.new(n, obs[f"{name}_L"].data)
                collection.objects.link(ob)
                ob.scale = (-1, 1, 1)
            else:
                ob = to_object(n, part.mirror() if side == "R" else part, collection, mats)
            remember(ob, -1 if twin else 1)
            R.fix(ob, rig, b)
            obs[n] = ob
        return ob

    hull = dict(head=H.head(), thorax=H.thorax())
    shields = [A.shield(i) for i in range(len(P.SHIELDS))]
    for n, d in hull.items():
        for k, p in H.gather(d).items():
            if len(p.v):
                put(f"{n}_{k}", p, both=True)
    for i, (a, b) in enumerate(shields):
        put(f"shield_{i + 1}", Part.join([a, b]), both=True)
    for side, m in R.SIDES.items():                                    # numbers and stencils read the right way on both sides
        p = M.hull(hull["head"]["body"], hull["thorax"]["body"], [a for a, _ in shields], m)
        put(f"marks_{side}", p.mirror() if m < 0 else p)
    put("liner", H.liner(), both=True)
    for f in (A.brow, A.cheekbone, A.gills, A.neck_ring, A.intake, A.gun):
        put(f.__name__, f(), both=True)
    put("prow", A.prow())
    put("spines", A.spines())
    put("fittings", D.flank(), both=True)
    lamp, beam = D.headlights()
    put("headlight", lamp, both=True)
    put("beam", beam, both=True)
    belly, nav = D.middle()
    put("aerials", belly)
    put("beacons", nav)
    put("cabin", C.cabin())
    put("eyes", C.eyes(), both=True)
    for i in range(len(P.TAIL_LENGTHS)):
        d = H.tail_ring(i)
        g, line, spot = H.gather(d), D.tail_line(i), M.tail(i, d["body"])
        put(f"tail_{i + 1}_shell", Part.join([g["body"], g["dark"], A.tail_barbs(i), line, line.mirror()] + ([D.tail_end(), A.sting()] if i == 6 else [])), f"tail_{i + 1}")
        if len(spot.v):
            put(f"tail_{i + 1}_marks", Part.join([spot, spot.mirror()]), f"tail_{i + 1}")
    put("fin_upper", Part.join([G.fin("upper"), D.wicks("upper")]), "body", both=True)
    put("fin_lower", Part.join([G.fin("lower"), D.wicks("lower")]))
    for n in ("fin_upper_L", "fin_upper_R", "fin_lower"):
        R.fix(obs[n], rig, "tail_7" if n != "fin_lower" else "tail_6")
    put("jet", G.jet(), both=True)
    put("hearth", G.hearth(), both=True)
    gas, end = G.plume()
    put("plume", gas.move(-end), both=True)
    for side, m in R.SIDES.items():
        obs[f"plume_{side}"].location = end * (m, 1, 1)                # it grows from the nozzle
        obs[f"plume_{side}"].visible_shadow = False
        R.flame(obs[f"plume_{side}"], rig, f"jet_{side}")
        R.light(obs[f"hearth_{side}"], rig, f"jet_{side}")
        for n, key in (("eyes", "eyes"), ("head_glass", "eyes"), ("beam", "beam")):      # the panes of an eye glow with its light bar
            R.light(obs[f"{n}_{side}"], rig, f"{key}_{side}")
    R.light(obs["beacons"], rig, "nav_L")
    for w, d in P.WINGS.items():
        hinge = R.at(d["hinge"])
        k = W.wing(w)
        shaft = hinge + (P.SHAFT[0], 0, P.SHAFT[1])
        put(f"motor_{w}", G.motor(w), both=True)
        put(f"crank_{w}", G.crank().move(shaft), f"crank_{w}", both=True)
        put(f"rod_{w}", G.conrod().move(shaft + (P.CRANK, 0, 0)), f"rod_{w}", both=True)
        put(f"arm_{w}", G.arm().move(hinge), f"arm_{w}", both=True)
        put(f"knuckle_{w}", G.knuckle().move(hinge), f"fold_{w}", both=True)
        put(f"palm_{w}", G.palm(w, k["plan"]).move(hinge), f"pitch_{w}", both=True)
        for side, m in R.SIDES.items():
            for part in ("frame", "leaves"):
                p = k[part].move(hinge)
                p = p.mirror() if m < 0 else p
                ob = to_object(f"wing_{w}_{part}_{side}", p, collection, mats)
                remember(ob)                                           # before the rig bends it
                if part == "leaves":                                   # the same leaves, open
                    morph(ob, "open", (k["opened"] + hinge) * (m, 1, 1))
                    R.drive(ob, "open", rig, f"pitch_{w}_{side}")
                R.skin_wing(ob, rig, w, side, k[part].v[:, 0])
                obs[ob.name] = ob
    for l in P.LEGS:
        g, f = L.leg(l)
        for n, p in g.items():
            put(f"leg_{l}_{n}", p, "body" if n == "hip" else f"{n}_{l}", both=True, twins=n != "tibia")   # each shin moves its own spines
        for side, m in R.SIDES.items():                                # the spines of the shin lie flat when it folds
            morph(obs[f"leg_{l}_tibia_{side}"], "flat", f["tibia_flat"] * (m, 1, 1))
            R.drive(obs[f"leg_{l}_tibia_{side}"], "flat", rig, f"tibia_{l}_{side}")
    return rig, obs


def actions(rig):
    """The movements, each one an action of its own. Wings and legs are apart, so that both can play at once on the site."""
    done = []
    each = 8                                                            # the wings beat so fast that every frame needs several keys
    for mode, m in F.MODES.items():                                     # loops of a whole number of beats
        n = m["frames"] * each
        done.append(R.action(rig, mode, [F.beat(mode, m["beats"] * i / n) for i in range(n)], "wings", each=each))
    n = 72
    done.append(R.action(rig, "Glide", [F.glide(i / n) for i in range(n)], "wings"))
    n = 40
    k = [F.step(i, 0, n) for i in range(n + 1)]
    done.append(R.action(rig, "Unfold", [F.mix(F.parked(), F.ready(), a) for a in k], "wings", loop=False))
    n = 60
    legs = [F.cascade({}, i / F.FPS) for i in range(n + 1)]
    done.append(R.action(rig, "Legs_Up", legs, "legs", loop=False))
    done.append(R.action(rig, "Legs_Down", legs[::-1], "legs", loop=False))
    done.append(R.action(rig, "Parked", [F.parked()], loop=False))
    return done


CAMERAS = {"CAM_Craft": ((15.6, -19.4, 0.4), (0.4, 1.6, 0.6), 34), "CAM_Cockpit": ((5.2, -14.6, -1.2), (0.25, -6.6, -0.15), 46),
           "CAM_Wing_Root": ((7.8, -7.8, 3.6), (1.4, -1.6, 0.9), 45), "CAM_Leg": ((8.4, -7.4, -2.0), (2.4, -1.2, -1.7), 40)}


def studio(scene):
    """A floor of pale sand, a low warm sun, a soft sky; four cameras."""
    col = bpy.data.collections.new("STUDIO")
    scene.collection.children.link(col)
    scene.render.engine = "CYCLES"
    c = scene.cycles
    c.samples, c.use_denoising, c.max_bounces, c.transparent_max_bounces, c.glossy_bounces = 64, True, 6, 24, 4
    scene.render.resolution_x, scene.render.resolution_y, scene.render.fps = 1920, 1080, F.FPS
    scene.view_settings.view_transform, scene.view_settings.look = "AgX", "AgX - Medium High Contrast"
    world = bpy.data.worlds.new("Studio_Sky")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    at, up, ramp = (nt.nodes.new(k) for k in ("ShaderNodeTexCoord", "ShaderNodeSeparateXYZ", "ShaderNodeValToRGB"))
    nt.links.new(at.outputs["Generated"], up.inputs[0])
    nt.links.new(up.outputs["Z"], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], nt.nodes["Background"].inputs[0])
    nt.nodes["Background"].inputs[1].default_value = 0.55
    e = ramp.color_ramp.elements
    e[0].position, e[0].color, e[1].position, e[1].color = 0.0, (0.55, 0.44, 0.33, 1), 0.6, (0.95, 0.92, 0.86, 1)
    sun = bpy.data.lights.new("Studio_Sun", "SUN")
    sun.energy, sun.angle, sun.color = 3.6, math.radians(1.5), (1.0, 0.93, 0.82)
    ob = bpy.data.objects.new("Studio_Sun", sun)
    ob.rotation_euler = (math.radians(40), 0, math.radians(-52))
    col.objects.link(ob)
    me = bpy.data.meshes.new("Studio_Floor")
    k = 480.0
    me.from_pydata([(-k, -k, P.GROUND), (k, -k, P.GROUND), (k, k, P.GROUND), (-k, k, P.GROUND)], [], [(0, 1, 2, 3)])
    m = bpy.data.materials.new("Studio_Sand")
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value, b.inputs["Roughness"].default_value = (0.62, 0.50, 0.36, 1), 0.9
    me.materials.append(m)
    col.objects.link(bpy.data.objects.new("Studio_Floor", me))
    for n, (eye, target, lens) in CAMERAS.items():
        cam = bpy.data.objects.new(n, bpy.data.cameras.new(n))
        cam.data.lens, cam.location = lens, eye
        cam.rotation_euler = (Vector(target) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
        col.objects.link(cam)
    scene.camera = bpy.data.objects["CAM_Craft"]


def look_through(scene):
    """The 3D view opens on the camera, in plain grey, without the clutter."""
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                v = area.spaces.active
                v.clip_end, v.shading.type, v.region_3d.view_perspective = 2000.0, "SOLID", "CAMERA"
                v.overlay.show_floor = v.overlay.show_axis_x = v.overlay.show_axis_y = False


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--livery", default="military")
    ap.add_argument("--out", default=str(HERE.parent / "scenes" / "ornithopter.blend"))
    a = ap.parse_args()
    t0 = time.time()
    bpy.ops.wm.read_factory_settings()                                     # with a window layout, for whoever opens the file
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob)
    scene = bpy.context.scene
    scene.name = "Ornithopter"
    for c in list(scene.collection.children):
        scene.collection.children.unlink(c)
        bpy.data.collections.remove(c)
    col = bpy.data.collections.new("ORNITHOPTER")
    scene.collection.children.link(col)
    rig, obs = assemble(TS.materials(a.livery), col)
    acts = {x.name: x for x in actions(rig)}
    studio(scene)
    look_through(scene)
    rig.animation_data.action = acts["Hover"]                             # press play: it hovers
    scene.frame_start, scene.frame_end = 1, F.MODES["Hover"]["frames"]
    scene.frame_set(1)
    scene["thopter_dust"] = 0.0
    bpy.ops.outliner.orphans_purge(do_recursive=True)
    bpy.ops.wm.save_as_mainfile(filepath=a.out, compress=True, relative_remap=False)
    meshes = {o.data for o in obs.values()}
    print(f"{len(obs)} objects, {len(meshes)} meshes, {sum(len(o.data.vertices) for o in obs.values())} points, {sum(len(o.data.loops) - 2 * len(o.data.polygons) for o in obs.values())} triangles "
          f"(of their own: {sum(len(m.loops) - 2 * len(m.polygons) for m in meshes)}), {len(rig.data.bones)} bones, {len(acts)} actions; {Path(a.out).stat().st_size / 1e6:.0f} MB, {time.time() - t0:.0f} s")


if __name__ == "__main__":
    main()
