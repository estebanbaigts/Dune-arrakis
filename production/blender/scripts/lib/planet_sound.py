"""The sound of the film of the planet. Nothing is heard in space: what is given here is what an instrument would catch, the very low hum of the planet, then the great storm as it
comes closer; over the regions, the wind of high altitude; over the arena, something that strikes from below; on the map, a needle that draws. All computed. No music.

    track(shots)   shots: [(name, seconds)], one after the other. Stereo, 48 kHz."""
from __future__ import annotations

import numpy as np
from scipy.signal import fftconvolve

import fremen_sound as FS
import thopter_voice as V
from fremen_sound import put
from sietch_sound import blow, room
from thopter_voice import RATE, band, drift
from worm_sound import write  # noqa: F401

GUST = dict(wall=[(0, 0.7), (1.0, 1.15), (2.6, 0.8)], gorges=[(0, 0.9), (0.8, 0.7), (1.9, 1.1), (2.6, 0.9)], spice=[(0, 0.7), (1.4, 1.0), (3.0, 0.8)], arena=[(0, 0.8), (1.2, 0.5), (3.5, 0.35)])


def wide(name, n, low, high):
    return np.stack([band(V.white(name + e, n), low, high) for e in "LR"], 1)


def hum(n, name):
    """The planet: three notes too low to be a tune, that beat against each other."""
    t = np.arange(n) / RATE
    out = np.zeros((n, 2))
    for f, k in ((31.0, 1.0), (43.7, 0.7), (61.3, 0.4), (97.0, 0.12)):
        for e in range(2):
            out[:, e] += k * np.sin(2 * np.pi * np.cumsum(f * (1 + 0.004 * drift(f"{name}{f}{e}", n, 0.3) + 0.0015 * e)) / RATE) * (0.75 + 0.25 * drift(f"{name}{f}k", n, 0.25))
    return out


def track(shots):
    whole = sum(s for _, s in shots)
    n = round(whole * RATE)
    out, at = np.zeros((n + RATE * 4, 2)), 0.0
    for name, seconds in shots:
        N = round((seconds + 0.35) * RATE)
        t = np.arange(N) / RATE
        if name == "space":
            near = np.clip((t / seconds - 0.25) / 0.7, 0, 1) ** 1.6                          # the storm comes
            x = 0.055 * hum(N, "planet") * (0.35 + 0.65 * np.clip(t / 4, 0, 1))[:, None]
            crackle = np.stack([band(np.sign(w) * np.abs(w) ** 5, 900, 5200) for w in (V.white("ionL", N), V.white("ionR", N))], 1)
            x += 0.010 * crackle / crackle.std() * (0.3 + 0.7 * np.clip(drift("ion", N, 0.7), 0, 1) ** 2)[:, None]
            roar = wide("roar", N, 34, 230)
            hiss = wide("hiss", N, 300, 2600)
            x += 0.115 * roar / roar.std() * (near * (0.75 + 0.25 * drift("roars", N, 0.8)))[:, None]
            x += 0.026 * hiss / hiss.std() * (near ** 1.5 * (0.7 + 0.3 * drift("hisses", N, 1.1)))[:, None]
        elif name == "atlas":
            x = 0.042 * hum(N, "map")
            r, q = V.rng("needle"), 0.10 * seconds
            while q < 0.66 * seconds:                                                         # the lines being drawn
                m = int(r.uniform(0.10, 0.34) * RATE)
                k = np.arange(m) / m
                s = band(V.white(f"line{q:.3f}", m), 1500 * r.uniform(0.7, 1.3), 5200) * np.sin(np.pi * k) ** 0.7 * (0.6 + 0.4 * np.sin(2 * np.pi * r.uniform(28, 60) * k))
                put(x, 0.022 * r.uniform(0.4, 1) * s / s.std(), q, r.uniform(-0.7, 0.7))
                q += r.uniform(0.05, 0.18)
            low = wide("calm", N, 60, 420)
            x += 0.012 * low / low.std()
        else:
            a, b = (FS.wind(t + 2.0 * len(name), GUST[name], name + e) for e in "LR")
            x = np.stack([0.8 * a + 0.2 * b, 0.8 * b + 0.2 * a], 1)
            low = wide(name, N, 40, 260)
            x = x / x.std() * dict(wall=0.075, gorges=0.070, spice=0.062, arena=0.040)[name] + 0.050 * low / low.std()
            if name == "gorges":                                                             # the wind that runs between two walls
                for f, k in ((98, 1.0), (147, 0.45)):
                    y = band(V.white(f"walls{f}", N), f * 0.95, f * 1.05) * (0.6 + 0.4 * drift(f"wallk{f}", N, 0.6))
                    x += 0.030 * k * np.stack([y, np.roll(y, 420)], 1) / y.std()
            if name == "arena":
                for q, k in ((0.75, 0.7), (1.62, 0.95), (2.40, 1.25)):                          # it is under there
                    y = blow(36, 1.9, f"under{q}")
                    put(x, 0.42 * k * y / np.abs(y).max(), q, 0.0)
                    s = band(V.white(f"sand{q}", RATE), 700, 5000) * np.exp(-np.arange(RATE) / RATE / 0.25) * np.clip(np.arange(RATE) / RATE / 0.05, 0, 1)
                    put(x, 0.035 * k * s / s.std(), q + 0.06, 0.2)
        x *= np.clip(np.minimum(t / 0.06, (seconds + 0.35 - t) / 0.35), 0, 1)[:, None]
        i = round(at * RATE)
        ir = room(3.4 if name in ("space", "arena", "atlas") else 1.8, name)
        wet = np.stack([fftconvolve(x[:, e], ir[:, e]) for e in (0, 1)], 1)
        for y in (x, 0.30 * wet):
            y = y[: len(out) - i]
            out[i:i + len(y)] += y
        at += seconds
    out = out[:n]
    t = np.arange(n) / RATE
    out *= np.clip(np.minimum(t / 0.8, (whole - t) / 1.0), 0, 1)[:, None]
    return np.tanh(1.1 * out / np.percentile(np.abs(out), 99.9)) * 0.85
