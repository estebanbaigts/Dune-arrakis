"""The film of the spice harvester at work in the arena.

    python film_harvester.py machine --shot sun --res 1600x900 --folder out                  the machine and the desert (Cycles), some of the frames, shot by shot
    python film_harvester.py ways --shot sun --res 1600x900 --folder out                     where everything goes from one frame to the next, for the same frames
    python film_harvester.py people --shot sun --res 1600x900 --folder out                   the people and what is just around them, for all the other frames: their cloaks fly
    python film_harvester.py dust --folder out                                               what it throws in the air, over every frame
    python film_harvester.py film --folder out --out film.mp4                                tone, hot air, grain, sound, one file

Its movements: lib/harvester_motion. Its marks in the sand: lib/harvester_ground. The dust: lib/harvester_dust, lit and laid over by lib/sand_light and
lib/sand_dust. The frames that Blender has not made: lib/film_between. What is heard: lib/harvester_sound.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
import time
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parent / "lib")]
import numpy as np  # noqa: E402

import harvester_motion as K  # noqa: E402
from film_sandworm import along, asked  # noqa: E402

FPS, YAW = 24, 232.0
SUN = dict(az=105.0, el=13.0, vis=14000.0)
STOPS, ALARM = 19.2, 18.6                                               # seconds: the belts are ordered to stop, the beacons are lit


def beside(t, ahead, left, up):
    """A place that goes with the machine: this one at second t."""
    return (t, (ahead + K.run(t, STOPS), left, up))


# from, to: seconds of the film. eye, at: moment by moment, in metres from where the machine stands at the first second: ahead of it, to its left, above
# the sand (eye) or above its own ground (at). people: ahead of the camera and to its right. every: Blender makes one frame out of so many
SHOTS = {
    "sun": dict(start=0.0, end=4.8, every=4, eye=[(0.0, (50, -148, 1.75)), (4.8, (51, -144.5, 1.75))], at=[(0.0, (20, 0, 30)), (4.8, (24, 0, 30))], lens=30, people=((15.0, -4.0), (16.2, -2.7))),
    "belts": dict(start=4.8, end=8.8, every=3, eye=[beside(4.8, 38, 37, 0.7), beside(6.8, 34, 37.5, 0.9), beside(8.8, 31, 40, 3.2)], at=[beside(4.8, 20, 25, 2.6), beside(6.8, 17, 25, 4.0), beside(8.8, 6, 12, 19)], lens=26),
    "crown": dict(start=8.8, end=13.0, every=3, eye=[beside(8.8, 104, 21, 1.3), beside(13.0, 98, 19, 2.6)], at=[beside(8.8, 69, 2, 5), beside(13.0, 66, 2, 11)], lens=28),
    "sky": dict(start=13.0, end=17.8, every=3, eye=[beside(13.0, -128, -104, 92), beside(17.8, -84, -138, 70)], at=[beside(13.0, 4, 6, 14), beside(17.8, 12, 4, 16)], lens=28, air=True),
    "alarm": dict(start=17.8, end=22.4, every=4, eye=[(17.8, (168, -66, 1.6)), (22.4, (163, -62, 1.6))], at=[(17.8, (62, 0, 21)), (22.4, (66, 0, 23))], lens=32),
}


def frames_of(name):
    return range(round(SHOTS[name]["start"] * FPS), round(SHOTS[name]["end"] * FPS))


def made(args):
    """The frames that Blender makes for this shot."""
    return asked(args.frames or "::%d" % SHOTS[args.shot]["every"], frames_of(args.shot))


def quick(materials):
    """Light that has already bounced does not need to see every scratch: it finds a plain material, of about the same colour. Half of the time is saved."""
    from bl_nodes import Tree
    for m in materials:
        t = Tree(m.node_tree)
        out = next((n for n in t.nodes if n.type == "OUTPUT_MATERIAL" and n.is_active_output), None)
        if out is None or "Seen From Afar" in t.nodes or not out.inputs["Surface"].links or m.name.startswith(("Harvester_Glow", "Harvester_Beacon", "Harvester_Lamp", "Harvester_Screen", "Harvester_Glass")):
            continue
        full = out.inputs["Surface"].links[0].from_socket
        plain, path, mix = t.n("ShaderNodeBsdfPrincipled", "Seen From Afar"), t.n("ShaderNodeLightPath", "Who Asks"), t.n("ShaderNodeMixShader", "Full Or Plain")
        sand = m.name == "MAT_ErgSand"
        plain.inputs["Base Color"].default_value = (0.50, 0.285, 0.150, 1) if sand else (0.150, 0.105, 0.070, 1)
        plain.inputs["Roughness"].default_value, plain.inputs["Metallic"].default_value = (0.9, 0.0) if sand else (0.45, 0.35)
        t.l((path, "Is Camera Ray"), (mix, 0))
        t.l((plain, 0), (mix, 1))
        t.l(full, (mix, 2))
        t.l((mix, 0), (out, "Surface"))


def ready(args):
    """The machine, the desert, the camera and the people of a shot: what they need to be moved."""
    import bpy
    from mathutils import Vector

    import build_harvester as B
    import harvester_ground as G
    import thopter_desert as D
    import wanderer as N
    st, shot = B.stage(YAW), SHOTS[args.shot]
    B.work(st, state(0.0))
    st["marks"], ground, h = False, st["ground"], st["terrain"].height
    G.by_camera()

    def stands(t):
        e = B.world(along(shot["eye"], t), st["place"], YAW, ground)
        if not shot.get("air"):
            e[2] = float(h(e[0], e[1])) + along(shot["eye"], t)[2]
        return Vector(e)
    look = lambda t: Vector(B.world(along(shot["at"], t), st["place"], YAW, ground))
    e, a = stands(shot["start"]), look(shot["start"])
    cam = D.camera("CAM_Harvester", e, a, shot["lens"])
    way = np.array((a - e).to_2d().normalized())
    people = []
    for i, (ahead, right) in enumerate(shot.get("people", ())):
        q = np.array(e.to_2d()) + way * ahead + np.array([way[1], -way[0]]) * right
        people.append(N.Wanderer((*q, float(h(*q))), math.atan2(way[1], way[0]) + 0.3 * (i % 2), st["collection"], N.breeze, i))

    def camera(f):
        """Where it is at frame f."""
        t = f / FPS
        D.camera(cam.name, stands(t), look(t), shot["lens"])
        shaken(cam, t)
        G.aim(cam, K.run(t, STOPS))
        return cam

    def pose(f):
        """Everything at frame f."""
        t = f / FPS
        for q in (f - 1, f + 1, f):                                     # just before and after too, so that Blender knows where things go
            B.work(st, state(q / FPS), key=q)
            camera(q)
            for path in ("location", "rotation_euler"):
                cam.keyframe_insert(path, frame=q)
        for who in people:
            who.pose(t)
    return dict(st, shot=shot, cam=cam, stands=stands, look=look, camera=camera, pose=pose, people=people, place=st["place"])


def state(t):
    return K.state(t, STOPS, ALARM)


def shaken(cam, t):
    """The ground trembles at the end: something large is coming."""
    from mathutils import Euler
    much = 0.16 * K.smooth(19.6, 22.4, t) ** 1.5
    f = lambda k: sum(math.sin(t * w + p) for w, p in ((37 + k, 1.3 * k), (61 - k, 2.1), (23, 4 * k))) / 2.2
    cam.rotation_euler = (cam.rotation_euler.to_matrix() @ Euler([math.radians(much * f(1)), math.radians(1.3 * much * f(2)), 0]).to_matrix()).to_euler("XYZ", cam.rotation_euler)


def size_of(args, scene):
    r = scene.render
    r.resolution_x, r.resolution_y = (int(v) for v in args.res.split("x"))
    r.resolution_percentage, r.fps = 100, FPS


def around(people, eye, axes, lens, w, h):
    """The pixels where there may be somebody, or their cloak: left, top, right, bottom."""
    q = np.array([who.at + (x, y, z) for who in people for x in (-1.1, 1.1) for y in (-1.1, 1.1) for z in (-0.1, 1.95)]) - eye
    x, y, z = (q @ np.array(axes)).T
    k = lens / 36.0 * w
    x, y = w / 2 + k * x / -z, h / 2 - k * y / -z
    return [int(v) for v in (max(x.min() - 12, 0), max(y.min() - 12, 0), min(x.max() + 12, w), min(y.max() + 12, h))]


def people(args):
    """The people and what is just around them, for the frames that `machine` has not made: cloth in the wind goes too fast to be found again between two of them."""
    machine(args, near=True)


def machine(args, near=False):
    """What Blender makes: the machine, the desert, the people. near: only the part of the picture where the people are, in the other frames."""
    import bpy
    from mathutils import Vector

    import harvester_ground as G
    import thopter_desert as D
    import worm_film as F
    t0 = time.time()
    st = ready(args)
    scene, shot, cam = st["scene"], st["shot"], st["cam"]
    folder = Path(args.folder).resolve() / args.shot
    folder.mkdir(parents=True, exist_ok=True)
    size_of(args, scene)
    p, _ = D.light(cam, "arrakis", detail=args.relief, **SUN)
    haze = scene.world.node_tree.nodes["Dust Radiance"].outputs[0].default_value[:]
    mid = 0.6 * shot["start"] + 0.4 * shot["end"]                       # the relief of the sand is cut once for the whole shot
    scene.cycles.dicing_camera = D.camera("CAM_Relief", st["stands"](mid), st["look"](mid), shot["lens"])
    G.relief(K.run(mid, STOPS))
    quick([m for m in bpy.data.materials if m.name.startswith(("Harvester_", "MAT_ErgSand"))])
    c = scene.cycles
    c.samples, c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces = args.samples, 4, 2, 2, 3
    scene.render.use_persistent_data = True
    F.passes(scene, folder)
    sun, v = bpy.data.objects["SUN_Arrakis"], scene.view_settings
    (folder / "look.json").write_text(json.dumps(dict(view=v.view_transform, look=v.look, exposure=v.exposure, gamma=v.gamma)))
    print("ready %.0f s" % (time.time() - t0), flush=True)
    r = scene.render
    r.use_border = r.use_crop_to_border = near
    for f in [f for f in frames_of(args.shot) if f not in made(args)] if near else made(args):
        file = folder / (("people_%04d.exr" if near else "machine_%04d.exr") % f)
        if file.exists():
            continue
        t1, more = time.time(), {}
        st["pose"](f)
        scene.frame_set(f)
        if near:
            w, h, m = r.resolution_x, r.resolution_y, cam.matrix_world
            box = around(st["people"], np.array(m.translation), m.to_3x3(), shot["lens"], w, h)
            r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = (box[0] + 0.25) / w, (box[2] + 0.25) / w, (h - box[3] + 0.25) / h, (h - box[1] + 0.25) / h
            more = dict(box=box, feet=[[float(q) for q in who.at] for who in st["people"]])
        c.seed = f                                                      # what is left of the noise is not the same twice: it is lost among the frames
        t2 = time.time()
        F.render(scene, file)
        m = cam.matrix_world
        file.with_suffix(".json").write_text(json.dumps(dict(more, eye=list(m.translation), axes=[list(q) for q in m.to_3x3()], lens=shot["lens"], ground=st["ground"], place=[float(q) for q in st["place"]], haze=list(haze)[:3],
                                                                        vis=p["vis"], to_sun=list(sun.matrix_world.to_3x3() @ Vector((0, 0, 1))), power=sun.data.energy, colour=list(sun.data.color))))
        print("frame %d: %.1f s to move, %.1f s to render" % (f, t2 - t1, time.time() - t2), flush=True)
    print("DONE %.0f s" % (time.time() - t0), flush=True)


def ways(args):
    """The machine and the people alone, one ray a pixel: how far they are, and where they go from one frame to the next. Asked of the picture itself, this would
    have the relief of the sand cut again each time. Where the ground goes is known from the camera."""
    import bpy
    t0 = time.time()
    st = ready(args)
    folder = Path(args.folder).resolve() / args.shot
    folder.mkdir(parents=True, exist_ok=True)
    w = bpy.data.scenes.new("Where Things Go")
    w.collection.children.link(st["collection"])
    w.collection.objects.link(st["cam"])
    w.camera, w.world = st["cam"], None
    bpy.context.window.scene = w                                                            # Blender only moves the time of the scene that is open: else all is seen as at the first frame
    size_of(args, w)
    r, c, v = w.render, w.cycles, w.view_layers[0]
    r.engine, r.film_transparent, r.use_persistent_data, r.use_compositing = "CYCLES", True, True, False
    c.samples, c.use_denoising, c.max_bounces, c.pixel_filter_type, c.filter_width = 1, False, 0, "BOX", 0.01
    v.use_pass_z = v.use_pass_vector = True
    r.image_settings.media_type = "MULTI_LAYER_IMAGE"
    r.image_settings.file_format, r.image_settings.color_depth, r.image_settings.exr_codec = "OPEN_EXR_MULTILAYER", "32", "ZIP"
    many = {}
    for f in range(frames_of(args.shot)[0] - 1, frames_of(args.shot)[-1] + 2):
        m = st["camera"](f).matrix_basis
        many[f] = dict(eye=list(m.translation), axes=[list(q) for q in m.to_3x3()])
    (folder / "cameras.json").write_text(json.dumps(many))
    for f in made(args):
        file = folder / ("way_%04d.exr" % f)
        if not file.exists():
            st["pose"](f)
            w.frame_set(f)
            r.filepath = str(folder / "_way.exr")
            bpy.ops.render.render(write_still=True, scene=w.name)
            (folder / "_way.exr").rename(file)
    print("DONE %.0f s" % (time.time() - t0), flush=True)


class Solid:
    """What Blender has made of a shot, for every frame: those that it has not made come from the others (lib/film_between)."""

    def __init__(self, folder, name, size):
        self.folder, self.size, self.every, self.kept = folder / name, size, SHOTS[name]["every"], {}
        self.made = sorted(int(q.stem[8:]) for q in self.folder.glob("machine_????.exr") if (self.folder / ("way_" + q.stem[8:] + ".exr")).exists())
        self.cams = {int(k): v for k, v in json.loads((self.folder / "cameras.json").read_text()).items()}
        self.told = json.loads((self.folder / ("machine_%04d.json" % self.made[0])).read_text())

    def camera(self, f):
        q = self.cams[min(max(f, min(self.cams)), max(self.cams))]
        M = np.array(q["axes"])
        return np.array(q["eye"]), M[:, 0], M[:, 1], M[:, 2], SHOTS[self.folder.name]["lens"] / 36.0 * self.size[0]

    def seen(self, f):
        """What sand_light and the toning need to know of frame f."""
        q = self.cams[f]
        return dict(self.told, eye=q["eye"], axes=q["axes"])

    def picture(self, f):
        import OpenEXR

        from film_sandworm import picture_of
        if f not in self.kept:
            sun, rest, far = picture_of(self.folder / ("machine_%04d.exr" % f))
            p = {k: v.pixels for part in OpenEXR.File(str(self.folder / ("way_%04d.exr" % f))).parts for k, v in part.channels.items()}
            x, y, z, w, near = (next(np.asarray(v, np.float32).reshape(far.shape) for k, v in p.items() if k.endswith(e)) for e in ("Vector.X", "Vector.Y", "Vector.Z", "Vector.W", "Depth.Z"))
            self.kept[f] = np.dstack([sun, rest]).astype(np.float32), far.astype(np.float32), near, np.stack([-z, w], -1), np.stack([x, -y], -1)
        return self.kept[f]

    def people(self, f, use, px, far, filled, behind, close=30.0):
        """The people as Blender has made them for this very frame, laid over what was found again from the others. close: metres; nothing else is as near as they are."""
        from film_sandworm import picture_of
        from scipy.ndimage import gaussian_filter, maximum_filter
        if f in self.made:
            q, box = self.picture(f), [0, 0, far.shape[1], far.shape[0]]
            own, deep, who = q[0], q[1], q[2] < close
        else:
            file = self.folder / ("people_%04d.exr" % f)
            told = json.loads(file.with_suffix(".json").read_text())
            sun, rest, deep = picture_of(file)
            own, box, (eye, right, up, back, k) = np.dstack([sun, rest]), told["box"], self.camera(f)
            assert deep.shape == (box[3] - box[1], box[2] - box[0]), (deep.shape, box)
            y, x = np.meshgrid((far.shape[0] / 2 - np.arange(box[1], box[3]) - 0.5) / k, (np.arange(box[0], box[2]) + 0.5 - far.shape[1] / 2) / k, indexing="ij")
            at = eye + np.minimum(deep, 1e4)[..., None] * (x[..., None] * right + y[..., None] * up - back)
            feet = np.array(told["feet"])
            who = (deep < close) & (at[..., 2] - feet[np.linalg.norm(at[..., None, :2] - feet[:, :2], axis=-1).argmin(-1), 2] > 0.07)       # above the sand on which they stand
        part = (slice(box[1], box[3]), slice(box[0], box[2]))
        been = who | np.any([self.picture(g)[2][part] < close for g in use], 0)
        m = gaussian_filter(maximum_filter(been, 11).astype(np.float32), 1.6)
        px[part] += m[..., None] * (own - px[part])
        filled[part] = np.where(m > 0.5, np.where(deep < 60, who, filled[part]), filled[part])
        far[part], behind[part] = np.where(m > 0.5, deep, far[part]), np.where(m > 0.5, np.where(deep > 60000, 1e10, deep), behind[part])

    def at(self, f):
        """The light of the sun, all the other light, how far, and the pixels that are shared: at frame f."""
        import film_between
        reach = 1.75 * self.every
        use = [g for g in self.made if abs(g - f) < reach]
        self.kept = {g: q for g, q in self.kept.items() if g in use}
        a = math.radians(YAW)
        go = (K.run((f + 1) / FPS, STOPS) - K.run(f / FPS, STOPS)) * np.array([math.cos(a), math.sin(a), 0.0])
        px, far, filled, behind = film_between.between({g: self.picture(g) for g in use}, f, self.camera, go, reach, self.told["ground"])
        if SHOTS[self.folder.name].get("people"):
            self.people(f, use, px, far, filled, behind)
        px, far, soft = film_between.outlines(px, np.where(far > 60000, 1e10, far).astype(np.float32), filled, behind)
        return px[..., :3], px[..., 3:], far, soft


def joined(px, far, q):
    """Where the machine meets the sand in front of it, a pixel belongs to both, but the dust between them was laid as if it belonged to the sand alone: a thin
    dark line. It may not be darker than both."""
    h, w = far.shape
    k, M = q["lens"] / 36.0 * w, np.array(q["axes"])
    y, x = np.meshgrid((h / 2 - np.arange(h) - 0.5) / k, (np.arange(w) + 0.5 - w / 2) / k, indexing="ij")
    up = q["eye"][2] - q["ground"] + np.minimum(far, 5000) * (x * M[2, 0] + y * M[2, 1] - M[2, 2])
    above, below = far[:-4], far[4:]
    seam = (up[4:] < 0.8) & (above > 1.02 * below + 1.0)                                    # two pixels above, and two below, the row in the middle
    out = px.copy()
    least = np.minimum(px[:-4], px[4:])
    out[2:-2][seam] = np.maximum(px[2:-2], least)[seam]
    return out


def dust(args):
    """What the machine throws in the air, from well before the film to its end, laid over every frame that Blender has given. --frames: only these."""
    import pickle

    import OpenEXR

    import harvester_dust as H
    import sand_light
    folder, t0 = Path(args.folder).resolve(), time.time()
    size, todo, solid = tuple(int(v) for v in args.res.split("x")), {}, None
    for name in (args.shot.split(",") if args.shot else SHOTS):
        for f in asked(args.frames, frames_of(name)):
            if f in frames_of(name) and not (folder / name / ("mix_%04d.exr" % f)).exists():
                todo[f] = name
    if not todo:
        return
    starts = [frames_of(n)[0] for n in SHOTS]                                               # it is kept at the start of each shot
    kept = [k for k in sorted(folder.glob("plume_????.pickle")) if int(k.stem[6:]) <= min(todo)]
    if kept:
        plume, f = pickle.loads(kept[-1].read_bytes()), int(kept[-1].stem[6:])
    else:
        plume, f = H.Plume(stops=STOPS, many=args.grains), 0
        while plume.clock < -1e-6:
            plume.step(1 / 12)
        print("the plume stands: %.1f M grains, %.0f s" % (plume.n / 1e6, time.time() - t0), flush=True)
    while f <= max(todo):
        if f in starts and not (folder / ("plume_%04d.pickle" % f)).exists():
            (folder / "_plume").write_bytes(pickle.dumps(plume, 5))
            (folder / "_plume").rename(folder / ("plume_%04d.pickle" % f))
        if f in todo and size[0]:
            t1, told, name = time.time(), {}, todo[f]
            if solid is None or solid.folder.name != name:
                solid = Solid(folder, name, size)
            sun, rest, far, (share, one, near, two, beyond) = solid.at(f)
            q, S = solid.seen(f), H.S
            to_here = H.axes(q["place"], q["ground"], YAW)
            drift = (solid.camera(f + 1)[0] - solid.camera(f - 1)[0]) * FPS / 2 * S
            t2 = time.time()
            px = sand_light.picture(plume, dict(q, vis=q["vis"] * S), to_here, sun, rest, far * S, size, close=SHOTS[name].get("close", 2.5) * S, frame=f, drift=drift, told=told, low=H.running(f / FPS + 60.0, f),
                                    soft=(share, one, near * S, two, beyond * S), afar=1500.0 * S, crisp=True, cut_dust=0.60)
            px = joined(px, far, q)
            OpenEXR.File({"compression": OpenEXR.ZIP_COMPRESSION}, {"RGB": np.minimum(px, 60000).astype(np.float16), "far": np.minimum(far, 60000).astype(np.float16)}).write(str(folder / name / "_mix.exr"))
            (folder / name / ("mix_%04d.json" % f)).write_text(json.dumps(q))
            (folder / name / "_mix.exr").rename(folder / name / ("mix_%04d.exr" % f))
            print("%s %d: %.1f M grains, %.1f M pieces, %.1f s for the solid, %s s, %.0f s in all" % (name, f, plume.n / 1e6, told.get("pieces", 0) / 1e6, t2 - t1, told["seconds"], time.time() - t0), flush=True)
        plume.step(1 / FPS)
        f += 1
    print("DONE %.0f s" % (time.time() - t0), flush=True)


def film(args):
    """Tone, hot air, grain, sound: one film, shot after shot; or a picture for each frame of --frames."""
    import OpenEXR
    from PIL import Image

    import film_tone
    import harvester_dust as H
    import harvester_sound
    from film_sandworm import larger
    folder = Path(args.folder).resolve()
    names, size = args.shot.split(",") if args.shot else list(SHOTS), tuple(int(v) for v in args.res.split("x"))
    T = film_tone.table(json.loads((folder / names[0] / "look.json").read_text()), folder / "tone.npy")
    reel, n, tape, whole = None, 0, folder / "sound.wav", names == list(SHOTS)
    if not args.frames:
        sound = harvester_sound.track([(k, SHOTS[k]["start"], SHOTS[k]["end"]) for k in names], STOPS, ALARM, H.pipes())
        fade = round((0.5 if whole else 0.25) * harvester_sound.RATE)                       # the sound ends with the last picture: there is no dark after it
        sound = np.array(sound[:round(sum(len(frames_of(k)) for k in names) / FPS * harvester_sound.RATE)])
        sound[-fade:] *= np.linspace(1, 0, fade)[:, None] ** 1.5
        harvester_sound.write(tape, sound)
    for name in names:
        for f in asked(args.frames, frames_of(name)):
            file = folder / name / ("mix_%04d.exr" % f)
            if args.frames and not file.exists():
                continue
            done = folder / name / ("film_%04d.png" % f)                                    # printed before, on its own: only the film is left to make
            if not args.frames and done.exists() and done.stat().st_mtime > file.stat().st_mtime and Image.open(done).size == size:
                out = np.asarray(Image.open(done).convert("RGB"))
                if name == names[0]:
                    out = np.uint8(out * min((n + 1) / 14, 1.0) ** 1.4)
                n += 1
                reel = reel or film_tone.Reel(args.out, size, FPS)
                reel.add(out)
                continue
            p = {k: v.pixels for part in OpenEXR.File(str(file)).parts for k, v in part.channels.items()}
            q = json.loads(file.with_suffix(".json").read_text())
            px, far = larger(p["RGB"].astype(np.float32), size), larger(p["far"].astype(np.float32), size)
            h, w = far.shape
            k, M = q["lens"] / 36.0 * w, np.array(q["axes"])
            y, x = np.meshgrid((h / 2 - np.arange(h) - 0.5) / k, (np.arange(w) + 0.5 - w / 2) / k, indexing="ij")
            up = q["eye"][2] - q["ground"] + np.minimum(far, 5000) * (x * M[2, 0] + y * M[2, 1] - M[2, 2])
            out = film_tone.print_(film_tone.heat(px, far, up, f / FPS), T, n)
            if name == names[0] and not args.frames:                                        # it comes out of the dark
                out = np.uint8(out * min((n + 1) / 14, 1.0) ** 1.4)
            n += 1
            if args.frames:
                Image.fromarray(out).save(folder / name / ("film_%04d.png" % f))
                continue
            reel = reel or film_tone.Reel(args.out, (w, h), FPS)
            reel.add(out)
    if reel:
        print("film", args.out, "%d frames, code" % n, reel.close(tape), flush=True)


def seen(file):
    """What Blender made of a frame, toned: to judge a shot before there is any dust."""
    import OpenEXR
    from PIL import Image

    import film_tone
    file = Path(file)
    T = film_tone.table(json.loads((file.parent / "look.json").read_text()), file.parent.parent / "tone.npy")
    p = {k: v.pixels for part in OpenEXR.File(str(file)).parts for k, v in part.channels.items()}
    every = next(v for k, v in p.items() if k.startswith("all"))
    Image.fromarray(film_tone.print_(every[..., :3].astype(np.float32), T, 0)).save(file.with_suffix(".png"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("stage", choices=("machine", "ways", "people", "dust", "film", "seen"))
    ap.add_argument("--folder", required=True, help="one folder in it for each shot")
    ap.add_argument("--shot", help="which one (dust, film: several with commas, all of them when left out)")
    ap.add_argument("--frames", help="a:b, a:b:step, ::step, or one by one with commas; all of them when left out")
    ap.add_argument("--res", default="1600x900")
    ap.add_argument("--samples", type=int, default=4)
    ap.add_argument("--grains", type=float, default=1.0, help="dust: how finely the sand is cut")
    ap.add_argument("--relief", type=float, default=2.0, help="pixels: how fine the sand is cut")
    ap.add_argument("--out", default="harvester.mp4")
    args = ap.parse_args()
    if args.stage == "seen":
        for file in sorted((Path(args.folder) / args.shot).glob("machine_????.exr")):
            seen(file)
        return
    globals()[args.stage](args)


if __name__ == "__main__":
    main()
