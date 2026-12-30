import type { ArmKind } from './kinds';
import { arc, curved, Forge, slit, type Section } from './Forge';

// The three arms, piece by piece; millimetres, from the middle of the right hand: x to the left, y up, z towards the muzzle.
// None of them exists: a wave about to break over three barrels, a needle whose thread is light, a wheel that drives six
// barrels round. All three burn ember: one sees it through their slits, and it goes down with the rounds.

type Two = readonly [number, number];
type Three = readonly [number, number, number];
const flip = (line: readonly Two[]) => line.map(([z, y]) => [z, y] as const);
/** The same on both sides. */
const SIDES = [1, -1] as const;

/** Little windows on the ember, on both sides of something, `share` telling which of them goes out first, 0..1. */
function windows(f: Forge, places: readonly (readonly [z: number, y: number, share: number])[], x: number, r: number, frame: 'bronze' | 'iron' = 'bronze') {
  for (const side of SIDES)
    for (const [z, y, share] of places) {
      f.put([side * x, y, z], [0, side * 90, 0]).lathe([[r + 2.2, -1], [r + 2.2, 1.4], [r + 1.4, 2.2], [r + 0.4, 2.2], [r, 1.2]], frame, 14);
      f.glow(share).lathe([[r, 0.2], [r * 0.7, 1.5], [0.01, 2]], 'cell', 12).glow();
    }
  return f.put();
}

/** The handle of the right hand, wound with cloth, its cap; the trigger and what guards it. */
function handle(f: Forge, lean = 16) {
  f.put().rod([[0, 47, 9], [0, 12, 1], [0, -22, -lean * 0.55], [0, -50, -lean]], (t) => [13.5 - 1.5 * t + 1.5 * Math.sin(3 * Math.PI * t), 19 - 2 * t + 2 * Math.sin(2.6 * Math.PI * t)], 'canvas', { sides: 18, steps: 64, wound: 6.5 });
  f.put([0, -50, -lean], [76, 0, 0]).lathe([[0.01, 13], [9, 12.4], [15, 9], [17.5, 3], [17.5, -4], [16, -5.5], [10, -6]], 'bronze', 20);
  f.put([0, -50, -lean]).lathe([[0.01, -20], [3, -20], [4.2, -18], [4.2, 0]], 'iron', 12);
  f.on('trigger').put().rod([[0, 42, 33], [0, 28, 35], [0, 17, 39], [0, 11, 45]], (t) => [4.2 - 1.4 * t, 2.6 - 0.8 * t], 'bronze', { sides: 10, worn: 0.9 });
  f.on('body').rod([[0, 45, 70], [0, 20, 71], [0, 3, 59], [0, -3, 40], [0, 1, 18]], (t) => [5.4 - 1.2 * t, 2.2], 'iron', { sides: 10, steps: 22, worn: 0.6 });
}

/** The breaker: three shots, one from each barrel, like three waves. */
function breaker(f: Forge) {
  // ---- three barrels, fluted, and the ember that runs between them
  const barrels = [[0, 92], [12.5, 70], [-12.5, 70]] as const;
  for (const [x, y] of barrels) {
    f.put([x, y, 0]).lathe([[9.5, 96], [9.5, 420], [10.6, 421], [10.6, 520], [9.6, 522], [6.6, 522], [6, 520], [6, 486], [0.01, 486]], 'iron', 20);
    for (let i = 0; i < 6; i++) f.lathe([[9.3, 318 + 14 * i], [12.2, 319.6 + 14 * i], [12.2, 325.4 + 14 * i], [9.3, 327 + 14 * i]], 'bronze', 20, 0.8);
  }
  f.put([0, 78, 0]).lathe([[0.01, 118], [6.4, 119], [6.4, 418], [0.01, 420]], 'ember', 12);
  // ---- what holds them, cast around all three; at their end, five fins and a crown
  const around = (wide: number) =>
    Array.from({ length: 48 }, (_, i): Two => {
      const a = (2 * Math.PI * i) / 48;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      // as far from the middle as the farthest of three circles
      const r = Math.max(...barrels.map(([x, y]) => {
        const [u, v] = [x, y - 77];
        const off = u * s - v * c;
        const h = wide * wide - off * off;
        return h > 0 ? u * c + v * s + Math.sqrt(h) : 0;
      }), wide * 0.9);
      return [-r * c, r * s];
    });
  const band = (z: number, long: number, wide: number, stuff: 'bronze' | 'iron' = 'bronze', file = 1.8) => void f.put([0, 77, z], [0, 90, 0]).plate(around(wide), long, stuff, file);
  band(302, 15, 16);
  band(424, 11, 15.5);
  for (let i = 0; i < 5; i++) band(441 + 11 * i, 5.4, 16.6 - 0.35 * i, 'iron', 1.1);
  band(502, 14, 17);
  f.put();
  // ---- the hull: one block, cut away where it is not needed
  const block: Section[] = [[-126, 92, 66, 10, 4], [-116, 97, 60, 14, 5], [-70, 104, 47, 17, 7], [-12, 107, 43, 18.5, 8], [58, 107, 43, 19.5, 8], [104, 106, 46, 23, 9], [122, 104, 50, 24, 9]];
  f.hull(block, 'iron', 1.3);
  // its two cheeks, of watered steel, held by a line of bronze
  const cheek = [[-98, 91], [-46, 97], [70, 97], [92, 89], [108, 89], [108, 62], [88, 54], [30, 52], [14, 60], [-34, 60], [-52, 54], [-92, 70]] as const;
  for (const s of SIDES) {
    f.put([s * 19.6, 0, 0]).plate(cheek, 4.6, 'bronze', 1.1);
    f.put([s * 21.2, 0, 0]).plate(cheek.map(([z, y]) => [6 + (z - 6) * 0.955, 76 + (y - 76) * 0.86] as const), 4.4, 'steel', 1, 1, [slit(38, 82, 86, 11), slit(-58, 77, 40, 5, 0)]);
  }
  f.put().rivets([[-87, 83], [-47, 60], [28, 58], [96, 66], [96, 84], [-40, 91]], 23, 3.6, 'bronze');
  // behind its slit, the ember of the chamber
  f.plate([[-10, 88], [86, 88], [86, 76], [-10, 76]], 41, 'ember', 0.6, 0.8);
  f.plate([[-80, 80], [-36, 80], [-36, 74], [-80, 74]], 38, 'ember', 0.6, 0.8);
  // ---- the slits of its shroud: the ember shows between the barrels
  const shroud = [[116, 106], [300, 104], [330, 99], [334, 92], [318, 62], [290, 55], [128, 52], [116, 58]] as const;
  const gills = Array.from({ length: 6 }, (_, i) => slit(150 + 27 * i, 81, 13, 32 - 1.6 * i, 16));
  for (const s of SIDES) {
    f.put([s * 25, 0, 0], [0, 0, 0]).plate(shroud, 5, 'iron', 1.3, 1, gills);
    f.put([s * 27.4, 0, 0]).plate([[120, 103], [298, 101], [324, 97], [326, 94], [298, 97.4], [120, 99]], 3, 'bronze', 0.8);
    f.put([s * 27.4, 0, 0]).plate([[132, 60], [290, 62.6], [314, 68], [312, 64], [289, 57.6], [132, 55]], 3, 'bronze', 0.8);
  }
  f.put().hull([[116, 109, 100, 22, 5, 2], [296, 107, 99, 20, 5, 2], [330, 103, 98, 12, 3, 1.5]], 'iron', 1);
  // ---- what goes back at each shot, in its slit; its handle on the left
  f.on('bolt').put([0, 82, 44]).lathe([[0.01, -20], [7.4, -20], [8.4, -18.6], [8.4, 18.6], [7.4, 20], [0.01, 20]], 'steel', 16);
  for (const s of SIDES) f.put([s * 22.4, 82, 34]).plate(slit(0, 0, 40, 9), 3.4, 'steel', 0.8, 1, [slit(-10, 0, 3, 5), slit(-4, 0, 3, 5), slit(2, 0, 3, 5)]);
  f.put().rod([[21, 82, 50], [30, 83, 50], [40, 85, 47]], (t) => 4.6 - 0.6 * t, 'steel', { sides: 12, worn: 0.8 });
  f.put([42, 85.4, 46.4], [0, 90, 0]).lathe([[0.01, -6], [5, -5], [7, -2], [7, 3], [5.4, 6], [0.01, 7]], 'bronze', 16);
  // ---- the wave: one blade from the shoulder over everything, and it breaks
  f.on('body').put();
  const back = curved([[-116, 95], [-84, 108], [-44, 122], [10, 133], [70, 137], [170, 137], [280, 132], [360, 128], [420, 129], [456, 127], [482, 117], [494, 101], [490, 93]], 6);
  const belly = curved([[484, 99], [472, 111], [452, 117], [420, 117.6], [360, 116], [330, 108], [300, 104], [120, 105], [0, 105], [-70, 102]], 5);
  const gap = (a: number, b: number, low: number, high: number) => curved([[a, low + 2], [a + 16, high - 3], [b - 10, high], [b, high - 5], [b - 14, low + 1], [a + 8, low]], 4, true);
  f.plate([...back, ...belly], 9, 'bronze', 2.4, 1, [gap(-22, 52, 111, 124), gap(66, 148, 111, 127), gap(162, 240, 111, 125), gap(254, 326, 112, 122)]);
  for (const s of SIDES) f.put([s * 4.8, 0, 0]).plate([...back.map(([z, y]) => [z, y - 2.6] as const), ...flip(back).reverse().map(([z, y]) => [z, y - 5] as const)], 1.6, 'steel', 0.5);
  // where one looks through, and what one lays on it
  f.put([0, 153, 6]).lathe([[9.6, -3], [11.6, -2], [11.6, 2], [9.6, 3], [8.4, 1.8], [8.4, -1.8], [9.6, -3]], 'steel', 30);
  f.put().plate([[-12, 128], [26, 132], [16, 140], [11, 145.5], [1, 145.5], [-2, 140]], 7, 'iron', 1.4);
  for (const s of SIDES) f.put([s * 6.2, 0, 0]).plate([[-6, 131], [20, 133], [11, 146], [10, 156], [2, 156], [1, 146]], 3, 'iron', 0.9);
  f.put().plate([[386, 124], [420, 124], [413, 138], [408, 152], [404, 152], [400, 138]], 3, 'iron', 0.8);
  f.put([0, 151.4, 405.4]).lathe([[0.01, -3], [1.8, -2.4], [1.8, 2.4], [0.01, 3]], 'ember', 10);
  // ---- the drum that holds the rounds: a wave winds up on each side, ten windows on what is left
  f.on('store').put([0, 18, 108], [0, 90, 0]).lathe([[0.01, -18], [34, -18], [40, -16], [43, -12.6], [43, -5], [41, -4], [41, 4], [43, 5], [43, 12.6], [40, 16], [34, 18], [0.01, 18]], 'iron', 44);
  const around10 = Array.from({ length: 10 }, (_, i) => {
    const a = ((90 - 36 * i) * Math.PI) / 180;
    return [108 + 31 * Math.cos(a), 18 + 31 * Math.sin(a), (i + 0.5) / 10] as const;
  });
  windows(f, around10, 17.6, 5);
  for (const s of SIDES) {
    const spiral = Array.from({ length: 26 }, (_, i) => {
      const a = 0.45 * i;
      const r = 22 * 0.92 ** i;
      return [s * (18.4 + 3 * (1 - 0.92 ** i)), 18 + r * Math.sin(a + 1.2), 108 + r * Math.cos(a + 1.2)] as const;
    });
    f.put().rod(spiral, (t) => 3.1 - 1.6 * t, 'bronze', { sides: 8, steps: 80, worn: 0.8 });
  }
  f.put().hull([[84, 60, 46, 12, 2], [90, 72, 46, 12.4, 2], [122, 72, 46, 12.4, 2], [128, 60, 46, 12, 2]], 'steel', 0.9);
  f.on('body');
  handle(f);
  // ---- where the left hand holds it: a grip slung under the shroud between two feet
  f.put().rod([[0, 48, 150], [0, 36, 172], [0, 31.5, 200], [0, 31, 236], [0, 35, 268], [0, 46, 290]], (t) => 9 + 4.6 * Math.sin(Math.PI * t), 'canvas', { sides: 20, steps: 84, wound: 10 });
  f.hull([[132, 58, 50, 15, 3], [140, 58, 41, 13, 4], [160, 56, 36, 10, 4], [168, 46, 38, 7, 3]], 'iron', 1);
  f.hull([[272, 46, 36, 7, 3], [282, 58, 34, 11, 4], [306, 60, 40, 13, 4], [316, 60, 54, 12, 2]], 'iron', 1);
  // ---- the shoulder: cut out of one plate, and as light as it can be
  const stock = [[-108, 94], [-150, 96], [-284, 90], [-292, 84], [-294, -22], [-282, -30], [-262, -26], [-178, 22], [-128, 46], [-104, 56]] as const;
  f.put().plate(stock, 21, 'iron', 3, 1, [[[-138, 80], [-206, 78], [-206, 40], [-186, 36], [-134, 62]], [[-218, 76], [-270, 74], [-272, 2], [-218, 34]]]);
  for (const s of SIDES) f.put([s * 10.8, 0, 0]).plate([[-112, 91], [-150, 93], [-282, 87], [-282, 82], [-150, 87.4], [-112, 85]], 2.6, 'bronze', 0.8);
  f.put().rivets([[-122, 72], [-212, 58], [-280, 78], [-280, -14]], 10.4, 3.8, 'bronze');
  f.rod([[0, 95, -146], [0, 98, -196], [0, 95, -258]], (t) => [12.5 + 1.5 * Math.sin(Math.PI * t), 7 + 2 * Math.sin(Math.PI * t)], 'canvas', { sides: 18, steps: 64, wound: 7.5 });
  f.plate(curved([[-288, 94], [-300, 90], [-307, 40], [-309, -10], [-303, -36], [-290, -34], [-291, 30]], 5, true), 30, 'hide', 5);
  strap(f, [0, 34, -196], [0, 38, 306]);
}

/** A strip of hide that hangs under it. */
function strap(f: Forge, [, y, z]: readonly [number, number, number], [, v, w]: readonly [number, number, number]) {
  for (const [a, b] of [[y, z], [v, w]] as const) f.put([0, a - 9, b], [0, 90, 0]).lathe([[7, -1.7], [8.7, -1.7], [9.4, 0], [8.7, 1.7], [7, 1.7], [6.3, 0], [7, -1.7]], 'bronze', 16);
  f.put();
}

/** The needle: a barrel in a thread of light, which goes round it ring after ring, and its eye. */
function needle(f: Forge) {
  // ---- the barrel; its rings, each smaller than the last, the thread shining in them
  f.put([0, 78, 0]).lathe([[18, 60], [18, 92], [15.4, 96], [14.4, 140], [12, 330], [9.4, 640], [8.4, 744], [0.01, 744]], 'iron', 24);
  for (let i = 0; i < RINGS.count; i++) {
    const z = RINGS.from + i * RINGS.apart;
    const r = 21 - 1.15 * i;
    f.put([0, 78, z]).lathe([[r - 6, -13], [r - 1, -12], [r, -10.6], [r, -5], [r - 1.4, -4]], 'bronze', 26);
    f.lathe([[r - 1.4, 4], [r, 5], [r, 10.6], [r - 1, 12], [r - 6, 13]], 'bronze', 26);
    f.glow(z).lathe([[r - 2, -4.6], [r - 1.5, -2.4], [r - 1.5, 2.4], [r - 2, 4.6]], 'cell', 26).glow();
    if (i) for (const a of [90, 210, 330]) {
      const [c, s] = [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)];
      const at = (k: number, w: number): Three => [k * c, k * s, w];
      f.put([0, 78, 0]).rod([at(r - 1.4, z - RINGS.apart + 11), at(r - 2.6, z - RINGS.apart / 2), at(r - 2.6, z - 11)], 2, 'steel', { sides: 8, steps: 4, worn: 0.8, ends: false });
    }
  }
  // two blades that keep it straight, open so that the wind goes through
  for (const s of SIDES) f.put([0, 78, 0], [0, 0, s > 0 ? 28 : 152]).plate([[104, 1], [340, 1], [700, -2.5], [736, -3]].map(([z, y]) => [z, y + 1.4] as const).concat([[736, -5.6], [700, -5.6], [340, -4], [104, -4]]), 3, 'iron', 0.7);
  // ---- its eye: one long blade, and a hole through it where the thread ends
  f.put();
  const eye = curved([[712, 88], [760, 95], [822, 101], [872, 94], [912, 82.4], [926, 78], [912, 73.6], [872, 62], [822, 55], [760, 61], [712, 68]], 6, true);
  f.plate(eye, 10, 'steel', 3.2, 1, [curved([[776, 78], [800, 86.6], [836, 88.6], [866, 83], [880, 78], [866, 73], [836, 67.4], [800, 69.4]], 5, true)]);
  f.plate(curved([[776, 78], [800, 86.6], [836, 88.6], [866, 83], [880, 78], [866, 73], [836, 67.4], [800, 69.4]].map(([z, y]) => [828 + (z - 828) * 1.09, 78 + (y - 78) * 1.26] as const), 5, true), 13, 'bronze', 1, 1, [curved([[776, 78], [800, 86.6], [836, 88.6], [866, 83], [880, 78], [866, 73], [836, 67.4], [800, 69.4]], 5, true)]);
  for (const s of SIDES) f.glow(828).rod([[0, 78 + s * 9.6, 806], [0, 78 + s * 5, 826], [0, 78, 846], [0, 78, 872]], (t) => 1.9 - 0.9 * t, 'cell', { sides: 8, steps: 18, ends: false }).glow();
  f.put([0, 78, 0]).lathe([[8, 736], [13, 740], [14, 744], [14, 762], [12, 766], [6, 768]], 'bronze', 24);
  // ---- the breech
  f.put([0, 78, 0]).lathe([[0.01, -118], [11, -118], [15, -114.5], [17, -106], [17, 40], [22, 44], [23.4, 47], [23.4, 88], [21, 92], [18, 94]], 'steel', 32);
  for (const z of [48, 62, 76]) f.put([0, 78, z]).lathe([[23, 0], [25, 1.2], [25, 5], [23, 6.2]], 'bronze', 32);
  f.put().hull([[-128, 82, 52, 9, 3], [-112, 88, 47, 13, 5, 6], [-20, 92, 42, 15.5, 6, 6], [84, 92, 43, 16.5, 6, 6], [112, 84, 52, 15, 6, 6], [126, 78, 60, 12, 4]], 'iron', 1.3);
  const cheek = [[-104, 74], [-62, 82], [30, 82], [44, 74], [96, 74], [108, 64], [84, 50], [14, 48], [-10, 54], [-70, 53], [-104, 60]] as const;
  for (const s of SIDES) {
    f.put([s * 16.4, 0, 0]).plate(cheek, 3.6, 'bronze', 0.9);
    f.put([s * 17.8, 0, 0]).plate(cheek.map(([z, y]) => [2 + (z - 2) * 0.96, 65 + (y - 65) * 0.84] as const), 3.4, 'steel', 0.8, 1, [slit(-44, 68, 78, 8)]);
  }
  f.put().plate([[-88, 73], [0, 73], [0, 63], [-88, 63]], 34, 'ember', 0.6, 0.8);
  f.rivets([[-94, 67], [12, 74], [22, 55], [90, 57], [92, 68]], 19.2, 3.4, 'bronze');
  // its lever
  f.on('bolt').put([0, 78, 0]).lathe([[0.01, -140], [8, -140], [11, -137], [12, -132], [12, -119], [0.01, -119]], 'steel', 20);
  f.glow(-140).lathe([[7, -140.6], [0.01, -141]], 'cell', 16).glow();
  f.put().rod([[-6, 78, -108], [-24, 77, -108], [-42, 68, -110], [-56, 55, -114]], (t) => 5.6 - 1.6 * t, 'steel', { sides: 12, worn: 0.8 });
  f.put([-61, 50, -115]).lathe([[0.01, -11.5], [6.6, -9.4], [10.6, -4.8], [11.6, 0], [10.6, 4.8], [6.6, 9.4], [0.01, 11.5]], 'bronze', 20);
  f.on('body');
  // ---- what one sees through: a heavy tube in a cover of cloth, a hood over its glass
  const high = 139;
  f.put([0, high, 0]).lathe([[14.6, -92], [19, -92], [21, -89.6], [21, -62], [19, -59], [15.4, -50], [14.6, -42], [14.6, 112], [15.6, 120], [25, 150], [27, 157], [27, 214], [25.4, 217], [22.4, 217], [21.4, 194]], 'iron', 36);
  for (const [z, r] of [[-78, 21], [-70, 21], [166, 27], [174, 27], [206, 27]] as const) f.lathe([[r - 0.4, z - 2.4], [r + 1.4, z - 1.4], [r + 1.4, z + 1.4], [r - 0.4, z + 2.4]], 'bronze', 36);
  f.lathe([[0.01, -84.5], [8, -85.4], [14.8, -87]], 'glass', 28);
  f.lathe([[21.6, 194], [12, 197.4], [0.01, 198.6]], 'glass', 32);
  f.put().rod([[0, high, 30], [0, high, 66], [0, high, 104]], (t) => 15.8 + 0.8 * Math.sin(Math.PI * t), 'canvas', { sides: 22, steps: 60, wound: 5.5, ends: false });
  // what turns on it: up, and to the side
  for (const [at, turn] of [[[0, high + 13, -2], [-90, 0, 0]], [[13, high, -2], [0, 90, 0]]] as const) {
    f.put(at as Three, turn as Three).lathe([[12, 0], [12, 4], [10, 5], [10, 8], [11.6, 9], [11.6, 18], [10, 19.6], [0.01, 19.6]], 'steel', 18);
    f.lathe([[11.5, 12], [12.6, 12.8], [12.6, 15.2], [11.5, 16]], 'bronze', 18);
  }
  f.put([0, high, -2]).lathe([[14.4, -15], [18.4, -13], [18.4, 13], [14.4, 15]], 'steel', 28);
  for (const z of [-34, 114]) {
    f.put([0, high, z]).lathe([[14, -9], [19, -7], [19, 7], [14, 9]], 'iron', 28);
    f.put().plate([[z * 0.8 - 20, 88], [z * 0.8 + 20, 88], [z + 9, 112], [z + 8, 124], [z - 8, 124], [z - 9, 112]], 13, 'iron', 2, 1, [[[z * 0.85 - 9, 95], [z * 0.85 + 9, 95], [z + 3, 112], [z - 3, 112]]]);
  }
  // ---- its rounds: five windows, one for each
  f.on('store').put().hull([[24, 60, 6, 10.5, 1.6, 3], [30, 60, 2, 11.6, 1.6, 3], [68, 60, -3, 11.6, 1.6, 3], [76, 60, 0, 10.5, 1.6, 3]], 'iron', 0.9);
  for (const s of SIDES) f.put([s * 11.7, 0, 0]).plate([[30, 46], [70, 46], [68, 3], [33, 7]], 2.4, 'steel', 0.8, 1, [0, 1, 2, 3, 4].map((i) => slit(51, 41 - 7.6 * i, 26, 4.4)));
  for (let i = 0; i < 5; i++) f.glow(0.9 - 0.2 * i).put([0, 41 - 7.6 * i, 51]).plate(slit(0, 0, 28, 5.4), 24, 'cell', 0.4).glow();
  f.put().hull([[26, 3, -4, 11, 1.6], [76, -2, -10, 11, 1.6]], 'bronze', 0.9);
  f.on('body');
  handle(f, 20);
  // ---- where the left hand holds it, and two legs folded under the barrel
  f.put().rod([[0, 72, 126], [0, 71, 190], [0, 72, 250], [0, 75, 300]], (t) => [15.5 + 3 * Math.sin(Math.PI * t), 18 + 4 * Math.sin(Math.PI * t)], 'canvas', { sides: 22, steps: 110, wound: 11 });
  for (const z of [126, 300]) f.put([0, 75, z]).lathe([[13, -7], [21, -5], [21, 5], [13, 7]], 'steel', 28);
  f.put().hull([[306, 62, 44, 9, 2], [318, 62, 40, 13, 3], [340, 62, 42, 13, 3], [350, 60, 48, 8, 2]], 'iron', 1);
  for (const s of SIDES) {
    f.put().rod([[s * 11, 50, 326], [s * 12, 48, 430], [s * 11, 49, 536]], (t) => [4.6 - t, 5.4 - t], 'iron', { sides: 10, steps: 8, worn: 0.5 });
    f.rod([[s * 11, 49, 500], [s * 11, 49, 548], [s * 13, 45, 566]], (t) => [5.6 + 2 * t, 4 + t], 'bronze', { sides: 10, steps: 8, worn: 0.7 });
  }
  // ---- the shoulder: a blade with three holes, cloth where the cheek lies
  const stock = [[-108, 80], [-150, 88], [-300, 86], [-316, 80], [-318, -30], [-306, -38], [-286, -34], [-204, 14], [-150, 36], [-106, 48]] as const;
  f.put().plate(stock, 19, 'iron', 3, 1, [[[-136, 72], [-188, 73], [-190, 38], [-146, 50]], [[-202, 73], [-250, 72], [-252, 10], [-204, 33]], [[-264, 71], [-298, 68], [-300, -14], [-266, 2]]]);
  for (const s of SIDES) f.put([s * 9.8, 0, 0]).plate([[-112, 77], [-150, 84.6], [-304, 82], [-304, 77], [-150, 79], [-112, 71]], 2.4, 'bronze', 0.8);
  f.put().rivets([[-122, 62], [-195, 62], [-258, 62], [-307, 74], [-308, -24]], 9.4, 3.6, 'bronze');
  f.rod([[0, 90, -176], [0, 94, -226], [0, 90, -286]], (t) => [13 + 2 * Math.sin(Math.PI * t), 9 + 3 * Math.sin(Math.PI * t)], 'canvas', { sides: 20, steps: 64, wound: 7 });
  f.plate(curved([[-312, 88], [-326, 82], [-335, 30], [-334, -32], [-326, -46], [-313, -42], [-316, 26]], 5, true), 27, 'hide', 4.6);
  strap(f, [0, -34, -290], [0, 44, 330]);
}

/** The rattle: a toothed wheel that goes round by one at each shot, and drives six barrels round with it. */
function rattle(f: Forge) {
  const bore = 72;
  // ---- six barrels, and the ember in the middle
  f.on('spin').put([0, bore, 0]).lathe([[0.01, 58], [8.4, 58], [8.4, 226], [6, 232], [0.01, 233]], 'ember', 16);
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI * i) / 3;
    f.put([15.6 * Math.sin(a), bore + 15.6 * Math.cos(a), 0]).lathe([[5, 58], [5, 214], [6.2, 216], [6.2, 246], [5.4, 248], [3.4, 248], [3, 246], [3, 220], [0.01, 220]], 'iron', 14);
  }
  // the three stars that hold them
  const star = Array.from({ length: 48 }, (_, i): Two => {
    const a = (2 * Math.PI * i) / 48;
    const r = 18.6 + 4.4 * Math.max(0, Math.cos(6 * a)) ** 0.6;
    return [-r * Math.cos(a), r * Math.sin(a)];
  });
  for (const [z, long, stuff] of [[96, 9, 'bronze'], [150, 6, 'steel'], [204, 8, 'bronze'], [226, 5, 'steel']] as const) f.put([0, bore, z], [0, 90, 0]).plate(star, long, stuff, 1.2);
  f.on('body').put();
  // ---- the arms of the cage, and the crown they carry
  for (const a of [40, 140, 270]) {
    const [c, s] = [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)];
    f.put([0, bore, 0], [0, 0, a - 90]).plate([[66, 25], [90, 31], [196, 30], [214, 26.4], [214, 24], [190, 26], [92, 27], [66, 21]], 9, 'iron', 1.2, 1, [slit(120, 28.6, 34, 1.6), slit(166, 28.4, 34, 1.6)]);
    f.put([28 * c, bore + 28 * s, 210], [0, 0, a]).lathe([[0.01, -5], [3.4, -4], [3.4, 4], [0.01, 5]], 'bronze', 10);
  }
  f.put([0, bore, 0]).lathe([[24.4, 203], [29, 205], [29, 217], [27, 220], [24.4, 220], [23.6, 218], [23.6, 205], [24.4, 203]], 'bronze', 36);
  // ---- the body: a block between two cheeks, the wheel in it
  f.put().hull([[-98, 86, 64, 9, 4], [-84, 92, 54, 14, 5], [-30, 92, 45, 17, 6], [-16, 80, 44, 17, 3, 6]], 'iron', 1.2);
  f.hull([[-18, 60, 43, 17, 2, 6], [66, 60, 45, 19, 2, 6]], 'iron', 1.2);
  f.hull([[62, 98, 46, 20, 9], [74, 98, 46, 23, 10], [88, 95, 49, 23, 10], [94, 92, 52, 20, 10]], 'iron', 1.2);
  const cheek = [[-88, 86], [-60, 97], [-30, 97], [-16, 104], [2, 108], [46, 108], [60, 101], [80, 96], [80, 56], [64, 46], [8, 44], [-22, 41], [-66, 48], [-90, 64]] as const;
  const eye = arc(WHEEL[0], WHEEL[1], 25, 0, 345, 23);
  for (const s of SIDES) {
    f.put([s * 19, 0, 0]).plate(cheek, 4.4, 'bronze', 1.1, 1, [eye]);
    f.put([s * 20.8, 0, 0]).plate(cheek.map(([z, y]) => [-4 + (z + 4) * 0.95, 74 + (y - 74) * 0.89] as const), 4, 'steel', 0.9, 1, [arc(WHEEL[0], WHEEL[1], 27, 0, 345, 23), slit(-56, 82, 26, 4.4, 4), slit(-56, 73, 26, 4.4, 4), slit(-56, 64, 26, 4.4, 4)]);
    f.put([s * 19, WHEEL[1], WHEEL[0]], [0, s * 90, 0]).lathe([[25, 0], [25, 4.6], [27, 5.6], [29, 5], [29.6, 3]], 'bronze', 32);
  }
  f.put().plate([[-72, 86], [-40, 86], [-40, 60], [-72, 60]], 38.6, 'ember', 0.6, 0.8);
  f.rivets([[-80, 78], [-78, 62], [-24, 54], [66, 58], [70, 90]], 22.4, 3.4, 'bronze');
  // ---- the wheel: twelve teeth that all lean the same way, twelve windows; it drives what turns
  const [cz, cy, r] = WHEEL;
  const teeth: Two[] = [];
  for (let i = 0; i < 12; i++) for (const [k, q] of [[0, 0.86], [0.62, 0.95], [0.8, 1], [0.92, 0.98], [0.96, 0.86]] as const) {
    const a = (2 * Math.PI * (i + k)) / 12;
    teeth.push([cz + q * r * Math.cos(a), cy + q * r * Math.sin(a)]);
  }
  f.on('store').put().plate(teeth, 20, 'steel', 1.6);
  f.plate(arc(cz, cy, r * 0.8, 0, 345, 23), 27, 'iron', 2);
  windows(f, Array.from({ length: 12 }, (_, i) => {
    const a = (2 * Math.PI * (i + 0.45)) / 12;
    return [cz + 17.4 * Math.cos(a), cy + 17.4 * Math.sin(a), (i + 0.5) / 12] as const;
  }), 13.2, 2.7);
  f.put([0, cy, cz], [0, 90, 0]).lathe([[0.01, -21], [6, -21], [9, -19], [9, 19], [6, 21], [0.01, 21]], 'bronze', 20);
  for (const s of SIDES) f.put([s * 20.4, cy, cz]).plate([[-6, -1.6], [6, -1.6], [6, 1.6], [-6, 1.6]], 3, 'steel', 0.6);
  // what covers it, and opens; it carries what one looks through
  f.on('lid').put().plate([...arc(cz, cy, r + 5, 172, 62, 12), ...arc(cz, cy, r + 1.6, 62, 172, 12)], 15, 'iron', 1);
  for (const s of SIDES) f.put([s * 8.6, 0, 0]).plate([...arc(cz, cy, r + 6.4, 176, 58, 12), ...arc(cz, cy, r + 0.6, 58, 176, 12)], 2.6, 'bronze', 0.8);
  // what strikes it, behind
  f.on('bolt').put().plate(curved([[-64, 84], [-60, 100], [-48, 108], [-30, 108], [-19, 101], [-22, 97], [-34, 101], [-46, 98], [-50, 86]], 4, true), 8, 'bronze', 1.8);
  f.on('body');
  handle(f, 14);
  // ---- the left hand has a handle of its own
  f.put().rod([[0, 46, 132], [0, 26, 136], [0, -10, 137], [0, -42, 134]], (t) => 13 + 1.5 * Math.sin(3 * Math.PI * t), 'canvas', { sides: 18, steps: 60, wound: 6.5 });
  f.put([0, -44, 134], [84, 0, 0]).lathe([[0.01, 10], [9, 9], [14, 5], [15, 0], [14, -4], [9, -5]], 'steel', 18);
  f.put().hull([[84, 60, 47, 12, 2, 5], [112, 46, 38, 12, 2, 4], [160, 46, 38, 11, 2, 4], [206, 47, 42, 7, 2]], 'iron', 1.1);
  // ---- what one looks along
  f.plate([[196, 96], [220, 96], [218, 100], [221, 131], [217.8, 131], [208, 106], [198, 101]], 3, 'iron', 0.8);
  f.put([0, 130.6, 219.4]).lathe([[0.01, -2.6], [1.7, -2], [1.7, 2], [0.01, 2.6]], 'ember', 10);
  f.put([0, 131, -74]).lathe([[7.2, -2.6], [9.4, -1.6], [9.4, 1.6], [7.2, 2.6], [6.4, 1.6], [6.4, -1.6], [7.2, -2.6]], 'steel', 28);
  for (const s of SIDES) f.put([s * 8, 0, 0]).plate([[-86, 90], [-64, 92], [-70, 108], [-71, 128], [-77, 128], [-78, 108]], 3, 'iron', 0.9);
  // ---- the shoulder: two blades that slide into it, and a pad
  for (const s of SIDES) f.put([s * 13.5, 0, 0]).plate([[-70, 84], [-176, 84], [-196, 74], [-204, -14], [-196, -22], [-186, -16], [-176, 50], [-160, 66], [-70, 68]], 5, 'iron', 1.2, 1, [slit(-110, 76, 40, 5), slit(-152, 76, 26, 5)]);
  f.put().rod([[0, 72, -190], [0, 40, -197], [0, 2, -198]], (t) => [19.5, 8 + 2 * Math.sin(Math.PI * t)], 'canvas', { sides: 20, steps: 56, wound: 6 });
  strap(f, [0, 66, -104], [0, 38, 180]);
}

/** The middle of the wheel of the rattle, z then y, and how large it is; the middle of what turns, y; what opens turns there, z then y: millimetres. */
export const WHEEL = [24, 82, 40] as const;
export const BORE = 72;
export const HINGE = [66, 96] as const;
/** The rings of the needle: the first, how far apart, how many, millimetres. */
export const RINGS = { from: 384, apart: 57, count: 6 } as const;

const SHAPES: Record<ArmKind, (f: Forge) => void> = { breaker, needle, rattle };

/** All the pieces of that one; `fine`: to be seen from near. */
export function forge(kind: ArmKind, fine: boolean) {
  const f = new Forge(fine);
  SHAPES[kind](f);
  return f.done();
}
