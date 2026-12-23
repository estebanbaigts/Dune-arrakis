// Skeleton of the ornithopter: the same joints, linkages and angles as in
// Blender (production/blender/scripts/lib/rig.py). Axes of the craft: x to its
// left, y up, z forward, metres, origin at its centre of gravity. Everything is
// computed as a left side: the right one is a mirror image, made while drawing.

import type { Step } from './Reach';

type Vec = readonly [number, number, number];

export const PAIRS = ['fore', 'mid', 'hind'] as const;
export type Pair = (typeof PAIRS)[number];

interface Leg {
  turret: Vec;
  pin: Vec;
  angles: number[];
  folded: number;
  lengths: number[];
  along: Vec;
  joints: Vec[];
  ram_foot: Vec;
  horn_pin: Vec;
  fold: [number, number, number, number];
}
interface Wing {
  hinge: Vec;
  sweep: number;
  rise: number;
  phase: number;
  length: number;
  parked: [number, number];
}
export interface Gait {
  beats: number;
  frames: number;
  down: number;
  up: number;
  bend: number;
  whip: number;
  twist: number;
  nose: number;
  tail: number;
}
export interface RigFile {
  bones: { name: string; parent: string; head: Vec }[];
  wings: Record<Pair, Wing>;
  legs: Record<Pair, Leg>;
  modes: Record<'Hover' | 'Cruise' | 'Climb', Gait>;
  shaft: [number, number];
  crank: number;
  arm: number;
  rod: number;
  close: number;
  tuck: [number, number, number];
  ground: number;
  tail: number;
  flicker: { L: number[]; R: number[] };
}

/** One pair of wings, degrees: crank, sweep, turn about the spar, lag of the tip, twist; leaves open 0..1. */
export interface Blade {
  turn: number;
  sweep: number;
  pitch: number;
  bend: number;
  twist: number;
  open: number;
}
export type Blades = [Blade, Blade, Blade];

export interface Pose {
  blades: Blades;
  /** the wings of the right side, when they do not do the same */
  right?: Blades;
  /** 0 standing .. 1 folded, pair after pair */
  legs: [number, number, number];
  /** what each leg adds to stand where it is, the left ones then the right ones; none: as they were modelled */
  steps?: readonly Step[];
  /** degrees over the whole tail */
  tailPitch: number;
  tailYaw: number;
}

const DEG = Math.PI / 180;
const WINGS_AT = 9;
const WING_BONES = 8;
export const LEGS_AT = 33;
export const LEG_BONES = 10;
/** Bones of the hull, the tail and the left side. */
export const BONES = 63;

const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const ease = (p: number, a: number, b: number) => {
  const t = clamp((p - a) / (b - a));
  return t * t * t * (t * (6 * t - 15) + 10);
};
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Rows of a turn of `deg` about a unit axis. */
function turn(k: Vec, deg: number): number[] {
  const [c, s] = [Math.cos(deg * DEG), Math.sin(deg * DEG)];
  const [x, y, z] = k;
  const t = 1 - c;
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c];
}
function after(a: number[], b: number[]): number[] {
  const o = new Array<number>(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[3 * i + j] = a[3 * i] * b[j] + a[3 * i + 1] * b[3 + j] + a[3 * i + 2] * b[6 + j];
  return o;
}
const turned = (m: number[], v: Vec): Vec => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];

/** Axes named as in Blender: X to the left, Y backwards, Z up. */
const X: Vec = [1, 0, 0];
const Y: Vec = [0, 0, -1];
const Z: Vec = [0, 1, 0];
const NONE: Vec = [0, 0, 0];
const LEVEL: Step = { hip: 0, thigh: 0, shin: 0, foot: 0 };

export class Rig {
  readonly parents: number[];
  readonly heads: Vec[];
  /** speed and pull of the wing along a beat, -1..1, degree by degree */
  readonly speed: number[];
  readonly pull: number[];
  private readonly turns: number[][] = [];
  private readonly places: Vec[] = [];

  constructor(readonly file: RigFile) {
    const names = file.bones.map((b) => b.name);
    this.parents = file.bones.slice(0, BONES).map((b) => names.indexOf(b.parent));
    this.heads = file.bones.slice(0, BONES).map((b) => b.head);
    if (names[WINGS_AT] !== 'crank_fore_L' || names[LEGS_AT] !== 'coxa_fore_L' || names[BONES] !== 'crank_fore_R') throw new Error('unknown skeleton');
    const rise = Array.from({ length: 360 }, (_, t) => this.flap(t));
    const slope = (a: number[]) => {
      const d = a.map((_, i) => (a[(i + 1) % 360] - a[(i + 359) % 360]) / 2);
      const most = Math.max(...d.map(Math.abs));
      return { d, normal: d.map((v) => v / most) };
    };
    const v = slope(rise);
    this.speed = v.normal;
    this.pull = slope(v.d).normal;
  }

  /** Rise of a wing, degrees, when its crank stands at `t` degrees. */
  flap(t: number) {
    const { arm, crank, rod, shaft } = this.file;
    const a = t * DEG;
    const dx = -shaft[0] - crank * Math.cos(a);
    const dz = -shaft[1] - crank * Math.sin(a);
    const d2 = dx * dx + dz * dz;
    return (Math.atan2(dz, dx) - Math.acos((d2 + arm * arm - rod * rod) / (2 * arm * Math.sqrt(d2)))) / DEG;
  }

  /** Crank angle that gives this rise, on the way up. */
  turnFor(rise: number) {
    let low = 0;
    for (let t = 0; t < 360; t += 0.5) if (this.flap(t) < this.flap(low)) low = t;
    let t = low;
    while (t < low + 360 && this.flap(t + 0.5) < rise && this.flap(t + 0.5) >= this.flap(t)) t += 0.5;
    const [a, b] = [this.flap(t), this.flap(t + 0.5)];
    return (t + (b > a ? 0.5 * clamp((rise - a) / (b - a)) : 0)) % 360;
  }

  private set(i: number, rotation: number[], slide: Vec = NONE) {
    const p = this.parents[i];
    if (p < 0) {
      this.turns[i] = rotation;
      this.places[i] = this.heads[i];
      return;
    }
    this.turns[i] = after(this.turns[p], rotation);
    this.places[i] = add(turned(this.turns[p], add(sub(this.heads[i], this.heads[p]), slide)), this.places[p]);
  }

  private wing(at: number, b: Blade) {
    const { arm, crank, shaft } = this.file;
    const rise = this.flap(b.turn);
    const [th, tr] = [rise * DEG, b.turn * DEG];
    const dx = -arm * Math.cos(th) - (shaft[0] + crank * Math.cos(tr));
    const dz = -arm * Math.sin(th) - (shaft[1] + crank * Math.sin(tr));
    const rod = Math.atan2(dz, dx) / DEG;
    this.set(at, turn(Y, -b.turn));
    this.set(at + 1, turn(Y, b.turn - rod));
    this.set(at + 2, turn(Y, -rise));
    this.set(at + 3, turn(Z, -b.sweep));
    this.set(at + 4, turn(X, b.pitch));
    this.set(at + 5, after(turn(Y, -b.bend * 0.25), turn(X, b.twist * 0.15)));
    this.set(at + 6, after(turn(Y, -b.bend * 0.4), turn(X, b.twist * 0.35)));
    this.set(at + 7, after(turn(Y, -b.bend * 0.35), turn(X, b.twist * 0.5)));
  }

  /** The shin slides in first, the hip turns while the shin closes into the thigh, the toes shut over it last. */
  private leg(at: number, l: Leg, p: number, s = LEVEL) {
    const { close, tuck } = this.file;
    const g = (i: number) => l.angles[i] - l.angles[i - 1];
    const [hip, lift, lift0, lift1] = l.fold;
    const hang = 0.5 * (ease(p, 0.02, 0.22) - ease(p, 0.3, 0.62)); // off the ground the foot droops for a moment
    const k = l.pin;
    const tibia = (-close - g(1)) * ease(p, 0.2, 0.92) + s.shin;
    const slide = (l.folded - l.lengths[1]) * ease(p, 0, 0.48);
    this.set(at, turn(l.turret, hip * ease(p, 0.12, 0.86) + s.hip));
    this.set(at + 1, turn(k, lift * ease(p, lift0, lift1) + s.thigh));
    this.set(at + 2, turn(k, tibia));
    this.set(at + 3, turn(k, 0), [l.along[0] * slide, l.along[1] * slide, l.along[2] * slide]);
    this.set(at + 4, turn(k, (tuck[0] - g(2)) * ease(p, 0.34, 0.97) - 34 * hang + s.foot));
    this.set(at + 5, turn(k, (tuck[1] - g(3)) * ease(p, 0.1, 0.62) - 22 * hang));
    this.set(at + 6, turn(k, (tuck[2] - g(4)) * ease(p, 0.1, 0.62) - 16 * hang));
    this.set(at + 7, turn(k, -14 * ease(p, 0.6, 0.97) - 20 * hang));
    const knee = l.joints[1];
    const d0 = sub(l.horn_pin, l.ram_foot);
    const d1 = sub(add(knee, turned(turn(k, tibia), sub(l.horn_pin, knee))), l.ram_foot);
    const aim = Math.atan2(dot(k, cross(d0, d1)), dot(d0, d1)) / DEG;
    this.set(at + 8, turn(k, aim));
    this.set(at + 9, turn(k, aim - tibia));
  }

  /** Writes the bones `from`..`to` for the shaders: three rows of four numbers each. */
  private write(out: Float32Array, at: number, from: number, to: number) {
    for (let i = from; i < to; i++) {
      const r = this.turns[i];
      const t = sub(this.places[i], turned(r, this.heads[i]));
      const o = at + 12 * i;
      for (let k = 0; k < 3; k++) {
        out[o + 4 * k] = r[3 * k];
        out[o + 4 * k + 1] = r[3 * k + 1];
        out[o + 4 * k + 2] = r[3 * k + 2];
        out[o + 4 * k + 3] = t[k];
      }
    }
  }

  /** Whole skeleton, the hull staying where it is. `out`: 12 numbers per bone. */
  pose(p: Pose, out: Float32Array, at = 0) {
    const still = turn(X, 0);
    this.set(0, still);
    this.set(1, still);
    for (let i = 0; i < 7; i++) this.set(2 + i, after(turn(Z, p.tailYaw / 7), turn(X, p.tailPitch / 7)));
    p.blades.forEach((b, i) => this.wing(WINGS_AT + WING_BONES * i, b));
    this.stand(p.legs, p.steps);
    this.write(out, at, 0, BONES);
  }

  private stand(legs: Pose['legs'], steps?: readonly Step[]) {
    PAIRS.forEach((l, i) => this.leg(LEGS_AT + LEG_BONES * i, this.file.legs[l], legs[i], steps?.[i]));
  }

  /** The other side, which has wings and legs of its own: everything but the hull and the tail. */
  other(p: Pose, out: Float32Array, at: number) {
    this.beat(p.right ?? p.blades, out, at);
    this.stand(p.legs, p.steps?.slice(PAIRS.length));
    this.write(out, at, LEGS_AT, BONES);
  }

  /** The wings alone, at another moment of the same picture. */
  beat(blades: Blades, out: Float32Array, at: number) {
    const still = turn(X, 0);
    this.set(0, still);
    this.set(1, still);
    blades.forEach((b, i) => this.wing(WINGS_AT + WING_BONES * i, b));
    this.write(out, at, WINGS_AT, LEGS_AT);
  }

  /** Where a point fixed to a bone is now, in the axes of the craft. */
  carry(bone: number, p: Vec): Vec {
    return add(turned(this.turns[bone], sub(p, this.heads[bone])), this.places[bone]);
  }
}
