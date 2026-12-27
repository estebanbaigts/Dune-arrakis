import * as THREE from 'three';

// Where a craft lands high in the rock, and the cave behind it: across, deep and up in the axes of the sietch, metres.

/** Its middle, its height, how far it goes; the cave: half its width, how deep it starts and where it stops, how high it is. */
export const DECK = { across: 112, deep: -150, high: 45, round: 27, cave: { half: 22.4, from: -8, to: 46, tall: 13.5 } } as const;
/** The two arms that would hold a craft: how far aside, how deep; how much room each takes from one who walks, and from one who flies. */
const ARMS = { aside: 17, deep: 2, walks: 0.8, flies: 3, up: 3 } as const;
/** Someone so little under it still stands on it. */
const STEP = 1.6;
/** The lamps under the vault of the cave: aside, how far in, how high over its floor, and how strong; and one on each side of its door. */
const LAMPS = { aside: [-17, 17], in: [9, 25, 40], up: 7.4, power: 2.6, door: { aside: [-2.3, 2.3], in: 45.4, up: 3.1, power: 0.7 } } as const;
/** Someone this close to the door at the back may push it. */
const NEAR = 3.8;
/** Where one stands having come through it, metres from it. */
const OUT = 2.6;

const at = (across: number, deep: number) => [across - DECK.across, deep - DECK.deep] as const;

/** Metres to its edge or to the walls of its cave, below 0 beyond: for one who walks. */
export function rim(across: number, deep: number) {
  const [p, q] = at(across, deep);
  const { round, cave } = DECK;
  const open = round - 0.9 - Math.hypot(p, 0.94 * q);
  const within = Math.min(cave.half - Math.abs(p), cave.to - q, q - cave.from);
  return Math.min(Math.max(open, within), Math.hypot(Math.abs(p) - ARMS.aside, q - ARMS.deep) - ARMS.walks);
}

/** It is under that place. */
export function under(across: number, deep: number) {
  const [p, q] = at(across, deep);
  return Math.hypot(p, 0.94 * q) < DECK.round + 0.3 || (Math.abs(p) < DECK.cave.half + 1.6 && q > 0 && q < DECK.cave.to + 0.2);
}

/** Someone at that height stands on it, or is over it. */
export const over = (across: number, high: number, deep: number) => high > DECK.high - STEP && under(across, deep);

/** 0..1: how far under the vault. */
export function inside(across: number, high: number, deep: number) {
  const [p, q] = at(across, deep);
  const { half, to, tall } = DECK.cave;
  return Math.abs(p) < half + 3 && q < to + 1 && high > DECK.high - 1 && high < DECK.high + tall + 2 ? THREE.MathUtils.smoothstep(q, 6, 24) : 0;
}

/** Metres to the arms, for one who flies. */
export function arms(across: number, high: number, deep: number) {
  const [p, q] = at(across, deep);
  return Math.hypot(Math.abs(p) - ARMS.aside, q - ARMS.deep, high - DECK.high - ARMS.up) - ARMS.flies;
}

/** The lamps of the cave, as Blender writes the others: across, deep, up, power. */
export const lamps = [
  ...LAMPS.in.flatMap((q) => LAMPS.aside.map((p) => [p, q, LAMPS.up, LAMPS.power])),
  ...LAMPS.door.aside.map((p) => [p, LAMPS.door.in, LAMPS.door.up, LAMPS.door.power]),
].map(([p, q, up, power]) => [DECK.across + p, DECK.deep + q, DECK.high + up, power]);

/** The door at the back: its foot; where one comes out of it. */
export const DOOR = { across: DECK.across, deep: DECK.deep + DECK.cave.to - 0.14, tall: 1.5 } as const;
export const THRESHOLD = [DOOR.across, DOOR.deep - OUT] as const;
export const atDoor = (across: number, high: number, deep: number) => high > DECK.high - STEP && Math.hypot(across - DOOR.across, deep - DOOR.deep) < NEAR;
/** Where a craft that is called up there comes down: the first with room, the farthest from whoever calls. */
export const PLACES = [[0, -5], [0, 4], [-5, -3], [5, -3]].map(([p, q]) => [DECK.across + p, DECK.deep + q] as const);
/** Whoever died opens their eyes under its vault, looking out; their craft stands ahead of them, its nose to the open: across, deep. */
export const WAKES = { one: [DECK.across - 7, DECK.deep + 19], craft: [DECK.across + 1, DECK.deep - 6] } as const;
/** It comes in from the open, over that place: across, deep. */
export const AIR = [DECK.across + 14, DECK.deep - 120] as const;
