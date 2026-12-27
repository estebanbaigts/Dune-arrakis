"""The Lame and the Rafale in the real dunes of the game: how they move, what they do to the sand (lib/sand_ride.py, lib/sand_play.py).

    python film_sand.py frames --shot carve --out folder [--every 1] [--times 0.5,1.2] [--res 1280x536] [--samples 12]
    python film_sand.py ride --shot carve                # in figures: speed, lean, springs, leaps
    python film_sand.py film --out folder                # the pictures of the folder and their sound: folder/film.mp4 (--shot leap: that shot alone)

It takes up where it had stopped: a picture that exists is not made again."""
from __future__ import annotations

import argparse
import math
import resource
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import design_martinet as D  # noqa: E402
import sand_film as F  # noqa: E402
import sand_play as P  # noqa: E402
import sand_stage  # noqa: E402
import swift_matter  # noqa: E402
import swift_motion as M  # noqa: E402
from design_ships import nomads  # noqa: E402
from film_martinet import Puffs  # noqa: E402

HALF = 0.20 / F.FPS                                                                    # half the time the shutter stays open


class Set:
    def __init__(self, a):
        self.shot = s = F.SHOTS[a.shot]()
        self.rides, self.ground = s.rides, s.ground
        self.ride = s.rides[0]
        self.sc, self.cam = D.studio(a)
        sc = self.sc
        self.cam.data.clip_end = 4000
        sand_stage.evening(sc, *s.sun, halo=1.0)
        self.fill = next(o for o in sc.objects if o.name == "fill")
        az, el = (math.radians(v) for v in s.sun[:2])
        sun = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
        self.sand = P.Sand(sc, s.ground, s.rides, *s.cut, sun=sun)
        self.machines = [P.Machine(sc, r.kind, None if a.alone else nomads) for r in s.rides]
        self.sprays = [P.Spray(sc, s.ground, r, a.much, seed=3 + i) for i, r in enumerate(s.rides)]
        eye, look = (Vector(p) for p in self.see(self.ride.t[-1] * 0.5)[:2])
        sun = (look - eye).to_track_quat("-Z", "Y").to_matrix().inverted() @ sun
        k = s.sun[2] / 6.5 if len(s.sun) > 2 else 1.0
        self.puffs = Puffs(sc, 110, swift_matter.puff(sun, tuple(k * v for v in (1.20, 0.66, 0.335)), (0.36, 0.215, 0.12)))
        sc.cycles.max_bounces, sc.cycles.transparent_max_bounces, sc.cycles.glossy_bounces, sc.cycles.sample_clamp_indirect = 4, 160, 2, 4.0      # as many veils of dust as there are, one behind the other
        r = sc.render
        r.use_motion_blur, r.motion_blur_shutter, r.fps = True, 0.20, F.FPS
        r.image_settings.file_format, r.image_settings.color_depth = "PNG", "8"
        sc.frame_set(1)

    def see(self, t):
        eye, look, lens, tilt = self.shot.camera(t, self.ride.at(t))
        low = float(self.ground.height(np.array([eye[0]]), np.array([eye[1]]))[0]) + 0.32
        return (eye[0], eye[1], max(eye[2], low)), tuple(look), lens, tilt

    def frame(self, t):
        c, missed = self.ride.at(t), []
        for r, m in zip(self.rides, self.machines):
            missed += m.play(*(r.at(x) for x in (max(t - HALF, 0), t, t + HALF)), glance=self.shot.glance(t)) or []
        self.sand.play(t)
        many = sum(q.play(t, self.see(t)[0]) for q in self.sprays)
        views = []
        for x in (max(t - HALF, 0), t + HALF):
            eye, look, lens, tilt = self.see(x)
            turn = (Vector(look) - Vector(eye)).to_track_quat("-Z", "Y").to_matrix() @ Matrix.Rotation(math.radians(tilt), 3, "Z")
            views.append(Matrix.Translation(eye) @ turn.to_4x4())
        M.moved(self.cam, *views)
        self.cam.data.lens = lens
        self.fill.location = Vector((c["x"], c["y"], c["z"])) + (views[0].translation - Vector((c["x"], c["y"], c["z"]))).normalized() * 9 + Vector((0, 0, 4))
        self.fill.rotation_euler = (Vector((c["x"], c["y"], c["z"] + 0.7)) - self.fill.location).to_track_quat("-Z", "Y").to_euler()
        self.puffs.show([p for q in self.sprays for p in q.haze(t)], views[0].translation, views[0].to_3x3() @ Vector((0, 1, 0)))
        self.sc.frame_set(1)
        self.sc.view_layers[0].update()
        return many, missed


def frames(a):
    t0 = time.time()
    s = Set(a)
    out = Path(a.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    first, n = (round(x * F.FPS) for x in next(c[1:] for c in F.CUTS if c[0] == a.shot))    # what the film keeps of the shot
    todo = [int(round(float(x) * F.FPS)) for x in a.times.split(",")] if a.times else range(first, n, a.every)
    print("set in %.0f s, %d pictures" % (time.time() - t0, len(todo)), flush=True)
    for i in todo:
        path = out / f"{a.shot}_{i:04d}.png"
        if path.exists() and not a.times:
            continue
        t0 = time.time()
        many, missed = s.frame(i / F.FPS)
        t1 = time.time()
        s.sc.render.filepath = str(path)
        bpy.ops.render.render(write_still=True)
        print("%s %d: %d grains, hands and feet miss by %.3f m, placed in %.1f s, drawn in %.1f s, at most %.1f GB" % (
            a.shot, i, many, max(missed or [0]), t1 - t0, time.time() - t1, resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 2 ** 20), flush=True)


def ride(a):
    for r in F.SHOTS[a.shot]().rides:
        told(r)


def told(r):
    for t in np.arange(0, r.t[-1] + 1e-6, 0.25):
        c = r.at(t)
        print("%5.2f s %5.1f m %5.1f m/s (%.1f, %.1f, %.2f) turn %.0f nose %.0f roll %.0f bars %.0f hips %.2f " % (
            t, c["s"], c["v"], c["x"], c["y"], c["z"], *(math.degrees(c[k]) for k in ("turn", "pitch", "roll", "bars")), c["hips"]) +
            " ".join("%s %+.2f/%.1f/%.2f" % (f, c["give"][f], c["press"][f], c["over"][f]) for f in r.feet))


def film(a):
    """Every shot in its place, cut to length, with what is heard; black at the end."""
    import subprocess
    import recordings as R
    import sand_mix as X
    out, cuts = Path(a.out).resolve(), F.cuts()
    x, start, end = X.film(cuts)
    first, last = 0.0, end + X.TAIL
    if a.shot:
        cuts = [c for c in cuts if c[0] == a.shot]
        first = start[a.shot]
        last = first + cuts[0][3] - cuts[0][2]
        x = x[int(first * R.RATE): int(last * R.RATE)]
        k = int(0.05 * R.RATE)
        x[:k] *= np.linspace(0, 1, k)[:, None]
        x[-k:] *= np.linspace(1, 0, k)[:, None]
    name = a.shot or "film"
    R.write(out / f"{name}.wav", x)
    files = [out / f"{n}_{i:04d}.png" for n, i in X.frames_of(cuts)]
    missing = [f.name for f in files if not f.exists()]
    if missing:
        raise SystemExit("%d pictures are missing: %s ..." % (len(missing), missing[0]))
    (out / f"{name}.txt").write_text("".join("file '%s'\nduration %.6f\n" % (f, 1 / F.FPS) for f in files))
    long = len(files) / F.FPS
    look = "fade=t=in:d=0.35,format=yuv420p" if a.shot else f"fade=t=in:d=0.5,fade=t=out:st={long - 0.9:.3f}:d=0.9,tpad=stop_mode=add:stop_duration={X.TAIL}:color=black,format=yuv420p"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", out / f"{name}.txt", "-i", out / f"{name}.wav", "-vf", look, "-r", str(F.FPS), "-c:v", "libx264",
                    "-preset", "slow", "-crf", "17", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", out / f"{name}.mp4"], check=True)
    print("%s: %d pictures, %.1f s" % (out / f"{name}.mp4", len(files), last - first))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("what", choices=["frames", "ride", "film"])
    ap.add_argument("--shot", choices=list(F.SHOTS))
    ap.add_argument("--res", dest="size", type=lambda s: tuple(map(int, s.split("x"))), default=(1280, 536))
    ap.add_argument("--samples", type=int, default=12)
    ap.add_argument("--much", type=float, default=1.0, help="how many grains")
    ap.add_argument("--every", type=int, default=1)
    ap.add_argument("--times")
    ap.add_argument("--alone", action="store_true")
    ap.add_argument("--out", default="")
    globals()[ap.parse_args().what](ap.parse_args())
