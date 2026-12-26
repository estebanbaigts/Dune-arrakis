import * as THREE from 'three';
import { pitVertex } from '../shaders/pit.glsl';

/** The sand one digs in: how wide it is, metres, and in how many cells along a side; how finely it is drawn. */
const ROOM = { wide: 1.28, computer: 256, phone: 160 } as const;
/** The ground around it is drawn with it, so far from its middle, metres: farther than the triangles of the desert are wide. */
const REACH = { computer: 1.7, phone: 2.6, rows: 144 } as const;
/** A hand in the sand, metres: half as wide as its fingers side by side, half as long as what of them is in it. */
const HAND = { wide: 0.044, long: 0.05, ridges: 0.004 } as const;
/** No deeper than that, metres. */
const DEEPEST = 0.1;
/** Dry sand slides from that steep on, rise per metre; how many times one looks at it for a picture. */
const SLIDES = { steep: 0.66, times: 5 } as const;
/** Spice lies in the first so many metres of the sand; grams in a square metre of pure spice. */
const CRUST = { deep: 0.024, grams: 1150 } as const;
/** What the hand cannot hold, it pushes ahead of it, metres. */
const AHEAD = 0.07;
/** One comes back to the same hole if it is that near, metres. */
const SAME = 0.12;

/** What a hand took: cubic metres of sand, grams of spice. */
export interface Taken {
  sand: number;
  spice: number;
}

/**
 * The sand in front of whoever is down on their heels. What a hand takes is gone, what it pushes lies beside it, and
 * what is too steep runs down. Heights in metres over the desert as it was.
 */
export class Pit {
  readonly cells: number;
  readonly cell: number;
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** its middle, east and south; how far the ground of the desert makes room for it, 0: nowhere */
  readonly at: THREE.IUniform<THREE.Vector4>;
  private readonly high: Float32Array;
  /** 0..1: what is left of the spice there */
  private readonly left: Float32Array;
  private readonly told: Uint16Array;
  private readonly picture: THREE.DataTexture;
  /** what may still move: cells, from here to there */
  private readonly moves = { x0: 0, x1: -1, y0: 0, y1: -1, for: 0 };
  /** where the sand is that the hand is in */
  private floor = 0;

  constructor(at: THREE.IUniform<THREE.Vector4>, material: (own: Record<string, THREE.IUniform>, vertex: string) => THREE.ShaderMaterial, phone: boolean) {
    this.at = at;
    const n = (this.cells = phone ? ROOM.phone : ROOM.computer);
    this.cell = ROOM.wide / n;
    this.high = new Float32Array(n * n);
    this.left = new Float32Array(n * n).fill(1);
    this.told = new Uint16Array(2 * n * n);
    this.picture = new THREE.DataTexture(this.told, n, n, THREE.RGFormat, THREE.HalfFloatType);
    this.picture.minFilter = this.picture.magFilter = THREE.LinearFilter;
    this.picture.needsUpdate = true;
    this.reach = phone ? REACH.phone : REACH.computer;
    this.mesh = new THREE.Mesh(this.sheet(), material({ uPitOf: { value: this.picture }, uPitWide: { value: ROOM.wide } }, pitVertex));
    this.mesh.name = 'Pit';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -0.5;
    this.mesh.visible = false;
  }
  private readonly reach: number;

  /** Fine in its middle, where one digs, as coarse as the desert at its border. */
  private sheet() {
    const n = REACH.rows;
    const p = new Float32Array((n + 1) ** 2 * 3);
    const half = ROOM.wide / 2;
    const place = (i: number) => {
      const t = (2 * i) / n - 1;
      const k = 0.8; // that share of the rows is for where one digs
      return Math.abs(t) < k ? (t / k) * half : Math.sign(t) * (half + ((Math.abs(t) - k) / (1 - k)) * (this.reach - half));
    };
    for (let i = 0, k = 0; i <= n; i++) for (let j = 0; j <= n; j++, k += 3) p.set([place(j), 0, place(i)], k);
    const index: number[] = [];
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const a = i * (n + 1) + j;
        index.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setIndex(index);
    return g;
  }

  /** One is about to dig around there: fresh sand, unless one just did. */
  settle(x: number, z: number) {
    const { value } = this.at;
    if (value.w > 0 && Math.hypot(value.x - x, value.y - z) < SAME) return;
    value.set(x, z, this.reach, 1);
    this.high.fill(0);
    this.left.fill(1);
    this.told.fill(0);
    this.picture.needsUpdate = true;
    this.moves.for = 0;
    this.mesh.visible = true;
  }

  /** The wind has closed it. */
  close() {
    this.at.value.w = 0;
    this.mesh.visible = false;
  }

  /** The cell of a place, east and south; its border is never dug. */
  private column(x: number, z: number) {
    const { x: mx, y: mz } = this.at.value;
    return [(x - mx) / this.cell + this.cells / 2, (z - mz) / this.cell + this.cells / 2] as const;
  }

  /** How high the sand is there now, over the desert, metres: the mean of what lies under a palm. */
  height(x: number, z: number, wide = 0.02) {
    const [u, v] = this.column(x, z);
    const r = Math.max(1, Math.round(wide / this.cell));
    let [sum, count] = [0, 0];
    for (let j = Math.floor(v) - r; j <= v + r; j++)
      for (let i = Math.floor(u) - r; i <= u + r; i++) {
        if (i < 0 || j < 0 || i >= this.cells || j >= this.cells) continue;
        sum += this.high[j * this.cells + i];
        count++;
      }
    return count ? sum / count : 0;
  }

  /** What is left of the spice around there, 0..1. */
  share(x: number, z: number, wide: number) {
    const [u, v] = this.column(x, z);
    const r = wide / this.cell;
    let [sum, count] = [0, 0];
    for (let j = Math.max(0, Math.ceil(v - r)); j <= Math.min(this.cells - 1, v + r); j++)
      for (let i = Math.max(0, Math.ceil(u - r)); i <= Math.min(this.cells - 1, u + r); i++) {
        sum += this.left[j * this.cells + i];
        count++;
      }
    return count ? sum / count : 1;
  }

  /** Taken there by other means: so much of it is left, 0..1. */
  spend(x: number, z: number, wide: number, keeps: number) {
    const [u, v] = this.column(x, z);
    const r = wide / this.cell;
    for (let j = Math.max(0, Math.ceil(v - r)); j <= Math.min(this.cells - 1, v + r); j++)
      for (let i = Math.max(0, Math.ceil(u - r)); i <= Math.min(this.cells - 1, u + r); i++) {
        const d = Math.hypot(i - u, j - v) / r;
        if (d < 1) this.left[j * this.cells + i] *= 1 - (1 - keeps) * (1 - d * d);
      }
    this.write(0, this.cells - 1, 0, this.cells - 1);
  }

  /** A hand comes down: it starts from the sand as it lies there. */
  enter(x: number, z: number) {
    this.floor = this.height(x, z, 0.035);
  }

  /**
   * The hand goes from there to there, its fingers that way, `deep` in the sand, metres; it keeps `keeps` of what it moves,
   * as long as it has room for it; `rich`: how much of the sand is spice.
   */
  dig(x0: number, z0: number, x1: number, z1: number, way: number, deep: number, keeps: number, rich: number): Taken {
    const { cell, cells, high, left } = this;
    const long = Math.hypot(x1 - x0, z1 - z0);
    const steps = Math.max(1, Math.ceil(long / cell));
    const [ax, az] = [Math.sin(way), -Math.cos(way)]; // along the fingers
    const [gx, gz] = long > 1e-4 ? [(x1 - x0) / long, (z1 - z0) / long] : [0, 0];
    const r = Math.ceil(Math.hypot(HAND.wide, HAND.long) / cell) + 1;
    const taken: Taken = { sand: 0, spice: 0 };
    for (let s = 1; s <= steps; s++) {
      const [x, z] = [x0 + ((x1 - x0) * s) / steps, z0 + ((z1 - z0) * s) / steps];
      // it follows the sand it comes to
      if (long > 1e-4) this.floor += (this.height(x + gx * AHEAD, z + gz * AHEAD, 0.03) - this.floor) * 0.1;
      const low = this.floor - deep;
      const [u, v] = this.column(x, z);
      let moved = 0;
      for (let j = Math.max(2, Math.floor(v) - r); j <= Math.min(cells - 3, v + r); j++)
        for (let i = Math.max(2, Math.floor(u) - r); i <= Math.min(cells - 3, u + r); i++) {
          const [dx, dz] = [(i + 0.5 - u) * cell, (j + 0.5 - v) * cell];
          const a = (dx * az - dz * ax) / HAND.wide;
          const b = (dx * ax + dz * az) / HAND.long;
          const rim = Math.max(Math.abs(a), Math.abs(b));
          if (rim >= 1) continue;
          const bottom = Math.max(low + rim ** 4 * deep + HAND.ridges * Math.cos(4 * Math.PI * a), -DEEPEST);
          const k = j * cells + i;
          const off = (high[k] - bottom) * 0.65;
          if (off <= 0) continue;
          high[k] -= off;
          moved += off;
          const gives = left[k] * Math.min(off / CRUST.deep, 1) * keeps;
          left[k] -= gives;
          taken.spice += gives;
        }
      taken.sand += moved * keeps;
      this.pile(x + gx * AHEAD, z + gz * AHEAD, moved * (1 - keeps), gx === 0 && gz === 0);
    }
    taken.sand *= cell * cell;
    taken.spice *= cell * cell * CRUST.grams * rich;
    this.stir(Math.min(x0, x1) - 0.16, Math.max(x0, x1) + 0.16, Math.min(z0, z1) - 0.16, Math.max(z0, z1) + 0.16);
    return taken;
  }

  /** Sand falls there: so many metres of it in one cell, spread; `around`: beside a hand that only went down. */
  pile(x: number, z: number, much: number, around = false) {
    if (much <= 0) return;
    const { cell, cells, high } = this;
    const [u, v] = this.column(x, z);
    const r = (around ? 0.085 : 0.05) / cell;
    const shape = (d: number) => (around ? Math.max(0, 1 - ((d - 0.72) / 0.28) ** 2) : (1 - d * d) ** 2);
    let sum = 0;
    const each = (f: (k: number, w: number) => void) => {
      for (let j = Math.max(2, Math.ceil(v - r)); j <= Math.min(cells - 3, v + r); j++)
        for (let i = Math.max(2, Math.ceil(u - r)); i <= Math.min(cells - 3, u + r); i++) {
          const d = Math.hypot(i + 0.5 - u, j + 0.5 - v) / r;
          if (d < 1) f(j * cells + i, shape(d));
        }
    };
    each((_, w) => (sum += w));
    if (sum > 0) each((k, w) => (high[k] += (much * w) / sum));
    this.stir(x - 0.14, x + 0.14, z - 0.14, z + 0.14);
  }

  private stir(x0: number, x1: number, z0: number, z1: number) {
    const m = this.moves;
    const [a, c] = this.column(x0, z0);
    const [b, d] = this.column(x1, z1);
    const [low, most] = [2, this.cells - 3];
    const fresh = m.for <= 0;
    m.x0 = Math.max(low, Math.floor(fresh ? a : Math.min(a, m.x0)));
    m.x1 = Math.min(most, Math.ceil(fresh ? b : Math.max(b, m.x1)));
    m.y0 = Math.max(low, Math.floor(fresh ? c : Math.min(c, m.y0)));
    m.y1 = Math.min(most, Math.ceil(fresh ? d : Math.max(d, m.y1)));
    m.for = 0.9;
  }

  /** A moment further: what is too steep runs down. */
  step(dt: number) {
    const { moves: m, high, cells } = this;
    if (m.for <= 0) return;
    m.for -= dt;
    const most = SLIDES.steep * this.cell;
    const run = (k: number, l: number, far: number) => {
      const over = high[k] - high[l];
      const much = Math.abs(over) - far;
      if (much <= 0) return;
      const goes = Math.sign(over) * much * 0.22;
      high[k] -= goes;
      high[l] += goes;
    };
    for (let t = 0; t < SLIDES.times; t++)
      for (let j = m.y0; j < m.y1; j++)
        for (let i = m.x0; i < m.x1; i++) {
          const k = j * cells + i;
          run(k, k + 1, most);
          run(k, k + cells, most);
          run(k, k + cells + 1, most * Math.SQRT2);
          run(k + 1, k + cells, most * Math.SQRT2);
        }
    this.write(m.x0, m.x1 + 1, m.y0, m.y1 + 1);
  }

  private write(x0: number, x1: number, y0: number, y1: number) {
    const { told, high, left, cells } = this;
    const half = THREE.DataUtils.toHalfFloat;
    for (let j = y0; j <= y1; j++)
      for (let i = x0; i <= x1; i++) {
        const k = j * cells + i;
        told[2 * k] = half(high[k] * 10);
        told[2 * k + 1] = half(1 - left[k]);
      }
    this.picture.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.picture.dispose();
  }
}
