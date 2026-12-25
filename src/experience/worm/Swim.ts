import * as THREE from 'three';
import type { Land } from '../world/Land';
import type { Way } from './Worm';

/** Its way is known by points so far apart, metres; how many of them are kept: more than it is long. */
const STEP = 10;
const KEPT = 512;
/** Over the dunes it does not follow each one: the sand around it, at these distances, metres, and what each circle counts for. */
const AROUND = [[0, 1, 1], [140, 6, 0.8], [290, 8, 0.5]] as const;
/** The circle it goes round when it bends as much as it likes to, metres. */
export const ROUND = 560;
/** Furious, it bends that many times tighter. Up or down, the tightest circle, metres; over how many metres it gets there. */
const BEND = { most: 2, rise: 700, sets: 170 };
/** How steep it goes up and down at most, radians; how far ahead it looks to be at the height it wants, metres. */
const STEEP = { most: 0.62, ahead: 300 };
/** It is never quite straight: how far it swings to the side, radians, and how high its back goes, metres; every so many metres. */
const SWAYS = [[0.05, 1150], [0.022, 640]] as const;
const WAVES = [[13, 1370], [5, 610]] as const;
/** Where it holds someone up, its back arches: over so many metres on either side. */
const ARCH = 200;
/** From there on, metres behind its first joint, its tail sinks: so many metres down after `over` more. */
const TAIL = { from: 2100, over: 900, deep: 380 };

/** What is told of a point: where it is, the way it goes there, how steep, the sand around it. */
export const PER = 6;
/** What was ahead of what one is told is caught up with, per second. */
const CATCHES = 0.7;

/** What whoever leads it says of how it swims: how far on its way, how fast, how it is turned, how much deeper; where it arches its back, how high; its mouth; someone is on it. */
export interface Swum {
  gone: number;
  pace: number;
  roll: number;
  sunk: number;
  behind: number;
  arch: number;
  open: number;
  held: boolean;
}

/** Its way, as someone else told it: `kept` points of `PER` numbers, each in its place; `stamp`: another way altogether. */
export interface Path {
  points: Float64Array;
  kept: number;
  first: number;
  last: number;
  stamp: number;
}

const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const UP = new THREE.Vector3(0, 1, 0);

interface Point {
  x: number;
  y: number;
  z: number;
  /** the way it goes there, radians, 0 the north; how steep */
  way: number;
  rise: number;
  /** the sand around it, before it came, metres */
  sand: number;
}

/**
 * The way it goes when it swims at the surface of the desert: its head leads,
 * over the dunes and round its bends, and all of its body goes where its head
 * has gone. Only its tail stays under. Metres, in the world.
 */
export class Swim implements Way {
  /** how far its first joint is on its way, metres; the way itself begins where it is told to, and lies at the middle of the desert until then */
  gone = (KEPT - 2) * STEP;
  /** how fast it goes, metres per second */
  pace = 0;
  /** how far it is turned about itself, radians: to the right, seen from behind */
  roll = 0;
  /** what it wants: how it bends, 1: as much as it likes to, to the right; how high its axis goes over the sand, metres */
  bend = 0;
  high = 0;
  /** how much deeper all of it is than its way, metres */
  sunk = 0;
  /** 0..1: how freely it swings from side to side; not at all when it knows where it goes */
  loose = 1;
  /** it arches its back: how far behind its first joint, how high, metres */
  readonly arch = { behind: 0, high: 0 };
  private readonly points: Point[] = Array.from({ length: KEPT }, () => ({ x: 0, y: 0, z: 0, way: 0, rise: 0, sand: 0 }));
  /** the last one that is known */
  private last = KEPT - 1;
  private turns = 0;
  private lifts = 0;
  /** where the waves of its body are */
  private phase = 0;
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly c = new THREE.Vector3();
  private readonly m = new THREE.Matrix4();

  constructor(private readonly land: Land) {}

  /** From there, at that height over the sand, metres, that way, that steep: all of its body is behind it, straight. */
  begin(x: number, z: number, way: number, high: number, rise = 0) {
    const sand = this.sand(x, z);
    this.phase = Math.random() * 1e4;
    this.turns = this.lifts = this.bend = this.roll = this.sunk = this.arch.high = 0;
    this.high = high;
    this.gone = (KEPT - 2) * STEP;
    this.last = KEPT - 1;
    for (let k = 0; k < KEPT; k++) {
      const l = (k - (KEPT - 2)) * STEP;
      const flat = l * Math.cos(rise);
      Object.assign(this.points[k], { x: x + Math.sin(way) * flat, y: sand + high + l * Math.sin(rise), z: z - Math.cos(way) * flat, way, rise, sand });
    }
  }

  /** What the wind left there, and all around: metres. */
  private sand(x: number, z: number) {
    let [sum, all] = [0, 0];
    for (const [far, many, much] of AROUND)
      for (let i = 0; i < many; i++) {
        const a = ((i + 0.5 * (far % 2)) / many) * 2 * Math.PI;
        sum += much * this.land.still(x + Math.sin(a) * far, z - Math.cos(a) * far);
        all += much;
      }
    return sum / all;
  }

  /** A moment further. */
  step(dt: number) {
    this.gone += this.pace * dt;
    while (this.last * STEP < this.gone + STEP) this.grow();
  }

  // ---- led by someone else

  /** So many of the last points of its way. */
  stretch(many: number) {
    const first = this.last - Math.min(many, KEPT) + 1;
    const points: number[] = [];
    for (let k = first; k <= this.last; k++) {
      const { x, y, z, way, rise, sand } = this.points[k % KEPT];
      points.push(x, y, z, way, rise, sand);
    }
    return { first, points };
  }

  /** which way was told, up to which point; how far ahead of what one is told it still is, metres */
  private stamp = -1;
  private learnt = -1;
  private early = 0;

  /** It is where they say, on the way they say. `known`: it was there already. */
  follow(dt: number, told: Swum, path: Path, known: boolean) {
    const { points } = this;
    if (path.stamp !== this.stamp) {
      this.stamp = path.stamp;
      this.early = known && Math.abs(this.gone - told.gone) < 150 ? this.gone - told.gone : 0;
      this.learnt = path.first - 1;
      // before what is known of it, straight on
      const [x, y, z, way, rise, sand] = path.points.subarray((path.first % path.kept) * PER);
      for (let k = Math.max(path.last - KEPT + 1, 0); k < path.first; k++) {
        const l = (k - path.first) * STEP;
        const flat = l * Math.cos(rise);
        Object.assign(points[k % KEPT], { x: x + Math.sin(way) * flat, y: y + l * Math.sin(rise), z: z - Math.cos(way) * flat, way, rise, sand });
      }
    }
    if (path.last !== this.learnt || this.last < path.last) {
      for (let k = Math.max(this.learnt + 1, path.first); k <= path.last; k++) {
        const [x, y, z, way, rise, sand] = path.points.subarray((k % path.kept) * PER);
        Object.assign(points[k % KEPT], { x, y, z, way, rise, sand });
      }
      this.last = this.learnt = path.last;
      const [p, q] = [points[(this.last - 1) % KEPT], points[this.last % KEPT]];
      this.turns = (q.way - p.way) / STEP;
      this.lifts = (q.rise - p.rise) / STEP;
      this.bend = this.turns * ROUND;
      this.high = q.y - q.sand;
    }
    this.early *= Math.exp(-dt * CATCHES);
    Object.assign(this, { pace: told.pace, roll: told.roll, sunk: told.sunk, gone: told.gone + this.early });
    Object.assign(this.arch, { behind: told.behind, high: told.arch });
    while (this.last * STEP < this.gone + STEP) this.grow();
  }

  /** From now on nobody else says where it is. */
  part() {
    this.stamp = this.learnt = -1;
  }

  /** One more point of its way. */
  private grow() {
    const from = this.points[this.last % KEPT];
    const to = this.points[++this.last % KEPT];
    const l = this.last * STEP + this.phase;
    const set = STEP / BEND.sets;
    // ---- to the side: it takes a while to bend, and to be straight again
    const sways = SWAYS.reduce((s, [much, every]) => s + ((much * 2 * Math.PI) / every) * Math.cos((2 * Math.PI * l) / every), 0);
    this.turns += (clamp(this.bend, -BEND.most, BEND.most) / ROUND - this.turns) * set * 2;
    to.way = from.way + (this.turns + this.loose * sways) * STEP;
    // ---- up and down
    const [sin, cos] = [Math.sin(to.way), Math.cos(to.way)];
    const flat = Math.cos(from.rise) * STEP;
    to.x = from.x + sin * flat;
    to.z = from.z - cos * flat;
    to.sand = this.sand(to.x, to.z);
    const waves = WAVES.reduce((s, [much, every]) => s + much * Math.sin((2 * Math.PI * l) / every), 0);
    const steep = clamp((to.sand + this.high + waves - from.y) / STEEP.ahead + (to.sand - from.sand) / STEP, -STEEP.most, STEEP.most);
    this.lifts += (clamp((steep - from.rise) / BEND.sets, -1 / BEND.rise, 1 / BEND.rise) - this.lifts) * set * 3;
    to.rise = from.rise + this.lifts * STEP;
    to.y = from.y + Math.sin(0.5 * (from.rise + to.rise)) * STEP;
  }

  /** The way its first joint goes; or the part of it that is so far along its way, metres. */
  get way() {
    return this.wayAt(this.gone);
  }

  wayAt(l: number) {
    const [p, q, u] = this.between(l);
    return p.way + (q.way - p.way) * u;
  }

  /** Metres of sand there before it came: at that distance along its way. */
  level(l: number) {
    const [p, q, u] = this.between(l);
    return p.sand + (q.sand - p.sand) * u;
  }

  private between(l: number): [Point, Point, number] {
    const k = clamp(Math.floor(l / STEP), this.last - KEPT + 1, this.last - 1);
    return [this.points[k % KEPT], this.points[(k + 1) % KEPT], l / STEP - k];
  }

  /** The place of its way nearest to someone: how far along it, metres; how far they are from there, to its right. */
  near(x: number, z: number) {
    let [least, l, aside] = [Infinity, 0, 0];
    for (let k = this.last - KEPT + 2; k <= this.last; k++) {
      const [p, q] = [this.points[(k - 1) % KEPT], this.points[k % KEPT]];
      const [ux, uz, vx, vz] = [q.x - p.x, q.z - p.z, x - p.x, z - p.z];
      const long = ux * ux + uz * uz;
      // beyond its head, straight ahead
      const u = clamp((ux * vx + uz * vz) / long, 0, k === this.last ? Infinity : 1);
      const d = Math.hypot(vx - ux * u, vz - uz * u);
      if (d >= least) continue;
      [least, l] = [d, (k - 1 + u) * STEP];
      aside = ux * vz - uz * vx > 0 ? d : -d;
    }
    return { l, aside };
  }

  /** How far down it is there because its tail sinks, or all of it, but for where it arches its back, metres. */
  private under(l: number) {
    const behind = this.gone - l;
    const s = Math.max(behind - TAIL.from, 0) / TAIL.over;
    return TAIL.deep * s * s + this.sunk - this.arch.high * Math.exp(-(((behind - this.arch.behind) / ARCH) ** 2));
  }

  /** Where its axis is at that distance along its way. */
  place(l: number, out: THREE.Vector3) {
    const [p, q, u] = this.between(l);
    // a curve that leaves each point the way it goes there
    const [a, b, c, d] = [(1 + 2 * u) * (1 - u) ** 2, u * (1 - u) ** 2 * STEP, u * u * (3 - 2 * u), u * u * (u - 1) * STEP];
    const [pc, qc] = [Math.cos(p.rise), Math.cos(q.rise)];
    return out.set(
      a * p.x + b * Math.sin(p.way) * pc + c * q.x + d * Math.sin(q.way) * qc,
      a * p.y + b * Math.sin(p.rise) + c * q.y + d * Math.sin(q.rise) - this.under(l),
      a * p.z - b * Math.cos(p.way) * pc + c * q.z - d * Math.cos(q.way) * qc,
    );
  }

  pose(l: number, at: THREE.Vector3, turn: THREE.Quaternion) {
    const { a, b, c, m } = this;
    // ahead: towards its head; its back up, or as far round as it has rolled
    this.place(l + 1, c).sub(this.place(l - 1, at)).normalize();
    this.place(l, at);
    a.crossVectors(UP, c).normalize();
    b.crossVectors(c, a);
    const [sin, cos] = [Math.sin(this.roll), Math.cos(this.roll)];
    const [ax, ay, az] = [a.x * cos + b.x * sin, a.y * cos + b.y * sin, a.z * cos + b.z * sin];
    b.set(b.x * cos - a.x * sin, b.y * cos - a.y * sin, b.z * cos - a.z * sin);
    turn.setFromRotationMatrix(m.makeBasis(a.set(ax, ay, az), b, c));
    return at.y - this.level(l);
  }
}
