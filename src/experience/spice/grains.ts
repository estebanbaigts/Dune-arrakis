import * as THREE from 'three';
import { model, raw } from '../core/files';

/** Points of a grain, near and far. */
export const NET = [42, 12] as const;
/** Faces of a clear grain that may flash. */
export const FACES = 12;
/** The grains, a row of the picture after the other. */
const ROW = 256;

/** Seven round quartz, eight broken ambers, four thin scales: the order in which the shaders know them. */
const QUARTZ = 7;
const NAMES = [
  ...Array.from({ length: QUARTZ }, (_, i) => `Quartz_${i + 1}`),
  ...Array.from({ length: 8 }, (_, i) => `Spice_${i + 1}`),
  ...Array.from({ length: 4 }, (_, i) => `Flake_${i + 1}`),
];

/** The first words of grains.bin. Millimetres, z up, the wind towards +x. */
export interface GrainsFile {
  /** the square that goes on without a seam, and how far beyond the middle of its block a grain may lie */
  side: number;
  reach: number;
  grains: number;
  /** grains in a block; where each block lies, and how wide it is */
  block: number;
  blocks: [x: number, y: number, radius: number][];
  low: number;
  high: number;
  radius: number;
  /** directions of the sun for which it is known how high the neighbours stand */
  suns: number;
}

const table = (data: Float32Array<ArrayBuffer>, width: number, height: number) =>
  Object.assign(new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType), { needsUpdate: true });

/** What Blender knows of the grains: where the 24 700 that can be seen came to rest, and their nineteen shapes. */
export class Grains {
  /** where they lie, and how large they are; then a number of their own, how open to the sky, what hides the sun from them */
  readonly place: THREE.DataTexture;
  readonly more: THREE.DataTexture;
  /** the points of each shape, near and far, all on the same net; the faces of the clear ones */
  readonly nets: { shapes: THREE.DataTexture; index: number[] }[];
  readonly faces: THREE.DataTexture;

  static async load(base: string) {
    const [{ scene }, bin] = await Promise.all([model(`${base}/spice.glb`, true), raw(`${base}/grains.bin`, true)]);
    const shapes = new Map<string, THREE.BufferGeometry>();
    scene.traverse((o) => {
      if (o instanceof THREE.Mesh) shapes.set(o.name, o.geometry as THREE.BufferGeometry);
    });
    return new Grains(bin, shapes);
  }

  readonly file: GrainsFile;
  private readonly lines: Uint8Array;

  private constructor(bin: ArrayBuffer, shapes: Map<string, THREE.BufferGeometry>) {
    const size = new DataView(bin).getUint32(0, true);
    const file = (this.file = JSON.parse(new TextDecoder().decode(new Uint8Array(bin, 4, size))) as GrainsFile);
    const { grains: n, suns } = file;
    const rows = Math.ceil(n / ROW);
    const place = new Uint16Array(4 * ROW * rows);
    place.set(new Uint16Array(bin, 4 + size, 4 * n));
    this.place = Object.assign(new THREE.DataTexture(place, ROW, rows, THREE.RGBAIntegerFormat, THREE.UnsignedShortType), { internalFormat: 'RGBA16UI', needsUpdate: true });
    this.lines = new Uint8Array(bin, 4 + size + 8 * n, n * suns);
    const own = new Uint8Array(bin, 4 + size + n * (8 + suns), 2 * n);
    const more = new Uint8Array(4 * ROW * rows);
    for (let i = 0; i < n; i++) [more[4 * i], more[4 * i + 1]] = [own[2 * i], own[2 * i + 1]];
    this.more = new THREE.DataTexture(more, ROW, rows, THREE.RGBAFormat);
    this.nets = NET.map((points, far) => {
      const of = (name: string) => shapes.get(far ? `${name}_far` : name)!;
      const px = new Float32Array(NAMES.length * 2 * points * 4);
      NAMES.forEach((name, s) => {
        const { position, normal } = of(name).attributes;
        [position, normal].forEach((a, row) => {
          for (let i = 0; i < points; i++) px.set([a.getX(i), -a.getZ(i), a.getY(i), 0], 4 * ((2 * s + row) * points + i)); // back to the axes of Blender
        });
      });
      return { shapes: table(px, points, 2 * NAMES.length), index: [...of(NAMES[0]).index!.array] };
    });
    const faces = new Float32Array(4 * FACES * NAMES.length);
    NAMES.forEach((name, s) => s >= QUARTZ && flat(shapes.get(name)!).forEach((f, i) => faces.set(f, 4 * (s * FACES + i))));
    this.faces = table(faces, FACES, NAMES.length);
  }

  /** How high the neighbours stand between each grain and a sun on that side, radians from the wind, anticlockwise. */
  aim(azimuth: number) {
    const { suns, grains: n } = this.file;
    const w = (azimuth / (2 * Math.PI)) * suns;
    const i = Math.floor(w);
    const f = w - i;
    const [a, b] = [i, i + 1].map((k) => ((k % suns) + suns) % suns);
    const { data } = this.more.image as { data: Uint8Array };
    for (let k = 0; k < n; k++) data[4 * k + 2] = this.lines[k * suns + a] * (1 - f) + this.lines[k * suns + b] * f;
    this.more.needsUpdate = true;
  }

  dispose() {
    [this.place, this.more, this.faces, ...this.nets.map((n) => n.shapes)].forEach((t) => t.dispose());
  }
}

/** The flat faces of a shape, the largest first: the way each looks, and its area. */
function flat({ attributes: { position: p }, index }: THREE.BufferGeometry) {
  const corner = (i: number) => new THREE.Vector3(p.getX(i), -p.getZ(i), p.getY(i));
  const { array } = index!;
  const each: { n: THREE.Vector3; area: number }[] = [];
  for (let t = 0; t < array.length; t += 3) {
    const a = corner(array[t]);
    const n = corner(array[t + 1]).sub(a).cross(corner(array[t + 2]).sub(a));
    const area = n.length() / 2;
    if (area > 1e-5) each.push({ n: n.normalize(), area });
  }
  // the triangles that lean the same way make one face
  const faces: { n: THREE.Vector3; sum: THREE.Vector3; area: number }[] = [];
  for (const { n, area } of each.sort((a, b) => b.area - a.area)) {
    const f = faces.find((q) => q.n.dot(n) > 0.965);
    if (f) {
      f.sum.addScaledVector(n, area);
      f.area += area;
      f.n.copy(f.sum).normalize();
    } else faces.push({ n: n.clone(), sum: n.clone().multiplyScalar(area), area });
  }
  return faces.sort((a, b) => b.area - a.area).slice(0, FACES).map(({ n, area }) => [n.x, n.y, n.z, area]);
}
