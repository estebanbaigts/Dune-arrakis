"""The sounds of the Anvil, the heavy carrier. Each one is one real recording (lib/recordings.py), at its own speed, only cut to length: a tank's turbine,
one of the largest freighters there are, a jet that lands upright, ship's horns, rams, gates. Nothing computed, no beast: tonnes of metal.

    singles(*names)       the sounds one by one, for the game: {name: samples}; anvil_idle, anvil_power, anvil_hold and anvil_alarm go round for ever
    show()                all of them one after the other, to judge them: stereo samples at RATE, [(seconds, what it does, what was recorded)]"""
from __future__ import annotations

from recordings import across, loop, pile, reel, take


def start():
    """The turbines light one after the other in the belly."""
    return take("abrams", 2.1, 16.6, begin=0.05, end=1.6)


def alarm():
    """Keep away from the ramp."""
    return take("buzzer", 0.12, 6.0, begin=0.02, end=0.2)


def horn():
    """It is heard behind the dunes before it is seen."""
    return take("ships", 31.8, 43.0, begin=0.05, end=0.9)


def leave():
    """The whole mass is torn from the ground."""
    return take("antonov", 64.0, 80.0, begin=1.5, end=2.5)


def pass_by():
    """It goes over, and it takes a long time."""
    return take("b52", 14.0, 33.0, begin=1.5, end=2.5)


def land():
    """It comes down upright on its jets, touches, and lets them die."""
    return take("lightning", 9.0, 26.3, begin=0.8, end=0.8)


def legs():
    """The legs come out and lock."""
    return take("gear", 0.0, 4.0, begin=0.03, end=0.2)


def touch():
    """A foot on the ground."""
    return take("container", 0.0, 3.0, begin=0.001, end=0.6)


def ramp():
    """The rams let the ramp down; it hits the sand."""
    return pile((0.0, take("forklift", 2.4, 11.6, begin=0.3, end=0.5), 0.75), (8.9, touch(), 1.0))


def door():
    """The great door runs, and shuts."""
    return take("slide", 22.1, 29.6, begin=0.1, end=0.5)


def lock():
    """The bolts of the hold."""
    return take("bunker", 13.35, 19.6, begin=0.01, end=0.8)


def crane():
    """The crane of the deck runs on its rails and meets the stop."""
    return pile((0.0, take("cranerun", 0.0, 8.9, begin=0.05, end=0.3), 0.6), (8.6, take("cranestop", 0.0, 1.7, begin=0.01, end=0.3), 1.0))


def turrets():
    """The four turrets at its feet."""
    return take("phalanx", 0.0, 4.0, begin=0.002, end=0.8)


def cannon():
    """The two turrets of the deck."""
    return take("tankgun", 0.0, 9.0, lo=32, begin=0.001, end=2.5)


ALL = dict(anvil_start=start, anvil_leave=leave, anvil_pass=pass_by, anvil_land=land, anvil_legs=legs, anvil_touch=touch, anvil_ramp=ramp, anvil_door=door, anvil_lock=lock,
           anvil_crane=crane, anvil_horn=horn, anvil_turrets=turrets, anvil_cannon=cannon, anvil_alarm=lambda: loop(take("buzzer", 0.12, 7.9, begin=0.001, end=0.001), 0.3),
           anvil_idle=lambda: loop(take("waterjet", 1.0, 13.0, begin=0.001, end=0.001), 1.5), anvil_power=lambda: loop(take("bench", 0.2, 9.7, begin=0.001, end=0.001), 1.0),
           anvil_hold=lambda: loop(take("submarine", 20.0, 32.0, begin=0.001, end=0.001), 1.5))

ROUND = ("anvil_alarm", "anvil_idle", "anvil_power", "anvil_hold")                        # they go round for ever
OF = "de l'Enclume"

SHOWN = (("anvil_start", -17, "Ses turbines s’allument", "la turbine d’un char Abrams", 0), ("anvil_horn", -14, "Sa corne", "de grands navires au port de Hambourg", 0),
         ("anvil_leave", -13, "Elle décolle", "un Antonov An-124, avion-cargo géant", 3.0), ("anvil_pass", -13.5, "Elle passe au-dessus de toi", "un bombardier B-52, tout près", 3.0),
         ("anvil_land", -13, "Elle se pose", "un F-35B qui atterrit à la verticale", 0), ("anvil_legs", -17, "Ses pieds sortent", "un train d’atterrissage d’avion", 0),
         ("anvil_ramp", -16, "La rampe descend", "de gros vérins hydrauliques", 0), ("anvil_door", -16, "La grande porte", "une énorme porte de métal", 0),
         ("anvil_lock", -17, "Les verrous de la soute", "la porte d’un bunker", 0), ("anvil_crane", -17, "La grue du pont", "un pont roulant d’usine", 0),
         ("anvil_alarm", -19, "L’alarme de la rampe", "l’alarme d’un atelier", 0), ("anvil_turrets", -13, "Les tourelles des pieds", "un canon Phalanx de la marine", 0),
         ("anvil_cannon", -13, "Les grosses tourelles", "un canon de char de 120 mm", 0))


def singles(*names):
    return {k: ALL[k]() for k in names or ALL}


def show():
    return reel([(across((alarm if k == "anvil_alarm" else ALL[k])(), 0.7, pace) if pace else (alarm if k == "anvil_alarm" else ALL[k])(), loud, does, was) for k, loud, does, was, pace in SHOWN])
