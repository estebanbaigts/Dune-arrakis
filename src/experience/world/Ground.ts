import * as THREE from 'three';
import type { Heights, Land } from './Land';

/** Squares of ground: 16 m for the smallest, each size twice the one before. */
const PATCH = 16;
const SIZES = 12;
const MOST = 1400;
/** Squares of the first size are drawn up to this distance, metres. */
const REACH = 90;

/**
 * The sand under the visitor's feet and as far as they see, in one piece.
 * Squares of triangles are laid on the heights of the desert (`Land`), small
 * near the eye and larger and larger away from it, and each one melts into the
 * next size before it is replaced: nothing to load on the way, nothing pops.
 */
export class Ground {
  readonly mesh: THREE.Mesh;
  /** squares drawn, and triangles in them */
  squares = 0;
  get triangles() {
    return this.squares * 2 * this.cells * this.cells;
  }
  private readonly patches: THREE.InstancedBufferAttribute;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly near: Bounds;
  private readonly around: Bounds;
  private readonly frustum = new THREE.Frustum();
  private readonly seen = new THREE.Matrix4();
  private readonly eye = new THREE.Vector3();
  private readonly box = new THREE.Box3();

  /** `cells`: triangles along the side of a square, by two. `material`: given what its vertices need. */
  constructor(private readonly land: Land, material: (own: Record<string, THREE.IUniform>) => THREE.ShaderMaterial, private readonly cells: number) {
    this.near = new Bounds(land.erg);
    this.around = new Bounds(land.country);
    const n = cells;
    const corners = new Float32Array((n + 1) * (n + 1) * 3);
    for (let i = 0, k = 0; i <= n; i++) for (let j = 0; j <= n; j++, k += 3) corners.set([j, 0, i], k);
    const index: number[] = [];
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const a = i * (n + 1) + j;
        // the diagonals turn one way then the other: the squares show no grain
        if ((i + j) % 2) index.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
        else index.push(a, a + n + 1, a + n + 2, a, a + n + 2, a + 1);
      }
    this.geometry.setAttribute('position', new THREE.BufferAttribute(corners, 3));
    this.geometry.setIndex(index);
    this.patches = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('square', this.patches);
    this.geometry.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.geometry, material({ uCells: { value: n }, uReach: { value: REACH } }));
    this.mesh.name = 'Ground';
    this.mesh.frustumCulled = false;
  }

  /** Chooses the squares for this eye. */
  update(camera: THREE.PerspectiveCamera) {
    this.seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.seen);
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    this.squares = 0;
    this.visit(0, 0, (PATCH * 2 ** (SIZES - 1)) / 2, SIZES - 1);
    this.patches.clearUpdateRanges();
    this.patches.addUpdateRange(0, this.squares * 4);
    this.patches.needsUpdate = true;
    this.geometry.instanceCount = this.squares;
  }

  /** x, z: middle of the square; half: half its side. */
  private visit(x: number, z: number, half: number, size: number) {
    const inside = Math.max(Math.abs(x), Math.abs(z)) + half <= this.land.erg.extent / 2;
    const [lo, hi] = (inside ? this.near : this.around).of(x, z, half);
    const drop = (Math.abs(x) + half) ** 2 + (Math.abs(z) + half) ** 2;
    // the corners of the triangles fall on the points of the relief, half a step further east and south
    const step = this.land.erg.cell / 2;
    const [sunk, risen] = this.land.heave.room(x, z, half);
    this.box.min.set(x - half + step, lo + sunk - drop / (2 * this.land.radius) - 1, z - half + step);
    this.box.max.set(x + half + step, hi + risen + 1, z + half + step);
    if (!this.frustum.intersectsBox(this.box)) return;
    if (size === 0 || this.box.distanceToPoint(this.eye) > REACH * 2 ** (size - 1)) {
      if (this.squares < MOST) this.patches.setXYZW(this.squares++, x - half, z - half, 2 * half, size);
      return;
    }
    // the nearest quarter first: what it hides is not drawn twice
    const h = half / 2;
    const [ex, ez] = [this.eye.x > x ? 1 : -1, this.eye.z > z ? 1 : -1];
    this.visit(x + ex * h, z + ez * h, h, size - 1);
    const sideways = Math.abs(this.eye.x - x) < Math.abs(this.eye.z - z);
    this.visit(x + (sideways ? -ex : ex) * h, z + (sideways ? ez : -ez) * h, h, size - 1);
    this.visit(x + (sideways ? ex : -ex) * h, z + (sideways ? -ez : ez) * h, h, size - 1);
    this.visit(x - ex * h, z - ez * h, h, size - 1);
  }

  dispose() {
    this.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/** Lowest and highest point of every square, from the smallest to the whole relief. */
class Bounds {
  private readonly levels: { n: number; lo: Float32Array; hi: Float32Array }[] = [];

  constructor(private readonly heights: Heights) {
    const side = Math.max(PATCH, 2 * heights.cell);
    const n = Math.round(heights.extent / side);
    const k = heights.size / n;
    const [min, step] = heights.scale;
    const h = heights.levels[0];
    const lo = new Float32Array(n * n).fill(Infinity);
    const hi = new Float32Array(n * n).fill(-Infinity);
    const size = heights.size;
    for (let i = 0; i < size; i++) {
      const row = Math.floor(i / k) * n;
      for (let j = 0; j < size; j++) {
        const c = row + Math.floor(j / k);
        const v = h[i * size + j];
        if (v < lo[c]) lo[c] = v;
        if (v > hi[c]) hi[c] = v;
      }
    }
    // the surface also passes between the points of two squares: give each one some room
    const room = 0.8 * heights.cell;
    for (let c = 0; c < n * n; c++) {
      lo[c] = min + lo[c] * step - room;
      hi[c] = min + hi[c] * step + room;
    }
    this.levels.push({ n, lo, hi });
    for (let m = n / 2; m >= 1; m /= 2) {
      const from = this.levels[this.levels.length - 1];
      const [a, b] = [new Float32Array(m * m), new Float32Array(m * m)];
      for (let i = 0; i < m; i++)
        for (let j = 0; j < m; j++) {
          const q = [2 * i * from.n + 2 * j, 2 * i * from.n + 2 * j + 1, (2 * i + 1) * from.n + 2 * j, (2 * i + 1) * from.n + 2 * j + 1];
          a[i * m + j] = Math.min(...q.map((c) => from.lo[c]));
          b[i * m + j] = Math.max(...q.map((c) => from.hi[c]));
        }
      this.levels.push({ n: m, lo: a, hi: b });
    }
  }

  of(x: number, z: number, half: number): [number, number] {
    const { extent } = this.heights;
    const level = this.levels[Math.min(Math.max(Math.round(Math.log2((2 * half * this.levels[0].n) / extent)), 0), this.levels.length - 1)];
    const { n, lo, hi } = level;
    const j = Math.min(Math.max(Math.floor(((x + extent / 2) / extent) * n), 0), n - 1);
    const i = Math.min(Math.max(Math.floor(((extent / 2 - z) / extent) * n), 0), n - 1);
    return [lo[i * n + j], hi[i * n + j]];
  }
}
