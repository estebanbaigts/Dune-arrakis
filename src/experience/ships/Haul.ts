import * as THREE from 'three';
import type { Land } from '../world/Land';
import type { Solids } from '../play/Solids';
import type { Anvil, TurretName } from './Anvil';
import { deep } from './Hold';

const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;

/** What one asks of a ship: -1..1 to its right, and ahead; 0..1 up, down; the slope of the way one looks, radians. */
export interface Ask {
  steer: number;
  ahead: number;
  up: number;
  down: number;
  path: number;
}
/** Nothing at all. */
export const IDLE: Readonly<Ask> = { steer: 0, ahead: 0, up: 0, down: 0, path: 0 };

export type HaulState = 'stands' | 'closing' | 'rises' | 'flies' | 'comes';
/** The Enclume as somebody else sees it: metres, radians, seconds. */
export interface Hauled {
  state: HaulState;
  at: [number, number, number];
  turn: number;
  v: number;
  spin: number;
  /** as it closes: for how long */
  time: number;
  /** which way its guns aim: azimuth, how high, radians; null: they rest */
  aim: readonly [number, number] | null;
}

/** Metres per second: without asking, asked for all it has; up and down; radians per second. */
const PACE = { slow: 5, full: 21, back: 9, climb: 5, spin: 0.13 };
/** As it leaves: how fast it rises; over so much sand its legs fold, over so much it is under way: metres. */
const LEAVES = { climb: 3.4, folds: 9, flies: 26 };
/** It never flies lower than that over the sand, and no higher, metres; what holds it up near it, per second. */
const HIGH = { least: 22, most: 420, holds: 0.5 };
/** Its shut gate and its jets: seconds until it leaves the sand. */
const CLOSES = 10;
/** Where it comes down: looked for so far ahead, metres; how fast it slides there. */
const DOWN = { ahead: 25, slides: 5, over: 20, near: 6 };
/** A place it can stand on: how far around its middle the sand is measured, how far from any stone it must be; metres. */
const ROOM = { rings: [13, 24], clear: 38, tries: 900, apart: 9 };
/** It looks for the room it needs in the air too: balls around its middle, how high, how large. */
const HULL = { high: 24, reach: 27 };
/** How it holds its crane when it works, now and then, while it stands: seconds, radians, metres of rope. */
const WORKS = { every: 38, crane: { turn: 1.25, boom: 0.16, jib: -0.12, line: 11 }, home: { turn: 0, boom: 0, jib: 0, line: 5.2 } };
/** Its guns, all six in turn: from when one asks until the first shot, then from one to the next, seconds. */
/** What somebody else aims at with them is that far; what they shot is heard of in time, or not at all: metres, rounds. */
const TOLD = { far: 700, late: 6 } as const;
const SALVO: { names: readonly TurretName[]; first: number; next: number } = { names: ['deck_L', 'deck_R', 'foot_F_L', 'foot_F_R', 'foot_M_L', 'foot_M_R'], first: 0.35, next: 0.34 };

/** How soon it is where somebody else says it is, per second. */
const NEARS = 8;

/** Something it does that one hears, or sees in the sand. */
export type HaulCue = 'horn' | 'ramp' | 'door' | 'start' | 'leave' | 'legs' | 'land' | 'touch' | 'crane' | 'turrets';

const v = new THREE.Vector3();
const w = new THREE.Vector3();

/** How the Enclume goes: it shuts its gate, rises, sails over the dunes, looks for flat sand and stands on it. */
export class Haul {
  readonly kind = 'anvil' as const;
  state: HaulState = 'stands';
  readonly at = new THREE.Vector3();
  turn = 0;
  v = 0;
  vy = 0;
  spin = 0;
  /** since `state` began, seconds */
  time = 0;
  private pitch = 0;
  private roll = 0;
  private shock = 0;
  private planted = 1;
  private place: { x: number; z: number } | null = null;
  private folded = false;
  private works = 0;
  private lifts = false;
  /** what it aims at; null: its guns rest */
  aim: THREE.Vector3 | null = null;
  /** how many rounds have left it so far */
  rounds = 0;
  private salvo = 0;
  private next = 0;
  /** one of its guns has just fired: from where, which way */
  onShot: ((name: TurretName, at: Readonly<THREE.Vector3>, way: Readonly<THREE.Vector3>) => void) | null = null;
  /** somebody, or something of theirs, is where it would come down */
  busy: ((x: number, z: number) => boolean) | null = null;
  /** `after`: so many seconds later */
  onCue: ((cue: HaulCue, after: number) => void) | null = null;

  constructor(readonly anvil: Anvil, private readonly land: Land, private readonly solids: Solids) {
    Object.assign(anvil.power, { eye: 1, embers: 1, lamps: 1 });
    anvil.radar = 0.12;
  }

  private readonly sand = (x: number, z: number) => this.land.height(x, z);

  get lies() {
    return this.state === 'stands';
  }
  get stands() {
    return this.state === 'stands' || this.state === 'closing';
  }
  /** which way it looks, radians, 0 the north */
  get heading() {
    return Math.PI - this.turn;
  }
  /** how high its feet are over the highest sand under it, metres */
  get over() {
    let high = -Infinity;
    for (let k = 0; k < 9; k++) high = Math.max(high, this.sand(this.at.x + (k ? 18 : 0) * Math.sin(k * 0.785), this.at.z + (k ? 18 : 0) * Math.cos(k * 0.785)));
    return this.at.y - high;
  }
  /** its gate is open and one may walk through */
  get open() {
    return this.anvil.now.gate > 0.8;
  }
  get down() {
    return this.anvil.now.ramp > 0.97 && this.state === 'stands';
  }

  /** It stands there, as if it always had. */
  put(x: number, z: number, turn: number) {
    const { anvil } = this;
    Object.assign(this, { state: 'stands', turn, v: 0, vy: 0, spin: 0, time: 0, pitch: 0, roll: 0, shock: 0, planted: 1, place: null, folded: false, lifts: false, salvo: 0, aim: null, works: 0 });
    this.at.set(x, anvil.height(this.sand, x, z, turn), z);
    Object.assign(anvil, { legs: 1, gate: 1, ramp: 1 });
    Object.assign(anvil.crane, WORKS.home);
    Object.assign(anvil.power, { jets: 0, lift: 0 });
    anvil.settle();
    anvil.appear();
    this.show(0);
  }

  /** It leaves, or comes down: whichever it can. */
  leave() {
    if (this.state !== 'stands') return false;
    this.go('closing');
    this.anvil.ramp = this.anvil.gate = 0;
    Object.assign(this.anvil.crane, WORKS.home);
    this.lifts = false;
    this.say('horn');
    this.say('ramp', 1.2);
    this.say('start', 3);
    return true;
  }
  settle() {
    if (this.state !== 'flies') return false;
    this.go('comes');
    this.anvil.legs = 1;
    this.place = this.flat(this.at.x + Math.sin(this.turn) * DOWN.ahead, this.at.z + Math.cos(this.turn) * DOWN.ahead);
    this.say('legs');
    this.say('land', 0.5);
    return true;
  }
  /** It was coming down, and flies again instead. */
  soar() {
    if (this.state !== 'comes') return false;
    this.go('flies');
    this.place = null;
    this.anvil.legs = 0;
    this.say('legs');
    return true;
  }
  /** It shoots, all its guns in turn, for as long as one asks. */
  shoot() {
    if (this.salvo > 0) return;
    this.salvo = SALVO.names.length;
    this.next = SALVO.first;
    this.say('turrets');
  }
  get shooting() {
    return this.salvo > 0;
  }

  private go(state: HaulState) {
    this.state = state;
    this.time = 0;
  }
  private say(cue: HaulCue, after = 0) {
    this.onCue?.(cue, after);
  }

  /** The flattest sand around there, with room for all of it. */
  private flat(x0: number, z0: number) {
    let best = { x: this.at.x, z: this.at.z };
    let least = Infinity;
    for (let i = 0; i < ROOM.tries; i++) {
      const r = ROOM.apart * Math.sqrt(i);
      const [x, z] = [x0 + r * Math.sin(i * 2.4), z0 + r * Math.cos(i * 2.4)];
      let [low, high] = [Infinity, -Infinity];
      for (let k = 0; k < 16; k++) {
        const far = ROOM.rings[k % 2];
        const h = this.sand(x + far * Math.sin(k * 0.393), z + far * Math.cos(k * 0.393));
        [low, high] = [Math.min(low, h), Math.max(high, h)];
      }
      const cost = high - low + 0.006 * r;
      if (cost >= least || this.busy?.(x, z)) continue;
      v.set(x, low + HULL.high, z);
      if (this.solids.apart(v) < ROOM.clear) continue;
      [least, best] = [cost, { x, z }];
    }
    return best;
  }

  /** A moment later. `ask`: what whoever holds its helm wants; null: nobody does. */
  step(dt: number, ask: Readonly<Ask> | null) {
    const { anvil, at } = this;
    const { now } = anvil;
    const want = ask ?? IDLE;
    this.time += dt;
    let [vy, pace, spin, lift, push] = [0, 0, 0, 0, 0];
    const over = this.over;
    if (this.state === 'closing') {
      lift = smoothstep(this.time, 4, CLOSES);
      if (now.ramp === 0 && now.gate === 0 && this.time > CLOSES) {
        this.go('rises');
        this.say('leave');
      }
    } else if (this.state === 'rises') {
      lift = 1.25;
      vy = LEAVES.climb;
      if (over > LEAVES.folds) {
        if (!this.folded) this.say('legs');
        this.folded = true;
        anvil.legs = 0;
      }
      if (over > LEAVES.flies) {
        this.go('flies');
        this.folded = false;
      }
    } else if (this.state === 'flies') {
      const ahead = Math.max(want.ahead, 0);
      lift = 0.85 + 0.35 * want.up;
      push = ask ? 0.35 + 0.65 * ahead : 0.1;
      pace = ask ? (want.ahead < 0 ? PACE.back * want.ahead : PACE.slow + PACE.full * ahead) : 0;
      spin = -PACE.spin * want.steer;
      vy = PACE.climb * clamp(want.up - want.down + (pace > 0 ? 2 * want.path : 0), -1, 1) + (over < HIGH.least ? (HIGH.least - over) * HIGH.holds : 0);
      if (over > HIGH.most) vy = Math.min(vy, 0);
    } else if (this.state === 'comes') {
      const place = (this.place ??= this.flat(at.x, at.z));
      const [dx, dz] = [place.x - at.x, place.z - at.z];
      const to = anvil.height(this.sand, at.x, at.z, this.turn);
      const left = at.y - to;
      const far = Math.hypot(dx, dz);
      lift = 1.05;
      at.x += clamp(dx * 0.35, -DOWN.slides, DOWN.slides) * dt;
      at.z += clamp(dz * 0.35, -DOWN.slides, DOWN.slides) * dt;
      vy = far > DOWN.near ? clamp(to + DOWN.over - at.y, -7, 4) : -clamp(left * 0.42, 0.28, 6.5);
      if (left < 0.02 && now.legs === 1) {
        this.go('stands');
        at.y = to;
        this.vy = this.v = 0;
        this.place = null;
        this.shock = 1;
        this.landed = true;
        anvil.gate = anvil.ramp = 1;
        this.say('touch');
        this.say('door', 2.5);
        this.say('ramp', 4.5);
      }
    }
    const { stands } = this;
    this.v = damp(this.v, pace, 0.35, dt);
    this.vy = stands ? 0 : damp(this.vy, vy, this.state === 'comes' ? 1.6 : 0.7, dt);
    this.spin = stands ? 0 : damp(this.spin, spin, 0.7, dt);
    this.turn += this.spin * dt;
    if (!stands) {
      at.x += Math.sin(this.turn) * this.v * dt;
      at.z += Math.cos(this.turn) * this.v * dt;
      at.y += this.vy * dt;
      if (this.state === 'comes') at.y = Math.max(at.y, anvil.height(this.sand, at.x, at.z, this.turn));
      this.keepOff(dt);
    }
    this.pitch = damp(this.pitch, stands ? 0 : clamp((pace - this.v) * 0.004, -0.05, 0.05), 0.8, dt);
    this.roll = damp(this.roll, stands ? 0 : this.spin * 0.45, 0.8, dt);
    this.work(dt);
    this.burn(dt, lift, push, over);
    this.battery(dt);
    this.show(dt);
  }
  /** it has just come down */
  landed = false;

  /** It is too large for the stones: it slides along them. */
  private keepOff(dt: number) {
    v.copy(this.at).setY(this.at.y + HULL.high);
    const d = this.solids.apart(v) - HULL.reach;
    if (d > 6) return;
    const out = this.solids.outwardFrom(v, w, 6);
    const flat = Math.hypot(out.x, out.z);
    if (flat < 0.05) return;
    const push = clamp(6 - d, 0, 12) * 1.4 * dt;
    this.at.x += (out.x / flat) * push;
    this.at.z += (out.z / flat) * push;
    if (d < 0) this.v = damp(this.v, 0, 1.5, dt);
  }

  /** While it stands, its crane works now and then. */
  private work(dt: number) {
    if (this.state !== 'stands' || (this.works += dt) < WORKS.every) return;
    this.works = 0;
    this.lifts = !this.lifts;
    Object.assign(this.anvil.crane, this.lifts ? WORKS.crane : WORKS.home);
    this.say('crane');
  }

  /** What burns under it; its weight on its feet, which give a little and come back. */
  private burn(dt: number, lift: number, push: number, over: number) {
    const { power } = this.anvil;
    power.lift = damp(power.lift, lift, 0.8, dt);
    power.jets = damp(power.jets, push, 0.8, dt);
    this.shock = damp(this.shock, 0, 1.6, dt);
    this.planted = damp(this.planted, this.stands || (this.state === 'comes' && over < 12) || (this.state === 'rises' && over < 3) ? 1 : 0, 2.2, dt);
  }

  private battery(dt: number) {
    const { anvil } = this;
    for (const t of Object.values(anvil.turrets)) t.point = this.aim;
    if (this.salvo <= 0) return;
    this.next -= dt;
    if (this.next > 0) return;
    const name = SALVO.names[SALVO.names.length - this.salvo--];
    this.next = SALVO.next;
    this.rounds++;
    anvil.fire(name, v, w);
    this.onShot?.(name, v, w);
  }

  /** Where it is, and its bones. */
  show(dt: number) {
    const { anvil, at, shock, time } = this;
    const { group } = anvil;
    const sways = this.stands ? 0 : 0.12 * Math.sin(time * 0.7);
    group.position.set(at.x, at.y - 0.22 * shock * Math.sin(Math.min(time, 9) * 3 + 1.6) ** 2 + sways, at.z);
    group.rotation.set(this.pitch, this.turn, -this.roll);
    if (this.planted > 0.01) anvil.plant(this.sand, this.planted);
    anvil.pose(dt, this.sand(at.x, at.z));
  }

  tell(): Hauled {
    const { state, at, turn, v: pace, spin, time, aim } = this;
    if (aim) v.copy(aim).sub(at).setY(aim.y - at.y - HULL.high).normalize();
    return { state, at: [at.x, at.y, at.z], turn, v: pace, spin, time: state === 'closing' ? time : 0, aim: aim && [Math.atan2(v.x, -v.z), Math.asin(clamp(v.y, -1, 1))] };
  }

  /** Whoever leads it shot so many times more, that way. */
  owe(count: number, way: Readonly<THREE.Vector3>) {
    this.debt.left = Math.min(this.debt.left + count, TOLD.late);
    this.debt.way.copy(way);
  }
  private readonly debt = { left: 0, way: new THREE.Vector3() };
  private readonly told = new THREE.Vector3();

  /** Somebody else holds its helm: it goes where they say. */
  follow(h: Hauled, dt: number) {
    const { anvil, at } = this;
    if (h.state !== this.state) {
      this.time = h.time;
      const was = this.state;
      this.state = h.state;
      const down = h.state === 'stands';
      anvil.gate = anvil.ramp = down ? 1 : 0;
      anvil.legs = h.state === 'flies' ? 0 : 1;
      if (h.state === 'closing') for (const [cue, after] of [['horn', 0], ['ramp', 1.2], ['start', 3]] as const) this.say(cue, after);
      if (h.state === 'rises') this.say('leave');
      if (h.state === 'comes') for (const [cue, after] of [['legs', 0], ['land', 0.5]] as const) this.say(cue, after);
      if (down && was === 'comes') {
        this.shock = 1;
        this.landed = true;
        for (const [cue, after] of [['touch', 0], ['door', 2.5], ['ramp', 4.5]] as const) this.say(cue, after);
      }
    }
    this.time += dt;
    const over = this.over;
    if (h.state === 'rises' && over > LEAVES.folds) anvil.legs = 0;
    v.fromArray(h.at);
    if (v.distanceTo(at) > 60) {
      at.copy(v);
      this.turn = h.turn;
      this.planted = this.stands ? 1 : 0;
      anvil.settle();
      anvil.appear();
    }
    at.lerp(v, 1 - Math.exp(-dt * NEARS));
    const by = Math.atan2(Math.sin(h.turn - this.turn), Math.cos(h.turn - this.turn));
    this.turn += by * (1 - Math.exp(-dt * NEARS));
    this.v = h.v;
    this.spin = h.spin;
    this.pitch = damp(this.pitch, 0, 0.8, dt);
    this.roll = damp(this.roll, this.stands ? 0 : h.spin * 0.45, 0.8, dt);
    this.work(dt);
    const lift = { stands: 0, closing: smoothstep(this.time, 4, CLOSES), rises: 1.25, flies: 0.95, comes: 1.05 }[h.state];
    this.burn(dt, lift, h.state === 'flies' ? clamp(0.1 + h.v / 26, 0, 1) : 0, over);
    this.aim = h.aim && this.told.set(Math.sin(h.aim[0]) * Math.cos(h.aim[1]), Math.sin(h.aim[1]), -Math.cos(h.aim[0]) * Math.cos(h.aim[1])).multiplyScalar(TOLD.far).add(at).setY(at.y + HULL.high + TOLD.far * Math.sin(h.aim[1]));
    for (const t of Object.values(anvil.turrets)) t.point = this.aim;
    this.show(dt);
    this.next = Math.max(this.next - dt, 0);
    if (!this.debt.left || this.next > 0) return;
    this.debt.left--;
    this.next = 0.8 * SALVO.next;
    const name = SALVO.names[this.rounds++ % SALVO.names.length];
    anvil.fire(name, v, w);
    this.onShot?.(name, v, this.debt.way);
  }

  // ------------------------------------------------------------ what one walks on in it

  /** Height of its floor there, in the world, for someone at the height `from`; null: none of it is under them. */
  floor(x: number, z: number, from: number | undefined): number | null {
    if (from === undefined || Math.hypot(x - this.at.x, z - this.at.z) > 40) return null;
    const { deck } = this.anvil.told;
    const p = this.anvil.in(v.set(x, from, z));
    if (p.y < -3 || p.y > deck.high + 60 || Math.abs(p.x) > 12 || p.z < -21 || p.z > 36) return null;
    if (p.y > deck.high - 1.5) return p.z < DECK.front + 0.6 ? this.up(deck.high) : null;
    if (p.y > HOLD.floor - 1.4 && p.y < HOLD.floor + 9 && p.z < HOLD.ahead && Math.abs(p.x) < 5.6) return this.up(HOLD.floor);
    const way = this.gangway(p.z);
    return way !== null && Math.abs(p.x) < WAY.wide + 0.35 && p.y > way - 1.1 ? this.up(way) : null;
  }
  private up(y: number) {
    return this.anvil.group.position.y + y;
  }

  /** How high its gangway is there, on its own axes; null: it is not down, or not there. */
  private gangway(z: number) {
    const { top, sill } = this.anvil.told.ramp;
    if (!this.down || z < top[2] - 0.5) return null;
    const long = Math.hypot(top[1] - sill[1], sill[2] - top[2]);
    const slope = this.anvil.slope;
    const end = top[2] + long * Math.cos(slope);
    return z > end + 0.4 ? null : lerp(HOLD.floor, top[1] + long * Math.sin(slope) + 0.1, clamp((z - top[2]) / (end - top[2]), 0, 1));
  }

  /** Metres to the nearest of its walls for someone who stands there; null: they are not in it, nor on it. */
  walls(x: number, z: number, y: number): number | null {
    if (Math.hypot(x - this.at.x, z - this.at.z) > 40) return null;
    const p = this.anvil.in(v.set(x, y, z));
    if (p.y < -3 || p.y > 40 || Math.abs(p.x) > 13 || p.z < -21 || p.z > 36) return null;
    const { deck } = this.anvil.told;
    if (Math.abs(p.y - deck.high) < 3) {
      let d = Math.min(DECK.wide - Math.abs(p.x), p.z - DECK.back, DECK.front - p.z);
      for (const b of DECK.stands) d = Math.min(d, outside(b, p.x, p.z));
      return d;
    }
    const way = this.gangway(p.z);
    if (way !== null && p.z > HOLD.ahead - 0.2 && Math.abs(p.y - way) < 1.3) {
      // where it nearly lies on the sand one may step on it, or off it, from its sides
      const sand = this.sand(x, z);
      return Math.abs(p.x) < WAY.wide + 0.6 && this.up(way) - sand > 0.9 ? WAY.wide - Math.abs(p.x) : null;
    }
    if (p.y > HOLD.floor - 1.4 && p.y < HOLD.floor + 4 && p.z < HOLD.ahead + 0.5) {
      const ahead = this.down ? 99 : this.open ? HOLD.ahead : HOLD.gate;
      let d = -Infinity;
      for (const [x0, x1, z0, z1] of HOLD.rooms) d = Math.max(d, Math.min(p.x - x0, x1 - p.x, p.z - z0, Math.min(z1, ahead) - p.z));
      return d;
    }
    return null;
  }

  /** One is on it: on its deck, in its hold, on its gangway. */
  holds({ x, y, z }: Readonly<{ x: number; y: number; z: number }>): 'deck' | 'hold' | 'way' | null {
    if (Math.hypot(x - this.at.x, z - this.at.z) > 40) return null;
    const p = this.anvil.in(v.set(x, y, z));
    if (Math.abs(p.x) > 12 || p.z < -21 || p.z > 36) return null;
    if (p.y > this.anvil.told.deck.high - 1.5 && p.y < this.anvil.told.deck.high + 4 && p.z < DECK.front + 0.6) return 'deck';
    if (Math.abs(p.x) < 5.6 && p.y > HOLD.floor - 1.4 && p.y < HOLD.floor + 6 && p.z < HOLD.ahead) return 'hold';
    const way = this.gangway(p.z);
    return way !== null && Math.abs(p.x) < WAY.wide + 0.4 && Math.abs(p.y - way) < 1.2 ? 'way' : null;
  }

  /** 0..1: how deep in its hold that is. */
  within(eye: Readonly<THREE.Vector3>) {
    if (Math.hypot(eye.x - this.at.x, eye.z - this.at.z) > 40) return 0;
    return deep(this.anvil.in(v.copy(eye)));
  }
  /** By how much more the eye is open there. */
  iris(eye: Readonly<THREE.Vector3>) {
    return OPENS * this.within(eye);
  }

  /** What one can do there: take its helm, go up from the hold, go down from the deck. */
  offers(at: Readonly<{ x: number; y: number; z: number }>): 'helm' | 'up' | 'down' | null {
    const where = this.holds(at);
    if (where !== 'deck' && where !== 'hold') return null;
    const p = this.anvil.in(v.set(at.x, at.y, at.z));
    // all of the inner room is there for its lift: one need not look for the right plate
    if (where === 'hold') return p.z < HOLD.inner ? 'up' : null;
    const far = ([x, z]: Spot) => Math.hypot(p.x - x, p.z - z);
    const [helm, deck] = [far(PLACES.helm), far(PLACES.lift.deck)];
    return deck < PLACES.reach.deck && deck < helm ? 'down' : helm < PLACES.reach.helm ? 'helm' : null;
  }
  /** Where one stands there, in the world, and which way one looks then: azimuth, radians. */
  stand(which: 'helm' | 'up' | 'down', target: THREE.Vector3) {
    const [x, z] = which === 'helm' ? PLACES.helm : which === 'up' ? PLACES.lift.out : PLACES.lift.hold;
    this.anvil.out(target.set(x, which === 'down' ? HOLD.floor : this.anvil.told.deck.high, z));
    return Math.PI - this.turn;
  }

  /** Under it or on it, nothing below hears one: the sand is still under so much weight. */
  covers({ x, z }: Readonly<{ x: number; z: number }>) {
    return this.stands && Math.hypot(x - this.at.x, z - this.at.z) < 34;
  }

  /** What lies under a ship there: the height of its deck, or null. */
  deckAt(x: number, z: number, y: number) {
    const { deck } = this.anvil.told;
    if (Math.hypot(x - this.at.x, z - this.at.z) > 26 || y < this.up(deck.high) - 1.5) return null;
    const p = this.anvil.in(v.set(x, y, z));
    return Math.abs(p.x) < 11 && p.z > -18 && p.z < 15 ? this.up(deck.high) : null;
  }
}

/** Its rooms, on its own axes, metres: to its left, ahead. The floor of its hold, where it ends ahead, where its shut gate stands; the lanes between what is stowed there. */
const HOLD = { floor: 8.6, ahead: 17.4, gate: 13.7, rooms: [[-1.5, 1.5, -6.85, 0], [-3.05, 3.05, -3.5, 10.4], [-4, 4, 3.78, 99]], inner: 3.9 } as const;
/** In its hold the eye opens: by how much, in powers of two. */
const OPENS = 2;
/** Its gangway: half its width between the rails. */
const WAY = { wide: 3.75 } as const;
/** Its deck, and what stands on it: the tower, two turrets, crates, the crane, its helm. */
const DECK = {
  wide: 10, back: -18.8, front: 14.4,
  stands: [[2.7, 9, -16, -2.2], [6.2, 10.6, 8.7, 15], [-10.6, -6.2, 9.2, 15], [7.4, 10.6, -2.9, 1.5], [-11.5, -8.7, -9.6, 0.5], [-11.5, -7.9, -15.6, -12], [0.65, 2.35, -3.95, -3.3]],
} as const;
/** Where one stands at its helm, and from how far one may take it; its lift, at the back of the hold, its hatch on the deck, and where one comes out of it, the wheel right in front: metres. */
const PLACES = { helm: [1.5, -4.75], lift: { hold: [0, -5.1], deck: [1.5, -6.95], out: [1.5, -5.6] }, reach: { helm: 3.4, deck: 1.9 } } as const satisfies { helm: Spot; lift: Record<string, Spot>; reach: Record<string, number> };
type Spot = readonly [number, number];

/** How far from that box one is, metres, below 0 in it. */
function outside([x0, x1, z0, z1]: readonly [number, number, number, number], x: number, z: number) {
  const [dx, dz] = [Math.max(x0 - x, x - x1), Math.max(z0 - z, z - z1)];
  return dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz);
}
