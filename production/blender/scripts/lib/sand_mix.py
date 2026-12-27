"""What is heard in the film of the Lame and the Rafale: their real sounds (lib/lame_sound.py, lib/rafale_sound.py), at their own speed, set on the
pictures and heard from the camera. At every moment one recording leads, a second one at most is laid under it."""
from __future__ import annotations

import math

import numpy as np
from scipy.ndimage import uniform_filter1d

import lame_sound as L
import rafale_sound as A
from recordings import RATE, Tape, curve, endless, heard, master, peak
from sand_film import FPS

TAIL = 1.6                                                                                 # seconds of black at the end


def held(x, loud):
    """Brought to a loudness (dB), that of its strongest moments."""
    p = np.sort(uniform_filter1d(x ** 2, int(0.3 * RATE)).clip(0))[-max(int(0.3 * len(x)), RATE // 4):]
    return x * 10 ** (loud / 20) / math.sqrt(float(p.mean()))


def cut(x, a, b=None, begin=0.03, end=0.12):
    x = x[int(a * RATE): None if b is None else int(b * RATE)].copy()
    n, m = max(int(begin * RATE), 1), max(int(end * RATE), 1)
    x[:n] *= np.linspace(0, 1, n) ** 2 * (3 - 2 * np.linspace(0, 1, n))
    x[-m:] *= np.linspace(1, 0, m)
    return x


def round_(x, seconds):
    """A sound that goes round for ever, for so many seconds."""
    n = int(seconds * RATE)
    return np.tile(x, n // len(x) + 1)[:n]


def seen(shot, ride, a, b, more=0.0):
    """Where a machine is from the camera: times, (to the right, ahead, up) in metres; the last instant holds on for `more` seconds."""
    X = np.arange(a, b + 1e-6, 1 / 48)
    out = []
    for t in X:
        c, lead = ride.at(t), shot.rides[0].at(t)
        eye, look, *_ = shot.camera(t, lead)
        d = np.array(look, float) - np.array(eye, float)
        go = d / np.linalg.norm(d)
        right = np.cross(go, (0, 0, 1))
        right /= np.linalg.norm(right)
        p = np.array([c["x"], c["y"], c["z"] + 0.6]) - np.array(eye, float)
        out.append((p @ right, p @ go, p @ np.cross(right, go)))
    P, X = np.array(out), X - a
    if more:                                                                               # it goes on as it went
        v = (P[-1] - P[-7]) / (X[-1] - X[-7])
        P, X = np.concatenate([P, [P[-1] + v * more]]), np.r_[X, X[-1] + more]
    return X, P


def film(cuts):
    """cuts: [(name, shot, from, to)], the film in order. Gives the samples, stereo, and when each shot begins."""
    start, at = {}, 0.0
    for name, _, a, b in cuts:
        start[name] = at
        at += b - a
    end, whole = at, at + TAIL
    T, S = Tape(whole), {n: (s, a, b) for n, s, a, b in cuts}
    n = int(whole * RATE)
    t = np.arange(n) / RATE
    when = lambda name, x: start[name] + x - S[name][1]                                    # a second of a shot, in the film

    def moving(x, name, ride=0, loud=-17, ref=5.0, more=0.0, wet=0.10, bed=False):
        s, a, b = S[name]
        X, P = seen(s, s.rides[ride], a, b, more)
        y = heard(held(x[: int((b - a + more) * RATE)], loud), X, P, ref=ref)
        T.lay(y, start[name], 1.0, wet=wet, bed=bed)

    wind = curve(t, (0, 1.0), (1.2, 0.5), (start["leap"], 0.8), (start["spin"], 0.7), (start["four"], 0.5), (end - 1.0, 0.7), (end, 1.0), (whole, 0.0))
    for side in (-1, 1):
        T.lay(wind * peak(endless("wind", n, 0.5, 9.8, 1.5, 0.0 if side > 0 else 4.0)), 0, 0.10, 0.85 * side, 0, True)

    # --- the Lame: it warns, its wheel digs, it leaps; one recording for the whole shot
    T.lay(held(cut(L.leave(), 0.0, 5.4, 0.02, 1.0), -15), when("wake", 0.35), 1.0, -0.10, 0.12)
    T.lay(held(cut(L.dig(), 0.2, 1.9, 0.05, 0.7), -23), when("wake", 2.10), 1.0, 0.15, 0.10)
    k = S["carve"][2] - S["carve"][1]
    T.lay(held(cut(L.ride(), 0.6, 0.6 + k + 0.35, 0.45, 0.25), -16), start["carve"] - 0.15, 1.0, 0.0, 0.08)
    moving(cut(L.jump(), 2.35, 2.35 + S["leap"][2] - S["leap"][1] + 0.2, 0.10, 0.35), "leap", loud=-14, ref=7.0, more=0.2, wet=0.25)

    # --- the Rafale: the propeller catches, pushes, flies over the flat; the skates under it
    T.lay(held(cut(A.start(), 1.15, 1.15 + 3.6, 0.05, 0.9), -16), start["spin"], 1.0, 0.10, 0.12)
    T.lay(held(cut(A.leave(), 1.2, 1.2 + 2.3, 0.35, 0.8), -17), when("spin", 2.0), 1.0, 0.0, 0.10)
    k = S["four"][2] - S["four"][1]
    T.lay(held(cut(A.flight(), 0.6, 0.6 + k + 0.3, 0.30, 0.25), -17), start["four"] - 0.10, 1.0, 0.0, 0.08)
    T.lay(held(cut(round_(A.glide(), k), 0.0, k, 0.2, 0.15), -23), start["four"], 1.0, 0.0, 0.04)
    a, b = S["cross"][1:]
    X, P = seen(S["cross"][0], S["cross"][0].rides[0], a, b)
    near = X[np.argmin((P ** 2).sum(1))]
    go = max(5.75 - near, 0)                                                               # the recording is at its strongest 5.75 s in
    x = cut(A.pass_by(), go, go + b - a + 0.6, 0.10, 0.6)
    pan = np.clip(np.interp(np.arange(len(x)) / RATE, X, P[:, 0] / np.linalg.norm(P, axis=1)), -0.9, 0.9)
    q = (pan + 1) * math.pi / 4
    T.lay(held(x, -13.5)[:, None] * np.stack([np.cos(q), np.sin(q)], 1) * 1.414, start["cross"], 1.0, wet=0.12)
    T.lay(held(cut(A.carve(), 0.0, 1.9, 0.02, 0.5), -19), start["cross"] + near - 0.55, 1.0, 0.25, 0.10)

    # --- both, into the sun
    k = S["both"][2] - S["both"][1] + TAIL
    moving(cut(round_(L.ALL["lame_engine"](), k), 0, k, 0.25, 0.9), "both", 1, loud=-17, ref=4.0, more=TAIL, wet=0.15)
    moving(cut(round_(A.ALL["rafale_wind"](), k), 0, k, 0.25, 0.9), "both", 0, loud=-18, ref=4.0, more=TAIL, wet=0.15)

    x = master(T.mixed(), loud=-16, hold=0.5)
    m = int(0.9 * RATE)
    x[-m:] *= (np.linspace(1, 0, m) ** 1.5)[:, None]
    return x, start, end


def frames_of(cuts):
    """The pictures of the film in order: (shot, number)."""
    return [(name, i) for name, _, a, b in cuts for i in range(round(a * FPS), round(b * FPS))]
