"""The sounds of the Lame, the motorbike. Each one is one real recording (lib/recordings.py), at its own speed, only cut to length: big twins and
fours, a motocross bike, a wheel digging in gravel, a machine gun. Nothing computed, nothing piled up.

    singles(*names)       the sounds one by one, for the game: {name: samples}; lame_idle and lame_engine go round for ever
    show()                all of them one after the other, to judge them: stereo samples at RATE, [(seconds, what it does, what was recorded)]"""
from __future__ import annotations

from recordings import across, loop, reel, take


def start():
    """The starter turns twice, it catches, two strokes of the throttle, and it holds."""
    return take("harley", 0.0, 9.5, begin=0.002, end=1.2)


def threat():
    """It does not move yet: it warns."""
    return take("panigale", 9.2, 17.2, begin=0.25, end=0.9)


def leave():
    """The throttle wide open, and it leaps."""
    return take("greenlight", 9.85, 18.6, begin=0.004, end=2.2)


def dig():
    """The blades of the rear wheel dig before they bite."""
    return take("gravel", 0.4, 3.9, begin=0.05, end=0.9)


def ride():
    """What the rider hears."""
    return take("onboard", 12.05, 22.5, begin=0.3, end=1.0)


def jump():
    """It climbs a dune, leaves the ground, and lands."""
    return take("ramp", 5.0, 15.1, begin=0.8, end=1.0)


def pass_by():
    """It goes by in front of you, gears one after the other."""
    return take("motocross", 4.0, 14.5, begin=1.0, end=1.2)


def guns():
    """The two guns on each side of the fork, then what the dunes send back."""
    return take("m60", 4.6, 9.6, begin=0.003, end=0.5)


def stop():
    """One last stroke of the throttle, it idles, and it is cut."""
    return take("honda", 4.75, 14.25, begin=0.05, end=0.1)


ALL = dict(lame_start=start, lame_threat=threat, lame_leave=leave, lame_dig=dig, lame_ride=ride, lame_jump=jump, lame_pass=pass_by, lame_guns=guns,
           lame_stop=stop, lame_idle=lambda: loop(take("harley", 7.6, 14.0, begin=0.001, end=0.001), 0.8),
           lame_engine=lambda: loop(take("onboard", 30.0, 36.0, begin=0.001, end=0.001), 1.0))

ROUND = ("lame_idle", "lame_engine")                                                      # they go round for ever
OF = "de la Lame"

SHOWN = (("lame_start", -16, "Elle démarre", "une Harley-Davidson", 0), ("lame_threat", -15, "Elle menace, sans bouger", "une Ducati Panigale V4", 0),
         ("lame_leave", -15, "Elle bondit", "une moto au feu vert", 1.6), ("lame_dig", -19, "Sa roue à lames mord le sable", "une roue qui patine dans le gravier", 0),
         ("lame_ride", -17, "Toi, au guidon", "une moto de cross, le micro sur le pilote", 0), ("lame_jump", -16, "Elle saute une dune", "une moto de cross sur une bosse de terre", 1.8),
         ("lame_pass", -14, "Elle passe devant toi", "une moto de cross à fond", 1.2), ("lame_guns", -13, "Ses deux canons", "une mitrailleuse M60", 0),
         ("lame_stop", -18, "Tu coupes le moteur", "une Honda de terrain de 1981", 0))


def singles(*names):
    return {k: ALL[k]() for k in names or ALL}


def show():
    return reel([(across(ALL[k](), 0.75, pace) if pace else ALL[k](), loud, does, was) for k, loud, does, was, pace in SHOWN])
