import * as THREE from 'three';

// How the machine moves, joint by joint: lib/harvester_rig.py and
// lib/harvester_motion.py of the branch blender, as its example
// (exports/harvester/harvester.js) reads them. In the axes of Blender: x left,
// y back, z up; one unit is five metres.

type Point = [number, number, number];
export interface HarvesterRig {
  unit: number;
  bones: { name: string; parent: string; head: Point }[];
  leg_order: string[];
  legs: Record<string, Record<'king' | 'out' | 'pin' | 'hip' | 'knee' | 'ankle' | 'at', Point> & { lengths: [number, number]; rams: Record<string, [Point, Point]> }>;
  funnel: Point;
  snout: { line: Point[]; rings: Point[]; stay: number };
  stays: Record<'snout' | 'funnel', Point>;
  stay_top: Point;
  jaw: Point;
  jaw_ram: [Point, Point];
  wheels: Record<string, { axles: [number, number][]; radius: number }>;
  belt: { loop: [number, number][]; length: number; shoes: number; apart: number };
  chain: { path: Point[]; length: number; cutters: number; side: number };
  pace: { run: number; chain: number; crown: number; fan: number; jaw: number };
}

/** The sand under a pair of tracks: metres, degrees nose up, degrees to the side. */
export type Under = (leg: string, side: number) => [number, number, number];

/** How far every joint is from where it was modelled. */
interface Stand {
  /** left, back, up, then degrees: nose up, to the side, about itself */
  body: [number, number, number, number, number, number];
  funnel: Point;
  /** up, degrees nose up, degrees to the side, for each pair of tracks */
  units: Record<string, Point>;
  jaws: [number, number];
  down: number;
  crown: number;
  turrets: [number, number];
  run: number;
  fan: number;
}

export const TAU = 2 * Math.PI;
const RAD = Math.PI / 180;
export const SIDES = [['L', 1], ['R', -1]] as const;
const wave = (t: number, period: number, phase = 0) => Math.sin(TAU * (t / period + phase));
const clamp = THREE.MathUtils.clamp;
const ease = (k: number) => k * k * (3 - 2 * k);

/** Metres a pair of tracks climbs and comes down, that far along its way: the crust is firm in places and gives in others. */
const bump = (s: number, seed: number) =>
  0.125 * Math.sin(s / 2.9 + 2.1 * seed) + 0.085 * Math.sin(s / 1.37 + 4.7 * seed + 0.8) + 0.03 * Math.sin(s / 0.61 + 1.3 * seed) - 0.07;
const slope = (s: number, seed: number) => Math.atan((bump(s + 3.6, seed) - bump(s - 3.6, seed)) / 7.2) / RAD;

// matrices and points used again for every picture
const store = { m: [] as THREE.Matrix4[], v: [] as THREE.Vector3[], i: 0, j: 0 };
const mat = () => (store.m[store.i++] ??= new THREE.Matrix4());
const vec = (x = 0, y = 0, z = 0) => (store.v[store.j++] ??= new THREE.Vector3()).set(x, y, z);
const by = (a: THREE.Matrix4, b: THREE.Matrix4) => mat().multiplyMatrices(a, b);
const go = (m: THREE.Matrix4, p: THREE.Vector3) => vec().copy(p).applyMatrix4(m);
const less = (a: THREE.Vector3, b: THREE.Vector3) => vec().subVectors(a, b);
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const O = new THREE.Vector3();

/** A turn (radians) about an axis that goes through a point. */
function turn(axis: THREE.Vector3, angle: number, about = O) {
  const m = mat().makeRotationAxis(axis, angle);
  const p = go(m, about);
  return m.setPosition(about.x - p.x, about.y - p.y, about.z - p.z);
}
/** The smallest turn that brings one direction onto another. */
function lean(a: THREE.Vector3, b: THREE.Vector3) {
  const c = vec().crossVectors(a, b);
  const n = c.length();
  return n < 1e-9 ? mat().identity() : turn(c.divideScalar(n), Math.atan2(n, a.dot(b)));
}
/** A turn about the origin, then moved so that `from` lands on `to`. */
function carry(m: THREE.Matrix4, from: THREE.Vector3, to: THREE.Vector3) {
  const p = go(m, from);
  return m.setPosition(to.x - p.x, to.y - p.y, to.z - p.z);
}
/** The same movement on the other side of the machine. */
function mirrored(m: THREE.Matrix4) {
  const q = mat().copy(m);
  const e = q.elements;
  for (const k of [1, 2, 4, 8, 12]) e[k] = -e[k];
  return q;
}

interface Leg extends Record<'king' | 'out' | 'pin' | 'hip' | 'knee' | 'ankle' | 'at', THREE.Vector3> {
  name: string;
  lengths: [number, number];
  rams: [string, THREE.Vector3, THREE.Vector3][];
}
type Put = (name: string, m: THREE.Matrix4) => void;

/** Where all the joints are: for each, the way from where it was modelled to where it is now. */
export class Skeleton {
  private readonly legs: Leg[];
  private readonly rings: { p: THREE.Vector3; way: THREE.Vector3; line: THREE.Vector3[]; share: number[] }[];
  private readonly funnel: THREE.Vector3;
  private readonly stays: ['snout' | 'funnel', THREE.Vector3][];
  private readonly top: THREE.Vector3;
  private readonly jaw: THREE.Vector3;
  private readonly ram: THREE.Vector3[];
  private readonly axles: Map<string, THREE.Vector3>;
  readonly out: Record<string, THREE.Matrix4> = {};
  /** how high the sand is under it in the mean, metres */
  level = 0;

  constructor(readonly rig: HarvesterRig) {
    const v = (a: Point) => new THREE.Vector3(...a);
    this.legs = rig.leg_order.map((name) => {
      const l = rig.legs[name];
      return {
        name, lengths: l.lengths, at: v(l.at), king: v(l.king), out: v(l.out), pin: v(l.pin), hip: v(l.hip), knee: v(l.knee), ankle: v(l.ankle),
        rams: Object.entries(l.rams).map(([k, [a, b]]) => [k, v(a), v(b)]),
      };
    });
    const line = rig.snout.line.map(v);
    this.rings = rig.snout.rings.map((_, i) => {
      const j = 8 * i + 4;
      const near = [j - 1, j, j + 1];
      return { p: line[j], way: line[j + 1].clone().sub(line[j - 1]).normalize(), line: near.map((k) => line[k]), share: near.map((k) => ease(clamp(k / (line.length - 1) / 0.97, 0, 1))) };
    });
    this.funnel = v(rig.funnel);
    this.stays = (['snout', 'funnel'] as const).map((k) => [k, v(rig.stays[k])]);
    this.top = v(rig.stay_top);
    this.jaw = v(rig.jaw);
    this.ram = rig.jaw_ram.map(v);
    this.axles = new Map(rig.bones.filter((b) => /^(wheel|turret|fan)_/.test(b.name)).map((b) => [b.name, v(b.head)]));
  }

  /**
   * What it does: metres its chains and its tracks have run, seconds it has
   * dug, the hour, how hard it works, 0..1, and the sand under its tracks.
   */
  stand(hour: number, dug: number, run: number, digs: number, under: Under) {
    const { rig } = this;
    const { pace, unit: U } = rig;
    const t = dug;
    const units: Stand['units'] = {};
    let [sum, side, along, far, mean] = [0, 0, 0, 0, 0];
    const got: [string, Point, number, number][] = [];
    rig.leg_order.forEach((w, i) =>
      SIDES.forEach(([q, m], j) => {
        const y = rig.legs[w].king[1] * U;
        const seed = i + 3 * j;
        const z = bump(run - y, seed);
        const g = under(w, m);
        got.push([`${w}_${q}`, g, z, slope(run - y, seed)]);
        sum += z;
        mean += g[0];
        side += m * z;
        along += y * z;
        far += y * y;
      }),
    );
    sum /= 6;
    mean /= 6;
    const middle = rig.leg_order.reduce((n, w) => n + (rig.legs[w].king[1] * U) / 3, 0);
    const roll = (-side / 84 / RAD) * 0.55;
    const pitch = ((along - 6 * middle * sum) / (far - 6 * middle * middle) / RAD) * 0.55;
    const hum = 0.0016 * (0.4 + 0.6 * digs);
    for (const [name, g, z, tip] of got) units[name] = [(g[0] - mean + z) / U, -g[1] - tip, -g[2]];
    this.level = mean;
    // between two rows it lifts its jaws and its mouth out of the sand
    const up = 1 - ease(digs);
    this.pose({
      body: [0.012 * wave(hour, 4.1), hum * wave(hour, 0.137), (0.45 * sum) / U + hum * wave(hour, 0.113, 0.2), pitch + 0.1 * wave(hour, 3.7), roll + 0.14 * wave(hour, 5.1, 0.3), 0.1 * wave(hour, 9)],
      funnel: [0.2 * wave(t, 12, 0.1), 0.05 * wave(t, 7, 0.3), -0.015 + 0.02 * wave(t, 5.3) + 0.16 * up],
      units,
      jaws: [2.5 + 4.5 * wave(t, 8.5, 0.05), 1.5 + 4 * wave(t, 10.5, 0.4)],
      down: pace.jaw - 3.6 * up,
      crown: pace.crown * t,
      turrets: [16 + 26 * wave(hour, 13, 0.05), -34 + 30 * wave(hour, 15, 0.55)],
      run,
      fan: pace.fan * (0.15 * hour + 0.85 * t),
    });
  }

  private pose(s: Stand) {
    store.i = store.j = 0;
    const { out } = this;
    const c = vec(0, 0, 2.4);
    const [x, y, z, pitch, roll, yaw] = s.body;
    const B = by(by(by(mat().makeTranslation(x, y, z), turn(Z, yaw * RAD, c)), turn(Y, roll * RAD, c)), turn(X, pitch * RAD, c));
    const F = mat().makeTranslation(...s.funnel);
    out.root = mat().identity();
    out.body = B;
    out.funnel = F;
    out.crown = by(F, turn(Z, (s.crown * RAD) % TAU, this.funnel));
    const hull = mat().extractRotation(B);
    const shift = vec(...s.funnel);
    // the snout bends between the head and the funnel
    this.rings.forEach((r, i) => {
      const [a, b, d] = r.line.map((p, k) => vec().copy(p).applyMatrix4(B).multiplyScalar(1 - r.share[k]).add(vec().addVectors(p, shift).multiplyScalar(r.share[k])));
      out[`snout_${i}`] = carry(by(lean(go(hull, r.way), less(d, a).normalize()), hull), r.p, b);
    });
    SIDES.forEach(([side, m], j) => {
      const over = (q: THREE.Matrix4) => (m < 0 ? mirrored(q) : q);
      const body = over(B);
      for (const [name, q] of this.stays) {
        // a cable: it stretches a little
        const a = vec(this.top.x * m, this.top.y, this.top.z);
        const b = vec(q.x * m, q.y, q.z);
        const a1 = go(B, a);
        const b1 = go(name === 'snout' ? out[`snout_${this.rig.snout.stay}`] : F, b);
        const d0 = less(b, a);
        const d1 = less(b1, a1);
        const f = d1.length() / d0.length() - 1;
        const e = d0.normalize();
        const grow = mat().set(
          1 + f * e.x * e.x, f * e.x * e.y, f * e.x * e.z, 0,
          f * e.x * e.y, 1 + f * e.y * e.y, f * e.y * e.z, 0,
          f * e.x * e.z, f * e.y * e.z, 1 + f * e.z * e.z, 0,
          0, 0, 0, 1,
        );
        out[`stay_${name}_${side}`] = carry(by(lean(e, d1.normalize()), grow), a, a1);
      }
      const J = by(turn(Z, -s.jaws[j] * RAD, this.jaw), turn(X, s.down * RAD, this.jaw));
      const [ra, rb] = this.ram;
      const put: Put = (name, q) => void (out[`${name}_${side}`] = over(q));
      put('jaw', by(body, J));
      this.push('jawram', ra, rb, ra, go(J, rb), body, put, 'jawrod');
      for (const l of this.legs) {
        const [dz, tip, bank] = s.units[`${l.name}_${side}`];
        const track = by(by(mat().makeTranslation(0, 0, dz), turn(Y, bank * m * RAD, l.at)), turn(X, tip * RAD, l.at));
        const T = (out[`unit_${l.name}_${side}`] = over(track));
        this.bend(l, body, track, (name, q) => void (out[`${name}_${l.name}_${side}`] = over(q)));
        for (const [kind, w] of Object.entries(this.rig.wheels))
          for (let i = 0; i < w.axles.length; i++) {
            const name = `wheel_${l.name}_${kind}${i}_${side}`;
            out[name] = by(T, turn(X, (s.run / (w.radius * this.rig.unit)) % TAU, this.axles.get(name)));
          }
      }
      out[`turret_${side}`] = by(B, turn(Z, s.turrets[j] * RAD, this.axles.get(`turret_${side}`)));
    });
    for (let i = 0; i < 3; i++) out[`fan_${i + 1}`] = by(B, turn(Y, (i === 1 ? -1 : 1) * TAU * (s.fan % 1) + 0.4 * i, this.axles.get(`fan_${i + 1}`)));
  }

  /** One leg, between the hull and its tracks: worked out on the left side. */
  private bend(l: Leg, body: THREE.Matrix4, track: THREE.Matrix4, put: Put) {
    const back = mat().copy(body).invert();
    const a = go(back, go(track, l.ankle));
    const d = less(a, l.king);
    const C = turn(Z, Math.atan2(l.out.x * d.y - l.out.y * d.x, l.out.dot(d)), l.king);
    const q = go(mat().copy(C).invert(), a);
    const v = less(q, l.hip);
    const [l1, l2] = l.lengths;
    const L = Math.min(v.length(), (l1 + l2) * 0.9999);
    v.normalize();
    const bend = Math.acos(clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1));
    const up = vec().crossVectors(l.pin, v);
    const rest = less(l.knee, l.hip);
    if (up.dot(rest) < 0) up.negate();
    const knee = vec().copy(l.hip).addScaledVector(v, l1 * Math.cos(bend)).addScaledVector(up, l1 * Math.sin(bend));
    const angle = (x: THREE.Vector3, y: THREE.Vector3) => Math.atan2(l.pin.dot(vec().crossVectors(x, y)), x.dot(y));
    const M1 = turn(l.pin, angle(rest, less(knee, l.hip)), l.hip);
    const M2 = carry(turn(l.pin, angle(less(l.ankle, l.knee), less(q, knee))), l.knee, knee);
    const base = by(body, C);
    put('coxa', base);
    put('thigh', by(base, M1));
    put('shin', by(base, M2));
    for (const [name, a0, b0] of l.rams) this.push(name, a0, b0, name === 'lift' ? a0 : go(M1, a0), go(name === 'lift' ? M1 : M2, b0), base, put);
  }

  /** Both pieces of a ram whose pins went from a, b to a1, b1. */
  private push(name: string, a: THREE.Vector3, b: THREE.Vector3, a1: THREE.Vector3, b1: THREE.Vector3, base: THREE.Matrix4, put: Put, rod = `${name}rod`) {
    const r = lean(less(b, a).normalize(), less(b1, a1).normalize());
    put(name, by(base, carry(mat().copy(r), a, a1)));
    put(rod, by(base, carry(mat().copy(r), b, b1)));
  }
}
