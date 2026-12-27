import * as THREE from 'three';
import { Storm } from '../particles/Storm';
import type { Volutes } from '../particles/Volutes';
import type { Land } from '../world/Land';
import { LASTS, type Pocket } from './Pocket';

/** How many pieces of cloud there may be at once; how large the boxes of its shade are, beside those of the Gouffre. */
const MOST = { computer: 340, phone: 150 } as const;
const SIZE = 0.16;
/** Farther than this from the eye, metres, nobody sees it. */
const UNSEEN = 5200;
/** Pieces of the thread that is left of it, per second: at first, to its end; how high they go, metres per second. */
const THREAD = { most: 16, least: 4, rises: [6, 12] } as const;
/** What rolls out at its foot, for each of these: how fast it goes up, and away, metres per second. */
const FOOT = { many: 1.5, rises: [1, 3.5], runs: [0.8, 3.2] } as const;

const rand = (a: number, b: number) => a + (b - a) * Math.random();

/**
 * The spice that bursts out of the sand: a breath that runs on the ground,
 * jets of grains, a tall cloud the colour of rust; then a thread of dust that
 * shows from afar where it is, for as long as there is some left.
 */
export class Geyser {
  readonly storm: Storm;
  private owed = 0;
  private turn = -1;
  private age = -Infinity;

  constructor(renderer: THREE.WebGLRenderer, shared: Record<string, THREE.IUniform>, private readonly land: Land, private readonly phone: boolean, volutes: Volutes) {
    this.storm = new Storm(renderer, shared, land, phone, { most: phone ? MOST.phone : MOST.computer, size: SIZE, volutes });
    this.storm.mesh.name = 'Geyser';
    this.storm.mesh.renderOrder = 9.5;
  }

  /** `eye`: from where it is seen. True: it has just burst. */
  step(dt: number, pocket: Pocket, eye: Readonly<THREE.Vector3>) {
    const { storm } = this;
    const { at, age, left } = pocket;
    const [was, turn] = [this.age, this.turn];
    this.age = age;
    this.turn = pocket.turn;
    if (turn !== pocket.turn || Math.abs(age - was) > 2) {
      storm.clear();
      this.owed = 0;
    }
    const seen = Math.hypot(at.x - eye.x, at.z - eye.z) < UNSEEN;
    const bursts = turn === pocket.turn && was <= 0 && age > 0 && age - was < 2;
    storm.heart.copy(at);
    if (seen && bursts) this.burst(at);
    if (seen && age > 0 && left > 0 && pocket.open) this.smoke(dt, at, age, pocket.stain.w);
    storm.step(dt);
    return bursts;
  }

  private burst({ x, y, z }: Readonly<THREE.Vector3>) {
    const { storm, phone } = this;
    const few = phone ? 0.45 : 1;
    // ---- the breath that runs on the sand
    for (let i = 0; i < 44 * few; i++) {
      const a = ((i + Math.random()) / (44 * few)) * 2 * Math.PI;
      const v = rand(26, 38);
      const p = storm.puff(x + Math.sin(a) * 6, y, z - Math.cos(a) * 6, Math.sin(a) * v, 0, -Math.cos(a) * v, rand(3, 5), rand(9, 15), rand(0.5, 0.85), rand(5, 9), 0.75);
      if (p) Object.assign(p, { rolls: rand(0.3, 0.7), flat: rand(0.7, 1), soon: 1.6, spin: rand(-0.2, 0.2), spice: rand(0.35, 0.8) });
    }
    // ---- the column
    for (let i = 0; i < 90 * few; i++) {
      const [a, r] = [Math.random() * 2 * Math.PI, Math.sqrt(Math.random())];
      const [out, up] = [r * rand(2, 13), (86 - 46 * r * r) * rand(0.35, 1.1)];
      const p = storm.puff(x + Math.sin(a) * 5 * r, y - 1, z - Math.cos(a) * 5 * r, Math.sin(a) * out, up, -Math.cos(a) * out, rand(3.5, 6), rand(13, 25), rand(0.75, 1), rand(11, 22), 0.85);
      if (p) Object.assign(p, { sink: rand(1, 4), soon: 2.4, spin: rand(-0.25, 0.25), spice: rand(0.5, 1), age: (-rand(0, 1.3) * i) / (90 * few) / p.life });
    }
    // ---- the grains
    const jets = 40 * few;
    for (let i = 0; i < jets; i++) {
      const a = ((i + Math.random()) / jets) * 14 * Math.PI;
      const lean = 0.05 + 0.5 * Math.random() ** 1.6;
      const fast = rand(20, 47);
      const p = storm.jet(x + Math.sin(a) * rand(0, 5), y - 1, z - Math.cos(a) * rand(0, 5), Math.sin(a) * Math.sin(lean), Math.cos(lean), -Math.cos(a) * Math.sin(lean), fast * 0.12, fast, rand(0.5, 1.7), rand(0.03, 0.09), rand(5, 9));
      // thin: the cloud is seen through them
      if (p) Object.assign(p, { spice: 1, thick: rand(0.2, 0.55), grains: rand(0.12, 0.42), age: (-1.4 * Math.random() ** 2) / p.life });
    }
  }

  /** What still comes out of it. */
  private smoke(dt: number, at: Readonly<THREE.Vector3>, age: number, much: number) {
    const strong = 1 - THREE.MathUtils.smoothstep(age, 2, LASTS.blows);
    this.owed += dt * (this.phone ? 0.6 : 1) * (THREAD.least + (THREAD.most - THREAD.least) * strong) * much;
    for (; this.owed >= 1; this.owed--) {
      const [a, r] = [Math.random() * 2 * Math.PI, 4 * Math.sqrt(Math.random())];
      const [x, z] = [at.x + Math.sin(a) * r, at.z - Math.cos(a) * r];
      const up = rand(...THREAD.rises) * (1 + 3.2 * strong);
      const p = this.storm.puff(x, this.land.height(x, z), z, rand(-1, 1.5), up, rand(-1, 1), rand(2, 3.5), rand(11, 19), rand(0.42, 0.7) + 0.25 * strong, rand(16, 25), 0.16 + 0.4 * strong);
      if (p) Object.assign(p, { sink: 0, soon: 7 - 4 * strong, spin: rand(-0.1, 0.1), spice: rand(0.45, 0.95) });
      for (let i = rand(0, 2 * FOOT.many); i > 0.5; i--) {
        const [b, v] = [Math.random() * 2 * Math.PI, rand(...FOOT.runs)];
        const q = this.storm.puff(x, this.land.height(x, z) - 0.6, z, Math.sin(b) * v + 0.8, rand(...FOOT.rises), -Math.cos(b) * v, rand(1.4, 2.4), rand(4, 7), rand(0.35, 0.6), rand(5, 9), 0.3);
        if (q) Object.assign(q, { sink: 0, soon: 3, spin: rand(-0.2, 0.2), spice: rand(0.5, 1) });
      }
    }
  }

  dispose() {
    this.storm.dispose();
  }
}
