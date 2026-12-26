"""The sound of the film of the Gouffre. Everything is computed: noise that takes a colour, blows, breath in a horn. No recording, no music.

It is a shell, and it sounds like one. When it breathes one hears the sea that everybody has heard in a shell, but the shell is as large as a mountain; when it cries,
it is a conch, and the rows of its teeth, that turn, make the note growl. Under it, the plain: a millstone that starts to turn.

The moments come from the pictures: maw_motion says when it turns, stops, opens its door, when each arm meets the sand; the simulation says how much sand falls.

    track(heard)   the sound of the whole film, stereo, 48 kHz. heard: {shot: what film_maw wrote in heard.json}
"""
from __future__ import annotations

import numpy as np
from scipy import signal
from scipy.ndimage import gaussian_filter1d, uniform_filter1d

import maw_ground as G
import maw_motion as K
import maw_shots as S
import thopter_voice as V
from thopter_sound import limit
from thopter_voice import RATE, TAU, band, bed, db, drift, path
from worm_sound import QUIET, Reel, colour, grains, groan, spread, strike, valley, write  # noqa: F401

AFTER = 1.3                                                          # seconds in the dark, once the last picture is gone


def bell(k, rise, fall, long):
    """Up in `rise` seconds, down in the last `fall`."""
    return np.clip(k / rise, 0, 1) * np.clip((long - k) / fall, 0, 1)


def sea(name, seconds, notes=((92, 3.0, 0), (187, 4.5, -3), (281, 5.0, -7), (468, 6.0, -10), (760, 6.0, -15), (1240, 5.0, -21)), breath=0.30):
    """Noise that rings in a great shell: what one hears in it, wide."""
    n = V.count(seconds)
    out = np.zeros((n, 2))
    for c in range(2):
        w = V.white(name + "lr"[c], n) * 0.75 + V.white(name + "both", n) * 0.65
        for hz, narrow, much in notes:
            y = signal.lfilter(*signal.iirpeak(hz * (1 + 0.012 * (c - 0.5)), narrow, fs=RATE), w)
            out[:, c] += db(much) * y / (y.std() + 1e-9)
        out[:, c] += breath * band(w, 300, 3800, 1) / 0.35
    return out / out.std()


def conch(points, seconds, name, teeth, dark=0.0):
    """Its cry: a horn as long as a street. points: (second, Hz); teeth: (second, how many of them pass in a second): they cut the note, it growls."""
    n = V.count(seconds)
    t = np.arange(n) / RATE
    f = path(points, t) * 2 ** (0.035 * drift(name + "p", n, 5.0) + 0.012 * drift(name + "q", n, 13.0))
    turn = np.cumsum(f) / RATE
    cut = np.cumsum(path(teeth, t)) / RATE
    saw = cut % 1.0
    flutter = 0.42 + 0.58 * np.clip(1.25 - 1.5 * np.abs(saw - 0.42), 0, 1) ** 2
    out = np.zeros(n)
    hollows = ((74, 0.55), (168, 0.75), (330, 1.0), (610, 0.62), (1150, 0.36), (2300, 0.15))              # what the shell lets through best
    for k in range(1, 44):
        hz = k * f
        level = sum(a * np.exp(-(np.log2(hz / h) / 0.42) ** 2) for h, a in hollows) * k ** -0.34 * db(-dark * np.log2(k))
        out += level * np.sin(TAU * k * turn + 0.7 * k * k + 0.5 * drift(f"{name}{k}", n, 4.0)) * np.exp(0.25 * drift(f"{name}l{k}", n, 9.0))
    under = np.sin(TAU * 0.5 * turn) + 0.5 * np.sin(TAU * 1.5 * turn + 1)                               # an octave below, torn
    air = band(V.white(name + "air", n), 180, 5200, 1)
    out = out / out.std() * (0.55 + 0.45 * flutter) + 0.55 * under * flutter + 0.42 * air / air.std() * flutter ** 2
    return np.tanh(0.85 * out / out.std())


def swung(x, side):
    """A sound that moves: side, moment by moment, -1 left .. 1 right."""
    a = (np.clip(side, -1, 1) + 1) * np.pi / 4
    return np.stack([x * np.cos(a), x * np.sin(a)], 1) * 1.25


def track(heard=None):
    shots = [(n, S.SHOTS[n]["start"], S.SHOTS[n]["end"]) for n in S.SHOTS]
    begin = {n: S.film_second(n) for n, *_ in shots}
    end = begin[shots[-1][0]] + len(S.frames_of(shots[-1][0])) / S.FPS
    at = lambda name, t: begin[name] + t - S.SHOTS[name]["start"]
    whole = end + AFTER
    out = Reel(whole)
    t, n, r = out.t, out.n, V.rng("moments of the gouffre")
    held = lambda *p: db(path([(a, b + 200.0) for a, b in p], t, False) - 200.0)[:, None]
    A, B_, C, D, E = (begin[k] for k in ("brink", "crest", "arms", "roar", "swallow"))
    rise = np.full(n, 30.0)                                                                     # seconds of Rise, all along the film
    for name, a, b in shots[:4]:
        k = (t >= begin[name]) & (t < begin[name] + b - a)
        rise[k] = t[k] - begin[name] + a

    # the desert, before anything
    out.x += spread("wind of it", whole, [(0, colour(-46, 160, 420, 6, 5)), (2.5, colour(-50, 160, 420, 6, 5)), (A, colour(-50, 160, 600, 6, 5)), (B_, colour(-46, 160, 500, 6, 5)), (C, colour(-42, 160, 700, 6, 5)), (D, colour(-44, 160, 900, 6, 5)),
                                        (E, colour(-44, 160, 900, 6, 5)), (end, colour(-60, 160, 700, 6, 5)), (whole, QUIET)]) * np.exp(0.30 * drift("gusts of it", n, 0.8))[:, None]

    # the plain turns: a millstone. Felt first, then heard; the sand hisses all round, from one ear to the other
    stop = at("crest", 11.2)
    low = bed(whole, sorted([(0, colour(-46, 26, 44, 9, 10)), (1.5, colour(-34, 26, 48, 9, 9)), (A - 0.05, colour(-24, 26, 60, 9, 8)), (A + 0.05, colour(-21, 26, 70, 9, 8)), (A + 2.5, colour(-17, 26, 80, 9, 8)), (B_ - 0.05, colour(-15, 26, 90, 9, 8)),
                             (B_ + 0.05, colour(-20, 26, 60, 9, 9)), (stop - 0.4, colour(-23, 26, 60, 9, 9)), (stop + 0.6, colour(-44, 26, 50, 9, 9)), (C, colour(-38, 26, 60, 9, 9)), (D, colour(-40, 26, 60, 9, 9)), (E, colour(-36, 26, 60, 9, 9)),
                             (end - 0.3, colour(-24, 26, 70, 9, 9)), (end + 0.2, colour(-40, 26, 60, 9, 9)), (whole, QUIET)]), "stone of the mill")
    low = low * np.exp(0.40 * drift("mill", n, 5.5) + 0.30 * drift("mill slow", n, 1.3) - 0.12)
    out.put(low + 0.32 * band(np.tanh(9 * low), 70, 420, 1), 0)
    turns = np.where(rise < 29, np.interp(rise, G._T, G._speed(G._T)), 0) / 0.27
    hiss = grains("sand that turns", n, 700, 7500, 2) * 0.6 + band(V.white("sand that flows", n), 260, 3000, 1) / 0.36
    side = 0.75 * np.sin(np.cumsum(0.5 + 1.1 * turns) / RATE + 0.4)
    level = path([(0, 146.0), (1.2, 158.0), (A - 0.05, 168.0), (A + 0.02, 176.0), (B_ - 0.05, 177.0), (B_ + 0.05, 164.0), (stop, 156.0), (stop + 1.0, 80.0), (whole, 80.0)], t, False) - 200.0
    out.x += (swung(hiss, side) + 0.5 * swung(np.roll(hiss, 4801), -side)) * (db(level) * np.sqrt(np.clip(turns, 0, 1)) * np.exp(0.25 * drift("sheets that turn", n, 2.5)))[:, None]

    # the shell turns in the sand: stone on stone, by fits and starts, faster when it turns faster
    now = np.clip(rise, 0, 12)
    pace = np.interp(now, np.linspace(0, 12, 600), np.gradient(K._turn(np.linspace(0, 12, 600)), 12 / 599)) * (rise < 11.9)
    rub = np.cumsum(np.clip(pace * 17 * (1 + 0.35 * drift("rub pace", n, 1.1)), 0, 40)) / RATE
    m = path([(0, 60.0), (A, 60.0), (A + 0.4, 168.0), (A + 2.2, 181.0), (B_ - 0.05, 184.0), (B_ + 0.05, 171.0), (stop - 0.6, 176.0), (stop + 0.4, 176.0), (stop + 1.2, 80.0), (whole, 60.0)], t, False) - 200.0
    for i, (hz, much, s) in enumerate(((58, 0, 0.0), (91, -1, -0.3), (143, -3, 0.35), (229, -6, -0.55), (371, -10, 0.5), (640, -16, -0.2), (1130, -24, 0.7))):
        slip = np.exp(-(9 + i) * ((rub * (1, 1, 1, 2, 2, 3, 3)[i]) % 1.0)) * np.clip(0.5 + 0.8 * drift(f"slip of it{i}", n, 1.6), 0, 2.0)
        y = signal.lfilter(*signal.iirpeak(hz, 6 + i, fs=RATE), V.white(f"nacre{i}", n) * slip)
        out.put(y / (y.std() + 1e-9) * db(m + much) * (pace > 0.02), 0, 4, s)
    # each lance that goes by, from the left to the right
    q = at("brink", 2.9)
    while q < at("brink", 6.4):
        long = r.uniform(0.38, 0.62)
        k = np.arange(V.count(long)) / RATE
        w = band(V.white(f"lance{q:.3f}", len(k)), 70, 420 + 700 * r.random(), 1)
        out.put(swung(w / w.std() * np.sin(np.pi * k / long) ** 2.2, np.linspace(-0.9, 0.9, len(k)) * r.uniform(0.5, 1)), q, -27 + 9 * (q - at("brink", 2.9)) / 3.4 + r.uniform(-3, 2))
        q += r.uniform(0.13, 0.30)
    # it comes through the bottom of the funnel
    k = np.arange(V.count(2.8)) / RATE
    drop = np.sin(TAU * np.cumsum(24 + 30 * np.exp(-k / 0.5)) / RATE) * np.exp(-k / 0.9) * np.clip(k / 0.05, 0, 1)
    out.put(drop + 0.2 * band(np.tanh(3 * drop), 80, 500, 1), at("brink", 1.55), -9)
    out.put(strike(np.array(colour(-11, 32, 160, 6, 7)), 60 + 480 / (1 + V.THIRDS / 60.0), "point of it", rise=0.05, seconds=2.2), at("brink", 1.62), -5)

    # what falls: as much as the simulation says
    fall = np.zeros(n)
    top = max([max((q[1] for q in h.get("rain", ())), default=0) for h in (heard or {}).values()] or [0])
    for name, a, b in shots:
        h = (heard or {}).get(name, {}).get("rain")
        if h and top:
            q = np.array(h)
            k = (t >= begin[name]) & (t < begin[name] + len(S.frames_of(name)) / S.FPS)
            fall[k] = np.sqrt(np.interp(t[k] - begin[name] + a, q[:, 0], gaussian_filter1d(q[:, 1], 3)) / top)
    fall = gaussian_filter1d(fall[::480], 4).repeat(480)[:n] if n % 480 == 0 else np.interp(np.arange(n), np.arange(0, n, 480), gaussian_filter1d(fall[::480], 4))
    body = spread("sand of it", whole, [(0, colour(-32, 60, 900, 6, 6)), (A, colour(-25, 60, 2600, 6, 4)), (B_ - 0.02, colour(-25, 60, 2600, 6, 4)), (B_ + 0.02, colour(-29, 60, 800, 6, 6)), (C - 0.02, colour(-29, 60, 800, 6, 6)), (C + 0.02, colour(-26, 60, 2600, 6, 4)),
                                        (D, colour(-28, 60, 1800, 6, 5)), (whole, colour(-34, 60, 1200, 6, 5))], 0.5)
    out.x += body * (fall * np.exp(0.18 * drift("veils of it", n, 3.0)))[:, None]
    rain = np.stack([grains("rain of it l", n, 1500, 9000), grains("rain of it r", n, 1500, 9000)], 1)
    out.x += rain * fall[:, None] * held((0, -60), (A, -37), (B_ - 0.03, -36), (B_ + 0.03, -46), (C - 0.03, -45), (C + 0.03, -34), (D, -36), (end, -40), (whole, -70)) * np.exp(0.4 * drift("curtains of it", n, 2.2))[:, None]

    # it stops: the whole plain feels it. Then it leans back, and its shell groans like a hull
    k = np.arange(V.count(3.4)) / RATE
    drop = np.sin(TAU * np.cumsum(22 + 34 * np.exp(-k / 0.30)) / RATE) * np.exp(-k / 0.85) * np.clip(k / 0.010, 0, 1)
    out.put(drop + 0.22 * band(np.tanh(3 * drop), 80, 480, 1), at("crest", 10.75), -8)
    hit = strike(np.array(colour(-8, 30, 160, 6, 6)), 60 + 700 / (1 + V.THIRDS / 55.0), "it stops", rise=0.02, seconds=3.0)
    out.put(hit, at("crest", 10.80), -4)
    out.x += db(-10) * valley(Reel(whole).put(hit, at("crest", 10.80)).x, 5.0, "dunes round it", 45, 800)
    y = groan([(0, 17), (0.7, 26), (1.5, 21), (2.2, 15)], 2.2, "hull", ((61, 74, 5, 0), (132, 118, 7, -3), (241, 262, 9, -8), (418, 396, 9, -15)), 0.2, 0.8)
    k = np.arange(len(y)) / RATE
    out.put(y * bell(k, 0.35, 0.7, 2.2), at("crest", 10.9), -17)
    # its door: nine leaves of horn that slide on one another, each shuts its own small noise
    for i in range(9):
        when = 12.55 + 0.165 * i + r.uniform(-0.03, 0.03)
        k = np.arange(V.count(0.62)) / RATE
        w = band(V.white(f"leaf{i}", len(k)), 240 + 40 * i, 1500 + 120 * i, 1)
        rough = 0.35 + 0.65 * np.abs(np.sin(np.pi * np.cumsum(34 + 60 * k / 0.62 + 8 * i) / RATE))
        out.put(w / w.std() * rough * bell(k, 0.08, 0.40, 0.62), at("crest", when), -27 + 0.5 * i, r.uniform(-0.45, 0.45))
        out.put(strike(np.array(colour(-14, 90, 620, 6, 6)) + r.normal(0, 2.5, 29), 30 + 260 / (1 + V.THIRDS / 200.0), f"leaf knock{i}", rise=0.002, seconds=0.9), at("crest", when + 0.24), -13 + 0.4 * i, r.uniform(-0.45, 0.45))
    # and behind it, the sea
    y = sea("breath of it", 3.4)
    k = np.arange(len(y)) / RATE
    out.put(y * (np.clip(k / 0.9, 0, 1) ** 1.5 * np.clip((3.4 - k) / 1.7, 0, 1) ** 1.4)[:, None], at("crest", 12.8), -23)
    # two eyes: everything holds its breath; a heart
    for when, much in ((13.85, -13), (14.21, -17), (14.85, -11), (at("arms", 17.55) - at("crest", 0), -19)):
        k = np.arange(V.count(0.7)) / RATE
        y = np.sin(TAU * np.cumsum(33 + 26 * np.exp(-k / 0.05)) / RATE) * np.exp(-k / 0.16) * np.clip(k / 0.006, 0, 1)
        out.put(y + 0.25 * band(np.tanh(4 * y), 70, 260, 1), at("crest", when), much)

    # its arms: the air they push, then the plain that takes them
    for i, w in sorted(K.SLAM.items(), key=lambda q: q[1]):
        s = at("arms", w + 0.22)
        if s > D + 0.4:
            continue
        tip = K.HOME[i][6]
        side, far = float(np.clip((tip[1] + 7) / 90, -0.85, 0.85)), float(np.hypot(tip[0] - 113, tip[1] + 7))
        much = -float(np.interp(far, (15, 60, 150), (0, 4.5, 11)))
        k = np.arange(V.count(1.15)) / RATE
        u = k / 1.05
        y = band(V.white(f"air{i}", len(k)), 60, 260, 1) / 0.12 * np.clip(u, 0, 1) ** 2.4 + 0.5 * band(V.white(f"air high{i}", len(k)), 260, 1500, 1) / 0.3 * np.clip(u, 0, 1) ** 5
        out.put(swung(y * np.clip((1.15 - k) / 0.08, 0, 1), side * (0.3 + 0.7 * u)), s - 1.06, -29 + much)
        k = np.arange(V.count(3.0)) / RATE
        drop = np.sin(TAU * np.cumsum(23 + 44 * np.exp(-k / 0.22)) / RATE) * np.exp(-k / 0.62) * np.clip(k / 0.006, 0, 1)
        out.put(drop + 0.25 * band(np.tanh(3 * drop), 80, 600, 1), s, -5.5 + much, 0.4 * side)
        hit = strike(np.array(colour(-8, 32, 260, 6, 5)), 45 + 640 / (1 + V.THIRDS / 60.0), f"arm{i}", rise=0.004, seconds=2.6)
        out.put(hit, s, -1.5 + much, 0.7 * side)
        k = np.arange(V.count(3.2)) / RATE                                                          # the sand it throws, then the sand that comes down
        w_ = band(V.white(f"wall{i}", len(k)), 90, 5200, 1)
        out.put(w_ / w_.std() * (np.clip(k / 0.05, 0, 1) * np.exp(-k / 0.42) + 0.16 * np.clip(k / 0.9, 0, 1) * np.exp(-np.maximum(k - 0.9, 0) / 0.8)), s + 0.02, -21 + much, side)
        g = grains(f"comes down{i}", len(k), 1400, 9000)
        out.put(g * np.clip((k - 0.35) / 0.7, 0, 1) * np.clip((3.2 - k) / 1.6, 0, 1), s, -33 + much, side)
        out.x += db(-14 + much) * valley(Reel(whole).put(hit, s).x, 4.0, f"dunes{i}", 45, 900)

    # its cry: it draws its breath, then the conch
    inn, cry = at("roar", 1.5), at("roar", 2.52)
    y = sea("draws its breath", 1.15, breath=0.5)
    k = np.arange(len(y)) / RATE
    out.put(y * (np.clip(k / 0.95, 0, 1) ** 2 * np.clip((1.10 - k) / 0.05, 0, 1))[:, None], inn - 0.08, -16)
    long = 3.7
    y = conch([(0, 34), (0.18, 52), (0.55, 61), (1.3, 64), (2.0, 60), (2.7, 50), (long, 37)], long, "cry", [(0, 9), (0.8, 15), (2.0, 19), (long, 11)])
    g = groan([(0, 30), (0.3, 50), (1.0, 62), (2.0, 57), (long, 36)], long, "cry growl", ((92, 128, 2.5, 0), (240, 330, 3.0, -2), (520, 690, 3.5, -6), (1150, 1500, 3.5, -12), (2500, 3100, 3.0, -21)), 0.75, 0.7)
    k = np.arange(len(y)) / RATE
    y = (y + 0.42 * g) * np.clip(k / 0.09, 0, 1) * np.clip((long - k) / 1.3, 0, 1) ** 1.3
    y = np.stack([y, np.roll(y, 211)], 1)
    out.put(y, cry, -7)
    out.x += db(-10) * valley(Reel(whole).put(y, cry).x, 5.0, "answer", 60, 2000)
    q = spread("breath of the cry", long, [(0, colour(-22, 80, 700, 6, 5)), (0.4, colour(-16, 80, 1800, 6, 5)), (2.4, colour(-17, 80, 2400, 6, 5)), (long, QUIET)], 0.6)
    out.put(q, cry, 2)

    # and we go in. The sea in the shell, nearer and nearer; its teeth that turn, faster and faster; its heart
    long = end - E
    y = sea("into it", long + 0.05, breath=0.42)
    k = np.arange(len(y)) / RATE
    out.put(y * db(-26 + 17 * np.clip(k / long, 0, 1) ** 1.5)[:, None], E)
    y = conch([(0, 28), (0.5 * long, 33), (long, 46)], long, "low in it", [(0, 5), (0.6 * long, 8), (long, 17)], 3.0)
    k = np.arange(len(y)) / RATE
    out.put(y * bell(k, 0.8, 0.10, long) * db(-10 + 8 * k / long), E, -12)
    c, i = 0.3, 0
    while c < long - 0.05:
        u = c / long
        out.put(strike(np.array(colour(-15, 380 + 500 * u, 2400, 7, 6)) + r.normal(0, 3, 29), 12 + 90 / (1 + V.THIRDS / 900.0), f"tooth{i}", rise=0.001, seconds=0.4), E + c, -26 + 15 * u ** 1.5 + r.uniform(-3, 2), (0.75, -0.7, 0.2)[i % 3] * (1 - 0.6 * u))
        c, i = c + 1 / np.interp(u, (0, 0.5, 0.85, 1), (4, 7, 12, 19)) * r.uniform(0.85, 1.15), i + 1
    c = 0.5
    while c < long:
        for d, much in ((0, 0), (0.20, -4)):
            k = np.arange(V.count(0.6)) / RATE
            y = np.sin(TAU * np.cumsum(34 + 30 * np.exp(-k / 0.045)) / RATE) * np.exp(-k / 0.15) * np.clip(k / 0.005, 0, 1)
            out.put(y + 0.3 * band(np.tanh(4 * y), 70, 300, 1), E + c + d, -19 + 11 * c / long + much)
        c += float(np.interp(c / long, (0, 1), (1.05, 0.55)))
    # it shuts: a gulp, then only the sea in it, that dies away
    k = np.arange(V.count(1.25)) / RATE
    gulp = np.sin(TAU * np.cumsum(20 + 60 * np.exp(-k / 0.09)) / RATE) * np.exp(-k / 0.38) * np.clip(k / 0.004, 0, 1)
    out.put(gulp + 0.3 * band(np.tanh(3 * gulp), 80, 700, 1), end - 0.02, -5)
    out.put(strike(np.array(colour(-9, 40, 300, 6, 6)), 40 + 420 / (1 + V.THIRDS / 70.0), "it shuts", rise=0.004, seconds=1.25), end - 0.02, -3)
    y = sea("after it", AFTER, breath=0.12)
    k = np.arange(len(y)) / RATE
    out.put(y * (np.clip(k / 0.1, 0, 1) * np.clip((AFTER - k) / 1.0, 0, 1) ** 1.6)[:, None], end, -24)

    # a hand on the fader: how loud each moment is, in dB
    y = band(out.x, 20, None)
    slam = sorted(at("arms", w + 0.22) for w in K.SLAM.values())
    want = [(0, -40), (1.0, -33), (2.6, -26), (A - 0.15, -20), (A, -17), (at("brink", 1.5), -16), (at("brink", 2.0), -12), (at("brink", 3.5), -10.5), (B_ - 0.05, -8), (B_ + 0.05, -15.5), (at("crest", 9.5), -14.5), (at("crest", 10.70), -15), (at("crest", 10.86), -9),
            (at("crest", 11.7), -15), (at("crest", 12.5), -21), (at("crest", 13.6), -20), (at("crest", 14.2), -23), (at("crest", 15.0), -23), (C + 0.02, -20)]
    for s in slam:
        if s < D:
            want += [(s - 0.35, -17), (s - 0.03, -15), (s + 0.05, -6.5), (s + 0.32, -11)]
    want = [q for q in want if q[0] < D - 0.02]
    want += [(D + 0.02, -25), (cry - 0.12, -18), (cry - 0.02, -30), (cry + 0.02, -28), (cry + 0.16, -7.5), (cry + 1.6, -6.5), (E - 0.1, -9), (E + 0.15, -19), (E + 0.45 * (end - E), -17), (E + 0.8 * (end - E), -12), (end - 0.06, -8), (end + 0.05, -8.5), (end + 0.5, -23), (whole, -48)]
    want = sorted(want)
    was = 10 * np.log10(np.maximum(uniform_filter1d((y ** 2).mean(1), V.count(0.10), mode="nearest")[::48], 1e-10))
    gain = 0.80 * (np.interp(np.arange(len(was)) / 1000, *zip(*want)) - was)
    y = y * db(np.interp(np.arange(n), np.arange(len(gain)) * 48, gaussian_filter1d(np.clip(gain, -40, 24), 12)))[:, None]
    ends = np.clip(t / 0.15, 0, 1) * np.clip((whole - t) / 0.8, 0, 1) ** 1.5
    return limit(y * ends[:, None])
