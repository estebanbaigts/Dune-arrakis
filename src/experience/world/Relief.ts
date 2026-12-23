import * as THREE from 'three';

/**
 * The erg as it is seen from afar: a point every eight metres, planet curvature
 * included, in three.js axes (x east, y up, z south). Used on the CPU to place
 * the stones and the camera, on the GPU for the long shadows of the dunes.
 */
export class Relief {
  readonly texture: THREE.DataTexture;
  readonly cell: number;
  /** from the lowest point to the highest one, metres */
  readonly tall: number;

  /** `heights`: first row at the south, first column at the west. */
  constructor(
    readonly heights: Float32Array<ArrayBuffer>,
    readonly size: number,
    readonly extent: number,
  ) {
    this.cell = extent / size;
    this.tall = heights.reduce((a, b) => Math.max(a, b), -Infinity) - heights.reduce((a, b) => Math.min(a, b), Infinity);
    this.texture = new THREE.DataTexture(heights, size, size, THREE.RedFormat, THREE.FloatType);
    this.texture.minFilter = this.texture.magFilter = THREE.NearestFilter;
    this.texture.needsUpdate = true;
  }

  /** Smooth (Catmull-Rom) height at a point; matches the ground to a few centimetres on the flats. */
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
