import * as THREE from 'three';
import { inflated, json } from '../core/files';

interface ReliefMeta {
  file: string;
  resolution: number;
  extent_m: number;
  min_m: number;
  max_m: number;
  planet_radius_m: number;
}

/**
 * The erg's heights in the browser (8 m per texel, planet curvature included),
 * in three.js axes: x east, y up, z south. Used on the CPU to place the stones
 * and the camera, on the GPU for the sun's shadows and the drifting sand.
 */
export class Relief {
  readonly texture: THREE.DataTexture;
  readonly cell: number;

  private constructor(
    readonly heights: Float32Array<ArrayBuffer>,
    readonly size: number,
    readonly extent: number,
  ) {
    this.cell = extent / size;
    this.texture = new THREE.DataTexture(heights, size, size, THREE.RedFormat, THREE.FloatType);
    this.texture.minFilter = this.texture.magFilter = THREE.NearestFilter;
    this.texture.needsUpdate = true;
  }

  static async load(base: string): Promise<Relief> {
    const meta = await json<ReliefMeta>(`${base}/erg_height.json`);
    const n = meta.resolution;
    const half = n * n;
    const raw = new Uint8Array(await inflated(`${base}/${meta.file}`, 2 * half));
    const span = (meta.max_m - meta.min_m) / 65535;
    const h = new Float32Array(half);
    const cell = meta.extent_m / n;
    let first = 0;
    for (let i = 0; i < n; i++) {
      let v = 0;
      const north = -meta.extent_m / 2 + (i + 0.5) * cell;
      for (let j = 0; j < n; j++) {
        const k = i * n + j;
        const d = raw[k] | (raw[half + k] << 8);
        v = j === 0 ? (first = (first + d) & 0xffff) : (v + d) & 0xffff;
        const east = -meta.extent_m / 2 + (j + 0.5) * cell;
        h[k] = meta.min_m + v * span - (east * east + north * north) / (2 * meta.planet_radius_m);
      }
    }
    return new Relief(h, n, meta.extent_m);
  }

  /** Smooth (Catmull-Rom) height at a point; matches the meshes to a few centimetres on the flats. */
  height(x: number, z: number): number {
    const n = this.size;
    const fx = THREE.MathUtils.clamp((x + this.extent / 2) / this.cell - 0.5, 1, n - 3.001);
    const fy = THREE.MathUtils.clamp((-z + this.extent / 2) / this.cell - 0.5, 1, n - 3.001);
    const j = Math.floor(fx);
    const i = Math.floor(fy);
    const tx = fx - j;
    const ty = fy - i;
    const row = (r: number) => {
      const o = r * n + j;
      return cubic(this.heights[o - 1], this.heights[o], this.heights[o + 1], this.heights[o + 2], tx);
    };
    return cubic(row(i - 1), row(i), row(i + 1), row(i + 2), ty);
  }

  /** The ridge seen from a point in a given direction (radians from north), within `reach` metres. */
  ridge(eye: THREE.Vector3, azimuth: number, reach = 1000, from = 60) {
    const sx = Math.sin(azimuth);
    const sz = -Math.cos(azimuth);
    let best = { slope: -Infinity, distance: from, x: eye.x, y: 0, z: eye.z };
    for (let d = from; d < reach; d += 4) {
      const x = eye.x + sx * d;
      const z = eye.z + sz * d;
      const y = this.height(x, z);
      const slope = (y - eye.y) / d;
      if (slope > best.slope) best = { slope, distance: d, x, y, z };
    }
    return best;
  }
}

function cubic(a: number, b: number, c: number, d: number, t: number) {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}
