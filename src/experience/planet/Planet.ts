import * as THREE from 'three';
import type { Region } from '../../content/regions';
import { json, raw } from '../core/files';
import { planetFragment, planetVertex, rimFragment, rimVertex, starFragment, starVertex } from '../shaders/planet.glsl';

type Three = readonly [number, number, number];
/** A region as Blender filmed it: where it is, from where one sees it, the sun it was lit by. */
export interface Place {
  lat: number;
  lon: number;
  /** how wide it is, kilometres; how many times too high its relief is; how thick its air; the exposure; the lens, millimetres */
  wide: number;
  tall: number;
  thin: number;
  stops: number;
  lens: number;
  middle: Three;
  east: Three;
  north: Three;
  eye: Three;
  to: Three;
  sun: Three;
}
interface Told {
  /** metres between two heights that can be written; the lowest one, kilometres; how many times too high it is from space; how thick the storms */
  step: number;
  low: number;
  tall: number;
  dust: number;
  storm: { at: [number, number] };
  credits: string[];
  regions: Record<Region, Place>;
}

/** The planet is a ball of radius 1; that many kilometres. */
export const KM = 6000;
const RAD = Math.PI / 180;
/** Points along the side of a region, and of one of the six faces of the dust. */
const OWN = 512;
/** A region hides that much of the coarse ground under it, for its half width. */
const HOLE = 0.494;
/** Nobody stands on that side of it as soon as it is so near its edge; the name of a region is there in full a little farther in. */
const EDGE = [0.05, 0.25] as const;
/** A finger that lands so near the middle of a region means it, kilometres at least, and for its width. */
const MEANS = { least: 330, wide: 0.75 } as const;
/** The great storm sways: how far, radians, how fast, radians per second. */
const STORM = { far: 0.55, fast: 0.035 } as const;

export const toward = (lat: number, lon: number, r = 1) =>
  new THREE.Vector3(Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.cos(lon * RAD)).multiplyScalar(r);

const picture = async (url: string) => createImageBitmap(new Blob([await raw(url)], { type: 'image/webp' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });

/** Heights: gzip, low bytes then high bytes, each point less the one before it on its row. A server may already have opened them. */
async function heights(url: string, side: number, { step, low }: Told) {
  let b = new Uint8Array(await raw(url));
  if (b[0] === 0x1f && b[1] === 0x8b) b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const n = b.length / 2;
  if (n % (side * side)) throw new Error(`${url}: ${n} heights`);
  const out = new Uint16Array(n);
  for (let k = 0, h = 0; k < n; k++) {
    if (k % side === 0) h = 0;
    h = (h + (b[k] | (b[k + n] << 8))) & 65535;
    out[k] = THREE.DataUtils.toHalfFloat(low + (h * step) / 1000);
  }
  return out;
}

/** The six faces of a cube blown into a ball, n squares a side. */
function ball(n: number) {
  const points = new Float32Array(6 * (n + 1) ** 2 * 3);
  const index = new Uint32Array(36 * n * n);
  const angle = (k: number) => Math.tan(((2 * k) / n - 1) * (Math.PI / 4));
  let [p, q] = [0, 0];
  for (let f = 0; f < 6; f++)
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n; j++, p += 3) {
        const [s, t] = [angle(j), angle(i)];
        const v = [[1, -t, -s], [-1, -t, s], [s, 1, t], [s, -1, -t], [s, -t, 1], [-s, -t, -1]][f];
        const long = Math.hypot(...v);
        points.set(v.map((x) => x / long), p);
        if (i === n || j === n) continue;
        const [a, c] = [p / 3, p / 3 + n + 1];
        index.set([a, c, a + 1, a + 1, c, c + 1], q);
        q += 6;
      }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(points, 3)).setIndex(new THREE.BufferAttribute(index, 1));
}

/** A region: a square of the ball, n squares a side. */
function square(r: Place, n: number) {
  const [points, places, index] = [new Float32Array((n + 1) ** 2 * 3), new Float32Array((n + 1) ** 2 * 2), new Uint32Array(6 * n * n)];
  const [middle, east, north] = [r.middle, r.east, r.north].map((v) => new THREE.Vector3(...v));
  const v = new THREE.Vector3();
  for (let i = 0, k = 0, q = 0; i <= n; i++)
    for (let j = 0; j <= n; j++, k++) {
      v.copy(middle).addScaledVector(east, ((j / n - 0.5) * r.wide) / KM).addScaledVector(north, ((0.5 - i / n) * r.wide) / KM).normalize().toArray(points, 3 * k);
      places.set([j / n, i / n], 2 * k);
      if (i === n || j === n) continue;
      index.set([k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2], q);
      q += 6;
    }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(points, 3)).setAttribute('uv', new THREE.BufferAttribute(places, 2)).setIndex(new THREE.BufferAttribute(index, 1));
}

/** Stars where chance puts them, always the same. */
function stars(n: number) {
  const [points, star] = [new Float32Array(3 * n), new Float32Array(2 * n)];
  let seed = 7;
  const any = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < n; k++) {
    const [y, a] = [2 * any() - 1, 2 * Math.PI * any()];
    const w = Math.sqrt(1 - y * y);
    points.set([w * Math.cos(a), y, w * Math.sin(a)], 3 * k);
    star.set([0.28 + 1.6 * any() ** 12, any()], 2 * k);
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(points, 3)).setAttribute('star', new THREE.BufferAttribute(star, 2));
}

const cube = (images: unknown[], more: Partial<THREE.CubeTexture>) =>
  Object.assign(new THREE.CubeTexture(images as HTMLImageElement[]), { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, needsUpdate: true, ...more });

type RegionMesh = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

/** Ocrane from space: a ball of radius 1, north towards +y, with its air, its storms and its stars; and each region from close by, once it is asked for. */
export class Planet {
  readonly root = new THREE.Group();
  private readonly shared;
  private readonly hole = { uC: { value: new THREE.Vector3() }, uE: { value: new THREE.Vector3() }, uN: { value: new THREE.Vector3() }, uHole: { value: 0 } };
  private readonly defines: Record<string, unknown>;
  private readonly fetched = new Map<Region, Promise<RegionMesh>>();
  private shown: RegionMesh | null = null;
  private clock = 0;
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();

  static async load(base: string, renderer: THREE.WebGLRenderer, phone: boolean) {
    const more = phone ? '_light' : '';
    const side = phone ? 512 : 1024;
    const told = await json<Told>(`${base}/planet.json`);
    const [relief, dust, ...faces] = await Promise.all([
      heights(`${base}/relief${more}.bin`, side, told),
      picture(`${base}/dust.webp`),
      ...[0, 1, 2, 3, 4, 5].map((f) => picture(`${base}/colour_${f}${more}.webp`)),
    ]);
    const cut = await Promise.all([0, 1, 2, 3, 4, 5].map((f) => createImageBitmap(dust, (f % 3) * OWN, f > 2 ? OWN : 0, OWN, OWN)));
    dust.close();
    return new Planet(base, renderer, phone, told, side, relief, cut, faces);
  }

  private constructor(private readonly base: string, private readonly renderer: THREE.WebGLRenderer, private readonly phone: boolean, private readonly told: Told, side: number, relief: Uint16Array<ArrayBuffer>, dust: ImageBitmap[], faces: ImageBitmap[]) {
    const { FloatType: _, HalfFloatType, RedFormat, LinearFilter } = THREE;
    const levels = [0, 1, 2, 3, 4, 5].map((f) => Object.assign(new THREE.DataTexture(relief.subarray(f * side * side, (f + 1) * side * side), side, side, RedFormat, HalfFloatType), { needsUpdate: true }));
    const shared = (this.shared = {
      uSun: { value: toward(22, -40) },
      uThin: { value: 1 },
      uStops: { value: 1.2 },
      uLinear: { value: 0 },
      uTall: { value: told.tall },
      uMap: { value: 0 },
      uTurned: { value: 0 },
      uThick: { value: told.dust },
      uStorm: { value: toward(...told.storm.at) },
      uPixel: { value: 1 },
      uHeight: { value: cube(levels, { format: RedFormat, type: HalfFloatType, generateMipmaps: false, minFilter: LinearFilter }) },
      uColour: { value: cube(faces, { colorSpace: THREE.SRGBColorSpace, anisotropy: this.grain }) },
      uDust: { value: cube(dust, {}) },
    });
    this.defines = { STEPS: phone ? 8 : 12, SHADOW: phone ? 0 : 6, CELL: (Math.PI / 2 / side).toFixed(6) };
    const sky = new THREE.Points(stars(2600), new THREE.ShaderMaterial({ uniforms: shared, vertexShader: starVertex, fragmentShader: starFragment, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
    sky.renderOrder = -2; // the planet hides them
    const ground = new THREE.Mesh(ball(phone ? 96 : 192), new THREE.ShaderMaterial({ defines: this.defines, uniforms: { ...shared, ...this.hole }, vertexShader: planetVertex, fragmentShader: planetFragment }));
    const rim = new THREE.Mesh(
      new THREE.SphereGeometry(1.0485, phone ? 96 : 160, phone ? 64 : 100),
      new THREE.ShaderMaterial({ defines: { ...this.defines, STEPS: phone ? 10 : 18 }, uniforms: shared, vertexShader: rimVertex, fragmentShader: rimFragment, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor }),
    );
    rim.renderOrder = 1;
    this.root.add(sky, ground, rim);
    for (const o of this.root.children) o.frustumCulled = false;
  }

  private get grain() {
    return Math.min(this.renderer.capabilities.getMaxAnisotropy(), this.phone ? 2 : 8);
  }
  get credits() {
    return this.told.credits;
  }
  get regions() {
    return this.told.regions;
  }

  /** As one sees it now: towards the sun, how high the relief, how thick the air, the exposure. */
  set(sun: Readonly<THREE.Vector3>, tall: number, thin: number, stops: number) {
    this.shared.uSun.value.copy(sun as THREE.Vector3);
    this.shared.uTall.value = tall;
    this.shared.uThin.value = thin;
    this.shared.uStops.value = stops;
  }

  /** 0..1: the lines of height come over the ground. */
  set map(share: number) {
    this.shared.uMap.value = share;
  }
  get map() {
    return this.shared.uMap.value;
  }

  /** Asks for a region. It stays in memory until another one is shown. */
  fetch(name: Region) {
    let mesh = this.fetched.get(name);
    if (!mesh) {
      mesh = this.bring(name);
      this.fetched.set(name, mesh);
      mesh.catch(() => this.fetched.delete(name)); // it may be asked for again
    }
    return mesh;
  }

  private async bring(name: Region): Promise<RegionMesh> {
    const r = this.regions[name];
    const [levels, lit] = await Promise.all([heights(`${this.base}/${name}.bin`, OWN, this.told), picture(`${this.base}/${name}${this.phone ? '_light' : ''}.webp`)]);
    const own = Object.assign(new THREE.DataTexture(levels, OWN, OWN, THREE.RedFormat, THREE.HalfFloatType), { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, needsUpdate: true });
    const seen = Object.assign(new THREE.Texture(lit), { colorSpace: THREE.SRGBColorSpace, flipY: false, anisotropy: this.grain, minFilter: THREE.LinearMipmapLinearFilter, needsUpdate: true });
    const uniforms = { ...this.shared, uOwn: { value: own }, uLit: { value: seen }, uGrown: { value: 0 }, uLitFrom: { value: new THREE.Vector3(...r.sun) } };
    const mesh: RegionMesh = new THREE.Mesh(square(r, this.phone ? 255 : 511), new THREE.ShaderMaterial({ defines: { ...this.defines, REGION: 1 }, uniforms, vertexShader: planetVertex, fragmentShader: planetFragment }));
    mesh.frustumCulled = false;
    this.renderer.initTexture(seen);
    return mesh;
  }

  /** Lays a region in its place, null: takes it away. The others are forgotten. */
  async show(name: Region | null) {
    const mesh = name && (await this.fetch(name));
    if (this.shown && this.shown !== mesh) this.root.remove(this.shown);
    for (const [k, p] of this.fetched) {
      if (k === name) continue;
      this.fetched.delete(k);
      p.then(forget, () => {});
    }
    this.shown = mesh || null;
    this.hole.uHole.value = 0;
    if (!mesh || !name) return;
    const r = this.regions[name];
    this.hole.uC.value.set(...r.middle);
    this.hole.uE.value.set(...r.east);
    this.hole.uN.value.set(...r.north);
    this.hole.uHole.value = (HOLE * r.wide) / KM;
    this.root.add(mesh);
  }

  /** 0..1: from the coarse ground of the planet to that of the region shown. */
  set grown(share: number) {
    if (this.shown) this.shown.material.uniforms.uGrown.value = share;
  }

  /** Where a region is in the picture, -1..1; z: 1, one sees it in full, 0: it is behind the planet. */
  where(name: Region, camera: THREE.Camera, to: THREE.Vector3) {
    const m = this.a.set(...this.regions[name].middle);
    const up = this.b.copy(camera.position).sub(m).normalize().dot(m);
    return to.copy(m).multiplyScalar(1 + (0.4 * this.shared.uTall.value) / KM).project(camera).setZ(THREE.MathUtils.clamp((up - EDGE[0]) / (EDGE[1] - EDGE[0]), 0, 1));
  }

  /** The region under that point of the picture, -1..1. */
  at(x: number, y: number, camera: THREE.Camera): Region | null {
    const way = this.a.set(x, y, 0.5).unproject(camera).sub(camera.position).normalize();
    const eye = camera.position;
    const b = eye.dot(way);
    const q = b * b - eye.lengthSq() + 1;
    if (q < 0) return null;
    const p = this.b.copy(eye).addScaledVector(way, -b - Math.sqrt(q));
    let [found, least]: [Region | null, number] = [null, Infinity];
    for (const [name, r] of Object.entries(this.regions) as [Region, Place][]) {
      const away = Math.acos(Math.min(p.x * r.middle[0] + p.y * r.middle[1] + p.z * r.middle[2], 1)) * KM;
      if (away < Math.max(MEANS.wide * r.wide, MEANS.least) && away < least) [found, least] = [name, away];
    }
    return found;
  }

  /** `pixel`: how many of those drawn there are in one of the screen. */
  step(dt: number, pixel: number) {
    this.clock += dt;
    this.shared.uTurned.value = STORM.far * Math.sin(this.clock * STORM.fast);
    this.shared.uPixel.value = pixel;
  }

  dispose() {
    for (const p of this.fetched.values()) p.then(forget, () => {});
    this.fetched.clear();
    for (const o of this.root.children as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[]) {
      o.geometry.dispose();
      o.material.dispose();
    }
    for (const k of ['uHeight', 'uColour', 'uDust'] as const) this.shared[k].value.dispose();
  }
}

function forget(mesh: RegionMesh) {
  mesh.geometry.dispose();
  mesh.material.uniforms.uOwn.value.dispose();
  mesh.material.uniforms.uLit.value.dispose();
  mesh.material.dispose();
}
