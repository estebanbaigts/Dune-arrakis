"""The sounds of the ray. Each one is one real recording (lib/recordings.py), at its own speed, only cut to length: turbines, two ducted propellers on
an air cushion, a gun, an arc, lightning. Nothing computed, nothing piled up, no beast: a machine.

    singles(*names)       the sounds one by one, for the game: {name: samples}; ray_idle and ray_flight go round for ever
    show()                all of them one after the other, to judge them: stereo samples at RATE, [(seconds, what it does, what was recorded)]"""
from __future__ import annotations

from recordings import across, loop, pile, reel, take


def start():
    """The turbine climbs, catches, and holds."""
    return take("viper", 4.2, 14.2, begin=0.8, end=1.0)


def rise():
    """The two propellers take hold of the air, it leaves the sand."""
    return take("hovercraft", 8.0, 17.5, begin=0.9, end=1.2)


def skim():
    """Low over the sand, which it throws up behind it."""
    return take("hovercraft", 47.0, 57.0, begin=0.8, end=1.4)


def leave():
    """Everything it has, and it is gone."""
    return take("takeoff", 5.0, 14.8, begin=0.5, end=2.5)


def turn():
    """It leans over you, engines open."""
    return take("hornet", 21.6, 31.6, begin=0.8, end=2.0)


def pass_by():
    """It comes from far away and tears the sky above your head."""
    return take("low", 18.5, 33.5, begin=1.5, end=1.0)


def guns():
    """The two guns under the horns."""
    return take("equalizer", 0.0, 4.4, begin=0.002, end=0.4)


def sting():
    """The dart at the end of the tail: the arc wakes, and the lightning falls."""
    return pile((0.0, take("volts", 16.3, 18.1, begin=0.01, end=0.06), 0.55), (1.72, take("strike", 0.45, 5.4, begin=0.002, end=1.5), 1.0))


def stop():
    """The turbine is cut and runs down."""
    return take("viper", 50.0, 59.7, begin=0.6, end=0.8)


ALL = dict(ray_start=start, ray_rise=rise, ray_skim=skim, ray_leave=leave, ray_turn=turn, ray_pass=pass_by, ray_guns=guns, ray_sting=sting, ray_stop=stop,
           ray_idle=lambda: loop(take("viper", 24.0, 36.0, begin=0.001, end=0.001), 1.5), ray_flight=lambda: loop(take("hovercraft", 8.0, 23.0, begin=0.001, end=0.001), 1.5))

ROUND = ("ray_idle", "ray_flight")                                                        # they go round for ever
OF = "de la raie"

SHOWN = (("ray_start", -20, "Elle se réveille", "un F-16 qui démarre", 0), ("ray_rise", -17, "Elle se soulève", "un aéroglisseur de la marine américaine", 0),
         ("ray_skim", -17, "Elle glisse sur le sable", "le même aéroglisseur, lancé", 1.6), ("ray_turn", -15, "Elle vire au-dessus de toi", "un F-18 Super Hornet", 1.6),
         ("ray_pass", -12.5, "Elle te passe dessus", "un gros avion au ras du sol", 1.0), ("ray_guns", -13, "Ses canons", "un canon d’avion de 25 mm", 0),
         ("ray_sting", -13, "Son dard", "un arc à haute tension, puis la foudre", 0), ("ray_leave", -14, "Elle file", "un F-16 qui décolle", 1.4), ("ray_stop", -20, "Elle s’éteint", "un F-16 qu’on coupe", 0))


def singles(*names):
    return {k: ALL[k]() for k in names or ALL}


def show():
    return reel([(across(ALL[k](), 0.75, pace) if pace else ALL[k](), loud, does, was) for k, loud, does, was, pace in SHOWN])
