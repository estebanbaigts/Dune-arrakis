import * as THREE from 'three';
import type { Land } from '../world/Land';

/**
 * Where the spice may burst out of the sand, metres east and south: flat sand in the sun, away from the stones, from the
 * craft that wait and from the harvester, half a kilometre to two kilometres from where one arrives.
 */
export const SPOTS = [
  [-1108, 92], [-628, 3012], [-2948, 1532], [612, 1292], [-1428, 1772], [-2588, 132], [52, 252], [-1788, 2932],
  [-268, 1972], [-668, 1012], [-1788, 812], [-1788, -268], [-948, 2332], [-588, -428], [132, 2572], [12, 932],
  [-2788, 892], [452, 2012], [612, 652], [-828, 1612], [-1668, 2332], [-1148, 692], [-508, 132], [-1268, -428],
] as const satisfies readonly (readonly [x: number, z: number])[];
/**
 * One pocket after the other, seconds: a new one so often; it bursts so long after the last one is gone; its cloud goes up
 * for so long, then only a thread of it is left; at the end the wind takes back what nobody took.
 */
export const LASTS = { every: 480, bursts: 14, blows: 26, ends: 462, fades: 12 } as const;
/** Grams in all, for everyone; how far it stains the sand, metres, as it is whole, and when next to nothing is left. */
export const HOLDS = 600;
const WIDE = { whole: 24, least: 9, opens: 7 } as const;
/** Each time it is somewhere else: from one spot to the next in that many steps through the list, which has no part in common with it. */
const STRIDE = 7;

const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/**
 * A pocket of spice that bursts out of the sand, always in the same place and
 * at the same second for everyone: only the hour says where and when. What it
 * holds is shared: each tells the others what they took of it.
 */
export class Pocket {
  /** which one it is, since the first day */
  turn = -1;
  readonly at = new THREE.Vector3();
  /** seconds since it burst; before: less than nothing */
  age = -Infinity;
  /** grams one took of it oneself; what each of the others says they took; what they know was taken in all */
  mine = 0;
  private readonly others = new Map<number, number>();
  private known = 0;
  /** for the sand: where it is, how far it goes, metres, how much of it there is, 0..1 */
  readonly stain = new THREE.Vector4(0, 0, 1, 0);

  constructor(private readonly land: Land) {}

  /** What the sand must know of it. */
  static onSand() {
    return { uPocket: { value: new THREE.Vector4(0, 0, 1, 0) } };
  }

  /** One stands on it. */
  holds(x: number, z: number) {
    return this.shareAt(x, z) > 0;
  }

  /** Grams taken by everyone. */
  get taken() {
    let sum = this.mine;
    for (const grams of this.others.values()) sum += grams;
    return Math.min(Math.max(sum, this.known), HOLDS);
  }

  get left() {
    return this.open ? HOLDS - this.taken : 0;
  }

  /** Which one it is, short enough to be told. */
  get told() {
    return this.turn % 1e5;
  }

  /** There is spice on the sand now. */
  get open() {
    return this.age > 0 && this.age < LASTS.ends - LASTS.bursts;
  }

  /** `hour`: seconds since the first day. */
  step(hour: number) {
    const turn = Math.floor(hour / LASTS.every);
    if (turn !== this.turn) {
      this.turn = turn;
      this.mine = this.known = 0;
      this.others.clear();
      const [x, z] = SPOTS[(turn * STRIDE + Math.floor(turn / SPOTS.length)) % SPOTS.length];
      this.at.set(x, this.land.height(x, z), z);
    }
    this.age = hour - turn * LASTS.every - LASTS.bursts;
    const ends = LASTS.ends - LASTS.bursts - this.age;
    const share = this.left / HOLDS;
    const wide = share > 0 ? WIDE.least + (WIDE.whole - WIDE.least) * Math.sqrt(share) : WIDE.least;
    this.stain.set(this.at.x, this.at.z, Math.max(wide * smooth(0, WIDE.opens, this.age), 0.01), smooth(0, 2.5, this.age) * smooth(0, LASTS.fades, ends) * smooth(0, 0.03, share));
  }

  /** Which part of the sand is spice there, 0..1: as the sand shows it (shaders/sand.glsl.ts), without its finest tongues. */
  shareAt(x: number, z: number) {
    const { x: mx, y: mz, z: wide, w } = this.stain;
    const [dx, dz] = [x - mx, z - mz];
    const far = Math.hypot(dx, dz);
    if (w <= 0 || far > 1.4 * wide) return 0;
    const a = Math.atan2(dz, dx);
    return w * (1 - smooth(0.6, 1, (far / wide) * (1 + 0.1 * Math.sin(3 * a + mx) + 0.07 * Math.sin(5 * a + mz))));
  }

  /** One takes so many grams of it, if there are as many left. */
  take(grams: number) {
    const got = Math.min(grams, this.left);
    this.mine += got;
    return got;
  }

  /** What someone took of it, and what they know was taken by everyone; `turn`: as `told` says it. */
  hear(id: number, turn: number, grams: number, known: number) {
    if (turn !== this.told || !(grams >= 0) || !(known >= 0)) return;
    // never less than before, never more than there was
    this.others.set(id, clamp(Math.max(grams, this.others.get(id) ?? 0), 0, HOLDS));
    this.known = clamp(Math.max(known, this.known), 0, HOLDS);
  }
}
