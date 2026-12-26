import * as THREE from 'three';
import type { Storm } from '../particles/Storm';
import type { Land } from '../world/Land';
import { type Act, type Gouffre, onShell } from './Gouffre';

/** Seconds of `Rise`: the point of its shell comes through the bottom of the funnel. */
export const BREAKS = 1.35;
/** The edges sand runs off: from near its point to its door, radians; how many of them; how much of it each one loses, sheets per second, and how soon that dries up, seconds. */
const EDGES = { from: -26, to: -0.4, many: 64, sheets: 1.5, dries: 3.4 };
/** How far from the middle the sand follows it down: seconds of `Sink`, metres. */
const DOWN = [[5.4, 590], [7, 560], [8, 495], [9, 415], [10, 320], [11, 230], [12, 145], [13, 65], [14, 20], [17, 20]] as const;

const rand = (a: number, b: number) => a + (b - a) * Math.random();
const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);

/**
 * The sand it throws up (dust.js of the branch blender), out of the dust of the
 * site: the veil that runs over the plain as it starts to turn, what its shell
 * pushes out of the funnel, what runs off its edges, what its arms strike,
 * what its cry drives before it, what follows it down.
 */
export class Dust {
  private readonly owed = new Map<string, number>();
  private readonly edges = Array.from({ length: EDGES.many }, (_, i) => {
    const f = EDGES.from + ((EDGES.to - EDGES.from) * i) / (EDGES.many - 1);
    return { at: onShell(f, 0.2, new THREE.Vector3()), size: Math.exp(0.0602299 * f), since: -1 };
  });
  private readonly v = new THREE.Vector3();
  private readonly p = new THREE.Vector2();

  constructor(private readonly storm: Storm, private readonly gouffre: Gouffre, private readonly land: Land) {}

  /** Nothing has run off it yet. */
  rest() {
    for (const e of this.edges) e.since = -1;
    this.owed.clear();
  }

  /** From that second of that movement to that one, in `dt` seconds. */
  step(act: Act, from: number, to: number, dt: number) {
    const passed = to - from;
    if (passed <= 0 || passed > 1) return;
    const passes = (t: number) => from < t && to >= t;
    if (act === 'Rise') {
      const { whirl } = this.land.heave;
      if (to > -5.8 && to < 9.5)
        this.each('veil', 11 * passed, () => {
          const r = whirl.rim * rand(0.3, 1.02);
          this.ring(r, 4, -rand(6, 26), rand(5, 18), whirl.turns * r * 0.45, rand(40, 70), rand(120, 230), rand(0.12, 0.34), rand(3.5, 6.5));
        });
      if (passes(BREAKS)) this.storm.blast(whirl.uniforms.uWhirlAt.value.x, whirl.uniforms.uWhirlAt.value.y);
      if (to > 2.2 && to < 11.4)
        this.each('collar', 43 * passed, () => {
          const r = whirl.collar[0] * rand(0.92, 1.3) + 20;
          const up = (14 + 116 * Math.random() ** 1.8) * (to < 8.5 ? 1 : 0.6);
          this.ring(r, 6, rand(8, 38), up, whirl.turns * r * 0.3, rand(40, 80), rand(150, 300), rand(0.3, 0.75), rand(4, 8.5));
        });
      for (const { at, along } of this.gouffre.falls) if (passes(at)) this.falls(along, 5, 0.9, 0.9);
      this.pour(dt);
    } else if (act === 'Strike') {
      if (passes(this.gouffre.strikes.at)) this.falls(this.gouffre.strikes.along, 9, 1.1, 1.9);
    } else if (act === 'Roar') this.cry(from, to);
    else if (act === 'Sink') {
      if (to > 4.8 && to < 16) this.each('sinks', 26 * passed, () => {
        const i = Math.max(1, DOWN.findIndex(([s]) => s >= to));
        const [a, b] = [DOWN[i - 1], DOWN[i]];
        const r = a[1] + ((b[1] - a[1]) * (to - a[0])) / (b[0] - a[0]);
        this.ring(r + rand(0, 90), 3, rand(-18, 26), rand(8, 34), 0.2 * r, rand(40, 80), rand(130, 270), rand(0.25, 0.6), rand(4, 8.5));
      });
      if (to > 4.8 && to < 15) this.each('edge', 6 * passed, () => this.ring(rand(420, 640), 4, -rand(6, 26), rand(5, 16), 60, rand(40, 70), rand(120, 220), rand(0.15, 0.35), rand(3.5, 6)));
      if (passes(13.4)) this.storm.close(this.gouffre.group.position.x, this.gouffre.group.position.z);
    }
  }

  private each(name: string, many: number, make: () => void) {
    let owed = (this.owed.get(name) ?? 0) + many * (this.storm.phone ? 0.5 : 1);
    for (; owed >= 1; owed--) make();
    this.owed.set(name, owed);
  }

  /** One puff born so far from the middle, that goes away from it, up, and round it, metres per second. */
  private ring(r: number, y: number, out: number, up: number, round: number, small: number, large: number, thick: number, life: number) {
    const a = 2 * Math.PI * Math.random();
    const [s, c] = [Math.sin(a), Math.cos(a)];
    const { x, y: z } = this.land.heave.whirl.world(r * s, r * c, this.p);
    const { x: vx, y: vz } = this.land.heave.whirl.world(out * s - round * c, out * c + round * s, this.p).sub(this.v2);
    const p = this.storm.puff(x, this.land.height(x, z) + y, z, vx, up, vz, small, large, thick, life, 0.45);
    if (p) Object.assign(p, { sink: rand(1, 4), soon: 3, spice: 0.2 * Math.random() ** 2 });
  }

  /** The middle, to turn a place into a way. */
  private get v2() {
    const { x, y } = this.land.heave.whirl.uniforms.uWhirlAt.value;
    return this.middle.set(x, y);
  }
  private readonly middle = new THREE.Vector2();

  /** An arm comes down on the sand, all along it. */
  private falls(along: readonly (readonly [number, number])[], each: number, thick: number, fast: number) {
    const { whirl } = this.land.heave;
    const last = along.length - 1;
    const few = this.storm.phone ? 0.5 : 1;
    along.forEach(([x, z], j) => {
      const [a, b] = [along[Math.max(j - 1, 0)], along[Math.min(j + 1, last)]];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const [sx, sz] = [(b[1] - a[1]) / l, (a[0] - b[0]) / l];
      for (let k = 0; k < each * few; k++) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const [away, off] = [rand(16, 52) * fast, side * rand(20, 55)];
        const { x: px, y: pz } = whirl.world(x + sx * off + rand(-40, 40), z + sz * off + rand(-40, 40), this.p);
        const { x: vx, y: vz } = whirl.world(side * sx * away, side * sz * away, this.p).sub(this.v2);
        const p = this.storm.puff(px, this.land.height(px, pz) + 3, pz, vx, rand(10, 44) * fast, vz, rand(24, 46), rand(100, 210), rand(0.4, 0.8) * thick, rand(3.5, 7), 0.5);
        if (p) Object.assign(p, { age: -(0.4 * (j / Math.max(last, 1)) + 0.12 * Math.random()) / p.life, sink: rand(1, 6), soon: 2.4 });
        if (k % 3 === 0) {
          const q = this.storm.jet(px, this.land.height(px, pz) - 4, pz, vx, rand(30, 90), vz, 8, rand(50, 120) * fast, rand(9, 16), rand(0.06, 0.12), rand(5, 8));
          if (q) q.age = -(0.4 * (j / Math.max(last, 1))) / q.life;
        }
      }
    });
  }

  /** Its cry goes out of its mouth, then drives the sand before it. */
  private cry(from: number, to: number) {
    const { whirl } = this.land.heave;
    if (to > 1.9 && to < 3.2)
      this.each('breath', 36 * (to - from), () => {
        const [v, a, q] = [rand(60, 330), rand(0, 2 * Math.PI), rand(0, 42)];
        this.gouffre.face(this.v);
        const { x, y: z } = whirl.world(0.7 * q * Math.cos(a), v, this.p).sub(this.v2);
        const p = this.storm.puff(this.v.x + 0.12 * x, this.v.y + q * Math.sin(a) - 10, this.v.z + 0.12 * z, x, -0.12 * v + 0.7 * q * Math.sin(a), z, rand(20, 40), rand(130, 280), rand(0.12, 0.34), rand(2.5, 5), 0.5);
        if (p) p.soon = 2;
      });
    if (to > 3.2 && to < 5) {
      const r = 500 + ((to - 3.2) / 1.8) * 1000;
      this.each('driven', 40 * (to - from), () => {
        const [a, v, far] = [rand(-0.85, 0.85), rand(30, 95), r + rand(-120, 120)];
        const { x, y: z } = whirl.world(-328 + far * Math.sin(a), far * Math.cos(a), this.p);
        const { x: vx, y: vz } = whirl.world(v * Math.sin(a), v * Math.cos(a), this.p).sub(this.v2);
        this.storm.puff(x, this.land.height(x, z) + 3, z, vx, rand(4, 18), vz, rand(30, 60), rand(110, 230), rand(0.15, 0.42), rand(3, 5.5), 0.4);
      });
    }
  }

  /** The sand that lay on it runs off the edge of each turn, from the moment it comes out. */
  private pour(dt: number) {
    const body = this.gouffre.shell;
    const few = this.storm.phone ? 0.5 : 1;
    for (const e of this.edges) {
      const { x, y, z } = this.v.copy(e.at).applyMatrix4(body.matrixWorld);
      if (e.since < 0) {
        if (y < this.land.height(x, z)) continue;
        e.since = 0;
      }
      e.since += dt;
      if (e.since > 4 * EDGES.dries || Math.random() > few * dt * EDGES.sheets * Math.exp(-e.since / EDGES.dries)) continue;
      this.storm.sheet(body, e.at.x, e.at.y + rand(-30, 30) * e.size, e.at.z, rand(1.8, 5), rand(20, 110) * (0.3 + 0.7 * e.size));
    }
  }

  /** 0..1: how much its arms, its cry and its shell shake the sand at that second of that movement. */
  shakes(act: Act, t: number) {
    if (act === 'Rise') return this.gouffre.falls.reduce((most, { at }) => Math.max(most, t > at ? 0.75 * Math.exp((at - t) / 0.5) : 0), t > BREAKS ? 0.55 * (1 - clamp((t - 8) / 6)) : 0);
    if (act === 'Strike') return t > this.gouffre.strikes.at ? 1.2 * Math.exp((this.gouffre.strikes.at - t) / 0.7) : 0;
    if (act === 'Roar') return 0.5 * THREE.MathUtils.smoothstep(t, 1.9, 2.6) * (1 - THREE.MathUtils.smoothstep(t, 4.6, 6.4));
    if (act === 'Sink') return 0.35 * THREE.MathUtils.smoothstep(t, 4, 7) * (1 - THREE.MathUtils.smoothstep(t, 13, 16));
    return 0;
  }
}
