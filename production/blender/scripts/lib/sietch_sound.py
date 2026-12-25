"""What is heard of the sietch: the wind on the cliff, the cleft that sings, a court full of people far away, the great door, and drops of water in a very large room.
No music. Each place has its own echo."""
from __future__ import annotations

import numpy as np
from scipy.signal import fftconvolve

import fremen_sound as FS
import thopter_voice as V
from fremen_sound import put
from thopter_voice import RATE, band, drift
from worm_sound import write  # noqa: F401

GUST = [(0, 0.8), (1.2, 1.1), (2.4, 0.7), (4.0, 1.0), (6.0, 0.8), (9.0, 0.9)]
ECHO = dict(mouth=(0.9, 0.10), cleft=(1.7, 0.38), front=(2.6, 0.42), door=(3.0, 0.50), hall=(5.2, 0.75))          # seconds to die, how much of it


def room(seconds, name):
    """How a place answers: two different ears, the high notes die first."""
    n = int(seconds * 1.15 * RATE)
    t = np.arange(n) / RATE
    out = []
    for e in "LR":
        x = V.white(f"room{name}{e}", n)
        y = band(x, 90, 900) * 10 ** (-3 * t / seconds) + 0.55 * band(x, 900, 3200) * 10 ** (-3 * t / (0.62 * seconds)) + 0.22 * band(x, 3200, 9000) * 10 ** (-3 * t / (0.30 * seconds))
        y *= np.clip(t / 0.018, 0, 1)
        out.append(y / np.sqrt((y ** 2).sum()))
    return np.stack(out, 1)


def drop(name, high=1.0):
    """Water that falls in water: a bubble that rings, higher and higher."""
    n = int(0.30 * RATE)
    t, r = np.arange(n) / RATE, V.rng(name)
    f = 620 * high * r.uniform(0.8, 1.5)
    ph = 2 * np.pi * np.cumsum(f * (1 + 1.6 * t / 0.12 * np.exp(-t / 0.2))) / RATE
    ring = np.sin(ph) * np.exp(-t / 0.045) * np.clip(t / 0.003, 0, 1)
    tick = band(r.normal(0, 1, n), 2500, 9000) * np.exp(-t / 0.004)
    return np.roll(ring, int(0.012 * RATE)) + 0.25 * tick


def crowd(n, name):
    """People who speak low, far away: no word can be made out."""
    out = np.zeros(n)
    t = np.arange(n) / RATE
    for i in range(9):
        r = V.rng(f"{name}{i}")
        f0 = r.uniform(95, 190)
        f = f0 * (1 + 0.10 * drift(f"{name}p{i}", n, 1.6) + 0.03 * drift(f"{name}q{i}", n, 6))
        buzz = np.sign(np.sin(2 * np.pi * np.cumsum(f) / RATE)) * 0.5 + 0.4 * V.white(f"{name}b{i}", n)
        syll = np.clip(drift(f"{name}s{i}", n, 5.5), 0, 1) * np.clip(drift(f"{name}l{i}", n, 0.5) + 0.35, 0, 1)
        out += (band(buzz, 260, 780) + 0.35 * band(buzz, 1100, 1900)) * syll * r.uniform(0.5, 1)
    return band(out, 180, 1500) * (0.8 + 0.2 * np.sin(0.7 * t))


def iron(seconds, name):
    """Tons of metal that turn on their hinges: it sticks, slips, and the whole leaf sings of it."""
    n = int((seconds + 0.6) * RATE)
    t, r = np.arange(n) / RATE, V.rng(name)
    k = np.clip(t / seconds, 0, 1)
    speed = np.sin(np.pi * k ** 0.8) ** 0.7
    rate = 11 + 26 * speed * (1 + 0.35 * drift(name + "r", n, 2.2))
    ph = np.cumsum(rate) / RATE
    slips = np.zeros(n)
    hit = np.nonzero(np.diff(np.floor(ph)) > 0)[0]
    slips[hit] = r.uniform(0.3, 1.0, len(hit)) * speed[hit]
    m = int(0.5 * RATE)
    s = np.arange(m) / RATE
    body = sum(a * np.sin(2 * np.pi * f * s + p) * np.exp(-s / d) for f, a, d, p in ((61, 1.0, 0.30, 0), (97, 0.8, 0.26, 1), (143, 0.6, 0.20, 2), (231, 0.45, 0.15, 0.5), (372, 0.28, 0.10, 3), (655, 0.12, 0.06, 1)))
    sing = fftconvolve(slips, body)[:n]
    f = 88 * (1 + 0.22 * k + 0.05 * drift(name + "g", n, 1.1))
    groan = band(np.tanh(3 * np.sin(2 * np.pi * np.cumsum(f) / RATE) + 1.2 * drift(name + "h", n, 40)), 70, 620) * speed * np.clip(0.4 + drift(name + "w", n, 1.4), 0, 1)
    sand = band(V.white(name + "s", n), 1800, 7000) * speed ** 2 * 0.10                                          # it grinds the sand on the sill
    return 0.9 * sing + 0.42 * groan + sand


def blow(low, seconds, name):
    """Something very heavy that comes to rest."""
    n = int(seconds * RATE)
    t = np.arange(n) / RATE
    f = low * (1 + 0.5 * np.exp(-t / 0.05))
    return np.sin(2 * np.pi * np.cumsum(f) / RATE) * np.exp(-t / (0.28 * seconds)) + 0.5 * band(V.white(name, n), 90, 900) * np.exp(-t / 0.06) + 0.22 * np.sin(2 * np.pi * 173 * t) * np.exp(-t / 0.25)


def track(shots, walks, shut):
    """shots: [(name, seconds)]. Stereo, 48 kHz; the echo of a place goes on over the next one."""
    whole = sum(s for _, s in shots)
    n = round(whole * RATE)
    out, at = np.zeros((n, 2)), 0.0
    for name, seconds in shots:
        m = round(seconds * RATE)
        t = np.arange(m + int(0.25 * RATE)) / RATE
        N = len(t)
        x = np.zeros((N, 2))
        left, right = FS.wind(t + 1.5 * len(name), GUST, name + "L"), FS.wind(t + 1.5 * len(name), GUST, name + "R")
        w = np.stack([0.75 * left + 0.25 * right, 0.75 * right + 0.25 * left], 1)
        x += w * dict(mouth=1.0, cleft=0.34, front=0.26, door=0.10, hall=0.0).get(name, 0.3)
        if name == "cleft":                                                     # the rock sings, as a bottle does
            for f, k in ((147, 1.0), (221, 0.5), (296, 0.25)):
                y = band(V.white(f"sing{f}", N), f * 0.96, f * 1.04) * (0.6 + 0.4 * drift(f"singer{f}", N, 0.6))
                x += 0.9 * k * np.stack([y, np.roll(y, 300)], 1)
        if name in walks:
            from fremen_walk import SANDWALK, STAFF
            near, start = dict(cleft=0.95, front=0.55).get(name, 0.5), walks[name]
            for i, (side, a, b, _, _, how) in enumerate(SANDWALK):
                y, q = (FS.step(f"step{i}"), b - 0.03) if how == "step" else (0.9 * FS.drag(f"drag{i}", b - a), a)
                put(x, near * y, q - start, 0.12 if side == "L" else -0.12)
            for i, q in enumerate(STAFF[1:]):
                put(x, near * 0.6 * FS.step(f"staff{i}", 0.8), q[1] - 0.02 - start, -0.3)
            c = near * 0.5 * FS.beats(t, GUST, "cloth" + name)
            x += np.stack([c, 0.85 * np.roll(c, 14)], 1)
        if name in ("front", "door"):
            y = crowd(N, "people")
            x += (0.60 if name == "front" else 0.25) * np.stack([y, np.roll(y, 700)], 1)
        if name == "door":
            put(x, 1.3 * blow(47, 1.2, "bolts"), shut[0] - 0.22, 0.1)
            put(x, 0.62 * iron(shut[1] - shut[0], "leafL"), shut[0], -0.45)
            put(x, 0.55 * iron(shut[1] - shut[0], "leafR"), shut[0] + 0.05, 0.45)
            put(x, 1.6 * blow(38, 1.6, "stop"), shut[1] - 0.08, 0.0)
        if name == "hall":
            r, q = V.rng("dew"), 0.25
            while q < seconds - 0.2:
                put(x, r.uniform(0.25, 1.0) * drop(f"drop{q:.3f}", r.choice([0.8, 1.0, 1.25, 1.5])) * 0.75, q, r.uniform(-0.7, 0.7))
                q += r.uniform(0.10, 0.75)
            y = crowd(N, "hall")
            x += 0.16 * np.stack([y, np.roll(y, 900)], 1)
            low = band(V.white("vault", N), 38, 130) * (0.7 + 0.3 * drift("vaults", N, 0.5))                     # the breath of so much air
            lap = band(V.white("lap", N), 300, 1400) * np.clip(drift("laps", N, 1.3), 0, 1) ** 2
            x += 0.7 * low[:, None] + 0.05 * lap[:, None]
        x *= np.clip(np.minimum(t / 0.05, (seconds + 0.06 - t) / 0.10), 0, 1)[:, None]
        x *= dict(mouth=0.105, cleft=0.085, front=0.080, door=0.165, hall=0.080)[name] / np.sqrt((x ** 2).mean())
        die, much = ECHO[name]
        ir = room(die, name)
        wet = np.stack([fftconvolve(0.7 * x[:, e] + 0.3 * x[:, 1 - e], ir[:, e]) for e in (0, 1)], 1)
        i = round(at * RATE)
        for y in (x, 1.35 * much * wet):
            y = y[: n - i]
            out[i:i + len(y)] += y
        at += seconds
    t = np.arange(n) / RATE
    out *= np.clip(np.minimum(t / 0.6, (whole - t) / 0.9), 0, 1)[:, None]
    return np.tanh(1.15 * out / np.percentile(np.abs(out), 99.9)) * 0.85
