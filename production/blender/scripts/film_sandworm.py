"""The film of the sandworm: the plain swells, it comes out, the sand rains from its rings, its mouth opens.

    python film_sandworm.py worm --shot near --frames ::2 --res 1600x900 --folder out       the worm and the desert (Cycles), one frame out of two, shot by shot
    python film_sandworm.py sand --folder out                                                the sand in the air, computed grain by grain, over every frame
    python film_sandworm.py film --folder out --out film.mp4                                 tone, hot air, grain, sound, one file

Times and movements: lib/worm_motion. The ground: lib/worm_ground. The sand in the air: lib/sand_burst, its light: lib/sand_light and lib/sand_dust. The frames
that Blender has not made: lib/worm_between. From light to film: lib/film_tone. What is heard: lib/worm_sound.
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

import arrakis_layout as L  # noqa: E402
import worm_ground  # noqa: E402
import worm_motion as K  # noqa: E402
import worm_plan as W  # noqa: E402

FPS = 24
SUN = dict(az=184.0, el=13.0, vis=15000.0)                 # low, on the side of the worm, a little behind it: the sand in the air glows


def polar(bearing, far, up):
    """A place round the hole: degrees to the left of where the worm looks, metres from the middle, metres above the ground."""
    b = math.radians(bearing)
    return far / 10 * math.cos(b), far / 10 * math.sin(b), up


def before(bearing, far, ahead, left):
    """A place in front of somebody who stands at (bearing, far) and looks at the hole, in the desert."""
    b = math.radians(bearing)
    return tuple(float(v) for v in worm_ground.desert(math.cos(b) * (far - ahead) + math.sin(b) * left, math.sin(b) * (far - ahead) - math.cos(b) * left))


# from, to: seconds of the event; two shots may tell the same moment. eye: on the ground, `up` metres above it. at: where it looks, moment by moment
# (units: ahead, left, above the plain). detail: the moment for which the hide is cut. close: metres from the camera where the sand in the air begins
SHOTS = {
    "near": dict(start=0.0, end=5.1, eye=polar(-102, 690, 1.25), lens=21, detail=5.0, close=5.0, step=0.125,
                 at=[(0.0, (0, 0, 7)), (2.6, (0, 0, 8)), (4.0, (0, 0, 15)), (5.1, (0, 0, 21))], people=(before(-102, 690, 46, 12.5),)),
    "crest": dict(start=4.5, end=11.0, eye=polar(-64, 1625, 1.7), lens=19, detail=7.5,
                  at=[(4.5, (0, 0, 46)), (7.0, (2, 0, 58)), (9.0, (6, 0, 68)), (11.0, (12, 0, 82))], people=((-2741.2, 2808.7), (-2743.6, 2807.4), (-2750.4, 2803.4))),
    "under": dict(start=11.0, end=15.8, eye=polar(14, 1300, 1.8), lens=15, detail=14.0,
                  at=[(11.0, (22, 0, 84)), (13.0, (48, 0, 104)), (15.8, (92, 0, 116))]),
    "face": dict(start=15.8, end=19.0, air=True, lens=36, detail=17.5, at=[(15.8, (118, 0, 104)), (17.4, (126, 0, 105)), (19.0, (112, 0, 108))],
                 eye=[(15.8, (268, -46, 78)), (17.2, (254, -36, 82)), (18.2, (216, -16, 92)), (19.0, (138, 0, 108))]),
}
WATCHED = (math.radians(-102), 0.20)                       # the blow is cut finer where the first camera stands


def frames_of(name):
    return range(round(SHOTS[name]["start"] * FPS), round(SHOTS[name]["end"] * FPS))


def blow_at(far):
    """When the blow reaches somebody this far from the hole (seconds; far too late if it never does)."""
    import sand_burst
    return next((k / 50 for k in range(153, 600) if sand_burst.blow(k / 50)[0] > far), 1e3)


def along(path, t):
    """A place that moves: (second, place) one after the other. Or one that does not."""
    from scipy.interpolate import PchipInterpolator
    if not isinstance(path[0], tuple):
        return np.array(path, float)
    k = [q[0] for q in path]
    return PchipInterpolator(k, np.array([q[1] for q in path], float))(np.clip(t, k[0], k[-1]))


def shake(t):
    """The ground trembles: more as it comes near the surface, then less and less. Degrees."""
    much = 0.10 * K.W.smooth(0.8, 3.3, t) * (1 - 0.75 * K.W.smooth(4.5, 9.0, t))
    f = lambda k: sum(math.sin(t * w + p) for w, p in ((37 + k, 1.3 * k), (61 - k, 2.1), (23, 4 * k))) / 2.2
    return much * f(1), 1.4 * much * f(2)


def asked(text, every):
    """Frames, as they are written on the command line. every: all those there are."""
    if not text:
        return list(every)
    if "," in text or ":" not in text:
        return [int(v) for v in text.split(",")]
    a, b, *c = text.split(":")
    every = [int(a or every[0]), int(b or every[-1] + 1) - 1]
    out = list(range(every[0], every[1] + 1, int(c[0]) if c else 1))
    return out + ([every[-1]] if not b and out[-1] != every[-1] else [])                 # the last one is always made: the others are followed from it


def worm(args):
    import bpy
    from mathutils import Vector

    import build_sandworm as S
    import thopter_desert as D
    import wind_fx
    import worm_film as F
    import worm_shader as M
    t0 = time.time()
    shot, folder = SHOTS[args.shot], Path(args.folder).resolve() / args.shot
    folder.mkdir(parents=True, exist_ok=True)
    scene, col = D.open_desert("SANDWORM")
    terrain = wind_fx.Terrain(S.ROOT / "cache" / "erg_hero_height.npy")
    ground = float(terrain.height(*S.HOLE))
    move = lambda v: S.world(v, ground)
    todo = asked(args.frames, frames_of(args.shot))

    def stands(t):
        p = along(shot["eye"], t)
        e = move(p * (1, 1, 1 if shot.get("air") else 0))
        if not shot.get("air"):
            e[2] = float(terrain.height(e[0], e[1])) + p[2]
        return Vector(e)
    e = stands(shot["start"])
    w, h = (int(v) for v in args.res.split("x"))
    eye = along(shot["eye"], shot["start"] + 0.7 * (shot["end"] - shot["start"]))
    eye = np.array([eye[0], eye[1], eye[2] if shot.get("air") else (e[2] - ground) / 10])
    hide, crystal = M.hide(), M.crystal()
    beast = F.Animal(shot["detail"], eye, 36.0 / shot["lens"] / w, hide, crystal, col, move, coarse=args.coarse)
    plain = F.Ground(terrain, col, shot.get("step", 0.25))
    a = Vector(move(along(shot["at"], todo[0] / FPS)))
    cam = D.camera("CAM_Worm", e, a, shot["lens"])
    look = (a - e).normalized()
    people = []
    for i, (x, y) in enumerate(shot.get("people", ())):
        away = (x - S.HOLE[0], y - S.HOLE[1])
        people.append(S.person((x, y, float(terrain.height(x, y))), math.atan2(look.y, look.x), col, (blow_at(math.hypot(*away)), math.atan2(away[1], away[0])), i))
    p, power = D.light(cam, "arrakis", **dict(SUN, **json.loads(args.light)))
    haze = scene.world.node_tree.nodes["Dust Radiance"].outputs[0].default_value[:]
    for m in (hide, crystal):
        D.hazy(m)
        m.node_tree.nodes["Haze Color"].outputs[0].default_value, m.node_tree.nodes["Visibility m"].outputs[0].default_value = haze, p["vis"]
    r, c = scene.render, scene.cycles
    r.resolution_x, r.resolution_y, r.resolution_percentage = w, h, 100
    c.samples, c.transmission_bounces, c.max_bounces = args.samples, 3, 5
    r.use_persistent_data = True
    F.passes(scene, folder)
    sun = bpy.data.objects["SUN_Arrakis"]
    v = scene.view_settings
    (folder / "look.json").write_text(json.dumps(dict(view=v.view_transform, look=v.look, exposure=v.exposure, gamma=v.gamma)))
    (folder / "plan.json").write_text(json.dumps(sorted({*todo, *(int(q.stem[5:]) for q in folder.glob("worm_????.json"))})))          # what the sand can wait for
    print("ready %.0f s" % (time.time() - t0), flush=True)
    for f in todo:
        file = folder / ("worm_%04d.exr" % f)
        if file.exists():
            continue
        t1, t = time.time(), f / FPS
        beast.pose(t)
        plain.pose(t)
        for who in people:
            who.pose(t)
        F.camera_at(cam, stands(t), Vector(move(along(shot["at"], t))), shot["lens"], shake(t))
        scene.frame_set(f)
        bpy.context.view_layer.update()
        t2 = time.time()
        F.render(scene, file)
        m = cam.matrix_world
        (folder / ("worm_%04d.json" % f)).write_text(json.dumps(dict(eye=list(m.translation), axes=[list(q) for q in m.to_3x3()], lens=shot["lens"], ground=ground, haze=list(haze)[:3], vis=p["vis"],
                                                                     to_sun=list(sun.matrix_world.to_3x3() @ Vector((0, 0, 1))), power=sun.data.energy, colour=list(sun.data.color))))
        print("frame %d: %.0f s to move, %.0f s to render" % (f, t2 - t1, time.time() - t2), flush=True)
    print("DONE %.0f s" % (time.time() - t0), flush=True)


def picture_of(file):
    """What Blender made of a frame: the sun alone, everything else, how far."""
    import OpenEXR
    from scipy import ndimage
    p = {k: v.pixels for part in OpenEXR.File(str(file)).parts for k, v in part.channels.items()}
    every, sun, far = (next(v for k, v in p.items() if k.startswith(n)) for n in ("all", "sun", "far"))
    sun = np.minimum(sun[..., :3], every[..., :3])
    rest = (every[..., :3] - sun).astype(np.float32)
    g = sun[..., 1]                                                                         # both were cleaned apart: along the edge of a shadow the rest keeps a thread of sun
    edge = ndimage.maximum_filter(g, 3) - ndimage.minimum_filter(g, 3) > 0.35 * ndimage.maximum_filter(g, 3) + 1e-4
    edge = ndimage.binary_dilation(edge, iterations=1)
    rest = np.where(edge[..., None], ndimage.median_filter(rest, (7, 7, 1)), rest)
    return sun.astype(np.float32), rest, np.asarray(far, np.float32).reshape(far.shape[:2])


def to_worm(ground):
    """From the desert to the worm's own axes, in metres."""
    c, s = math.cos(math.radians(W.HEADING)), math.sin(math.radians(W.HEADING))
    o = np.array([*L.ARENA["center"], ground])

    def turn(v, vector=False):
        v = np.asarray(v, float) - (0 if vector else o)
        return np.stack([v[..., 0] * c + v[..., 1] * s, -v[..., 0] * s + v[..., 1] * c, v[..., 2]], -1)
    return turn


def camera(name, f, seen):
    """The camera of a frame that Blender has not made; `seen`: one of the same shot."""
    import worm_between
    t, shot = f / FPS, SHOTS[name]
    at = lambda v: np.array([*worm_ground.desert(v[0] * W.SCALE, v[1] * W.SCALE), seen["ground"] + v[2] * W.SCALE])
    eye = at(along(shot["eye"], t)) if shot.get("air") else np.array(seen["eye"])
    return dict(seen, eye=[float(v) for v in eye], axes=worm_between.look(eye, at(along(shot["at"], t)), shake(t)).tolist())


def around(folder, f, patient):
    """The frames that Blender makes for this shot just before and just after f (the same one twice if it makes f itself). patient: seconds to wait for them."""
    t0, plan = time.time(), folder / "plan.json"
    ready = lambda q: (folder / ("worm_%04d.json" % q)).exists()
    while True:
        made = json.loads(plan.read_text()) if plan.exists() else [int(q.stem[5:]) for q in folder.glob("worm_????.json")]
        a, b = max((q for q in made if q <= f), default=None), min((q for q in made if q >= f), default=None)
        a, b = b if a is None else a, a if b is None else b
        if a is not None and ready(a) and ready(b):
            return a, b
        if time.time() - t0 > patient:
            raise SystemExit("Blender has not made what frame %d of %s needs" % (f, folder.name))
        time.sleep(4)


def solid(folder, name, f, plain, patient=0):
    """What is behind the sand at this frame: as Blender made it, or followed from the frames before and after. Last: the lips and what is behind them, apart,
    if their edge is soft (worm_between.blurred)."""
    import worm_between
    a, b = around(folder, f, patient)
    get = lambda q: (json.loads((folder / ("worm_%04d.json" % q)).read_text()), picture_of(folder / ("worm_%04d.exr" % q)))
    seen, p = get(a)
    if a != b or a != f:
        sb, pb = get(b) if b != a else (seen, p)
        there = camera(name, f, seen)
        px, far = worm_between.between((np.dstack(p[:2]), p[2], seen), (np.dstack(pb[:2]), pb[2], sb), there, to_worm(seen["ground"]), a / FPS, b / FPS, f / FPS, plain)
        seen, p = there, (px[..., :3], px[..., 3:], far)
    if SHOTS[name].get("air"):                                                              # this camera flies: what it sees leaves a trail
        turn = to_worm(seen["ground"])
        mouth = np.linalg.norm(turn(np.array(seen["eye"])) - np.array(along(SHOTS[name]["at"], f / FPS)) * W.SCALE)
        px, soft = worm_between.blurred(np.dstack(p[:2]), p[2], seen, camera(name, f - 0.25, seen), camera(name, f + 0.25, seen), turn, f / FPS, 0.5 / FPS, plain, mouth)
        return seen, px[..., :3], px[..., 3:], p[2], soft
    return (seen, *p, None)


def larger(px, size):
    """The same picture with more pixels. Distances stay sharp: each new pixel belongs to what is in front or to what is behind, never to something between them."""
    from PIL import Image
    if px.shape[1::-1] == tuple(size):
        return px
    h, w = px.shape[:2]
    y, x = np.clip((np.arange(size[1]) + 0.5) * h / size[1] - 0.5, 0, h - 1.001), np.clip((np.arange(size[0]) + 0.5) * w / size[0] - 0.5, 0, w - 1.001)
    i, j = y.astype(int), x.astype(int)

    def around(q):
        four = q[i][:, j], q[i][:, j + 1], q[i + 1][:, j], q[i + 1][:, j + 1]
        return (*four, np.minimum(np.minimum(four[0], four[1]), np.minimum(four[2], four[3])), np.maximum(np.maximum(four[0], four[1]), np.maximum(four[2], four[3])))
    if px.ndim == 3:
        from worm_between import WHITE, light, shown
        out = []
        for q in np.moveaxis(px.astype(np.float32), -1, 0):
            lo, hi = around(q)[4:]
            out.append(np.clip(light(np.asarray(Image.fromarray(shown(q)).resize(size, Image.LANCZOS))), 0.85 * lo, np.maximum(hi, np.minimum(1.15 * hi, WHITE))))
        return np.dstack(out)
    g, k = (y - i)[:, None], (x - j)[None]
    a, b, c, d, lo, hi = around(1 / np.maximum(px, 0.1))
    v = (a * (1 - k) + b * k) * (1 - g) + (c * (1 - k) + d * k) * g
    return (1 / np.where(hi > 1.05 * lo, np.where(v > 0.5 * (lo + hi), hi, lo), v)).astype(np.float32)


def sand(args):
    """The sand from the first moment on, laid over what Blender has made, in every shot that sees this moment. --frames: only these."""
    import pickle

    import OpenEXR

    import sand_burst
    import sand_light
    folder, t0 = Path(args.folder).resolve(), time.time()
    size, names = tuple(int(v) for v in args.res.split("x")), args.shot.split(",") if args.shot else list(SHOTS)
    todo = {}
    for name in names:
        (folder / name).mkdir(parents=True, exist_ok=True)
        for f in asked(args.frames, frames_of(name)):
            if f in frames_of(name) and not (folder / name / ("mix_%04d.exr" % f)).exists():
                todo.setdefault(f, []).append(name)
    if not todo:
        return
    kept = [k for k in sorted(folder.glob("burst_????.pickle")) if int(k.stem[6:]) <= min(todo)]
    if kept:
        burst, f = pickle.loads(kept[-1].read_bytes()), int(kept[-1].stem[6:])
        print("goes on from frame %d" % f, flush=True)
    else:
        burst, f = sand_burst.Burst(args.grains, args.cell, watched=WATCHED), 0
    while f <= max(todo):
        for name in todo.get(f, ()):
            told = {}
            seen, sun, sky, far, soft = solid(folder / name, name, f, burst.plain, args.patient)
            far = larger(far, size)
            soft = soft and [larger(q, size) for q in soft]
            drift = (np.array(camera(name, f + 0.5, seen)["eye"]) - camera(name, f - 0.5, seen)["eye"]) * FPS if SHOTS[name].get("air") else (0, 0, 0)
            px = sand_light.picture(burst, seen, to_worm(seen["ground"]), larger(sun, size), larger(sky, size), far, size, close=SHOTS[name].get("close", 25.0), frame=f, drift=drift, told=told, soft=soft)
            tmp = folder / name / ("_%04d.exr" % f)
            OpenEXR.File({"compression": OpenEXR.ZIP_COMPRESSION}, {"RGB": np.minimum(px, 60000).astype(np.float16), "far": np.minimum(far, 60000).astype(np.float16)}).write(str(tmp))
            (folder / name / ("mix_%04d.json" % f)).write_text(json.dumps(seen))
            tmp.rename(folder / name / ("mix_%04d.exr" % f))
            print("%s %d: %.1f M grains, %.1f M pieces, %d blocks, %s s, %.0f s in all" % (name, f, burst.n / 1e6, told.get("pieces", 0) / 1e6, burst.blocks.alive.sum(), told["seconds"], time.time() - t0), flush=True)
        burst.step(1 / FPS)
        f += 1
        (folder / "heard.json").write_text(json.dumps(dict(fell=burst.blocks.fell, rain=burst.rain)))                    # what falls is heard: lib/worm_sound
        if args.keep and f % args.keep == 0:                                                # to go on from here if it is stopped
            (folder / "_burst").write_bytes(pickle.dumps(burst, 5))
            for old in folder.glob("burst_????.pickle"):
                old.unlink()
            (folder / "_burst").rename(folder / ("burst_%04d.pickle" % f))
    print("DONE %.0f s" % (time.time() - t0), flush=True)


def heard(folder, names):
    """The sound of these shots, one after the other: what the simulation has told, and where it is for the camera."""
    import worm_sound
    seen = {}

    def side(x, y, z, second):
        f = min(max(round(second * FPS), frames_of(names[0])[0]), frames_of(names[-1])[-1])         # what still falls in the dark: from where the last picture was taken
        name = next((n for n in names if n != "near" and f in frames_of(n)), names[0])
        if (name, f) not in seen:
            s = json.loads((folder / name / ("mix_%04d.json" % f)).read_text())
            turn = to_worm(s["ground"])
            seen[name, f] = turn(np.array(s["eye"])), turn(np.array(s["axes"])[:, 0], True), turn(np.array(s["axes"])[:, 2], True)
        eye, right, back = seen[name, f]
        p = np.array([x, y, z]) - eye
        return 1.6 * math.atan2(p @ right, -(p @ back))
    told = folder / "heard.json"
    return worm_sound.track([(n, frames_of(n)[0], frames_of(n)[-1]) for n in names], json.loads(told.read_text()) if told.exists() else None, side)


def film(args):
    """Tone, hot air, grain, sound: one film, shot after shot; or a picture for each frame of --frames."""
    import OpenEXR
    from PIL import Image

    import film_tone
    import worm_sound
    folder = Path(args.folder).resolve()
    names = args.shot.split(",") if args.shot else list(SHOTS)
    T = film_tone.table(json.loads((folder / names[0] / "look.json").read_text()), folder / "tone.npy")
    reel, n, tape = None, 0, folder / "sound.wav"
    if not args.frames:
        worm_sound.write(tape, heard(folder, names))
    for name in names:
        for f in asked(args.frames, frames_of(name)):
            file = folder / name / ("mix_%04d.exr" % f)
            if args.frames and not file.exists():
                continue
            p = {k: v.pixels for part in OpenEXR.File(str(file)).parts for k, v in part.channels.items()}
            px, far, seen = p["RGB"].astype(np.float32), p["far"].astype(np.float32), json.loads(file.with_suffix(".json").read_text())
            h, w = far.shape
            k, M = seen["lens"] / 36.0 * w, np.array(seen["axes"])
            y, x = np.meshgrid((h / 2 - np.arange(h) - 0.5) / k, (np.arange(w) + 0.5 - w / 2) / k, indexing="ij")
            up = seen["eye"][2] - seen["ground"] + np.minimum(far, 5000) * (x * M[2, 0] + y * M[2, 1] - M[2, 2])
            out = film_tone.print_(film_tone.heat(px, far, up, f / FPS), T, n)
            n += 1
            if args.frames:
                Image.fromarray(out).save(folder / name / ("film_%04d.png" % f))
                continue
            reel = reel or film_tone.Reel(args.out, (w, h), FPS)
            reel.add(out)
    if reel:
        for _ in range(round(worm_sound.AFTER * FPS)):                                      # the dark, while the sound dies away
            reel.add(np.zeros_like(out))
        print("film", args.out, "%d frames, code" % n, reel.close(tape), flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("stage", choices=("worm", "sand", "film"))
    ap.add_argument("--folder", required=True, help="one folder in it for each shot")
    ap.add_argument("--shot", help="which one (sand, film: several with commas, all of them when left out)")
    ap.add_argument("--frames", help="a:b, a:b:step, ::step, or one by one with commas; all of them when left out")
    ap.add_argument("--res", default="1920x1080")
    ap.add_argument("--samples", type=int, default=8)
    ap.add_argument("--coarse", type=float, default=0.14)
    ap.add_argument("--light", default="{}")
    ap.add_argument("--grains", type=int, default=7_000_000)
    ap.add_argument("--cell", type=float, default=16.0)
    ap.add_argument("--keep", type=int, default=48, help="the sand is written down every so many frames, to go on from there")
    ap.add_argument("--patient", type=float, default=0, help="seconds that the sand waits for a frame that Blender has still to make")
    ap.add_argument("--out", default="sandworm.mp4")
    globals()[(args := ap.parse_args()).stage](args)


if __name__ == "__main__":
    main()
