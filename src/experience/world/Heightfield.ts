import * as THREE from 'three';

export interface HeightfieldMeta {
  file: string;
  resolution: number;
  min_m: number;
  max_m: number;
  /** The meshes are bent by d^2 / 2R around the origin (GN_ErgSurface). */
  planet_radius_m?: number;
}

/**
 * The erg heightfield in the browser (4 m / px, from the Blender pipeline).
 * Used to place and move particles on the sand, and later for the sandworm's
 * interaction with the terrain. Also exposed as a float texture for shaders.
 */
export class Heightfield {
  readonly data: Float32Array;
  readonly texture: THREE.DataTexture;

  constructor(
    raw: ArrayBuffer,
    readonly meta: HeightfieldMeta,
    readonly extent: number,
  ) {
    const n = meta.resolution;
    const u16 = new Uint16Array(raw);
    this.data = new Float32Array(n * n);
    const span = meta.max_m - meta.min_m;
    for (let i = 0; i < n * n; i++) this.data[i] = meta.min_m + (u16[i] / 65535) * span;
    this.texture = new THREE.DataTexture(this.data, n, n, THREE.RedFormat, THREE.FloatType);
    // float32 linear filtering is optional in WebGL2 (mobile GPUs): shaders
    // fetch texels and interpolate themselves (see terrainHeight in WindSand)
    this.texture.magFilter = THREE.NearestFilter;
    this.texture.minFilter = THREE.NearestFilter;
    this.texture.wrapS = this.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.texture.needsUpdate = true;
  }

  static async load(url: string, meta: HeightfieldMeta, extent: number) {
    const buf = await (await fetch(url)).arrayBuffer();
    return new Heightfield(buf, meta, extent);
  }

  /** Surface height at a three.js position (x east, z south), as rendered. */
  heightAt(x: number, z: number): number {
    const r = this.meta.planet_radius_m ?? 6.0e6;
    return this.rawHeightAt(x, z) - (x * x + z * z) / (2 * r);
  }

  /** Height of the heightfield itself, without planet curvature. Bilinear. */
  rawHeightAt(x: number, z: number): number {
    const n = this.meta.resolution;
    const step = this.extent / n;
    const fx = (x + this.extent / 2) / step - 0.5;
    const fy = (-z + this.extent / 2) / step - 0.5;
    const i0 = Math.min(Math.max(Math.floor(fy), 0), n - 2);
    const j0 = Math.min(Math.max(Math.floor(fx), 0), n - 2);
    const ty = Math.min(Math.max(fy - i0, 0), 1);
    const tx = Math.min(Math.max(fx - j0, 0), 1);
    const d = this.data;
    const a = d[i0 * n + j0];
    const b = d[i0 * n + j0 + 1];
    const c = d[(i0 + 1) * n + j0];
    const e = d[(i0 + 1) * n + j0 + 1];
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + e * tx) * ty;
  }

  /**
   * How much a point is a crest exposed to the wind: high, convex, with the
   * slope falling away downwind (+x). That is where spindrift tears off.
   */
  crestScore(x: number, z: number): number {
    const s = 10;
    const h = this.heightAt(x, z);
    const around =
      (this.heightAt(x + s, z) + this.heightAt(x - s, z) + this.heightAt(x, z + s) + this.heightAt(x, z - s)) / 4;
    const convex = h - around;
    const lee = this.heightAt(x - s, z) - this.heightAt(x + s * 2, z); // drops downwind
    return Math.max(0, convex * 0.8) * Math.max(0, Math.min(1, lee / 6));
  }
}
