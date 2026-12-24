"""The sounds of the ornithopter, one by one: a clunk, a motor that spins up, a ratchet, a turbine, a stroke of the wings ...

The first voice was made of pure notes: it rang like bells and wailed like a siren. This one is built on measures. A video was
given as the model ("Dune Ornithopter start // sound redesign", by ricoo_prod). Nothing of it is taken; it was measured: the
colour of each layer in thirds of octave, the path of each whistle, the weight, the rhythm and the dying away of each blow. Every
sound here is computed from those numbers, out of noise and of tones that live. thopter_sound.py places them on our own film.

Levels are in dB (0: full scale), thirds of octave go from 25 Hz to 16 kHz.
"""
from __future__ import annotations

import zlib

import numpy as np
from scipy import signal
from scipy.interpolate import CubicSpline, PchipInterpolator

RATE = 48000
TAU = 2 * np.pi
THIRDS = 1000 * 2 ** (np.arange(-16, 13) / 3)
_WIDTH = THIRDS * (2 ** (1 / 6) - 2 ** (-1 / 6))


# ------------------------------------------------------------------ tools ---
def rng(name):
    return np.random.default_rng(zlib.crc32(name.encode()))


def db(x):
    return 10 ** (np.asarray(x, float) / 20)


def count(seconds):
    return int(round(seconds * RATE))


def clock(seconds):
    return np.arange(count(seconds)) / RATE


def white(name, n):
    return rng(name).standard_normal(n)


def band(x, low, high, order=2):
    """Keeps what lies between two frequencies (None: no limit on this side)."""
    kind, f = ("bandpass", (low, high)) if low and high else (("highpass", low) if low else ("lowpass", high))
    return signal.sosfiltfilt(signal.butter(order, f, kind, fs=RATE, output="sos"), x, axis=0)


def tint(x, levels):
    """White noise that takes a colour: so many dB in each third of octave."""
    n = len(x)
    f = np.fft.rfftfreq(n, 1 / RATE)
    g = np.asarray(levels, float) - 10 * np.log10(_WIDTH / (RATE / 2))
    o = np.log2(np.maximum(f, 1.0) / 1000)
    c = np.log2(THIRDS / 1000)
    y = np.interp(o, c, g) - 9 * np.maximum(c[0] - o, 0) - 60 * np.maximum(o - c[-1], 0)
    return np.fft.irfft(np.fft.rfft(x) * db(y), n)


def bed(seconds, sheets, name):
    """A background that slides from one colour to the next: sheets = [(second, thirds of octave)]."""
    n, t = count(seconds), clock(seconds)
    w = white(name, n)
    at = np.array([a for a, _ in sheets], float)
    if len(at) == 1:
        return tint(w, sheets[0][1])
    out = np.zeros(n)
    for i, (_, levels) in enumerate(sheets):
        k = np.interp(t, at, np.eye(len(at))[i])
        if k.any():
            out += k * tint(w, levels)
    return out


def drift(name, n, pace):
    """A smooth random curve of strength 1 that changes its mind `pace` times a second."""
    k = int(np.ceil(n / RATE * pace)) + 5
    v = rng(name).standard_normal(k)
    return CubicSpline(np.arange(k), v)(np.arange(n) / RATE * pace + 1.5) / 0.83


def path(points, t, log=True):
    """A curve through (second, value): no wave between the points, the ends hold."""
    a = np.array(points, float)
    if len(a) == 1:
        return np.full(len(t), a[0, 1])
    v = np.log(a[:, 1]) if log else a[:, 1]
    y = PchipInterpolator(a[:, 0], v)(np.clip(t, a[0, 0], a[-1, 0]))
    return np.exp(y) if log else y


def fade(t, start, end, rise=0.03, fall=0.05):
    """1 between two moments, with soft ends."""
    s = lambda k: np.clip(k, 0, 1) ** 2 * (3 - 2 * np.clip(k, 0, 1))
    return s((t - start) / rise) * s((end - t) / fall)


def whistle(pitch, level, name, wander=6.0, flicker=2.5, pace=9.0, rough=0.0):
    """One tone that lives. pitch: Hz at each sample; level: dB at each sample (loudness, not height); wander: cents; flicker: dB;
    rough: how much it is torn, 25 to 60 times a second, as a motor under load is."""
    n = len(pitch)
    f = pitch * 2 ** (wander / 1200 * drift(name + "p", n, pace))
    a = db(np.broadcast_to(level, (n,)) + flicker * drift(name + "a", n, 1.6 * pace))
    if rough:
        a = a * np.exp(rough * (drift(name + "r", n, 55.0) - 0.5 * rough))
    return np.sqrt(2) * a * np.sin(TAU * np.cumsum(f) / RATE + rng(name).uniform(0, TAU))


def blow(peaks, dies, name, rise=0.0015, seconds=0.4, scatter=1.5, tones=700):
    """Something that is struck: every third of octave has its own height (dB) and its own time to die (milliseconds, to 1/e). It rings below `tones` (Hz)."""
    n, t = count(seconds), clock(seconds)
    r = rng(name)
    f = np.fft.rfftfreq(n, 1 / RATE)
    o = np.log2(np.maximum(f, 1.0) / 1000) * 3
    w = np.fft.rfft(r.standard_normal(n))
    out = np.zeros(n)
    for i, (c, p, d) in enumerate(zip(THIRDS, peaks, dies)):
        if p is None or p < -90:
            continue
        e = np.exp(-np.maximum(t - rise, 0) / (d / 1000)) * np.clip(t / rise, 0, 1) ** 2
        a = db(p + scatter * r.standard_normal())
        if c < tones:                                                   # low notes: a tone or two, so that the blow has a body
            q = c * 2 ** (r.uniform(-0.14, 0.14, 2))
            y = np.sqrt(2) * (0.8 * np.sin(TAU * q[0] * t + r.uniform(0, TAU)) + 0.6 * np.sin(TAU * q[1] * t + r.uniform(0, TAU)))
        else:
            y = np.fft.irfft(w * np.clip(1.5 - np.abs(o - (i - 16)), 0, 1) ** 0.5, n)
            y = y / y.std()
        out += a * e * y
    return out


# ----------------------------------------------- colours that were measured ---
#            25   31   39   50   62   79   99  125  157  198  250  315  397  500  630  794   1k 1.3k 1.6k   2k 2.5k 3.2k   4k   5k 6.3k   8k  10k 12.7 16k
STANDBY = (-64, -56, -52, -58, -57, -47, -49, -50, -46, -54, -52, -52, -58, -57, -58, -56, -55, -55, -57, -54, -53, -55, -53, -53, -51, -51, -53, -51, -54)
AWAKE = (-68, -66, -60, -56, -52, -46, -47, -40, -42, -36, -32, -37, -38, -43, -44, -46, -49, -50, -51, -54, -54, -54, -56, -56, -60, -63, -70, -72, -77)
MOTOR = (-64, -60, -54, -48, -45, -42, -42, -34, -35, -31, -29, -33, -32, -33, -34, -35, -33, -37, -42, -46, -46, -47, -49, -52, -56, -63, -65, -67, -70)
MOTORS = (-60, -56, -53, -47, -44, -46, -39, -33, -37, -33, -37, -35, -36, -35, -38, -40, -38, -37, -40, -39, -34, -43, -44, -49, -45, -41, -37, -44, -55)
FIRE = (-64, -58, -53, -48, -48, -48, -42, -40, -38, -36, -37, -37, -36, -36, -33, -37, -33, -36, -38, -39, -34, -41, -39, -37, -34, -31, -28, -35, -48)
CLOSE = (-35, -35, -33, -37, -37, -39, -39, -37, -39, -37, -33, -37, -36, -37, -38, -35, -39, -37, -37, -37, -37, -38, -39, -40, -37, -29, -31, -29, -42)
SPEED = (-31, -30, -30, -29, -29, -30, -31, -31, -34, -32, -33, -34, -32, -32, -34, -34, -35, -36, -36, -38, -39, -38, -39, -41, -43, -44, -44, -46, -46)
BEAT = (-35, -33, -30, -31, -30, -28, -29, -30, -29, -29, -29, -34, -33, -32, -32, -32, -33, -36, -38, -39, -40, -41, -44, -46, -48, -49, -50, -53, -61)
ROAR = (-44, -42, -39, -36, -33, -32, -31, -31, -32, -32, -32, -33, -33, -33, -34, -35, -37, -39, -42, -45, -47, -50, -52, -54, -56, -57, -58, -62, -70)


# ---------------------------------------------------------------- the blows ---
def clunk(name="clunk", weight=0.0):
    """The big contactor: a slam, then the two jumps of the lever. weight: dB."""
    slam = (None, None, -50, -47, -44, -40, -44, -40, -34, -23, -7, -6, -14, -26, -23, -19, -35, -29, -29, -29, -29, -29, -32, -36, -33, -36, -32, -38, -52)
    die = (9, 9, 9, 20, 22, 25, 23, 29, 23, 17, 15, 17, 11, 9, 6, 6, 5, 4, 4, 3, 4, 4, 4, 4, 3, 3, 4, 3, 3)
    jump = (None, None, None, None, None, -50, -48, -43, -42, -31, -17, -20, -31, -46, -41, -41, -48, -49, -48, -47, -46, -51, -52, -50, -53, -56, -58, -61, -67)
    out = np.zeros(count(0.6))
    for at, table, d in ((0.0, slam, die), (0.044, jump, np.multiply(die, 0.8)), (0.072, jump, die)):
        y = blow(table, d, f"{name}{at}", rise=0.004 if at == 0 else 0.007, seconds=0.45)
        k = count(at)
        out[k:k + len(y)] += y
    return db(weight) * out


def tick(name, bright=0.0):
    """A small relay, a grain of metal: 5.3 and 2.9 kHz, gone in five thousandths of a second."""
    levels = [None] * 16 + [-46, -45, -46, -46, -42, -39, -43, -34, -43, -47, -45, -47, -50]
    dies = [5] * 16 + [4, 4, 4, 3, 6, 8, 5, 8, 7, 6, 5, 6, 6]
    n, t = count(0.12), clock(0.12)
    ring = sum(a * np.exp(-t / d) * np.sin(TAU * f * t) for f, d, a in ((5420 * rng(name).uniform(0.97, 1.03), 0.011, 0.030), (2905, 0.012, 0.018)))
    return db(bright) * (blow(levels, dies, name, 0.0008, 0.12) + ring[:n] * np.clip(t / 0.001, 0, 1))


def snap(name):
    """A click right at the ear, almost only air."""
    levels = [None] * 18 + [-46, -44, -40, -39, -38, -34, -30, -33, -31, -29, -24]
    return blow(levels, [2] * 29, name, 0.0005, 0.06)


def cog(name, weight=0.0):
    """One tooth of the big gear that turns the wings outwards: a dull knock around 230 Hz."""
    levels = (None, None, None, -46, -44, -39, -38, -31, -28, -22, -19, -26, -24, -25, -27, -32, -27, -29, -36, -41, -41, -42, -43, -46, -46, -52, -54, -58, -64)
    dies = (30, 30, 30, 30, 34, 40, 36, 34, 25, 24, 13, 12, 10, 14, 12, 8, 6, 5, 5, 5, 4, 4, 4, 4, 4, 4, 4, 4, 4)
    return db(weight) * blow(levels, dies, name, 0.014, 0.35)


def ratchet(name, seconds=0.42, weight=0.0):
    """Teeth that run past a catch while the air lets go: the leaves of a wing are tried."""
    n, t = count(seconds + 0.25), clock(seconds + 0.25)
    tooth = [None] * 17 + [-34, -35, -32, -33, -31, -29, -27, -29, -30, -29, -28, -47]
    dies = [5] * 17 + [6, 6, 4, 4, 5, 5, 5, 6, 5, 6, 5, 4]
    r = rng(name)
    out = np.zeros(n)
    at = 0.0
    while at < seconds:
        y = blow(tooth, dies, f"{name}{at:.3f}", 0.004, 0.10) * db(r.normal(-2.0, 2.6))
        k = count(at)
        m = min(len(y), n - k)
        out[k:k + m] += y[:m]
        at += r.choice((0.035, 0.040, 0.075, 0.080), p=(0.3, 0.2, 0.25, 0.25))
    hiss = tint(white(name + "hiss", n), [-90] * 20 + [-46, -44, -43, -42, -40, -38, -36, -37, -58])
    return db(weight) * (out + hiss * fade(t, 0.0, seconds + 0.03, 0.05, 0.05))


def clank(name, weight=0.0, push=1.0):
    """A heavy part that seats itself: a low push, then plates that chatter and one note at 2.6 kHz. push: how much of the first."""
    n, t = count(0.5), clock(0.5)
    plate = (None, None, None, None, None, -36, -37, -33, -35, -32, -27, -28, -28, -30, -29, -28, -32, -29, -27, -23, -23, -30, -29, -28, -27, -27, -30, -32, -40)
    dies = (40, 40, 40, 40, 40, 40, 30, 25, 25, 20, 12, 12, 12, 12, 10, 8, 8, 5, 4, 5, 8, 5, 5, 4, 4, 5, 5, 5, 5)
    out = np.zeros(n)
    for at, g in ((0.0, -1.0), (0.034, -5.0), (0.068, -2.0), (0.092, 0.0), (0.130, -3.0)):
        y = blow(plate, dies, f"{name}{at}", 0.003, 0.3) * db(g)
        k = count(at)
        out[k:k + len(y)] += y[:n - k]
    push = push * 0.17 * np.exp(-((t - 0.085) / 0.030) ** 2) * np.sin(TAU * 74 * t) + 0.05 * np.exp(-((t - 0.10) / 0.05) ** 2) * np.sin(TAU * 41 * t + 1.0)
    ring = fade(t, 0.0, 0.16, 0.01, 0.05) * (0.040 * np.sin(TAU * 2622 * t) + 0.018 * np.sin(TAU * 2060 * t))
    return db(weight) * (out + push + ring)


# ------------------------------------------------------ motors and whistles ---
def spin_up(seconds, name, start=205.0, end=512.0, rise=0.62, weight=0.0, rough=0.42):
    """An electric motor that wakes: the note climbs and swells when it goes through 420 Hz, where the hull answers; then it holds.
    rough: how much it is torn; a pump that lifts a load is hardly a note."""
    t = clock(seconds)
    k = np.clip(t / rise, 0, 1)
    f = start * (end / start) ** (0.45 * k + 0.55 * k * k * (3 - 2 * k))
    body = 8.0 * np.exp(-(np.log2(f / 418) / 0.13) ** 2)
    level = -30 + body - 4.0 * np.clip(0.18 - t, 0, 1) / 0.18
    on = fade(t, 0.0, seconds, 0.06, 0.30)
    y = whistle(f, level, name + "1", 9, 2.6, 11, rough) + whistle(2 * f, level - 9 + 5 * k, name + "2", 9, 3.0, 11, 0.8 * rough) + whistle(3.02 * f, level - 22, name + "3", 14, 3.0, 12, 0.3)
    skirt = band(white(name + "n", len(t)), 60, 2400)                    # the air it moves, coloured by the same body
    skirt = signal.sosfilt(signal.butter(2, (330, 560), "bandpass", fs=RATE, output="sos"), skirt)
    return db(weight) * on * (y + 0.030 * skirt / skirt.std() * db(0.7 * body))


def motors(seconds, name, stops=None, second=None):
    """The motors of the hinges at work, low and grainy. stops: when the light one runs down; second: when the big one joins in."""
    t = clock(seconds)
    stops = seconds if stops is None else stops
    down = np.exp(-np.maximum(t - stops, 0) / 0.55)                      # runs down like something heavy
    gone = fade(t, 0.0, stops + 0.34, 0.10, 0.18)
    out = np.zeros(len(t))
    for i, (f, level) in enumerate(((449.5, -30), (899, -36), (710, -36), (1800, -50), (2249, -50))):
        out += gone * whistle(f * down, level, f"{name}a{i}", 4, 2.6, 8, 0.18)
    held = fade(t, 0.0, seconds, 0.15, 0.03)
    for i, (f, level) in enumerate(((513, -29.5), (1024, -36), (268, -34), (229, -36), (2790, -56))):
        out += held * whistle(np.full(len(t), f), level, f"{name}b{i}", 5, 2.8, 8, 0.20)
    if second is not None:
        late = fade(t, second, seconds, 0.05, 0.03)
        for i, (f, level) in enumerate(((1021, -33), (1140, -41), (1490, -45), (995, -39), (893, -43))):
            out += late * whistle(np.full(len(t), f), level, f"{name}c{i}", 6, 3.0, 10, 0.25)
    return out


def servo(seconds, name, weight=0.0):
    """What an electric motor sings when its current is chopped: thin, high, up as it hurries, down as it brakes."""
    t = clock(seconds)
    k = t / seconds
    up = np.interp(k, (0, 0.38, 1.0), (0, 1, 0))
    up = up * up * (3 - 2 * up)
    out = np.zeros(len(t))
    for i, (f, g, level) in enumerate(((6330, 0.19, -43), (4640, 0.09, -49), (9330, 0.13, -60), (10450, 0.12, -62), (13870, 0.15, -53), (12300, 0.13, -62))):
        out += whistle(f * 2 ** (g * up) * np.where(k > 0.38, 2 ** (-0.35 * np.maximum(k - 0.38, 0)), 1.0), level + 3.0 * up - 9.0 * np.clip((k - 0.45) / 0.3, 0, 1), f"{name}{i}", 3, 2.0, 7)
    squeal = 2560 * 2 ** (0.13 * np.clip(k * 6, 0, 1) + 0.028 * drift(name + "s", len(t), 9.0))
    out += whistle(squeal, -45 - 3.0 * k, name + "s1", 5, 4.0, 14) + whistle(squeal * 1.052, -51, name + "s2", 8, 4.5, 14)
    return db(weight) * out * fade(t, 0.0, seconds, 0.10, 0.25)


def chopper(t, points, name, weight=0.0):
    """The bright line of the current that drives the turbine; it glides wherever `points` leads it, a few pale ones beside it."""
    f = path([(a, h) for a, h, _ in points], t)
    level = path([(a, v) for a, _, v in points], t, log=False)
    on = fade(t, points[0][0], points[-1][0], 0.06, 0.10)
    return db(weight) * on * (whistle(f, level, name, 2, 3.0, 6) + whistle(f * 1.135, level - 8, name + "b", 2, 3.0, 6) + whistle(f * 1.29, level - 13, name + "c", 2, 3.0, 6))


def choir(t, points, voices, name, weight=0.0):
    """The rotors of the turbine: many thin notes that climb together. points: [(second, speed)], speed 1 = as measured when the wings
    start. voices: [(Hz, dB)]."""
    speed = path(points, t)
    on = fade(t, points[0][0], points[-1][0], 0.10, 0.12)
    return db(weight) * on * sum(whistle(f * speed, level, f"{name}{i}", 1.5, 2.2, 5) for i, (f, level) in enumerate(voices))


def swarm(t, start, end, name, weight=0.0, low=4600, high=13500, many=16):
    """Thin electric lines, faint, that cross each other: some climb, some fall, each for a second or so. The hair of the turbine."""
    r = rng(name)
    out = np.zeros(len(t))
    for i in range(many):
        a = start + (end - start - 0.5) * (i + r.uniform(0, 1)) / many
        b = min(a + r.uniform(0.7, 1.7), end)
        f = low * (high / low) ** r.uniform(0, 1)
        slope = r.choice((-0.30, -0.18, 0.12, 0.22, 0.35)) * r.uniform(0.6, 1.2)      # octaves in a second
        k = slice(max(int(a * RATE), 0), min(int(b * RATE), len(t)))
        u = t[k] - a
        if len(u):
            out[k] += fade(t[k], a, b, 0.12, 0.18) * whistle(f * 2 ** (slope * u), r.uniform(-50, -41), f"{name}{i}", 2, 2.5, 6)
    return db(weight) * out


FIRST = ((1872, -27), (1371, -34), (2836, -42), (3318, -46), (4048, -43), (7785, -40), (8205, -40), (8573, -36), (9120, -42), (10440, -45), (11500, -42), (12900, -36))
SECOND = ((3688, -37), (2752, -41), (8240, -60), (10050, -61), (13800, -58), (14650, -50), (15800, -52))
KINDLE = ((1720, -42), (2230, -43), (2590, -45), (4560, -47), (6380, -42), (7300, -38))


def engine(speed, name, harmonics, weight=0.0):
    """One engine: a note too low to be named, heard by its harmonics, which breathe together. speed: turns per second at each sample;
    harmonics: {rank: dB}."""
    n = len(speed)
    f = speed * 2 ** (7 / 1200 * drift(name, n, 6.0))
    return db(weight) * sum(whistle(k * f, level, f"{name}{k}", 0.0, 2.4, 6, 0.12) for k, level in harmonics.items())


# two of them, never quite in tune: 70 and 76.5 turns per second
PAIR = ((70.4, {2: -35, 3: -28.5, 4: -28, 5: -40, 6: -36, 7: -46, 8: -48, 9: -48, 10: -50, 12: -51}), (76.6, {3: -27, 4: -40, 5: -39, 6: -39, 7: -46, 8: -50, 9: -49, 10: -51}))


def murmur(t, points, name, wander=48.0):
    """A note that is almost a voice: it never holds quite still. points: (second, Hz, dB)."""
    f = path([(a, h) for a, h, _ in points], t)
    level = path([(a, v) for a, _, v in points], t, log=False)
    on = fade(t, points[0][0], points[-1][0], 0.12, 0.20)
    return on * (whistle(f, level - 3.0, name, wander, 4.5, 14, 0.45) + whistle(f * 1.006, level - 5, name + "b", 1.4 * wander, 5.0, 19, 0.5))


def igniter(name, weight=0.0):
    """A spark in the pipe: a breath of 12 thousandths of a second between 3 and 14 kHz."""
    levels = [None] * 12 + [-29, -27, -28, -33, -29, -30, -33, -35, -32, -34, -29, -30, -29, -26, -24, -28, -38]
    return db(weight) * blow(levels, [8] * 12 + [8, 8, 7, 5, 5, 5, 5, 4, 5, 6, 5, 5, 6, 8, 9, 6, 8], name, 0.006, 0.12)


# ---------------------------------------------------------------- the wings ---
def flap(name, weight=0.0):
    """The stroke down at full speed: five waves at 127 Hz that swell in 9 thousandths of a second and are gone in 14. Peak at 0.05 s."""
    r = rng(name)
    t = clock(0.14) - 0.05
    f = 127 * 2 ** r.normal(0, 0.045)
    e = np.exp(-0.5 * (t / np.where(t < 0, 0.0090 * r.uniform(0.9, 1.15), 0.0135 * r.uniform(0.85, 1.2))) ** 2)
    return db(weight) * 0.61 * e * np.sin(TAU * f * t + np.pi / 2 + r.normal(0, 0.5))


def thud(name, weight=0.0):
    """The stroke up: one single wave around 30 Hz, felt more than heard, and the shorter one that it breaks into. Middle at 0.05 s."""
    r = rng(name)
    t = clock(0.13) - 0.05
    w = 0.0062 * r.uniform(0.80, 1.25)
    y = -(t / w) * np.exp(0.5 - 0.5 * (t / w) ** 2)                      # a push, then a pull ...
    y = y + 0.40 * np.exp(-0.5 * ((t - 3.3 * w) / (0.9 * w)) ** 2)       # ... and the air that comes back
    y = y + 0.42 * np.exp(-0.5 * ((t - 0.002) / 0.011) ** 2) * np.sin(TAU * 71 * r.uniform(0.88, 1.12) * t + r.uniform(0, TAU))
    return db(weight) * 0.39 * r.choice((1, 1, -1)) * y


def sweep(name, seconds=0.20, weight=0.0):
    """One slow stroke of a wing fifteen metres long: it bites the air, pushes, then its leaves flutter. Middle at 0.4 of its length."""
    r = rng(name)
    n = count(seconds * 1.9)
    t = np.arange(n) / RATE / seconds                                   # 0 .. 1.9 strokes
    bite = 0.20 * np.exp(-0.5 * ((t - 0.16) / 0.075) ** 2) * np.sin(TAU * 152 * r.uniform(0.93, 1.07) * t * seconds + r.uniform(0, TAU))
    bite += 0.11 * np.exp(-0.5 * ((t - 0.62) / 0.12) ** 2) * np.sin(TAU * 128 * r.uniform(0.93, 1.07) * t * seconds + r.uniform(0, TAU))
    push = 0.30 * np.exp(-0.5 * ((t - 0.42) / np.where(t < 0.42, 0.13, 0.20)) ** 2) * np.sin(TAU * 58 * r.uniform(0.9, 1.1) * t * seconds + r.uniform(0, TAU))
    deep = tint(white(name + "d", n), [-25, -23, -22, -21, -21, -22, -25, -28, -31, -35, -41] + [-90] * 18) * np.exp(-0.5 * ((t - 0.5) / 0.28) ** 2)
    cloth = tint(white(name + "c", n), [-90] * 7 + [-30, -29, -27, -26, -27, -26, -26, -28, -28, -30, -33, -35, -38, -40, -40, -42, -46, -50, -54, -58, -62, -70])
    shiver = np.clip(1 + 0.42 * drift(name + "s", n, 38.0), 0.15, None)      # the leaves
    return db(weight) * (bite + push + deep + cloth * shiver * np.exp(-0.5 * ((t - 0.62) / np.where(t < 0.62, 0.28, 0.24)) ** 2))


FLUTTER = ((170, 380, ((20.0, 0.13), (32.0, 0.36))), (380, 1500, ((32.0, 0.39), (35.15, 0.11))), (1500, 6500, ((32.0, 0.28), (35.15, 0.10))))


def purr(x, t, pace=1.0, much=1.0):
    """The flutter of the rotors: everything between 170 and 6500 Hz swells and sinks 32 times a second, all together, like one big engine.
    pace: 1 at full speed, at each sample."""
    turn = np.cumsum(np.broadcast_to(pace, (len(t),))) / RATE
    out = x.copy()
    for low, high, rates in FLUTTER:
        m = np.ones(len(t))
        for f, d in rates:
            m = m * (1 + much * d * np.sin(TAU * f * turn))
        out += (m - 1) * band(x, low, high)
    return out


def puffs(turn, name, weight=0.0):
    """A second rhythm, quicker than the first: at each whole number of `turn` the leaves cut the air, a round puff of hiss, a breath below."""
    n = len(turn)
    p = turn % 1.0
    k = np.minimum(p, 1 - p)                                             # how far from the nearest one, in turns
    strength = db(2.4 * rng(name).standard_normal(int(turn.max()) + 3))[np.round(turn).astype(int)]
    hiss = tint(white(name, n), [-90] * 15 + [-70, -58, -52, -50, -49, -49, -47, -45, -44, -43, -42, -41, -42, -48])
    breath = tint(white(name + "low", n), [-90] * 7 + [-46, -40, -35, -34, -35, -35, -35, -35, -35, -36, -39, -42, -46, -54] + [-90] * 8)
    return db(weight) * strength * (hiss * np.exp(-0.5 * (k / 0.150) ** 2) + breath * np.exp(-0.5 * (k / 0.170) ** 2))
