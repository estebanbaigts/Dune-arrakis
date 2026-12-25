"""What is heard of the Fremen: the wind over the sand, cloth that beats, a step, a sole that drags, then nothing: the worm must hear no rhythm.
Each sound falls when the picture shows it (steps of fremen_walk.SANDWALK, gusts of film_fremen.GUST)."""
from __future__ import annotations

import numpy as np

import thopter_voice as V
from thopter_voice import RATE, band, db, drift
from worm_sound import grains, write  # noqa: F401  (write: for the film)


def curve(t, points):
    return np.interp(t, [p[0] for p in points], [p[1] for p in points])


def wind(t, gusts, name, near=1.0):
    """Air, low and round, with the grains it carries higher up; more of both in a gust."""
    n = len(t)
    g = curve(t, gusts)
    slow = 0.75 + 0.25 * drift(name + "slow", n, 0.7)
    low = band(V.white(name + "low", n), 70, 420) * g ** 1.4 * slow
    whine = band(V.white(name + "whine", n), 480, 900, 3) * np.clip(g - 0.6, 0, 1) ** 1.6
    sand = band(V.white(name + "sand", n), 3800, 9500) * g ** 2.4 * (0.6 + 0.4 * drift(name + "hiss", n, 3.0))
    return near * (0.55 * low + 0.24 * whine + 0.055 * sand)


def beats(t, gusts, name, much=1.0):
    """The cloak: dull blows of cloth, never at the same interval."""
    r, out, at = V.rng(name), np.zeros(len(t)), 0.2
    while at < t[-1] - 0.3:
        g = float(np.interp(at + t[0], [p[0] for p in gusts], [p[1] for p in gusts]))
        m = int(r.uniform(0.07, 0.16) * RATE)
        k = np.arange(m) / m
        x = r.normal(0, 1, m) * np.sin(np.pi * k ** 0.45) ** 2 * np.exp(-3.0 * k)
        x = band(np.pad(x, (0, 400)), 110 * r.uniform(0.8, 1.4), 1500 * r.uniform(0.7, 1.3))
        i = int(at * RATE)
        x = x[: len(out) - i]
        out[i:i + len(x)] += much * (0.25 + 0.75 * g ** 2) * r.uniform(0.35, 1.0) * x
        at += r.uniform(0.13, 0.55) / (0.4 + g)
    return out


def step(name, weight=1.0):
    """A boot that sinks: the sand gives way, then runs back."""
    n = int(0.55 * RATE)
    t, r = np.arange(n) / RATE, V.rng(name)
    sink = band(r.normal(0, 1, n), 160, 1300) * np.clip(t / 0.025, 0, 1) * np.exp(-t / 0.075)
    run = band(r.normal(0, 1, n), 2200, 7500) * np.clip(t / 0.09, 0, 1) * np.exp(-t / 0.13) * (0.5 + 0.5 * np.clip(r.normal(0.4, 0.8, n), 0, 2))
    body = np.sin(2 * np.pi * 58 * t) * np.exp(-t / 0.055) * np.clip(t / 0.012, 0, 1)
    return weight * (0.75 * sink + 0.28 * run + 0.22 * body)


def drag(name, seconds):
    """A sole pushed along: a long hiss that comes and goes."""
    n = int((seconds + 0.2) * RATE)
    t, r = np.arange(n) / RATE, V.rng(name)
    e = np.sin(np.pi * np.clip(t / seconds, 0, 1)) ** 0.7
    return e * (0.42 * band(r.normal(0, 1, n), 700, 3000) + 0.22 * band(r.normal(0, 1, n), 3000, 8500)) * (0.7 + 0.3 * drift(name, n, 14.0))


def track(shots, steps, staff, gusts):
    """shots: [(name, act, start in the act, seconds)], in the order of the film. Stereo, 48 kHz."""
    whole = sum(s for *_, s in shots)
    n = round(whole * RATE)
    out, at = np.zeros((n, 2)), 0.0
    for name, act, start, seconds in shots:
        m = round(seconds * RATE)
        t = np.arange(m + int(0.2 * RATE)) / RATE
        g = [(q - start, v) for q, v in gusts]
        left, right = wind(t, g, "windL"), wind(t + 0.0, g, "windR")
        mid = 0.5 * (left + right)
        x = np.stack([0.7 * left + 0.3 * mid, 0.7 * right + 0.3 * mid], 1)
        close = dict(soles=0.35, walk=0.8, trio=0.6, eyes=1.0).get(name, 0.7)
        cloth = close * beats(t, g, act + name)
        x += np.stack([cloth, 0.85 * np.roll(cloth, 14)], 1) * 0.9
        if act == "walk":
            near = dict(soles=1.6, walk=0.75).get(name, 0.7)
            for i, (side, a, b, _, _, how) in enumerate(steps):
                y, q = (step(f"step{i}"), b - 0.03) if how == "step" else (drag(f"drag{i}", b - a) * 0.9, a)
                side = 0.12 if side == "L" else -0.12
                put(x, near * y, q - start, side)
            for i, q in enumerate(staff[1:]):
                put(x, near * 0.6 * step(f"staff{i}", 0.8), q[1] - 0.02 - start, -0.3)
        if name == "eyes":                                                    # behind the mask: a breath, in and out
            for a, d, k in ((0.15, 0.95, 1.0), (1.45, 1.05, 0.7)):
                u = np.clip((t - a) / d, 0, 1)
                air = band(V.white(f"breath{a}", len(t)), 480 if k == 1 else 320, 1700 if k == 1 else 1100) * np.sin(np.pi * u) ** 1.3 * 0.42 * k
                x += air[:, None]
        k = np.clip(np.minimum(t / 0.05, (seconds + 0.05 - t) / 0.10), 0, 1)[:, None]
        i = round(at * RATE)
        x = (x * k)[: n - i]
        out[i:i + len(x)] += x
        at += seconds
    t = np.arange(n) / RATE
    out *= np.clip(np.minimum(t / 0.6, (whole - t) / 0.7), 0, 1)[:, None]
    low = np.sin(2 * np.pi * 31 * t + 1.5 * np.sin(2 * np.pi * 0.21 * t)) * np.clip((t - 0.72 * whole) / (0.2 * whole), 0, 1) * np.clip((whole - t) / 0.8, 0, 1)    # far below, something listens
    out += 0.16 * np.abs(out).max() * low[:, None]
    return np.tanh(1.15 * out / np.percentile(np.abs(out), 99.95)) * 0.85


def put(x, y, at, side=0.0):
    i, j = round(at * RATE), 0
    if i < 0:
        i, j = 0, -i
    y = y[j:j + max(len(x) - i, 0)]
    if len(y):
        x[i:i + len(y)] += np.stack([y * (1 - side), y * (1 + side)], 1)
