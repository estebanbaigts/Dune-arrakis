"""The film of the planet: from space, past the great storm, over the regions, to the map.

    python film_planet.py --shot space [--frames 0,100] [--res 1920x1080]     draws the frames of a shot (those already there are kept)
    python film_planet.py --edit out.mp4                                     puts the shots together, with their sound

Frames go to cache/films/planet/<shot>/."""
from __future__ import annotations

import argparse
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]

import numpy as np  # noqa: E402

import build_planet as B  # noqa: E402

over_region = B.camera

FILM, FPS = HERE.parent / "cache" / "films" / "planet", 24
LENGTH = dict(space=222, wall=62, gorges=62, spice=72, arena=84, atlas=112)
ORDER = tuple(LENGTH)
ease = lambda x: x * x * x * (x * (x * 6 - 15) + 10)
mix = lambda a, b, t: a + (b - a) * t


def shot_at(name, k):
    """What the camera does at frame k."""
    t = k / (LENGTH[name] - 1)
    if name == "space":                                                                      # round from the night to the day, and closer to the storm
        e = 0.12 * t + 0.88 * ease(t)
        eye = B.at(mix(3, -9, e), mix(88, 17, e)).astype(float) * mix(5.0, 2.35, e)
        to = B.at(-12, 12).astype(float) * 0.30 * ease(np.clip(t * 1.4 - 0.4, 0, 1))
        return dict(eye=eye, to=to, lens=41, sun=B.towards((21, -38)), stops=1.2, free=True, storm=0.9 * t)
    if name == "atlas":
        eye = B.at(mix(12, 16, ease(t)), mix(38, 12, 0.3 * t + 0.7 * ease(t))).astype(float) * mix(4.5, 4.3, t)
        return dict(eye=eye, to=np.zeros(3), lens=41, sun=B.towards((26, -28)), stops=1.25, free=True, storm=0.3, drawn=float(np.clip((t - 0.10) / 0.52, 0, 1)))
    s = B.seen_from(name)
    c, e, u = B.S.frame(name)
    wide = B.S.REGIONS[name]["wide"] / 6000
    side = np.radians(B.VIEWS[name][0])
    ahead = np.cos(side) * u - np.sin(side) * e
    across = np.cross(ahead, c)
    way = dict(wall=(0.11, 0.05, -0.03), gorges=(0.12, -0.05, -0.03), spice=(0.10, 0.08, -0.02), arena=(0.09, -0.03, -0.03))[name]
    x = t - 0.5
    s["eye"] = s["eye"] + wide * x * (way[0] * ahead + way[1] * across + way[2] * c)
    s["to"] = s["to"] + wide * x * (0.75 * way[0] * ahead + 0.35 * way[1] * across)
    return s


def look(shot):
    if "region" in shot:
        return over_region(shot)
    f = shot["to"] - shot["eye"]
    f /= np.linalg.norm(f)
    r = np.cross(f, [0, 1.0, 0])
    r /= np.linalg.norm(r)
    return shot["eye"], f, r, np.cross(r, f)


def draw(a):
    from PIL import Image
    name, t0 = a.shot, time.time()
    out = FILM / name
    out.mkdir(parents=True, exist_ok=True)
    frames = [int(v) for v in a.frames.split(",")] if a.frames else range(LENGTH[name])
    frames = [k for k in frames if not (out / f"{k:04d}.jpg").exists() or a.frames]
    if not frames:
        return
    ks = np.unique(np.linspace(0, LENGTH[name] - 1, 9).astype(int)) if not a.frames else frames
    first = shot_at(name, frames[0])
    if name in ("space", "atlas"):
        first["tall"] = 8.0
    a.tall, a.samples = 8.0, 7
    B.camera = look
    sc, m, _, l = B.scene(a, first, [look(shot_at(name, k)) for k in ks], more=1)
    sc.render.use_persistent_data = True
    sc.cycles.use_adaptive_sampling = False
    sc.cycles.pixel_filter_type, sc.cycles.filter_width = "BLACKMAN_HARRIS", 1.5
    print("scene", f"{time.time() - t0:.0f} s", flush=True)
    exr = FILM / f"_{name}.exr"
    for k in frames:
        t = time.time()
        s = shot_at(name, k)
        B.aim(sc.camera, *look(s))
        sc.cycles.seed = k
        B.draw(sc, exr)
        t1 = time.time()
        v = B.aired(s, m, (*look(s), *l[4:]), exr, s.get("drawn", 0.0), turned=s.get("storm", 0.0), steps=24)
        Image.fromarray(B.printed(v, s["stops"], k)).save(out / f"_{k:04d}.jpg", quality=97, subsampling=0)
        (out / f"_{k:04d}.jpg").rename(out / f"{k:04d}.jpg")
        print("FRAME", name, k, f"{t1 - t:.1f} + {time.time() - t1:.1f} s", flush=True)
    exr.unlink()


def edit(a):
    """Shot after shot; the map comes out of the arena by a dissolve."""
    from PIL import Image
    w, h = (int(v) for v in a.res.split("x"))
    many = [(n, k) for n in ORDER for k in range(LENGTH[n])]
    over = 14
    cmd = ["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", a.res, "-r", str(FPS), "-i", "-"]
    import planet_sound as PS
    PS.write(FILM / "sound.wav", PS.track([(k, (LENGTH[k] - (over if k == "arena" else 0)) / FPS) for k in ORDER]))
    cmd += ["-i", str(FILM / "sound.wav"), "-c:a", "aac", "-b:a", "256k", "-shortest"]
    p = subprocess.Popen([*cmd, "-c:v", "libx264", "-preset", "slow", "-crf", "15", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(a.edit)], stdin=subprocess.PIPE)
    get = lambda n, k: np.asarray(Image.open(FILM / n / f"{k:04d}.jpg").convert("RGB").resize((w, h)), np.float32)
    whole = sum(LENGTH.values()) - over
    i = 0
    for n, k in many:
        if n == "atlas" and k < over:
            continue
        v = get(n, k)
        if n == "arena" and k >= LENGTH[n] - over:
            j = k - (LENGTH[n] - over)
            v = mix(v, get("atlas", j), ease((j + 1) / (over + 1)))
        v = v * min(1, (i + 1) / 12) * min(1, (whole - i) / 10 + 0.0)
        p.stdin.write((v + 0.5).astype(np.uint8).tobytes())
        i += 1
    p.stdin.close()
    p.wait()
    print(a.edit, i, "frames", f"{i / FPS:.1f} s")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--shot", choices=ORDER)
    p.add_argument("--frames", default="")
    p.add_argument("--res", default="1600x900")
    p.add_argument("--edit", type=Path)
    a = p.parse_args()
    edit(a) if a.edit else draw(a)
