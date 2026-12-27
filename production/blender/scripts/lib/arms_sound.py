"""What is heard of the three arms, from real recordings only (lib/recordings.py): real shots, the pump of a real gun, a ratchet, a vise, a match.

    bank = sounds()                      {name: samples at RATE}; a shot is shot_breaker, shot_needle, shot_rattle
    mix(play, bank)                      the sound of one arm played (arms_play.Play), seconds after it starts"""
from __future__ import annotations

from pathlib import Path

import numpy as np
from scipy import signal

import recordings
from recordings import RATE, clock, curve, endless, lay, peak, pile, press, rng, take, warp


def prompt(x, floor=0.12):
    """Without the silence before it: a click is heard when the hand does it."""
    return x[max(0, int(np.argmax(np.abs(x) > floor * np.abs(x).max())) - int(0.003 * RATE)):]


def shot(kind):
    if kind == "breaker":                                       # three at a time: a dry crack, a chest behind it
        return press(pile((0.0, take("ar", 0.012, 0.80, 0.92, 45, None, 0.0004, 0.45), 1.0), (0.0, take("magnum", 3.135, 3.70, 0.88, 40, 9000, 0.0006, 0.4), 0.55), (0.0, take("chain", 0.292, 0.56, 0.72, 40, 2500, 0.001, 0.2), 0.45)), 1.7)
    if kind == "needle":                                        # one, and the whole valley answers
        body = take("rail", 0.0, 0.9, 0.75, 26, 1800, 0.001, 0.3)
        body = body * np.exp(-clock(len(body) / RATE)[: len(body)] / 0.16)
        return press(pile((0.0, take("sauer", 1.245, 3.4, 0.80, 35, None, 0.0004, 1.4), 1.0), (0.0, take("echo", 0.225, 2.4, 0.72, 28, 9000, 0.0008, 1.6), 0.6), (0.0, body, 0.8)), 1.7)
    return press(pile((0.0, take("nine", 0.143, 0.62, 1.05, 80, None, 0.0004, 0.35), 1.0), (0.0, take("m16", 0.030, 0.30, 0.95, 70, 9000, 0.0006, 0.2), 0.45), (0.0, take("chain", 0.602, 0.72, 0.95, 50, 3000, 0.001, 0.08), 0.35)), 1.6)


def sounds():
    out = {f"shot_{k}": shot(k) for k in ("breaker", "needle", "rattle")}
    opens, closes = take("pump", 1.36, 1.62, 0.92, 90, None, 0.004, 0.08), take("pump", 2.68, 2.98, 0.90, 60, None, 0.004, 0.10)
    click = take("socket", 0.105, 0.24, 1.0, 120, None, 0.001, 0.05)
    small = take("tighten", 0.012, 0.13, 1.1, 200, None, 0.001, 0.04)
    ring = take("vise", 0.17, 0.62, 0.95, 150, None, 0.0008, 0.25)
    rub, rub2 = take("rubbed", 1.55, 2.0, 0.95, 120, 9000, 0.06, 0.2), take("rubbed", 2.05, 2.55, 0.9, 120, 9000, 0.1, 0.2)
    drop = take("stomp", 0.0, 0.40, 1.15, 45, 1500, 0.001, 0.25)
    out["draw"] = pile((0.0, rub, 0.9), (0.30, small, 0.35), (0.42, closes, 0.45))
    out["away"] = pile((0.0, click, 0.4), (0.06, rub2, 1.0), (0.42, take("flaps", 0.62, 0.95, 0.8, 90, 7000, 0.01, 0.2), 0.35))
    out["cloth"] = rub2
    out["free"] = pile((0.0, click, 1.0), (0.018, small, 0.5))
    out["empty"] = take("powder", 5.965, 6.12, 1.05, 200, None, 0.002, 0.06)                 # the hammer falls on nothing
    out["slide"] = take("visearm", 0.02, 0.36, 1.25, 150, None, 0.01, 0.10)
    out["home"] = pile((0.0, closes, 0.8), (0.045, drop, 0.8), (0.045, click, 0.5))
    out["back"] = pile((0.0, opens, 0.8), (0.10, take("visearm", 0.14, 0.40, 1.2, 150, None, 0.004, 0.1), 0.4), (0.18, click, 0.5))
    out["snap"] = pile((0.0, ring, 0.8), (0.0, closes, 0.5), (0.008, drop, 0.4))
    out["latch"] = pile((0.0, small, 1.0), (0.05, click, 0.4))
    out["rack"] = pile((0.0, opens, 1.0), (0.17, closes, 0.9))
    out["wakes"] = pile((0.0, take("match", 0.09, 0.80, 0.80, 150, 12000, 0.004, 0.45), 0.8), (0.16, take("torch", 0.0, 0.5, 0.55, 35, 6000, 0.05, 0.5), 0.7))      # the ember takes
    t = clock(0.80)                                                                        # the barrels set spinning: teeth, closer and closer
    faster, swell = curve(t, (0, 0.6), (0.6, 1.8), (0.8, 2.1)), curve(t, (0, 0.5), (0.5, 1.0), (0.8, 0.0))
    teeth = [peak(warp(endless(k, int(2.4 * RATE), a, b, 0.1), faster)[: len(t)] * swell) for k, a, b in (("hoist", 0.0, 3.0), ("stopwatch", 10.75, 12.0))]
    out["whirl"] = pile((0.0, teeth[0], 0.7), (0.0, teeth[1], 0.5))
    out["thud"] = pile((0.0, take("step", 0.0, 0.42, 0.62, 45, 7000, 0.004, 0.25), 1.0), (0.0, drop, 0.35))            # what is thrown away lands in the sand
    out["shell"] = take("shells", 0.70, 0.98, 0.9, 700, 9000, 0.001, 0.15)
    loud = dict(shot_breaker=0.88, shot_needle=0.95, shot_rattle=0.70, draw=0.42, away=0.34, cloth=0.24, free=0.45, empty=0.32, slide=0.36, home=0.62, back=0.52, snap=0.55, latch=0.38, rack=0.55,
                wakes=0.42, whirl=0.42, thud=0.38, shell=0.12)
    soft = ("cloth", "draw", "away", "wakes", "whirl")
    return {name: peak(out[name] if name in soft else prompt(out[name]), top) for name, top in loud.items()}


def mix(play, bank):
    out = np.zeros(int((play.long + 0.4) * RATE))
    r = rng("mix" + play.kind)
    for at, what in play.heard:
        x = bank[f"shot_{play.kind}" if what == "shot" else what]
        if what == "shot":                                                              # never twice the same
            x = signal.resample(x, int(len(x) * r.uniform(0.96, 1.04)))
            lay(out, bank["shell"], at + (0.95 if play.kind == "needle" else 0.45), r.uniform(0.6, 1.0))
        lay(out, x, at)
    falls = play.load_from + play.score["store"]["falls"] * play.loads
    lay(out, bank["thud"], falls + 0.42)
    return np.tanh(out)


def write(path, x):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    recordings.write(path, x)
