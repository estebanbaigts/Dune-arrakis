"""The Rattle, third drawing: six barrels that turn in an open black jaw, a heavy armoured body, a bottle of ember under the stock that feeds it
through a braided hose. Hands, sight, muzzle, wheel and lid stay where the game has them."""
from __future__ import annotations

import math

from arms_detail import ARMOUR, collar, louvres, panel, rail, screw, stripes, tube
from arms_shapes import BLACK, BLADE, CELL, EMBER, GLASS, METAL, POLY, RUBBER


def rattle(m):
    y = 72
    # ---- what turns
    for i in range(6):
        a = math.pi * i / 3
        at = (13.8 * math.sin(a), y + 13.8 * math.cos(a))
        m.lathe("spin", METAL, [(5, 58), (5, 212), (6.4, 214), (6.4, 250), (3.2, 252), (3.2, 228)], at, sides=16)
    m.lathe("spin", EMBER, [(6.2, 60), (6.2, 226)], (0, y), sides=16, bevel=0)
    for z, long, stuff in ((96, 9, BLACK), (122, 5, METAL), (150, 5, METAL), (178, 5, METAL), (222, 14, BLACK)):
        m.lathe("spin", stuff, [(15, z), (21, z + 1.6), (21, z + long - 1.6), (15, z + long)], (0, y), sides=24, bevel=0.5)
    # ---- the jaw round them
    up = [(62, 100), (184, 104), (222, 100), (270, 116), (262, 98), (232, 92), (196, 96), (62, 94)]
    m.plate("body", BLACK, up, 30, bevel=2.0)
    panel(m, [(78, 101), (180, 103), (216, 99), (188, 96), (78, 96)], 15.6, wide=2.4, gap=2.4, screws=((88, 99), (176, 100)))
    low = [(62, 50), (192, 48), (234, 48), (268, 30), (222, 38), (180, 40), (62, 42)]
    m.plate("body", ARMOUR, low, 30, bevel=2.0)
    stripes(m, 120, 42.4, 15.3, 6, step=8, high=5)
    rail(m, 70, 180, 108, 16)
    # ---- the body
    frame = [(-102, 90), (-86, 100), (-18, 100), (-8, 58), (68, 58), (72, 100), (94, 98), (104, 76), (96, 50), (66, 40), (4, 40), (-22, 38), (-74, 50), (-102, 66)]
    m.plate("body", BLACK, frame, 36, bevel=2.8)
    ring = [(24 + 27 * math.cos(2 * math.pi * i / 12), 82 + 27 * math.sin(2 * math.pi * i / 12)) for i in range(12)]
    cheek = [(-88, 90), (-30, 104), (-6, 114), (50, 112), (80, 98), (100, 90), (88, 54), (66, 44), (8, 42), (-22, 39), (-68, 50), (-90, 66)]
    m.plate("body", ARMOUR, cheek, 4.4, 21, holes=[ring, [(-70, 56), (-64, 56), (-52, 76), (-58, 76)], [(-54, 56), (-48, 56), (-36, 76), (-42, 76)]], bevel=1.2)
    m.plate("body", ARMOUR, cheek, 4.4, -21, holes=[ring], bevel=1.2)
    for s in (1, -1):
        panel_ring = [(z, yy) for z, yy in ring]
        m.disc("body", METAL, 24, 82, 30, 3.2, x=s * 23.8, inner=26.6, sides=12, bevel=0.8)
        for z, yy in ((-80, 84), (-80, 66), (-20, 96), (70, 98), (90, 70), (60, 48), (-18, 44)):
            screw(m, s * 24.4, yy, z, r=2.4)
    panel(m, [(58, 100), (78, 96), (96, 86), (86, 56), (68, 50), (52, 56)], 23.4, wide=2.0, gap=3)
    stripes(m, -34, 90, 23.4, 3, step=8, high=8)
    m.plate("body", EMBER, [(-74, 80), (-30, 80), (-30, 54), (-74, 54)], 36.6, bevel=0)
    # ---- the wheel
    m.disc("store", BLACK, 24, 82, 40, 20, sides=24, bevel=1.8)
    for i in range(12):
        a = 2 * math.pi * i / 12
        m.disc("store", METAL, 24 + 40 * math.cos(a), 82 + 40 * math.sin(a), 4.4, 18, sides=10, bevel=0.6)
    m.disc("store", METAL, 24, 82, 24, 37, inner=9, sides=12, bevel=1.2)
    m.disc("store", BLACK, 24, 82, 9, 45, sides=6, bevel=1.2)
    for i in range(12):
        a = 2 * math.pi * (i + 0.45) / 12
        c, s = math.cos(a), math.sin(a)
        for side in (1, -1):
            m.bar("store", CELL, (side * 19, 82 + 12.5 * s, 24 + 12.5 * c), (side * 19, 82 + 21 * s, 24 + 21 * c), 1.6, sides=8, along=(i + 0.5) / 12)
    # ---- its lid (turns about z 66, y 96), and what strikes it
    arc = lambda r, a0, a1: [(24 + r * math.cos(math.radians(a0 + (a1 - a0) * i / 9)), 82 + r * math.sin(math.radians(a0 + (a1 - a0) * i / 9))) for i in range(10)]
    m.plate("lid", BLACK, arc(48, 160, 62) + arc(42.5, 62, 160), 18, bevel=1.6)
    for s in (1, -1):
        m.plate("lid", ARMOUR, arc(50, 150, 74) + arc(46.5, 74, 150), 3, s * 9.6, bevel=0.8)
        m.bar("lid", METAL, (s * 9.6, 96, 66), (s * 9.6, 121, 45), 2.8, sides=10)
        screw(m, s * 11.6, 128.6, 24, r=2.2, part="lid")
    m.bar("lid", METAL, (-23, 96, 66), (23, 96, 66), 3.6, sides=14)
    m.plate("bolt", BLACK, [(-66, 98), (-60, 112), (-28, 112), (-18, 104), (-30, 104), (-40, 106), (-52, 102), (-52, 94)], 11, bevel=2.0)
    for i in range(4):
        m.plate("bolt", METAL, [(-58 + 7 * i, 110), (-55 + 7 * i, 110), (-55 + 7 * i, 113.5), (-58 + 7 * i, 113.5)], 13, bevel=0.4)
    # ---- the right hand
    m.plate("body", POLY, [(-6, 46), (22, 46), (14, 30), (15, 22), (10, 14), (13, 6), (8, -4), (11, -14), (3, -26), (-8, -52), (-36, -48), (-30, -30), (-15, 8)], 25, bevel=7.0)
    panel(m, [(-5, 34), (8, 32), (-2, -8), (-16, -42), (-28, -40), (-18, -4)], 12.6, wide=1.4, stuff=RUBBER, gap=4)
    m.plate("body", BLACK, [(-38, -47), (-7, -52), (-9, -60), (-35, -57)], 28, bevel=2.0)
    m.plate("trigger", METAL, [(31, 43), (37, 43), (35, 30), (37, 19), (44, 12), (38, 12), (32, 20), (30, 31)], 4.5, bevel=0.9)
    m.plate("body", BLACK, [(62, 44), (80, 44), (72, 4), (60, -7), (18, -5), (6, 6), (11, 8), (22, 0), (56, -1), (65, 9), (70, 32)], 8, bevel=1.2)
    # ---- the left hand: a handle of its own, a claw at its foot
    m.plate("body", RUBBER, [(121, 46), (152, 46), (149, -40), (124, -40)], 25, bevel=8.0)
    for i in range(7):
        for s in (1, -1):
            m.plate("body", BLACK, [(125, -32 + 10.5 * i), (148, -30 + 10.5 * i), (148, -27 + 10.5 * i), (125, -29 + 10.5 * i)], 0.9, s * 12.8, bevel=0.3)
    m.plate("body", BLACK, [(116, -40), (158, -40), (172, -56), (150, -50), (122, -52)], 28, bevel=2.0)
    m.plate("body", BLACK, [(80, 58), (212, 48), (208, 40), (112, 36), (84, 42)], 24, bevel=2.0)
    # ---- what one looks along
    m.plate("body", BLACK, [(190, 100), (224, 102), (220, 131), (216, 131), (208, 112)], 3.2, bevel=0.6)
    m.plate("body", EMBER, [(216.4, 129), (219.6, 129), (219.6, 133), (216.4, 133)], 3.4, bevel=0.3)
    for s in (1, -1):
        m.plate("body", ARMOUR, [(188, 108), (224, 108), (220, 136), (214, 138), (208, 116)], 2.4, s * 7, bevel=0.6)
        m.plate("body", ARMOUR, [(-88, 98), (-62, 100), (-69, 124), (-70, 140), (-78, 140), (-82, 112)], 2.8, s * 7, bevel=0.6)
    # ---- the shoulder, and under it the bottle of ember with its hose
    for s in (1, -1):
        m.plate("body", BLACK, [(-72, 88), (-192, 88), (-208, 74), (-212, -10), (-200, -20), (-192, -8), (-192, 58), (-176, 74), (-72, 74)], 6, s * 14, bevel=1.4)
        for z in (-110, -168):
            screw(m, s * 17.2, 81, z, r=2.4)
    m.plate("body", RUBBER, [(-192, 82), (-210, 74), (-214, -6), (-194, -14), (-192, 12)], 38, bevel=6.0)
    by = 46
    m.lathe("body", GLASS, [(19, -168), (19, -108)], (0, by), sides=24, bevel=0)
    m.lathe("body", EMBER, [(11, -167), (11, -109)], (0, by), sides=16, bevel=0)
    for z0, z1 in ((-188, -166), (-110, -90)):
        m.lathe("body", BLACK, [(14, z0), (23, z0 + 5), (23, z1 - 5), (15, z1)], (0, by), sides=12, bevel=1.0)
    for k in range(6):
        a = math.radians(60 * k)
        m.bar("body", METAL, (21 * math.cos(a), by + 21 * math.sin(a), -170), (21 * math.cos(a), by + 21 * math.sin(a), -106), 2.6, sides=8)
    m.plate("body", BLACK, [(-150, 74), (-122, 74), (-128, 62), (-144, 62)], 20, bevel=1.6)
    for s in (1, -1):
        tube(m, "body", METAL, [(s * 8, by, -90), (s * 24, 30, -70), (s * 28, 34, -44), (s * 17, 52, -34)], 5.2, ribs=4.4, depth=1.3)
        collar(m, "body", BLACK, (s * 17, 52, -34), (-s * 0.5, 0.8, 0.5), 7.4, 11)
