import * as THREE from 'three';
import type { Land } from '../world/Land';
import { Vessel, type Make, type Mouth, type Scale, type Shadow } from './Vessel';

const { damp, lerp, smoothstep } = THREE.MathUtils;
type Three = readonly [number, number, number];

/** What Blender measured on it: metres and radians, x to its left, y up, z ahead, from the middle of its body. */
export interface RayTold {
  size: { wide: number; long: number; low: number; top: number; belly: number };
  lift: number;
  root: number;
  tip: number;
  ribs: { at: Three; rise: number; slope: number; wave: number; swell: number }[];
  ripple: { along: number; back: number };
  tail: { joints: number[]; long: number; base: number };
  fan: { axis: Three; radius: number };
  jet: { way: Three; wide: number; high: number };
  guns: { way: Three };
}

/** The ball that holds it with its tail out, and the rest of its measures. */
const SCALE: Scale = {
  heart: [0, 0.3, -2.6], reach: 7.2, near: 45, far: 60, low: 1.6, map: [1024, 512], keep: 0.03,
  hulls: [[0, 0.1, 1.6, 1.15], [0, 0.1, -0.7, 1.3], [2.4, 0.3, 0, 1], [-2.4, 0.3, 0, 1], [0, 0.35, -4.2, 0.55], [0, 0.5, -7, 0.4]],
};
/** How it holds itself: how high its wings, how strong the ripple that runs along them (metres), how often (per second), how the tail rises. */
const HOLD = {
  rest: { lift: 0.34, wave: 0, pace: 0, tail: 0.02 },
  hover: { lift: 0.8, wave: 0.05, pace: 0.55, tail: 0.16 },
  flight: { lift: 1, wave: 0.085, pace: 0.85, tail: 0.1 },
  skim: { lift: 1.3, wave: 0.06, pace: 1.1, tail: 0.22 },
};
export type Hold = keyof typeof HOLD;
/** Its sting, from when the tail begins to rise: seconds. */
const STRIKE = { up: 0.5, wait: 0.62, whip: 0.76, spark: 0.42, back: 1.9 };
export const STINGS = STRIKE.whip;
/** Places of its belly that touch first, to its left and ahead: metres. */
const BELLY = [[0, 0], [0.7, 1.2], [-0.7, 1.2], [0.7, -1.4], [-0.7, -1.4], [0, 2.2], [0, -2.4]] as const;
const UNDER = [[0, 2.5], [0, 1], [0, -1], [0, -2.6], [0.8, 0], [-0.8, 0], [1, 3.9], [-1, 3.9]] as const;
/** Its fire, against the mouths of its jets; how bright. */
const FIRE = { wide: 0.86, high: 0.8, long: 9, shines: 30 };

/** How high what it lies on is there: the sand, or the deck of the Enclume. */
export type Under = (x: number, z: number) => number;

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const V = Array.from({ length: 4 }, () => new THREE.Vector3());
const Q = Array.from({ length: 6 }, () => new THREE.Quaternion());

/** The ray: a wing of thin metal along which a ripple runs, two fans, two jets, a tail that stings. */
export class Ray extends Vessel {
  readonly told: RayTold;
  /** how it is held and driven: 1 to its left, -1 to its right; 1 up, -1 down; turns of its fans per second */
  lean = 0;
  climb = 0;
  fan = 0;
  /** 0..1: the sting is letting go */
  spark = 0;
  private readonly now = { ...HOLD.rest, lean: 0, phase: 0, turn: 0, sway: 0, rush: 0, strike: -1 };
  private readonly hold = { name: 'rest' as Hold, from: { ...HOLD.rest }, k: 1, long: 1 };

  constructor(make: Make<RayTold>, uniforms: Record<string, THREE.IUniform>, hull: Shadow | null, land: Land, box: THREE.BoxGeometry) {
    super(make, SCALE, uniforms, hull, land, box);
    this.told = make.told;
    const { jet } = make.told;
    const mouths = (['L', 'R'] as const).map((s): Mouth => {
      const side = s === 'L' ? 1 : -1;
      return { at: this.rest[`jet_${s}`].clone(), way: new THREE.Vector3(jet.way[0] * side, jet.way[1], jet.way[2]).normalize(), wide: jet.wide * FIRE.wide, high: jet.high * FIRE.high, long: jet.wide * FIRE.long, power: 'jets' };
    });
    this.light(mouths, uniforms, FIRE.shines);
    this.pose(0, 0);
  }

  wings(name: Hold, seconds = 0.9) {
    const { hold: h, now } = this;
    if (h.name === name) return;
    const { lift, wave, pace, tail } = now;
    Object.assign(h, { name, from: { lift, wave, pace, tail }, k: seconds > 0 ? 0 : 1, long: Math.max(seconds, 1e-3) });
  }
  get held() {
    return this.hold.name;
  }

  /** The tail rises over its back and strikes; false: it is at it already. */
  strike() {
    if (this.now.strike >= 0) return false;
    this.now.strike = 0;
    return true;
  }
  get striking() {
    return this.now.strike;
  }

  /** Its bones, `dt` seconds later, once `group` is placed. `ground`: how high the sand is under it. */
  pose(dt: number, ground: number) {
    const { now, told, bones, hold } = this;
    // ---- from one way to hold its wings to the next
    const to = HOLD[hold.name];
    hold.k = Math.min(hold.k + dt / hold.long, 1);
    const e = smoothstep(hold.k, 0, 1);
    for (const n of ['lift', 'wave', 'pace', 'tail'] as const) now[n] = lerp(hold.from[n], to[n], e);
    now.lean = damp(now.lean, this.lean, 4.5, dt);
    now.phase = (now.phase + dt * now.pace * 2 * Math.PI) % (2 * Math.PI);
    this.wing('L', 1);
    this.wing('R', -1);
    now.turn = (now.turn + this.fan * dt * 2 * Math.PI) % (2 * Math.PI);
    for (const [s, k] of [['L', 1], ['R', -1]] as const) {
      const a = told.fan.axis;
      bones[`fan_${s}`].quaternion.setFromAxisAngle(V[0].set(a[0] * k, a[1], a[2]), now.turn * k);
      bones[`inlet_${s}`].quaternion.setFromAxisAngle(Z, now.turn * 0.7 * k);
    }
    this.tail(dt);
    const moves = dt > 0 && (hold.k < 1 || now.wave > 0 || this.fan > 0.01 || now.strike >= 0 || Math.abs(now.lean - this.lean) > 1e-3 || Math.abs(now.rush) > 1e-3);
    this.stand(ground, moves);
    this.blow(dt);
  }

  /** Each rib where the ripple takes it, outwards and to the back; the wing keeps its length. */
  private wing(s: 'L' | 'R', side: 1 | -1) {
    const { now, told, bones } = this;
    const { back } = told.ripple;
    const lift = now.lift - side * now.lean * 0.42 + Math.abs(now.lean) * 0.1;
    const wave = now.wave * (1 + 0.8 * Math.abs(now.lean));
    let [x, y, x0, y0] = [told.root, 0, told.root, 0];
    told.ribs.forEach((r, i) => {
      const [rx, ry, rz] = r.at;
      const a = now.phase - 1.2 * rx + back * rz + (side < 0 ? 0.35 : 0);
      const h = lift * r.rise + wave * r.wave * Math.sin(a);
      const dy = h - y;
      const flat = rx - x0;
      const long = Math.hypot(flat, ry - y0);
      x += i ? Math.sqrt(Math.max(long * long - dy * dy, 0)) : flat;
      y = h;
      [x0, y0] = [rx, ry];
      const slope = lift * r.slope + wave * (r.swell * Math.sin(a) - 1.2 * r.wave * Math.cos(a));
      const pitch = wave * r.wave * back * Math.cos(a);
      const b = bones[`rib${i}_${s}`];
      b.position.set(side * x, y, rz);
      b.quaternion.setFromAxisAngle(Z, side * (Math.atan(slope) - Math.atan(told.lift * r.slope))).premultiply(Q[0].setFromAxisAngle(X, -Math.atan(pitch)));
    });
  }

  /** The tail trails behind what the body does, a little late; when it strikes it comes over the back. */
  private tail(dt: number) {
    const { now, told: { tail }, bones } = this;
    now.rush += ((0.55 * now.lean - now.sway) * 26 - now.rush * 5.2) * dt;
    now.sway += now.rush * dt;
    const rise = now.tail - 0.16 * this.climb;
    const curl = -now.lean * 0.5 + now.sway * 0.4;
    let arch = 0;
    this.spark = 0;
    if (now.strike >= 0) {
      const t = (now.strike += dt);
      const S = STRIKE;
      const back = smoothstep(t, S.whip + 0.35, S.back);
      arch = smoothstep(t, 0, S.up) * (1 - back) * (1 + 0.42 * smoothstep(t, S.wait, S.whip) * (1 - back));
      if (t > S.whip - 0.02 && t < S.whip + S.spark) this.spark = 1;
      if (t > S.back) now.strike = -1;
    }
    const wag = (0.05 * now.wave) / 0.085;
    let up = Q[1].identity();
    tail.joints.forEach((q0, i) => {
      const q = q0 + 0.5 / tail.joints.length;
      const yaw = 0.9 * now.sway * q + 0.8 * curl * q * q + wag * Math.sin(now.phase - 3.4 * q) * q;
      // the ripple of the wings goes on in it; when it arches, its middle bends most and its end points ahead
      const pitch = rise * (1.2 * q - 0.5 * Math.sin(Math.PI * q)) + wag * 0.8 * Math.sin(now.phase - 2.6 * q) * q + arch * 2.35 * smoothstep(q, 0, 0.92);
      const world = Q[2 + (i % 2)].setFromAxisAngle(Y, -yaw).multiply(Q[5].setFromAxisAngle(X, pitch));
      bones[`tail${i}`].quaternion.copy(up.invert().multiply(world));
      up = Q[1].copy(world);
    });
  }

  /** How it lies on its belly there, along the slope. `turn`: ahead is (sin, cos) of it. */
  lie(ground: Under, x: number, z: number, turn: number, to: { position: THREE.Vector3; quaternion: THREE.Quaternion }) {
    const e = 1.6;
    const up = V[1].set(ground(x - e, z) - ground(x + e, z), 2 * e, ground(x, z - e) - ground(x, z + e)).normalize();
    to.quaternion.setFromUnitVectors(Y, up).multiply(Q[4].setFromAxisAngle(Y, turn));
    // no part of the belly under the sand
    let high = -Infinity;
    for (const [a, b] of BELLY) {
      V[2].set(a, 0, b).applyQuaternion(to.quaternion);
      high = Math.max(high, ground(x + V[2].x, z + V[2].z) - V[2].y);
    }
    to.position.set(x, high - (this.told.size.belly + 0.05) * up.y, z);
    return to;
  }

  /** How much air there is between its belly and the sand, metres, once `group` is placed. */
  clear(ground: Under) {
    let least = Infinity;
    this.group.updateMatrixWorld();
    for (const [x, z] of UNDER) {
      const p = V[0].set(x, this.told.size.belly, z).applyMatrix4(this.group.matrixWorld);
      least = Math.min(least, p.y - ground(p.x, p.z));
    }
    return least;
  }

  /** Where one of its guns is, and which way it looks. */
  muzzle(s: 'L' | 'R', at: THREE.Vector3, way: THREE.Vector3) {
    const w = this.told.guns.way;
    this.mark(`muzzle_${s}`, at);
    return way.set(s === 'L' ? w[0] : -w[0], w[1], w[2]).transformDirection(this.group.matrixWorld);
  }

  /** How strong each of its fires should burn, a moment later. */
  fires(dt: number, to: { eye: number; jets: number; embers: number; fan: number }) {
    const { power } = this;
    power.eye = damp(power.eye, to.eye, 2.5, dt);
    power.embers = damp(power.embers, to.embers, 1.5, dt);
    power.jets = damp(power.jets, to.jets, 2.4, dt);
    this.fan = damp(this.fan, to.fan, 0.9, dt);
    if (this.fan < 0.02 && !to.fan) this.fan = 0;
    const t = this.now.strike;
    power.sting = damp(power.sting, t >= 0 && t < 1.3 ? 1.4 : 0.12 * Math.min(to.eye, 1), 6, dt);
    power.lamps = power.embers;
  }

  /** It has slept there for long. */
  sleep() {
    Object.assign(this.power, { eye: 0, jets: 0, embers: 0.1, sting: 0, lamps: 0.1 });
    this.fan = this.lean = this.climb = 0;
    Object.assign(this.now, HOLD.rest, { lean: 0, sway: 0, rush: 0, strike: -1 });
    Object.assign(this.hold, { name: 'rest', from: { ...HOLD.rest }, k: 1 });
    this.reshade();
  }
}

