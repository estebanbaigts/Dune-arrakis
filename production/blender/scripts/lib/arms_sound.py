"""What is heard of the three arms: the shot of each, iron on iron as one loads it, cloth, the ember that wakes. All of it is computed here,
nothing is recorded.

    bank = sounds()                      {name: samples at RATE}; a shot is shot_breaker, shot_needle, shot_rattle
    mix(play, bank)                      the sound of one arm played (arms_play.Play), seconds after it starts"""
from __future__ import annotations

import wave
import zlib
from pathlib import Path

import numpy as np
from scipy import signal

RATE = 48000


def _rng(name):
    return np.random.default_rng(zlib.crc32(name.encode()))


def _t(seconds):
    return np.arange(int(seconds * RATE)) / RATE


def _band(x, lo, hi, order=2):
    return signal.sosfilt(signal.butter(order, (lo, min(hi, 0.47 * RATE)), "bandpass", fs=RATE, output="sos"), x)


def _noise(r, t, lo, hi, decay, attack=0.001):
    return _band(r.normal(0, 1, len(t)), lo, hi) * np.exp(-t / decay) * np.clip(t / attack, 0, 1)


def _ring(r, t, modes, decay, spread=0.006):
    """A struck piece of metal: partials that do not agree, each dying at its own pace."""
    out = np.zeros(len(t))
    for i, f in enumerate(modes):
        out += np.sin(2 * np.pi * f * (1 + spread * r.normal()) * t + r.uniform(0, 6.3)) * np.exp(-t / (decay / (1 + 0.45 * i))) / (1 + 0.55 * i)
    return out * np.clip(t / 0.0006, 0, 1)


def _lay(out, x, at, gain=1.0):
    i = int(at * RATE)
    if i < len(out):
        out[i:i + len(x)] += gain * x[: len(out) - i]


def _norm(x, peak):
    x = x - x.mean()
    x[-240:] *= np.linspace(1, 0, 240)
    return x * peak / max(np.abs(x).max(), 1e-9)


def _far(r, out, seconds, decay, hi):
    """The open desert answers late and dull."""
    t = _t(seconds)
    _lay(out, _noise(r, t, 80, hi, decay, 0.05), 0.02, 0.22)
    for at, g in ((0.19, 0.11), (0.43, 0.06)):
        _lay(out, _noise(r, _t(0.3), 120, 1100, 0.06, 0.008), at + r.uniform(0, 0.03), g)


def shot(kind):
    r = _rng("shot" + kind)
    size = dict(breaker=1.1, needle=1.9, rattle=0.65)[kind]
    out = np.zeros(int(size * RATE))
    t = _t(size)
    low = lambda f0, f1, decay: np.sin(2 * np.pi * np.cumsum(f1 + (f0 - f1) * np.exp(-t / 0.028)) / RATE) * np.exp(-t / decay) * np.clip(t / 0.002, 0, 1)
    if kind == "breaker":                                       # a wave that breaks: a hard crack on a full body
        out += 1.3 * _noise(r, t, 1800, 12000, 0.011, 0.0003) + 1.1 * low(170, 52, 0.085) + 0.9 * _noise(r, t, 220, 2600, 0.055)
        out += 0.16 * _ring(r, t, (930, 2210, 3720, 5380), 0.09) + 0.2 * _noise(r, t, 3000, 9000, 0.12, 0.02)
        _far(r, out, 1.0, 0.24, 1600)
        out = np.tanh(2.1 * out)
    elif kind == "needle":                                      # a whip of light: the crack, then a thread that falls in pitch
        out += 1.6 * _noise(r, t, 2400, 15000, 0.008, 0.0002) + 1.5 * low(150, 38, 0.17) + 1.0 * _noise(r, t, 150, 1900, 0.09)
        f = 1300 + 5600 * np.exp(-t / 0.085)
        zing = np.sin(2 * np.pi * np.cumsum(f) / RATE) + 0.5 * np.sin(2 * np.pi * np.cumsum(f * 1.503) / RATE)
        out += 0.34 * zing * np.exp(-t / 0.16) * np.clip(t / 0.003, 0, 1) + 0.13 * _ring(r, t, (640, 1710, 2980), 0.35)
        _far(r, out, 1.8, 0.55, 1300)
        out = np.tanh(2.0 * out)
    else:                                                       # dry and small, made to be heard sixteen times a second
        out += 1.2 * _noise(r, t, 2000, 10000, 0.007, 0.0003) + 0.7 * low(210, 90, 0.035) + 0.8 * _noise(r, t, 500, 3800, 0.022)
        out += 0.2 * _ring(r, t, (1480, 3150, 4870), 0.035)
        _far(r, out, 0.55, 0.11, 2000)
        out = np.tanh(1.8 * out)
    return _norm(out, dict(breaker=0.82, needle=0.95, rattle=0.62)[kind])


def click(r, modes, decay, grit=0.5, long=0.25):
    t = _t(long)
    return _ring(r, t, modes, decay) + grit * 3 * _noise(r, t, 1500, 9000, 0.004, 0.0002)


def scrape(r, seconds, lo, hi, teeth):
    """Iron dragged on iron: the grain of it, and the little catches."""
    t = _t(seconds + 0.08)
    e = np.sin(np.pi * np.clip(t / seconds, 0, 1)) ** 0.6
    catches = 0.55 + 0.45 * np.sign(np.sin(2 * np.pi * np.cumsum(teeth * (0.7 + 0.6 * t / seconds)) / RATE))
    return e * catches * _band(r.normal(0, 1, len(t)), lo, hi)


def cloth(r, seconds):
    t = _t(seconds)
    e = np.sin(np.pi * np.clip(t / seconds, 0, 1)) ** 1.4
    bumps = np.interp(t, np.linspace(0, seconds, 14), r.uniform(0.2, 1.0, 14))
    return e * bumps * (_band(r.normal(0, 1, len(t)), 350, 2600) + 0.4 * _band(r.normal(0, 1, len(t)), 3000, 8000))


def sounds():
    out = {f"shot_{k}": shot(k) for k in ("breaker", "needle", "rattle")}
    r = _rng("hands")

    out["draw"] = np.zeros(int(0.7 * RATE))
    _lay(out["draw"], cloth(r, 0.45), 0.0, 1.0)
    _lay(out["draw"], click(r, (1900, 3300, 4700), 0.03, 0.4), 0.36, 0.5)
    _lay(out["draw"], click(r, (760, 1640, 2900), 0.05, 0.6), 0.44, 0.7)
    out["away"] = np.zeros(int(0.7 * RATE))
    _lay(out["away"], click(r, (820, 1750, 3100), 0.04, 0.4), 0.0, 0.4)
    _lay(out["away"], cloth(r, 0.55), 0.05, 1.0)
    out["cloth"] = cloth(r, 0.35)
    out["free"] = click(r, (1350, 2870, 4420, 6100), 0.045, 0.7)
    out["empty"] = click(r, (2300, 4100, 6500), 0.015, 0.6, 0.1)
    out["slide"] = scrape(r, 0.17, 900, 5200, 55)
    out["home"] = np.zeros(int(0.45 * RATE))                                             # a full one struck home
    t = _t(0.45)
    out["home"] += np.sin(2 * np.pi * 135 * t) * np.exp(-t / 0.04) + _ring(r, t, (410, 940, 1830, 3050), 0.11) + 2.5 * _noise(r, t, 300, 4500, 0.012, 0.0004)
    out["back"] = np.zeros(int(0.45 * RATE))
    _lay(out["back"], scrape(r, 0.14, 1200, 6500, 90), 0.0, 0.8)
    _lay(out["back"], click(r, (620, 1480, 2760, 4300), 0.07, 0.8), 0.14, 1.0)
    out["snap"] = np.zeros(int(0.45 * RATE))
    _lay(out["snap"], click(r, (890, 2050, 3580, 5600), 0.08, 1.0), 0.0, 1.0)
    _lay(out["snap"], click(r, (520, 1210, 2400), 0.06, 0.5), 0.018, 0.8)
    out["latch"] = click(r, (1700, 3500, 5200), 0.03, 0.6)
    out["rack"] = np.zeros(int(0.4 * RATE))
    _lay(out["rack"], scrape(r, 0.11, 1500, 7000, 70), 0.0, 0.9)
    _lay(out["rack"], click(r, (1050, 2300, 3900), 0.04, 0.5), 0.11, 0.8)
    t = _t(0.75)                                                                         # the ember takes: a rising breath, sparks
    f = 160 + 420 * np.clip(t / 0.45, 0, 1) ** 1.6
    hum = sum(np.sin(2 * np.pi * np.cumsum(f * k) / RATE) / k for k in (1.0, 1.5, 2.02, 3.01))
    env = np.clip(t / 0.3, 0, 1) ** 1.5 * np.exp(-np.clip(t - 0.45, 0, None) / 0.09)
    sparks = _band(r.normal(0, 1, len(t)) * (r.random(len(t)) > 0.996), 1800, 9000) * 7
    out["wakes"] = env * (hum * (0.8 + 0.2 * np.sin(2 * np.pi * 23 * t)) + 0.5 * _band(r.normal(0, 1, len(t)), 500, 3000) + sparks)
    out["whirl"] = np.zeros(int(0.75 * RATE))                                            # the wheel set spinning: teeth, closer and closer
    at, gap = 0.0, 0.085
    while at < 0.6:
        _lay(out["whirl"], click(r, (2100, 3900, 6000), 0.012, 0.4, 0.08), at, 0.5 + 0.5 * at / 0.6)
        at, gap = at + gap, max(gap * 0.86, 0.016)
    t = _t(0.5)                                                                          # what is thrown away lands in the sand
    out["thud"] = np.sin(2 * np.pi * 75 * t) * np.exp(-t / 0.045) + 1.4 * _noise(r, t, 120, 900, 0.05, 0.004) + 0.35 * _noise(r, t, 2500, 8000, 0.11, 0.02)
    out["shell"] = 0.6 * _noise(r, _t(0.2), 900, 5000, 0.03, 0.003) + 0.25 * _ring(r, _t(0.2), (4200, 6900), 0.02)
    loud = dict(draw=0.3, away=0.25, cloth=0.14, free=0.34, empty=0.2, slide=0.24, home=0.55, back=0.45, snap=0.48, latch=0.3, rack=0.38, wakes=0.26,
                whirl=0.34, thud=0.3, shell=0.1)
    for name, peak in loud.items():
        out[name] = _norm(out[name], peak)
    return out


def mix(play, bank):
    out = np.zeros(int((play.long + 0.4) * RATE))
    r = _rng("mix" + play.kind)
    for at, what in play.heard:
        x = bank[f"shot_{play.kind}" if what == "shot" else what]
        if what == "shot":                                                              # never twice the same
            x = signal.resample(x, int(len(x) * r.uniform(0.96, 1.04)))
            _lay(out, bank["shell"], at + (0.95 if play.kind == "needle" else 0.45), r.uniform(0.6, 1.0))
        _lay(out, x, at)
    falls = play.load_from + play.score["store"]["falls"] * play.loads
    _lay(out, bank["thud"], falls + 0.42)
    return np.tanh(out)


def write(path, x):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes())
