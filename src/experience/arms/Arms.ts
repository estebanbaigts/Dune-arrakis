import * as THREE from 'three';
import type { Wish } from '../play/Controls';
import type { Guns, Sounded, Target } from '../play/Guns';
import { KINDS, RULES, type ArmKind } from './kinds';
import type { Fallen } from './Litter';
import { LOADING } from './Loading';

/** With a mouse, with a thumb, whoever is so near to where one looks is aimed at: radians beyond their own shape. A thumb is also drawn to them, by that share. */
const HELPS = { mouse: 0.002, thumbs: 0.03, draws: 0.6 } as const;
/** Someone on foot, from their waist: half as wide as that, as low, as high; from there up it is their head. A craft: metres around its middle. */
export const SHAPE = { wide: 0.34, thumbs: 0.55, low: -0.85, high: 0.86, head: 0.6, craft: 2.6 } as const;
/** One who shoots stops running for so many seconds; how soon what the shots before made it stray is over, per second; how soon it is cold. */
const AFTER = { runs: 0.5, strays: 4.5, cold: 0.45 } as const;
/** Seconds of breath one may hold to keep the glass still, how soon it comes back; how far it wanders, radians, breath held or not. */
const BREATH = { holds: 5, back: 0.6, sways: 0.0019, held: 0.00022 } as const;
/** Notches of the wheel for the next one, and seconds before another. */
const WHEEL = { notches: 0.7, waits: 0.4 } as const;
/** In the sietch it stays on one's back, and one is told so for so many seconds. */
const PEACE = 4;
/** What is right in front of the muzzle is no nearer than that to the eye, metres. */
const LEAST = 2.5;
/** Seconds after the last round before a new load is put in by itself. */
const EMPTY = 0.35;
/** Others who shoot: no more than so many wait to be shown. */
const LATE = 6;

/** What hands do to it, as it sounds. */
export type Handled = 'draw' | 'away' | 'empty' | 'cycle' | 'cloth' | 'free' | 'slide' | 'home' | 'back' | 'snap' | 'wakes' | 'whirl';

/** What one is about, from which it knows what it may do. */
export interface Around {
  /** one is on one's feet, and nothing takes one */
  free: boolean;
  /** between the walls of the sietch */
  home: boolean;
  /** metres per second */
  pace: number;
  eye: Readonly<THREE.Vector3>;
  turn: THREE.Quaternion;
  /** where its muzzle is; null: nobody sees it */
  muzzle: Readonly<THREE.Vector3> | null;
}

/** What one carries on foot, one at a time: drawn, aimed, shot, loaded again. The bolts are those of play/Guns.ts; what one sees of it: Bearing.ts. */
export class Arms {
  /** in one's hands; on one's back: the last one that was; none yet: null */
  kind: ArmKind = 'breaker';
  drawn = false;
  /** 0..1: on its way into one's hands; to one's eye; lowered, as one runs */
  out = 0;
  aim = 0;
  low = 0;
  readonly rounds: Record<ArmKind, number> = { breaker: RULES.breaker.holds, needle: RULES.needle.holds, rattle: RULES.rattle.holds };
  /** 0..1 of the way through loading it; null: one does not */
  loading: number | null = null;
  /** seconds since the last shot; since one of them hit someone; how many so far, how many of each went to someone; how hot it is, 0..1 */
  since = Infinity;
  struck = Infinity;
  shots = 0;
  heat = 0;
  /** which way the last one went */
  readonly way = new THREE.Vector3(0, 0, -1);
  /** how far it may stray now, radians */
  stray = 0.01;
  /** what one aims at: who, 0 nobody; one's own side */
  readonly sight = { on: 0, friend: false };
  /** radians the gaze must still be thrown: to the right, up */
  readonly thrown = { turn: 0, tilt: 0 };
  /** how far the glass wanders, radians; seconds of breath left */
  readonly sway = { turn: 0, tilt: 0 };
  breath: number = BREATH.holds;
  /** seconds for which one is told that this is a place of peace; how many times one drew it, changed it, loaded it, aimed */
  peace = 0;
  readonly learnt = { draws: 0, swaps: 0, loads: 0, aims: 0 };
  /** what one carries is there: until then nothing is drawn */
  ready = false;

  onShot: ((kind: ArmKind, heard: Sounded) => void) | null = null;
  onHandle: ((what: Handled, kind: ArmKind) => void) | null = null;
  /** what falls out of them, one's own or not, touches the sand */
  onFalls: ((what: Fallen, heard: Sounded) => void) | null = null;
  /** heard under the sand, from where one stands: how loud */
  onNoise: ((loud: number) => void) | null = null;
  /** where the muzzle of someone else is */
  muzzle: ((id: number, target: THREE.Vector3) => boolean) | null = null;

  /** one does not hold one's breath */
  private breathes = true;
  private wait = 0;
  private left = 0;
  private held = false;
  private pressed = false;
  private more = 0;
  /** what the gaze will give back */
  private owes = 0;
  /** one has let go of what aims since it was drawn */
  private eased = false;
  private runs = 0;
  private wheel = 0;
  private turned = 0;
  private clock = 0;
  private next: ArmKind | null = null;
  private readonly volleys = new Map<number, { kind: ArmKind; left: number; wait: number; way: THREE.Vector3 }>();
  private readonly gaze = new THREE.Vector3();
  private readonly at = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private readonly w = new THREE.Vector3();
  private readonly from = new THREE.Vector3();

  constructor(private readonly guns: Guns, private readonly targets: () => readonly Target[]) {}

  get rules() {
    return RULES[this.kind];
  }

  /** On one's back, loaded, and forgotten. */
  rest() {
    for (const k of KINDS) this.rounds[k] = RULES[k].holds;
    this.drawn = this.held = this.pressed = this.eased = false;
    this.out = this.aim = this.low = this.heat = this.more = this.owes = this.left = this.wait = this.peace = this.runs = 0;
    this.thrown.turn = this.thrown.tilt = this.sway.turn = this.sway.tilt = 0;
    this.loading = this.next = null;
    this.since = this.struck = Infinity;
    this.breath = BREATH.holds;
    this.sight.on = 0;
    this.volleys.clear();
  }

  /** 0..1: how much of its rounds is left in it */
  get charge() {
    return this.rounds[this.kind] / this.rules.holds;
  }

  /** one's finger is on its trigger */
  get pulled() {
    return this.held && this.drawn;
  }

  /** 0..1: how much of what one sees is through the glass. */
  get glass() {
    return this.rules.glass ? THREE.MathUtils.smoothstep(this.aim, 0.75, 0.98) : 0;
  }

  /** How many times nearer the picture is. */
  get zoom() {
    const { zoom, glass } = this.rules;
    const k = glass ? THREE.MathUtils.smoothstep(this.aim, 0.6, 1) : this.aim;
    return zoom ** k;
  }

  /** What one asked, as it leaves one: aimed or shooting, one does not run, nor walk as fast. */
  steady(wish: Wish): Wish {
    this.breathes = !wish.fast;
    if (!this.drawn || this.out < 0.5) return wish;
    const k = THREE.MathUtils.lerp(1, this.rules.slow, this.aim);
    return { ...wish, side: wish.side * k, ahead: wish.ahead * k, fast: wish.fast && this.runs <= 0 && this.aim < 0.3 };
  }

  private put(away: boolean) {
    this.drawn = !away;
    this.loading = null;
    this.left = 0;
    this.eased = false;
    this.onHandle?.(away ? 'away' : 'draw', this.kind);
  }

  step(dt: number, wish: Wish, { free, home, pace, eye, turn, muzzle }: Around) {
    this.clock += dt;
    this.since += dt;
    this.struck += dt;
    this.peace = Math.max(0, this.peace - dt);
    this.turned = Math.max(0, this.turned - dt);
    this.heat *= Math.exp(-AFTER.cold * dt);
    this.more *= Math.exp(-AFTER.strays * dt);

    // ---- in one's hands, or on one's back
    if (free && this.ready) {
      const swaps = this.wheels(wish.zoom) || (wish.next ? 1 : 0);
      const asked = wish.take === null ? null : KINDS[wish.take];
      if (home && (wish.arm || asked || (swaps && this.drawn))) this.peace = PEACE;
      else if (wish.arm) {
        this.put(this.drawn);
        if (this.drawn) this.learnt.draws++;
      } else if (asked && !this.drawn) {
        this.kind = asked;
        this.put(false);
        this.learnt.draws++;
      } else if (asked && asked === (this.next ?? this.kind)) {
        this.next = null;
        this.put(true);
      } else if ((asked || swaps) && this.drawn) {
        const n = KINDS.length;
        this.next = asked ?? KINDS[(KINDS.indexOf(this.next ?? this.kind) + swaps + n) % n];
        this.loading = null;
        this.left = 0;
        this.learnt.swaps++;
      }
    }
    if (this.drawn && (!free || home)) {
      if (home) this.peace = PEACE;
      this.next = null;
      this.put(true);
    }
    const { rules } = this;
    const goes = this.drawn && !this.next;
    this.out = THREE.MathUtils.clamp(this.out + ((goes ? 1 : -1.5) * dt) / rules.draws, 0, 1);
    if (this.next && this.out === 0) {
      this.kind = this.next;
      this.next = null;
      this.put(false);
    }

    // ---- to one's eye
    if (!wish.look) this.eased = true;
    this.runs = Math.max(0, this.runs - dt);
    const aims = goes && this.out > 0.8 && wish.look && this.eased && this.loading === null;
    if (aims && this.aim === 0) this.learnt.aims++;
    this.aim = THREE.MathUtils.clamp(this.aim + ((aims ? 1 : -1.2) * dt) / rules.raises, 0, 1);
    if (aims || wish.fire) this.runs = AFTER.runs;
    const lowered = wish.fast && pace > 3.5 && this.runs <= 0 ? 1 : 0;
    this.low += (lowered - this.low) * (1 - Math.exp(-9 * dt));
    const holds = this.aim > 0.9 && rules.glass && !this.breathes && this.breath > 0;
    this.breath = THREE.MathUtils.clamp(this.breath + (holds ? -1 : BREATH.back) * dt, 0, BREATH.holds);
    const wanders = (rules.glass ? this.aim : 0) * (holds ? BREATH.held : BREATH.sways) * (1 + 0.5 * pace);
    const t = this.clock;
    const k = 1 - Math.exp(-5 * dt);
    this.sway.turn += (wanders * (Math.sin(0.83 * t) + 0.4 * Math.sin(2.1 * t + 1)) - this.sway.turn) * k;
    this.sway.tilt += (wanders * (0.8 * Math.sin(1.27 * t + 2) + 0.4 * Math.sin(2.9 * t)) - this.sway.tilt) * k;

    // ---- the gaze comes back from where the last shots threw it
    const back = this.since > 0.09 ? this.owes * (1 - Math.exp(-7 * dt)) : 0;
    this.owes -= back;
    this.thrown.tilt -= back;

    // ---- loaded
    const some = this.rounds[this.kind];
    if (this.loading === null && goes && this.out === 1 && some < rules.holds && (wish.load || (some === 0 && this.since > EMPTY))) {
      this.loading = 0;
      this.left = 0;
      if (wish.load) this.learnt.loads++;
    }
    if (this.loading !== null) {
      const was = this.loading;
      this.loading = was + dt / rules.loads;
      for (const [t, what] of LOADING[this.kind].heard) if (was < t && this.loading >= t) this.onHandle?.(what, this.kind);
      if (this.loading >= 0.92) this.rounds[this.kind] = rules.holds;
      if (this.loading >= 1) this.loading = null;
    }

    // ---- what one aims at, and the shot
    const { hip, aimed, more, walks } = rules.strays;
    this.stray = THREE.MathUtils.lerp(hip, aimed, this.aim) + this.more * more + walks * Math.min(pace / 2.6, 2) * (1 - 0.6 * this.aim);
    this.gaze.set(0, 0, -1).applyQuaternion(turn);
    if (!this.drawn) {
      this.sight.on = 0;
      this.held = wish.fire;
      return;
    }
    this.point(eye, this.gaze, wish.thumbs);
    this.pressed ||= wish.fire && !this.held;
    this.held = wish.fire;
    if (!wish.fire) this.pressed = false;
    this.wait = Math.max(this.wait - dt, -dt);
    const can = goes && this.out === 1 && this.loading === null && this.guns.blocked <= 0;
    if (!can) return void (this.left = 0);
    if (this.left === 0 && this.wait <= 0 && wish.fire && (!rules.once || this.pressed)) {
      this.pressed = false;
      if (this.rounds[this.kind] > 0) this.left = rules.burst;
      else {
        this.wait = 0.4;
        this.onHandle?.('empty', this.kind);
      }
    }
    while (this.left > 0 && this.wait <= 0) this.shoot(eye, muzzle);
    if (this.left === 0 && !wish.fire) this.wait = Math.max(this.wait, 0);
  }

  /** So many notches make the next one, or the one before. */
  private wheels(notches: number) {
    if (!notches) return 0;
    if (this.turned > 0) return 0;
    this.wheel = Math.sign(notches) === Math.sign(this.wheel) ? this.wheel + notches : notches;
    if (Math.abs(this.wheel) < WHEEL.notches) return 0;
    const way = Math.sign(this.wheel);
    this.wheel = 0;
    this.turned = WHEEL.waits;
    return way;
  }

  private shoot(eye: Readonly<THREE.Vector3>, muzzle: Readonly<THREE.Vector3> | null) {
    const { rules, way, thrown, v } = this;
    const { kick } = rules;
    this.left--;
    this.wait += this.left > 0 ? 1 / rules.rate : 1 / rules.rate + rules.rests;
    if (--this.rounds[this.kind] <= 0) this.left = 0;
    this.shots++;
    this.since = 0;
    this.heat = Math.min(1, this.heat + rules.heats);
    // as many go near the middle as far from it
    const [r, a] = [this.stray * Math.sqrt(-0.55 * Math.log(1 - 0.92 * Math.random())), 2 * Math.PI * Math.random()];
    const from = this.from.copy(muzzle ?? eye);
    way.subVectors(this.at, from).normalize();
    v.set(0, 1, 0).cross(way).normalize();
    this.w.crossVectors(way, v);
    way.addScaledVector(v, r * Math.cos(a)).addScaledVector(this.w, r * Math.sin(a)).normalize();
    this.more = Math.min(this.more + 1, 9);
    this.fire(0, this.kind, from, way, eye);
    this.onNoise?.(rules.loud);
    const up = kick.up * (0.8 + 0.4 * Math.random()) * (1 - 0.25 * this.aim);
    thrown.tilt += up;
    thrown.turn += kick.side * (2 * Math.random() - 1);
    this.owes += up * kick.returns;
    if (rules.glass) this.onHandle?.('cycle', this.kind);
  }

  private fire(who: number, kind: ArmKind, from: Readonly<THREE.Vector3>, way: Readonly<THREE.Vector3>, eye?: Readonly<THREE.Vector3>) {
    // it leaves whether or not anyone is there to hear it
    const heard = this.guns.loose(who, kind, from, way, eye);
    this.onShot?.(kind, heard);
  }

  /** What is there, that way; whoever goes across is shot at where they will be. */
  private point(eye: Readonly<THREE.Vector3>, gaze: Readonly<THREE.Vector3>, thumbs: boolean) {
    const { at, sight, rules, v, w } = this;
    const far = Math.max(this.guns.sees(eye, gaze, rules.far), LEAST);
    at.copy(eye).addScaledVector(gaze, far);
    sight.on = 0;
    sight.friend = false;
    let least = 1;
    for (const t of this.targets()) {
      const middle = t.waist ?? v.setFromMatrixPosition(t.craft.matrixWorld);
      const here = middle.distanceTo(eye);
      if (here > Math.min(rules.far, far + 4) || here < 0.3) continue;
      // from their middle to where the gaze goes by
      const along = w.subVectors(middle, eye).dot(gaze);
      w.negate().addScaledVector(gaze, along);
      const [wide, tall] = t.waist ? [SHAPE.wide, SHAPE.high] : [SHAPE.craft, SHAPE.craft];
      const off = Math.hypot(Math.max(Math.hypot(w.x, w.z) - wide, 0), Math.max(Math.abs(w.y) - tall, 0)) / (here * (thumbs ? HELPS.thumbs : HELPS.mouse));
      if (off >= least) continue;
      least = off;
      sight.on = t.id;
      sight.friend = t.friend;
      at.copy(eye).addScaledVector(gaze, here);
      if (t.friend) continue; // nobody is helped to hit their own
      if (thumbs) at.lerp(this.from.copy(middle).setY(middle.y + (t.waist ? 0.25 : 0)), HELPS.draws);
      at.addScaledVector(t.waist ? t.walks : t.going, here / rules.fast);
    }
  }

  /** Someone else shoots, that way, so many times more. */
  volley(id: number, kind: ArmKind, count: number, way: Readonly<THREE.Vector3>) {
    const v = this.volleys.get(id) ?? { kind, left: 0, wait: 0, way: new THREE.Vector3() };
    v.kind = kind;
    v.left = Math.min(v.left + count, LATE);
    v.way.copy(way);
    this.volleys.set(id, v);
  }

  /** What the others shot, a moment further. */
  advance(dt: number) {
    for (const [id, v] of this.volleys) {
      v.wait -= dt;
      if (v.left <= 0) {
        if (v.wait <= 0) this.volleys.delete(id);
        continue;
      }
      while (v.left > 0 && v.wait <= 0) {
        v.left--;
        v.wait = Math.max(v.wait, -dt) + 0.85 / RULES[v.kind].rate;
        if (this.muzzle?.(id, this.from)) this.fire(id, v.kind, this.from, this.v.copy(v.way));
      }
    }
  }
}
