import * as THREE from 'three';
import type { Rules } from '../arms/kinds';
import type { Kind } from './Drive';

/** What makes the two guns of a machine what they are. */
interface Barrels extends Pick<Rules, 'fast' | 'far' | 'power' | 'loud' | 'bolt'> {
  /** which part carries them; in the axes of the machine: how far aside their mouths are, how high, how far ahead; where the barrel comes out of its sleeve; its reach around its axis; how far it slides back, metres */
  part: 'bars' | 'body';
  out: number;
  up: number;
  ahead: number;
  from: number;
  wide: number;
  slides: number;
  /** how hard each round pushes the machine */
  kick: number;
  /** when each round is heard in the recording, and from where on it has only its echoes left, seconds */
  rounds: readonly number[];
  echo: number;
}

/**
 * As Blender gave them (production/blender/exports/rides/guns.js, branch blender). Three hits bring down someone on foot or
 * in a saddle, as those of a craft do; nineteen of the Blade a craft, or twelve of the Gale: nearly a whole burst.
 */
export const CANNONS: Record<Kind, Barrels> = {
  lame: {
    part: 'bars', out: 0.165, up: 0.745, ahead: 1.355, from: 1.03, wide: 0.036, slides: 0.045, kick: 0.16,
    rounds: [0.004, 0.113, 0.235, 0.357, 0.482, 0.6, 0.72, 0.835, 0.955, 1.073, 1.185, 1.298, 1.41, 1.522, 1.635, 1.752, 1.86, 1.97, 2.083, 2.185], echo: 2.27,
    fast: 430, far: 700, power: { craft: 0.75, body: 1, head: 1.5 }, loud: 0.9, bolt: { long: 20, wide: 0.3, flame: 1 },
  },
  rafale: {
    part: 'body', out: 0.235, up: 0.9, ahead: 1.695, from: 1.285, wide: 0.04, slides: 0.055, kick: 0.05,
    rounds: [0.004, 0.125, 0.25, 0.37, 0.49, 0.613, 0.733, 0.86, 0.975, 1.095, 1.215, 1.343, 1.468], echo: 1.55,
    fast: 430, far: 700, power: { craft: 1.25, body: 1, head: 1.5 }, loud: 1, bolt: { long: 22, wide: 0.3, flame: 1.25 },
  },
};

/** How much of their heat they lose per second; too hot, they refuse until they are down to that. */
const COOLS = 0.75;
const AGAIN = 0.12;
/** How soon a barrel is back in its place; how soon it is as red as it is hot, per second. */
const HOME = 16;
const REDDENS = 5;
/** Another one's rounds are told of now and then: the first waits so many seconds, so that the next ones are there in time; if none comes for so many more, they have let go; no more of them than that wait. */
const LATE = { first: 0.12, more: 0.15, most: 6 } as const;

/**
 * The trigger of a machine, and what its two barrels do. A burst is a whole recording, never a loop: each round leaves as it
 * is heard there, one gun after the other. Let go sooner, only the echoes of it are left; to its end, the barrels are red
 * and have to cool.
 */
export class Cannon {
  /** 0..1; they refuse */
  heat = 0;
  hot = false;
  /** seconds into the burst; below zero: silent. The round that comes next */
  at = -1;
  next = 0;
  /** how far each barrel has slid back, 0..1: the one on its left, the one on its right; how red both are */
  readonly back = new THREE.Vector2();
  readonly red = { value: 0 };
  /** how many bursts so far; how many of them were cut short: only the echoes of those are left to hear */
  bursts = 0;
  cuts = 0;
  private left = false;
  private held = false;
  /** those of another one that have yet to be seen, and for how long they wait still */
  private owed = 0;
  private waits = 0;

  constructor(readonly kind: Kind) {}

  /** The hand on it is gone. */
  drop() {
    if (this.at >= 0) this.lets();
  }

  /** Cold, and silent. */
  rest() {
    this.drop();
    this.heat = this.red.value = 0;
    this.hot = false;
    this.owed = 0;
    this.back.set(0, 0);
  }

  /** The other gun's turn: 1, the one on its left, -1, on its right. */
  turn() {
    this.left = !this.left;
    this.back[this.left ? 'x' : 'y'] = 1;
    return this.left ? 1 : -1;
  }

  /** A moment further, before `pull` or `pay`. Without a hand on it since the last time, it falls silent. */
  settle(dt: number) {
    if (!this.held) this.drop();
    this.held = false;
    if (this.at < 0) this.heat = Math.max(0, this.heat - COOLS * dt);
    if (this.hot && this.heat < AGAIN) this.hot = false;
    this.back.multiplyScalar(this.back.length() < 1e-3 ? 0 : Math.exp(-HOME * dt));
    this.red.value += (this.heat - this.red.value) * Math.min(REDDENS * dt, 1);
  }

  /** Somebody holds it; `fires`: and its trigger. How many rounds leave now. */
  pull(dt: number, fires: boolean) {
    this.held = true;
    if (this.at < 0) {
      if (!fires || this.hot) return 0;
      this.begins();
    }
    const count = this.runs(dt, Infinity);
    if (!fires && this.at >= 0) this.lets();
    return count;
  }

  /** Someone else has it, and has shot so many times more. */
  owe(count: number) {
    if (count && this.at < 0 && !this.owed) this.waits = LATE.first;
    this.owed = Math.min(this.owed + count, LATE.most);
  }

  /** The same for what is owed: how many leave now, each as it is heard here. */
  pay(dt: number) {
    this.held = true;
    if (this.at < 0) {
      if (!this.owed || (this.waits -= dt) > 0) return 0;
      this.begins();
    }
    const count = this.runs(dt, this.owed);
    this.owed -= count;
    if (this.at >= 0 && this.at - CANNONS[this.kind].rounds[this.next] > LATE.more) this.lets();
    return count;
  }

  /** Somebody shoots with it, or is about to. */
  get busy() {
    return this.at >= 0 || this.owed > 0;
  }

  private begins() {
    this.at = this.next = 0;
    this.bursts++;
  }

  /** How many rounds leave in that time, so many at most. */
  private runs(dt: number, most: number) {
    const { rounds } = CANNONS[this.kind];
    const before = this.next;
    this.at += dt;
    while (this.next < rounds.length && rounds[this.next] <= this.at && this.next - before < most) this.next++;
    const count = this.next - before;
    this.heat = Math.min(1, this.heat + count / rounds.length);
    if (this.next === rounds.length) {
      // the recording goes on alone, to its end
      this.at = -1;
      this.hot = true;
    }
    return count;
  }

  private lets() {
    this.at = -1;
    this.cuts++;
  }
}
