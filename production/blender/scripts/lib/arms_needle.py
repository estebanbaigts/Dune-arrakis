"""The Needle, third drawing: a long barrel in a sheath of raked plates, three coils that show through it, a squat hooded eye, two legs folded out.
Hands, sight, muzzle, box and lever stay where the game has them."""
from __future__ import annotations

import math

from arms_detail import ARMOUR, collar, louvres, panel, rail, screw, stripes, tube
from arms_shapes import BLACK, BLADE, CELL, EMBER, GLASS, METAL, POLY, RUBBER


def needle(m):
    y = 78
    # ---- the barrel, fluted, and three coils on it where the fire is pushed
    m.lathe("body", METAL, [(13, 120), (10, 132), (9, 700), (8, 790)], (0, y), sides=24)
    for i in range(6):
        a = math.radians(60 * i + 30)
        m.bar("body", BLACK, (9.4 * math.cos(a), y + 9.4 * math.sin(a), 420), (8.6 * math.cos(a), y + 8.6 * math.sin(a), 770), 1.7, sides=6)
    for k in range(3):
        z = 500 + 82 * k
        m.lathe("body", CELL, [(11, z), (11, z + 44)], (0, y), sides=20, bevel=0, along=1.0)
        for j in range(5):
            m.lathe("body", METAL, [(11.5, z + 10 * j - 2), (15.5, z + 10 * j - 0.5), (15.5, z + 10 * j + 3), (11.5, z + 10 * j + 4.5)], (0, y), sides=20, bevel=0.3)
        for s in (-11, 47):
            m.lathe("body", BLACK, [(13, z + s - 7), (19, z + s - 3), (19, z + s + 3), (13, z + s + 7)], (0, y), sides=8)
    # ---- the muzzle: a tall brake with ports, between two fangs
    brake = [(786, 94), (890, 94), (922, 88), (928, 70), (900, 62), (786, 62)]
    m.plate("body", BLACK, brake, 30, holes=[[(808 + 26 * i, 68), (818 + 26 * i, 68), (826 + 26 * i, 88), (816 + 26 * i, 88)] for i in range(3)], bevel=2.4)
    m.lathe("body", METAL, [(8, 786), (8, 932), (5, 933), (5, 905)], (0, y), sides=20)
    panel(m, [(790, 96), (884, 96), (900, 92), (884, 86), (790, 86)], 15.5, wide=2.4, gap=2.6, screws=((800, 91), (868, 91)))
    for s in (1, -1):
        m.plate("body", BLADE, [(848, 62), (916, 64), (972, 44), (902, 50)], 3.4, s * 9, bevel=1.4)
    # ---- the sheath: two long raked plates over the barrel, a spine under it
    top = [(112, 108), (330, 106), (452, 96), (470, 86), (420, 86), (404, 90), (112, 92)]
    m.plate("body", BLACK, top, 28, bevel=2.2)
    panel(m, [(130, 104), (236, 103), (222, 93), (130, 94)], 15.5, screws=((142, 99), (212, 99)))
    panel(m, [(244, 103), (330, 102), (430, 93), (398, 91), (230, 93)], 15.5, screws=((254, 98), (340, 97)))
    under = [(112, 66), (318, 64), (372, 52), (480, 56), (470, 64), (400, 68), (112, 70)]
    m.plate("body", ARMOUR, under, 30, bevel=2.2)
    stripes(m, 250, 55, 15.4, 0)
    stripes(m, 262, 93.6, 18.2, 6, step=8.5, high=8)
    for z in (122, 228, 318):                                                        # the frame between them
        m.plate("body", BLACK, [(z, 94), (z + 16, 94), (z + 8, 68), (z - 4, 68)], 22, bevel=1.4)
    m.bar("body", EMBER, (0, 78, 134), (0, 78, 320), 9.8, sides=16, bevel=0)
    # ---- the breech
    frame = [(-132, 90), (-108, 100), (112, 108), (128, 92), (148, 72), (106, 42), (30, 40), (6, 52), (-54, 54), (-98, 48), (-132, 62)]
    m.plate("body", BLACK, frame, 32, bevel=2.6)
    panel(m, [(-126, 86), (-104, 96), (-22, 98), (-4, 84), (-24, 64), (-92, 58), (-126, 66)], 17.6, screws=((-116, 80), (-32, 92), (-90, 66)))
    panel(m, [(4, 100), (108, 102), (136, 74), (102, 50), (44, 48), (24, 62), (4, 86)], 17.6, screws=((14, 94), (102, 94), (96, 58)))
    louvres(m, 52, 62, 22.2, 4, step=12, long=26, rake=14)
    m.plate("body", EMBER, [(48, 62), (112, 62), (118, 90), (62, 90)], 33.2, bevel=0)
    for s in (1, -1):
        tube(m, "body", METAL, [(s * 19, 82, -70), (s * 26, 92, -20), (s * 24, 100, 60), (s * 15, 98, 118)], 4.0, ribs=4.0, depth=1.0)
        collar(m, "body", BLACK, (s * 19, 82, -70), (s * 0.5, 0.2, 1), 6.2, 11)
        collar(m, "body", BLACK, (s * 15, 98, 118), (-s * 0.5, -0.1, 1), 6.2, 11)
    # ---- the lever
    m.lathe("bolt", METAL, [(9, -142), (12, -136), (12, -118), (8, -112)], (0, y), sides=20)
    m.lathe("bolt", CELL, [(6, -143.5), (6, -141)], (0, y), sides=20, bevel=0, along=1.0)
    m.bar("bolt", METAL, (-6, 78, -108), (-42, 70, -110), 4.4, sides=12)
    m.bar("bolt", METAL, (-42, 70, -110), (-58, 53, -114), 3.8, sides=12)
    m.bar("bolt", RUBBER, (-55, 57, -113), (-68, 43, -117), 8.4, sides=16, bevel=2.2)
    for k in (0.25, 0.5, 0.75):
        a, b = (-55, 57, -113), (-68, 43, -117)
        p = [a[i] + (b[i] - a[i]) * k for i in range(3)]
        collar(m, "bolt", BLACK, p, (-13, -14, -4), 8.8, 1.6)
    # ---- the eye: a squat housing with a hood, on two claws
    h = 139
    rail(m, -96, 100, 107, 17)
    m.lathe("body", BLACK, [(15, -96), (20, -88), (20, -50), (14, -40), (14, 100), (21, 118)], (0, h), sides=24)
    m.lathe("body", GLASS, [(13, -98), (11, -95)], (0, h), sides=24, bevel=0)
    m.plate("body", BLACK, [(92, 118), (214, 116), (232, 124), (232, 152), (196, 166), (108, 166), (92, 150)], 34, holes=[], bevel=3.0)
    m.lathe("body", GLASS, [(17, 232.5), (11, 235)], (0, h), sides=24, bevel=0)
    panel(m, [(98, 122), (208, 121), (224, 128), (224, 148), (194, 160), (112, 160), (98, 146)], 18.6, wide=2.8, screws=((108, 128), (108, 152), (212, 140)))
    louvres(m, 130, 130, 23.0, 4, step=13, long=20, rake=10)
    m.plate("body", ARMOUR, [(176, 166), (250, 160), (262, 150), (236, 152), (214, 170), (178, 172)], 30, bevel=1.8)
    for z, r in ((-64, 21.5), (-20, 15.5), (60, 15.5)):
        m.lathe("body", METAL, [(r - 1, z - 3.5), (r, z - 2), (r, z + 2), (r - 1, z + 3.5)], (0, h), sides=24, bevel=0.4)
    for z, a in ((8, (0, 1)), (34, (1, 0))):                                          # what one turns to set it
        m.bar("body", METAL, (0, h, z), (a[0] * 26, h + a[1] * 26, z), 8.6, sides=20, bevel=1.0)
        m.bar("body", BLACK, (a[0] * 22, h + a[1] * 22, z), (a[0] * 24, h + a[1] * 24, z), 9.2, sides=14, bevel=0.2)
    m.plate("body", CELL, [(-90, h + 20.5), (-62, h + 20.5), (-64, h + 22), (-88, h + 22)], 2.4, bevel=0.2, along=0.0)
    for z in (-34, 62):
        m.plate("body", BLACK, [(z - 18, 108), (z + 18, 108), (z + 9, 130), (z - 9, 130)], 15, holes=[[(z - 7, 113), (z + 7, 113), (z + 2, 121), (z - 2, 121)]], bevel=1.4)
    # ---- the box of five: a lit sliver for each
    m.plate("store", BLACK, [(20, 62), (80, 62), (76, -2), (62, -12), (30, -4)], 23, bevel=2.4)
    m.plate("store", ARMOUR, [(26, -8), (64, -16), (62, -26), (28, -16)], 27, bevel=1.6)
    for s in (1, -1):
        m.plate("store", ARMOUR, [(25, 54), (35, 54), (35, 2), (29, 4)], 2.0, s * 12, bevel=0.6)
        screw(m, s * 13.4, 8, 68, r=2.4, part="store")
    for i in range(5):
        for s in (1, -1):
            m.plate("store", CELL, [(40, 40 - 8.6 * i), (68, 42 - 8.6 * i), (70, 45 - 8.6 * i), (42, 43 - 8.6 * i)], 1.4, s * 11.8, bevel=0.2, along=0.9 - 0.2 * i)
    # ---- the right hand
    m.plate("body", POLY, [(-6, 48), (22, 48), (14, 30), (15, 22), (10, 14), (13, 6), (8, -4), (10, -14), (1, -28), (-12, -52), (-40, -46), (-32, -28), (-14, 8)], 25, bevel=7.0)
    panel(m, [(-5, 36), (8, 34), (-3, -8), (-20, -42), (-32, -39), (-19, -4)], 12.6, wide=1.4, stuff=RUBBER, gap=4)
    m.plate("body", BLACK, [(-42, -45), (-11, -52), (-13, -60), (-39, -55)], 28, bevel=2.0)
    m.plate("trigger", METAL, [(31, 43), (37, 43), (35, 30), (37, 19), (44, 12), (38, 12), (32, 20), (30, 31)], 4.5, bevel=0.9)
    m.plate("body", BLACK, [(62, 46), (84, 46), (72, 4), (60, -7), (18, -5), (6, 6), (11, 8), (22, 0), (56, -1), (65, 9), (70, 34)], 8, bevel=1.2)
    # ---- the left hand, and the two legs
    m.plate("body", RUBBER, [(146, 66), (306, 64), (298, 46), (276, 40), (164, 40), (146, 50)], 31, bevel=8.0)
    for i in range(10):
        for s in (1, -1):
            m.plate("body", BLACK, [(164 + 12.5 * i, 44), (168 + 12.5 * i, 44), (176 + 12.5 * i, 61), (172 + 12.5 * i, 61)], 0.9, s * 15.8, bevel=0.3)
    m.plate("body", BLACK, [(318, 70), (368, 68), (376, 46), (346, 30), (318, 44)], 34, bevel=2.6)
    for s in (1, -1):
        screw(m, s * 17.6, 52, 346, r=6.5)
        m.bar("body", METAL, (s * 19, 52, 346), (s * 56, -62, 392), 5.2, sides=12)
        m.bar("body", BLACK, (s * 36, 0, 367), (s * 62, -82, 400), 3.8, sides=12)
        collar(m, "body", BLACK, (s * 44, -25, 377), (s * 37, -114, 46), 7.4, 16)
        m.plate("body", BLACK, [(380, -82), (424, -82), (414, -92), (388, -92)], 16, s * 62, bevel=2.0)
    # ---- the shoulder: a long hollow frame, a cheek, a heel
    stock = [(-124, 92), (-302, 92), (-320, 82), (-322, -32), (-306, -44), (-280, -36), (-278, -18), (-298, -14), (-298, 58), (-196, 64), (-124, 60)]
    m.plate("body", BLACK, stock, 18, holes=[[(-200, 84), (-286, 84), (-286, 72), (-200, 74)]], bevel=2.4)
    panel(m, [(-130, 90), (-192, 90), (-200, 70), (-130, 64)], 10, wide=2.6, screws=((-142, 82), (-184, 82)))
    m.bar("body", METAL, (0, 50, -130), (0, -24, -292), 5.6, sides=12)
    collar(m, "body", BLACK, (0, 14, -208), (0, -74, -162), 9, 38)
    m.plate("body", RUBBER, [(-152, 91), (-272, 91), (-262, 108), (-166, 108)], 25, bevel=5.0)
    m.plate("body", RUBBER, [(-320, 86), (-336, 74), (-338, -36), (-320, -46), (-320, -24)], 29, bevel=4.0)
    for i in range(9):
        m.plate("body", BLACK, [(-336, -28 + 12 * i), (-331, -28 + 12 * i), (-331, -23 + 12 * i), (-336, -23 + 12 * i)], 30, bevel=0.6)
    stripes(m, -288, 74, 9.4, 5, step=8, high=9)
