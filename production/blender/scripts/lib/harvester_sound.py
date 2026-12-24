"""The sound of the film of the spice harvester. Everything is computed, as for the worm: noise that takes a colour, blows, voices made of pulses. No recording, no music.

What moves in the picture is what is heard: a shoe of a belt for each step of lib/harvester_motion, a tooth of the chains for each cutter, the breath of the six pipes
from the simulation of the dust (lib/harvester_dust), the siren with the beacons. At the end the plain trembles, as it does before the worm.

    track(shots)   the sound of the whole film, stereo, 48 kHz. shots: (name, first second, last second) one after the other
"""
from __future__ import annotations

import numpy as np
from scipy import signal
from scipy.ndimage import gaussian_filter1d, uniform_filter1d

import harvester_motion as K
import thopter_voice as V
from thopter_sound import limit
from thopter_voice import RATE, TAU, band, bed, db, drift, path
from worm_sound import QUIET, Reel, colour, grains, groan, spread, strike, valley, write  # noqa: F401  (write: for the film)

AFTER = 3.0                                                # seconds that the sound lasts in the dark, once the last picture is gone


def hollow(x, rings):
    """What a room, a pipe, a hull does to a sound: (Hz, how narrow, dB) for each note that it keeps."""
    out = np.zeros(len(x))
    for hz, narrow, much in rings:
        y = signal.lfilter(*signal.iirpeak(hz, narrow, fs=RATE), x)
        out += db(much) * y / (y.std() + 1e-9)
    return out / (out.std() + 1e-9)


def pulses(hz, name, sharp=9.0, torn=0.3, loose=0.3):
    """Blows that follow each other `hz` times a second (a curve), never quite alike: an engine as large as a house."""
    n = len(hz)
    turn = np.cumsum(hz * 2 ** (0.05 * drift(name + "p", n, 5.0))) / RATE
    k = turn % 1.0
    return (np.exp(-sharp * k) - (1 - np.exp(-sharp)) / sharp) * (1 + torn * np.sign(np.sin(np.pi * turn + 0.4))) * np.exp(loose * drift(name + "a", n, 11.0))


def engines(t, speed, name):
    """Two of them, that beat against each other, and the wheel that feeds them air. speed: 1 at work .. 0 stopped."""
    n, out = len(t), np.zeros(len(t))
    for i, hz in enumerate((21.0, 22.7)):
        x = pulses(np.maximum(hz * (0.35 + 0.65 * speed), 2.0), f"{name}{i}", 8.0, 0.35)
        x = x + 0.25 * V.white(f"{name}{i} air", n) * np.clip(x, 0, None)
        out += hollow(x, ((44, 1.6, 0), (87, 2.2, -2), (171, 2.6, -7), (330, 2.4, -13), (640, 2.0, -21), (1250, 1.6, -30)))
    turn = np.cumsum(196.0 * (0.30 + 0.70 * speed) * 2 ** (0.012 * drift(name + "w", n, 0.7))) / RATE
    whine = sum(a * np.sin(TAU * m * turn + p) for m, a, p in ((1, 1.0, 0.3), (2, 0.55, 1.1), (3, 0.20, 2.0), (4.02, 0.16, 0.7), (7.04, 0.05, 0.2)))
    return np.tanh(0.9 * out / out.std()) * speed ** 0.5 + 0.10 * whine * speed ** 1.2


def horns(seconds, name):
    """The siren: two horns a fifth apart that are out of breath. They climb, hold, and fall."""
    n = V.count(seconds)
    t = np.arange(n) / RATE
    rise = path([(0, 0.62), (0.22, 0.97), (0.45, 1.0), (seconds - 0.30, 0.985), (seconds, 0.72)], t)
    out = np.zeros(n)
    for hz, a in ((146.0, 1.0), (219.6, 0.8), (293.5, 0.35)):
        turn = np.cumsum(hz * rise * 2 ** (0.006 * drift(f"{name}{hz}", n, 7.0))) / RATE
        k = turn % 1.0
        reed = np.tanh(3.2 * np.sin(TAU * k) + 1.1 * np.sin(2 * TAU * k + 0.5)) + 0.16 * V.white(f"{name}{hz}n", n) * (k < 0.4)
        out += a * reed
    out = hollow(out, ((292, 1.3, 0), (590, 1.8, -2), (1180, 2.2, -6), (2100, 2.0, -13), (150, 1.2, -5)))
    return out * np.clip(t / 0.09, 0, 1) ** 1.5 * np.clip((seconds - t) / 0.28, 0, 1) ** 1.3


def steps(stops, start, end, pitch):
    """The seconds at which the machine has come one shoe further."""
    t = np.arange(start, end, 1 / 400)
    k = np.floor(np.array([K.run(q, stops) for q in t]) / pitch)
    return t[1:][np.diff(k) > 0]


def track(shots, stops=19.2, alarm=18.6, pipes=()):
    """stops, alarm: seconds (film_harvester). pipes: of lib/harvester_dust: their breath is what is seen."""
    import harvester_head as D
    import harvester_plan as P
    names, end = [q[0] for q in shots], shots[-1][2]
    at = {n: a for n, a, _ in shots}
    whole = end + AFTER
    out = Reel(whole)
    t, n = out.t, out.n
    r = V.rng("harvester")
    gone = shots[0][1]                                                               # a film may start later than the event
    clock = t + gone

    def cuts(**levels):
        """A level in dB for each shot (one number, or two: at its start, at its end); it changes within a twentieth of a second at each cut."""
        q = [(0.0, None)]
        pts = []
        for name, a, b in shots:
            lo, hi = np.broadcast_to(levels.get(name, -90), 2)
            pts += [(a - gone + 0.02, lo), (b - gone - 0.02, hi)]
        pts += [(end - gone + 0.05, levels.get("dark", -90)), (whole, levels.get("dark", -90))]
        return db(np.interp(t, *zip(*pts)))[:, None]

    works = np.interp(clock, *zip((0, 1), (stops, 1), (stops + 2.6, 0.12), (stops + 4.0, 0.0), (whole + 90, 0.0)))
    going = np.array([(K.run(q + 0.05, stops) - K.run(q, stops)) / 0.05 / K.PACE for q in np.arange(0, clock[-1] + 0.02, 0.01)])
    going = np.interp(clock, np.arange(len(going)) * 0.01, going)

    # the desert
    air = spread("air", whole, [(0, colour(-44, 160, 480, 6, 5)), (whole, colour(-46, 160, 420, 6, 5))])
    out.x += air * np.exp(0.35 * drift("gusts", n, 0.7))[:, None] * cuts(sun=0, belts=-6, crown=-6, sky=6, alarm=(0, -6), dark=-22)

    # the engines: far they are a tremble, near they are a hall
    x = engines(t, works, "engine")
    far, near = band(x, 28, 340, 1), band(x, 26, 2600, 1)
    out.x += np.stack([far, np.roll(far, 190)], 1) * cuts(sun=(-22, -19), sky=-21, alarm=(-20, -24))
    out.x += np.stack([near, np.roll(near, 260)], 1) * cuts(belts=-19, crown=-21)

    # the six pipes: each breath is one that is seen
    if len(pipes):
        for i, p in enumerate(pipes):
            f = np.array([p.force(q) for q in np.arange(0, clock[-1] + 0.05, 0.02)])
            f = np.interp(clock, np.arange(len(f)) * 0.02, f) * works
            e = np.clip(f, 0, None) ** 3 * (1.35, 0.95, 0.40, 0.32, 0.26, 0.22)[i % 6]         # two of them lead, the ear can follow their breath
            blow = bed(whole, [(0, colour(-24, 48, 260, 7, 5)), (whole, colour(-24, 48, 260, 7, 5))], f"pipe{i}")
            throat = hollow(V.white(f"throat{i}", n), ((57 + 7 * i, 3.0, 0), (116 + 13 * i, 3.5, -3), (240 + 23 * i, 3.0, -8)))
            out.x += np.stack([blow + 0.045 * throat] * 2, 1) * (e * np.exp(0.25 * drift(f"torn{i}", n, 17.0)))[:, None] * np.array([1.0, 0.75] if i % 2 else [0.75, 1.0]) * cuts(sun=(-2, 0), belts=-10, crown=-16, sky=(2, 4), alarm=(-3, -6))

    # the belts: at each step twelve shoes come down, one after the other, on the sand; they are iron, and as wide as a car
    pitch = P.PITCH * P.UNIT
    plate = np.array(colour(-15, 62, 420, 7, 6)) + np.where((V.THIRDS > 900) & (V.THIRDS < 3600), 5.0, 0) - 3 * (np.arange(29) % 3 == 1)
    dies = 22 + 320 / (1 + V.THIRDS / 260.0)
    sounds = [strike(plate + r.normal(0, 3, 29), dies * r.uniform(0.7, 1.5), f"shoe{i}", rise=0.002, seconds=0.8) for i in range(9)]
    m = V.count(0.40)
    k = np.arange(m) / RATE
    crunch = [grains(f"crunch{i}", m, 500, 7000, 2) * (k / 0.05) * np.exp(1 - k / 0.05) for i in range(5)]
    wait = np.sort(r.uniform(0, 0.42, 12)) * pitch / K.PACE                           # when each belt comes, after the first
    level = dict(sun=(-22, -20), belts=(-11, -13), crown=(-22, -21), sky=-30, alarm=(-18, -17))
    for i, s in enumerate(steps(stops, gone, min(end, stops + 3.0), pitch)):
        name = next(q for q, a, b in shots if a <= s < b or q == names[-1])
        loud = np.interp(s, [at[name], next(b for q, _, b in shots if q == name)], np.broadcast_to(level.get(name, -40), 2))
        close = name == "belts"
        for j, w in enumerate(wait):
            mine = 0.0 if j in (3, 4) else -9 - 1.1 * j if close else -5 + r.uniform(-4, 4)
            side = float(np.clip((-0.25 if j == 3 else 0.3) if j in (3, 4) else r.uniform(-0.8, 0.8), -1, 1)) if close else r.uniform(-0.3, 0.3)
            y = sounds[(i * 5 + j) % 9]
            y = y if close and j in (3, 4) else band(y, None, 1500 if name in ("belts", "crown") else 520, 1)
            out.put(y, s + w - gone, loud + mine + r.normal(0, 1.2), side)
            if close or name == "crown":
                out.put(crunch[(i + j) % 5], s + w - gone - 0.03, loud + mine - 7, side)
    if "belts" in at:                                                                 # iron that rubs, by fits and starts
        for i, (hz, much) in enumerate(((410, -33), (655, -35), (1120, -38), (1730, -42))):
            q = np.clip(0.2 + 0.9 * drift(f"rub{i}", n, 1.1), 0, 2.0) * going
            turn = np.cumsum(np.clip(16 + 9 * drift(f"stick{i}", n, 1.7), 4, 40)) / RATE
            y = signal.lfilter(*signal.iirpeak(hz * 1.0, 24, fs=RATE), V.white(f"iron{i}", n) * np.exp(-9 * (turn % 1.0)))
            out.x += np.stack([y / y.std() * (0.6, 1.0, 0.5, 0.9)[i], y / y.std() * (1.0, 0.5, 0.9, 0.6)[i]], 1) * (q * db(much))[:, None] * cuts(belts=0, crown=-14)
        sand = np.stack([grains("under l", n, 700, 6500, 2), grains("under r", n, 700, 6500, 2)], 1)
        out.x += sand * (going * np.exp(0.35 * drift("weight", n, 3.0)))[:, None] * cuts(sun=-54, belts=(-30, -33), crown=-38, sky=-70, alarm=-52)

    # the chains and the crown: teeth that bite the crust; under the funnel the sand goes up a throat of iron
    if "crown" in at or "sun" in at:
        tooth = K.CHAIN / (D.chain_path()[1] * P.UNIT / D.CUTTERS)                    # teeth a second
        turn = np.cumsum(tooth * going) / RATE
        bite = np.exp(-6 * (turn % 1.0)) + 0.7 * np.exp(-7 * ((turn * 1.013 + 0.45) % 1.0))
        cut = np.stack([grains("cut l", n, 380, 5200, 2), grains("cut r", n, 380, 5200, 2)], 1)
        out.x += cut * (bite * going * np.exp(0.3 * drift("crust", n, 4.0)))[:, None] * cuts(sun=-46, belts=-34, crown=(-22, -20), sky=-60, alarm=-42)
        ring = hollow(V.white("links", n) * np.exp(-26 * (turn % 1.0)), ((520, 14, 0), (1240, 18, -5), (2480, 20, -11), (187, 6, -3)))
        out.x += np.stack([ring, np.roll(ring, 330)], 1) * going[:, None] * cuts(belts=-40, crown=(-27, -25))
        suck = hollow(V.white("suck", n), ((63, 2.2, 0), (127, 3.0, -1), (254, 3.5, -5), (510, 3.0, -10), (1020, 2.2, -16))) * np.exp(0.22 * drift("lump", n, 7.0))
        out.x += np.stack([suck, np.roll(suck, 410)], 1) * (works ** 1.5)[:, None] * cuts(sun=-44, belts=-30, crown=(-19, -17), sky=-46, alarm=-36)
        hail = np.stack([grains("hail l", n, 2200, 9500), grains("hail r", n, 2200, 9500)], 1)
        out.x += hail * (works ** 2 * np.exp(0.6 * drift("gulp", n, 5.0)))[:, None] * cuts(belts=-52, crown=(-37, -34))

    # seen from the air: the wings of the craft that watches over it, through its hull, and the air that runs along it
    if "sky" in at:
        a, b = next((a - gone, b - gone) for q, a, b in shots if q == "sky")
        rush = spread("rush", whole, [(0, colour(-26, 90, 700, 6, 6)), (whole, colour(-26, 90, 700, 6, 6))], 0.6)
        out.x += rush * np.exp(0.25 * drift("rush of air", n, 2.0))[:, None] * cuts(sky=(-3, -1))
        for i in range(int((b - a) * 14.4)):
            y = V.flap(f"wing{i % 24}", -4.0) if i % 2 else V.thud(f"beat{i % 24}", -4.0)
            y = band(np.asarray(y), None, 620, 1)
            out.put(y if y.ndim == 1 else y.mean(1), a + i / 14.4 + r.normal(0, 0.004), -13, 0.10 * (-1) ** i)

    # the alarm, and what it brings
    if end > alarm:
        s0 = alarm - gone
        voice = np.zeros((n, 2))
        call = Reel(whole)
        for i in range(4):
            if s0 + 1.62 * i < end - gone:
                call.put(horns(1.22, f"horn{i}"), s0 + 1.62 * i, 0, 0.12)
        voice = call.x * np.clip((end - gone + 0.03 - t) / 0.05, 0, 1)[:, None]
        out.x += db(-15) * voice + db(-21) * valley(voice, 3.8, "ring of dunes", 120, 1700)
        halt = stops + 2.0 - gone                                                     # it stands still: the brakes, and the breath of the rams
        out.put(strike(np.array(colour(-10, 36, 150, 6, 6)), 60 + 640 / (1 + V.THIRDS / 80.0), "halt", rise=0.006, seconds=2.2), halt, -8)
        m = V.count(1.5)
        k = np.arange(m) / RATE
        out.put(band(V.white("rams", m), 700, 5200, 1) * np.clip(k / 0.03, 0, 1) * np.exp(-k / 0.42), halt + 0.10, -31, -0.2)
        # the plain trembles: first a doubt, then no doubt
        q = [(0, QUIET), (stops - gone + 0.2, QUIET), (stops - gone + 1.0, colour(-46, 26, 44, 9, 10)), (stops - gone + 2.0, colour(-33, 26, 50, 9, 9)), (end - gone, colour(-20, 26, 66, 9, 8)), (end - gone + 0.35, colour(-23, 26, 60, 9, 9)), (whole - 0.6, colour(-46, 26, 44, 9, 10)), (whole, QUIET)]
        low = bed(whole, q, "ground") * np.exp(0.42 * drift("tremor", n, 6.5) + 0.25 * drift("tremor slow", n, 1.7) - 0.12)
        out.put(low + 0.30 * band(np.tanh(9 * low), 70, 420, 1), 0)
        rice = np.stack([grains("rice l", n, 1900, 8500), grains("rice r", n, 1900, 8500)], 1)
        out.x += rice * db(np.interp(t, (0, stops - gone + 0.6, stops - gone + 1.6, end - gone, end - gone + 0.04, whole), (-120, -90, -56, -35, -90, -120)))[:, None] * np.exp(0.5 * drift("jumps", n, 9.0))[:, None]
        # in the dark, far under the sand, something answers
        m = 2.5
        y = groan([(0, 20), (0.5, 29), (1.2, 35), (1.9, 27), (m, 18)], m, "call", ((70, 92, 3.0, 0), (165, 220, 4.0, -6), (320, 440, 5.0, -12), (700, 900, 5.0, -22)))
        k = np.arange(len(y)) / RATE
        y = band(y * np.clip(k / 0.6, 0, 1) ** 1.5 * np.clip((m - k) / 1.1, 0, 1) ** 1.3, 28, 1000, 1)
        out.put(y, end - gone + 0.25, -8)
        out.x += db(-10) * valley(Reel(whole).put(y, end - gone + 0.25).x, 4.5, "under", 50, 700)

    # a hand on the fader: how loud each moment is, in dB
    y = band(out.x, 22, None)
    want = []
    for name, a, b in shots:
        a, b = a - gone, b - gone
        want += dict(sun=[(a + 0.02, -27), (a + 1.2, -20), (b - 0.03, -17.5)], belts=[(a + 0.02, -12.5), (b - 0.03, -13)], crown=[(a + 0.02, -12), (b - 0.03, -11)], sky=[(a + 0.02, -17.5), (b - 0.03, -16.5)],
                     alarm=[(a + 0.02, -18), (alarm - gone, -16), (alarm - gone + 0.3, -11.5), (stops - gone + 1.8, -13), (b - 0.05, -8.5)])[name]
    e = end - gone
    want += [(e + 0.02, -9), (e + 0.30, -19), (e + 1.1, -14.5), (e + 1.9, -18), (whole, -50)] if end > alarm else [(e + 0.02, -30), (whole, -60)]
    was = 10 * np.log10(np.maximum(uniform_filter1d((y ** 2).mean(1), V.count(0.22), mode="nearest")[::48], 1e-10))
    gain = 0.75 * (np.interp(np.arange(len(was)) / 1000, *zip(*sorted(want))) - was)
    y = y * db(np.interp(np.arange(n), np.arange(len(gain)) * 48, gaussian_filter1d(np.clip(gain, -40, 24), 14)))[:, None]
    return limit(y * (np.clip(t / 0.25, 0, 1) * np.clip((whole - t) / 0.9, 0, 1) ** 1.5)[:, None])
