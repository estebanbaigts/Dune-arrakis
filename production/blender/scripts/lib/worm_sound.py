"""The sound of the film of the sandworm. Everything is computed: noise that takes a colour, blows, a voice made of pulses. No recording, no music.

The moments come from the pictures: how the ground swells from worm_motion, the sand and the blocks that fall from the simulation itself (film_sandworm writes them in
heard.json). A great noise is felt in the ground at once and comes through the air much later: here the plain groans, something strikes from below, and the roar only
grows until the wave of sand is on us; there the film cuts, and we hear it from the dunes.

    track(shots, heard)   the sound of the whole film, stereo, 48 kHz. shots: (name, first frame, last frame) one after the other, in frames of the event
"""
from __future__ import annotations

import numpy as np
from scipy import signal
from scipy.ndimage import gaussian_filter1d, uniform_filter1d

import thopter_voice as V
from thopter_sound import limit, pan
from thopter_voice import RATE, TAU, band, bed, db, drift, path

FPS = 24
QUIET = (-150,) * 29
AFTER = 1.6                                                # seconds that the sound lasts in the dark, once the last picture is gone


def colour(peak, low, high, up=9.0, down=6.0):
    """Levels in thirds of octave: `peak` dB in each from low to high, then so many dB less for each octave."""
    f = V.THIRDS
    return tuple(peak - up * np.maximum(np.log2(low / f), 0) - down * np.maximum(np.log2(f / high), 0))


def spread(name, seconds, sheets, much=0.35, low=160):
    """A bed of noise, wide: the low notes in the middle, the rest different in each ear."""
    sheets = sorted(sheets)
    a, b = bed(seconds, sheets, name), bed(seconds, sheets, name + " other")
    both = band(a, None, low, 1)
    a, b = a - both, band(b, low, None, 1)
    k = np.sqrt(1 / (1 + much ** 2))
    return np.stack([both + k * (a + much * b), both + k * (a - much * b)], 1)


def strike(*a, **k):
    """A blow on earth and stone: nothing in it rings but the lowest notes."""
    return V.blow(*a, tones=90, **k)


def valley(x, seconds, name, low=60, high=2600):
    """What the ring of dunes sends back: long, dull, from everywhere."""
    n = V.count(seconds)
    t = np.arange(n) / RATE
    h = np.stack([band(V.white(name + c, n), low, high, 1) * np.exp(-6.9 * t / seconds) * np.clip(t / 0.05, 0, 1) for c in "lr"], 1)
    h /= np.sqrt((h ** 2).sum(0))
    x = x if x.ndim == 2 else np.stack([x, x], 1)
    return np.stack([signal.fftconvolve(x[:, c], h[:, c])[: len(x)] for c in range(2)], 1)


def grains(name, n, low, high, rare=3):
    """Sand that rains: noise made of separate clicks."""
    w = V.white(name, n)
    w = band(np.sign(w) * np.abs(w) ** rare, low, high, 2)
    return w / w.std()


def groan(points, seconds, name, throat, breath=0.35, torn=0.5):
    """A voice without words: pulses of a throat as wide as a street. points: (second, Hz); throat: (Hz at the start, Hz at the end, how narrow, dB) for each hollow that rings."""
    n = V.count(seconds)
    t = np.arange(n) / RATE
    f = path(points, t) * 2 ** (0.10 * drift(name + "p", n, 6.0) + 0.05 * drift(name + "q", n, 17.0))
    turn = np.cumsum(f) / RATE
    k = turn % 1.0
    pulse = (np.exp(-9.0 * k) - 0.111) * (1 + torn * np.sign(np.sin(np.pi * turn + 0.6)) * 0.45) * np.exp(0.35 * drift(name + "a", n, 14.0))       # one out of two is weaker: it growls
    noise = V.white(name, n) * (0.25 + 0.75 * np.exp(-5.0 * k)) * breath
    out = np.zeros(n)
    for i, (a, b, narrow, much) in enumerate(throat):
        g = np.linspace(0, 1, n)
        for hz, share in ((a, 1 - g), (b, g)):                                       # each hollow changes its note as the mouth opens
            y = signal.lfilter(*signal.iirpeak(hz, narrow, fs=RATE), pulse + noise)
            out += db(much) * share * y / (y.std() + 1e-9)
    return np.tanh(1.1 * out / out.std())                                            # as full as a throat, not as sharp as a click


class Reel:
    """The sound of the whole film, layer after layer."""

    def __init__(self, seconds):
        self.n = V.count(seconds)
        self.t = np.arange(self.n) / RATE
        self.x = np.zeros((self.n, 2))

    def put(self, y, at, level=0.0, side=0.0):
        y = pan(y, side) if y.ndim == 1 else y
        a = V.count(at)
        y, a = (y[-a:], 0) if a < 0 else (y, a)
        m = min(len(y), self.n - a)
        if m > 0:
            self.x[a:a + m] += db(level) * y[:m]
        return self


def track(shots, heard=None, to_side=None):
    """to_side(x, y, z, second): where a place is for the ear, -1 left .. 1 right, in the shot of this moment."""
    starts = np.concatenate([[0], np.cumsum([b - a + 1 for _, a, b in shots])]) / FPS
    names = [q[0] for q in shots]
    when = {n: starts[i] for i, n in enumerate(names)}
    event = {n: shots[i][1] / FPS for i, n in enumerate(names)}
    end = starts[-1]
    out = Reel(end + AFTER)
    t, n = out.t, out.n
    whole = end + AFTER
    r = V.rng("moments")
    A = when.get("crest", end)                                                       # the first cut: the wave of sand is on us
    B, C = when.get("under", end), when.get("face", end)
    held = lambda *p: db(path([(a, b + 200.0) for a, b in p], t, False) - 200.0)[:, None]     # a level in dB, moment by moment

    # the desert, before anything
    wind = spread("wind", whole, [(0, colour(-47, 160, 420, 6, 5)), (3.0, colour(-52, 160, 420, 6, 5)), (A, colour(-56, 160, 420)), (B, colour(-46, 160, 700, 6, 5)), (C, colour(-41, 160, 900, 6, 5)), (end, colour(-38, 160, 1200, 6, 5))])
    out.x += wind * np.exp(0.30 * drift("gusts", n, 0.8))[:, None]

    if "near" in names:
        # the ground: felt more than heard, and it is never even; a little of it is torn, so that a small loudspeaker has it too
        low = bed(whole, sorted([(0, colour(-58, 26, 44, 9, 10)), (0.7, colour(-48, 26, 44, 9, 10)), (1.7, colour(-34, 26, 50, 9, 9)), (2.9, colour(-23, 26, 60, 9, 8)), (A, colour(-20, 26, 70, 9, 8)), (A + 1.5, colour(-25, 26, 60, 9, 9)),
                          (B, colour(-29, 26, 60, 9, 9)), (B + 2.0, colour(-25, 26, 60, 9, 9)), (C, colour(-29, 26, 60, 9, 9)), (end, colour(-25, 26, 70, 9, 9)), (whole, QUIET)]), "ground")
        low = low * np.exp(0.42 * drift("tremor", n, 6.5) + 0.25 * drift("tremor slow", n, 1.7) - 0.12)
        low = low + 0.30 * band(np.tanh(9 * low), 70, 420, 1)
        out.put(low, 0)
        # the sand jumps on it, like rice on a drum
        out.x += np.stack([grains("rice l", n, 1900, 8500), grains("rice r", n, 1900, 8500)], 1) * held((0, -90), (0.8, -66), (1.8, -48), (2.9, -37), (A - 0.4, -35), (A - 0.1, -34), (A + 0.1, -70), (whole, -90)) * np.exp(0.5 * drift("jumps", n, 9.0))[:, None]
        # the crust breaks: closer and closer, louder and louder; each crack blows its dust
        peaks = np.array(colour(-13, 50, 260, 7, 5)) - 3 * (np.arange(29) % 2)
        dies = 26 + 230 / (1 + (V.THIRDS / 90.0))
        for i, u in enumerate(np.sort(r.random(17) ** 0.55)):
            at = 0.95 + 2.05 * u
            heavy = -19 + 17 * u + r.uniform(-4, 2)
            y = strike(peaks + r.normal(0, 3, 29), dies * r.uniform(0.7, 1.6), f"crack{i}", rise=0.003, seconds=1.0)
            side = r.uniform(-0.8, 0.8)
            out.put(y, at, heavy, side)
            m = V.count(1.1)
            k = np.arange(m) / RATE
            out.put(band(V.white(f"dust{i}", m), 260, 2400 + 1600 * u, 1) * (k / 0.12) ** 2 * np.exp(2 * (1 - k / 0.12)), at + 0.05, heavy - 21, side)
        # it comes through. First from below, in the ground
        m = V.count(3.2)
        k = np.arange(m) / RATE
        hz = 25 + 41 * np.exp(-k / 0.42)
        drop = np.sin(TAU * np.cumsum(hz) / RATE) * np.exp(-k / 0.95) * np.clip(k / 0.012, 0, 1)
        drop = drop + 0.22 * band(np.tanh(3 * drop), 90, 500, 1)
        burst = event["near"] + 3.10
        out.put(drop, burst, -6.5)
        out.put(strike(np.array(colour(-9, 32, 130, 6, 8)), 60 + 520 / (1 + V.THIRDS / 60.0), "through", rise=0.02, seconds=2.4), burst + 0.03, -3)
        # then the roar through the air: dull and far, and it opens as the wave comes near; it is on us at the cut
        out.x += spread("roar", whole, [(0, QUIET), (burst, QUIET), (burst + 0.25, colour(-33, 45, 130, 6, 8)), (burst + 0.9, colour(-29, 45, 300, 6, 7)), (A - 0.55, colour(-26, 45, 900, 6, 6)), (A - 0.16, colour(-19.5, 45, 2600, 6, 5)),
                                        (A - 0.02, colour(-15.5, 45, 5200, 6, 4)), (A + 0.03, colour(-24, 45, 800, 6, 5)), (A + 0.9, colour(-30, 45, 500, 6, 6)), (A + 2.5, QUIET), (whole, QUIET)], 0.5) * np.exp(0.22 * drift("roar waves", n, 11.0))[:, None]
        hit = strike(np.array(colour(-7, 30, 240, 6, 4.5)), 45 + 780 / (1 + V.THIRDS / 55.0), "the wave", rise=0.006, seconds=3.6)
        out.put(hit, A - 0.045, 0.5)
        out.x += db(-11) * valley(Reel(whole).put(hit, A - 0.045).x, 4.5, "far dunes", 45, 900)

    # what falls: as much as the simulation says, near or far as the camera is
    fall = np.zeros(n)
    if heard and heard.get("rain"):
        q = np.array(heard["rain"])
        e = np.interp(np.concatenate([np.full(int((starts[i + 1] - starts[i]) * 100 + 0.5), 0.0) + np.arange(int((starts[i + 1] - starts[i]) * 100 + 0.5)) / 100 + event[m] for i, m in enumerate(names)]), q[:, 0], q[:, 1])
        e = gaussian_filter1d(e, 12) / max(q[:, 1].max(), 1e-9)
        fall = np.interp(t, np.arange(len(e)) / 100, np.sqrt(e))
        fall *= np.clip((end + 0.25 - t) / 0.35, 0, 1)
        if "crest" in names:                                                             # the sand gives way to its voice
            fall *= 1 - 0.45 * np.clip((t - A - 2.3) / 0.7, 0, 1) * np.clip((A + 5.9 - t) / 1.2, 0, 1)
    if "crest" in names or "under" in names:
        body = spread("sand far", whole, [(0, colour(-26, 70, 700, 6, 6)), (B - 0.02, colour(-26, 70, 800, 6, 6)), (B + 0.02, colour(-25, 60, 2600, 6, 4)), (C - 0.02, colour(-26, 60, 2600, 6, 4)), (C + 0.02, colour(-31, 60, 900, 6, 6)), (whole, colour(-31, 60, 900, 6, 6))], 0.5)
        out.x += body * (fall * (t > A - 0.02) * np.exp(0.18 * drift("sheets", n, 3.0)))[:, None]
        rain = np.stack([grains("rain l", n, 1500, 9000), grains("rain r", n, 1500, 9000)], 1)
        out.x += rain * fall[:, None] * held((0, -120), (A, -46), (B - 0.03, -44), (B + 0.03, -33), (C - 0.03, -32), (C + 0.03, -46), (end, -44), (whole, -60)) * np.exp(0.4 * drift("veils", n, 2.2))[:, None]
        # the blocks: the largest, when they are seen to fall
        for i, (at, x, y, z, size) in enumerate(sorted((heard or {}).get("fell", ()), key=lambda q: -q[4])[:70]):
            for m, a, b in shots:
                if m != "near" and a / FPS <= at < (b + 1) / FPS:
                    s = when[m] + at - event[m]
                    y_ = strike(np.array(colour(-14, 34, 110, 6, 7)) + r.normal(0, 2, 29), 40 + 420 / (1 + V.THIRDS / 60.0), f"block{i}", rise=0.008, seconds=1.6)
                    out.put(y_, s, -15 + 9 * np.log2(max(size, 1.0) / 6.0) + (3 if m == "under" else 0), 0.0 if to_side is None else float(np.clip(to_side(x, y, z, at), -0.9, 0.9)))

    # its voice, from the dunes: long, low, it goes round the plain
    hollows = ((74, 98, 3.0, 0), (170, 236, 4.0, -5), (330, 470, 5.0, -10), (720, 980, 5.0, -19), (1500, 1900, 4.0, -30))
    if "crest" in names:
        m = 4.4
        y = groan([(0, 21), (0.5, 31), (1.5, 39), (2.5, 35), (3.4, 26), (m, 18)], m, "call", hollows)
        k = np.arange(len(y)) / RATE
        y = band(y * np.clip(k / 0.5, 0, 1) ** 1.5 * np.clip((m - k) / 1.3, 0, 1) ** 1.3, 30, 1300, 1)
        at = when["crest"] + 1.7
        out.put(y, at, -7)
        out.x += db(-9) * valley(Reel(whole).put(y, at).x, 5.5, "ring", 60, 900)
    if "under" in names:
        # the hide over our heads: rings that rub against each other, by fits and starts, as great ropes do
        m = C - B + 0.4
        q = V.count(m)
        k = np.arange(q) / RATE
        for i, (hz, level) in enumerate(((118, -19), (187, -21), (301, -25), (478, -29), (840, -35))):
            pace = 9 + 6 * drift(f"rub{i}", q, 0.9)
            turn = np.cumsum(np.clip(pace, 2.0, 26)) / RATE
            slip = np.exp(-14 * (turn % 1.0)) * np.clip(0.4 + 0.9 * drift(f"slip{i}", q, 1.3), 0, 2.2)
            y = signal.lfilter(*signal.iirpeak(hz, 9, fs=RATE), V.white(f"hide{i}", q) * slip)
            out.put(y / y.std() * np.clip(k / 0.4, 0, 1) * np.clip((m - k) / 0.5, 0, 1), B, level, (-0.5, 0.45, -0.15, 0.7, -0.7)[i])
        y = groan([(0, 24), (1.2, 27), (2.6, 23), (m, 20)], m, "belly", ((58, 66, 2.5, 0), (120, 145, 3.5, -4), (260, 300, 4.0, -12)), 0.25, 0.3)
        out.put(y * np.clip(k / 1.0, 0, 1) * np.clip((m - k) / 0.7, 0, 1), B, -6)
    if "face" in names:
        m = end - C
        q = V.count(m + 0.02)
        k = np.arange(q) / RATE
        # it draws its breath: the air rushes past us into the mouth, higher and higher, then nothing for an instant
        turn = m - 1.45
        air = spread("breath", m + 0.02, [(0, colour(-40, 120, 300, 6, 5)), (0.6 * turn, colour(-29, 160, 700, 6, 5)), (turn - 0.10, colour(-22, 200, 1700, 6, 5)), (turn + 0.02, QUIET), (m + 0.02, QUIET)], 0.6)
        out.put(air, C)
        # its teeth ring in the wind
        for i in range(34):
            hz, a = float(np.exp(r.uniform(np.log(1900), np.log(7200)))), r.uniform(0.15, 0.97) * turn
            j = np.arange(V.count(0.9)) / RATE
            y = (np.sin(TAU * hz * j) + 0.4 * np.sin(TAU * hz * 2.76 * j) * np.exp(-j / 0.05)) * np.exp(-j / r.uniform(0.09, 0.30)) * np.clip(j / 0.002, 0, 1)
            out.put(y, C + a, -47 + 8 * a / turn + r.uniform(-4, 3), r.uniform(-0.85, 0.85))
        # and it roars
        m2 = 1.45 + 0.35
        y = groan([(0, 30), (0.25, 52), (0.8, 64), (1.45, 50), (m2, 38)], m2, "roar of it", ((92, 128, 2.5, 0), (240, 330, 3.0, -2), (520, 690, 3.5, -5), (1150, 1500, 3.5, -11), (2500, 3100, 3.0, -19)), 0.75, 0.7)
        j = np.arange(len(y)) / RATE
        y = y * np.clip(j / 0.10, 0, 1) * np.clip((m2 - j) / 0.35, 0, 1) ** 2
        out.put(y, C + turn, -4.5)
        out.x += db(-9) * valley(Reel(whole).put(y, C + turn).x, 3.6, "last", 60, 2200)

    # a hand on the fader: how loud each moment is, in dB. The plain holds its breath just before it bursts, the mouth too before it roars
    y = band(out.x, 20, None)
    want = []
    if "near" in names:
        want += [(0, -42), (0.9, -34), (2.0, -22), (burst - 0.22, -15), (burst - 0.10, -30), (burst - 0.03, -30), (burst + 0.05, -9), (burst + 0.6, -14), (A - 0.6, -13), (A - 0.12, -9.5), (A, -6)]
    if "crest" in names:
        want += [(A + 0.02, -6), (A + 0.55, -9.5), (A + 1.5, -18), (A + 2.5, -18), (A + 3.4, -12.5), (A + 4.6, -15), (B - 0.1, -20)]
    if "under" in names:
        want += [(B, -18), (B + 1.6, -15), (C - 1.0, -17), (C - 0.1, -21)]
    if "face" in names:
        turn = end - 1.45
        want += [(C, -25), (turn - 0.5, -17), (turn - 0.12, -13), (turn - 0.02, -34), (turn + 0.03, -34), (turn + 0.16, -7.5), (end - 0.1, -5.5), (end + 0.05, -7)]
    want += [(end + 0.3, -16), (whole, -48)]
    was = 10 * np.log10(np.maximum(uniform_filter1d((y ** 2).mean(1), V.count(0.10), mode="nearest")[::48], 1e-10))
    gain = 0.85 * (np.interp(np.arange(len(was)) / 1000, *zip(*sorted(want))) - was)
    y = y * db(np.interp(np.arange(n), np.arange(len(gain)) * 48, gaussian_filter1d(np.clip(gain, -40, 24), 12)))[:, None]
    ends = np.clip(t / 0.15, 0, 1) * np.clip((whole - t) / 0.9, 0, 1) ** 1.5
    return limit(y * ends[:, None])


def write(file, x):
    """16 bits, with the noise that keeps the quiet ends clean."""
    from scipy.io import wavfile
    d = np.random.default_rng(1).random((2, *x.shape)).astype(np.float32)
    wavfile.write(file, RATE, np.int16(np.clip(np.round(x * 32766 + d[0] - d[1]), -32768, 32767)))
