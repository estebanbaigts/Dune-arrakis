"""The sounds of the Rafale, the machine on four skates pushed by its turbine. Each one is one real recording (lib/recordings.py), at its own speed,
only cut to length: propeller planes, a sled, ice skates, a rally car, a heavy machine gun. Nothing computed, nothing piled up.

    singles(*names)       the sounds one by one, for the game: {name: samples}; rafale_idle, rafale_wind and rafale_glide go round for ever
    show()                all of them one after the other, to judge them: stereo samples at RATE, [(seconds, what it does, what was recorded)]"""
from __future__ import annotations

from recordings import across, loop, pile, reel, take


def start():
    """The starter whines, the engine coughs, and the great propeller turns."""
    return take("oldprop", 0.9, 12.5, begin=0.3, end=1.3)


def leave():
    """The turbine pushes, and it goes away from you."""
    return take("lightplane", 14.0, 27.0, begin=1.2, end=2.0)


def skates():
    """The four skates on the sand, the engine low."""
    return take("sled", 0.15, 8.85, begin=0.03, end=0.25)


def glide():
    """The same skates without the breaths between two pulls: the long strokes of the sled, one melted into the next, for ever."""
    parts, at = [], 0.0
    for a, b in ((0.35, 1.65), (2.50, 4.40), (5.20, 6.80), (7.75, 8.85)):
        parts.append((at, take("sled", a, b, begin=0.2, end=0.2), 1.0))
        at += b - a - 0.2
    return loop(pile(*parts), 0.2)


def carve():
    """It turns: the edges of the skates cut the sand."""
    return take("iceskates", 0.0, 5.65, begin=0.01, end=0.05)


def flight():
    """At speed over the flat."""
    return take("steady", 20.0, 30.0, begin=0.8, end=1.2)


def pass_by():
    """It comes, it is on you, it is gone."""
    return take("overhead", 9.0, 25.5, begin=1.5, end=2.0)


def brake():
    """The hooks at the back fall into the sand."""
    return take("rally", 0.0, 1.5, begin=0.004, end=0.12)


def guns():
    """The two guns along the seat, two bursts."""
    return take("turret", 6.72, 12.85, begin=0.003, end=0.3)


def stop():
    """The engine is cut, and the propeller goes on alone."""
    return take("dash8", 30.0, 45.0, begin=0.8, end=3.0)


ALL = dict(rafale_start=start, rafale_leave=leave, rafale_skates=skates, rafale_carve=carve, rafale_flight=flight, rafale_pass=pass_by, rafale_brake=brake,
           rafale_guns=guns, rafale_stop=stop, rafale_idle=lambda: loop(take("oldprop", 6.0, 16.0, begin=0.001, end=0.001), 1.5),
           rafale_wind=lambda: loop(take("steady", 18.0, 32.0, begin=0.001, end=0.001), 1.5), rafale_glide=glide)

ROUND = ("rafale_idle", "rafale_wind", "rafale_glide")                                    # they go round for ever
OF = "de la Rafale"

SHOWN = (("rafale_start", -17, "Elle démarre", "un vieil avion à hélice", 0), ("rafale_leave", -16, "La turbine pousse, elle part", "un petit avion qui décolle", 1.8),
         ("rafale_skates", -20, "Ses quatre patins sur le sable", "un traîneau tiré sur la neige", 0), ("rafale_flight", -17, "Lancée à fond", "un petit avion en vol", 0),
         ("rafale_carve", -19, "Elle vire, les patins tranchent", "de vrais patins à glace", 0), ("rafale_pass", -14, "Elle passe devant toi", "un avion à hélice au ras du toit", 1.4),
         ("rafale_guns", -13, "Ses deux canons", "une mitrailleuse lourde sur un véhicule", 0), ("rafale_brake", -16, "Ses crochets freinent dans le sable", "une voiture de rallye sur les graviers", 0),
         ("rafale_stop", -18, "Tu coupes, l’hélice ralentit seule", "un avion à hélices qu’on coupe", 0))


def singles(*names):
    return {k: ALL[k]() for k in names or ALL}


def show():
    return reel([(across(ALL[k](), 0.75, pace) if pace else ALL[k](), loud, does, was) for k, loud, does, was, pace in SHOWN])
