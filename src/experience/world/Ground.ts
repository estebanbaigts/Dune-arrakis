import * as THREE from 'three';
import type { Heights, Land } from './Land';

/** Squares of ground: 16 m for the smallest, each size twice the one before. */
const PATCH = 16;
const SIZES = 12;
const MOST = 1400;
/** Squares of the first size are drawn up to this distance, metres. */
const REACH = 90;
/** A sand, given what its vertices need. */
type Material = (own: Record<string, THREE.IUniform>) => THREE.ShaderMaterial;

/**
 * The sand under the visitor's feet and as far as they see, in one piece.
 * Squares of triangles are laid on the heights of the desert (`Land`), small
 * near the eye and larger and larger away from it, and each one melts into the
 * next size before it is replaced: nothing to load on the way, nothing pops.
 */
export class Ground {
  /** all of it */
  readonly mesh: THREE.Mesh;
  /** the squares where the sand is lit in another way: around the sietch, once it is there */
  other: THREE.Mesh | null = null;
  /** are these squares lit in that way? x, z: their middle; half: half their side */
  private there: ((x: number, z: number, half: number) => boolean) | null = null;
  /** squares drawn, and triangles in them */
  get squares() {
    return this.lists[0].count + this.lists[1].count;
  }
  get triangles() {
    return this.squares * 2 * this.cells * this.cells;
  }
  private readonly lists: [Squares, Squares];
  private readonly near: Bounds;
  private readonly around: Bounds;
  private readonly frustum = new THREE.Frustum();
  private readonly seen = new THREE.Matrix4();
  private readonly eye = new THREE.Vector3();
  private readonly box = new THREE.Box3();

  /** `cells`: triangles along the side of a square, by two. `material`: given what its vertices need. */
  constructor(private readonly land: Land, material: Material, private readonly cells: number) {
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
    const position = new THREE.BufferAttribute(corners, 3);
    const triangles = new THREE.BufferAttribute(new Uint16Array(index), 1);
    this.lists = [new Squares(position, triangles), new Squares(position, triangles)];
    this.mesh = this.laid(this.lists[0], material);
  }

  private laid(squares: Squares, material: Material) {
    const mesh = new THREE.Mesh(squares.geometry, material({ uCells: { value: this.cells }, uReach: { value: REACH } }));
    mesh.name = 'Ground';
    mesh.frustumCulled = false;
    return mesh;
  }

  /** From now on, the squares that are `there` are drawn with another sand. */
  split(material: Material, there: (x: number, z: number, half: number) => boolean) {
    this.other = this.laid(this.lists[1], material);
    this.there = there;
    this.other.visible = false;
    return this.other;
  }

  /** The sand has changed around there, as far as `reach`, metres. */
  renew(x: number, z: number, reach: number) {
    this.near.renew(x, z, reach);
  }

  /** Chooses the squares for this eye. */
  update(camera: THREE.PerspectiveCamera) {
    this.seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.seen);
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    for (const l of this.lists) l.count = 0;
    this.visit(0, 0, (PATCH * 2 ** (SIZES - 1)) / 2, SIZES - 1);
    for (const l of this.lists) l.told();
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
      if (this.squares < MOST) this.lists[this.other?.visible && this.there!(x, z, half) ? 1 : 0].add(x - half, z - half, 2 * half, size);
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
    for (const l of this.lists) l.geometry.dispose();
    for (const m of [this.mesh, this.other]) (m?.material as THREE.Material | undefined)?.dispose();
  }
}

/** Squares of ground drawn at once: their corner (x, z), their side in metres, their rank. */
class Squares {
  readonly geometry = new THREE.InstancedBufferGeometry();
  count = 0;
  private readonly all = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage);

  constructor(corners: THREE.BufferAttribute, triangles: THREE.BufferAttribute) {
    this.geometry.setAttribute('position', corners);
    this.geometry.setIndex(triangles);
    this.geometry.setAttribute('square', this.all);
    this.geometry.instanceCount = 0;
  }

  add(x: number, z: number, side: number, rank: number) {
    this.all.setXYZW(this.count++, x, z, side, rank);
  }

  told() {
    this.all.clearUpdateRanges();
    if (this.count) this.all.addUpdateRange(0, this.count * 4);
    this.all.needsUpdate = this.count > 0;
    this.geometry.instanceCount = this.count;
  }
}

/** Lowest and highest point of every square, from the smallest to the whole relief. */
class Bounds {
  private readonly levels: { n: number; lo: Float32Array; hi: Float32Array }[] = [];

  constructor(private readonly heights: Heights) {
    const n = Math.round(heights.extent / Math.max(PATCH, 2 * heights.cell));
    for (let m = n; m >= 1; m /= 2) this.levels.push({ n: m, lo: new Float32Array(m * m), hi: new Float32Array(m * m) });
    this.measure(0, 0, n - 1, n - 1);
  }

  /** The same again, around there only. */
  renew(x: number, z: number, reach: number) {
    const { extent } = this.heights;
    const { n } = this.levels[0];
    const cell = (v: number) => THREE.MathUtils.clamp(Math.floor((v / extent + 0.5) * n), 0, n - 1);
    this.measure(cell(x - reach), cell(-z - reach), cell(x + reach), cell(-z + reach));
  }

  /** The squares of the smallest size from one to another, east and north, then those they are in. */
  private measure(j0: number, i0: number, j1: number, i1: number) {
    const { heights } = this;
    const { size } = heights;
    const [{ n, lo, hi }] = this.levels;
    const k = size / n;
    const [min, step] = heights.scale;
    const h = heights.levels[0];
    // the surface also passes between the points of two squares: give each one some room
    const room = 0.8 * heights.cell;
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        let [a, b] = [Infinity, -Infinity];
        for (let r = i * k; r < (i + 1) * k; r++)
          for (let c = r * size + j * k, end = c + k; c < end; c++) {
            const v = h[c];
            if (v < a) a = v;
            if (v > b) b = v;
          }
        lo[i * n + j] = min + a * step - room;
        hi[i * n + j] = min + b * step + room;
      }
    for (let l = 1; l < this.levels.length; l++) {
      const [from, to] = [this.levels[l - 1], this.levels[l]];
      for (let i = i0 >> l; i <= i1 >> l; i++)
        for (let j = j0 >> l; j <= j1 >> l; j++) {
          const q = 2 * i * from.n + 2 * j;
          to.lo[i * to.n + j] = Math.min(from.lo[q], from.lo[q + 1], from.lo[q + from.n], from.lo[q + from.n + 1]);
          to.hi[i * to.n + j] = Math.max(from.hi[q], from.hi[q + 1], from.hi[q + from.n], from.hi[q + from.n + 1]);
        }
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
