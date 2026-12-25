import * as THREE from 'three';

/** Metres per second, whatever it does. */
export const PACE = 1.6;
/**
 * The field: a flat plain of spice, two kilometres across. The machine goes up
 * and down two rows of it, square to the wind, metres: its middle, how long a
 * row is, how tightly it turns at the end of each.
 */
export const FIELD = { x: -1400, z: -2050, row: 900, turn: 70 } as const;
const BEND = Math.PI * FIELD.turn;
const HALF = FIELD.row + BEND;
/** Once around, metres. */
export const LAP = 2 * HALF;
/** It starts digging a little after the end of a turn, and stops before the next one, metres. */
const EDGE = 12;
/** Seconds its chains need to stop or to start. */
const EASE = 3;
/** It has always been at work: seconds. */
const LONG = 1e3;

/** What the sand must know of it: how far along its lap it is, metres; is it there. */
export const harvesterOnSand = () => ({ uDug: { value: new THREE.Vector2() } });

/** Where it is, and what it does there. */
export interface Post {
  /** metres along its lap */
  along: number;
  x: number;
  z: number;
  /** the way it goes, on the map */
  way: THREE.Vector2;
  /** it goes up its second row, or has turned half way to it: the wind comes from its other side */
  back: boolean;
  /** 0..1: how fast its chains run; seconds they have run since the first day */
  digs: number;
  dug: number;
  /** seconds since it started to dig, and since it last stopped */
  on: number;
  off: number;
}

/** Seconds worked `t` seconds into a stretch that lasts `long`, from rest to rest. */
function worked(t: number, long: number) {
  const up = Math.min(Math.max(t, 0), EASE);
  const down = Math.min(Math.max(t - long + EASE, 0), EASE);
  return Math.min(Math.max(t, 0), long) - (up - (up * up) / (2 * EASE)) - (down * down) / (2 * EASE);
}

/** The same for everyone: nothing but the hour, seconds, says where it is. */
export function post(hour: number, to: Post): Post {
  const s = PACE * hour;
  const laps = Math.floor(s / LAP);
  const on = s - laps * LAP;
  to.along = on;
  const second = on >= HALF;
  const u = second ? on - HALF : on;
  // down the first row towards the south, to the left at its end, and up the second one, on its east
  const side = second ? 1 : -1;
  if (u < FIELD.row) {
    to.x = FIELD.x + side * FIELD.turn;
    to.z = FIELD.z - side * (u - FIELD.row / 2);
    to.way.set(0, -side);
  } else {
    const a = (u - FIELD.row) / FIELD.turn;
    to.x = FIELD.x + side * FIELD.turn * Math.cos(a);
    to.z = FIELD.z - side * (FIELD.row / 2 + FIELD.turn * Math.sin(a));
    to.way.set(-side * Math.sin(a), -side * Math.cos(a));
  }
  const half = u >= FIELD.row + BEND / 2;
  to.back = second !== half;
  const long = (FIELD.row - 2 * EDGE) / PACE;
  const t = (u - EDGE) / PACE;
  to.dug = worked(t, long) + (2 * laps + (second ? 1 : 0)) * worked(long, long);
  to.digs = Math.min(Math.min(Math.max(t / EASE, 0), 1), Math.min(Math.max((long - t) / EASE, 0), 1));
  to.on = t > 0 && t < long ? t : -1;
  to.off = t >= long ? t - long : t <= 0 ? t + HALF / PACE - long : LONG;
  return to;
}

export const nowhere = (): Post => ({ along: 0, x: 0, z: 0, way: new THREE.Vector2(0, 1), back: false, digs: 1, dug: 0, on: LONG, off: LONG });
