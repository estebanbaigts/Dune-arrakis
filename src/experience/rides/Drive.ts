import * as THREE from 'three';

/** The two machines of the sand: the Blade, on a skate and a wheel; the Gale, on four skates. */
export type Kind = 'lame' | 'rafale';
export const KINDS: readonly Kind[] = ['lame', 'rafale'];

type Three = [number, number, number];

/** One of the feet of a machine: where it is under it, metres ahead and to its left; how much of its weight it carries, 0..1; what turns with it; what it leaves in the sand. */
interface Footing {
  ahead: number;
  left: number;
  share: number;
  node: string;
  steers?: boolean;
  trail: { wide: number; deep: number; kind: 'skate' | 'wheel'; early: number };
}

/** What Blender says of a machine, in its file. */
export interface Rules {
  name: Kind;
  /** how deep it stands in the sand, metres; how far a foot goes up for the whole of the shape that bends, metres */
  sunk: number;
  give: number;
  feet: Record<string, Footing>;
  /** which part bends with which foot */
  follow: Record<string, string>;
  /** beats per second, how soon they die; how far a foot goes down and up, metres; how high it weighs, how hard it is to tip, metres */
  springs: { pace: number; damp: number; out: number; into: number; high: number; pitch: number; roll: number | null };
  rider: { who: string; seat: Three; grip: Three; peg: Three; lean: number; twist: number; look?: number };
  bars: { axis: Three; at: Three };
  wheel?: number;
  leans: boolean;
  /** how the bars turn with the way it goes */
  steer: [number, number];
  fan?: { axis: Three; gale: number };
  vanes?: { turn: number; rod: number };
}

/** A foot, now: where it is in the world, how far it goes up on its spring, how high it is over the sand, metres; how hard it presses it, 1 at rest; how steep the sand is under it, radians. */
export interface Foot extends Footing {
  name: string;
  x: number;
  y: number;
  z: number;
  give: number;
  over: number;
  press: number;
  slope: number;
  /** how fast the sand rises under it, metres per second */
  rises: number;
}

/** What the hands ask of it: 0..1, to its left 1 and to its right -1, 0..1; at a standstill the brake goes backwards; `halt`: it stops, whichever way it goes. */
export interface Ask {
  gas: number;
  steer: number;
  brake: number;
  halt?: boolean;
}
export const NOTHING: Readonly<Ask> = { gas: 0, steer: 0, brake: 0 };

/** What is told of one to those who only see it: where it is, east and south, metres; which way, radians; how fast, one over the radius of its turn; its gas, 0..1. */
export interface Course {
  at: [number, number];
  turn: number;
  v: number;
  bend: number;
  gas: number;
}

const G = 9.81;
/**
 * In the air it weighs that much more than it should, so that a leap stays short enough to be driven. How much the wind of
 * its speed holds it on the sand, m/s² for one (m/s)², fading so high above it, metres. How far past its springs the sand
 * stops it, metres. Seconds of one step of its springs.
 */
const FALL = 1.55;
const PRESS = { hard: 0.011, over: 0.7 } as const;
const DEEP = 0.12;
const STEP = 1 / 240;
/** Its best speed, how quickly it gets there and stops, m/s and m/s²; the hardest turn, m/s², and the tightest, metres; how far it leans and slides, radians. */
const DRIVES = {
  lame: { top: 36, pull: 13, stop: 17, hold: 10.5, tight: 5.5, lean: 0.66, slide: 0.1 },
  rafale: { top: 31, pull: 9.5, stop: 11, hold: 8.5, tight: 7, lean: 0, slide: 0.3 },
} as const;
/** Farther than that from where it was a moment ago, metres, it was put somewhere else. */
const LEAP = 12;
/** On its own, slower than that, metres per second, for so long, seconds, it is at rest: nothing of it moves any more. */
const RESTS = { pace: 0.05, after: 1.2 } as const;

const { clamp, damp } = THREE.MathUtils;

/**
 * How a machine of the sand goes, as Blender drove it (production/blender/exports/rides/rides.js, branch blender): each
 * skate and wheel has a spring, the Blade leans into its turns, the Gale rolls out of them and slides, and where the dune
 * falls away faster than they go they fly. Its axes: x to its left, y up, z ahead; `turn`: 0 looks towards +z, a quarter
 * turn towards +x.
 */
export class Drive {
  readonly feet: Foot[];
  /** by their names */
  readonly foot: Record<string, Foot>;
  x = 0;
  /** of its springs, as they hold it */
  y = 0;
  z = 0;
  /** metres per second along the way it looks; radians; one over the radius of the turn, to its left */
  v = 0;
  turn = 0;
  pitch = 0;
  roll = 0;
  bend = 0;
  bars = 0;
  /** how far it slides aside, radians */
  slide = 0;
  /** seconds since it left the sand, 0: on it; how hard it has just come down, metres per second, for one picture */
  flying = 0;
  landed = 0;
  /** 0..1: the gas, as the engine has it; how bright its embers are, how hard its turbine blows */
  gas = 0;
  fire = 0.25;
  gale = 0;
  /** how far whoever rides stands up, metres; how far its wheel and its turbine have turned, radians; seconds it has run */
  hips = 0;
  wheel = 0;
  fan = 0;
  time = 0;
  /** nothing of it moves */
  rests = false;
  /** its engine runs */
  runs = false;
  private want = 0;
  private vx = { up: 0, pitch: 0, roll: 0, hips: 0 };
  private still = 0;
  private readonly k;

  constructor(readonly rules: Rules, private readonly ground: (x: number, z: number) => number) {
    const { pace, damp: d, ...springs } = rules.springs;
    const w = 2 * Math.PI * pace;
    this.k = { ...springs, k: w * w, d: 2 * d * w, ...DRIVES[rules.name] };
    this.feet = Object.entries(rules.feet).map(([name, f]) => ({ ...f, name, x: 0, y: 0, z: 0, give: 0, over: 0, press: 1, slope: 0, rises: 0 }));
    this.foot = Object.fromEntries(this.feet.map((f) => [f.name, f]));
  }

  get top() {
    return this.k.top;
  }

  /** The way it looks, radians, 0 the north, a quarter turn the east; and the same, said that way. */
  get heading() {
    return Math.PI - this.turn;
  }

  /** It stands there, its engine off. */
  put(x: number, z: number, heading: number) {
    Object.assign(this, { x, z, turn: Math.PI - heading, v: 0, pitch: 0, roll: 0, bend: 0, bars: 0, flying: 0, landed: 0, slide: 0, hips: 0, gas: 0, gale: 0, want: 0, still: 0, rests: false, runs: false, fire: 0 });
    this.vx = { up: 0, pitch: 0, roll: 0, hips: 0 };
    for (const f of this.feet) this.feel(f, 0);
    this.y = this.feet.reduce((s, f) => s + f.y * f.share, 0);
    for (let i = 0; i < 480; i++) this.step(STEP, 0, 0); // it settles on its springs
  }

  /** One of its guns pushes it back, so hard. */
  kicks(by: number) {
    if (!this.flying) this.v -= 0.05 * by;
    this.vx.pitch += by * (this.flying ? 0.3 : 1);
    this.vx.hips += 0.1;
  }

  /** The sand has moved under it, or something moves it. */
  wake() {
    this.rests = false;
    this.still = 0;
  }

  /** The sand under a foot: a skate is long, it lies on what is under all of it. */
  private feel(f: Foot, dt: number) {
    const { ground } = this;
    const [s, c] = [Math.sin(this.turn), Math.cos(this.turn)];
    const long = f.trail.kind === 'skate' ? 0.42 : 0.22;
    f.x = this.x + f.ahead * s + f.left * c;
    f.z = this.z + f.ahead * c - f.left * s;
    const [ahead, behind] = [ground(f.x + long * s, f.z + long * c), ground(f.x - long * s, f.z - long * c)];
    const h = (2 * ground(f.x, f.z) + ahead + behind) / 4;
    f.rises = dt ? (h - f.y) / dt : 0;
    f.y = h;
    f.slope = Math.atan2(ahead - behind, 2 * long);
  }

  /** Its springs, for a moment: `push`, how hard it is pushed, `lean`, how far it wants to lean. */
  private step(dt: number, push: number, lean: number) {
    const { k: K, feet, vx } = this;
    let [sum, pitch, roll] = [0, 0, 0];
    for (const f of feet) {
      this.feel(f, dt);
      const c = f.y - (this.y + f.ahead * this.pitch - f.left * this.roll);
      const by = f.rises - (vx.up + f.ahead * vx.pitch - f.left * vx.roll);
      const hard = c < -K.out ? 0 : clamp(f.share * (G + K.k * c + K.d * by) + f.share * K.k * 5 * Math.max(c - K.into * 0.75, 0), 0, f.share * G * 9);
      f.give = clamp(c, -K.out, K.into);
      f.over = Math.max(-K.out - c, 0);
      f.press += (hard / (f.share * G) - f.press) * Math.min(dt * 60, 1);
      sum += hard;
      pitch += hard * f.ahead;
      roll += hard * f.left;
    }
    const rises = feet.reduce((q, f) => q + f.rises * f.share, 0);
    const flies = sum < 0.05 * G;
    if (flies) this.flying += dt;
    else if (this.flying) {
      if (this.flying > 0.12) {
        this.landed = Math.max(this.landed, rises - vx.up);
        this.v *= 1 - clamp((this.landed - 5) * 0.03, 0, 0.35);
      }
      this.flying = 0;
    }
    const over = Math.min(...feet.map((f) => f.over));
    vx.up += (sum - G * (flies ? FALL : 1) - PRESS.hard * this.v * this.v * Math.max(0, 1 - over / PRESS.over)) * dt;
    if (flies) {
      // in the air it is thrown towards the slope where it will come down
      const q = 0.35 * this.v;
      const [s, c] = [Math.sin(this.turn), Math.cos(this.turn)];
      const [x, z] = [this.x + q * s, this.z + q * c];
      const there = Math.atan2(this.ground(x + s, z + c) - this.ground(x - s, z - c), 2);
      vx.pitch += (7 * (there * 0.8 - this.pitch) - 3 * vx.pitch) * dt;
    } else vx.pitch += ((pitch + push * K.high * 0.55) / K.pitch) * dt;
    if (K.roll) vx.roll += ((-roll - this.v * this.v * this.bend * K.high * 0.8) / K.roll - (flies ? 0.6 * vx.roll : 0)) * dt;
    else vx.roll += (30 * (lean - this.roll) - 11 * vx.roll) * dt;
    this.y += vx.up * dt;
    // the sand itself stops it, once its springs are at their end
    const floor = feet.reduce((q, f) => q + f.y * f.share, 0) - K.into - DEEP;
    if (this.y < floor) {
      this.y = floor;
      vx.up = Math.max(vx.up, rises);
    }
    this.pitch = clamp(this.pitch + vx.pitch * dt, -1.1, 1.1);
    this.roll = clamp(this.roll + vx.roll * dt, -0.9, 0.9);
    // who rides stands up a little when the machine rises under them, and is pressed down when it lands
    vx.hips += (-95 * this.hips - 9 * vx.hips - 0.8 * clamp(sum - G, -G, 60)) * dt;
    this.hips = clamp(this.hips + vx.hips * dt, -0.035, 0.24);
  }

  /** A moment further. */
  update(dt: number, { gas, steer, brake, halt = false }: Readonly<Ask> = NOTHING) {
    this.landed = 0;
    if (this.rests && !gas && !brake && !this.runs) return;
    const { k: K, rules } = this;
    dt = Math.min(dt, 0.05);
    this.time += dt;
    this.gas = damp(this.gas, gas, 7, dt);
    this.want = damp(this.want, steer, rules.leans ? 5 : 4, dt);
    const n = Math.max(1, Math.ceil(dt / STEP - 1e-6));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      const flies = this.flying > 0;
      const fast = Math.abs(this.v);
      let push = 0;
      if (!flies) {
        push = this.gas * K.pull * (1 - (fast / K.top) ** 2);
        push -= G * Math.sin(this.pitch) * 0.55 + Math.sign(this.v) * Math.min(0.9 + 0.035 * fast + 0.004 * fast * fast * (1 - this.gas), fast / h);
        push -= brake * (this.v > 0.3 ? K.stop : this.v > -4 ? 5 : 0);
        if (halt) push -= Math.sign(this.v) * K.stop;
        push -= Math.sign(this.v) * Math.abs(this.v * this.v * this.bend) * 0.12; // a turn costs speed
        if (!gas && !brake && fast < 0.35) this.v = push = 0;
        // the harder it goes, the wider it has to turn
        const most = Math.min(1 / K.tight, K.hold / Math.max(fast * fast, 1));
        this.bend = damp(this.bend, this.want * most * clamp(fast / 2.5, 0, 1), 9, h);
      }
      this.v += push * h;
      this.turn += this.v * this.bend * h;
      const side = fast * fast * this.bend;
      const way = this.turn - this.slide * 0.6;
      this.slide = damp(this.slide, flies ? this.slide : K.slide * clamp(side / K.hold, -1, 1) * (0.5 + 0.5 * this.gas + brake), 3.5, h);
      const flat = Math.cos(this.pitch) * this.v * h;
      this.x += Math.sin(way) * flat;
      this.z += Math.cos(way) * flat;
      this.step(h, push, clamp(Math.atan(side / G), -K.lean, K.lean));
    }
    this.show(dt);
  }

  /** Somebody else drives it: it goes where they say, its springs are ours. */
  follow(dt: number, { at: [x, z], turn, v, bend, gas }: Readonly<Course>) {
    this.landed = 0;
    if (!this.runs || Math.hypot(x - this.x, z - this.z) > LEAP) this.put(x, z, Math.PI - turn);
    this.runs = true;
    this.rests = false;
    if (!dt) return;
    const { k: K } = this;
    this.time += dt;
    const n = Math.max(1, Math.ceil(Math.min(dt, 0.05) / STEP - 1e-6));
    const h = Math.min(dt, 0.05) / n;
    const push = clamp((v - this.v) / dt, -K.stop, K.pull);
    const [dx, dz, by] = [(x - this.x) / n, (z - this.z) / n, Math.atan2(Math.sin(turn - this.turn), Math.cos(turn - this.turn)) / n];
    [this.v, this.gas] = [v, gas];
    this.want = clamp(bend / Math.min(1 / K.tight, K.hold / Math.max(v * v, 1)), -1, 1);
    this.bend = bend;
    for (let i = 0; i < n; i++) {
      this.x += dx;
      this.z += dz;
      this.turn += by;
      this.step(h, push, clamp(Math.atan((v * v * bend) / G), -K.lean, K.lean));
    }
    // what a landing costs, they have already paid
    this.v = v;
    this.show(dt);
  }

  /** What one sees and hears of it goes on: its bars, its wheel, its turbine, its embers. */
  private show(dt: number) {
    const { k: K, rules } = this;
    const [by, much] = rules.steer;
    // at a standstill the bars turn too, under the hands
    const asks = this.want * 0.3 * (1 - clamp(Math.abs(this.v) / 2.5, 0, 1));
    this.bars = damp(this.bars, clamp(Math.atan(this.bend * by) * much + asks, -0.5, 0.5), 14, dt);
    if (rules.wheel) this.wheel += ((this.v + (this.flying ? 6 * this.gas : 5 * this.gas * Math.max(0, 1 - this.v / 14))) / rules.wheel) * dt;
    this.gale = damp(this.gale, this.runs ? 0.16 + 0.84 * Math.max(this.gas, 0.5 * clamp(this.v / K.top, 0, 1)) : 0, 1.6, dt);
    if (rules.fan) this.fan += rules.fan.gale * this.gale * dt;
    this.fire = damp(this.fire, this.runs ? 0.25 + 0.75 * this.gas : 0.06, 4, dt);
    this.still = !this.runs && this.v === 0 && !this.flying && Math.abs(this.vx.up) + Math.abs(this.vx.pitch) + Math.abs(this.vx.roll) < RESTS.pace ? this.still + dt : 0;
    this.rests = this.still > RESTS.after;
  }

  /** Something pushes it that way, metres; `ox`, `oz`, one metre long: what of its speed goes into it is lost, `ahead` metres before its middle it turns away. */
  push(ox: number, oz: number, by: number, ahead: number) {
    const [s, c] = [Math.sin(this.turn), Math.cos(this.turn)];
    this.x += ox * by;
    this.z += oz * by;
    const into = -Math.sign(this.v) * (ox * s + oz * c);
    if (into <= 0) return 0;
    const hard = into * Math.abs(this.v);
    this.v *= 1 - into * into;
    // along it, by the side it comes from
    this.turn += clamp(((ox * c - oz * s) * by) / Math.max(Math.abs(ahead), 0.6), -0.2, 0.2) * Math.sign(ahead);
    return hard;
  }
}
