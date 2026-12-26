import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import {
  airFragment, airVertex, bedFragment, bedVertex, beyondFragment, beyondVertex, flatVertex, furrowFragment, furrowVertex, glintFragment, glintVertex, HAND, landFragment, landVertex,
  placeFragment, powderFragment, PUFFS, rakedFragment, ripplesFragments, SLOW, sunnyFragment,
} from '../shaders/spice.glsl';
import { NET, type Grains } from './grains';
import { flights, lots } from './hops';

/** Points along a side of the simulated ripples; millimetres between two of them. */
const TILE = 1024;
export const POINT = 4335 / TILE;
/** The two squares of ground one knows: millimetres, points. */
const NEAR = { wide: 640, computer: 1024, phone: 640 } as const;
const FAR = { wide: 6400, points: 1024 } as const;
/** How the shade of a crest is looked for: how much longer each step is than the one before. */
const STRIDE = { near: 1.135, far: 1.09 } as const;
/** No grain farther than this from the eye, millimetres. */
const REACH = 300;
/** Blocks of grains drawn at once, at most, for each fineness; how wide a grain is on the picture, in points, to have all its faces, or a few. */
const MOST = 5200;
const FINE = [6.5, 2.4] as const;
/** A grain, seen as a disc, takes that many millimetres. */
const GRAIN = 0.38;
/** Rings of ground around the eye, and points along each. */
const RINGS = { computer: [210, 432], phone: [150, 288] } as const;
/** The ground goes as far as this, millimetres. */
const LAST = 60000;
/** Points of a clear grain that may flash, in each block. */
const GLINTS = { computer: 80, phone: 48 } as const;
/** Steps through the powder. */
const STEPS = { computer: 18, phone: 8 } as const;
/** Seconds after which nothing is left of a gust; the least between two of them. */
const PUFF = { lives: 6, apart: 0.11 } as const;
/** What the light of many grains together makes of the sun: sand, spice. */
const ALBEDO = [[0.655, 0.395, 0.19], [0.355, 0.142, 0.04]] as const;
/** The crests hide that share of the sun from the ground, on the whole. */
const SHADED = 0.86;
/** Farther than this around a furrow, millimetres, it changes nothing of the light; and to the side the sun does not come from. */
const AROUND = { near: 18, shade: 46 } as const;
/** The distances of the blocks are told apart that finely, millimetres. */
const SORTS = 5;

type Phone = 'computer' | 'phone';
interface Square {
  wide: number;
  points: number;
  at: THREE.Vector3;
  first: THREE.WebGLRenderTarget;
  raked: THREE.WebGLRenderTarget;
  done: THREE.WebGLRenderTarget;
  stride: number;
}

const over = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation, side: THREE.DoubleSide } as const;
const target = (n: number, o: THREE.RenderTargetOptions = {}) =>
  new THREE.WebGLRenderTarget(n, n, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o });
const numbers = (n: number) => new THREE.BufferAttribute(Float32Array.from({ length: n }, (_, i) => i), 1);

/**
 * The spice, grain by grain, as one sees it kneeling: the bed of quartz and
 * amber, what the wind carries over it, what a hand stirs up and leaves behind
 * it. It is the scene of Blender (branch blender, build_spice.py). It has axes
 * of its own: metres from the spot one kneels at, x east, y up.
 */
export class Spice {
  readonly scene = new THREE.Scene();
  readonly air = new THREE.Scene();
  readonly powder = new THREE.Scene();
  readonly uniforms;
  /** 0..1: how hard the wind blows */
  wind = 1;
  /** which part of the grains is drawn */
  share = 1;
  private readonly squares: { near: Square; far: Square };
  private readonly furrow: THREE.WebGLRenderTarget;
  private readonly tile: THREE.WebGLRenderTarget;
  private readonly quad = new FullScreenQuad();
  private readonly passes;
  private readonly mark: THREE.Mesh<THREE.PlaneGeometry, THREE.RawShaderMaterial>;
  private readonly bed: { mesh: THREE.Mesh | THREE.Points; blocks: THREE.InstancedBufferAttribute; triangle: number }[];
  private readonly glints: { mesh: THREE.Points; blocks: THREE.InstancedBufferAttribute };
  private readonly cloud: THREE.Data3DTexture;
  private readonly mist: THREE.RawShaderMaterial;
  private puffs = 0;
  private puffed = -1;
  /** the blocks in sight, before they are sorted: where, which, how far; how many at each distance */
  private readonly found = { at: new Float32Array(4 * 3 * MOST), place: new Uint16Array(3 * MOST), counts: new Uint32Array(Math.ceil((REACH + 260) / SORTS) + 1), order: new Uint32Array(3 * MOST) };
  private readonly planes = Array.from({ length: 4 }, () => new THREE.Vector4());
  private readonly m = new THREE.Matrix4();

  /** `ripples`: the simulated ones; `around`: sky and sand all around, for what shines. */
  constructor(private readonly grains: Grains, ripples: THREE.Texture, around: { value: THREE.Texture }, device: Phone) {
    const { file } = grains;
    const square = (wide: number, points: number, stride: number): Square => ({ wide, points, stride, at: new THREE.Vector3(0, 0, wide), first: target(points), raked: target(points), done: target(points) });
    const near = square(NEAR.wide, NEAR[device], STRIDE.near);
    const far = square(FAR.wide, FAR.points, STRIDE.far);
    this.squares = { near, far };
    this.furrow = target(near.points);
    this.tile = target(TILE, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const v3 = (x = 0, y = 0, z = 0) => ({ value: new THREE.Vector3(x, y, z) });
    const v4s = () => ({ value: Array.from({ length: PUFFS }, () => new THREE.Vector4()) });
    this.uniforms = {
      uGrains: { value: grains.place }, uMore: { value: grains.more }, uFaces: { value: grains.faces },
      uNear: { value: near.done.texture }, uWide: { value: far.done.texture }, uNearAt: { value: near.at }, uWideAt: { value: far.at },
      uBedAs: { value: new THREE.Vector4(file.reach, file.low, file.high, file.radius) }, uFar: { value: REACH },
      uEye: v3(), uAhead: v3(1, 0, 1), uSun: v3(0, 1, 0), uSunE: v3(1, 1, 1),
      uSoft: { value: Array.from({ length: 4 }, () => new THREE.Vector3()) }, uBed: { value: [new THREE.Vector3(), new THREE.Vector3()] }, uAround: around, uMost: { value: 60 },
      uTile: { value: this.tile.texture }, uSpot: { value: new THREE.Vector2(706, 548) }, uPoint: { value: POINT }, uSeed: { value: 4 }, uRich: { value: 1 },
      uOptics: v3(0.0039, 0.14, 1000), uSize: { value: new THREE.Vector2(1, 1) }, uClip: { value: new THREE.Vector2(0.002, 60000) }, uDepth: { value: null as THREE.Texture | null },
      uTime: { value: 0 }, uNow: { value: 0 }, uWind: { value: 1 }, uBox: { value: 420 }, uPuff: v4s(), uPuffWay: v4s(),
    };
    const flat = (fragmentShader: string, own: Record<string, THREE.IUniform>) =>
      new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: flatVertex, fragmentShader, uniforms: { ...this.uniforms, ...own }, depthTest: false, depthWrite: false });
    const from = () => ({ value: null as THREE.Texture | null });
    this.passes = {
      ripples: Object.values(ripplesFragments).map((f) => flat(f, { uFrom: { value: ripples }, uSwell: from(), uWay: { value: [1, 0] } })),
      place: flat(placeFragment, { uAt: v3() }),
      raked: flat(rakedFragment, { uFrom: from(), uFurrow: { value: this.furrow.texture } }),
      sunny: flat(sunnyFragment, { uFrom: from(), uAt: v3(), uSpan: { value: new THREE.Vector2() } }),
    };
    this.mark = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3, vertexShader: furrowVertex, fragmentShader: furrowFragment, depthTest: false, depthWrite: false,
        transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
        uniforms: { uAt: { value: near.at }, uStroke: { value: new THREE.Vector4() }, uAcross: { value: new THREE.Vector4() }, uPress: { value: 1 }, uAround: { value: (HAND.fingers / 2) * HAND.apart + 3 * HAND.wide } },
      }),
    );
    this.mark.frustumCulled = false;

    // ---- the bed: the same grains three times, finer and finer
    const material = (vertexShader: string, fragmentShader: string, o: THREE.ShaderMaterialParameters = {}, own: Record<string, THREE.IUniform> = {}) =>
      new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms: { ...this.uniforms, ...own }, side: THREE.DoubleSide, ...o });
    const blocks = () => new THREE.InstancedBufferAttribute(new Float32Array(4 * MOST), 4).setUsage(THREE.DynamicDrawUsage);
    this.bed = [0, 1, 2].map((k) => {
      const net = grains.nets[k];
      const points = net ? NET[k] : 1;
      const one = net ? net.index : [0];
      const g = new THREE.InstancedBufferGeometry();
      const index = new Uint16Array(file.block * one.length);
      for (let i = 0; i < file.block; i++) one.forEach((p, j) => (index[i * one.length + j] = i * points + p));
      const at = blocks();
      g.setIndex(new THREE.BufferAttribute(index, 1)).setAttribute('aId', numbers(file.block * points)).setAttribute('aBlock', at);
      g.instanceCount = 0;
      const m = material(bedVertex, bedFragment, { defines: net ? { POINTS: points } : { POINTS: points, DOTS: 1 } }, net ? { uShapes: { value: net.shapes } } : {});
      const mesh = net ? new THREE.Mesh(g, m) : new THREE.Points(g, m);
      mesh.renderOrder = k;
      return { mesh, blocks: at, triangle: one.length };
    });

    // ---- the ground under them: rings around the eye, closer together near by
    const [rings, around_] = RINGS[device];
    const at = new Float32Array((rings + 1) * around_ * 2);
    const index: number[] = [];
    for (let i = 0; i <= rings; i++)
      for (let j = 0; j < around_; j++) {
        at.set([4 * (LAST / 4) ** ((i / rings) ** 1.25), (j / around_) * 2 * Math.PI], 2 * (i * around_ + j));
        if (i === rings) continue;
        const [a, b] = [i * around_ + j, i * around_ + ((j + 1) % around_)];
        index.push(a, a + around_, b, b, a + around_, b + around_);
      }
    const land = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('aRing', new THREE.BufferAttribute(at, 2)), material(landVertex, landFragment));
    land.geometry.setIndex(index);
    land.renderOrder = 5;
    const triangle = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const [back, whither] = [{ value: new THREE.Matrix4() }, { value: new THREE.Matrix4() }];
    const sky = new THREE.Mesh(triangle, material(beyondVertex, beyondFragment, { depthWrite: false }, { projectionMatrixInverse_: back, cameraWorld: whither }));
    sky.renderOrder = 6;
    sky.onBeforeRender = (_r, _s, camera) => {
      back.value.copy(camera.projectionMatrixInverse);
      whither.value.copy(camera.matrixWorld);
    };
    this.scene.add(...this.bed.map((b) => b.mesh), land, sky);

    // ---- what flies over it
    const { count, start, speed, life, look } = flights(device === 'phone');
    const hops = new THREE.InstancedBufferGeometry();
    hops.setIndex([0, 1, 2, 0, 2, 3]).setAttribute('aId', numbers(4));
    for (const [name, data] of Object.entries({ aStart: start, aSpeed: speed, aLife: life, aLook: look })) hops.setAttribute(name, new THREE.InstancedBufferAttribute(data, 4));
    hops.instanceCount = count;
    const none = { ...over, depthTest: false, depthWrite: false };
    const flashes = new THREE.InstancedBufferGeometry();
    const lit = blocks();
    flashes.setIndex(Array.from({ length: GLINTS[device] }, (_, i) => i)).setAttribute('aId', numbers(GLINTS[device])).setAttribute('aBlock', lit);
    flashes.instanceCount = 0;
    this.glints = { mesh: new THREE.Points(flashes, material(glintVertex, glintFragment, none)), blocks: lit };
    this.air.add(new THREE.Mesh(hops, material(airVertex, airFragment, none)), this.glints.mesh);

    // ---- and its powder
    const any = lots(5);
    this.cloud = Object.assign(new THREE.Data3DTexture(new Uint8Array(32 ** 3).map(() => 256 * any()), 32, 32, 32), {
      format: THREE.RedFormat, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, wrapR: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, unpackAlignment: 1, needsUpdate: true,
    });
    const uBack = { value: new THREE.Matrix4() };
    this.mist = flat(powderFragment, { uCloud: { value: this.cloud }, uBack, uPowder: { value: 0.4 } });
    this.mist.defines = { STEPS: STEPS[device] };
    const mist = new THREE.Mesh(triangle, this.mist);
    mist.onBeforeRender = (_r, _s, camera) => {
      uBack.value.copy(camera.projectionMatrixInverse).premultiply(this.m.copy(camera.matrixWorld).setPosition(0, 0, 0));
    };
    this.powder.add(mist);
    for (const s of [this.scene, this.air, this.powder]) s.traverse((o) => (o.frustumCulled = false));
  }

  private paint(renderer: THREE.WebGLRenderer, material: THREE.Material, to: THREE.WebGLRenderTarget) {
    const before = renderer.getRenderTarget();
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(to);
    if (material === this.mark.material) renderer.render(this.mark, this.quadCamera);
    else {
      this.quad.material = material;
      this.quad.render(renderer);
    }
    renderer.setRenderTarget(before);
    renderer.autoClear = auto;
  }
  private readonly quadCamera = new THREE.OrthographicCamera();

  /** Once: the ripples without the swell under them, and the side that falls away downwind. */
  bake(renderer: THREE.WebGLRenderer) {
    const [swell, flat, lee] = this.passes.ripples;
    const still = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter } as const;
    const [a, b] = [target(TILE, still), target(TILE, still)];
    const from = swell.uniforms.uFrom.value as THREE.Texture;
    this.paint(renderer, swell, a);
    swell.uniforms.uFrom.value = a.texture;
    swell.uniforms.uWay.value = [0, 1];
    this.paint(renderer, swell, b);
    flat.uniforms.uFrom.value = from;
    flat.uniforms.uSwell.value = b.texture;
    this.paint(renderer, flat, a);
    lee.uniforms.uFrom.value = a.texture;
    this.paint(renderer, lee, this.tile);
    [a, b].forEach((t) => t.dispose());
  }

  /** One kneels somewhere else: `spot`, where in the tile of the ripples; `seed`: how the veins run; `rich`: 0..1; `middle`: of what one sees, millimetres east and north. */
  settle(renderer: THREE.WebGLRenderer, spot: readonly [number, number], seed: number, rich: number, middle: readonly [number, number]) {
    const { uSpot, uSeed, uRich, uPuff } = this.uniforms;
    uSpot.value.set(...spot);
    uSeed.value = seed;
    uRich.value = rich;
    for (const p of uPuff.value) p.w = 0;
    this.clear(renderer, this.furrow);
    for (const s of [this.squares.near, this.squares.far]) {
      s.at.set(...middle, s.wide);
      const { place } = this.passes;
      place.uniforms.uAt.value.copy(s.at);
      this.paint(renderer, place, s.first);
      this.finish(renderer, s);
    }
  }

  private clear(renderer: THREE.WebGLRenderer, to: THREE.WebGLRenderTarget) {
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(to);
    renderer.clear();
    renderer.setRenderTarget(before);
  }

  /** What the sun and the sky make of it: all of it, or only that part, points. */
  private finish(renderer: THREE.WebGLRenderer, s: Square, part?: { raked: THREE.Vector4; lit: THREE.Vector4 }) {
    const { raked, sunny } = this.passes;
    const { near } = this.squares;
    const into = (to: THREE.WebGLRenderTarget, only?: THREE.Vector4) => {
      to.scissorTest = only !== undefined;
      if (only) to.scissor.copy(only);
      return to;
    };
    if (s === near) {
      raked.uniforms.uFrom.value = s.first.texture;
      this.paint(renderer, raked, into(s.raked, part?.raked));
    }
    sunny.uniforms.uFrom.value = (s === near ? s.raked : s.first).texture;
    sunny.uniforms.uAt.value.copy(s.at);
    sunny.uniforms.uSpan.value.set((1.6 * s.wide) / s.points, s.stride);
    this.paint(renderer, sunny, into(s.done, part?.lit));
  }

  /** A hand goes from there to there, millimetres; across which way its fingers are, then and now; 0..1, how deep they go. */
  rake(renderer: THREE.WebGLRenderer, from: Readonly<THREE.Vector2>, to: Readonly<THREE.Vector2>, was: Readonly<THREE.Vector2>, is: Readonly<THREE.Vector2>, press: number) {
    const { near } = this.squares;
    const u = this.mark.material.uniforms;
    u.uStroke.value.set(from.x, from.y, to.x, to.y);
    u.uAcross.value.set(was.x, was.y, is.x, is.y);
    u.uPress.value = press;
    this.paint(renderer, this.mark.material, this.furrow);
    const k = near.points / near.wide;
    const box = (room: number, [ex, ey]: readonly [number, number]) => {
      const point = (v: number, middle: number) => THREE.MathUtils.clamp(Math.floor((v - middle + near.wide / 2) * k), 0, near.points);
      const [x0, y0] = [point(Math.min(from.x, to.x) - room + Math.min(ex, 0), near.at.x), point(Math.min(from.y, to.y) - room + Math.min(ey, 0), near.at.y)];
      const [x1, y1] = [point(Math.max(from.x, to.x) + room + Math.max(ex, 0), near.at.x), point(Math.max(from.y, to.y) + room + Math.max(ey, 0), near.at.y)];
      return new THREE.Vector4(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
    };
    const room = u.uAround.value as number;
    const { uAhead } = this.uniforms;
    this.finish(renderer, near, { raked: box(room, [0, 0]), lit: box(room + AROUND.near, [-uAhead.value.x * AROUND.shade, -uAhead.value.y * AROUND.shade]) });
  }

  /** Something passes over the sand, there, that fast: millimetres, millimetres per second. What it raises flies. */
  touch(x: number, y: number, vx: number, vy: number, strong = 1) {
    const { uNow, uPuff, uPuffWay } = this.uniforms;
    const now = uNow.value;
    if (now - this.puffed < PUFF.apart) return;
    this.puffed = now;
    const v = Math.hypot(vx, vy);
    uPuff.value[this.puffs].set(x, y, now, strong * Math.min(1, 0.25 + v / 500));
    uPuffWay.value[this.puffs].set(v > 1 ? vx / v : 0, v > 1 ? vy / v : 0, 0, 0);
    this.puffs = (this.puffs + 1) % PUFFS;
  }

  /** The light of the desert (lighting/Daylight.ts); `sunny`: 0..1, how much of the sun one sees from there. */
  light({ uSunDir, uSunE, uSh }: { uSunDir: { value: THREE.Vector3 }; uSunE: { value: THREE.Vector3 }; uSh: { value: THREE.Vector3[] } }, sunny: number) {
    const u = this.uniforms;
    const sun = uSunDir.value;
    const flat = Math.max(Math.hypot(sun.x, sun.z), 1e-6);
    u.uSun.value.copy(sun);
    u.uSunE.value.copy(uSunE.value).multiplyScalar(sunny);
    u.uAhead.value.set(sun.x / flat, -sun.z / flat, Math.max(sun.y / flat, 0.02));
    // the sky alone, in two terms: a face that looks up takes nothing from the ground, and the ground is the same on every side
    const sh = uSh.value;
    const up = new THREE.Vector3().copy(sh[0]).add(sh[1]).addScaledVector(sh[4], 2);
    u.uSoft.value[0].copy(up).multiplyScalar(0.5);
    u.uSoft.value[1].copy(sh[2]).multiplyScalar(sun.x / flat);
    u.uSoft.value[2].copy(up).multiplyScalar(0.5);
    u.uSoft.value[3].copy(sh[2]).multiplyScalar(sun.z / flat);
    ALBEDO.forEach((c, i) => u.uBed.value[i].copy(u.uSunE.value).multiplyScalar(sun.y * SHADED).add(up).multiply(new THREE.Vector3(...c)));
    this.grains.aim(Math.atan2(-sun.z, sun.x));
  }

  /** The next picture, `dt` seconds later, `height` points tall: what of it can be seen, and how finely. */
  update(dt: number, camera: THREE.PerspectiveCamera, height: number) {
    const u = this.uniforms;
    u.uNow.value += dt;
    u.uTime.value += dt * SLOW * (0.35 + 0.65 * this.wind);
    u.uWind.value = this.wind;
    for (const p of u.uPuff.value) if (u.uNow.value - p.z > PUFF.lives) p.w = 0;
    camera.updateMatrixWorld();
    const { x, y, z } = camera.position;
    const eye = u.uEye.value.set(1000 * x, -1000 * z, 1000 * y);
    u.uClip.value.set(camera.near, camera.far);
    u.uOptics.value.z = (height / 2) * camera.projectionMatrix.elements[5];
    const n = this.look(camera, eye);
    this.lay(n, eye);
  }

  /** Which blocks are in sight, and how far they are. */
  private look(camera: THREE.PerspectiveCamera, eye: THREE.Vector3) {
    const { file } = this.grains;
    const { found, planes } = this;
    const e = this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([a, b], i) => {
      const p = planes[i].set(e[3] + a * e[0] + b * e[1], e[7] + a * e[4] + b * e[5], e[11] + a * e[8] + b * e[9], e[15] + a * e[12] + b * e[13]);
      p.divideScalar(Math.hypot(p.x, p.y, p.z) || 1);
    });
    // on the ground, millimetres
    const inside = (x: number, y: number, r: number) => planes.every((p) => (p.x * x - p.z * y) * 0.001 + p.w > -0.001 * r);
    const { side } = file;
    const wide = 0.75 * side;
    const last = (v: number) => Math.floor((v + REACH) / side);
    const first = (v: number) => Math.floor((v - REACH) / side);
    found.counts.fill(0);
    let n = 0;
    for (let j = first(eye.y); j <= last(eye.y); j++)
      for (let i = first(eye.x); i <= last(eye.x); i++) {
        const [mx, my] = [(i + 0.5) * side, (j + 0.5) * side];
        if (Math.hypot(mx - eye.x, my - eye.y) - wide > REACH || !inside(mx, my, wide + 8)) continue;
        for (let b = 0; b < file.blocks.length && n < found.place.length; b++) {
          const [bx, by, r] = file.blocks[b];
          const [x, y] = [i * side + bx, j * side + by];
          const flat = Math.hypot(x - eye.x, y - eye.y);
          if (flat > REACH || !inside(x, y, r + 6)) continue;
          const d = Math.hypot(flat, eye.z);
          const k = Math.min(Math.floor(d / SORTS), found.counts.length - 1);
          const q = 4 * n;
          found.at[q] = x;
          found.at[q + 1] = y;
          found.at[q + 2] = b;
          found.at[q + 3] = d;
          found.place[n++] = k;
          found.counts[k]++;
        }
      }
    return n;
  }

  /** The near ones first: they hide the others. Near and sharp, they have all their faces. */
  private lay(n: number, eye: THREE.Vector3) {
    const { found, bed, glints } = this;
    let before = 0;
    for (let k = 0; k < found.counts.length; k++) {
      const here = found.counts[k];
      found.counts[k] = before;
      before += here;
    }
    for (let i = 0; i < n; i++) found.order[found.counts[found.place[i]]++] = i;
    const [opening, focus, points] = this.uniforms.uOptics.value.toArray();
    const [ap, f] = [1000 * opening, 1000 * focus];
    const most = [0, 0, 0];
    let g = 0;
    const put = (to: THREE.InstancedBufferAttribute, i: number, q: number) => {
      const a = to.array as Float32Array;
      a[4 * i] = found.at[q];
      a[4 * i + 1] = found.at[q + 1];
      a[4 * i + 2] = found.at[q + 2];
    };
    for (let i = 0; i < n; i++) {
      const q = 4 * found.order[i];
      const d = Math.max(found.at[q + 3], 3, eye.z * 0.5);
      const blur = ((0.5 * ap * Math.abs(d - f)) / (d * f)) * points;
      const seen = (GRAIN * points) / d / (1 + 0.16 * blur);
      const k = seen > FINE[0] ? 0 : seen > FINE[1] ? 1 : 2;
      if (most[k] < MOST) put(bed[k].blocks, most[k]++, q);
      if (blur > 0.8 && g < MOST) put(glints.blocks, g++, q);
    }
    const send = (to: THREE.InstancedBufferAttribute, count: number) => {
      to.clearUpdateRanges();
      to.addUpdateRange(0, 4 * count);
      to.needsUpdate = true;
    };
    bed.forEach(({ mesh, blocks, triangle }, k) => {
      const geometry = mesh.geometry as THREE.InstancedBufferGeometry;
      geometry.instanceCount = most[k];
      mesh.visible = most[k] > 0;
      geometry.setDrawRange(0, Math.round(this.grains.file.block * this.share * (k === 2 ? 0.8 : 1)) * triangle);
      send(blocks, most[k]);
    });
    (glints.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = g;
    glints.mesh.visible = g > 0;
    send(glints.blocks, g);
  }

  /** Prepares its shaders while something else is on the screen. */
  async compile(renderer: THREE.WebGLRenderer, camera: THREE.Camera) {
    const flat = new THREE.Scene();
    const { ripples, ...rest } = this.passes;
    const meshes = [...ripples, ...Object.values(rest)].map((m) => new THREE.Mesh(this.mark.geometry, m));
    await Promise.all([...[...meshes, this.mark].map((m) => renderer.compileAsync(m, this.quadCamera, flat)), ...[this.scene, this.air, this.powder].map((s) => renderer.compileAsync(s, camera))]);
  }

  dispose() {
    for (const s of [this.scene, this.air, this.powder])
      s.traverse((o) => {
        if (!(o instanceof THREE.Mesh || o instanceof THREE.Points)) return;
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      });
    const { near, far } = this.squares;
    [near.first, near.raked, near.done, far.first, far.raked, far.done, this.furrow, this.tile, this.cloud, this.grains].forEach((t) => t.dispose());
    const { ripples, ...rest } = this.passes;
    [...ripples, ...Object.values(rest), this.mark.material].forEach((m) => m.dispose());
    this.mark.geometry.dispose();
    this.quad.dispose();
  }
}
