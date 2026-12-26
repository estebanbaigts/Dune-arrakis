"""The Breaker, third drawing: three rails around a coil that burns, a cell of ember behind it that breathes through two braided hoses,
armour in layers over a black frame. After what the owner liked in others' arms; no line of theirs is in it.

Hands, sight, muzzle and drum stay where the game has them."""
from __future__ import annotations

import math

from arms_detail import ACCENT, ARMOUR, collar, louvres, panel, rail, screw, stripes, tube
from arms_shapes import BLACK, BLADE, CELL, EMBER, GLASS, METAL, POLY, RUBBER


def breaker(m):
    # ---- the three rails: one above, two below; each a black spine, armour on it, a red thread inside
    top = [(150, 112), (500, 112), (530, 106), (548, 96), (520, 96), (506, 101), (150, 101)]
    m.plate("body", ARMOUR, top, 20, bevel=1.8)
    m.plate("body", BLACK, [(160, 114), (470, 114), (458, 119), (172, 119)], 14, bevel=1.0)
    m.plate("body", CELL, [(230, 101.5), (500, 101.5), (500, 99.8), (230, 99.8)], 6, bevel=0, along=0.0)
    low = [(196, 58), (506, 58), (520, 62), (546, 62), (526, 46), (486, 40), (300, 40), (268, 46), (196, 46)]
    for s in (1, -1):
        m.plate("body", ARMOUR, low, 9, s * 19, bevel=1.6)
        m.plate("body", BLACK, [(286, 40), (470, 40), (456, 33), (300, 33)], 7, s * 19, bevel=1.0)
        m.plate("body", CELL, [(236, 58), (504, 58), (504, 59.6), (236, 59.6)], 4, s * 19, bevel=0, along=0.0)
        for z in (228, 316, 404, 478):
            screw(m, s * 24.2, 50, z)
        for z in (210, 300, 390, 470):
            screw(m, s * 11, 107, z, r=2.2)
        stripes(m, 330, 43.5, s * 23.8 * s, 0)
    stripes(m, 342, 44, 23.8, 6)
    # ---- the coil between them: a dark core, rings of copper-dark steel, fire between the rings
    m.lathe("body", BLACK, [(9, 200), (9, 452)], (0, 79), sides=20)
    m.lathe("body", EMBER, [(11.4, 240), (11.4, 420)], (0, 79), sides=20, bevel=0)
    for i in range(14):
        z = 244 + 13 * i
        m.lathe("body", METAL, [(12.5, z), (16.5, z + 1.6), (16.5, z + 5.4), (12.5, z + 7)], (0, 79), sides=24, bevel=0.4)
    m.lathe("body", BLACK, [(11, 196), (19, 204), (19, 232), (15, 238)], (0, 79), sides=10)
    m.lathe("body", BLACK, [(14, 426), (19, 432), (19, 448), (10, 458)], (0, 79), sides=10)
    m.lathe("body", METAL, [(8, 456), (8, 505), (10.5, 507), (10.5, 520), (6, 521), (6, 500)], (0, 79), sides=20)
    for z in (262, 342, 414):                                                          # spacers that hold the rails on the coil
        m.plate("body", BLACK, [(z, 101), (z + 9, 101), (z + 6, 90), (z + 3, 90)], 8, bevel=0.8)
        for s in (1, -1):
            m.bar("body", BLACK, (s * 19, 56, z + 4), (s * 8, 71, z + 4), 3.2, sides=8)
    # ---- the block that carries the rails
    block = [(96, 116), (188, 116), (214, 104), (214, 62), (196, 40), (150, 36), (96, 44)]
    m.plate("body", BLACK, block, 38, bevel=2.4)
    panel(m, [(100, 112), (182, 112), (206, 100), (206, 66), (182, 52), (128, 52), (100, 70)], 20.5, screws=((108, 104), (174, 104), (108, 76), (190, 66)))
    louvres(m, 132, 66, 24.8, 4, step=12, long=28, rake=12)
    m.plate("body", EMBER, [(128, 66), (188, 66), (192, 94), (140, 94)], 46.4, bevel=0)
    # ---- the receiver: black frame, armour over it, its window on the fire
    frame = [(-118, 98), (-92, 112), (100, 116), (100, 44), (40, 42), (16, 52), (-34, 54), (-60, 44), (-104, 60), (-118, 72)]
    m.plate("body", BLACK, frame, 34, bevel=2.4)
    panel(m, [(-112, 98), (-90, 108), (-12, 110), (6, 98), (-10, 72), (-44, 66), (-64, 56), (-112, 72)], 18.6, screws=((-102, 92), (-18, 104), (-60, 64)))
    panel(m, [(14, 112), (96, 112), (96, 56), (48, 50), (30, 62), (14, 90)], 18.6, screws=((88, 104), (86, 62), (34, 70)))
    m.plate("body", EMBER, [(0, 92), (12, 92), (26, 66), (14, 66)], 35.0, bevel=0)
    for s in (1, -1):
        for i in range(5):
            m.plate("body", METAL, [(-84 + 9 * i, 76), (-80 + 9 * i, 76), (-72 + 9 * i, 96), (-76 + 9 * i, 96)], 1.0, s * 22.8, bevel=0.3)
        stripes(m, 46, 96, s * 23.2 * s, 0)
    stripes(m, 40, 58, 22.6, 5, step=8, high=8)
    for z, y in ((-30, 61), (70, 46)):                                                 # a pin through, a selector
        for s in (1, -1):
            screw(m, s * 17.6, y, z, r=4.2)
    m.plate("body", METAL, [(2, 58), (22, 62), (21, 67), (1, 63)], 40, bevel=1.0)
    # ---- the handle that goes back, on the left
    m.plate("bolt", BLACK, [(18, 88), (70, 88), (64, 79), (24, 79)], 6, 22, bevel=0.8)
    m.bar("bolt", METAL, (22, 83, 50), (38, 83, 50), 4.2, sides=12)
    m.bar("bolt", RUBBER, (34, 83, 50), (48, 83, 50), 7.0, sides=16, bevel=1.6)
    for x in (37, 41, 45):
        m.bar("bolt", BLACK, (x, 83, 50), (x + 1.4, 83, 50), 7.4, sides=16, bevel=0.2)
    # ---- on top: the rail, a windowed sight, the post
    rail(m, -90, 186, 124)
    m.plate("body", BLACK, [(-92, 110), (186, 114), (186, 119), (-92, 119)], 12, bevel=0.8)
    m.plate("body", BLACK, [(-22, 126), (32, 126), (28, 134), (-18, 134)], 26, bevel=1.6)
    for s in (1, -1):
        m.plate("body", ARMOUR, [(-18, 132), (24, 132), (20, 158), (12, 167), (-2, 167), (-14, 152)], 3.6, s * 12.4, holes=[[(-8, 138), (14, 138), (12, 154), (2, 160), (-8, 150)]], bevel=1.0)
        screw(m, s * 14.6, 130, -12, r=2.2)
        screw(m, s * 14.6, 130, 22, r=2.2)
    m.plate("body", ARMOUR, [(-2, 164), (13, 165), (10, 169), (0, 169)], 28, bevel=1.0)
    m.plate("body", GLASS, [(2, 140), (4, 140), (4, 163), (2, 163)], 21, bevel=0)
    m.plate("body", EMBER, [(1.6, 151.4), (2.0, 151.4), (2.0, 153.4), (1.6, 153.4)], 2.0, bevel=0)
    m.plate("body", BLACK, [(396, 118), (426, 118), (414, 130), (408, 151), (404, 151)], 3.2, bevel=0.5)
    m.plate("body", EMBER, [(404.3, 149.8), (407.8, 149.8), (407.8, 153.4), (404.3, 153.4)], 3.4, bevel=0.3)
    for s in (1, -1):
        m.plate("body", ARMOUR, [(392, 118), (424, 118), (416, 157), (406, 160), (404, 136)], 2.4, s * 8, bevel=0.6)
    # ---- the cell of ember: it is what one changes; where the drum was, eight slivers on each flank tell what is left
    z, y = 108, 18
    m.lathe("store", BLACK, [(17, z - 44), (30, z - 38), (30, z - 30)], (0, y), sides=8, bevel=1.6)
    m.lathe("store", GLASS, [(25, z - 30), (25, z + 30)], (0, y), sides=24, bevel=0)
    m.lathe("store", EMBER, [(15, z - 29), (15, z + 29)], (0, y), sides=12, bevel=0)
    m.lathe("store", BLACK, [(30, z + 30), (30, z + 38), (19, z + 46)], (0, y), sides=8, bevel=1.6)
    for k in range(8):
        a = math.radians(45 * k + 22.5)
        c, s = math.cos(a), math.sin(a)
        m.bar("store", METAL, (27.5 * c, y + 27.5 * s, z - 34), (27.5 * c, y + 27.5 * s, z + 34), 3.0, sides=8, bevel=0.6)
    for dz in (-33, 33):
        m.lathe("store", ARMOUR, [(29, z + dz - 4), (33, z + dz - 2), (33, z + dz + 2), (29, z + dz + 4)], (0, y), sides=24, bevel=0.6)
    for i in range(8):
        for s in (1, -1):
            m.plate("store", CELL, [(z - 26 + 7 * i, y - 4), (z - 22 + 7 * i, y - 4), (z - 19 + 7 * i, y + 4), (z - 23 + 7 * i, y + 4)], 1.4, s * 31.2, bevel=0.2, along=(i + 0.5) / 8)
    for s in (1, -1):
        m.plate("store", BLACK, [(z - 30, y - 8), (z + 30, y - 8), (z + 30, y + 8), (z - 30, y + 8)], 1.6, s * 29.6, bevel=0.4)
    m.plate("store", METAL, [(z - 20, 46), (z + 22, 46), (z + 16, 58), (z - 14, 58)], 24, bevel=1.4)
    # ---- the two hoses, from the block down to behind the cell
    for s in (1, -1):
        tube(m, "body", METAL, [(s * 17, 50, 186), (s * 30, 20, 196), (s * 25, -6, 180), (s * 13, 4, 160)], 6.4, ribs=4.6, depth=1.5)
        collar(m, "body", BLACK, (s * 17.6, 46, 187), (s * 0.4, -1, 0.3), 8.6, 12)
        collar(m, "body", BLACK, (s * 14.4, 3.4, 162), (-s * 0.4, 0.2, -1), 8.6, 12)
    m.plate("body", BLACK, [(152, 36), (176, 40), (172, -8), (156, -10)], 34, bevel=2.4)
    # ---- the right hand: a moulded grip, a guard cut from the frame
    m.plate("body", POLY, [(-8, 48), (22, 48), (14, 30), (15, 22), (10, 14), (13, 6), (8, -4), (11, -14), (3, -26), (-8, -52), (-36, -48), (-30, -30), (-16, 8)], 25, bevel=7.0)
    panel(m, [(-6, 36), (8, 34), (-2, -8), (-16, -42), (-28, -40), (-18, -4)], 12.6, wide=1.4, stuff=RUBBER, gap=4)
    for s in (1, -1):
        for i in range(7):
            m.plate("body", BLACK, [(-22 + 2.0 * i, -36 + 9 * i), (-10 + 2.0 * i, -35 + 9 * i), (-9 + 2.0 * i, -32 + 9 * i), (-21 + 2.0 * i, -33 + 9 * i)], 0.8, s * 14.6, bevel=0.2)
    m.plate("body", BLACK, [(-38, -47), (-7, -52), (-9, -60), (-35, -57)], 28, bevel=2.0)
    m.plate("trigger", METAL, [(31, 43), (37, 43), (35, 30), (37, 19), (44, 12), (38, 12), (32, 20), (30, 31)], 4.5, bevel=0.9)
    m.plate("body", BLACK, [(62, 46), (84, 46), (72, 4), (60, -7), (18, -5), (6, 6), (11, 8), (22, 0), (56, -1), (65, 9), (70, 34)], 8, bevel=1.2)
    # ---- the left hand: under the rails, ribbed rubber, a claw to stop it
    m.plate("body", RUBBER, [(196, 46), (288, 40), (292, 28), (276, 19), (210, 20), (190, 32)], 27, bevel=8.0)
    for i in range(8):
        for s in (1, -1):
            m.plate("body", BLACK, [(206 + 9.5 * i, 23), (209 + 9.5 * i, 23), (215 + 9.5 * i, 40), (212 + 9.5 * i, 40)], 0.9, s * 13.6, bevel=0.3)
    m.plate("body", BLACK, [(284, 44), (314, 46), (330, 22), (316, 16), (296, 28), (284, 26)], 24, bevel=2.2)
    # ---- the shoulder: a hollow frame in two layers, a pad, a strut that shows
    stock = [(-114, 104), (-150, 102), (-288, 98), (-304, 86), (-306, -28), (-286, -40), (-258, -34), (-262, -16), (-286, -12), (-284, 66), (-200, 70), (-158, 48), (-112, 60)]
    m.plate("body", BLACK, stock, 20, bevel=2.4)
    panel(m, [(-118, 101), (-282, 95), (-292, 84), (-292, 76), (-196, 80), (-160, 62), (-118, 68)], 10.8, wide=2.6, screws=((-130, 90), (-270, 86), (-168, 78)))
    m.bar("body", METAL, (0, 52, -112), (0, -20, -268), 5.5, sides=12)
    collar(m, "body", BLACK, (0, 14, -195), (0, -72, -156), 9, 34)
    m.plate("body", RUBBER, [(-140, 103), (-258, 99), (-250, 112), (-152, 115)], 27, bevel=4.5)
    m.plate("body", RUBBER, [(-304, 94), (-320, 82), (-324, -32), (-306, -44), (-304, -20)], 30, bevel=4.0)
    for i in range(9):
        m.plate("body", BLACK, [(-322, -26 + 12 * i), (-317, -26 + 12 * i), (-317, -21 + 12 * i), (-322, -21 + 12 * i)], 31, bevel=0.6)
    stripes(m, -246, 82, 14.4, 5, step=8, high=9)
    # ---- a blade under the muzzle
    m.plate("body", BLADE, [(440, 40), (486, 40), (526, 46), (584, 30), (512, 32), (452, 14), (460, 30)], 4, bevel=1.7)
