"""The sounds of the open desert, for the site: the ornithopter that wakes, then what it needs to sing for as long as one flies.

    python production/blender/scripts/make_flight_sound.py OUT_DIR          # .mp3 files (ffmpeg)

The craft of the site flies in two ways. On its wings: it wakes, leaves, hovers and lands with them alone, its jets cold. Gliding: the
wings lock, spread and still, and only then the jets light. So the start-up is the one of the film without its jets, and what they
filled is taken out: the wings start to beat SOONER.
wake.mp3    that start-up, same parts and same mix (thopter_sound.py), the craft staying on the ground: 0 to 10.8 s
beat.mp3    the wings at 15 beats per second; the site plays it slower or faster as they beat
turbine.mp3 what drives them, always there; roar.mp3 the jets when they burn; air.mp3 what the speed tears from the hull
lock.mp3    the leaves shut, three pairs of wings lock one after the other; free.mp3 they are let go
ignite.mp3  three sparks, a jet lights, then the other
legs.mp3    six legs that fold, or unfold; fold.mp3 the wings that go back to rest; land.mp3 the feet on the sand; steps.mp3 ours
beat, turbine, roar and air repeat themselves exactly every LOOP seconds from one end of the file to the other: wherever a player
starts, it can jump back by LOOP seconds without anyone hearing it.
"""
from __future__ import annotations

import subprocess
import sys
import tempfile
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from scipy.io import wavfile

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]
import startup as S  # noqa: E402

# the same score, with a long moment when nothing changes between the full rate of the wings and the departure
S.END, S.DASH, S.LIFT = 40.0, 27.0, 26.0
S.TUCK = {"fore": 26.9, "mid": 27.16, "hind": 27.42}
import thopter_sound as X  # noqa: E402
import thopter_voice as V  # noqa: E402

LOOP = 8.8                                                              # 132 beats, 90 puffs of air
MARGIN = 0.4                                                            # what the file holds beyond one turn, each side
SOONER = 2.2                                                            # what drives the wings, and the wings: this much before the film, seconds
FIRST = ("batteries", "eyes", "lamps", "pumps", "locks", "unfolding")
THEN = ("turbines", "wings")


def part(name):
    return name, (ignition() if name == "ignition" else X.PARTS[name]())


def ignition():
    """In flight there is no time to lose: three sparks, then one jet right after the other."""
    kept = S.SPARK, S.JET
    S.SPARK, S.JET = (5.74, 5.86, 5.98), {"L": 6.04, "R": 6.34}
    y = X.igniters() + X.jets()
    S.SPARK, S.JET = kept
    return y


def earlier(x, seconds):
    """The same sound, `seconds` sooner."""
    a = V.count(seconds)
    return np.concatenate([x[a:], np.zeros((a, 2))])


def bolts(shut):
    """The wings leave the beat: the leaves shut from the root to the tip, then a bolt slams for each pair. Or are let go."""
    y = np.zeros((V.count(1.5), 2))

    def put(x, at, side=0.0, weight=0.0):
        k = (X.pan(x, side) if x.ndim == 1 else x) * V.db(weight)
        a = V.count(at)
        m = min(len(k), len(y) - a)
        y[a:a + m] += k[:m]

    if shut:
        put(X.wide(V.ratchet("shut", 0.36, 0.0)), 0.0)
        put(X.wide(V.servo(0.62, "lock", -5.0), 0.4), 0.05)
        for i, at in enumerate((0.47, 0.56, 0.65)):
            put(V.clank(f"home{i}", 1.0 - 1.5 * i, 0.6), at, 0.35 * (-1) ** i)
            put(V.clunk(f"bolt{i}", -5.0 - i), at + 0.012, -0.35 * (-1) ** i)
    else:
        for i, at in enumerate((0.0, 0.07, 0.14)):
            put(V.clunk(f"loose{i}", -4.0 - i), at, 0.35 * (-1) ** i)
        put(X.wide(V.servo(0.50, "loosen", -6.0), 0.4), 0.10)
        put(X.wide(V.ratchet("open", 0.34, -2.0)), 0.16)
    t = np.arange(len(y)) / V.RATE
    return y * np.clip((1.5 - t) / 0.2, 0, 1)[:, None]


def around(x, start, melt=0.7):
    """One turn of LOOP seconds taken at `start`: its end melts into what came before its beginning; then the margins."""
    a, n, m = V.count(start), V.count(LOOP), V.count(melt)
    y = x[a:a + n].copy()
    k = np.linspace(0, 1, m)[:, None]
    y[-m:] = y[-m:] * np.sqrt(1 - k) + x[a - m:a] * np.sqrt(k)
    q = V.count(MARGIN)
    return np.concatenate([y[-q:], y, y[:q]])


def steps(count=6, every=0.6):
    """Boots in dry sand: the heel sinks, the grains give way, the toe pushes. One step every 0.6 s, none like the others."""
    n = V.count(count * every)
    t = np.arange(n) / V.RATE
    grains = [-90] * 8 + [-52, -49, -46, -44, -43, -41, -40, -39, -38, -38, -38, -39, -40, -42, -44, -47, -51, -56, -62, -68, -76]
    low = [-60, -52, -46, -42, -40, -40, -42, -46, -50, -56] + [-90] * 19
    out = np.zeros((n, 2))
    for c in (0, 1):
        crunch = V.tint(V.white(f"crunch{c}", n), grains) * np.clip(1 + 0.75 * V.drift(f"grit{c}", n, 95.0), 0.1, None)
        body = V.tint(V.white("body", n), low)
        for i in range(count):
            r = V.rng(f"step{i}")
            a = i * every + 0.06
            heel, toe = np.exp(-0.5 * ((t - a) / 0.020) ** 2), np.exp(-0.5 * ((t - a - r.uniform(0.13, 0.17)) / np.where(t < a + 0.15, 0.040, 0.062)) ** 2)
            out[:, c] += (crunch * (0.8 * heel + r.uniform(0.7, 1.0) * toe) + body * 1.4 * np.exp(-0.5 * ((t - a - 0.012) / 0.026) ** 2)) * V.db(r.normal(0, 1.2))
    return out


def landing():
    """The claws reach the sand, the springs take the weight, the sand flows back."""
    y = np.zeros((V.count(1.6), 2))
    for i, (at, side) in enumerate(((0.02, -0.4), (0.09, 0.3), (0.17, 0.1))):
        k = X.pan(V.clank(f"claw{i}", -6.0 - 2 * i, 0.8), side)
        a = V.count(at)
        y[a:a + len(k)] += k
    t = np.arange(len(y)) / V.RATE
    grains = [-90] * 6 + [-54, -50, -47, -45, -43, -42, -41, -41, -42, -43, -44, -46, -48, -51, -54, -57, -60, -64, -68, -72, -76, -80, -86]
    for c in (0, 1):
        y[:, c] += 1.6 * V.tint(V.white(f"flow{c}", len(y)), grains) * np.clip((t - 0.02) / 0.05, 0, 1) * np.exp(-t / 0.32)
    return y * np.clip((1.6 - t) / 0.3, 0, 1)[:, None]


def write(out, name, x, quality):
    with tempfile.NamedTemporaryFile(suffix=".wav") as f:
        wavfile.write(f.name, V.RATE, np.int16(np.clip(np.round(x * 32766), -32768, 32767)))
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", f.name, "-c:a", "libmp3lame", "-q:a", str(quality), str(out / f"{name}.mp3")], check=True)
    print(f"{name}.mp3: {len(x) / V.RATE:.1f} s, peak {20 * np.log10(np.abs(x).max()):.1f} dB, {(out / f'{name}.mp3').stat().st_size / 1e3:.0f} kB")


if __name__ == "__main__":
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    with ProcessPoolExecutor(4) as pool:
        p = dict(pool.map(part, (*FIRST, *THEN, "legs", "jets", "ignition")))
    print(f"parts: {time.time() - t0:.0f} s")
    jets, lit, legs = (p.pop(n) for n in ("jets", "ignition", "legs"))

    def together(parts):
        """As in thopter_sound.mix(), beside the craft; and what the hand on the fader does once nothing changes any more."""
        y = X.band(X.space(sum(parts)), 16, None)
        loud = np.sqrt(X.uniform_filter1d((y ** 2).mean(1), V.count(0.30), mode="nearest"))[::48] + 1e-6
        down = X.gaussian_filter1d(np.maximum(20 * np.log10(loud / 0.24), 0) * 0.6, 80)
        return y, down, V.db(-down[16000:24000].mean())

    # the loops keep the strength they had in the film, jets and all
    held = together([*(p[n] for n in (*FIRST, *THEN)), jets])[2]
    print(f"the hand on the fader, once the wings are at full speed: {20 * np.log10(held):.1f} dB")
    t = np.arange(X.N) / V.RATE
    crank = S.CRANK - SOONER
    first = sum(p[n] for n in FIRST) * np.clip((crank + 0.15 - t) / 0.55, 0, 1)[:, None]      # beacons and pumps: covered by the wings
    y, down, own = together([first, *(earlier(p[n], SOONER) for n in THEN)])
    down = down + (20 * np.log10(own / held)) * np.clip((np.arange(len(down)) / 1000 - 7.6) / 1.6, 0, 1)      # it ends as strong as the loops
    wake = X.limit(y * V.db(-np.interp(np.arange(X.N), np.arange(len(down)) * 48, down))[:, None])
    n = V.count(13.0 - SOONER)
    write(out, "wake", wake[:n] * np.clip(np.arange(n) / V.count(0.06), 0, 1)[:, None], 2)
    m = V.count(3.6)
    write(out, "ignite", X.limit(X.space(lit)[V.count(5.70):V.count(5.70) + m] * held * 1.25) * np.clip((3.6 - t[:m]) / 1.3, 0, 1)[:, None], 3)
    write(out, "lock", X.limit(bolts(True)), 3)
    write(out, "free", X.limit(bolts(False)), 3)
    write(out, "beat", around(X.limit(X.space(p["wings"]) * held), 14.0), 3)
    write(out, "turbine", around(p["turbines"] * held, 14.0), 4)
    write(out, "roar", around(jets * held, 29.6), 4)
    n = V.count(12.0)
    write(out, "air", around(np.stack([V.tint(V.white("rush" + s, n), X.louder(V.SPEED, -0.5)) * np.clip(1 + 0.22 * V.drift("rush" + s, n, 3.0), 0.3, None) for s in "LR"], 1), 1.5), 4)
    write(out, "legs", legs[V.count(26.85):V.count(29.75)] * held * 1.5, 3)
    fold = p["unfolding"]
    write(out, "fold", fold[V.count(3.0):V.count(5.45)] * 0.8, 3)
    write(out, "land", landing(), 3)
    write(out, "steps", steps(), 3)
    print(f"{time.time() - t0:.0f} s")
