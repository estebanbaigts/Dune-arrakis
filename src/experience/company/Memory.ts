import * as THREE from 'three';
import type { Flown } from '../play/Flight';
import { towards } from '../play/Flight';
import type { Led } from '../ships/Convoy';
import type { Moment, Ridden } from './said';

/**
 * Seconds. The others are shown as they were a moment ago, for their next word to be there already; without it they go on as
 * they went, not for long. Farther apart than `gap`, two words are not two moments of one movement: nothing moved in between.
 */
const LATE = 0.18;
const BLIND = 0.3;
const GAP = 0.3;
const BEFORE = 0.1;
/** How fast one forgets the quickest word that ever came: two clocks never beat quite alike. Seconds per second. */
const DRIFT = 0.004;
/** Words kept. */
const KEPT = 24;
/** From one word to the next nobody goes farther, metres: they were put somewhere else. */
const LEAP = 120;
const STEP = 6;

const mix = THREE.MathUtils.lerp;
const each = <T extends number[]>(a: T, b: T, k: number) => a.map((x, i) => mix(x, b[i], k)) as T;

/** Between two places, leaving and arriving at the right speed; past the last one, straight ahead. */
function pass<T extends number[]>(a: T, va: T, b: T, vb: T, span: number, k: number): T {
  if (k > 1) return b.map((x, i) => x + vb[i] * (k - 1) * span) as T;
  const [k2, k3] = [k * k, k * k * k];
  return a.map((x, i) => (2 * k3 - 3 * k2 + 1) * x + (k3 - 2 * k2 + k) * span * va[i] + (3 * k2 - 2 * k3) * b[i] + (k3 - k2) * span * vb[i]) as T;
}

/** What someone said lately, and what they do between two words. */
export class Memory {
  private readonly words: Moment[] = [];
  /** from their clock to ours: the quickest word so far */
  private behind = Infinity;
  private heard = -Infinity;
  private readonly p = new THREE.Quaternion();
  private readonly q = new THREE.Quaternion();

  /** `now`: our clock, seconds. */
  hear(word: Moment, now: number) {
    const last = this.words.at(-1);
    if (last && word.when <= last.when) {
      if (last.when - word.when < 5) return; // out of order
      this.words.length = 0; // another clock: they came back
      this.behind = Infinity;
    }
    this.behind = Math.min(this.behind + (Number.isFinite(this.heard) ? (now - this.heard) * DRIFT : 0), now - word.when);
    this.heard = now;
    this.words.push(word);
    if (this.words.length > KEPT) this.words.shift();
  }

  forget() {
    this.words.length = 0;
    this.behind = Infinity;
    this.heard = -Infinity;
  }

  /** Seconds since their last word. */
  silent(now: number) {
    return now - this.heard;
  }

  /** What their clock says of what is shown of them now, seconds; nothing was ever heard: null. */
  time(now: number) {
    return this.words.length ? now - this.behind - LATE : null;
  }

  /** What they do now. */
  at(now: number): Moment | null {
    const { words } = this;
    if (!words.length) return null;
    const t = now - this.behind - LATE;
    let i = words.length - 1;
    while (i > 0 && words[i - 1].when > t) i--;
    const b = words[i];
    const a = words[i - 1];
    if (!a || t <= a.when) return a ?? b;
    let from = a.when;
    if (b.when - a.when > GAP) from = b.when - BEFORE;
    if (t <= from) return a;
    const span = b.when - from;
    const k = Math.min(t, b.when + BLIND) - from;
    const jump = Math.hypot(b.craft.at[0] - a.craft.at[0], b.craft.at[2] - a.craft.at[2]) > LEAP;
    return { when: t, craft: jump ? b.craft : this.fly(a.craft, b.craft, span, k / span), foot: this.walk(a, b, span, k / span), rides: this.ride(a, b, span, k / span), left: b.left, ships: b.ships.map((s) => this.sail(a.ships.find((was) => was.which === s.which), s, span, k / span)) };
  }

  private fly(a: Flown, b: Flown, span: number, k: number): Flown {
    const c = Math.min(k, 1);
    const q = this.q.set(...a.turn).slerp(this.p.set(...b.turn), c);
    const still = b.stands && k > 1;
    return {
      ...b,
      at: still ? b.at : pass(a.at, a.speed, b.at, b.speed, span, k),
      ground: mix(a.ground, b.ground, c),
      turn: [q.x, q.y, q.z, q.w],
      speed: each(a.speed, b.speed, c),
      clock: Math.abs(b.clock - a.clock) < 1 ? mix(a.clock, b.clock, c) : b.clock,
      gait: each(a.gait, b.gait, c),
      legs: each(a.legs, b.legs, c),
      load: mix(a.load, b.load, c),
      lift: mix(a.lift, b.lift, c),
      spin: mix(a.spin, b.spin, c),
      nose: mix(a.nose, b.nose, c),
      thrust: mix(a.thrust, b.thrust, c),
      hold: mix(a.hold, b.hold, c),
    };
  }

  private ride({ rides: a }: Moment, { rides: b }: Moment, span: number, k: number): Ridden | null {
    if (!a || !b || a.kind !== b.kind || Math.hypot(b.at[0] - a.at[0], b.at[1] - a.at[1]) > LEAP) return b;
    const c = Math.min(k, 1);
    const goes = ({ turn, v }: Ridden): [number, number] => [Math.sin(turn) * v, Math.cos(turn) * v];
    return {
      kind: b.kind,
      at: pass(a.at, goes(a), b.at, goes(b), span, k),
      // past the last word it goes on turning as it did
      turn: a.turn + towards(a.turn, b.turn) * c + b.v * b.bend * Math.max(k - 1, 0) * span,
      v: mix(a.v, b.v, c),
      bend: mix(a.bend, b.bend, c),
      gas: mix(a.gas, b.gas, c),
    };
  }

  private sail(a: Led | undefined, b: Led, span: number, k: number): Led {
    if (!a || Math.hypot(b.ship.at[0] - a.ship.at[0], b.ship.at[2] - a.ship.at[2]) > LEAP) return b;
    const c = Math.min(k, 1);
    const up = (b.ship.at[1] - a.ship.at[1]) / span;
    const goes = ({ ship: { turn, v } }: Led): [number, number, number] => [Math.sin(turn) * v, up, Math.cos(turn) * v];
    const turns = 'spin' in b.ship ? b.ship.spin : b.ship.steer;
    const like = {
      at: pass(a.ship.at, goes(a), b.ship.at, goes(b), span, k),
      // past the last word it goes on turning as it did
      turn: a.ship.turn + towards(a.ship.turn, b.ship.turn) * c + turns * Math.max(k - 1, 0) * span,
      v: mix(a.ship.v, b.ship.v, c),
    };
    if (a.which === 0) return b.which === 0 ? { ...b, ship: { ...b.ship, ...like, spin: mix(a.ship.spin, b.ship.spin, c) } } : b;
    if (b.which === 0) return b;
    return { ...b, ship: { ...b.ship, ...like, steer: mix(a.ship.steer, b.ship.steer, c), pitch: mix(a.ship.pitch, b.ship.pitch, c), roll: mix(a.ship.roll, b.ship.roll, c) } };
  }

  private walk({ foot: a }: Moment, { foot: b }: Moment, span: number, k: number) {
    if (!a || !b || Math.hypot(b.at[0] - a.at[0], b.at[1] - a.at[1]) > LEAP) return b;
    const c = Math.min(k, 1);
    return {
      at: pass(a.at, a.speed, b.at, b.speed, span, k),
      speed: each(a.speed, b.speed, c),
      azimuth: a.azimuth + towards(a.azimuth, b.azimuth) * c,
      pitch: mix(a.pitch, b.pitch, c),
      high: mix(a.high, b.high, c),
      kneels: b.kneels,
      soft: b.soft,
      dies: b.dies,
      // the lift of the Enclume takes one from one floor to the other at once
      on: a.on && b.on && Math.abs(a.on[1] - b.on[1]) < STEP ? ([mix(a.on[0], b.on[0], c), mix(a.on[1], b.on[1], c), mix(a.on[2], b.on[2], c), a.on[3] + towards(a.on[3], b.on[3]) * c] as const) : b.on,
    };
  }
}
