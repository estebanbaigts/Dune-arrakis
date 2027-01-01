import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { raw } from '../core/files';
import {
  COLUMNS, crowdFragment, EVERY, flatVertex, foldsFragment, hiddenFragment, lightFragment, marchFragment, NAMES, plumeFragment, plumeVertex, rideFragment, steadyFragment,
  type Box, type PlumeFile,
} from '../shaders/plume.glsl';
import type { Post } from './Rows';

/** Rays at most, steps along each, how long these are beside those of the film, share of the dust after which its light is worked out again. */
const FINE = {
  computer: { rays: 1.1e5, steps: 110, rough: 2.4, lit: 0.05 },
  phone: { rays: 3e4, steps: 72, rough: 3.6, lit: 0.1 },
} as const;
/** A machine that draws a coarser desert to keep up has fewer rays too: so many for a pixel of the desert, and never fewer than that. */
const RAYS = { pixel: 0.125, least: 1.6e4 } as const;
/** The points that have a ray, picture after picture. */
const TURNS = [[0, 0], [1, 1], [1, 0], [0, 1]] as const;
/** Points of dust for one of the veils it is laid on, along a side. */
const SHARE = 1;
/** Farther than this it is lost in the haze, metres. */
const UNSEEN = 6000;
/** The light in it is worked out again so often, seconds, from so near, metres. */
const RELIT = [[400, 0.08], [1200, 0.2], [Infinity, 0.6]] as const;
/** Under a sky that is all covered, how much more of it: every side of it is bright. */
const COVERED = 1.2;
/** Beside the haze of the horizon, the light that comes to it from everywhere. */
const SKY = 0.62;
/** What a new ray adds to what its point knew of the dust, per second, and at least and at most; all is forgotten if the eye went farther than this, metres, or if so long went by, seconds. */
const STEADY = { learns: 8 * EVERY ** 2, least: 0.25, most: 0.7, jump: 40, long: 0.5 } as const;
/** The part of the picture its box is in grows and shrinks by steps: so many in the whole width. */
const PARTS = 12;
/** Points along each side of the pattern of the folds. */
const FOLDS = 128;

const across = ({ sides }: Box) => sides.map((s) => s.n) as [number, number, number];
const count = (box: Box) => across(box).reduce((a, b) => a * b);
const smooth = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter } as const;

/** The same two shifts for the same breath of the machine, whoever looks. */
const lot = (n: number) => {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};

async function opened(buffer: ArrayBuffer) {
  const b = new Uint8Array(buffer);
  if (b[0] !== 0x1f || b[1] !== 0x8b) return b;
  return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

/**
 * The sand the harvester throws in the air: the breath of its six pipes, what
 * its chains, its crown and its belts raise. It is the plume of the Blender
 * film: six seconds of it, counted cell by cell, over and over, and the folds
 * drawn on it here. It is laid over the finished desert, with its own shade.
 */
export class Plume {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly told: PlumeFile;
  private readonly cells: Uint8Array;
  private readonly fine;
  private readonly quad = new FullScreenQuad();
  private readonly counts: THREE.Data3DTexture[];
  private readonly volumes: THREE.Data3DTexture[];
  private readonly folds: THREE.WebGL3DRenderTarget;
  private readonly rides: [THREE.WebGL3DRenderTarget, THREE.WebGL3DRenderTarget];
  private readonly crowd: THREE.WebGLRenderTarget;
  private readonly lit: THREE.WebGLRenderTarget;
  private readonly hidden: THREE.WebGLRenderTarget;
  private readonly fresh: THREE.WebGLRenderTarget;
  /** what is known of the dust: now, and one picture ago */
  private dust: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private readonly know: Record<string, THREE.IUniform>;
  private readonly see;
  private readonly passes;
  private readonly steady: THREE.ShaderMaterial;
  /** from where the last picture was seen */
  private readonly before;
  private drawn = -Infinity;
  /** from the world to the axes of the machine, the wind always from the same side */
  private readonly from = new THREE.Matrix4();
  private readonly at = new THREE.Matrix4();
  private readonly v = new THREE.Vector3();
  private readonly sunBefore = new THREE.Vector3(9, 9, 9);
  private shown = -1;
  private since = Infinity;
  private hour = 0;

  static async load(base: string, shared: Record<string, THREE.IUniform>, phone: boolean) {
    return new Plume(await opened(await raw(`${base}/plume.bin`, true)), shared, phone);
  }

  private constructor(bytes: Uint8Array, shared: Record<string, THREE.IUniform>, phone: boolean) {
    const line = bytes.indexOf(10);
    const told = (this.told = JSON.parse(new TextDecoder().decode(bytes.subarray(0, line))) as PlumeFile);
    const cells = (this.cells = bytes.subarray(line + 1));
    this.fine = FINE[phone ? 'phone' : 'computer'];
    const [nx, ny, nz] = across(told.air);
    const n = count(told.air);
    const volume = (data: Uint8Array, [x, y, z]: [number, number, number], format: THREE.PixelFormat) =>
      Object.assign(new THREE.Data3DTexture(data as Uint8Array<ArrayBuffer>, x, y, z), { format, type: THREE.UnsignedByteType, ...smooth, unpackAlignment: 1, needsUpdate: true });
    const taken = (at: number, long: number) => cells.slice(at, at + long);
    const size = (a: number[]) => a.reduce((x, y) => x * y);
    this.counts = told.boxes.map((b) => volume(new Uint8Array(2 * count(b)), across(b), THREE.RGFormat));
    const airs = [0, 1].map((i) => volume(taken(told.air.at + 4 * n * i, 4 * n), across(told.air), THREE.RGBAFormat));
    const near = volume(taken(told.near.at, size(told.near.n)), told.near.n, THREE.RedFormat);
    const body = volume(taken(told.body.at, size(told.body.n)), told.body.n, THREE.RedFormat);
    this.volumes = [...airs, near, body];

    const soft = { type: THREE.HalfFloatType, ...smooth, depthBuffer: false, generateMipmaps: false };
    const solid = (x: number, y: number, z: number, how: THREE.RenderTargetOptions) => new THREE.WebGL3DRenderTarget(x, y, z, { ...soft, ...how });
    const round = { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping };
    this.folds = solid(FOLDS, FOLDS, FOLDS, { format: THREE.RGFormat, type: THREE.UnsignedByteType, ...round });
    this.folds.texture.wrapR = THREE.RepeatWrapping;
    this.rides = [solid(nx, ny, nz, {}), solid(nx, ny, nz, {})];
    const sheet = (type: THREE.TextureDataType) => new THREE.WebGLRenderTarget(nx * COLUMNS, ny * Math.ceil(nz / COLUMNS), { ...soft, type });
    this.crowd = sheet(THREE.HalfFloatType);
    this.lit = sheet(THREE.HalfFloatType);
    this.hidden = sheet(THREE.UnsignedByteType);
    this.fresh = new THREE.WebGLRenderTarget(4, 4, { ...soft, count: 2 });
    this.dust = [new THREE.WebGLRenderTarget(4, 4, soft), new THREE.WebGLRenderTarget(4, 4, soft)];

    this.know = {
      uAirA: { value: airs[0] },
      uAirB: { value: airs[1] },
      uTau: { value: new THREE.Vector3() },
      uWorks: { value: new THREE.Vector2(-10, 1e3) },
      ...Object.fromEntries(NAMES.map((name, i) => [`u${name}`, { value: this.counts[i] }])),
    };
    this.see = {
      uSun: { value: new THREE.Vector3(0, 1, 0) },
      uEye: { value: new THREE.Vector3() },
      uRight: { value: new THREE.Vector3() },
      uUp: { value: new THREE.Vector3() },
      uBack: { value: new THREE.Vector3() },
      uTan: { value: new THREE.Vector2(1, 1) },
      uMiddle: { value: new THREE.Vector3() },
      uPart: { value: new THREE.Vector4(0, 0, 1, 1) },
      uLight: { value: this.lit.texture },
    };
    const v3 = () => ({ value: new THREE.Vector3() });
    const turn = { value: new THREE.Vector2() };
    const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, defines = {}) =>
      new THREE.ShaderMaterial({ vertexShader: flatVertex, fragmentShader, uniforms: { ...this.know, ...uniforms }, defines, depthTest: false, depthWrite: false });
    const { uSun } = this.see;
    const { lo, cell } = told.body;
    this.passes = {
      hidden: pass(hiddenFragment(told), { uSun, uBody: { value: body }, uBodyLo: { value: new THREE.Vector3(...lo).subScalar(cell / 2) }, uBodySize: { value: new THREE.Vector3(...told.body.n).multiplyScalar(cell) } }),
      crowd: pass(crowdFragment(told), {}),
      light: pass(lightFragment(told), { uCrowd: { value: this.crowd.texture }, uHidden: { value: this.hidden.texture }, uSun, uBeside: v3() }),
      march: pass(
        marchFragment(told, this.fine.steps, this.fine.lit),
        {
          ...this.see,
          uBehind: shared.uBehind,
          uFolds: { value: this.folds.texture },
          uRideA: { value: this.rides[0].texture },
          uRideB: { value: this.rides[1].texture },
          uNear: { value: near },
          uE: v3(),
          uSkyLight: v3(),
          uDusty: v3(),
          uSway: v3(),
          uShift0: v3(),
          uShift1: v3(),
          uAge: { value: new THREE.Vector2() },
          uWay: { value: new THREE.Vector2() },
          uKept: { value: new Array<number>(21).fill(0) },
          uVisibility: shared.uVisibility,
          uFocal: { value: 1000 },
          uRough: { value: this.fine.rough },
          uFrame: { value: 0 },
          uWhole: { value: new THREE.Vector2(1, 1) },
          uTurn: turn,
        },
        phone ? {} : { CREASES: 1 },
      ),
    };
    this.before = {
      uEyeBefore: v3(),
      uRightBefore: v3(),
      uUpBefore: v3(),
      uBackBefore: v3(),
      uTanBefore: { value: new THREE.Vector2(1, 1) },
      uPartBefore: { value: new THREE.Vector4(0, 0, 1, 1) },
    };
    this.steady = pass(steadyFragment(told), {
      uBehind: shared.uBehind,
      uTurn: turn,
      uLost: { value: true },
      ...this.see,
      ...this.before,
      uFresh: { value: this.fresh.textures[0] },
      uAway: { value: this.fresh.textures[1] },
      uPast: { value: null },
      uShare: { value: 1 },
      uSince: { value: 0 },
    });
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        vertexShader: plumeVertex,
        fragmentShader: plumeFragment(told),
        uniforms: { ...shared, ...this.see, uDust: { value: null } },
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      }),
    );
    this.mesh.name = 'Plume';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 0; // over the shadow of the machine, under all that may fly before it
    this.mesh.visible = false;
  }

  private paint(renderer: THREE.WebGLRenderer, material: THREE.Material, to: THREE.WebGLRenderTarget | THREE.WebGL3DRenderTarget, layer = 0) {
    const before = renderer.getRenderTarget();
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    this.quad.material = material;
    renderer.setRenderTarget(to as THREE.WebGLRenderTarget, layer);
    this.quad.render(renderer);
    renderer.setRenderTarget(before);
    renderer.autoClear = auto;
  }

  /** Once: the pattern of the folds, and how the air carries it, a slice at a time. */
  *bake(renderer: THREE.WebGLRenderer): Generator<void> {
    const { told, know } = this;
    const layers = [
      [this.folds, foldsFragment, { uLevels: { value: new THREE.Vector3(...told.folds) } }],
      [this.rides[0], rideFragment(told), { ...know, uLife: { value: told.life }, uSecond: { value: false } }],
      [this.rides[1], rideFragment(told), { ...know, uLife: { value: told.life }, uSecond: { value: true } }],
    ] as const;
    for (const [to, fragmentShader, own] of layers) {
      const uLayer = { value: 0 };
      const material = new THREE.ShaderMaterial({ vertexShader: flatVertex, fragmentShader, uniforms: { ...own, uLayer }, depthTest: false, depthWrite: false });
      for (let i = 0; i < to.depth; i++) {
        uLayer.value = (i + 0.5) / to.depth;
        this.paint(renderer, material, to, i);
        yield;
      }
      material.dispose();
    }
  }

  /** Prepares its shaders while something else is on the screen. */
  async compile(renderer: THREE.WebGLRenderer, camera: THREE.Camera, air: THREE.Scene) {
    const flat = new THREE.Scene();
    await Promise.all([
      ...[...Object.values(this.passes), this.steady].map((m) => renderer.compileAsync(new THREE.Mesh(this.mesh.geometry, m), new THREE.OrthographicCamera(), flat)),
      renderer.compileAsync(this.mesh, camera, air),
    ]);
  }

  /** The dust at that hour, seconds, on a machine that stands there and does that. `sun`: towards it. */
  step(hour: number, matrix: THREE.Matrix4, post: Post, sun: THREE.Vector3) {
    const { told, know, cells, counts, from } = this;
    const u = this.passes.march.uniforms;
    const { life } = told;
    this.since += Math.abs(hour - this.hour);
    this.hour = hour;
    // before it ever stopped, or long after: nothing left to go away
    (know.uWorks.value as THREE.Vector2).set(post.on >= 0 && post.off > told.old + 5 ? -10 : post.off, post.on < 0 ? -10 : post.on);
    const t = (hour * told.rate) % told.frames;
    const k = Math.floor(t);
    const f = t - k;
    (know.uTau.value as THREE.Vector3).set(f / told.rate, (1 - f) / told.rate, f);
    if (k !== this.shown) {
      this.shown = k;
      told.boxes.forEach((b, i) => {
        const n = count(b);
        const a = cells.subarray(b.at + n * k, b.at + n * (k + 1));
        const next = (k + 1) % told.frames;
        const c = cells.subarray(b.at + n * next, b.at + n * (next + 1));
        const to = counts[i].image.data as Uint8Array;
        for (let q = 0; q < n; q++) {
          to[2 * q] = a[q];
          to[2 * q + 1] = c[q];
        }
        counts[i].needsUpdate = true;
      });
    }
    // two patterns take turns: each goes with the air for a while, then starts afresh
    const age = [0, 1].map((e) => {
      const q = hour / life + 0.5 * e;
      const lap = Math.floor(q);
      const n = (lap % 4096) + 5000 * e;
      (u[`uShift${e}`].value as THREE.Vector3).set(lot(n), lot(n + 0.31), lot(n + 0.73));
      return (q - lap) * life;
    });
    (u.uAge.value as THREE.Vector2).set(age[0], age[1]);
    const much = 1 - Math.abs((2 * age[1]) / life - 1);
    const i = Math.min(7, Math.floor(8 * much));
    const w = 8 * much - i;
    (u.uWay.value as THREE.Vector2).set(Math.cos(0.5 * Math.PI * much), Math.sin(0.5 * Math.PI * much));
    const kept = u.uKept.value as number[];
    for (let q = 0; q < 20; q++) kept[q] = told.kept[i][q] * (1 - w) + told.kept[i + 1][q] * w;
    kept[20] = told.cut;

    from.copy(matrix).invert();
    this.see.uMiddle.value.setFromMatrixPosition(matrix);
    if (post.back) from.premultiply(this.at.makeScale(-1, 1, 1)); // the wind comes from its other side
    this.see.uSun.value.copy(sun).transformDirection(from);
  }

  /**
   * What stands between the eye and the finished desert, before it is laid
   * over it. `veils`: the picture it will be laid on; `pixels`: those of the desert; `times`: more for a picture that stays.
   */
  draw(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, veils: THREE.WebGLRenderTarget, shared: Record<string, THREE.IUniform>, pixels: number, times = 1) {
    const { see, from, passes, v, mesh, fresh, before, steady } = this;
    const u = passes.march.uniforms;
    mesh.visible = false;
    const e = camera.matrixWorld.elements;
    see.uRight.value.set(e[0], e[1], e[2]).transformDirection(from);
    see.uUp.value.set(e[4], e[5], e[6]).transformDirection(from);
    const back = see.uBack.value.set(e[8], e[9], e[10]).transformDirection(from);
    const eye = see.uEye.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(from);
    if (eye.length() > UNSEEN) return;
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    see.uTan.value.set(tan * camera.aspect, tan);
    if (!this.frame()) return;
    const part = see.uPart.value;

    const near = eye.length();
    if (this.sunBefore.distanceTo(see.uSun.value) > 0.01) {
      this.sunBefore.copy(see.uSun.value);
      this.paint(renderer, passes.hidden, this.hidden);
      this.since = Infinity;
    }
    // the sky behind the camera, half way up
    const flat = Math.hypot(back.x, back.z) || 1;
    const beside = passes.light.uniforms.uBeside.value as THREE.Vector3;
    v.set((0.8 * back.x) / flat, 0.6, (0.8 * back.z) / flat);
    if (this.since > RELIT.find(([d]) => near < d)![1]) {
      this.since = 0;
      beside.copy(v);
      this.paint(renderer, passes.crowd, this.crowd);
      this.paint(renderer, passes.light, this.lit);
    }
    (u.uSway.value as THREE.Vector3).set(0.6 * beside.x, 1.11, 0.6 * beside.z).normalize();
    (u.uE.value as THREE.Vector3).copy(shared.uSunE.value as THREE.Vector3).multiplyScalar((shared.uDeckAt.value as THREE.Vector3).z / Math.PI);
    const { x: base, y: forward, z: power } = shared.uHazeGlow.value as THREE.Vector3;
    const towards = 0.5 - 0.5 * back.dot(see.uSun.value);
    (u.uDusty.value as THREE.Vector3).copy(shared.uHaze.value as THREE.Vector3).multiplyScalar(base + forward * towards ** power);
    (u.uSkyLight.value as THREE.Vector3).copy(shared.uHaze.value as THREE.Vector3).multiplyScalar(base * SKY * (1 + COVERED * (shared.uOver.value as THREE.Vector4).w));

    const [wide, tall] = [part.z * veils.width * SHARE, part.w * veils.height * SHARE];
    const less = Math.min(1, Math.sqrt(Math.min(this.fine.rays, Math.max(RAYS.pixel * pixels, RAYS.least)) / (wide * tall)) * EVERY);
    const [w, h] = [wide, tall].map((x) => EVERY * Math.max(1, Math.round((x * less) / EVERY)));
    if (fresh.width !== w / EVERY || fresh.height !== h / EVERY) fresh.setSize(w / EVERY, h / EVERY);
    (u.uWhole.value as THREE.Vector2).set(w, h);
    u.uFocal.value = Math.max(h / part.w, 540) / 2 / tan;
    const since = this.hour - this.drawn;
    const lost = since < 0 || since > STEADY.long || before.uEyeBefore.value.distanceTo(eye) > STEADY.jump;
    this.drawn = this.hour;
    for (let i = 0; i < times; i++) {
      u.uFrame.value = (u.uFrame.value + 1) % 64;
      (u.uTurn.value as THREE.Vector2).fromArray(TURNS[u.uFrame.value % 4]);
      this.paint(renderer, passes.march, fresh);
      const [past, next] = this.dust;
      if (next.width !== w || next.height !== h) next.setSize(w, h);
      steady.uniforms.uPast.value = past.texture;
      steady.uniforms.uSince.value = i ? 0 : since;
      steady.uniforms.uLost.value = lost && !i;
      steady.uniforms.uShare.value = i ? 1 / (1 + Math.floor(i / EVERY ** 2)) : Math.min(STEADY.most, Math.max(STEADY.least, 1 - Math.exp(-STEADY.learns * since)));
      this.paint(renderer, steady, next);
      this.dust = [next, past];
      before.uEyeBefore.value.copy(eye);
      before.uRightBefore.value.copy(see.uRight.value);
      before.uUpBefore.value.copy(see.uUp.value);
      before.uBackBefore.value.copy(back);
      before.uTanBefore.value.copy(see.uTan.value);
      before.uPartBefore.value.copy(part);
    }
    mesh.material.uniforms.uDust.value = this.dust[0].texture;
    mesh.visible = true;
  }

  /** The part of the picture its box is in. False: none. */
  private frame() {
    const { uEye, uRight, uUp, uBack, uTan, uPart } = this.see;
    const { v } = this;
    const [a, b] = [this.told.air.sides.map((s) => s.a), this.told.air.sides.map((s) => s.b)];
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    let [before, behind] = [0, 0];
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? b[0] : a[0], i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]).sub(uEye.value);
      const z = -v.dot(uBack.value);
      if (z < 1) {
        behind++;
        continue;
      }
      before++;
      const [x, y] = [v.dot(uRight.value) / z / uTan.value.x, v.dot(uUp.value) / z / uTan.value.y];
      [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
    }
    if (!before) return false;
    if (behind) [x0, y0, x1, y1] = [-1, -1, 1, 1];
    if (x0 > 1 || y0 > 1 || x1 < -1 || y1 < -1) return false;
    const [low, high] = [(x: number) => Math.max((Math.floor(((x + 1) / 2) * PARTS) / PARTS) * 2 - 1, -1), (x: number) => Math.min((Math.ceil(((x + 1) / 2) * PARTS) / PARTS) * 2 - 1, 1)];
    [x0, y0, x1, y1] = [low(x0), low(y0), high(x1), high(y1)];
    uPart.value.set((x0 + 1) / 2, (y0 + 1) / 2, (x1 - x0) / 2, (y1 - y0) / 2);
    return true;
  }

  dispose() {
    for (const t of [...this.counts, ...this.volumes, this.folds, ...this.rides, this.crowd, this.lit, this.hidden, this.fresh, ...this.dust]) t.dispose();
    for (const m of [...Object.values(this.passes), this.steady]) m.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.quad.dispose();
  }
}
