import * as THREE from 'three';
import { printVertex } from '../shaders/print.glsl';

/** So many steps are kept, on a computer and on a phone: more than a kilometre of them. */
const MOST = { computer: 1600, phone: 700 } as const;
/** Seconds: the wind begins to fill one, then it is gone. */
export const LASTS = { fades: 240, gone: 480 } as const;
/** Farther than that, metres, nobody could tell one; they are chosen again once the eye has moved so far. */
const SEEN = { computer: 170, phone: 90, moves: 6 } as const;
/** Rows of the small piece of ground each one is drawn on. */
const ROWS = { computer: [4, 6], phone: [2, 4] } as const;

/** One step in the sand. */
export interface Tread {
  /** the middle of the sole, east and south; the way it points, radians, 0 the north */
  x: number;
  z: number;
  way: number;
  left: boolean;
  /** how deep it is, how far that foot was dragged to it, metres */
  deep: number;
  drag: number;
}

type Sand = (own: Record<string, THREE.IUniform>, vertex: string) => THREE.ShaderMaterial;

/**
 * The steps of whoever walks in the desert: each a small piece of the same sand, laid where a boot came down, with what
 * that boot did to it. The oldest ones make room for the new ones, and the wind closes them all.
 */
export class Prints {
  readonly group = new THREE.Group();
  /** how many there are; how many are drawn */
  count = 0;
  drawn = 0;
  /** the time it is, seconds */
  private now = 0;
  private next = 0;
  private readonly most: number;
  private readonly place: Float32Array;
  private readonly shape: Float32Array;
  private readonly lasts = { value: new THREE.Vector3(0, LASTS.fades, LASTS.gone) };
  private readonly sheets: Sheet[] = [];
  private readonly eye = new THREE.Vector3(Infinity, 0, 0);
  private fresh = false;
  /** in the shade of the sietch, the sand is lit in another way: is it there? */
  private there: ((x: number, z: number) => boolean) | null = null;

  constructor(sand: Sand, private readonly phone: boolean) {
    this.most = phone ? MOST.phone : MOST.computer;
    this.place = new Float32Array(4 * this.most);
    this.shape = new Float32Array(4 * this.most);
    this.group.name = 'Prints';
    this.add(sand);
  }

  private add(sand: Sand) {
    const sheet = new Sheet('Prints', sand({ uLasts: this.lasts }, printVertex), this.phone ? ROWS.phone : ROWS.computer, this.most, ['place', 'shape'], -1);
    sheet.mesh.renderOrder = 0.2; // over the ground, and over the hole a hand digs in it
    this.sheets.push(sheet);
    this.group.add(sheet.mesh);
    return sheet.mesh;
  }

  /** Where it says so, they are in that other sand. */
  split(sand: Sand, there: (x: number, z: number) => boolean) {
    this.there = there;
    this.fresh = true;
    return this.add(sand);
  }

  /** A boot comes down. */
  tread({ x, z, way, left, deep, drag }: Tread) {
    const k = 4 * this.next;
    this.place.set([x, z, Math.sin(way), Math.cos(way)], k);
    this.shape.set([left ? -1 : 1, deep, drag, this.now], k);
    this.next = (this.next + 1) % this.most;
    this.count = Math.min(this.count + 1, this.most);
    this.fresh = true;
  }

  /** The one that is so many steps old: where it is, how deep, how far that foot was dragged. */
  last(back = 0) {
    if (back >= this.count) return null;
    const k = 4 * ((this.next - 1 - back + 2 * this.most) % this.most);
    const [x, z, sin, cos] = this.place.subarray(k, k + 4);
    const [side, deep, drag, at] = this.shape.subarray(k, k + 4);
    return { x, z, way: Math.atan2(sin, cos), left: side < 0, deep, drag, age: this.now - at };
  }

  /** Smooth sand again. */
  clear() {
    this.count = this.next = 0;
    this.fresh = true;
  }

  step(dt: number) {
    this.now += dt;
    this.lasts.value.x = this.now;
  }

  /** Chooses the ones this eye may see. */
  draw(eye: Readonly<THREE.Vector3>) {
    if (!this.fresh && eye.distanceTo(this.eye) < SEEN.moves) return;
    this.fresh = false;
    this.eye.copy(eye);
    const far = (this.phone ? SEEN.phone : SEEN.computer) + SEEN.moves;
    const { place, shape, sheets, there, now } = this;
    for (const s of sheets) s.count = 0;
    this.drawn = 0;
    for (let i = 0; i < this.count; i++) {
      const [x, z] = [place[4 * i], place[4 * i + 1]];
      if (now - shape[4 * i + 3] > LASTS.gone || Math.hypot(x - eye.x, z - eye.z) > far) continue;
      sheets[there?.(x, z) ? 1 : 0].put([place, shape], 4 * i);
      this.drawn++;
    }
    for (const s of sheets) s.told();
  }

  dispose() {
    for (const s of this.sheets) s.dispose();
  }
}

/** Pieces of ground that lie in the same sand, drawn at once: `names`, four numbers each, say where and how. Across they go from -1 to 1; ahead, from `back` to 1. */
export class Sheet {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  count = 0;
  private readonly told_: THREE.InstancedBufferAttribute[];

  constructor(name: string, material: THREE.ShaderMaterial, [across, along]: readonly [number, number], most: number, names: readonly string[], back: -1 | 0) {
    const g = new THREE.InstancedBufferGeometry();
    const corners: number[] = [];
    const index: number[] = [];
    for (let i = 0; i <= along; i++) for (let j = 0; j <= across; j++) corners.push((2 * j) / across - 1, 0, back + ((1 - back) * i) / along);
    for (let i = 0; i < along; i++)
      for (let j = 0; j < across; j++) {
        const a = i * (across + 1) + j;
        index.push(a, a + 1, a + across + 1, a + 1, a + across + 2, a + across + 1);
      }
    g.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3));
    g.setIndex(index);
    this.told_ = names.map((n) => {
      const own = new THREE.InstancedBufferAttribute(new Float32Array(4 * most), 4).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(n, own);
      return own;
    });
    g.instanceCount = 0;
    material.depthWrite = false;
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.name = name;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  put(from: readonly Float32Array[], k: number) {
    from.forEach((all, n) => {
      const { array } = this.told_[n];
      for (let i = 0; i < 4; i++) array[4 * this.count + i] = all[k + i];
    });
    this.count++;
  }

  told() {
    this.mesh.visible = this.count > 0;
    this.mesh.geometry.instanceCount = this.count;
    for (const a of this.told_) {
      a.clearUpdateRanges();
      if (this.count) a.addUpdateRange(0, 4 * this.count);
      a.needsUpdate = this.count > 0;
    }
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
