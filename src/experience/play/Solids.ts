import * as THREE from 'three';
import { gently } from '../core/gently';
import type { Stones } from '../objects/Stones';

/** metres between two points of the field; how far around a letter it goes; surfaces are walked over in steps of that length */
const FINE = { cell: 2, around: 14, step: 1.3 };
/** the same for the rock of the sietch, two hundred metres high */
const LARGE = { cell: 4, around: 32, step: 2.8 };
/** a fallen block smaller than this stops nobody, metres */
const SMALL = 0.45;

/** How far a surface is from each point of a grid, on the axes of what it belongs to. */
interface Field {
  low: THREE.Vector3;
  size: readonly [number, number, number];
  field: Float32Array;
  grain: typeof FINE;
}

/** Something of that shape stands there. */
interface Stands extends Field {
  inverse: THREE.Matrix4;
  scale: number;
}

interface Letter extends Stands {
  holder: THREE.Object3D;
  /** where it stands, and how far it reaches around that place, metres */
  x: number;
  z: number;
  reach: number;
}

/** What is large and stops whoever bumps into it: its points as it stands now, on its own axes, and the way there from the world. */
export interface Machine {
  readonly home: THREE.Matrix4;
  points(): Generator<void, { points: Float32Array; index: THREE.BufferAttribute }>;
}

/**
 * The stones, as something one bumps into. Each letter keeps, every two metres,
 * how far its surface is; the fallen blocks are balls. From these distances one
 * is slowed down and led along the rock, never thrown back. The harvester is
 * one more letter, that goes about.
 */
export class Solids {
  /** something else that stands in the way for a while, and how far it is */
  beast: { distance(p: THREE.Vector3): number } | null = null;
  private readonly letters: Letter[] = [];
  private machine: Stands | null = null;
  /** the Enclume, wherever it stands or flies */
  private carrier: Stands | null = null;
  /** the rock of the sietch; and while it is there */
  private rock: Stands | null = null;
  private stands = false;
  /** what else of it one bumps into, and is no stone */
  arms: ((p: THREE.Vector3) => number) | null = null;
  private balls: { x: number; y: number; z: number; r: number }[] = [];
  private readonly q = new THREE.Vector3();
  private readonly r = new THREE.Vector3();

  private constructor(private readonly stones: Stones) {}

  static async of(stones: Stones) {
    const s = new Solids(stones);
    for (const { holder, mesh } of stones.solid) s.letters.push({ ...(await gently(measure(posed(mesh)))), holder, inverse: new THREE.Matrix4(), scale: 1, x: 0, z: 0, reach: 0 });
    s.place();
    return s;
  }

  /** From now on that one stands in the way too, wherever it goes. */
  async meet(machine: Machine) {
    this.machine = { ...(await gently(measure(machine.points()))), inverse: machine.home, scale: 1 };
  }

  /** The Enclume: the same, but it is no part of what it bumps into itself. */
  async carry(carrier: Machine) {
    this.carrier = { ...(await gently(measure(carrier.points()))), inverse: carrier.home, scale: 1 };
  }
  /** it is there to be bumped into */
  hauls = false;

  /** The rock of the sietch. */
  async settle(rock: Machine) {
    this.rock = { ...(await gently(measure(rock.points(), LARGE))), inverse: rock.home, scale: 1 };
  }
  stand(yes: boolean) {
    this.stands = yes;
  }

  /** The word stands elsewhere when the window changes its shape: to call before one goes in. */
  place() {
    for (const l of this.letters) {
      l.holder.updateWorldMatrix(true, false);
      l.inverse.copy(l.holder.matrixWorld).invert();
      l.scale = l.holder.scale.x;
      const [w, h, d] = l.size.map((n) => ((n - 1) * l.grain.cell) / 2);
      const heart = this.q.copy(l.low).add(this.r.set(w, h, d)).applyMatrix4(l.holder.matrixWorld);
      [l.x, l.z, l.reach] = [heart.x, heart.z, (Math.max(w, d) - l.grain.around) * l.scale];
    }
    this.balls = this.stones.scattered
      .map(({ position: { x, y, z }, size }) => ({ x, y, z, r: (size[0] + size[1] + size[2] / 2) / 2.4 }))
      .filter((b) => b.r > SMALL);
  }

  /** How far the nearest stone is, metres; exact close to it, never more than the truth from afar. */
  distance(p: THREE.Vector3) {
    const d = this.stone(p);
    return this.beast ? Math.min(d, this.beast.distance(p)) : d;
  }

  /** The same, nothing but the harvester. */
  iron(p: THREE.Vector3) {
    return this.machine ? this.toSurface(this.machine, p) : Infinity;
  }

  /** The same, nothing but the Enclume. */
  hull(p: THREE.Vector3) {
    return this.carrier && this.hauls ? this.toSurface(this.carrier, p) : Infinity;
  }

  /** The same, nothing but the rock of the sietch. */
  cliff(p: THREE.Vector3) {
    return this.rock && this.stands ? Math.min(this.toSurface(this.rock, p), this.arms?.(p) ?? Infinity) : Infinity;
  }

  /** How far the nearest of all but the Enclume is. */
  apart(p: THREE.Vector3) {
    const d = this.rest(p);
    return this.beast ? Math.min(d, this.beast.distance(p)) : d;
  }

  /** The same, nothing but the stones, the rock and the machines. */
  stone(p: THREE.Vector3) {
    return Math.min(this.rest(p), this.hull(p));
  }

  private rest(p: THREE.Vector3) {
    let d = Math.min(this.iron(p), this.cliff(p));
    for (const l of this.letters) d = Math.min(d, this.toSurface(l, p));
    for (const b of this.balls) d = Math.min(d, Math.hypot(p.x - b.x, p.y - b.y, p.z - b.z) - b.r);
    return d;
  }

  private toSurface(l: Stands, p: THREE.Vector3) {
    const { cell, around } = l.grain;
    const q = this.q.copy(p).applyMatrix4(l.inverse).sub(l.low).divideScalar(cell);
    const [nx, ny, nz] = l.size;
    const x = Math.min(Math.max(q.x, 0), nx - 1.001);
    const y = Math.min(Math.max(q.y, 0), ny - 1.001);
    const z = Math.min(Math.max(q.z, 0), nz - 1.001);
    const out = Math.hypot(q.x - x, q.y - y, q.z - z) * cell;
    if (out > 0) return (out + 0.9 * around) * l.scale;
    const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
    const [u, v, w] = [x - i, y - j, z - k];
    const f = l.field;
    const at = i + nx * (j + ny * k);
    const sy = nx;
    const sz = nx * ny;
    const mix = (a: number) => f[a] + (f[a + 1] - f[a]) * u;
    const low = mix(at) + (mix(at + sy) - mix(at)) * v;
    const high = mix(at + sz) + (mix(at + sz + sy) - mix(at + sz)) * v;
    return (low + (high - low) * w) * l.scale;
  }

  /** 0..1: how well the letters hide what is so far in that direction (radians, 0 the north). */
  hide({ x, z }: THREE.Vector3, azimuth: number, far: number) {
    let hidden = 0;
    for (const l of this.letters) {
      const [dx, dz] = [l.x - x, l.z - z];
      const d = Math.hypot(dx, dz);
      if (d > far) continue;
      const half = Math.atan2(l.reach, d);
      const off = Math.acos(Math.min(Math.max((dx * Math.sin(azimuth) - dz * Math.cos(azimuth)) / Math.max(d, 1), -1), 1));
      hidden = Math.max(hidden, 1 - THREE.MathUtils.smoothstep(off, half, half + 0.07));
    }
    return hidden;
  }

  /** The way out: where the stones get farther. */
  outward(p: THREE.Vector3, target: THREE.Vector3, r = 1.2) {
    return this.outwardFrom(p, target, r, this.distance);
  }
  /** The same, of nothing but that. */
  outwardFrom(p: THREE.Vector3, target: THREE.Vector3, r: number, from: (p: THREE.Vector3) => number = this.apart) {
    const q = this.r;
    const along = (x: number, y: number, z: number) => from.call(this, q.set(p.x + x * r, p.y + y * r, p.z + z * r)) - from.call(this, q.set(p.x - x * r, p.y - y * r, p.z - z * r));
    target.set(along(1, 0, 0), along(0, 1, 0), along(0, 0, 1));
    const n = target.length();
    return n > 1e-6 ? target.divideScalar(n) : target.set(0, 1, 0);
  }

  /** How far one goes from `p` along `way` (one metre long) before a stone is closer than `room`; `most` at the farthest. `through`: the Enclume hides nothing. */
  free(p: THREE.Vector3, way: THREE.Vector3, room: number, most: number, through = false) {
    let s = 0;
    for (let i = 0; i < 24 && s < most; i++) {
      const at = this.r.copy(p).addScaledVector(way, s);
      const d = (through ? this.apart(at) : this.distance(at)) - room;
      if (d < 0.25) return s;
      s += d;
    }
    return Math.min(s, most);
  }
}

/** The points of one letter, in the axes of its Blender stone. */
function* posed(mesh: THREE.Mesh): ReturnType<Machine['points']> {
  const at = mesh.geometry.getAttribute('position');
  const points = new Float32Array(at.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) {
    v.fromBufferAttribute(at, i).applyMatrix4(mesh.matrix).toArray(points, i * 3);
    if (i % 2048 === 0) yield;
  }
  return { points, index: mesh.geometry.getIndex()! };
}

/** The field of distances around these surfaces; done a little at a time. */
function* measure(surfaces: ReturnType<Machine['points']>, grain = FINE): Generator<void, Field> {
  const { cell: CELL, around: AROUND, step: STEP } = grain;
  const { points, index } = yield* surfaces;
  const v = new THREE.Vector3();
  const box = new THREE.Box3();
  for (let i = 0; i < points.length; i += 3) box.expandByPoint(v.fromArray(points, i));
  const low = box.min.clone().subScalar(AROUND);
  const span = box.getSize(v).addScalar(2 * AROUND);
  const size = [Math.ceil(span.x / CELL) + 1, Math.ceil(span.y / CELL) + 1, Math.ceil(span.z / CELL) + 1] as const;
  const [nx, ny, nz] = size;
  const total = nx * ny * nz;
  const field = new Float32Array(total).fill(((2 * AROUND) / CELL) ** 2);
  yield;

  // ---- close to the surface, the true distances: squared, in points of the field
  const mark = (x: number, y: number, z: number) => {
    const a = (x - low.x) / CELL;
    const b = (y - low.y) / CELL;
    const c = (z - low.z) / CELL;
    const [i, j, k] = [Math.floor(a), Math.floor(b), Math.floor(c)];
    for (let q = 0; q < 8; q++) {
      const di = q & 1;
      const dj = (q >> 1) & 1;
      const dk = q >> 2;
      const n = i + di + nx * (j + dj + ny * (k + dk));
      const d = (a - i - di) ** 2 + (b - j - dj) ** 2 + (c - k - dk) ** 2;
      if (d < field[n]) field[n] = d;
    }
  };
  for (let i = 0; i < points.length; i += 3) {
    mark(points[i], points[i + 1], points[i + 2]);
    if (i % 3072 === 0) yield;
  }
  // a large face needs more points than its corners
  for (let t = 0; t < index.count; t += 3) {
    if (t % 6144 === 0) yield;
    const a = index.getX(t) * 3;
    const b = index.getX(t + 1) * 3;
    const c = index.getX(t + 2) * 3;
    const ux = points[b] - points[a];
    const uy = points[b + 1] - points[a + 1];
    const uz = points[b + 2] - points[a + 2];
    const wx = points[c] - points[a];
    const wy = points[c + 1] - points[a + 1];
    const wz = points[c + 2] - points[a + 2];
    const long = Math.max(ux * ux + uy * uy + uz * uz, wx * wx + wy * wy + wz * wz, (ux - wx) ** 2 + (uy - wy) ** 2 + (uz - wz) ** 2);
    if (long <= STEP * STEP) continue;
    const n = Math.ceil(Math.sqrt(long) / STEP);
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n - i; j++) mark(points[a] + (ux * i + wx * j) / n, points[a + 1] + (uy * i + wy * j) / n, points[a + 2] + (uz * i + wz * j) / n);
  }
  for (let n = 0; n < total; n++) field[n] = Math.sqrt(field[n]) * CELL;
  yield;

  // ---- further away, step by step from one point to the next, both ways
  const near: [number, number][] = [];
  for (let k = -1; k <= 1; k++)
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const n = i + nx * (j + ny * k);
        if (n < 0) near.push([n, Math.hypot(i, j, k) * CELL * 0.96]);
      }
  const step = Int32Array.from(near, ([o]) => o);
  const far = Float32Array.from(near, ([, d]) => d);
  for (const way of [1, -1])
    for (let s = 0; s < total; s++) {
      if (s % 8192 === 0) yield;
      const n = way > 0 ? s : total - 1 - s;
      let d = field[n];
      for (let i = 0; i < step.length; i++) {
        const m = n + way * step[i];
        if (m < 0 || m >= total) continue;
        const e = field[m] + far[i];
        if (e < d) d = e;
      }
      field[n] = d;
    }
  return { low, size, field, grain };
}
