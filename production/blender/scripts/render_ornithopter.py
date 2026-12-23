"""Pictures and films of the ornithopter in the desert.

    python production/blender/scripts/render_ornithopter.py rest_dune wind_back      # names of SHOTS; none: the list
    options: --size 1920x1080  --samples 32  --threads 4  --time 4.5  --out FOLDER  --rebuild

    python production/blender/scripts/render_ornithopter.py hover --film still --size 1920x1080 --samples 12
    python production/blender/scripts/render_ornithopter.py hover --film air --size 1280x720 --samples 3
    python production/blender/scripts/render_ornithopter.py hover --film develop --size 1280x720      # option: --frames 0:100
    python production/blender/scripts/render_ornithopter.py hover --film video
    python production/blender/scripts/render_ornithopter.py hover --film poster --size 1920x1080 --samples 6     # one picture, from the same stills

    python production/blender/scripts/render_ornithopter.py takeoff --film still     # then craft, air, develop, video
    options: --cut eyes (one shot of the film: see VIEWS)  --draft (in a folder of its own)

    python production/blender/scripts/render_ornithopter.py rest_eye --lights       # the same view under five lights, on one sheet

At rest: wings folded, feet sunk in the sand, sand lying on it. wind_*: the same, with the wind blowing the sand over it.
hover: wings beating, legs up, the sand below thrown outwards. takeoff: the craft wakes part by part, then leaves; its moments are
in lib/startup.py, and --time chooses one for a single picture (seconds).
The scene is heavy (the ground is worked grain by grain around the feet), so it is rebuilt when needed and kept in cache/.
"""
from __future__ import annotations

import argparse
import sys
import time
from functools import lru_cache
from pathlib import Path

import bpy
import numpy as np
from mathutils import Quaternion, Vector

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]
import build_ornithopter as B  # noqa: E402
import flight as F  # noqa: E402
import image_out  # noqa: E402
import plates  # noqa: E402
import render_previews as RP  # noqa: E402
import rig as R  # noqa: E402
import startup as S  # noqa: E402
import thopter_desert as D  # noqa: E402
import thopter_plan as P  # noqa: E402
import thopter_shader as TS  # noqa: E402
import thopter_wind as TW  # noqa: E402
import wind_fx as X  # noqa: E402
from bl_nodes import set_modifier_inputs  # noqa: E402

CACHE = RP.ROOT / "cache"
REVIEWS = RP.ROOT / "renders" / "reviews"
CALM = dict(name="arrakis", az=92, el=13, exposure=-0.45)                 # almost behind it: a black hull whose edges catch the sun
STORM = dict(name="arrakis", az=72, el=10, exposure=-0.65, vis=1100)

# eye, at: metres in the axes of the craft as it stands: x to its left, y backwards, z up from its middle (the ground is at -2.75)
# coat: how much dust lies on the metal (0..1, else COAT); lamps: what is lit while it stands (see rig.LIT)
COAT = 0.25
AWAKE = dict(eyes_L=1.0, eyes_R=1.0)
SHOTS = {
    "rest_dune": dict(eye=(9.8, -17.0, -1.7), at=(0.6, -2.4, 0.35), lens=30, light=CALM, lamps=AWAKE),
    "rest_eye": dict(eye=(2.6, -15.0, -1.9), at=(0.15, -6.0, 0.15), lens=30, light=CALM, lamps=AWAKE),
    "rest_back": dict(eye=(10.6, -14.2, 6.2), at=(0.35, -1.1, -0.5), lens=29, light=CALM),
    "wind_back": dict(eye=(13.4, -15.6, 4.9), at=(0.45, -0.7, -0.3), lens=30, light=STORM, wind=14.0, veil=1.9, ground=1.0),
    "wind_ground": dict(eye=(15.0, -14.0, -2.0), at=(0.2, -0.2, 0.1), lens=30, light=STORM | dict(az=80, el=11, exposure=-0.55), wind=14.0, veil=2.6, ground=1.0),
    "takeoff": dict(light=CALM | dict(vis=6000), seconds=S.END, dust=1.9),
    "hover": dict(eye=(23.2, -16.5, -1.3), at=(0.4, -0.4, 2.9), lens=36, light=CALM | dict(vis=6000), flight="Hover", height=3.4, dust=1.6, frame=102),
}
# The film of the take-off, shot by shot. push: enlargement at the beginning and at the end; opens: focal length at the end.
VIEWS = {"eyes": dict(eye=(1.25, -15.6, -1.75), at=(0.05, -7.2, -0.12), lens=50, push=(1.0, 1.08)),
         "wings": dict(eye=(0.0, -20.0, -2.2), at=(0.0, -4.0, 0.95), lens=27, push=(1.0, 1.07)),
         "jets": dict(eye=(7.4, 11.0, 1.0), at=(1.75, 4.9, 0.55), lens=42, push=(1.0, 1.07)),
         "away": dict(eye=(13.2, -25.45, -0.95), at=(0.0, 0.0, 1.0), lens=33, opens=25)}
SHUTTER = 0.60                                                           # part of a frame during which the film sees: the wings are a blur
# loop: 72 images of sand in the air make a loop of 56, the last 16 melt into the first; frames: length of the film
# light: what quick_dust() leaves out, mostly the light that has met two grains. Complete renders of the sand in the air are brighter by this much
# (red, green, blue), the same at every moment: a thick bank, then thin streams.
BANK, STREAM = (1.34, 1.25, 1.165), (1.11, 1.09, 1.075)
FILMS = {"wind_back": dict(frames=224, loop=56, push=(1.0, 1.10), centre=(0.10, 0.05), light=STREAM),
         "wind_ground": dict(frames=224, loop=56, push=(1.0, 1.10), centre=(-0.12, 0.0), light=STREAM),
         "hover": dict(frames=224, loop=56, push=(1.0, 1.12), centre=(0.0, 0.05), light=BANK),
         "takeoff": dict(frames=round(S.END * F.FPS), light=BANK)}
MELT = 16
SHADES = 5


def rest_scene(rebuild=False):
    """The craft parked in its place, with its sand. Returns the grids the wind needs."""
    blend, grids = CACHE / "ornithopter_rest.blend", CACHE / "ornithopter_rest.npz"
    if blend.exists() and grids.exists() and not rebuild:
        bpy.ops.wm.open_mainfile(filepath=str(blend))
        return dict(np.load(grids))
    scene, col = D.open_desert()
    G, x0, y0 = D.ground(cache=CACHE / "ornithopter_ground.npy")
    rig, obs = B.assemble(TS.materials("military"), col)
    R.pose(rig, F.parked())
    D.stand(rig, G, x0, y0, D.CELL)
    _, _, g = D.bury(col, obs, G, x0, y0)
    np.savez(grids, hx=x0, hy=y0, **g)
    bpy.ops.wm.save_as_mainfile(filepath=str(blend), compress=False)
    return dict(np.load(grids))


def flight_scene(rebuild=False):
    """The craft alone above untouched sand, some dust on it."""
    blend = CACHE / "ornithopter_flight.blend"
    if blend.exists() and not rebuild:
        bpy.ops.wm.open_mainfile(filepath=str(blend))
        return
    scene, col = D.open_desert()
    B.assemble(TS.materials("military"), col)
    bpy.ops.wm.save_as_mainfile(filepath=str(blend), compress=False)


def fast(shutter=SHUTTER, steps=3):
    """The wings beat several times while a few pictures go by: 2^steps parts of their way are seen at once."""
    sc = bpy.context.scene
    sc.render.use_motion_blur, sc.render.motion_blur_shutter = True, shutter
    for o in bpy.data.collections["ORNITHOPTER"].all_objects:
        if o.name.split("_")[0] in ("wing", "palm", "knuckle", "arm", "crank", "rod"):
            o.cycles.use_motion_blur = o.cycles.use_deform_motion = True
            o.cycles.motion_steps = steps


def fly(shot, first=0, last=0, each=9):
    """In the air above its place: the beat recorded `each` times per frame, one more frame on each side for the motion blur."""
    rig = bpy.data.objects["RIG_Ornithopter"]
    rig.location = (*D.PLACE, ground_level() - D.SOLES + shot["height"])
    rig.rotation_euler = (0, 0, np.radians(D.YAW))
    rig.animation_data_clear()
    m = F.MODES[shot["flight"]]
    lit = dict(eyes=1.0, nav=1.0, beam=1.0, jet=0.66)
    for i in range((first - 1) * each, (last + 1) * each + 1):
        R.pose(rig, F.beat(shot["flight"], (i / each % m["frames"]) * m["beats"] / m["frames"], legs=1.0) | lit, key=i / each, only="beat" if i % each else None)
    fast(shot.get("shutter", SHUTTER))


def from_the_craft(p):
    """A point in the axes of the craft as it stands: metres east and north of its place, and above its ground."""
    a = np.radians(D.YAW)
    return (p[0] * np.cos(a) - p[1] * np.sin(a), p[0] * np.sin(a) + p[1] * np.cos(a), p[2] - P.GROUND)


def framing(view):
    """The camera of one shot of the take-off, as SHOTS writes it."""
    v = VIEWS[view]
    return dict(name=f"takeoff_{view}", eye=v["eye"], at=v["at"], lens=v["lens"])


@lru_cache(maxsize=1)
def in_the_air():
    """How much sand is in the air at each image of the take-off (0..1): it rises with the wind of the wings, and falls back slowly when
    the craft is gone."""
    out, d = [], 0.0
    for f in range(FILMS["takeoff"]["frames"] + 2):
        ahead, left, up, _ = S.place(f / F.FPS)
        blown = float(S.rate(f / F.FPS - 0.25) / S.HOVER) ** 2 / (1 + (up / 6.0) ** 2 + (ahead ** 2 + left ** 2) / 14.0 ** 2)
        d += (blown - d) * (1 - np.exp(-1 / F.FPS / (0.30 if blown > d else 1.8)))
        out.append(d if d > 0.004 else 0.0)
    return np.array(out)


def dust_of(shot, f):
    """The bank of dust at image f of the take-off: how thick it is, how far it has gone (metres)."""
    d = in_the_air()
    return dict(Extinction=shot["dust"] * float(d[f]), Reaches=2.0 + 13.0 * 0.55 * max(f - int(np.argmax(d > 0)), 0) / F.FPS)


def depart(shot, view, first, last, cam=None):
    """The craft wakes and leaves, recorded from the image `first` to the image `last`, one more on each side for the motion blur: its
    skeleton, its lamps, its way, and the camera of the last shot (cam; the one of the scene unless told otherwise), which stays where it
    is and turns to follow it, up to a point: the craft leaves the picture over our heads."""
    rig, cam = bpy.data.objects["RIG_Ornithopter"], cam or bpy.context.scene.camera
    G, x0, y0 = D.ground(cache=CACHE / "ornithopter_ground.npy")
    rig.animation_data_clear()
    rig.rotation_mode = "QUATERNION"
    R.pose(rig, F.parked())
    D.stand(rig, G, x0, y0, D.CELL)
    here, stood = rig.matrix_world.translation.copy(), rig.matrix_world.to_quaternion()
    flat = lambda v: Vector((v.x, v.y, 0)).normalized()
    ahead, left = flat(stood @ Vector((0, -1, 0))), flat(stood @ Vector((1, 0, 0)))

    def there(f):
        x, y, z, turn = S.place(f / F.FPS)
        return here + ahead * x + left * y + Vector((0, 0, z)), Quaternion((0, 0, 1), np.radians(turn)) @ stood
    for f in S.moments(first - 1, last + 1):
        whole = abs(f - round(f)) < 1e-6
        R.pose(rig, S.state(f / F.FPS), key=f, only=None if whole else "beat")
        if whole:
            rig.location, rig.rotation_quaternion = there(f)
            for path in ("location", "rotation_quaternion"):
                rig.keyframe_insert(path, frame=f)
    fast(steps=3 if view == "away" else 1)                               # before the last shot nothing beats yet
    if view != "away":
        return
    v, eye = VIEWS[view], np.array(cam.location)
    cam.rotation_mode = "QUATERNION"
    _, start, end = S.cut_of(round(S.CUTS[view] * F.FPS))
    late, seen, soft, over = 1 - np.exp(-1 / (0.16 * F.FPS)), None, None, False
    side = lift = 0.0
    for f in range(start - 1, min(last + 1, end) + 1):
        d = np.array(there(f)[0]) + (0, 0, v["at"][2]) - eye
        flat_ = float(np.hypot(*d[:2]))
        up = np.radians(15.0) * np.tanh(np.arctan2(d[2], flat_) / np.radians(15.0))
        over = over or flat_ < 11.0                                      # it is upon us: the camera looks up and lets it go
        side, lift = (side, max(lift, up)) if over else (np.arctan2(d[0], d[1]), up)
        seen = np.array([side, lift]) if seen is None else seen + (np.array([side, lift]) - seen) * late
        soft = seen if soft is None else soft + (seen - soft) * late
        q = Vector((np.sin(soft[0]) * np.cos(soft[1]), np.cos(soft[0]) * np.cos(soft[1]), np.sin(soft[1]))).to_track_quat("-Z", "Y")
        q.make_compatible(cam.rotation_quaternion)
        cam.rotation_quaternion = q
        cam.data.lens = v["lens"] + (v["opens"] - v["lens"]) * float(S.step(f / F.FPS, S.LIFT + 0.4, S.DASH + 1.7))
        cam.keyframe_insert("rotation_quaternion", frame=f)
        cam.data.keyframe_insert("lens", frame=f)


def ground_level():
    ter = X.Terrain(CACHE / "erg_hero_height.npy")
    return float(ter.height(np.array([D.PLACE[0]]), np.array([D.PLACE[1]]))[0])


def origin():
    o = bpy.data.objects.get("Sand_Ground")
    return tuple(o.location) if o else (*D.PLACE, ground_level())


def raise_dust(shot, seconds, coarse=1.0):
    """What the beating wings throw out, `seconds` after the first frame of the clock."""
    q = 0.085 * coarse
    TW.veil("FX_Sand_Outward", TW.outward(X.Terrain(CACHE / "erg_hero_height.npy"), D.PLACE, D.YAW), origin(), 13.0, seconds, shot["dust"], (q, q, 0.6 * q), beats=0.0)


def blow(g, shot, seconds, coarse=1.0):
    """Sand over the craft and over the ground, `seconds` after the wind began."""
    o = origin()
    H, hx, hy = g["H"], float(g["hx"]), float(g["hy"])
    ter = X.Terrain(CACHE / "erg_hero_height.npy")
    w, q = shot["wind"], coarse
    TW.veil("FX_Sand_Over_Craft", TW.over_the_craft(g, H, hx, hy, D.CELL), o, w, seconds, shot["veil"], (0.15 * q, 0.028 * q, 0.025 * q))
    TW.veil("FX_Sand_Over_Ground", TW.over_the_ground(H, hx, hy, D.CELL, ter, D.PLACE), o, w, seconds, shot["ground"], (0.25 * q, 0.07 * q, 0.04 * q))
    TW.snakes(H, hx, hy, D.CELL, ter, D.PLACE, w, seconds, RP.sun_direction())


def set_up(shot, size, samples, threads, detail=1.0):
    sc = bpy.context.scene
    o = np.array(origin())
    r, c = sc.render, sc.cycles
    r.resolution_x, r.resolution_y, r.resolution_percentage = *size, 100
    r.threads_mode, r.threads = ("FIXED", threads) if threads else ("AUTO", 0)
    c.samples, c.max_bounces, c.transparent_max_bounces, c.glossy_bounces, c.volume_bounces = samples, 6, 24, 3, 2
    c.sample_clamp_direct = 45.0                                       # one grain in a thousand is a mirror: no lone stars in the sand, the metal keeps its light
    cam = D.camera("CAM_" + shot["name"], tuple(o + from_the_craft(shot["eye"])), tuple(o + from_the_craft(shot["at"])), shot["lens"], shot.get("stop"))
    D.light(cam, detail=detail, **shot["light"])
    return cam


def look(shot):
    """Dust on the metal, and what is lit while the craft stands."""
    bpy.context.scene["thopter_dust"] = shot.get("coat", COAT)
    rig = bpy.data.objects["RIG_Ornithopter"]
    for k, v in shot.get("lamps", {}).items():
        rig.pose.bones["body"][k] = v
    rig.update_tag()


def stage(name, size, samples, threads, rebuild=False, detail=1.0, view=None):
    """Scene, camera and light of a shot. Returns the shot and the grids of its sand."""
    shot = SHOTS[name] | dict(name=name)
    if view:
        shot |= framing(view)
    g = flight_scene(rebuild) if {"flight", "seconds"} & shot.keys() else rest_scene(rebuild)
    set_up(shot, size, samples, threads, detail)
    look(shot)
    return shot, g


def picture(name, size=(1920, 1080), samples=32, threads=0, seconds=4.5, out=REVIEWS, rebuild=False):
    t0 = time.time()
    view = S.cut_of(round(seconds * F.FPS))[0] if name == "takeoff" else None
    shot, g = stage(name, size, samples, threads, rebuild, detail=1.35 if size[0] > 1300 else 1.0, view=view)      # grains smaller than that ask for more than 16 GB
    coarse = 1.4
    sc = bpy.context.scene
    if "wind" in shot:
        blow(g, shot, seconds, coarse)
    if "seconds" in shot:
        k = round(seconds * F.FPS)
        depart(shot, view, k, k)
        if in_the_air()[k] > 0:
            raise_dust(shot, 3.0, coarse)
            set_modifier_inputs(bpy.data.objects["FX_Sand_Outward"].modifiers["Sand Veil"], **dust_of(shot, k))
        sc.frame_set(k)
    if "flight" in shot:
        k = shot.get("frame", round(seconds * F.FPS))
        fly(shot, k, k)
        raise_dust(shot, 3.0, coarse)
        sc.frame_set(k)
    image_out.use_16bit_png(sc)
    f = Path(out) / f"ornithopter_{name}.png"
    sc.render.filepath = str(f)
    bpy.ops.render.render(write_still=True)
    image_out.dither_to_8bit(f)
    print(f"{f.name}: {time.time() - t0:.0f} s", flush=True)


LIGHTS = {"neutral": ("neutral", {}), "hard": ("hard noon", dict(az=150.0, el=58.0)), "warm": ("warm evening", dict(az=150.0, el=8.0)),
          "backlight": ("against the sun", dict(az=52.0, el=9.0)), "arrakis": ("on Arrakis, morning", {k: v for k, v in CALM.items() if k != "name"})}


def five_lights(name, size, samples, threads, out, only=None):
    """The same view under the five lights of the project."""
    from PIL import Image, ImageDraw, ImageFont
    t0 = time.time()
    shot, _ = stage(name, size, samples, threads, detail=1.6)
    sc = bpy.context.scene
    image_out.use_16bit_png(sc)
    files = {}
    for k, (label, changes) in LIGHTS.items():
        files[k] = CACHE / f"ornithopter_{name}_{k}.png"
        if only and k not in only:
            continue
        D.light(sc.camera, name=k, detail=1.6, **changes)
        sc.render.filepath = str(files[k])
        bpy.ops.render.render(write_still=True)
        image_out.dither_to_8bit(files[k])
        print(f"{k}: {time.time() - t0:.0f} s", flush=True)
    if not all(f.exists() for f in files.values()):
        return
    w, h, g = *size, size[0] // 80
    face = ImageFont.truetype(str(RP.ROOT / "assets" / "fonts" / "IbarraRealNova-Bold-latin.ttf"), h // 18)
    page = Image.new("RGB", (2 * w + 3 * g, 3 * h + 4 * g), (24, 19, 15))
    for i, (k, (label, _)) in enumerate(LIGHTS.items()):
        x, y = g + (i % 2) * (w + g), g + (i // 2) * (h + g)
        im = Image.open(files[k]).convert("RGB")
        page.paste(im, (x, y))
        ImageDraw.Draw(page).text((x + h // 24, y + h - h // 12), label, font=face, fill=(244, 234, 216), stroke_width=1, stroke_fill=(60, 42, 28))
    page.save(Path(out) / "ornithopter_lights.png", optimize=True)


def beyond(o, radius):
    """Is all of this piece of ground further from the craft than this?"""
    box = np.array([o.matrix_world @ Vector(c) for c in o.bound_box])[:, :2]
    lo, hi, here = box.min(0), box.max(0), np.array(D.PLACE)
    return np.linalg.norm(np.maximum(np.maximum(lo - here, here - hi), 0.0)) > radius or hi[0] - lo[0] > 4000.0


def without_far_dunes():
    """Behind the sand in the air they would only be a mask: an empty sky masks as well."""
    for o in bpy.context.scene.objects:
        if o.name.startswith("Erg_") and beyond(o, 300.0):
            o.hide_render = o.hide_viewport = True


def quick_dust(c, step_rate):
    """Fixed steps through the sand in the air: less noise than free flights. No stray sparks. Some light is missing: see FILMS."""
    c.max_bounces, c.volume_bounces, c.volume_biased, c.volume_step_rate = 3, 1, True, step_rate
    c.sample_clamp_indirect, c.sample_clamp_direct = 3.0, 30.0


def film(name, step, size, samples, threads, frames=None, rebuild=False):
    """One step of a film (see lib/plates.py). In flight the beat is a loop: one still picture per phase."""
    t0 = time.time()
    folder, d = CACHE / "films" / name, FILMS[name]
    if step == "poster":                                               # one moment of the film in full size
        folder, frames = folder / "poster", frames or (SHOTS[name].get("frame", 30) % d["loop"],) * 2
        frames = (frames[0], frames[0] + 1)
    a, b = frames or (0, d["frames"] if step == "develop" else d["loop"] + MELT)
    n = F.MODES[SHOTS[name]["flight"]]["frames"] if "flight" in SHOTS[name] else 0
    if step == "develop":
        plates.develop(folder, range(a, b), size, d["push"], d["centre"], (lambda f: f"still_{f % n}") if n else None, total=d["frames"], loop=d["loop"], fade=MELT, light=d["light"])
        return
    if step == "video":
        plates.video(folder, folder / f"ornithopter_{name}.mp4", last=d["frames"])
        return
    shot, g = stage(name, size, samples, threads, rebuild, detail=(1.5 if n else 1.2) * size[0] / 1280 if step == "still" else None)
    sc = bpy.context.scene
    if n:
        fly(shot, 0, max(b, n))
    if step == "still":
        if n:
            raise_dust(shot, 3.0, 2.4)                                                              # not seen here, but it shades the sand, always in the same way
        for k in range(*(frames or (0, n))) if n else (None,):
            if n:
                sc.frame_set(k)
                set_modifier_inputs(bpy.data.objects["FX_Sand_Outward"].modifiers["Sand Veil"], **{"Time Offset": 3.0 - k / F.FPS})
            which = f"still_{k}" if n else "still"
            plates.still(folder, which, shade=bool(n))
            print(f"{name} {which}: {time.time() - t0:.0f} s", flush=True)
    else:
        quick_dust(sc.cycles, 6.0 if n else 4.0)
        raise_dust(shot, 3.0, 2.0) if n else blow(g, shot, 3.0, 1.7)
        without_far_dunes()
        plates.air(folder, a, b - 1)
        if step == "poster":
            plates.develop(folder, [a], size, None, still_of=lambda f: f"../still_{f % n}" if n else "../still", out="poster", light=d["light"])
            f = REVIEWS / f"ornithopter_{name}.png"
            f.write_bytes((folder / f"poster_{a:04d}.png").read_bytes())
            image_out.dither_to_8bit(f)
        print(f"{name} {step} {a}..{b - 1}: {time.time() - t0:.0f} s", flush=True)


LAMPS = [f"{k}_{s}" for k in ("eyes", "beam", "nav") for s in ("LR" if k != "nav" else "L")]


def departure(step, size, samples, threads, frames=None, rebuild=False, cut=None, draft=False, go_on=False):
    """One step of the film of the take-off, for one shot (cut) or for all of them.

    eyes    the craft does not move, its lamps light up: one picture without them, one with each of them (`still`); light adds up
    others  the desert is rendered once (`still`), the craft and its shadow image by image (`craft`)
    away    the camera turns to follow the craft but keeps its place: the desert is rendered once, wide enough for the whole way, in clear air
            and in the shade of the dust; the craft, then the sand in the air (`air`), image by image"""
    folder = CACHE / "films" / ("takeoff_draft" if draft else "takeoff")
    if step == "video":
        voice = CACHE / "sound" / "takeoff.wav"
        plates.video(folder, folder / "ornithopter_takeoff.mp4", last=FILMS["takeoff"]["frames"], sound=voice if voice.exists() else None)
        return
    for view in [cut] if cut else VIEWS:
        t0 = time.time()
        _, a, b = S.cut_of(round(S.CUTS[view] * F.FPS))
        a, b = (max(a, frames[0]), min(b, frames[1])) if frames else (a, b)
        if go_on and step in ("craft", "air"):                           # a long render that was cut short: the last image written may be half written
            done = [f for f in range(a, b) if (folder / view / f"{step}_{f:04d}.exr").exists()]
            a = max(done) if done else a
        if a < b and (step != "air" or view == "away") and (step != "craft" or view != "eyes"):
            {"still": _still, "craft": _craft, "air": _air, "develop": _develop}[step](folder / view, view, a, b, size, samples, threads, rebuild)
            print(f"takeoff {view} {step} {a}..{b - 1}: {time.time() - t0:.0f} s", flush=True)


def _still(folder, view, a, b, size, samples, threads, rebuild):
    shot, _ = stage("takeoff", size, samples, threads, rebuild, detail=1.2 * max(size[0] / 1280, 1.0), view=view)
    sc = bpy.context.scene
    _, first, end = S.cut_of(round(S.CUTS[view] * F.FPS))
    if view == "eyes":
        depart(shot, view, 0, 0)
        rig = bpy.data.objects["RIG_Ornithopter"]
        rig.animation_data_clear()
        sc.render.use_motion_blur, sc.render.use_persistent_data = False, True
        for k in [None, *LAMPS]:
            R.pose(rig, F.parked() | {n: float(n == k) for n in LAMPS})
            bpy.context.view_layer.update()
            plates.still(folder, f"lamp_{k}" if k else "dark")
        return
    bpy.data.collections["ORNITHOPTER"].hide_render = True
    if view != "away":
        plates.still(folder)
        return
    depart(shot, view, end - 1, end - 1)
    raise_dust(shot, 3.0, 2.4)
    dust = bpy.data.objects["FX_Sand_Outward"].modifiers["Sand Veil"]
    cam, big = plates.wide_camera(folder, sc.camera, range(first, end), size, shutter=SHUTTER)
    sc.camera, sc.render.use_motion_blur = cam, False
    sc.render.resolution_x, sc.render.resolution_y = big
    RP.set_close_detail(cam, radius=200, pixel_size=max(1.5 * 1280 / size[0], 2.0 * (big[0] * big[1] / 5.8e6) ** 0.5))      # finer than that, the ground alone fills 16 GB
    sc.frame_set(0)
    plates.still(folder)
    sc.render.resolution_percentage, sc.cycles.samples = 40, max(samples // 2, 4)                      # soft shadows: a smaller picture is enough
    calm = int(np.argmax(in_the_air() > 0))
    for k, f in enumerate(np.linspace(calm, end - 1, SHADES)):
        set_modifier_inputs(dust, **{"Extinction": shot["dust"], "Reaches": 1000.0, "Time Offset": 3.0 + float(f) / F.FPS})
        plates.still(folder, f"still_shaded_{k + 1}", shade=True)


def _craft(folder, view, a, b, size, samples, threads, rebuild):
    shot, _ = stage("takeoff", size, samples, threads, rebuild, detail=None, view=view)
    gone = next((f for f in range(b) if np.hypot(*S.place(f / F.FPS)[:2]) > 45.0), b)                     # behind the camera, its shadow too
    depart(shot, view, a, min(b, gone) - 1)
    G, x0, y0 = D.ground(cache=CACHE / "ornithopter_ground.npy")
    D.shadow_net(X.Terrain(CACHE / "erg_hero_height.npy"), G, x0, y0, RP.sun_direction())
    bpy.data.collections["ARRAKIS_Environment"].hide_render = True
    bpy.context.scene.cycles.denoising_quality = "BALANCED"              # a fifth of the time less than HIGH, for a difference that does not show
    plates.craft(folder, a, min(b, gone) - 1)


def _air(folder, view, a, b, size, samples, threads, rebuild):
    shot, _ = stage("takeoff", size, samples, threads, rebuild, detail=None, view=view)
    a = max(a, int(np.argmax(in_the_air() > 0)))
    depart(shot, view, a, b - 1)
    raise_dust(shot, 3.0, 2.0)
    dust = bpy.data.objects["FX_Sand_Outward"].modifiers["Sand Veil"]
    quick_dust(bpy.context.scene.cycles, 6.0)
    without_far_dunes()
    plates.air(folder, a, b - 1, each=lambda f: set_modifier_inputs(dust, **dust_of(shot, f)))


def sun_behind(view, light, shape):
    """The sun in a shot whose camera keeps still. The renderer cuts every sample down (see set_up), so the sun is painted here, from its place in the
    sky: the disc and its glow in the dust, which go behind the craft; the glare of the lens, which goes over everything; the disc alone (0..1).
    None: it is out of the picture."""
    v, (h, w) = VIEWS[view], shape[:2]
    look = Vector(np.subtract(from_the_craft(v["at"]), from_the_craft(v["eye"]))).to_track_quat("-Z", "Y")
    az, el = np.radians([light["az"], light["el"]])
    d = np.array(look.inverted() @ Vector((np.sin(az) * np.cos(el), np.cos(az) * np.cos(el), np.sin(el))))
    half = 18.0 / v["lens"]                                              # tangent of half the angle seen from left to right
    if d[2] > -0.1 or abs(d[0] / d[2]) > half or abs(d[1] / d[2]) > half * h / w:
        return None
    x, y = np.meshgrid(((np.arange(w) + 0.5) / w * 2 - 1) * half, (1 - (np.arange(h) + 0.5) / h * 2) * half * h / w)
    away = np.degrees(np.arctan2(np.hypot(x + d[0] / d[2], y + d[1] / d[2]) * -d[2], 1.0))[..., None]      # degrees from the sun, near enough
    pixel = np.degrees(2 * half / w)
    disc = np.clip((0.31 - away) / pixel + 0.5, 0, 1)
    warm, pale = np.array([1.0, 0.86, 0.66]), np.array([1.0, 0.93, 0.80])
    glow = 400.0 * pale * disc + warm * (30.0 * np.exp(-away / 1.2) + 8.0 * np.exp(-away / 5.0))
    glare = warm * 90.0 / (away ** 2 + 0.35) * np.exp(-away / 9.0)      # as in an eye or a lens: it falls with the square of the angle
    return glow.astype(np.float32), glare.astype(np.float32), disc.astype(np.float32)


def _develop(folder, view, a, b, size, samples, threads, rebuild):
    shot, v = SHOTS["takeoff"], VIEWS[view]
    _, first, end = S.cut_of(round(S.CUTS[view] * F.FPS))
    one = lambda n: next(iter(plates.read(folder / f"{n}.exr").values()))
    calm, over = 100000, None
    if view == "eyes":
        dark = one("dark")
        lamps = {k: one(f"lamp_{k}") - dark for k in LAMPS}

        def behind(f):
            st = S.state(f / F.FPS)
            return dark + sum(np.float32(st[k]) * im for k, im in lamps.items())
    elif view != "away":
        clear = one("still")
        sun = sun_behind(view, shot["light"], clear.shape)
        if sun:
            glow, glare, disc = sun
            clear = clear + glow
            over = lambda hidden: glare * (1 - float((hidden * disc[..., 0]).sum() / disc.sum()))      # less of it when a wing goes past the sun
        behind = lambda f: clear
    else:
        calm = int(np.argmax(in_the_air() > 0))
        clear, *shaded = (one(n) for n in ["still"] + [f"still_shaded_{k + 1}" for k in range(SHADES)])
        shade = np.log(np.clip(plates.shade_of(clear, sum(shaded) / SHADES), 0.02, 4.0))
        wide = dict(np.load(folder / "wide.npz"))
        az, el = np.radians([shot["light"][k] for k in ("az", "el")])
        ways = 2.0 * np.arange(5)                                       # metres from a point of the ground towards the sun: the dust there, about a metre high, is what shades it
        weights = np.exp(-ways * np.tan(el) / 1.0) / np.exp(-ways * np.tan(el) / 1.0).sum()
        far = [D.away(wide, clear.shape, ground_level(), (D.PLACE[0] - w * np.sin(az), D.PLACE[1] - w * np.cos(az))).astype(np.float32) for w in ways]

        def behind(f):
            if f < calm:
                return plates.from_wide(clear, wide, f, size)
            d = dust_of(shot, f)
            k = d["Extinction"] / shot["dust"] * sum(w * np.clip((d["Reaches"] - r) / 4, 0, 1) for w, r in zip(weights, far))
            return plates.from_wide(clear * np.exp(shade * k[..., None]).astype(np.float32), wide, f, size)
    plates.develop(folder, range(a, b), size, v.get("push"), behind=behind, over=over, calm=calm, light=FILMS["takeoff"]["light"], out="../frame", total=end - first, first=first)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("shots", nargs="*", choices=[*SHOTS, []])
    ap.add_argument("--film", choices=("still", "craft", "air", "develop", "video", "poster"))
    ap.add_argument("--lights", action="store_true")
    ap.add_argument("--frames", help="first:last+1")
    ap.add_argument("--size", default="1920x1080")
    ap.add_argument("--samples", type=int, default=32)
    ap.add_argument("--threads", type=int, default=0)
    ap.add_argument("--time", type=float, default=4.5)
    ap.add_argument("--out", default=str(REVIEWS))
    ap.add_argument("--rebuild", action="store_true")
    ap.add_argument("--cut", choices=tuple(VIEWS), help="one shot of the film of the take-off")
    ap.add_argument("--draft", action="store_true", help="the film of the take-off in a folder of its own")
    ap.add_argument("--go-on", action="store_true", help="the film of the take-off, craft and air: from the last image that is there")
    a = ap.parse_args()
    if not a.shots:
        print("shots:", ", ".join(SHOTS))
    for i, n in enumerate(a.shots):
        if a.lights:
            five_lights(n, tuple(map(int, a.size.split("x"))), a.samples, a.threads, a.out)
            continue
        if a.film:
            how = (a.film, tuple(map(int, a.size.split("x"))), a.samples, a.threads, tuple(map(int, a.frames.split(":"))) if a.frames else None, a.rebuild and i == 0)
            departure(*how, a.cut, a.draft, a.go_on) if n == "takeoff" else film(n, *how)
            continue
        picture(n, tuple(map(int, a.size.split("x"))), a.samples, a.threads, a.time, a.out, a.rebuild and i == 0)
