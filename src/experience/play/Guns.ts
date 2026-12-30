import * as THREE from 'three';
import { SHAPE } from '../arms/Arms';
import type { ArmKind } from '../arms/kinds';
import type { Bolt, Bolts } from '../particles/Bolts';
import type { Dust } from '../particles/Dust';
import { CANNONS } from '../rides/Cannon';
import type { Machine } from '../rides/Garage';
import type { Land } from '../world/Land';
import type { Flight } from './Flight';
import { BATTERIES, BLAST, SHOCK, type ShipKind } from '../ships/guns';
import { isLarge, LOADS, type Shooter } from './loads';
import type { Haul } from '../ships/Haul';
import type { Skimmer } from '../ships/Skimmer';
import type { Solids } from './Solids';

/** Where its two guns end, in the axes of the craft: aside, up, ahead, metres. Measured on the model of Blender. */
const MUZZLE = { out: 0.496, up: -0.703, ahead: 5.28 } as const;
/** Shots per second, one gun after the other; metres per second; how far a bolt goes, metres. */
export const GUNS = { rate: 8, fast: 620, far: 1000 } as const;
/** How far from where the nose points they can turn, radians; how far from there a bolt may stray. */
const TURNS = { most: 0.55, stray: 0.0016 } as const;
/** Those of a machine hardly turn: where it looks is where they shoot. */
const RIDES = { most: 0.16, stray: 0.0035 } as const;
/** What each shot heats them by, 0..1; how fast they cool, per second, so many seconds after the last one; too hot, they stop until they are down to that. */
const HEAT = { shot: 1 / 32, cools: 0.4, waits: 0.3, again: 0.04 } as const;
/** Whoever is that close to where one looks is aimed at: metres around the middle of their craft, around themselves; and radians, with a mouse, with a thumb. */
const HELPS = { craft: 2.4, body: 0.6, mouse: 0.01, thumbs: 0.05 } as const;
/** What a bolt must meet to hit. The hull, then the wings once they are out: half their width, height, length, metres. A ray, all of it. Someone on foot: metres around their waist. */
const HULL = new THREE.Vector3(2.8, 2.6, 8.8);
const WINGS = new THREE.Vector3(11.5, 1.4, 3.2);
const RAY = new THREE.Vector3(5.2, 2.2, 5.4);
const BODY = { mouse: 1.1, thumbs: 1.7 } as const;
/** What one aims at is no closer than this, metres: the craft itself, or the machine, is in between. */
const LEAST = { craft: 48, ride: 16 } as const;
/** Sand is looked for every so many metres along the way of a bolt. */
const STRIDE = 9;
/** Another craft that shoots: no more than this waits to be shown. */
const LATE = 4;
/** A craft smokes from that much harm on, 0..1; puffs per second, then and at the end; where, in its axes, metres. */
const SMOKES = { from: 0.28, rate: [5, 17], at: new THREE.Vector3(0, 0.9, -2.6) } as const;
/**
 * It burns, as it falls and then on the sand: puffs per second, so that they never come apart behind it; how large, how much
 * larger each second, metres, how thick; how many flames per second, how large, how bright, along how much of its hull, metres.
 */
const BURNS = { rate: [34, 20], size: [1.4, 1.7], grow: [3.2, 3.6], thick: 0.8, flames: [30, 26], wide: [1.3, 2.6], light: 0.5, along: [1.2, 3.6] } as const;

/** What someone on foot shoots is that much smaller, and throws up that much less. */
const SMALL = 0.42;
/** A shell of the Enclume is that much larger. */
const LARGE = 2.1;
/** What it throws up out of the sand: a thin jet, soon gone. How many puffs, how fast the first and the last leave, metres per second, how wide, how much wider each second, how thick, for how long. */
const JET = { puffs: { computer: 6, phone: 3 }, slow: 0.9, fast: 5.2, wide: 0.1, grow: 0.75, thick: 0.6, lasts: 0.5 } as const;

/** A craft that hits the sand: how many puffs, how fast the sand runs away from it, metres per second. */
const CRASH = { puffs: { computer: 34, phone: 14 }, runs: 17 } as const;

/** What a bolt meets; the last ones: a craft has had enough, and hits the sand; someone falls. */
export type Struck = 'sand' | 'stone' | 'iron' | 'worm' | 'craft' | 'body' | 'wreck' | 'crash' | 'falls';

/** What a ship shoots with, for whoever holds its helm: where its guns are, which way they look, how hot they are. */
export interface Broadside {
  kind: ShipKind;
  from: Readonly<THREE.Vector3>;
  nose: Readonly<THREE.Vector3>;
  heat: number;
  hot: boolean;
}

/** Someone else one may hit. */
export interface Target {
  id: number;
  /** their craft, which way it goes, metres per second; its wings lie along the hull */
  craft: THREE.Object3D;
  going: Readonly<THREE.Vector3>;
  swept: boolean;
  /** themselves, once they are out of it, and which way they go */
  waist: Readonly<THREE.Vector3> | null;
  walks: Readonly<THREE.Vector3>;
  /** the machine of the sand they are on */
  rides: Machine | null;
  /** the ship whose helm they hold; that of a ray is their craft */
  sails?: Haul | Skimmer | null;
  friend: boolean;
}

/** What is heard of it: how far from the eye, metres, on which side, -1..1; it is one's own. */
export interface Sounded {
  away: number;
  side: number;
  mine: boolean;
}

/** The two guns under the nose of the craft: where they aim, how hot they are, what their bolts meet. Those of the others too, which only show. */
export class Guns {
  /** seconds for which they refuse to shoot */
  blocked = 0;
  /** how many shots so far, and which way the last one went */
  shots = 0;
  readonly way = new THREE.Vector3(0, 0, -1);
  /** what they aim at: where, who, 0: nobody; whether that is a friend */
  readonly sight = { at: new THREE.Vector3(), on: 0, friend: false };
  /** seconds since the last shot, since the last one that hit someone */
  since = Infinity;
  struck = Infinity;
  /** 0..1: how hard the last shots shake the hull */
  recoil = 0;
  /** who else is there */
  targets: () => readonly Target[] = () => [];
  onShot: ((heard: Sounded) => void) | null = null;
  onStrike: ((what: Struck, heard: Sounded) => void) | null = null;
  /** one's own bolt has hit someone */
  onHit: ((target: Target, what: 'craft' | 'body', worth: number) => void) | null = null;
  /** one's own bolt has met the sand, or a stone: it is heard under it, so loud, 0..1 */
  onNoise: ((at: Readonly<THREE.Vector3>, loud: number) => void) | null = null;
  /** too hot */
  onHot: (() => void) | null = null;
  /** a round has left a gun of a machine, on that side of it: 1, its left, -1, its right */
  onRound: ((from: Machine, side: number, mouth: Readonly<THREE.Vector3>, way: Readonly<THREE.Vector3>) => void) | null = null;
  /** one of those has met the sand */
  onPit: ((at: Readonly<THREE.Vector3>, way: Readonly<THREE.Vector3>, out: Readonly<THREE.Vector3>) => void) | null = null;

  /** those of the craft: how hot, 0..1; they wait until they are cold */
  private warm = 0;
  private burnt = false;
  /** the machine one is on, the ship whose helm one holds */
  private ride: Machine | null = null;
  private ship: Broadside | null = null;
  private wait = 0;
  private thumbs = false;
  /** one's own craft, that the bolts of the others may meet */
  private own: THREE.Object3D | null = null;
  private readonly volleys = new Map<number, { left: number; wait: number; way: THREE.Vector3 }>();
  private turns = 0;
  /** how much smoke each craft still owes; it burns */
  private readonly smokes = new Map<number, { due: number; burns: boolean; flew: boolean }>();
  /** where one is, what is to the right */
  private readonly eye = new THREE.Vector3();
  private readonly right = new THREE.Vector3(1, 0, 0);
  private readonly nose = new THREE.Vector3();
  private readonly from = new THREE.Vector3();
  private readonly aim = new THREE.Vector3();
  private readonly p = new THREE.Vector3();
  private readonly n = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly m = new THREE.Matrix4();

  constructor(private readonly bolts: Bolts, private readonly smoke: Dust, private readonly land: Land, private readonly solids: Solids, private readonly phone: boolean) {}

  /** 0..1, of those one has in one's hands; too hot to shoot. */
  get heat() {
    return this.ship?.heat ?? this.ride?.cannon.heat ?? this.warm;
  }
  get hot() {
    return this.ship?.hot ?? this.ride?.cannon.hot ?? this.burnt;
  }

  /** Cold, and nothing in the air. */
  rest() {
    this.warm = this.blocked = this.recoil = this.wait = 0;
    this.burnt = false;
    this.since = this.struck = Infinity;
    this.volleys.clear();
    this.smokes.clear();
    this.bolts.clear();
    this.smoke.clear();
  }

  /** `flight`: null as long as one does not fly; `ride`: the machine one is on; `ship`: the one whose helm one holds, which shoots by itself (`broadside`) where this aims. `eye`, `gaze`: from where one looks, which way; `turn`: how the picture is turned. */
  step(dt: number, flight: Flight | null, ride: Machine | null, ship: Broadside | null, craft: THREE.Object3D, fires: boolean, thumbs: boolean, eye: Readonly<THREE.Vector3>, gaze: Readonly<THREE.Vector3>, turn: THREE.Quaternion) {
    this.thumbs = thumbs;
    this.own = craft;
    this.eye.copy(eye);
    this.right.set(1, 0, 0).applyQuaternion(turn);
    this.since += dt;
    this.struck += dt;
    this.recoil *= Math.exp(-9 * dt);
    this.blocked = Math.max(0, this.blocked - dt);
    if (this.since > HEAT.waits || ride || ship) this.warm = Math.max(0, this.warm - HEAT.cools * dt);
    if (this.burnt && this.warm < HEAT.again) this.burnt = false;
    this.wait = Math.max(this.wait - dt, -dt);
    this.ride = ride;
    this.ship = ship;
    if (ship) {
      const goes = BATTERIES[ship.kind];
      this.from.copy(ship.from);
      this.nose.copy(ship.nose);
      return this.point(eye, gaze, goes, goes.least, goes.most, ship.kind === 'anvil');
    }
    if (ride) return this.rides(dt, ride, fires, eye, gaze);
    if (!flight) {
      this.sight.on = 0;
      return;
    }
    const e = craft.matrixWorld.elements;
    this.nose.set(e[8], e[9], e[10]).normalize();
    this.from.set(0, MUZZLE.up, MUZZLE.ahead).applyMatrix4(craft.matrixWorld);
    this.point(eye, gaze, GUNS, LEAST.craft, TURNS.most);
    if (!fires || this.burnt || this.blocked > 0) return void (this.wait = Math.max(this.wait, 0));
    while (this.wait <= 0 && !this.burnt) {
      this.wait += 1 / GUNS.rate;
      this.shots++;
      this.since = 0;
      this.recoil = Math.min(1, this.recoil + 0.35);
      this.warm += HEAT.shot;
      if (this.warm >= 1) {
        this.warm = 1;
        this.burnt = true;
        this.onHot?.();
      }
      this.strays(TURNS.stray);
      this.fire(0, craft, flight.velocity, this.way);
    }
  }

  /** One is on a machine: its rounds leave as its recording has them. */
  private rides(dt: number, m: Machine, fires: boolean, eye: Readonly<THREE.Vector3>, gaze: Readonly<THREE.Vector3>) {
    m.ride.nose(this.nose);
    m.ride.mouth(0, this.from);
    this.point(eye, gaze, CANNONS[m.kind], LEAST.ride, RIDES.most);
    const was = m.cannon.hot;
    for (let n = m.cannon.pull(dt, fires && this.blocked <= 0); n > 0; n--) {
      this.shots++;
      this.since = 0;
      this.recoil = Math.min(1, this.recoil + 0.35);
      this.strays(RIDES.stray);
      this.round(0, m, this.way);
    }
    if (m.cannon.hot && !was) this.onHot?.();
  }

  /** Nearly where they aim. */
  private strays(by: number) {
    this.way.copy(this.aim).add(this.v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(2 * by)).normalize();
  }

  /** What one looks at, and which way the guns must turn for it, as far as they can: from `from`, around `nose`; `through`: past the Enclume, on which one stands. */
  private point(eye: Readonly<THREE.Vector3>, gaze: Readonly<THREE.Vector3>, goes: { fast: number; far: number }, least_: number, most: number, through = false) {
    const { sight, aim, from, nose, v } = this;
    const far = Math.max(this.meetsSand(eye, gaze, this.solids.free(eye as THREE.Vector3, gaze as THREE.Vector3, 0.4, goes.far, through)), least_);
    sight.at.copy(eye).addScaledVector(gaze, far);
    aim.subVectors(sight.at, from);
    const away = aim.length();
    aim.normalize();
    sight.on = 0;
    sight.friend = false;
    let least = 1;
    for (const t of this.targets()) {
      const [at, walks, wide] = t.waist ? [t.waist, t.walks, HELPS.body] : [v.setFromMatrixPosition(t.craft.matrixWorld), t.going, HELPS.craft];
      const d = at.distanceTo(from);
      if (d > goes.far) continue;
      // one looks at them, or at where they will be by the time a bolt gets there
      const soon = this.a.copy(at).addScaledVector(walks, d / goes.fast);
      const here = at.distanceTo(eye);
      const [to, then] = [this.p.subVectors(at, eye), this.n.subVectors(soon, eye)];
      const off = Math.min(to.angleTo(gaze as THREE.Vector3), then.angleTo(gaze as THREE.Vector3)) / (wide / here + (this.thumbs ? HELPS.thumbs : HELPS.mouse));
      if (off >= least) continue;
      least = off;
      sight.on = t.id;
      sight.friend = t.friend;
      // the guns are lower than the eye: what one looks at is that far. Nobody is helped to hit their own
      if (t.friend) sight.at.copy(eye).addScaledVector(gaze, here);
      else sight.at.copy(soon);
    }
    if (sight.on) aim.subVectors(sight.at, from).normalize();
    const off = aim.angleTo(nose);
    if (off <= most) return;
    v.copy(aim).addScaledVector(nose, -aim.dot(nose)).normalize();
    aim.copy(nose).multiplyScalar(Math.cos(most)).addScaledVector(v, Math.sin(most));
    sight.at.copy(from).addScaledVector(aim, away);
    sight.on = 0;
  }

  /** How far one sees before the sand, that way, metres; `most` at the farthest. */
  private meetsSand(eye: Readonly<THREE.Vector3>, way: Readonly<THREE.Vector3>, most: number) {
    const { land } = this;
    const under = (d: number) => land.height(eye.x + way.x * d, eye.z + way.z * d, eye.y + way.y * d) > eye.y + way.y * d;
    for (let [d, was] = [6, 0]; d < most; was = d, d *= 1.08) {
      if (!under(d)) continue;
      let [a, b] = [was, d];
      for (let i = 0; i < 5; i++) under((a + b) / 2) ? (b = (a + b) / 2) : (a = (a + b) / 2);
      return b;
    }
    return most;
  }

  /** One bolt leaves the gun whose turn it is. */
  private fire(who: number, craft: THREE.Object3D, going: Readonly<THREE.Vector3>, way: Readonly<THREE.Vector3>) {
    const from = this.p.set(this.turns++ % 2 ? MUZZLE.out : -MUZZLE.out, MUZZLE.up, MUZZLE.ahead).applyMatrix4(craft.matrixWorld);
    const fast = GUNS.fast + Math.max(going.dot(way), 0);
    this.bolts.shoot(from, way, fast, GUNS.far / fast, who);
    this.bolts.flash(from, 1.5, 0.9, 0.075, going);
    this.onShot?.(this.heard(from, who));
  }

  /** One round leaves a machine, by the gun whose turn it is: its flame goes on with it, and it is pushed back. */
  private round(who: number, m: Machine, way: Readonly<THREE.Vector3>) {
    const { fast, far, kick, bolt: { flame } } = CANNONS[m.kind];
    const { drive: { v, turn } } = m;
    const side = m.cannon.turn();
    const from = m.ride.mouth(side, this.from);
    const going = this.b.set(v * Math.sin(turn), 0, v * Math.cos(turn));
    const speed = fast + Math.max(going.dot(way), 0);
    this.bolts.spit(this.bolts.shoot(from, way, speed, far / speed, who), m.kind, from, way, going);
    this.bolts.flash(from, 1.7 * flame, 0.3, 0.055, going);
    m.drive.kicks(kick);
    this.onRound?.(m, side, from, way);
  }

  /** A gun of a ship has just gone off, there, that way; one's own ray shoots where one aims, if its guns turn that far. */
  broadside(who: number, kind: ShipKind, from: Readonly<THREE.Vector3>, way: Readonly<THREE.Vector3>, going: Readonly<THREE.Vector3>) {
    const { fast, far, stray, bolt: { flame } } = BATTERIES[kind];
    if (!who) {
      this.shots++;
      this.since = 0;
      this.recoil = Math.min(1, this.recoil + (kind === 'ray' ? 0.35 : 0.8));
      if (kind === 'ray') this.strays(stray);
      else this.way.copy(way);
      way = this.way;
    }
    const speed = fast + Math.max(going.dot(way), 0);
    this.bolts.spit(this.bolts.shoot(from, way, speed, far / speed, who), kind, from, way, going);
    this.bolts.flash(from, 1.7 * flame, 0.3, kind === 'ray' ? 0.055 : 0.13, going);
    if (kind === 'anvil')
      for (let i = this.phone ? 2 : 5; i > 0; i--)
        this.smoke.toss({
          x: from.x + 2.2 * i * way.x, y: from.y + 2.2 * i * way.y, z: from.z + 2.2 * i * way.z, vx: 6 * way.x + Math.random() - 0.5, vy: 6 * way.y + 0.8, vz: 6 * way.z + Math.random() - 0.5,
          size: 0.8, grow: 2 + 1.5 * Math.random(), thick: 0.4, life: 1.2 + Math.random(),
        });
    return this.heard(from, who);
  }

  /** What one sees of it, for as long as it does. */
  arc(from: Readonly<THREE.Vector3>, to: Readonly<THREE.Vector3>) {
    this.bolts.arc(from, to);
  }

  /** The sting of a ray lets go, from there to there: whoever its arc touches is hit. */
  sting(who: number, from: Readonly<THREE.Vector3>, to: Readonly<THREE.Vector3>) {
    this.bolts.shock(from, 1.3, 3);
    this.bolts.shock(to, 2.4, this.phone ? 10 : 26);
    if (who) return;
    const [way, at] = [this.nose.subVectors(to, from), this.p];
    const long = way.length();
    way.divideScalar(Math.max(long, 1e-3));
    for (const t of this.targets()) {
      for (const [what, where] of [['craft', this.a.setFromMatrixPosition(t.craft.matrixWorld)], ['body', t.waist]] as const) {
        if (!where) continue;
        const s = THREE.MathUtils.clamp(at.subVectors(where, from).dot(way), 0, long);
        if (at.copy(from).addScaledVector(way, s).distanceTo(where) > SHOCK.near + (what === 'craft' ? 3 : 0)) continue;
        this.struck = 0;
        this.onHit?.(t, what, SHOCK[what]);
      }
    }
  }

  /** Someone else shoots, that way: their count of it says how many times. */
  volley(id: number, count: number, way: Readonly<THREE.Vector3>) {
    const v = this.volleys.get(id) ?? { left: 0, wait: 0, way: new THREE.Vector3() };
    v.left = Math.min(v.left + count, LATE);
    v.way.copy(way);
    this.volleys.set(id, v);
  }

  /** How one hears what happens there; `who`: 0, in one's own hands. */
  heard(at: Readonly<THREE.Vector3>, who = -1): Sounded {
    const v = this.v.subVectors(at, this.eye);
    const away = v.length();
    return { away, side: away > 1 ? v.dot(this.right) / away : 0, mine: who === 0 };
  }

  /** How far one sees that way before something hard, metres. */
  sees(eye: Readonly<THREE.Vector3>, way: Readonly<THREE.Vector3>, most: number) {
    return this.meetsSand(eye, way, this.solids.free(eye as THREE.Vector3, way as THREE.Vector3, 0.2, most));
  }

  /** Someone on foot shoots, from there, that way. `eye`: what stands between it and their muzzle is hit too. */
  loose(who: number, arm: ArmKind, from: Readonly<THREE.Vector3>, way: Readonly<THREE.Vector3>, eye?: Readonly<THREE.Vector3>) {
    const { fast, far, bolt: { flame } } = LOADS[arm];
    const bolt = this.bolts.shoot(from, way, fast, far / fast, who);
    this.bolts.spit(bolt, arm, from, way);
    if (eye) bolt.start = eye.clone();
    // its light, all around
    this.bolts.flash(from, 1.5 * flame, 0.16, 0.05);
    const r = () => Math.random() - 0.5;
    // so close to the sand, what the needle pushes away lifts it, on both sides of its way
    const low = from.y - this.land.height(from.x + way.x, from.z + way.z);
    if (arm === 'needle' && low < 2.2)
      for (let i = 0; i < (this.phone ? 2 : 5); i++) {
        const [far, side] = [0.9 + 0.55 * i, (i % 2 ? 1 : -1) * (0.25 + 0.2 * i)];
        const [x, z] = [from.x + way.x * far - way.z * side, from.z + way.z * far + way.x * side];
        this.smoke.toss({ x, y: this.land.height(x, z) + 0.05, z, vx: 3.2 * way.x - 1.6 * way.z * Math.sign(side) + r(), vy: 0.7 + 0.5 * Math.random(), vz: 3.2 * way.z + 1.6 * way.x * Math.sign(side) + r(), size: 0.16, grow: 1.1, thick: 0.3, life: 0.9 + 0.6 * Math.random(), rises: 0.1, soot: false });
      }
    if (!this.phone || Math.random() < 0.4)
      this.smoke.toss({ x: from.x, y: from.y, z: from.z, vx: 2.5 * way.x + r(), vy: 2.5 * way.y + 0.5, vz: 2.5 * way.z + r(), size: 0.05, grow: 0.5 + 0.6 * flame, thick: 0.16, life: 0.5 + 0.5 * Math.random(), rises: 0.6, soot: false });
    return this.heard(from, who);
  }

  /** Everything in the air, a moment further. */
  advance(dt: number) {
    const { volleys } = this;
    const all = volleys.size || this.bolts.bolts.length ? this.targets() : [];
    for (const [id, v] of volleys) {
      const t = all.find((one) => one.id === id);
      v.wait = Math.max(v.wait - dt, -dt);
      if (t?.rides) {
        const { rides } = t;
        rides.cannon.owe(v.left);
        v.left = 0;
        for (let n = rides.cannon.pay(dt); n > 0; n--) this.round(id, rides, v.way);
        if (!rides.cannon.busy) volleys.delete(id);
      } else if (t?.sails) {
        t.sails.owe(v.left, v.way);
        volleys.delete(id);
      } else if (!t || (v.left === 0 && v.wait <= 0)) volleys.delete(id);
      else
        while (v.left > 0 && v.wait <= 0) {
          v.left--;
          v.wait += 0.8 / GUNS.rate;
          this.fire(id, t.craft, t.going, v.way);
        }
    }
    this.bolts.step(dt, (bolt, from, to) => this.meets(dt, bolt, from, to, all));
    this.smoke.step(dt, this.eye, 0, 0, 0);
  }

  /** Does it meet something on that part of its way? */
  private meets(dt: number, bolt: Bolt, from: Readonly<THREE.Vector3>, to: Readonly<THREE.Vector3>, targets: readonly Target[]) {
    const { land, solids, a, n } = this;
    const p = this.p.copy(from);
    const way = this.nose.subVectors(to, from);
    const long = way.length();
    if (long < 1e-3) return false;
    way.divideScalar(long);

    // ---- who is close to it, and how far along its way it meets them
    let [hit, what, at] = [null as Target | null, 'craft' as Exclude<Struck, 'wreck' | 'crash' | 'falls'>, Infinity];
    for (const t of targets) {
      if (t.id === bolt.who) continue;
      if (t.waist) {
        const thumbs = this.thumbs && !bolt.who;
        const s = bolt.out ? post(from, way, long, t.waist, thumbs ? SHAPE.thumbs : SHAPE.wide) : ball(from, way, long, t.waist, thumbs ? BODY.thumbs : BODY.mouse);
        if (s < at) [hit, what, at] = [t, 'body', s];
      }
      const s = this.hull(dt, from, to, t.craft, t.going, t.swept, t.sails?.kind === 'ray' ? RAY : HULL) * long;
      if (s < at) [hit, what, at] = [t, 'craft', s];
    }
    // the others shoot at one too; what it does they say themselves
    const own = bolt.who && this.own ? this.hull(dt, from, to, this.own, NOWHERE, false) * long : Infinity;
    if (own < at) [hit, at] = [null, own];

    // ---- the sand, the stones, the Gouffre; the Enclume does not stand in its own way
    const past = bolt.out === 'anvil';
    const end = Math.min(long, at);
    for (let [s, i] = [0, 0]; s < end && i < 60; i++) {
      if (bolt.clear <= 0) {
        const d = past ? solids.apart(p) : solids.distance(p);
        if (d < 0.4) {
          solids.outward(p, n, 0.8);
          this.strike(solids.beast && solids.stone(p) > d + 0.2 ? 'worm' : Math.min(solids.iron(p), solids.hull(p)) < d + 0.05 ? 'iron' : 'stone', p, n, bolt.who, NOWHERE, bolt.out);
          this.blows(bolt, p, targets);
          return true;
        }
        bolt.clear = 0.85 * d;
      }
      const stride = Math.min(end - s, STRIDE, Math.max(bolt.clear, 0.4));
      a.copy(p).addScaledVector(way, stride);
      if (land.height(a.x, a.z, a.y) > a.y) {
        let [x, y] = [0, stride];
        for (let k = 0; k < 5; k++) {
          const m = (x + y) / 2;
          if (land.height(p.x + way.x * m, p.z + way.z * m, a.y) > p.y + way.y * m) y = m;
          else x = m;
        }
        p.addScaledVector(way, x);
        this.strike('sand', p, land.normal(p.x, p.z, n, 1.5, a.y), bolt.who, NOWHERE, bolt.out);
        if (bolt.out && isLarge(bolt.out)) this.onPit?.(p, way, n);
        this.blows(bolt, p, targets);
        return true;
      }
      p.copy(a);
      bolt.clear -= stride;
      s += stride;
    }
    if (at > long) return false;
    p.copy(from).addScaledVector(way, at);
    n.copy(way).negate();
    if (!hit) {
      // whoever shot says when it really hit one
      this.bolts.strike(p, n, 5, 22);
      return true;
    }
    this.strike(what, p, n, bolt.who, hit.going, bolt.out);
    if (!bolt.who) {
      this.struck = 0;
      const power = bolt.out && LOADS[bolt.out].power;
      const head = what === 'body' && p.y > hit.waist!.y + SHAPE.head;
      this.onHit?.(hit, what as 'craft' | 'body', !power ? 1 : what === 'craft' ? power.craft : head ? power.head : power.body);
    }
    return true;
  }

  /** One's own shell bursts there: whoever is close to it is hit too. */
  private blows(bolt: Bolt, at: Readonly<THREE.Vector3>, targets: readonly Target[]) {
    if (bolt.out !== 'anvil' || bolt.who) return;
    const { craft, body } = BATTERIES.anvil.power;
    for (const t of targets) {
      if (t.waist && t.waist.distanceTo(at) < BLAST) this.onHit?.(t, 'body', body);
      if (this.v.setFromMatrixPosition(t.craft.matrixWorld).distanceTo(at) < BLAST) this.onHit?.(t, 'craft', craft / 2);
    }
  }

  /** Where on its way, 0..1, it meets that craft, which goes that fast; endless: nowhere. */
  private hull(dt: number, from: Readonly<THREE.Vector3>, to: Readonly<THREE.Vector3>, craft: THREE.Object3D, going: Readonly<THREE.Vector3>, swept: boolean, wide = HULL) {
    const e = craft.matrixWorld.elements;
    if (Math.hypot(e[12] - from.x, e[13] - from.y, e[14] - from.z) > from.distanceTo(to) + 30) return Infinity;
    this.m.copy(craft.matrixWorld).invert();
    // seen from the craft, which was a little behind when the bolt was there
    const a = this.a.copy(from).addScaledVector(going, dt).applyMatrix4(this.m);
    const b = this.b.copy(to).applyMatrix4(this.m);
    const s = egg(a, b, wide);
    return swept ? s : Math.min(s, egg(a, b, WINGS));
  }

  /** What one sees of it, and who hears it. */
  private strike(what: Exclude<Struck, 'wreck' | 'crash' | 'falls'>, at: Readonly<THREE.Vector3>, out: Readonly<THREE.Vector3>, who: number, going: Readonly<THREE.Vector3> = NOWHERE, arm: Shooter | null = null) {
    const shell = arm === 'anvil';
    const small = shell ? LARGE : arm ? SMALL : 1;
    const { bolts, smoke, phone } = this;
    const r = Math.random;
    const sand = what === 'sand';
    const iron = what === 'craft' || what === 'iron';
    if (arm && sand && !isLarge(arm)) {
      const { slow, fast, wide, grow, thick, lasts, puffs } = JET;
      const n = phone ? puffs.phone : puffs.computer;
      const more = arm === 'needle' ? 1.7 : 1;
      for (let i = 0; i < n; i++) {
        // the higher, the thinner
        const k = i / (n - 1);
        const up = more * (slow + (fast - slow) * k) * (0.8 + 0.4 * r());
        const lean = 0.9 * (1 - 0.6 * k);
        smoke.toss({
          x: at.x, y: at.y + 0.04, z: at.z,
          vx: 0.45 * up * out.x + lean * 2 * (r() - 0.5), vy: up * Math.max(out.y, 0.5), vz: 0.45 * up * out.z + lean * 2 * (r() - 0.5),
          size: more * wide * (1.3 - 0.6 * k), grow: more * grow * (1.5 - 0.9 * k), thick: thick * (1 - 0.35 * k), life: more * lasts * (0.8 + 0.7 * r()), soot: false, rises: -0.8,
        });
      }
    }
    const puffs = shell ? (phone ? 4 : 9) : arm ? (sand ? 0 : 1) : sand ? (phone ? 2 : 4) : iron ? 1 : 2;
    for (let i = 0; i < puffs; i++) {
      const soot = iron;
      // the first one goes straight up, the others around it
      const up = small * (sand ? (i ? 5 + 6 * r() : 13 + 7 * r()) : 1.5 + 2 * r());
      const side = small * (sand ? (i ? 5 : 1) : 2);
      smoke.toss({
        x: at.x + 0.4 * out.x, y: at.y + 0.3, z: at.z + 0.4 * out.z,
        vx: up * out.x + side * (r() - 0.5) * 2 + going.x * 0.7, vy: up * Math.max(out.y, 0.35), vz: up * out.z + side * (r() - 0.5) * 2 + going.z * 0.7,
        size: small ** 2 * ((sand ? 0.9 : 0.45) + 0.4 * r()), grow: small * ((sand ? 3.8 : 1.7) + 1.8 * r()), thick: (soot ? 0.55 : 0.62) * (phone ? 1.2 : 1), life: (0.4 + 0.6 * small) * ((sand ? 1.4 : 0.9) + 1.1 * r()), soot, rises: soot ? 1.2 : 0.2,
      });
    }
    if (shell) {
      bolts.flash(at, 9, 1, 0.16);
      bolts.flash(at, 4.5, 0.8, 0.34);
      bolts.strike(at, out, phone ? 10 : 26, 34);
      this.onStrike?.('crash', this.heard(at, who));
    } else if (sand) {
      bolts.flash(at, 0.9 * small, 0.35, 0.09);
      // grains it has melted
      if (arm) bolts.strike(at, out, phone ? 2 : arm === 'needle' ? 9 : 4, arm === 'needle' ? 8 : 5, true);
    }
    else if (what !== 'body') {
      bolts.strike(at, out, (iron ? 9 : 5) * (phone ? 0.6 : 1) * (arm ? 1.2 : 1), small * (iron ? 26 : 19), !!arm);
      bolts.flash(at, small * (iron ? 2.1 : 1.2), iron ? 0.9 : 0.5, 0.1, going);
    }
    if (!shell) this.onStrike?.(what, this.heard(at, who));
    if (!who && (sand || what === 'stone' || what === 'iron')) this.onNoise?.(at, arm ? LOADS[arm].loud : 1);
  }

  /** Sparks fly off one's own hull: someone hit it. */
  wound(craft: THREE.Object3D, going: Readonly<THREE.Vector3>) {
    const r = () => 2 * Math.random() - 1;
    const at = this.p.set(1.3 * r(), 0.9 * Math.random(), 5 * r()).applyMatrix4(craft.matrixWorld);
    this.bolts.strike(at, this.n.set(r(), 1, r()).normalize(), 8, 22);
    this.bolts.flash(at, 1.9, 0.8, 0.1, going);
    this.onStrike?.('craft', this.heard(at, 1));
  }

  /** A craft that was hit smokes, the more so as it was hit more; it burns as it falls, and bursts as it hits the sand. `id`: 0 one's own; `stands`: it is on the sand. */
  smoulder(dt: number, id: number, craft: THREE.Object3D, going: Readonly<THREE.Vector3>, hurt: number, stands: boolean) {
    if (hurt < SMOKES.from) return void this.smokes.delete(id);
    const k = (hurt - SMOKES.from) / (1 - SMOKES.from);
    const owes = this.smokes.get(id) ?? { due: 0, burns: false, flew: false };
    this.smokes.set(id, owes);
    const burns = hurt > 0.99;
    if (burns && !owes.burns) this.bursts(craft, going);
    if (burns && owes.flew && stands) this.crashes(craft);
    Object.assign(owes, { burns, flew: !stands });
    const on = Number(stands);
    const rate = (this.phone ? 0.6 : 1) * (burns ? BURNS.rate[on] : THREE.MathUtils.lerp(SMOKES.rate[0], SMOKES.rate[1], k));
    let due = owes.due + dt * rate;
    due = Math.min(due, 5);
    const r = () => 2 * Math.random() - 1;
    for (; due >= 1; due--) {
      const at = this.p.copy(SMOKES.at);
      at.x += 0.5 * r();
      at.z += 1.2 * r();
      at.applyMatrix4(craft.matrixWorld).addScaledVector(going, -Math.min((due - 1) / rate, dt)); // each where it was when its turn came: no gap in the trail
      if (burns) {
        this.smoke.toss({
          x: at.x, y: at.y, z: at.z, vx: 0.3 * going.x + 1.4 * r(), vy: 0.3 * going.y + 1.5 + 2.5 * on, vz: 0.3 * going.z + 1.4 * r(),
          size: BURNS.size[on] * (this.phone ? 1.6 : 1) * (0.8 + 0.5 * Math.random()), grow: BURNS.grow[on] * (0.7 + 0.6 * Math.random()), thick: BURNS.thick * (this.phone ? 1.2 : 1), life: 1.9 + 1.7 * Math.random(), rises: 2.2 + 2 * on, soot: true,
        });
        continue;
      }
      const size = 0.7 + 0.5 * Math.random();
      this.smoke.toss({
        x: at.x, y: at.y, z: at.z, vx: 0.35 * going.x + r(), vy: 0.35 * going.y + 1.5, vz: 0.35 * going.z + r(),
        size, grow: 2.4 + 2 * k * Math.random(), thick: (0.3 + 0.42 * k) * (this.phone ? 1.25 : 1), life: 1.8 + 1.8 * Math.random(), rises: 2.2, soot: true,
      });
    }
    owes.due = due;
    if (!burns) return;
    // flames all along its back, blown away by the fall
    for (let n = dt * BURNS.flames[on] * (this.phone ? 0.6 : 1) + Math.random(); n >= 1; n--) {
      const at = this.p.copy(SMOKES.at);
      at.x += 0.9 * r();
      at.z += BURNS.along[on] * r() + 0.4;
      at.applyMatrix4(craft.matrixWorld);
      const way = this.n.copy(going).multiplyScalar(0.72);
      way.y += 3 + 4 * Math.random();
      this.bolts.flash(at, BURNS.wide[on] * (0.5 + 0.7 * Math.random()), BURNS.light * (0.5 + 0.6 * Math.random()), 0.16 + 0.22 * Math.random(), way);
    }
  }

  /** It has had enough: something in it blows up. */
  private bursts(craft: THREE.Object3D, going: Readonly<THREE.Vector3>) {
    const { bolts, smoke, phone } = this;
    const at = this.p.copy(SMOKES.at).applyMatrix4(craft.matrixWorld);
    const r = () => 2 * Math.random() - 1;
    bolts.flash(at, 11, 1, 0.24, going);
    bolts.flash(at, 5, 0.8, 0.55, going);
    bolts.strike(at, UP, phone ? 14 : 34, 40);
    for (let i = phone ? 5 : 10; i > 0; i--)
      smoke.toss({
        x: at.x + r(), y: at.y + 0.6 * r(), z: at.z + r(), vx: 0.5 * going.x + 7 * r(), vy: 0.5 * going.y + 3 + 4 * r(), vz: 0.5 * going.z + 7 * r(),
        size: 1.2, grow: 4 + 2 * Math.random(), thick: 0.75, life: 1.6 + 1.6 * Math.random(), rises: 2.5, soot: true,
      });
    this.onStrike?.('wreck', this.heard(at, 1));
  }

  /** It hits the sand: fire, iron, and all the sand it throws up around it. */
  private crashes(craft: THREE.Object3D) {
    const { bolts, smoke, phone } = this;
    const at = this.p.copy(craft.position);
    at.y = this.land.height(at.x, at.z, at.y) + 0.8;
    const r = () => 2 * Math.random() - 1;
    bolts.flash(at, 17, 1, 0.3);
    bolts.flash(at, 9, 0.9, 0.9);
    bolts.strike(at, UP, phone ? 18 : 46, 46);
    const many = phone ? CRASH.puffs.phone : CRASH.puffs.computer;
    for (let i = 0; i < many; i++) {
      // a crown of sand that runs away over the ground, and a pillar of soot in the middle of it
      const soot = i % 3 === 0;
      const a = (2 * Math.PI * (i + Math.random())) / many;
      const out = soot ? 3 * Math.random() : CRASH.runs * (0.6 + 0.6 * Math.random());
      smoke.toss({
        x: at.x + (soot ? 1.5 * r() : 3 * Math.sin(a)), y: at.y + 0.5 * r(), z: at.z + (soot ? 1.5 * r() : 3 * Math.cos(a)),
        vx: out * Math.sin(a), vy: soot ? 9 + 8 * Math.random() : 3 + 6 * Math.random(), vz: out * Math.cos(a),
        size: 1.8, grow: soot ? 5 : 6 + 3 * Math.random(), thick: soot ? 0.85 : 0.7, life: (soot ? 2.6 : 1.7) + 1.6 * Math.random(), rises: soot ? 3 : 0.3, soot,
      });
    }
    const heard = this.heard(at, 1);
    this.onStrike?.('wreck', heard);
    this.onStrike?.('crash', heard);
  }

  /** Someone falls on the sand, there. */
  drops(at: Readonly<THREE.Vector3>, who: number) {
    const r = () => 2 * Math.random() - 1;
    for (let i = this.phone ? 3 : 7; i > 0; i--)
      this.smoke.toss({ x: at.x + 0.5 * r(), y: at.y + 0.08, z: at.z + 0.5 * r(), vx: 0.9 * r(), vy: 0.3 + 0.4 * Math.random(), vz: 0.9 * r(), size: 0.22, grow: 0.8, thick: 0.4, life: 0.9 + 0.7 * Math.random(), rises: 0.05, soot: false });
    this.onStrike?.('falls', this.heard(at, who));
  }

  /** What the arms people carry spit, and the guns of the machines, over the finished picture (Bolts.over). */
  over(renderer: THREE.WebGLRenderer, camera: THREE.Camera, behind: THREE.Texture, open: number) {
    this.bolts.over(renderer, camera, behind, open);
  }

  /** The graphics card has met it. */
  ready(renderer: THREE.WebGLRenderer, camera: THREE.Camera) {
    return renderer.compileAsync(this.bolts.close, camera);
  }

  /** How open the eye is; before the picture. */
  draw(exposure: number) {
    this.bolts.update(exposure);
  }

  dispose() {
    this.bolts.dispose();
    this.smoke.dispose();
  }
}

const NOWHERE: Readonly<THREE.Vector3> = new THREE.Vector3();
const UP: Readonly<THREE.Vector3> = new THREE.Vector3(0, 1, 0);

/** How far along that way, metres, a ball is met; endless: it is not. */
function ball(from: Readonly<THREE.Vector3>, way: Readonly<THREE.Vector3>, long: number, at: Readonly<THREE.Vector3>, r: number) {
  const [x, y, z] = [at.x - from.x, at.y - from.y, at.z - from.z];
  const s = Math.min(Math.max(x * way.x + y * way.y + z * way.z, 0), long);
  return Math.hypot(x - s * way.x, y - s * way.y, z - s * way.z) < r ? s : Infinity;
}

/** The same for someone on foot, as wide as `r`, from their feet to the top of their head. */
function post(from: Readonly<THREE.Vector3>, way: Readonly<THREE.Vector3>, long: number, waist: Readonly<THREE.Vector3>, r: number) {
  const [x, z] = [from.x - waist.x, from.z - waist.z];
  const [k, h, c] = [way.x * way.x + way.z * way.z, x * way.x + z * way.z, x * x + z * z - r * r];
  const d = h * h - k * c;
  if (d < 0 || k < 1e-9) return Infinity;
  const [a, b] = [Math.max((-h - Math.sqrt(d)) / k, 0), Math.min((-h + Math.sqrt(d)) / k, long)];
  if (a > b) return Infinity;
  const [low, high] = [waist.y + SHAPE.low, waist.y + SHAPE.high];
  const [u, v] = [from.y + way.y * a, from.y + way.y * b];
  if (Math.max(u, v) < low || Math.min(u, v) > high) return Infinity;
  // in through the side, or from above
  return u > high ? a + (u - high) / -way.y : u < low ? a + (low - u) / way.y : a;
}

/** Where between `a` and `b`, 0..1, an egg around nothing, of that size, is met; endless: it is not. */
function egg(a: Readonly<THREE.Vector3>, b: Readonly<THREE.Vector3>, size: Readonly<THREE.Vector3>) {
  const [ax, ay, az] = [a.x / size.x, a.y / size.y, a.z / size.z];
  const [dx, dy, dz] = [b.x / size.x - ax, b.y / size.y - ay, b.z / size.z - az];
  const c = ax * ax + ay * ay + az * az - 1;
  if (c < 0) return 0;
  const [k, h] = [dx * dx + dy * dy + dz * dz, ax * dx + ay * dy + az * dz];
  const d = h * h - k * c;
  if (d < 0 || h >= 0) return Infinity;
  const s = (-h - Math.sqrt(d)) / k;
  return s <= 1 ? s : Infinity;
}

