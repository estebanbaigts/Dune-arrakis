import * as THREE from 'three';
import { json, model, picture } from '../core/files';
import type { Relief } from '../world/Relief';
import { Shelter } from '../lighting/Shelter';
import { SunMap } from '../lighting/SunMap';
import { stoneFragment, stoneVertex } from '../shaders/stone.glsl';
import { Fallen, type Place } from './Fallen';

interface StonesMeta {
  word: string;
  cap_height_m: number;
  beds: { from_m: number; to_m: number };
  fallen: Place[];
}

/** Room each letter takes along the line, relative to the others. */
const ADVANCE = [1.12, 1.03, 1.0, 0.88, 1.06, 0.93];
/** Share of each stone that is under the sand: the serifs of the feet. */
const BURIED = 0.088;
/** Where each stone meets the slope: 0 at its lowest foot, 1 at its middle. O, C and E end in a stroke the dune would hide. */
const LIFT = [1, 0.6, 0, 0, 0, 1];
/** The A under which the camera passes. */
const GATE = 3;
/** Fallen blocks smaller than this never need the fine shape. */
const SMALL = 0.3;
/** How far the light shape of the gate strays from the fine one at worst, metres (optimize_letters.mjs). */
const STRAY = 0.23;

async function download(url: string, patient = false) {
  const { scene, bytes } = await model(url, patient);
  /** meshes called `Kind_3...`, by number */
  const pick = (kind: string) => {
    const found: THREE.Mesh[] = [];
    scene.traverse((o) => {
      const n = new RegExp(`^${kind}_(\\d)`).exec(o.name);
      if (n && (o as THREE.Mesh).isMesh) found[Number(n[1])] = o as THREE.Mesh;
    });
    return found;
  };
  return { letters: pick('Letter'), blocks: pick('Boulder'), bytes };
}

/**
 * OCRANE, six stones a hundred metres high standing on the ridges. The word
 * only exists from the point of arrival: each stone is placed where its letter
 * must appear, on the real ridge line, whatever the distance. A few steps
 * further it falls apart into rocks scattered along the desert.
 */
export class Stones {
  readonly group = new THREE.Group();
  readonly gate = { position: new THREE.Vector3(), height: 100, yaw: 0 };
  /** weight of what was downloaded, bytes */
  bytes = 0;
  /** one map for the word, a finer one for the stone the camera comes close to */
  private readonly far: SunMap;
  private readonly near: SunMap;
  private readonly shelter: Shelter;
  private readonly gatePlane = new THREE.Vector4();
  readonly shadowUniforms;
  private readonly flat = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
  private readonly shadowScene = new THREE.Scene();
  private readonly lastSun = new THREE.Vector3(9, 9, 9);
  private readonly holders: THREE.Group[] = [];
  private readonly letters: THREE.Mesh[] = [];
  private readonly fallen: Fallen[] = [];
  /** the gate and its big blocks, light and fine: one or the other is drawn */
  private readonly light: THREE.Object3D[] = [];
  private readonly fine: THREE.Object3D[] = [];
  private relief: Relief | null = null;
  private moved = true;

  private constructor(
    private readonly base: string,
    private readonly meta: StonesMeta,
    private readonly strips: { strata: THREE.Texture; beds: THREE.Texture; around: THREE.Texture },
    private readonly uniforms: Record<string, THREE.IUniform>,
    model: Awaited<ReturnType<typeof download>>,
    shadowSize: number,
  ) {
    this.group.name = 'ArrakisStones';
    this.shadowScene.overrideMaterial = this.flat;
    this.far = new SunMap(shadowSize);
    this.near = new SunMap(shadowSize);
    this.shelter = new Shelter(strips.around, meta.word.length);
    this.shadowUniforms = {
      uStoneShadow: { value: this.far.texture },
      uStoneMatrix: { value: this.far.matrix },
      uStoneSoft: { value: this.far.soft },
      uGateShadow: { value: this.near.texture },
      uGateMatrix: { value: this.near.matrix },
      uGateSoft: { value: this.near.soft },
      uGatePlane: { value: this.gatePlane },
      ...this.shelter.uniforms,
    };
    this.bytes = model.bytes;
    model.letters.forEach((m, i) => {
      const holder = new THREE.Group();
      this.letters[i] = this.dress(m);
      holder.add(this.letters[i]);
      this.holders[i] = holder;
      this.group.add(holder);
    });
    this.lay(model.blocks, meta.fallen.filter((p) => p[0] !== GATE));
    this.lay(model.blocks, meta.fallen.filter((p) => p[0] === GATE && p[4] < SMALL));
    this.light.push(this.letters[GATE], ...this.lay(model.blocks, this.close()));
  }

  /** The blocks one can come close to. */
  private close() {
    return this.meta.fallen.filter((p) => p[0] === GATE && p[4] >= SMALL);
  }

  static async load(base: string, uniforms: Record<string, THREE.IUniform>, shadowSize = 2048) {
    const strip = (name: string) => picture(`${base}/${name}`);
    const [meta, shapes, strata, beds, around] = await Promise.all([
      json<StonesMeta>(`${base}/letters.json`),
      download(`${base}/letters.glb`),
      strip('strata.png'),
      strip('beds.png'),
      strip('around.webp'),
    ]);
    strata.colorSpace = beds.colorSpace = around.colorSpace = THREE.NoColorSpace;
    strata.anisotropy = 4;
    beds.generateMipmaps = false;
    beds.minFilter = beds.magFilter = THREE.NearestFilter;
    around.generateMipmaps = around.flipY = false;
    around.minFilter = THREE.LinearFilter;
    return new Stones(base, meta, { strata, beds, around }, uniforms, shapes, shadowSize);
  }

  /** The gate and the blocks at its foot in full detail, once the first picture is there. */
  async refine() {
    const near = await download(`${this.base}/gate.glb`, true);
    this.bytes += near.bytes;
    const gate = this.dress(near.letters[GATE]);
    this.holders[GATE].add(gate);
    this.fine.push(gate, ...this.lay(near.blocks, this.close()));
    this.show(false);
    if (this.relief) this.fallen.forEach((f) => f.lay(this.holders, this.relief!));
    this.group.updateMatrixWorld(true);
    this.lastSun.set(9, 9, 9);
  }

  private show(fine: boolean) {
    this.fine.forEach((o) => (o.visible = fine));
    this.light.forEach((o) => (o.visible = !fine));
  }

  /** From afar the light shapes are enough: `lines` is the height of the picture, in pixels. */
  detail(camera: THREE.PerspectiveCamera, lines: number) {
    if (!this.fine.length) return;
    const pixel = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.distanceTo(this.gate.position)) / lines;
    this.show(STRAY > 0.8 * pixel);
  }

  /** Positions are stored as whole numbers: `uMetres` brings them back to the size of the Blender stone. */
  private material(metres: THREE.Matrix4, foot: [number, number]) {
    const { beds } = this.meta;
    return new THREE.ShaderMaterial({
      uniforms: {
        ...this.uniforms,
        ...this.shadowUniforms,
        uStrata: { value: this.strips.strata },
        uSkin: { value: this.strips.beds },
        uBeds: { value: new THREE.Vector2(beds.from_m, beds.to_m) },
        uMetres: { value: metres },
        uFoot: { value: new THREE.Vector2(...foot) },
      },
      vertexShader: stoneVertex,
      fragmentShader: stoneFragment,
    });
  }

  private dress(m: THREE.Mesh) {
    const mesh = new THREE.Mesh(m.geometry, this.material(m.matrixWorld.clone(), [40, 9]));
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(m.matrixWorld);
    return mesh;
  }

  private lay(shapes: THREE.Mesh[], places: Place[]) {
    return shapes.flatMap((shape, i) => {
      const own = places.filter((p) => p[1] === i);
      if (!own.length) return [];
      const f = new Fallen(shape, own, this.material(shape.matrixWorld.clone(), [1e6, 1.2]));
      this.group.add(f.mesh);
      this.fallen.push(f);
      return [f.mesh];
    });
  }

  /** Stand the word on the ridges, as seen by `camera` at the point of arrival. */
  place(relief: Relief, camera: THREE.PerspectiveCamera) {
    this.relief = relief;
    const eye = camera.position;
    const aspect = camera.aspect;
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const tanH = tanV * aspect;
    const fwd = camera.getWorldDirection(new THREE.Vector3());
    const heading = Math.atan2(fwd.x, -fwd.z);
    const wide = aspect > 1 ? 0.83 : 0.87;
    const total = ADVANCE.reduce((a, b) => a + b, 0);
    // letter height, as a share of the picture's height
    const share = Math.min((wide * aspect) / (total * 0.985), 0.235);
    const width = (share * total * 0.985) / aspect;
    const slopeAt = (ndc: number) => {
      const off = Math.atan(ndc * tanH);
      const r = relief.ridge(eye, heading + off, 1000);
      return { ...r, off };
    };
    const slopes = Array.from({ length: 41 }, (_, i) => slopeAt((i / 20 - 1) * width).slope);
    const low = Math.min(...slopes);
    const high = Math.max(...slopes);
    let run = 0;
    [...this.meta.word].forEach((_, i) => {
      const x = -width + ((run + ADVANCE[i] / 2) / total) * 2 * width;
      run += ADVANCE[i];
      const here = slopeAt(x);
      // the word follows the ridges: a little smaller where they are low and far
      const lowness = 1 - (here.slope - low) / Math.max(high - low, 1e-4);
      const cap = share * (1 - 0.13 * lowness);
      const halfWidth = (cap / aspect) * 0.4;
      const lowest = Math.min(slopeAt(x - halfWidth).slope, here.slope, slopeAt(x + halfWidth).slope);
      const foot = lowest + LIFT[i] * (here.slope - lowest);
      const depth = here.distance * Math.cos(here.off);
      const tall = cap * 2 * tanV * depth;
      const holder = this.holders[i];
      holder.position.set(here.x, eye.y + here.distance * foot - BURIED * tall, here.z);
      holder.rotation.y = Math.atan2(eye.x - here.x, eye.z - here.z);
      holder.scale.setScalar(tall / this.meta.cap_height_m);
      if (i === GATE) {
        this.gate.position.copy(holder.position);
        this.gate.height = tall;
        this.gate.yaw = holder.rotation.y;
      }
    });
    this.fallen.forEach((f) => f.lay(this.holders, relief));
    this.group.updateMatrixWorld(true);
    this.lastSun.set(9, 9, 9);
    this.moved = true;
  }

  /** What one can bump into: each letter in its light shape, and the blocks around their feet. */
  get solid() {
    return this.letters.map((mesh, i) => ({ holder: this.holders[i], mesh }));
  }
  get scattered() {
    return this.fallen.filter((f) => !this.fine.includes(f.mesh)).flatMap((f) => f.blocks);
  }

  /** Middle of the opening of the gate at a given height, in metres to the right of the stone's axis. */
  gateOffset(height: number): number {
    const stone = this.letters[GATE];
    const material = stone.material as THREE.Material;
    material.side = THREE.DoubleSide;
    const right = new THREE.Vector3(Math.cos(this.gate.yaw), 0, -Math.sin(this.gate.yaw));
    const from = this.gate.position.clone();
    from.y += height + this.gate.height * BURIED;
    const ray = new THREE.Raycaster();
    const hit = (sign: number) => {
      ray.set(from, right.clone().multiplyScalar(sign));
      return ray.intersectObject(stone, false)[0]?.distance ?? 20;
    };
    const offset = (hit(1) - hit(-1)) / 2;
    material.side = THREE.FrontSide;
    return offset;
  }

  updateShadow(renderer: THREE.WebGLRenderer, sun: THREE.Vector3) {
    if (this.moved) {
      this.moved = false;
      const once = this.fallen.filter((f) => !this.fine.includes(f.mesh));
      this.shelter.draw(renderer, this.holders, GATE, once.flatMap((f) => f.blocks));
    }
    if (this.lastSun.distanceTo(sun) < 0.002) return;
    this.lastSun.copy(sun);
    const { parent, visible } = this.group;
    this.show(this.fine.length > 0);
    const blocks = (gate: boolean) => this.fallen.filter((f) => (f.letter === GATE) === gate).map((f) => f.mesh);
    const near = [this.holders[GATE], ...blocks(true)];
    const far = [...this.holders.filter((_, i) => i !== GATE), ...blocks(false)];
    this.group.visible = true;
    this.shadowScene.add(this.group);
    for (const [map, seen, hidden] of [[this.far, far, near], [this.near, near, far]] as const) {
      map.fit(seen, sun);
      const shown = hidden.filter((o) => o.visible);
      shown.forEach((o) => (o.visible = false));
      map.render(renderer, this.shadowScene);
      shown.forEach((o) => (o.visible = true));
    }
    this.group.visible = visible;
    parent?.add(this.group);
    // the gate is a wall: how far it is from any point, along the rays of the sun
    const facing = new THREE.Vector3(Math.sin(this.gate.yaw), 0, Math.cos(this.gate.yaw));
    const towards = facing.dot(sun);
    const k = -1 / (Math.sign(towards) * Math.max(Math.abs(towards), 0.2));
    this.gatePlane.set(facing.x * k, facing.y * k, facing.z * k, -facing.dot(this.gate.position) * k);
  }

  dispose() {
    this.holders.flatMap((h) => h.children as THREE.Mesh[]).forEach((m) => {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    });
    this.fallen.forEach((f) => f.dispose());
    this.strips.strata.dispose();
    this.strips.beds.dispose();
    this.shelter.dispose();
    this.far.dispose();
    this.near.dispose();
    this.flat.dispose();
  }
}
