import * as THREE from 'three';
import type { Land } from '../world/Land';
import type { Solids } from '../play/Solids';
import type { Ask, Haul } from './Haul';
import { IDLE } from './Haul';
import type { Ray } from './Ray';

const { clamp, damp, lerp, euclideanModulo } = THREE.MathUtils;

export type SkimState = 'lies' | 'wakes' | 'rises' | 'flies' | 'comes' | 'falls' | 'broken';
/** The ray as somebody else sees it: metres, radians. `on`: where it lies on the Enclume, on its axes, and how it is turned there. */
export interface Skimmed {
  state: SkimState;
  at: [number, number, number];
  turn: number;
  pitch: number;
  roll: number;
  v: number;
  steer: number;
  /** 0..1: how much of it is broken; how many times its sting has struck */
  hurt: number;
  strikes: number;
  on: [number, number, number, number] | null;
}

/** Metres per second: without asking, what one gets by asking, what one loses by holding back; up, down; radians per second. */
const PACE = { slow: 24, more: 46, less: 14, climb: 13, sink: 9, turn: 1.05, bank: 0.92 };
/** Seconds until its fans lift it, metres over the sand until it goes; how fast it rises. */
const LEAVES = { hover: 0.7, lifts: 1.9, over: 4.5, climb: 4.6 };
/** It rides the dunes: how low it goes by itself, asked to go lower; from where on a wing may touch the sand; how high it can go: metres. */
const HIGH = { least: 3.2, low: 1.5, skims: 3.6, most: 780 };
/** How steep the way it can be asked to take, radians. */
const PATH = 0.62;
/** It looks for the deck of the Enclume as it comes down, that far; how fast it slides over it. */
const DECK = { near: 110, slides: 14, over: 5 };
/** The room it takes in the air, metres; what it loses of its speed against a stone; it breaks if it runs into one faster than that. */
const ROOM = { reach: 3.4, keeps: 0.55, breaks: 34 };
/** The end of the desert, from its middle, metres. */
const WALL = 12400;
/** Brought down: how fast it falls, goes on, and turns on itself. */
const WRECK = { falls: 30, goes: 20, spin: 2.6 };
/** Seconds until all that was broken of it is whole again. */
const MENDS = 15;
/** Its guns: seconds from one round to the next, how hot each makes them, how fast they cool, 0..1; how far its sting reaches, metres. */
const GUNS = { every: 0.085, heats: 0.036, cools: 0.42, again: 0.35 };
export const STING = 26;
/** Led by somebody else: how soon it is where they say, per second; rounds of theirs that come later than so many others are not seen. */
const NEARS = 14;
const LATE = 14;

export type SkimCue = 'start' | 'rise' | 'skim' | 'sting' | 'leave' | 'stop';

const v = new THREE.Vector3();
const w = new THREE.Vector3();
const e = new THREE.Euler();
const q = new THREE.Quaternion();
const lain = new THREE.Object3D();

/** How the ray goes: it wakes, rises on its fans, races low over the dunes, lies down on the sand or on the deck of the Enclume. */
export class Skimmer {
  readonly kind = 'ray' as const;
  state: SkimState = 'lies';
  readonly at = new THREE.Vector3();
  turn = 0;
  v = 0;
  vy = 0;
  /** where it lies on the Enclume, on its axes, and how it is turned there; null: it does not */
  on: { at: THREE.Vector3; way: number } | null = null;
  private time = 0;
  private pitch = 0;
  private roll = 0;
  private steer = 0;
  private lay = 1;
  private skims = false;
  /** how high its belly is over what is under it, metres */
  high = 0;
  /** where each wing tip is, and how far over the sand: metres */
  readonly tips = { L: new THREE.Vector4(), R: new THREE.Vector4() };
  /** 0..1; too hot, its guns wait */
  heat = 0;
  hot = false;
  /** how many rounds have left it so far */
  rounds = 0;
  private next = 0;
  private side: 'L' | 'R' = 'L';
  /** 0..1: how much of it is broken */
  hurt = 0;
  private strikes = NaN;
  /** a round leaves: from where, which way */
  onShot: ((at: Readonly<THREE.Vector3>, way: Readonly<THREE.Vector3>) => void) | null = null;
  /** its sting lets go: from where, to where */
  onSting: ((from: THREE.Vector3, to: THREE.Vector3) => void) | null = null;
  onCue: ((cue: SkimCue, after: number) => void) | null = null;
  /** it ran into something, that hard, metres per second; for one picture */
  hit = 0;
  private stung = false;

  constructor(readonly ray: Ray, private readonly haul: Haul | null, private readonly land: Land, private readonly solids: Solids) {}

  private readonly sand = (x: number, z: number) => this.land.height(x, z);

  /** how fast it turns to its left, radians per second */
  get turning() {
    return this.steer;
  }
  /** seconds since it does what it does */
  get since() {
    return this.time;
  }
  get lies() {
    return this.state === 'lies' || this.state === 'wakes';
  }
  get flying() {
    return this.state === 'flies' || this.state === 'rises' || this.state === 'comes';
  }
  /** it would come down on the Enclume from here */
  get berths() {
    return this.state === 'flies' && this.v < 45 && this.place() !== null;
  }
  /** one may step out */
  get down() {
    return this.state === 'lies';
  }
  /** which way it looks, radians, 0 the north */
  get heading() {
    return Math.PI - this.turn;
  }

  /** It lies there, asleep: on the Enclume, on one of its two places, or on the sand. */
  berth(spot: number) {
    const { spots } = this.haul!.anvil.told.deck;
    const [x, y, z] = spots[spot];
    this.on = { at: new THREE.Vector3(x, y - this.ray.told.size.belly + 0.03, z), way: spot ? -0.35 : 0.22 };
    this.rest();
  }
  put(x: number, z: number, turn: number) {
    this.on = null;
    this.at.set(x, this.sand(x, z) + 1, z);
    this.turn = turn;
    this.rest();
  }
  private rest() {
    Object.assign(this, { state: 'lies', time: 99, v: 0, vy: 0, pitch: 0, roll: 0, steer: 0, lay: 1, skims: false, heat: 0, hot: false, hurt: 0 });
    this.ray.sleep();
    this.ray.appear();
    this.show(0);
  }

  private go(state: SkimState) {
    this.state = state;
    this.time = 0;
  }
  private say(cue: SkimCue, after = 0) {
    this.onCue?.(cue, after);
  }

  wake() {
    if (this.state !== 'lies') return false;
    this.go('wakes');
    this.say('start');
    return true;
  }
  settle() {
    if (this.state !== 'flies') return false;
    this.go('comes');
    this.ray.wings('hover', 1.4);
    this.say('leave');
    return true;
  }
  /** It was coming down, and rises again instead. */
  soar() {
    if (this.state !== 'comes') return false;
    this.go('rises');
    this.ray.wings('hover', 0.6);
    this.say('rise');
    return true;
  }
  strike() {
    if (this.lies || !this.ray.strike()) return false;
    this.strikes = (this.strikes || 0) + 1;
    this.stung = false;
    this.say('sting', 0.35);
    return true;
  }
  /** Brought down. */
  fall() {
    if (this.state === 'falls' || this.state === 'broken') return;
    this.on = null;
    this.go('falls');
    this.ray.wings('rest', 0.8);
  }

  /** How high what is under it is, there: the sand, or a deck. */
  private under(x: number, z: number) {
    const sand = this.sand(x, z);
    const deck = this.haul?.deckAt(x, z, this.at.y);
    return deck == null ? sand : Math.max(deck, sand);
  }

  /** A moment later. `ask`: what whoever sits in it wants; null: nobody does. */
  step(dt: number, ask: Readonly<Ask> | null, fires = false) {
    const { ray, at } = this;
    const { belly } = ray.told.size;
    // with nobody in it, it looks for its rest
    if (!ask && this.state === 'flies') this.settle();
    const { steer, ahead, up, down, path } = ask ?? IDLE;
    this.time += dt;
    this.hit = 0;
    // left alone where it lies, it mends
    if (!ask && this.lies) this.hurt = Math.max(0, this.hurt - dt / MENDS);
    const [sin, cos] = [Math.sin(this.turn), Math.cos(this.turn)];
    const near = (t: number) => this.under(at.x + sin * this.v * t, at.z + cos * this.v * t);
    this.high = at.y - Math.max(near(0), near(0.35), near(0.8));
    const { high } = this;
    let [pace, vy, turn, pitch, roll, fan, jets] = [0, 0, 0, 0, 0, 0, 0.02];
    if (this.state === 'wakes') {
      fan = 14;
      if (this.time > LEAVES.hover) ray.wings('hover', 1.6);
      if (this.time > LEAVES.lifts) {
        this.leaveDeck();
        this.go('rises');
        this.say('rise');
      }
    } else if (this.state === 'rises') {
      fan = 17;
      vy = LEAVES.climb;
      jets = 0.35;
      if (high > LEAVES.over) {
        this.go('flies');
        ray.wings('flight', 1.2);
      }
    } else if (this.state === 'flies') {
      const held = Math.max(-ahead, 0);
      fan = this.v > 25 ? 5 : 13;
      pace = PACE.slow + PACE.more * Math.max(ahead, 0) - PACE.less * held;
      jets = 0.55 + 0.9 * Math.max(ahead, 0) - 0.35 * held;
      turn = -PACE.turn * steer;
      roll = -PACE.bank * steer;
      const least = down ? HIGH.low : HIGH.least;
      vy = PACE.climb * up - PACE.sink * down + this.v * Math.sin(clamp(path, -PATH, PATH));
      // it rides the dunes: as low as one lets it, never in the sand
      vy = Math.max(vy, -Math.max(high - least, 0) * 1.5) + (high < least ? (least - high) * 6 : 0);
      if (at.y > HIGH.most) vy = Math.min(vy, (HIGH.most - at.y) * 0.5);
      pitch = clamp(this.vy / Math.max(this.v, 12), -0.6, 0.6) * 0.9;
      const skims = high < HIGH.skims && this.v > 20;
      if (skims !== this.skims) {
        this.skims = skims;
        ray.wings(skims ? 'skim' : 'flight', 0.7);
        if (skims) this.say('skim');
      }
    } else if (this.state === 'comes') {
      fan = 16;
      vy = this.come(dt, belly);
    } else if (this.state === 'falls') {
      pace = WRECK.goes;
      vy = -WRECK.falls;
      roll = this.roll + 0.5;
      pitch = -0.7;
      turn = WRECK.spin;
      if (at.y - this.sand(at.x, at.z) < 1.2) {
        this.go('broken');
        this.v = this.vy = 0;
        this.pitch = this.roll = 0;
        ray.fan = 0;
      }
    }
    const { lies } = this;
    const still = lies || this.state === 'broken';
    this.v = still ? 0 : damp(this.v, pace, this.state === 'comes' ? 1.8 : 1, dt);
    this.vy = still ? 0 : damp(this.vy, vy, this.state === 'falls' ? 0.9 : 4, dt);
    this.steer = damp(this.steer, turn, 3.2, dt);
    this.turn += this.steer * dt;
    this.pitch = damp(this.pitch, pitch, this.state === 'falls' ? 1.2 : 4, dt);
    this.roll = damp(this.roll, roll, this.state === 'falls' ? 0.9 : 3.4, dt);
    if (!still) {
      at.x += Math.sin(this.turn) * this.v * dt;
      at.z += Math.cos(this.turn) * this.v * dt;
      at.y += this.vy * dt;
      // a wing may touch the sand, the body never does
      if (this.state !== 'comes') at.y = Math.max(at.y, this.under(at.x, at.z) + (this.state === 'falls' ? 0.4 : 0.75 + 1.1 * Math.abs(Math.sin(this.roll))));
      this.keepOff(dt);
    }
    this.lay = damp(this.lay, still || (this.state === 'comes' && this.v < 3 && high < 4) ? 1 : 0, this.state === 'broken' ? 9 : 3.2, dt);
    const asleep = this.state === 'lies' && this.time > 1 && !ask;
    const out = this.state === 'broken' || this.state === 'falls';
    ray.lean = this.state === 'flies' ? clamp(-steer, -1, 1) : 0;
    ray.climb = this.state === 'flies' ? clamp(up - down + 1.6 * path, -1, 1) : 0;
    ray.fires(dt, { eye: asleep || out ? 0 : 1, embers: out ? 0 : asleep ? 0.1 : 1, jets: out ? 0 : jets, fan: out ? 0 : fan });
    this.shoot(dt, fires && !still && !out);
    this.show(dt);
    if (this.state === 'flies' || this.state === 'rises') this.clear();
    this.sting();
  }

  /** The place on the deck of the Enclume it is close enough to; null: none. */
  private place() {
    const { haul, at } = this;
    let [least, to]: [number, number | null] = [DECK.near, null];
    if (haul && haul.state !== 'comes')
      haul.anvil.told.deck.spots.forEach((s, i) => {
        if (this.taken?.(i)) return;
        const d = haul.anvil.out(v.fromArray(s)).distanceTo(at);
        if (d < least) [least, to] = [d, i];
      });
    return to;
  }

  /** Down to the deck of the Enclume if it is close, else to the sand under it; how fast it should go up. */
  private come(dt: number, belly: number) {
    const { at, haul, ray } = this;
    const to = this.place();
    let floor: number;
    let vy: number;
    if (to !== null) {
      haul!.anvil.out(v.fromArray(haul!.anvil.told.deck.spots[to]));
      const far = Math.hypot(v.x - at.x, v.z - at.z);
      at.x += clamp((v.x - at.x) * 0.9, -DECK.slides, DECK.slides) * dt;
      at.z += clamp((v.z - at.z) * 0.9, -DECK.slides, DECK.slides) * dt;
      this.turn += (euclideanModulo(haul!.turn - this.turn + Math.PI, 2 * Math.PI) - Math.PI) * dt * 0.8;
      floor = v.y - belly + 0.03;
      vy = far > 1.2 ? clamp(floor + DECK.over - at.y, -7, 9) : -clamp((at.y - floor) * 1.1, 0.35, 4);
      // it goes with the deck
      vy += haul!.vy;
      if (far > 11 && at.y < floor) vy = 9;
      else at.y = Math.max(at.y, far > 11 ? at.y : floor);
    } else {
      floor = ray.lie(this.sand, at.x, at.z, this.turn, lain).position.y;
      vy = this.time < 1.1 ? 0 : -clamp((at.y - floor) * 0.9, 0.35, 7);
      at.y = Math.max(at.y, floor);
    }
    if (at.y - floor < 0.04 && this.v < 1.5 && (to === null || Math.hypot(v.x - at.x, v.z - at.z) < 1.4)) {
      this.go('lies');
      this.vy = this.v = 0;
      at.y = floor;
      this.on = to === null ? null : { at: haul!.anvil.in(new THREE.Vector3().copy(at)), way: this.turn - haul!.turn };
      ray.wings('rest', 1.8);
      this.say('stop');
    }
    return vy;
  }
  /** another one lies on that place of the deck */
  taken: ((spot: number) => boolean) | null = null;

  /** From now on it no longer goes with the Enclume. */
  private leaveDeck() {
    this.on = null;
  }

  /** Along the stones, not through them; into one at full speed, it breaks. */
  private keepOff(dt: number) {
    const { at, solids } = this;
    const deck = this.haul?.deckAt(at.x, at.z, at.y) != null;
    const from = deck || this.state === 'comes' ? solids.apart : solids.distance;
    const d = from.call(solids, at) - ROOM.reach;
    if (d < 0) {
      solids.outwardFrom(at, w, 1.6, from);
      const into = -(Math.sin(this.turn) * this.v * w.x + Math.cos(this.turn) * this.v * w.z + this.vy * w.y);
      at.addScaledVector(w, Math.min(-d, 1.2));
      if (into > 0) {
        this.hit = into;
        this.v *= 1 - (1 - ROOM.keeps) * clamp(into / 20, 0, 1);
        this.vy += into * w.y * 0.6;
        // it is led along it
        const along = Math.atan2(Math.sin(this.turn) + w.x * 1.2, Math.cos(this.turn) + w.z * 1.2);
        this.turn += Math.atan2(Math.sin(along - this.turn), Math.cos(along - this.turn)) * Math.min(4 * dt, 1);
        if (into > ROOM.breaks) this.onBreak?.();
      }
    }
    const out = Math.hypot(at.x, at.z);
    if (out > WALL) {
      at.x *= WALL / out;
      at.z *= WALL / out;
    }
  }
  /** it ran into a stone so hard that it breaks */
  onBreak: (() => void) | null = null;

  /** There is always some air under its belly, and under its wings. */
  private clear() {
    const { ray, at } = this;
    const air = ray.clear((x, z) => this.under(x, z));
    if (air < 0.3) {
      at.y += 0.3 - air;
      this.vy = Math.max(this.vy, 0);
    }
    const low = Math.min(this.tips.L.w, this.tips.R.w);
    if (low < 0 && low > -3) at.y -= low;
    if (air < 0.3 || low < 0) {
      ray.group.position.y = at.y;
      ray.group.updateMatrixWorld(true);
      this.reach();
    }
  }

  private reach() {
    for (const s of ['L', 'R'] as const) {
      this.ray.mark(`tip_${s}`, v);
      const h = this.sand(v.x, v.z);
      this.tips[s].set(v.x, h, v.z, v.y - h);
    }
  }

  private shoot(dt: number, fires: boolean) {
    this.heat = Math.max(this.heat - GUNS.cools * dt * (fires && !this.hot ? 0.25 : 1), 0);
    if (this.hot && this.heat < GUNS.again) this.hot = false;
    this.next = Math.max(this.next - dt, 0);
    if (!fires || this.hot) return;
    while (this.next <= 0) {
      this.next += GUNS.every;
      this.side = this.side === 'L' ? 'R' : 'L';
      this.rounds++;
      this.ray.muzzle(this.side, v, w);
      this.onShot?.(v, w);
      if ((this.heat += GUNS.heats) >= 1) {
        this.hot = true;
        break;
      }
    }
  }

  /** The sting strikes what is right ahead of it. */
  private sting() {
    if (!this.ray.spark) return;
    this.ray.mark('sting', v);
    const [x, z] = [this.at.x + Math.sin(this.turn) * STING * 0.6, this.at.z + Math.cos(this.turn) * STING * 0.6];
    w.set(x, Math.max(this.under(x, z), this.at.y - 7), z);
    if (!this.stung) this.onSting?.(v, w);
    this.stung = true;
    this.arc.from.copy(v);
    this.arc.to.copy(w);
  }
  readonly arc = { from: new THREE.Vector3(), to: new THREE.Vector3() };

  /** Where it is, and its bones. */
  show(dt: number) {
    const { ray, at, on, haul } = this;
    const { group } = ray;
    if (on && haul) {
      const { anvil } = haul;
      anvil.out(at.copy(on.at));
      this.turn = haul.turn + on.way;
      group.position.copy(at);
      group.quaternion.copy(anvil.group.quaternion).multiply(q.setFromAxisAngle(UP, on.way));
    } else {
      group.quaternion.setFromEuler(e.set(-this.pitch, this.turn, -this.roll, 'YXZ'));
      if (this.lay > 0.01) {
        const deck = this.haul?.deckAt(at.x, at.z, at.y) != null;
        if (deck) lain.quaternion.setFromEuler(e.set(0, this.turn, 0, 'YXZ'));
        else {
          ray.lie(this.sand, at.x, at.z, this.turn, lain);
          if (this.state === 'lies' || this.state === 'broken') at.y = lain.position.y;
        }
        if (this.state === 'broken') lain.quaternion.multiply(q.setFromEuler(e.set(0.16, 0, 0.3)));
        group.quaternion.slerp(lain.quaternion, this.lay);
      }
      group.position.copy(at);
    }
    ray.pose(dt, this.sand(at.x, at.z));
    if (this.state === 'flies') this.reach();
    else this.tips.L.w = this.tips.R.w = 99;
  }

  tell(): Skimmed {
    const { state, at, turn, pitch, roll, v: pace, steer, hurt, strikes, on } = this;
    return { state, at: [at.x, at.y, at.z], turn, pitch, roll, v: pace, steer, hurt, strikes: strikes || 0, on: on && [on.at.x, on.at.y, on.at.z, on.way] };
  }

  /** Whoever leads it shot so many times more, that way. */
  owe(count: number, way: Readonly<THREE.Vector3>) {
    this.debt.left = Math.min(this.debt.left + count, LATE);
    this.debt.way.copy(way);
  }
  private readonly debt = { left: 0, way: new THREE.Vector3() };

  /** Somebody else sits in it: it goes where they say. */
  follow(s: Skimmed, dt: number) {
    const { ray, at } = this;
    const was = this.state;
    if (s.state !== was) {
      this.go(s.state);
      if (s.state === 'wakes') this.say('start');
      if (s.state === 'rises') {
        ray.wings('hover', 0.6);
        this.say('rise');
      }
      if (s.state === 'flies') ray.wings('flight', 1.2);
      if (s.state === 'comes') {
        ray.wings('hover', 1.4);
        this.say('leave');
      }
      if (s.state === 'lies' || s.state === 'falls') ray.wings('rest', 1.8);
      if (s.state === 'lies' && was === 'comes') this.say('stop');
    }
    this.time += dt;
    this.on = s.on && this.haul ? { at: v.set(s.on[0], s.on[1], s.on[2]).clone(), way: s.on[3] } : null;
    v.fromArray(s.at);
    const jumps = v.distanceTo(at) > 90;
    if (jumps) ray.appear();
    const k = jumps ? 1 : 1 - Math.exp(-dt * NEARS);
    this.vy = dt > 0 && !jumps ? damp(this.vy, (k * (v.y - at.y)) / dt, 8, dt) : 0;
    at.lerp(v, k);
    this.turn += Math.atan2(Math.sin(s.turn - this.turn), Math.cos(s.turn - this.turn)) * k;
    this.pitch = lerp(this.pitch, s.pitch, k);
    this.roll = lerp(this.roll, s.roll, k);
    this.v = s.v;
    this.steer = s.steer;
    const flies = s.state === 'flies';
    const out = s.state === 'broken' || s.state === 'falls';
    const still = this.lies || s.state === 'broken';
    this.high = at.y - this.under(at.x, at.z);
    this.lay = damp(this.lay, still || (s.state === 'comes' && s.v < 3 && this.high < 4) ? 1 : 0, 3.2, dt);
    ray.lean = flies ? clamp(s.steer / PACE.turn, -1, 1) : 0;
    ray.climb = flies ? clamp(s.pitch * 1.6, -1, 1) : 0;
    const asleep = s.state === 'lies' && this.time > 1;
    const fan = { lies: 0, wakes: 14, rises: 17, flies: s.v > 25 ? 5 : 13, comes: 16, falls: 0, broken: 0 }[s.state];
    ray.fires(dt, { eye: asleep || out ? 0 : 1, embers: asleep ? 0.1 : out ? 0 : 1, jets: flies ? 0.55 + 0.9 * clamp((s.v - PACE.slow) / PACE.more, 0, 1) : s.state === 'rises' ? 0.35 : 0, fan });
    this.hurt = s.hurt;
    if (s.strikes > this.strikes && !this.lies && ray.strike()) {
      this.stung = false;
      this.say('sting', 0.35);
    }
    this.strikes = s.strikes;
    this.show(dt);
    this.sting();
    this.next = Math.max(this.next - dt, -dt);
    while (this.debt.left && this.next <= 0) {
      this.debt.left--;
      this.next += 0.8 * GUNS.every;
      this.side = this.side === 'L' ? 'R' : 'L';
      this.rounds++;
      ray.muzzle(this.side, v, w);
      this.onShot?.(v, this.debt.way);
    }
  }
}
const UP = new THREE.Vector3(0, 1, 0);
