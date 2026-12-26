"""The film of the Gouffre: the plain starts to turn, opens like a funnel, and it rises through the middle.

    python film_maw.py maw --shot brink --frames ::3 --res 1280x720 --folder out         the Gouffre and the desert (Cycles), one frame out of three, shot by shot
    python film_maw.py sand --folder out                                                  the sand in the air, computed grain by grain, over every frame
    python film_maw.py sound --folder out --out film.wav                                  what is heard, from what the sand has written down
    python film_maw.py film --folder out --sound film.wav --out film.mp4                  tone, hot air, grain, sound, one file
    (film_maw.sh starts all of it)

The shots: lib/maw_shots. How it moves: lib/maw_motion. The plain that opens: lib/maw_ground, lib/maw_film. The sand in the air: lib/maw_sand. The frames that Blender
has not made: lib/maw_between. What is heard: lib/maw_sound.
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

import maw_ground  # noqa: E402
import maw_motion as K  # noqa: E402
import maw_shots as S  # noqa: E402

FPS = S.FPS


def asked(text, every):
    """Frames of a shot, as they are written on the command line; the last one is always made: the others are followed from it."""
    if not text:
        return list(every)
    if "," in text or ":" not in text:
        return [int(v) for v in text.split(",")]
    a, b, *c = text.split(":")
    first, last = int(a or every[0]), int(b or every[-1] + 1) - 1
    out = list(range(first, last + 1, int(c[0]) if c else 1))
    return out + ([last] if not b and out[-1] != last else [])


def ground_second(name, t):
    """The plain at this moment of the shot: seconds of Rise."""
    return t if S.SHOTS[name]["clip"] == "Rise" else 30.0


def kept(file):
    """What Blender has just made, in half the space: everything and the sun alone (red, green, blue), how far."""
    import OpenEXR
    p = {k: v.pixels for part in OpenEXR.File(str(file)).parts for k, v in part.channels.items()}
    every, sun, far = (next(v for k, v in p.items() if k.startswith(n)) for n in ("all", "sun", "far"))
    half = lambda v: np.clip(v, 0, 60000).astype(np.float16)
    OpenEXR.File({"compression": OpenEXR.ZIP_COMPRESSION}, {"all": half(every[..., :3]), "sun": half(sun[..., :3]), "far": half(np.asarray(far).reshape(every.shape[:2]))}).write(str(file) + "_")
    Path(str(file) + "_").rename(file)


def maw(args):
    import bpy
    from mathutils import Vector

    import build_maw as A
    import thopter_desert as D
    import wind_fx
    import maw_film as F
    import worm_film as W
    t0, name = time.time(), args.shot
    shot, folder = S.SHOTS[name], Path(args.folder).resolve() / name
    folder.mkdir(parents=True, exist_ok=True)
    todo = asked(args.frames, S.frames_of(name))
    scene, col = D.open_desert("GOUFFRE")
    terrain = wind_fx.Terrain(A.ROOT / "cache" / "erg_hero_height.npy")
    level = float(terrain.height(*S.L.ARENA["center"]))
    plain, rise = maw_ground.Plain(), shot["clip"] == "Rise"
    seen = not (rise and shot["end"] < 1.0)                                                    # nothing of it shows before its point comes out
    it = A.Animal(col, A.place(level), args.fine) if seen else None
    r, c = scene.render, scene.cycles
    w, h = (int(v) for v in args.res.split("x"))
    r.resolution_x, r.resolution_y, r.resolution_percentage = w, h, 100

    def stand(x, y, t):
        """The sand under a place written in the axes of the Gouffre (metres), above the plain."""
        q = S.desert(np.array([x, y, 0.0]))
        a, b = np.array([x], np.float32), np.array([y], np.float32)
        return float(terrain.height(q[0], q[1])) - level + float(S.hump(name, a, b)[0]) + float(plain.height(a, b, ground_second(name, t))[0])

    def camera(t):
        eye, at = S.camera(name, t, lambda x, y: stand(x, y, t))
        return S.desert(eye, level), S.desert(at, level)
    first = S.when(name, todo[0])
    eye, at = camera(first)
    cam = D.camera("CAM_Maw", Vector(eye), Vector(at), shot["lens"])
    scene.camera = cam
    ground = F.Ground(terrain, plain, name, col, None if shot.get("air") else eye)
    look = (at - eye) / np.linalg.norm(at - eye)
    ahead, people = math.atan2(look[1], look[0]), []
    for i, (away, right) in enumerate(shot.get("people", ())):
        a = ahead - math.radians(right)
        px, py = eye[0] + away * math.cos(a), eye[1] + away * math.sin(a)
        people.append((A.Stage.person((px, py, 0.0), ahead + (0.10, -0.12, 0.2)[i % 3], col, None, i), px, py))
    p, haze = F.light(it, name, cam, None if ground.near is not None or shot.get("air") else 1.5)
    if ground.near is not None:
        c.dicing_camera = cam
    c.samples, c.use_denoising, c.transmission_bounces, c.max_bounces = args.samples, True, 3, 5
    c.use_adaptive_sampling, c.adaptive_threshold, c.adaptive_min_samples = True, 0.02, max(args.samples // 3, 4)
    r.use_persistent_data = True
    W.passes(scene, folder)
    sun = bpy.data.objects["SUN_Arrakis"]
    v = scene.view_settings
    (folder / "look.json").write_text(json.dumps(dict(view=v.view_transform, look=v.look, exposure=v.exposure, gamma=v.gamma)))
    (folder / "plan.json").write_text(json.dumps(sorted({*todo, *(int(q.stem[4:]) for q in folder.glob("maw_????.json"))})))          # what the sand can wait for
    inner = [ob for bone, ob in it.bones if bone != "shell" and not bone.startswith("leaf")] + [a[0] for a in it.arms] if it else []
    print("ready %.0f s" % (time.time() - t0), flush=True)
    for f in todo:
        file = folder / ("maw_%04d.exr" % f)
        if file.exists():
            continue
        t1, t = time.time(), S.when(name, f)
        if it:
            it.pose(K.MOVES[shot["clip"]](t))
            for ob in inner:                                                                      # behind its door nothing is seen
                ob.hide_render = rise and t < 12.2
        ground.pose(ground_second(name, t))
        for who, px, py in people:
            who.at[2] = ground.height(px, py, ground_second(name, t))
            who.pose(t)
        eye, at = camera(t)
        W.camera_at(cam, Vector(eye), Vector(at), shot["lens"], S.shake(name, t))
        scene.frame_set(f)
        bpy.context.view_layer.update()
        t2 = time.time()
        W.render(scene, file)
        kept(file)
        m = cam.matrix_world
        (folder / ("maw_%04d.json" % f)).write_text(json.dumps(dict(eye=list(m.translation), axes=[list(q) for q in m.to_3x3()], lens=shot["lens"], ground=level, haze=list(haze)[:3], vis=p["vis"],
                                                                    to_sun=list(sun.matrix_world.to_3x3() @ Vector((0, 0, 1))), power=sun.data.energy, colour=list(sun.data.color))))
        print("%s %d: %.0f s to move, %.0f s to render" % (name, f, t2 - t1, time.time() - t2), flush=True)
    print("DONE %.0f s" % (time.time() - t0), flush=True)


def picture_of(file):
    """What kept() has written of a frame: the sun alone, everything else, how far."""
    import OpenEXR
    from scipy import ndimage
    p = {k: np.asarray(v.pixels, np.float32) for part in OpenEXR.File(str(file)).parts for k, v in part.channels.items()}
    sun = np.minimum(p["sun"][..., :3], p["all"][..., :3])
    rest, g = p["all"][..., :3] - sun, sun[..., 1]                                             # both were cleaned apart: along the edge of a shadow the rest keeps a thread of sun
    edge = ndimage.maximum_filter(g, 3) - ndimage.minimum_filter(g, 3) > 0.35 * ndimage.maximum_filter(g, 3) + 1e-4
    edge = ndimage.binary_dilation(edge, iterations=1)
    rest = np.where(edge[..., None], ndimage.median_filter(rest, (7, 7, 1)), rest)
    return sun, rest, np.where(p["far"] > 59000, 1e10, p["far"])


def around(folder, f, patient):
    """The frames that Blender makes for this shot just before and just after f (the same one twice if it makes f itself). patient: seconds to wait for them."""
    t0, plan = time.time(), folder / "plan.json"
    ready = lambda q: (folder / ("maw_%04d.json" % q)).exists()
    while True:
        made = json.loads(plan.read_text()) if plan.exists() else [int(q.stem[4:]) for q in folder.glob("maw_????.json")]
        a, b = max((q for q in made if q <= f), default=None), min((q for q in made if q >= f), default=None)
        a, b = b if a is None else a, a if b is None else b
        if a is not None and ready(a) and ready(b):
            return a, b
        if time.time() - t0 > patient:
            raise SystemExit("Blender has not made what frame %d of %s needs" % (f, folder.name))
        time.sleep(4)


class Behind:
    """What is behind the sand, at any frame of a shot: as Blender made it, or followed from the frames before and after; then smeared by what moves."""

    def __init__(self, folder, name, plain, terrain, patient=0):
        import maw_between
        self.B, self.folder, self.name, self.plain, self.terrain, self.patient = maw_between, folder, name, plain, terrain, patient
        self.shape, self.last = maw_between.Shape(name, plain, terrain), {}

    def stand(self, x, y, t):
        a, b = np.array([x], np.float32), np.array([y], np.float32)
        return float(self.terrain.round_it(a, b)[0] + S.hump(self.name, a, b)[0] + self.plain.height(a, b, ground_second(self.name, t))[0])

    def get(self, f):
        if f not in self.last:
            self.last = {k: v for k, v in self.last.items() if abs(k - f) < 8}
            self.last[f] = json.loads((self.folder / ("maw_%04d.json" % f)).read_text()), picture_of(self.folder / ("maw_%04d.exr" % f))
        return self.last[f]

    def camera(self, f, seen):
        return self.B.camera(self.name, f, seen, self.stand)

    def at(self, f):
        """The camera, the sun alone, everything else, how far."""
        a, b = around(self.folder, f, self.patient)
        seen, p = self.get(a)
        turn, t = S.to_maw(seen["ground"]), S.when(self.name, f)
        if a != b or a != f:
            sb, pb = self.get(b)
            there = self.camera(f, seen)
            px, far = self.B.between((np.dstack(p[:2]), p[2], seen), (np.dstack(pb[:2]), pb[2], sb), there, turn, self.shape, S.when(self.name, a), S.when(self.name, b), t)
            seen, p = there, (px[..., :3], px[..., 3:], far)
        px = self.B.blurred(np.dstack(p[:2]), p[2], seen, self.camera(f - 0.25, seen), self.camera(f + 0.25, seen), turn, self.shape, t, 0.5 / FPS)
        return seen, px[..., :3], px[..., 3:], p[2]


# how each shot sees the sand: metres from the camera where it begins, seconds that a grain leaves its trail, how it looks (sand_dust.LOOK), the wind at our feet
SEES = dict(
    whirl=dict(close=60.0, shutter=0.16, look={0: 5.0, 10: 0.0}, cut_dust=0.35, cut=8, apart=9.0, comb=((0.004, 0.030, 0.10, 0.9), (0.006, 0.050, 0.10, 0.9))),
    brink=dict(close=10.0, shutter=0.09, look={0: 6.0, 10: 0.0}, cut_dust=0.5, feet=True, cut=8, apart=9.0, comb=((0.006, 0.035, 0.12, 0.9), (0.012, 0.070, 0.10, 0.9))),
    crest=dict(close=10.0, shutter=0.16, look={0: 6.0, 10: 0.0}, cut_dust=0.5, feet=True, cut=8, apart=9.0, comb=((0.004, 0.045, 0.08, 0.9), (0.012, 0.120, 0.06, 0.9))),
    arms=dict(close=8.0, shutter=0.045, look={0: 9.0, 10: 4.0}, cut_dust=0.8, feet=True, cut=12, apart=7.0, comb=((0.003, 0.055, 0.06, 0.9), (0.012, 0.180, 0.05, 0.9))),
    roar=dict(close=12.0, shutter=0.045, look={0: 7.0, 10: 0.0}, cut_dust=0.7, cut=10, apart=5.0, comb=((0.006, 0.060, 0.03, 0.8), (0.012, 0.140, 0.03, 0.8))),
    swallow=dict(close=5.0, shutter=0.03, look={0: 6.0, 10: 0.0}, cut_dust=0.6, cut=8, apart=3.0, comb=((0.010, 0.090, 0.0, 0.6), (0.020, 0.200, 0.0, 0.6))))


def sand(args):
    """The sand of one shot, from a few seconds before it, laid over what Blender has made. --frames: only these; --again: even those that are already there."""
    import pickle

    import OpenEXR

    import maw_sand
    import sand_dust
    import sand_light
    from film_sandworm import larger
    name, t0 = args.shot, time.time()
    folder, size, how = Path(args.folder).resolve() / name, tuple(int(v) for v in args.res.split("x")), SEES[name]
    todo = [f for f in asked(args.frames, S.frames_of(name)) if args.again or not (folder / ("mix_%04d.exr" % f)).exists()]
    if not todo:
        return
    for k, v in how["look"].items():
        sand_dust.LOOK[k] = v
    maw_sand.MUCH.update(json.loads(args.much))
    plain, terrain = maw_ground.Plain(), S.Terrain()
    kept_ = folder / "storm_last.json"
    if kept_.exists() and json.loads(kept_.read_text()) <= min(todo) and not args.fresh:
        storm, f = pickle.loads((folder / "storm_last.pickle").read_bytes()), json.loads(kept_.read_text())
        print("goes on from frame %d" % f, flush=True)
    else:
        storm = maw_sand.Storm(name, plain, terrain, args.grains, args.cell)
        f = round((storm.second - S.SHOTS[name]["start"]) * FPS)
    behind = Behind(folder, name, plain, terrain, args.patient)
    print("ready %.0f s" % (time.time() - t0), flush=True)
    while f <= max(todo):
        t1 = time.time()
        if f in todo:
            told = {}
            seen, sun, sky, far = behind.at(f)
            t2 = time.time()
            sun, sky, far = (larger(q, size) for q in (sun, sky, far))
            drift = (np.array(behind.camera(f + 0.5, seen)["eye"]) - behind.camera(f - 0.5, seen)["eye"]) * FPS
            low = None
            if how.get("feet"):
                low = maw_sand.running(storm.second + 40.0, f, storm.wind)
            whole = storm.area
            if how.get("comb"):
                storm.area = maw_sand.combed(storm, *how["comb"])
            px = sand_light.picture(storm, seen, maw_sand.to_here(seen["ground"]), sun, sky, far, size, shutter=how["shutter"], close=how["close"], cut_dust=how["cut_dust"], cut=how.get("cut", 4), apart=how.get("apart", 0.0), frame=f, drift=drift, told=told, low=low)
            storm.area = whole
            tmp = folder / ("_%04d.exr" % f)
            OpenEXR.File({"compression": OpenEXR.DWAA_COMPRESSION}, {"RGB": np.minimum(px, 60000).astype(np.float16), "far": np.minimum(far, 60000).astype(np.float16)}).write(str(tmp))
            (folder / ("mix_%04d.json" % f)).write_text(json.dumps(seen))
            tmp.rename(folder / ("mix_%04d.exr" % f))
            print("%s %d: %.1f M grains, %.1f M pieces, %d slabs of crust, behind %.0f s, light %s s, %.0f s in all" % (name, f, (storm.vt[: storm.n] > 0).sum() / 1e6, told.get("pieces", 0) / 1e6, storm.blocks.alive.sum(), t2 - t1, told["seconds"],
                                                                                                          time.time() - t0), flush=True)
        t2 = time.time()
        storm.step(1 / FPS)
        f += 1
        if args.tell or f % 24 == 0:
            print("   %.2f s: %.2f M grains, step %.1f s" % (storm.second, (storm.vt[: storm.n] > 0).sum() / 1e6, time.time() - t2), flush=True)
        (folder / "heard.json").write_text(json.dumps(dict(fell=[(t - 100 + maw_sand.BEGINS[name], *q) for t, *q in storm.blocks.fell], rain=storm.rain)))
        if args.keep and f > 0 and f % args.keep == 0:                                                # to go on from here if it is stopped
            (folder / "_storm").write_bytes(pickle.dumps(storm, 5))
            (folder / "_storm").rename(folder / "storm_last.pickle")
            (folder / "storm_last.json").write_text(json.dumps(f))
    print("DONE %.0f s" % (time.time() - t0), flush=True)


def film(args):
    """Tone, hot air, grain, sound: one film, shot after shot; or a picture for each frame of --frames."""
    import OpenEXR
    from PIL import Image

    import film_tone
    folder = Path(args.folder).resolve()
    names = args.shot.split(",") if args.shot else list(S.SHOTS)
    T = film_tone.table(json.loads((folder / names[0] / "look.json").read_text()), folder / "tone.npy")
    reel, n = None, 0
    for name in names:
        for f in asked(args.frames, S.frames_of(name)):
            file = folder / name / ("mix_%04d.exr" % f)
            if args.frames and not file.exists():
                continue
            p = {k: v.pixels for part in OpenEXR.File(str(file)).parts for k, v in part.channels.items()}
            px, far, seen = p["RGB"].astype(np.float32), p["far"].astype(np.float32), json.loads(file.with_suffix(".json").read_text())
            h, w = far.shape
            k, m = seen["lens"] / 36.0 * w, np.array(seen["axes"])
            y, x = np.meshgrid((h / 2 - np.arange(h) - 0.5) / k, (np.arange(w) + 0.5 - w / 2) / k, indexing="ij")
            up = seen["eye"][2] - seen["ground"] + np.minimum(far, 5000) * (x * m[2, 0] + y * m[2, 1] - m[2, 2])
            out = film_tone.print_(film_tone.heat(px, far, np.maximum(up, 0), S.film_second(name, f)), T, n)
            n += 1
            if args.frames:
                Image.fromarray(out).save(folder / name / ("film_%04d.png" % f))
                continue
            reel = reel or film_tone.Reel(args.out, (w, h), FPS)
            reel.add(out)
    if reel:
        print("film", args.out, "%d frames, code" % n, reel.close(args.sound or None), flush=True)


def sound(args):
    import maw_sound
    files = {n: Path(args.folder) / n / "heard.json" for n in S.SHOTS}
    y = maw_sound.track({n: json.loads(f.read_text()) for n, f in files.items() if f.exists()})
    maw_sound.write(args.out, y)
    print("sound %.2f s, loudest %.2f; the shots begin at" % (len(y) / 48000, np.abs(y).max()), [round(S.film_second(n), 2) for n in S.SHOTS], flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("stage", choices=("maw", "sand", "sound", "film"))
    ap.add_argument("--shot", default="")
    ap.add_argument("--frames", default="")
    ap.add_argument("--folder", required=True)
    ap.add_argument("--res", default="1280x720")
    ap.add_argument("--samples", type=int, default=12)
    ap.add_argument("--fine", type=float, default=1.0)
    ap.add_argument("--grains", type=int, default=4_000_000)
    ap.add_argument("--cell", type=float, default=20.0)
    ap.add_argument("--much", default="{}", help="more or less of each kind of sand: maw_sand.MUCH")
    ap.add_argument("--again", action="store_true", help="make again the pictures that are already there")
    ap.add_argument("--fresh", action="store_true", help="do not go on from the sand that was written down")
    ap.add_argument("--keep", type=int, default=0, help="the sand is written down every so many frames, to go on from there")
    ap.add_argument("--patient", type=float, default=0, help="seconds that the sand waits for a frame that Blender has still to make")
    ap.add_argument("--tell", action="store_true")
    ap.add_argument("--sound", default="")
    ap.add_argument("--out", default="")
    args = ap.parse_args()
    {"maw": maw, "sand": sand, "sound": sound, "film": film}[args.stage](args)


if __name__ == "__main__":
    main()
