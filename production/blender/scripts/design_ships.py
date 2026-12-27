"""The other craft of the fleet, and the two machines that run on the sand.

    python design_ships.py look --ship ray --view quarter,top --out picture_%.png [--pose bank] [--res 1280x720]      in a grey studio
    python design_ships.py look --ship anvil --pose stand --view hero,gate --out picture_%.png                         the great ones, people at their feet
    python design_ships.py desert --ship ray --shot ray_skim --out picture_%.png                                       over the dunes of the game
    python design_ships.py sand --ship lame --view hero,trail --out picture_%.png [--pose turn] [--alone]              lame, rafale: at sunset, with what they leave
    python design_ships.py sound --ship ray --out folder                                                               its sounds, one file each, and where they come from
"""
from __future__ import annotations

import argparse
import importlib
import json
import math
import re
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
NOMADS = HERE.parent / "cache" / "nomads"
sys.path[:0] = [str(HERE), str(HERE / "lib")]

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import design_martinet as D  # noqa: E402
import swift_matter  # noqa: E402
from swift_mesh import Stock, bend, tube, turned  # noqa: E402

# round from the nose towards its left (degrees), up, how far, what is looked at, lens
VIEWS = dict(ray=dict(hero=(36, 17, 14.5, (0.2, 0.1, 0.15), 45), quarter=(38, 20, 21, (0, 0.5, 0.0), 45), top=(180, 89, 34, (0, 1.6, 0), 60), front=(0, 5, 19, (0, 0, 0.2), 60), side=(90, 5, 24, (0, 1.8, 0.1), 60), below=(40, -34, 21, (0, 0.6, 0), 45),
                      back=(145, 26, 21, (0, 1.4, 0), 45), head=(28, 14, 7.0, (0.2, -2.2, 0.0), 50), duct=(60, 38, 5.5, (2.0, 0.1, 0.2), 50), tail=(150, 18, 9, (0, 4.6, 0.1), 50), face=(6, 4, 7.5, (0, -2.0, 0.0), 60), rear=(158, 16, 6.0, (0, 2.4, 0.2), 50), cheek=(40, 22, 3.2, (0.75, -1.9, 0.1), 50)))
VIEWS["anvil"] = dict(hero=(38, 2.2, 112, (4, -10, 25), 36), front=(8, 1.6, 120, (0, -8, 25), 40), side=(90, 3, 150, (0, -8, 25), 50), back=(146, 9, 118, (0, -4, 26), 40), top=(28, 48, 125, (0, -8, 30), 42),
                      gate=(16, 1.0, 40, (0.5, -16, 12.5), 34), horn=(52, 6, 44, (0, -30, 33), 38), deck=(200, 24, 42, (2, 2, 39), 34), waist=(72, 2, 44, (6, 0, 20), 34), under=(34, 0.6, 46, (2, -4, 3.4), 30), bridge=(42, 6, 40, (6, 6, 46), 38))
VIEWS["lame"] = dict(hero=(50, 3.4, 6.7, (0, -0.20, 0.92), 50), side=(90, 3, 6.6, (0, -0.10, 0.72), 50), back=(146, 14, 6.4, (0, 0.1, 0.66), 50), front=(14, 6, 6.6, (0, -0.3, 0.72), 50),
                     engine=(74, 4, 2.6, (0, 0.0, 0.52), 50), nose=(34, 8, 3.0, (0.05, -1.1, 0.72), 50), wheel=(118, 8, 2.8, (0, 1.0, 0.72), 50), other=(-60, 7, 6.6, (0, -0.1, 0.72), 50),
                     top=(52, 42, 6.6, (0, 0, 0.6), 50), trail=(153, 13, 7.6, (0, 1.0, 0.55), 42))
VIEWS["rafale"] = dict(hero=(44, 6, 9.2, (0, 0.10, 1.08), 50), side=(90, 3, 9.2, (0, 0.05, 0.95), 50), back=(146, 12, 9.0, (0, 0.3, 0.95), 50), front=(14, 6, 9.4, (0, -0.4, 0.9), 50),
                       engine=(74, 8, 3.2, (0, 0.55, 0.75), 50), nose=(34, 8, 3.6, (0.1, -1.5, 0.62), 50), fan=(150, 10, 3.8, (0.1, 1.6, 1.15), 50), cage=(20, 16, 3.6, (0.1, 1.2, 1.1), 50),
                       top=(52, 42, 9.0, (0, 0, 0.7), 50), trail=(154, 15, 10.6, (0, 1.3, 0.75), 42))
# the company: who (sentinel: les Spires, bearer: les Voiles, elder: les Muets), where, which way it looks (0: ahead, 180: at the ship), doing what, when
CREW = dict(anvil=[("sentinel", (3.4, -38.2, 0.0), 168, "idle", 10), ("bearer", (5.7, -37.4, 0.0), 196, "idle", 40), ("elder", (0.9, -26.4, 4.60), 180, "walk", 9), ("sentinel", (-1.9, -14.0, 8.66), 12, "idle", 60), ("bearer", (-0.6, -20.4, 7.0), 4, "walk", 20),
                   ("elder", (9.9, 1.4, 20.40), 80, "idle", 5), ("sentinel", (4.6, -13.6, 37.12), 30, "idle", 30), ("elder", (-2.8, -13.4, 37.12), 200, "idle", 50), ("bearer", (2.6, 13.5, 37.12), 150, "walk", 14), ("sentinel", (10.9, 6.2, 44.72), 60, "idle", 80)])
INSIDE = dict(anvil=[(0, -13.0, 18.2), (0, -7.0, 19.4), (0, -1.0, 19.4)])


# as in design_martinet.SHOTS
SHOTS = dict(
    # it comes round a dune, one wing in the sand
    ray_skim=dict(place=(2300.0, -420.0), way=40, high=3.6, turn=-46, pitch=1, bank=27, eye=(0.6, -14.0, 1.9), at=(0.9, 0.0, 2.5), lens=25, stop=8, tilt=-3, skim=0.10, lowest="wing_L", speed=36, cabin=26.0,
                  pose="bank", light=D.EVENING | dict(az=150)),
    # straight at you
    ray_face=dict(place=(2300.0, -420.0), way=40, high=3.0, turn=-9, pitch=1, bank=5, eye=(-0.9, -10.5, 2.1), at=(0.0, -1.0, 3.0), lens=36, stop=5.6, cabin=26.0, pose="flight", light=D.EVENING | dict(az=165, el=11)),
    # it stands between two dunes, the gate open, a ray on its back and one that comes home
    anvil_stand=dict(place=(-600.0, 1560.0), way=120, high=-0.12, turn=-38, pitch=0, bank=0, eye=(2.0, -96.0, 2.0), at=(-2.0, 0.0, 25.0), lens=27, stop=11, cabin=0.0, inside=90000, pose="stand", light=D.EVENING | dict(az=228, el=12)),
    # at the foot of the ramp
    anvil_gate=dict(place=(-600.0, 1560.0), way=120, high=-0.12, turn=-38, pitch=0, bank=0, eye=(-21.6, -47.2, 1.7), at=(-8.6, -10.0, 13.6), lens=20, stop=8, cabin=0.0, inside=90000, pose="stand", light=D.EVENING | dict(az=228, el=12)),
    # over its back
    anvil_deck=dict(place=(-600.0, 1560.0), way=120, high=-0.12, turn=-38, pitch=0, bank=0, eye=(1.0, -50.0, 53.0), at=(0.5, 0.0, 38.5), lens=26, stop=8, cabin=0.0, inside=90000, pose="stand", light=D.EVENING | dict(az=228, el=12)),
)


# the small ones round a great one: where, which way (degrees), leaning, in what pose
ROUND = dict(anvil=[((0.0, -6.5, 37.62), 14, 0, "REST"), ((-27.0, -24.0, 16.0), 72, 24, "BANK")])


def around(collection, name, fire, root=None):
    """The company of a great one: people, two rays."""
    st = Stock()
    if (NOMADS / "elder.glb").exists():
        nomads(collection, CREW[name], root)
    else:
        for _, at, *_ in CREW[name]:
            someone(st, at)
    ray = importlib.import_module("ray_shape")
    for i, (at, way, bank, pose) in enumerate(ROUND[name]):
        M = Matrix.Translation(at) @ Matrix.Rotation(math.radians(way), 4, "Z") @ Matrix.Rotation(math.radians(bank), 4, "Y")
        st.take(ray.build(getattr(ray, pose)), rename=lambda q, i=i: "ray%d_%s" % (i, q), M=np.array(M))
    return st.objects(collection, swift_matter.materials(fire), root)


def lit_inside(collection, name, watts, root=None):
    for p in INSIDE[name]:
        lamp = bpy.data.lights.new("inside", "AREA")
        lamp.energy, lamp.size, lamp.color = watts, 4.0, (1.0, 0.66, 0.38)
        ob = bpy.data.objects.new("inside", lamp)
        ob.location, ob.parent = p, root
        collection.objects.link(ob)


def desert(a):
    W = D.W = importlib.import_module(a.ship + "_shape")
    big = getattr(W, "BIG", 1.0)
    W.CG = getattr(W, "CG", 0.0)

    def craft(collection, pose, right=None, fire=1.0):
        root = bpy.data.objects.new(a.ship.upper(), None)
        collection.objects.link(root)
        if big > 1:
            around(collection, a.ship, fire, root)
            lit_inside(collection, a.ship, (SHOTS[a.shot] | a.change)["inside"], root)
        return root, W.build(pose, right).objects(collection, swift_matter.materials(fire, big), root)
    D.craft = craft
    D.SHOTS |= SHOTS
    D.desert(a)


def someone(st, at):
    """Someone, 1.8 m, very plain: when the nomads have not been unpacked."""
    c = np.array(at, float)
    up = lambda *h: np.array([(0.0, 0.0, k) for k in h])
    for s in (1, -1):
        tube(st, "crew", "cloth", bend([c + (0.10 * s, 0, 0), c + (0.11 * s, 0.02, 0.45), c + (0.09 * s, 0, 0.92)], 12), np.linspace(0.055, 0.085, 12), 12)
    tube(st, "crew", "cloth", c + up(0.55, 0.85, 1.05, 1.25, 1.42, 1.50), np.array([0.21, 0.18, 0.14, 0.17, 0.17, 0.07]), 20)
    tube(st, "crew", "cloth", c + (0, -0.02, 0) + up(1.50, 1.56, 1.64, 1.74, 1.80), np.array([0.06, 0.10, 0.115, 0.10, 0.03]), 18)


def nomads(collection, crew, root=None):
    """The three outfits of the game, each held in one instant of one of its movements (scripts/unpack_nomads.mjs first)."""
    first, sc = {}, bpy.context.scene
    kept = sc.frame_current
    for who, at, way, act, when in crew:
        if who not in first:
            old, acts = set(bpy.data.objects), set(bpy.data.actions)
            bpy.ops.import_scene.gltf(filepath=str(NOMADS / (who + ".glb")))
            new = [o for o in bpy.data.objects if o not in old]
            arm = next(o for o in new if o.type == "ARMATURE")
            first[who] = arm, [o for o in new if o.type == "MESH" and "_near" in o.name], {a.name.split(".")[0]: a for a in bpy.data.actions if a not in acts}
            for o in new:
                if o is not arm and o not in first[who][1]:
                    bpy.data.objects.remove(o)
            for o in (arm, *first[who][1]):
                for c in list(o.users_collection):
                    c.objects.unlink(o)
            arm.animation_data_clear()
        arm0, meshes, acts = first[who]
        arm = arm0.copy()
        collection.objects.link(arm)
        arm.animation_data_create().action = acts[act]
        arm.animation_data.action_slot = acts[act].slots[0]
        a, b = acts[act].frame_range
        sc.frame_set(int(a + when % max(b - a, 1)))
        pose = {q.name: q.matrix_basis.copy() for q in arm.pose.bones}
        arm.animation_data_clear()
        for q in arm.pose.bones:
            q.matrix_basis = pose[q.name]
        arm.parent, arm.matrix_parent_inverse = root, Matrix()
        arm.rotation_mode = "QUATERNION"
        arm.matrix_basis = Matrix.Translation(at) @ Matrix.Rotation(math.radians(way), 4, "Z")
        for o in meshes:
            c = o.copy()
            c.parent, c.matrix_parent_inverse = arm, o.matrix_parent_inverse.copy()
            for m in c.modifiers:
                if m.type == "ARMATURE":
                    m.object = arm
            collection.objects.link(c)
    sc.frame_set(kept)


def tower_over(sc, cam, name, big=6.5):
    """The studio for what is as high as a building: lights and room ten times farther, a dusk sky down to the horizon, a floor, people."""
    cam.data.clip_end = 4000
    for o in sc.objects:
        if o.type == "LIGHT":
            o.location *= big
            o.data.size *= big * 0.8
            o.data.size_y *= big * 0.8
            o.data.energy *= big * big * 0.85
            if o.name.startswith("low"):
                o.location = (40, -110, 16)
                o.data.energy *= 0.45
                o.rotation_euler = (Vector((0, 0, 20)) - o.location).to_track_quat("-Z", "Y").to_euler()
    nt = sc.world.node_tree
    co, sep, ramp = (nt.nodes.new(k) for k in ("ShaderNodeTexCoord", "ShaderNodeSeparateXYZ", "ShaderNodeValToRGB"))
    nt.links.new(co.outputs["Generated"], sep.inputs[0])
    nt.links.new(sep.outputs["Z"], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], nt.nodes["Background"].inputs[0])
    e = ramp.color_ramp.elements
    e[0].position, e[0].color, e[1].position, e[1].color = 0.0, (0.62, 0.40, 0.24, 1), 0.62, (0.055, 0.065, 0.085, 1)
    e.new(0.14).color, e.new(0.32).color = (0.36, 0.29, 0.24, 1), (0.15, 0.15, 0.165, 1)
    nt.nodes["Background"].inputs[1].default_value = 0.62
    lit_inside(sc.collection, name, 2200)


def look(a):
    W = importlib.import_module(a.ship + "_shape")
    sc, cam = D.studio(a)
    t = time.time()
    big = getattr(W, "BIG", 1.0)
    if big > 1:
        tower_over(sc, cam, a.ship)
        floor = Stock()
        turned(floor, "floor", "dark", (0, 0, -0.02), (0, 0, 1), [(0, 0), (60, 0), (1500, 0)], 160)
        floor.objects(sc.collection, swift_matter.materials(1.0))
        around(sc.collection, a.ship, 1.0)
    root = bpy.data.objects.new(a.ship.upper(), None)
    sc.collection.objects.link(root)
    obs = W.build(getattr(W, a.pose.upper())).objects(sc.collection, swift_matter.materials(1.0, big), root)
    print("%d pieces, %.2f million quads, %.0f s" % (len(obs), sum(len(o.data.polygons) for o in obs.values()) / 1e6, time.time() - t), flush=True)
    D.VIEWS |= VIEWS[a.ship]
    for v in a.view.split(","):
        D.aim(cam, v)
        sc.render.filepath = str(Path(a.out.replace("%", v)).resolve())
        bpy.ops.render.render(write_still=True)


def sand(a):
    """The Lame or the Rafale on a small stage of sand: every skate and every wheel draws its own trail, a nomad rides it."""
    import riding
    import sand_stage
    W = importlib.import_module(a.ship + "_shape")
    sc, cam = D.studio(a)
    cam.data.clip_end = 2000
    sand_stage.evening(sc)
    sand_stage.ground(sc.collection, W.TRAIL)
    root = bpy.data.objects.new(a.ship.upper(), None)
    root.location.z = -0.035                                                               # it weighs on the sand
    sc.collection.objects.link(root)
    W.build(getattr(W, a.pose.upper(), W.RIDE)).objects(sc.collection, swift_matter.materials(1.0, W.BIG), root)
    if not a.alone:
        print("hands and feet miss by", np.round(riding.sit(nomads, sc, root=root, **W.RIDER)[1], 3), flush=True)
    D.VIEWS |= VIEWS[a.ship]
    for v in a.view.split(","):
        D.aim(cam, v)
        sc.render.filepath = str(Path(a.out.replace("%", v)).resolve())
        bpy.ops.render.render(write_still=True)


def sound(a):
    import recordings
    M = importlib.import_module(a.ship + "_sound")
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    for name, x in M.singles().items():
        recordings.write(out / (name.split("_", 1)[1] + ".wav"), 0.9 * recordings.peak(x) if name not in M.ROUND else 0.9 * x / np.abs(x).max())
    used = set(re.findall(r'(?:take|endless)\("(\w+)"', Path(M.__file__).read_text()))
    (out / "SOURCES.md").write_text("# D'où viennent les sons %s\n\nDe vrais enregistrements libres de droits, à leur vitesse d'origine, coupés à la bonne longueur, parfois deux bout à bout. Rien à payer, aucun crédit obligatoire.\n\n%s\n"
                                    % (M.OF, recordings.credits(used)), encoding="utf-8")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("what", choices=["look", "desert", "sand", "sound"])
    ap.add_argument("--ship", default="ray")
    ap.add_argument("--shot", default="ray_skim")
    ap.add_argument("--change", type=json.loads, default={}, help="other values for the shot, as JSON")
    ap.add_argument("--detail", type=float, default=3.0)
    ap.add_argument("--dust", type=float, default=1.0)
    ap.add_argument("--pose", default="flight")
    ap.add_argument("--alone", action="store_true", help="on the sand: nobody in the saddle")
    ap.add_argument("--view", default="quarter")
    ap.add_argument("--res", dest="size", type=lambda s: tuple(map(int, s.split("x"))), default=(1280, 720))
    ap.add_argument("--samples", type=int, default=16)
    ap.add_argument("--out", required=True)
    globals()[ap.parse_args().what](ap.parse_args())
