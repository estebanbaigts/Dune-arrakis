"""Builds the spice harvester, plate by plate.

    python production/blender/scripts/build_harvester.py --shot three --out picture.png [--res 1280x720 --samples 48]

The plan (dimensions, sections, joints) is in lib/harvester_plan.py; one unit of the plan is five metres.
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

import harvester_fit as F  # noqa: E402
import harvester_head as D  # noqa: E402
import harvester_hull as U  # noqa: E402
import harvester_plan as P  # noqa: E402
import harvester_shell as H  # noqa: E402
import harvester_tracks as T  # noqa: E402
from parts import Part, remember, to_object, unit  # noqa: E402

ROOT = HERE.parent


def pieces():
    """name -> (part, on both sides, the bone that carries it). Everything in the axes of the machine, in units."""
    out, plates = {}, [H.great_plate(i) for i in range(len(P.PLATES))]
    for i, p in enumerate(plates):
        out[f"plate_{i + 1}"] = (p, not H.whole(i), "body")
    eye, rim = D.eyes()
    mount, ram, rod = D.jaw_mount()
    body = dict(visor=(H.visor(), False), fins=(H.fins(), True), barbs=(U.barbs(), True), liner=(H.liner(), False), hem=(H.hem(), True), works=(H.works(), False), horn=(Part.join([H.horn(), H.backstays()]), False), masts=(U.masts(), False),
                fittings=(F.shell_fittings(), True), alerts=(F.alerts(), False), marks_L=(F.shell_marks(plates, 1), False), marks_R=(F.shell_marks(plates, -1), False), barbette=(F.turret_base(), True), crew=(F.crew_hull(), False),
                pipes=(Part.join([H.plume_pipe(k) for k in range(len(P.PIPES))]), True), flank=(U.flank(), True), soffit=(U.soffit(), True), walkways=(U.walkways(), True), tail=(Part.join([U.tail(), U.keel(), F.tail_marks()]), False),
                eye=(eye, True), cheeks=(D.cheeks(rim), False), brow=(D.brow(), True), face=(D.face(), False), bridge=(D.bridge(), False), jaw=(mount, True))
    body.update({f"arch_{i + 1}": (H.arch(y), False) for i, y in enumerate(P.LUGS)})
    out.update({k: (*v, "body") for k, v in body.items()})
    out.update(snout=(D.snout(), False, None), funnel=(Part.join([D.funnel(), F.crew_funnel()]), False, "funnel"), crown=(D.crown().move((*P.FUNNEL, 0)), False, "crown"), mandible=(D.mandible(), True, "jaw"), jawram=(ram, True, "jawram"), jawrod=(rod, True, "jawrod"))
    out.update({f"stay_{k}": (H.stay(k), True, f"stay_{k}") for k in H.STAY})
    for w in P.LEGS:
        for k, p in T.leg(w).items():
            out[f"leg_{w}_{k}"] = (p, True, {"hip": "body", "lines": None, "foot": f"shin_{w}", "lamp": f"shin_{w}"}.get(k, f"{k}_{w}"))
    return out


def assemble(mats, collection, name="HARVESTER"):
    """Every piece as an object on the bones of the machine, under one root, five metres to the unit. Returns the root, the rig and the objects."""
    import harvester_rig as R
    root = bpy.data.objects.new(name, None)
    root.empty_display_size = 1.0
    collection.objects.link(root)
    root.scale = (P.UNIT,) * 3
    rig, obs = R.build(collection, root), {}

    def put(n, mesh, bone, at=(0, 0, 0), side=1):
        ob = to_object(n, mesh, collection, mats) if isinstance(mesh, Part) else bpy.data.objects.new(n, mesh)
        if not isinstance(mesh, Part):
            collection.objects.link(ob)
        ob.location, ob.scale = at, (side, 1, 1)
        if bone:
            R.fix(ob, rig, bone)
        obs[n] = ob
        return ob

    for n, (p, both, bone) in pieces().items():
        for s, m in ((("L", 1), ("R", -1)) if both else (("", 1),)):
            k = f"{n}_{s}" if both else n
            ob = put(k, p if m > 0 else obs[f"{n}_L"].data, bone and (f"{bone}_{s}" if both and bone != "body" else bone), side=m)
            remember(ob, m)
            if any(q[0] == "beacon" for q in p.faces):
                ob["glow"] = 0.0
                R.follow(ob, '["glow"]', None, rig, "alarm", "k")
            if bone is None:                                           # what bends: the snout, and the hoses of the legs
                if m < 0:                                              # a mirror cannot bend with the bones of the other side: it gets a mesh of its own
                    obs.pop(k)
                    bpy.data.objects.remove(ob)
                    ob = put(k, p.mirror(), None)
                    remember(ob)
                R.skin(ob, rig, R.snout_weights(p.bend) if n == "snout" else R.hose_weights(n.split("_")[1], p.v, s))
    gun, blades = F.turret(), U.fan()
    for s, m in (("L", 1), ("R", -1)):
        at = F.turret_foot() * (m, 1, 1)
        ob = put(f"turret_{s}", gun if m > 0 else obs["turret_L"].data, "body", at, m)
        remember(ob, m, at)
        R.follow(ob, "rotation_euler", 2, rig, f"turret_{s}", "k*0.0174533")
    for i, at in enumerate(U.FANS):
        ob = put(f"fan_{i + 1}", blades if not i else obs["fan_1"].data, "body", at)
        remember(ob, 1, at)
        R.follow(ob, "rotation_euler", 1, rig, "fan", f"{'-' if i == 1 else ''}k*6.2831853+{0.4 * i}")
    # the tracks
    belt, still = T.belts(), {"carriage": T.carriage(), "guards": T.guards()}
    pitch, turnings = P.PITCH, T.wheels()
    for w in P.LEGS:
        for s, m in (("L", 1), ("R", -1)):
            at, bone = T.unit_at(w) * (m, 1, 1), f"unit_{w}_{s}"
            first = "track_fore_{}_L".format
            for k, p in still.items():
                remember(put(f"track_{w}_{k}_{s}", p if (w, m) == ("fore", 1) else obs[first(k)].data, bone, at, m), m, at)
            remember(put(f"track_{w}_marks_{s}", F.track_marks(m) if w == "fore" else obs[f"track_fore_marks_{s}"].data, bone, at), 1, at)
            ob = put(f"track_{w}_belts_{s}", belt if (w, m) == ("fore", 1) else obs[first("belts")].data, bone, at, m)
            if (w, m) == ("fore", 1):
                own(ob, T.shoe().v, (0, 0, 0.12))
                R.looped(ob, [T.belts(pitch * f).v for f in (0.5, 1.0)], rig, "run", pitch * P.UNIT)
            for k, (p, axles, r) in turnings.items():
                for i, (y, z) in enumerate(axles):
                    q = at + (0, y, z)
                    ob = put(f"track_{w}_{k}{i}_{s}", p if (w, m, i) == ("fore", 1, 0) else obs[f"track_fore_{k}0_L"].data, bone, q, m)
                    remember(ob, m, q)
                    R.follow(ob, "rotation_euler", 0, rig, "run", f"k*{1 / (r * P.UNIT):.6f}")
    # the chains of the mandibles
    chain, long = D.chain(), D.chain_path()[1] * P.UNIT / D.CUTTERS
    a = put("chain_L", chain, "jaw_L")
    own(a, D.cutter().v, (0.4, -14.0, 0.5))
    R.looped(a, [D.chain(f / D.CUTTERS).v for f in (0.5, 1.0)], rig, "cut", long)
    put("chain_R", a.data, "jaw_R", side=-1)
    R.pose(rig, {})
    return root, rig, obs


def own(ob, link, at):
    """The points of a belt know their place on their own link: all links wear alike, and none is seen to start again."""
    n = len(ob.data.vertices)
    q = np.tile(np.asarray(link) + at, (n // len(link), 1))
    ob.data.attributes.new("rest", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", q.astype(np.float32).ravel())


SHOTS = {
    # eye and target in metres from the machine: ahead of it, to its left, above the sand. people: ahead of the camera and to its right
    "three": dict(eye=(150, 84, 1.9), at=(30, 6, 23), lens=29, people=((26, -7.5), (28, -9.2), (62, 9.0), (108, 26.0), (110, 27.5))),
    "face": dict(eye=(150, 24, 2.0), at=(40, 1, 20), lens=25, people=((19, 6.2), (21, 7.6), (50, -19.0))),
    "side": dict(eye=(22, 175, 3.0), at=(22, 0, 24), lens=33, people=((40, 6.0), (43, 8.0), (44, -20.0))),
    "under": dict(eye=(96, 47, 1.7), at=(46, 6, 20), lens=18, people=((15, 3.8), (16.4, 5.0), (50, 11.0))),
    "back": dict(eye=(-118, 74, 2.0), at=(-10, 4, 22), lens=26, people=((22, 5.0), (24, 6.4))),
    "high": dict(eye=(150, -120, 75), at=(16, 0, 10), lens=35, people=()),
    "tracks": dict(eye=(56, 62, 1.7), at=(8, 22, 11), lens=24, people=((17, -3.0), (18, -4.2))),
}


def world(q, place, yaw, ground):
    """ahead, left, up in metres -> the desert."""
    a = math.radians(yaw)
    c, s = math.cos(a), math.sin(a)
    return np.array([place[0] + q[0] * c - q[1] * s, place[1] + q[0] * s + q[1] * c, ground + q[2]])


def stage(yaw=205.0, name="HARVESTER", marks=True):
    """The machine at work in the arena, on the spice, its marks in the sand behind it. Returns what the pictures need."""
    import arrakis_layout as L
    import harvester_ground as G
    import harvester_shader as M
    import thopter_desert as TD
    import wind_fx
    scene, col = TD.open_desert(name)
    terrain = wind_fx.Terrain(ROOT / "cache" / "erg_hero_height.npy")
    place = np.array(L.ARENA["center"]) + (0.0, -260.0)
    root, rig, obs = assemble(M.materials(), col)
    root.rotation_euler = (0, 0, math.radians(yaw) + math.pi / 2)       # its nose, -y, looks along the yaw
    if marks:
        G.mark(place, yaw)
    st = dict(scene=scene, collection=col, terrain=terrain, place=place, yaw=yaw, root=root, rig=rig, objects=obs, marks=marks)
    work(st)                                                           # the sand is cut in relief for this place: harvester_ground.relief() moves it
    return st


AT_WORK = dict(run=0.0, cut=0.0, crown=0.0, jaw_down=2.3, jaw_L=2.0, jaw_R=-1.0, funnel=(0.10, 0.0, -0.015), turret_L=14.0, turret_R=-32.0)


def work(st, state=None, key=None):
    """Puts the machine where it stands after `run` metres, each pair of tracks on its own sand. state: see harvester_rig.posture."""
    import harvester_ground as G
    import harvester_rig as R
    state = AT_WORK | (state or {})
    a, h = math.radians(st["yaw"]), st["terrain"].height
    way, left = np.array([math.cos(a), math.sin(a)]), np.array([-math.sin(a), math.cos(a)])
    middle = st["place"] + way * state["run"]
    under = {}
    along, across = np.linspace(-7.0, 7.0, 9), np.linspace(-3.4, 3.4, 5)
    for w in P.LEGS:
        for s, m in (("L", 1), ("R", -1)):
            x, y, _ = T.unit_at(w) * (m, 1, 1) * P.UNIT
            u, v = np.meshgrid(along, across, indexing="ij")
            q = middle + way * (u[..., None] - y) + left * (v[..., None] + x)
            z = h(q[..., 0], q[..., 1])
            under[w, s] = float(z.mean()), float((z * u).sum() / (u * u).sum()), float((z * v).sum() / (v * v).sum())
    level = float(np.mean([q[0] for q in under.values()]))
    for (w, s), (z, ahead, side) in under.items():
        up, tip = state.get(f"climb_{w}_{s}", (0.0, 0.0))                # what it climbs beside: see harvester_motion
        state[f"unit_{w}_{s}"] = ((z - level + up) / P.UNIT, -math.degrees(math.atan(ahead)) - tip, -math.degrees(math.atan(side)))
    st["ground"] = level
    st["root"].location = (*middle, level - G.SUNK)
    if key is not None:
        st["root"].keyframe_insert("location", frame=key)
    if st["marks"]:
        G.run(state["run"], key)
    R.pose(st["rig"], state, key)
    return state


def look(st, shot, light="arrakis", **changes):
    """Camera, people and light of a shot."""
    import thopter_desert as TD
    import wanderer as N
    sh, h = SHOTS[shot] if isinstance(shot, str) else shot, st["terrain"].height
    eye, at = world(sh["eye"], st["place"], st["yaw"], st["ground"]), world(sh["at"], st["place"], st["yaw"], st["ground"])
    eye[2] = max(eye[2], float(h(eye[0], eye[1])) + 1.6)
    cam = TD.camera("CAM_Harvester", Vector(eye), Vector(at), sh["lens"])
    for o in [o for o in bpy.data.objects if o.name.startswith("Somebody")]:
        bpy.data.objects.remove(o)
    way = unit((at - eye) * (1, 1, 0))
    right = np.array([way[1], -way[0], 0.0])
    for i, (ahead, side) in enumerate(sh.get("people", ())):
        q = eye + way * ahead + right * side
        N.Wanderer((q[0], q[1], float(h(q[0], q[1]))), math.atan2(way[1], way[0]) + 0.3 * (i % 2), st["collection"], N.breeze, i).pose(0.0)
    p, _ = TD.light(cam, light, **changes)
    return cam, p


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--shot", default="three", help="one or several, with commas")
    ap.add_argument("--out", required=True, help="a picture, or a folder")
    ap.add_argument("--res", default="1280x720")
    ap.add_argument("--samples", type=int, default=48)
    ap.add_argument("--light", default="arrakis")
    ap.add_argument("--yaw", type=float, default=205.0)
    args = ap.parse_args()
    import render_previews as RP
    t0 = time.time()
    st = stage(args.yaw)
    scene, r = st["scene"], st["scene"].render
    r.resolution_x, r.resolution_y = (int(v) for v in args.res.split("x"))
    r.resolution_percentage, scene.cycles.samples, scene.cycles.use_denoising = 100, args.samples, True
    RP.use_16bit_png(scene)
    print("ready %.0f s" % (time.time() - t0), flush=True)
    for shot in args.shot.split(","):
        look(st, shot, args.light)
        out = Path(args.out).resolve()
        r.filepath = str(out if out.suffix else out / f"{shot}.png")
        bpy.ops.render.render(write_still=True)
        RP.dither_to_8bit(r.filepath)
        print("RENDERED %s at %.0f s" % (r.filepath, time.time() - t0), flush=True)


if __name__ == "__main__":
    main()
