import * as THREE from 'three';
import type { Pit } from '../spice/Pit';

/** Where the hand may go, metres to the right and ahead of the place in front of one's feet; that place, metres ahead of them. */
const ROOM = { right: [-0.36, 0.24], ahead: [-0.17, 0.19], middle: 0.5 } as const;
/** Metres the hand goes for a radian the gaze would have turned; how fast it goes at most, metres per second; how soon it is there, per second. */
const HANDY = { mouse: 0.5, fastest: 2.4, catches: 24 } as const;
/** How it is held: metres over the sand, where only the tips of its fingers are in it as it digs; 0: its palm down, 1: up; how closed it is, 0..1; how much its fingers point down, radians. */
const HELD = {
  hovers: { high: 0.08, roll: 0.06, curl: 0.3, tip: 0.42 },
  digs: { high: 0.034, roll: 0, curl: 0.3, tip: 0.34 },
  lifts: { high: 0.2, roll: 1, curl: 0.85, tip: -0.18 },
  pours: { high: 0.3, roll: 0.62, curl: 0.8, tip: 0.2 },
} as const;
/** How soon it is held like that, per second. */
const SOON = { hovers: 9, digs: 15, lifts: 8, pours: 8 } as const;
/** How deep the fingers go, metres; how soon, per second; as they close on it they take so much of that sand, as they move so much. */
const DEEP = 0.034;
const PRESSES = 11;
const KEEPS = { still: 0.3, moving: 0.45 } as const;
/** A hand nobody must hear: how fast it still goes, how much it still takes, how much longer it is about it, shares of what it does otherwise. */
const GENTLY = { fast: 0.12, keeps: 0.55, longer: 1.5 } as const;
/** What a hand holds, cubic metres. */
const HANDFUL = 1.15e-4;
/** Seconds: one looks at what one has, then puts it away; from when to when, in that time, it runs into the pouch. */
const LAST = { lifts: 0.62, pours: 0.5, runs: [0.16, 0.44] } as const;
/** The pouch at one's hip, metres to the right and ahead of the middle. */
const POUCH = [-0.24, -0.56] as const;
/** Slower than this, metres per second, the hand is still; how fast it goes to be heard as loud as can be. */
const STILL = 0.03;
const LOUD = 0.55;

const { clamp } = THREE.MathUtils;
const ease = (dt: number, speed: number) => 1 - Math.exp(-dt * speed);

/** A hand that goes into the sand, takes some of it, and puts it away. Lengths in metres; draws nothing. */
export class Scoop {
  deed: keyof typeof HELD = 'hovers';
  /** where the palm is: to the right of the middle, ahead of it, over the sand as it is now */
  readonly at = new THREE.Vector2();
  high = 0.3;
  roll = 0;
  curl = 0.3;
  tip = 0.3;
  /** 0..1: how full it is; grams of spice in it; how much of what it holds is spice */
  full = 0;
  cup = 0;
  /** 0..1: how loud it is; how much runs out of it */
  loud = 0;
  spills = 0;
  /** nobody must hear it */
  soft = false;
  private readonly wants = new THREE.Vector2();
  private readonly speed = new THREE.Vector2();
  private press = 0;
  private t = 0;
  private lies = false;

  begin() {
    this.wants.set(-0.08, -0.02);
    this.at.set(-0.26, -0.3);
    Object.assign(this, { deed: 'hovers', high: 0.32, roll: 0.1, curl: 0.3, tip: 0.3, full: 0, cup: 0, loud: 0, spills: 0, press: 0, t: 0, lies: false });
    this.speed.set(0, 0);
  }

  /** Metres ahead of one's feet: the place one digs in. */
  static readonly middle = ROOM.middle;

  /** One lets go of everything: what was in the hand, grams. */
  end() {
    const { cup } = this;
    this.cup = this.full = this.loud = this.spills = 0;
    this.deed = 'hovers';
    return cup;
  }

  /**
   * A moment further. `turn`, `tilt`: what the gaze would have turned, radians; `point`: or the place one shows; `digs`: the
   * hand is to go in. `way`: which way one looks, radians, from the place `middle`; `take`: how much of it is really ours.
   * What went into the pouch, grams.
   */
  step(dt: number, ask: { turn: number; tilt: number; point: THREE.Vector2 | null; digs: boolean }, pit: Pit, middle: Readonly<THREE.Vector3>, way: number, rich: number, take: (grams: number) => number) {
    const { wants, at, speed, soft } = this;
    const longer = soft ? GENTLY.longer : 1;
    const fastest = HANDY.fastest * (soft && this.deed === 'digs' ? GENTLY.fast : 1);
    this.t += dt;
    if (ask.point) wants.copy(ask.point);
    else wants.set(wants.x + HANDY.mouse * ask.turn, wants.y + HANDY.mouse * 1.2 * ask.tilt);
    wants.set(clamp(wants.x, ...ROOM.right), clamp(wants.y, ...ROOM.ahead));
    if (ask.point && !this.lies && this.deed === 'hovers') at.lerp(wants, 0.5); // a finger lands there
    this.lies = ask.point !== null;

    let poured = 0;
    if (ask.digs && this.deed !== 'digs') {
      poured += this.pour(this.cup); // no time to look at it
      this.full = 0;
      this.go('digs');
    } else if (!ask.digs && this.deed === 'digs') this.go(this.full > 0.04 ? 'lifts' : 'hovers');
    else if (this.deed === 'lifts' && this.t > LAST.lifts * longer) this.go('pours');
    else if (this.deed === 'pours' && this.t > LAST.pours * longer) {
      poured += this.pour(this.cup);
      this.full = 0;
      this.go('hovers');
    }

    // ---- where it is
    if (this.deed === 'pours') GOAL.set(...POUCH);
    else GOAL.copy(wants).lerp(HOME, this.deed === 'lifts' ? 0.42 : 0);
    const [x0, y0] = [at.x, at.y];
    GOAL.sub(at).multiplyScalar(ease(dt, this.deed === 'pours' || this.deed === 'lifts' ? 9 : HANDY.catches));
    if (GOAL.length() > fastest * dt) GOAL.setLength(fastest * dt);
    at.add(GOAL);
    if (dt > 0) speed.lerp(GOAL.divideScalar(dt), ease(dt, 18));
    const held = HELD[this.deed];
    const k = ease(dt, SOON[this.deed]);
    this.roll += (held.roll - this.roll) * k;
    this.tip += (held.tip - this.tip) * k;
    this.high += (held.high - this.high) * k;
    this.curl += (held.curl + (this.deed === 'digs' ? 0.55 * this.full : 0) - this.curl) * k;

    // ---- what it does to the sand
    const v = speed.length();
    const in_ = this.deed === 'digs' && at.distanceTo(wants) < 0.09 && this.high < HELD.digs.high + 0.02;
    if (in_ && !this.press) pit.enter(...this.place(at.x, at.y, middle, way));
    this.press = in_ ? this.press + (1 - this.press) * ease(dt, PRESSES) : 0;
    if (in_) {
      const from = this.place(x0, y0, middle, way);
      const to = this.place(at.x, at.y, middle, way);
      const moves = v > STILL;
      const got = pit.dig(...from, ...to, way, DEEP * this.press, (moves ? KEEPS.moving : KEEPS.still) * (soft ? GENTLY.keeps : 1) * (1 - this.full), rich);
      this.full = Math.min(this.full + got.sand / HANDFUL, 1);
      this.cup += take(got.spice);
    }
    this.loud = in_ ? Math.min(0.35 * (1 - this.press) + this.press * Math.min(v / LOUD, 1), 1) : 0;
    this.spills = this.deed === 'lifts' ? this.full * Math.exp(-2.2 * this.t) : this.deed === 'pours' ? 0.2 * this.full : 0;
    if (this.deed === 'lifts' && this.t < 0.25) pit.pile(...this.place(at.x, at.y, middle, way), 0.35 * this.full * dt);

    // ---- into the pouch, little by little
    if (this.deed === 'pours') {
      const [a, b] = LAST.runs;
      const share = clamp(dt / Math.max(b - this.t, dt), 0, 1);
      if (this.t > a) {
        poured += this.pour(this.cup * share);
        this.full *= 1 - share;
      }
    }
    return poured;
  }

  private go(deed: Scoop['deed']) {
    this.deed = deed;
    this.t = 0;
  }

  private pour(grams: number) {
    this.cup -= grams;
    return grams;
  }

  /** So far to the right and ahead of the middle: metres east and south. */
  place(right: number, ahead: number, middle: Readonly<THREE.Vector3>, way: number): [number, number] {
    const [sin, cos] = [Math.sin(way), Math.cos(way)];
    return [middle.x + right * cos + ahead * sin, middle.z + right * sin - ahead * cos];
  }
}

const GOAL = new THREE.Vector2();
/** Where one looks at what one has. */
const HOME = new THREE.Vector2(-0.04, -0.06);
