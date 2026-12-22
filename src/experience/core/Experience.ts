import * as THREE from 'three';
import { Daylight } from '../lighting/Daylight';
import { SunShadow } from '../lighting/SunShadow';
import { Relief } from '../world/Relief';
import { Erg } from '../world/Erg';
import { SandDetail } from '../world/SandDetail';
import { RockDetail } from '../world/RockDetail';
import { sandMaterials } from '../world/sandMaterials';
import { Stones } from '../objects/Stones';
import { Crests } from '../particles/Crests';
import { Drift } from '../particles/Drift';
import { skyFragment, skyVertex } from '../shaders/sky.glsl';
import { ArrivalScene, BLENDER_SUN, SUN_AZIMUTH } from '../scenes/arrival';
import { Pace } from './Pace';
import { Post } from './Post';
import { Temporal } from './Temporal';
import { picture, prepare } from './files';
import { flags } from '../../content/flags';

export interface ExperienceState {
  /** scroll, smoothed: 0 arrival .. 1 end of the sequence */
  progress: number;
  /** sunrise of the opening: 0 night .. 1 done */
  dawn: number;
}

export interface Diagnostics {
  ready: boolean;
  complete: boolean;
  frames: number;
  frameMs: number;
  /** time between two pictures this machine is held at, ms */
  rhythm: number;
  megabytes: number;
  drawCalls: number;
  triangles: number;
  resolution: [number, number];
  scale: number;
  gpu: string;
}

/** Pixels of desert drawn per picture before the machine has proved it can do more. */
const BUDGET = { desktop: 2.6e6, phone: 1.1e6 };
/** Definition of the finished picture, whatever the screen. */
const FINEST = { desktop: 8.3e6, phone: 2.9e6 };

/**
 * The world of Arrakis: one scene, one camera, one clock. Everything drawn is
 * a pure function of (scroll, sunrise, time), so the visitor can go back and
 * forth, or land anywhere, and always find the same picture.
 */
export class Experience {
  readonly state: ExperienceState = { progress: 0, dawn: 0 };
  /** where the scroll wants to go; the state follows smoothly */
  goal = 0;
  onFrame: ((s: ExperienceState) => void) | null = null;
  /** where the interface writes over the picture, one rectangle of the window per letter */
  places: (() => DOMRect[]) | null = null;
  /** is the picture dark behind each of these places? */
  onTone: ((dark: readonly boolean[]) => void) | null = null;
  private reading = false;
  /** what the flying sand passes in front of */
  private readonly behind = { uBehind: { value: null as THREE.Texture | null }, uVeilTexel: { value: new THREE.Vector2(1, 1) } };
  private drawn = false;
  private frame = '';
  private again = false;
  private read = 0;
  private readonly dark: boolean[] = [];
  readonly diagnostics: Diagnostics = {
    ready: false, complete: false, frames: 0, frameMs: 0, rhythm: 0, megabytes: 0, drawCalls: 0, triangles: 0, resolution: [0, 0], scale: 1, gpu: '',
  };

  private readonly renderer: THREE.WebGLRenderer;
  /** what never moves, and what flies over it */
  private readonly desert = new THREE.Scene();
  private readonly air = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(44, 1.6, 0.25, 160000);
  private readonly post: Post;
  private readonly temporal = new Temporal();
  private readonly phone: boolean;
  private light!: Daylight;
  private relief!: Relief;
  private detail!: SandDetail;
  private rock!: RockDetail;
  private shadow!: SunShadow;
  private erg!: Erg;
  private stones!: Stones;
  private drift!: Drift;
  private crests!: Crests;
  private arrival!: ArrivalScene;
  private sky!: THREE.Mesh;
  private readonly pace = new Pace(1);
  /** size of a finished pixel in a drawn one: how much finer than itself each picture must be */
  private readonly sharp = { value: 1 };
  private last = 0;
  private clock = 0;
  private running = false;
  private still = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // the final pass writes display values
    this.renderer.info.autoReset = false;
    this.phone = Math.min(innerWidth, innerHeight) < 600 || matchMedia('(pointer: coarse)').matches;
    this.renderer.setClearColor(0x000000, 0);
    this.post = new Post(this.phone ? 5 : 6);
    const gl = this.renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    this.diagnostics.gpu = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    // no graphics card at all: do not make the visitor wait for the search
    if (/swiftshader|llvmpipe|software|basic render/i.test(this.diagnostics.gpu)) this.pace.share = 0.5;
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /** Everything the opening picture needs. `onProgress` goes from 0 to 1. */
  async load(onProgress: (share: number) => void) {
    const base = `${import.meta.env.BASE_URL}assets`;
    onProgress(0.03);
    // the downloads count for nearly all of the wait; without packs, the steps of the work tell where we are
    const followed = prepare(this.phone ? 'phone' : 'computer', (share) => onProgress(0.03 + 0.93 * share));
    const step = followed ? () => {} : onProgress;
    const [light, relief] = await Promise.all([Daylight.load(`${base}/light`), Relief.load(`${base}/light`)]);
    this.light = light;
    this.relief = relief;
    this.shadow = new SunShadow(relief);
    step(0.2);
    const skyView = await picture(`${base}/light/sky_view.png`);
    const shared: Record<string, THREE.IUniform> = {
      ...light.uniforms,
      ...this.shadow.uniforms,
      uSkyView: { value: skyView },
      uHeights: { value: relief.texture },
      ...this.behind,
      uSharp: this.sharp,
      uTurn: this.temporal.turn,
    };
    const fine = Math.min(this.phone ? 8 : 16, this.renderer.capabilities.getMaxAnisotropy());
    [this.detail, this.rock] = await Promise.all([
      SandDetail.load(`${base}/textures/sand`, this.renderer, SUN_AZIMUTH, fine),
      RockDetail.load(`${base}/textures/rock`, this.renderer, fine),
    ]);
    Object.assign(shared, this.detail.uniforms, this.rock.uniforms);
    this.stones = await Stones.load(`${base}/models/letters`, shared, this.phone ? 1024 : 2048);
    Object.assign(shared, this.stones.shadowUniforms);
    step(0.35);
    const sand = await sandMaterials(`${base}/textures/erg`, shared, relief.extent, Math.min(8, this.renderer.capabilities.getMaxAnisotropy()));
    this.post.uniforms.uLut.value = light.lut;
    this.post.uniforms.uLutRange.value.copy(light.lutRange);

    this.crests = new Crests(shared);
    this.arrival = new ArrivalScene(relief);
    this.resize();
    this.erg = new Erg(`${base}/models/erg`, sand.near, sand.far);
    this.arrival.opening(this.camera);
    const look = this.camera.getWorldDirection(new THREE.Vector3());
    await this.erg.plan(this.arrival.waypoints(), this.camera.position.clone(), look, this.phone ? 1 : 0);
    this.desert.add(this.erg.group, this.stones.group);

    this.drift = new Drift(shared, this.phone ? 2 : 3);
    if (flags.wind) this.air.add(this.drift.group, this.crests.mesh);
    const triangle = new THREE.BufferGeometry();
    triangle.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.sky = new THREE.Mesh(
      triangle,
      new THREE.ShaderMaterial({ uniforms: shared, vertexShader: skyVertex, fragmentShader: skyFragment, depthWrite: false, depthFunc: THREE.LessEqualDepth }),
    );
    this.sky.frustumCulled = false;
    this.sky.renderOrder = 5; // after the ground: saves fill
    this.desert.add(this.sky);

    await this.erg.load(true, (s) => step(0.35 + 0.6 * s));
    this.draw(0);
    this.diagnostics.ready = true;
    onProgress(1);
    const arrived = () => this.temporal.touch();
    void Promise.all([this.stones.refine().then(arrived), this.erg.load(false, arrived)]).then(() => {
      this.diagnostics.complete = true;
    });
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    this.renderer.setAnimationLoop(() => {
      const now = performance.now();
      const dt = Math.min((now - this.last) / 1000, 0.1);
      this.adapt(now - this.last);
      this.last = now;
      this.clock += dt;
      const s = this.state;
      s.progress += (this.goal - s.progress) * (this.still ? 1 : 1 - Math.exp(-dt * 4.2));
      if (Math.abs(this.goal - s.progress) < 1e-5) s.progress = this.goal;
      this.draw(this.clock);
    });
  }

  stop() {
    this.running = false;
    this.renderer.setAnimationLoop(null);
  }

  /** One exact picture (tests, stills): scroll, sunrise and time given, gathered over a few passes. */
  seek(progress: number, time = 7, dawn = 1, passes = 8) {
    this.stop();
    this.goal = this.state.progress = progress;
    this.state.dawn = dawn;
    this.temporal.reset();
    this.draw(time, passes);
    void this.readTone();
  }

  /** The same picture seen by a camera of the Blender scene, without the stones (look matching). */
  matchBlender(time = 7) {
    this.stop();
    this.stones.group.visible = this.drift.group.visible = this.crests.mesh.visible = false;
    this.state.progress = this.goal = 0;
    this.state.dawn = 1;
    this.temporal.reset();
    this.draw(time, 8, BLENDER_SUN);
    this.stones.group.visible = this.drift.group.visible = this.crests.mesh.visible = true;
  }

  private draw(time: number, passes = 1, sunHeight?: number) {
    const s = this.state;
    const { renderer, camera } = this;
    this.arrival.pose(s.progress, camera);
    this.light.set(sunHeight ?? this.arrival.sunHeight(s.progress, s.dawn), SUN_AZIMUTH);
    const sun = this.light.uniforms.uSunDir.value;
    this.shadow.update(renderer, sun);
    this.stones.updateShadow(renderer, sun);
    this.stones.detail(camera, this.canvas.height);
    const moving = this.still ? 0 : time;
    this.drift.update(moving, camera);
    this.crests.uniforms.uTime.value = moving;
    this.drift.uniforms.uStrength.value = 1 - 0.25 * s.progress;
    const u = this.post.uniforms;
    u.uTime.value = moving;
    u.uExposure.value = 2 ** (this.light.exposure + this.arrival.exposure(s.progress));
    u.uVeil.value = Math.min(1, s.dawn * 3.2);
    u.uHeat.value = this.still ? 0 : 0.35 + 0.5 * s.progress;
    renderer.info.reset();
    this.drawn = false;
    for (let i = 0; i < passes; i++) this.gather(sun, u.uExposure.value);
    // the flying sand moves on its own: it is laid over the finished desert
    this.behind.uBehind.value = this.temporal.texture;
    renderer.setRenderTarget(this.post.veils);
    renderer.render(this.air, camera);
    this.post.render(renderer, this.temporal.target);
    const d = this.diagnostics;
    d.frames++;
    if (this.drawn) d.drawCalls = Math.round(renderer.info.render.calls / passes);
    if (this.drawn) d.triangles = Math.round(renderer.info.render.triangles / passes);
    d.megabytes = this.erg ? (this.erg.bytes + this.stones.bytes) / 1048576 : 0;
    this.onFrame?.(s);
    if (this.onTone && !this.reading && performance.now() - this.read > 130) void this.readTone();
  }

  /** Draw the desert once more, a fraction of a pixel aside, and add it to what is already known. */
  private gather(sun: THREE.Vector3, exposure: number) {
    const { renderer, camera, temporal } = this;
    if (!temporal.begin(camera, sun, exposure)) return;
    const { target } = this.post;
    const e = camera.projectionMatrix.elements;
    const [x, y] = [e[8], e[9]];
    e[8] += (2 * temporal.shift.x) / target.width;
    e[9] += (2 * temporal.shift.y) / target.height;
    renderer.setRenderTarget(target);
    renderer.render(this.desert, camera);
    e[8] = x;
    e[9] = y;
    temporal.resolve(renderer, target, camera, exposure);
    this.drawn = true;
  }

  private async readTone() {
    if (this.reading) {
      this.again = true;
      return;
    }
    this.reading = true;
    this.read = performance.now();
    try {
      const { clientWidth: w, clientHeight: h } = this.canvas;
      const areas = (this.places?.() ?? []).map((r) => [(r.left + r.width / 2) / w, 1 - (r.top + r.height / 2) / h, r.width / 2 / w, (0.33 * r.height) / h] as const);
      const shares = await this.post.darkness(this.renderer, areas);
      this.dark.length = shares.length;
      shares.forEach((v, i) => (this.dark[i] = v > (this.dark[i] ? 0.45 : 0.55)));
      this.onTone?.(this.dark);
    } catch {
      // the graphics card was taken back in the middle of the reading: the inks stay as they are
    } finally {
      this.reading = false;
    }
    if (this.again) {
      this.again = false;
      void this.readTone();
    }
  }

  resize() {
    const w = this.canvas.clientWidth || innerWidth;
    const h = this.canvas.clientHeight || innerHeight;
    // the address bar of a phone comes and goes while one scrolls: nothing to redo
    const frame = [w, h, devicePixelRatio, this.pace.share].join();
    if (frame === this.frame) return;
    this.frame = frame;
    const finest = this.phone ? FINEST.phone : FINEST.desktop;
    const ratio = flags.full ? devicePixelRatio : Math.min(devicePixelRatio, 3.5, Math.sqrt(finest / (w * h))) * this.pace.share;
    if (!this.diagnostics.ready) {
      const budget = this.phone ? BUDGET.phone : BUDGET.desktop;
      this.pace.scale = flags.full ? 1 : THREE.MathUtils.clamp(Math.sqrt(budget / (w * h * ratio * ratio)), 0.5, 1);
    }
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.sizeTargets();
    // the word is rebuilt for this frame: it must read from the point of arrival
    this.arrival.opening(this.camera);
    this.stones.place(this.relief, this.camera);
    this.crests.place(this.relief, this.camera);
    this.arrival.route(this.stones);
    this.temporal.reset();
    if (!this.running && this.diagnostics.ready) this.draw(this.clock, 8);
  }

  private sizeTargets() {
    const c = this.renderer.domElement;
    this.post.resize(c.width, c.height, this.pace.scale);
    this.sharp.value = this.pace.scale;
    this.temporal.resize(c.width, c.height);
    this.behind.uVeilTexel.value.set(1 / this.post.veils.width, 1 / this.post.veils.height);
    this.diagnostics.resolution = [c.width, c.height];
    this.diagnostics.scale = this.pace.scale;
  }

  /** More pixels per picture when the machine follows, fewer when it does not. The finished picture keeps its size. */
  private adapt(ms: number) {
    if (!this.drawn) return; // nothing was drawn anew: says nothing of the machine
    const { share } = this.pace;
    const changed = this.pace.tick(ms);
    this.diagnostics.frameMs = this.pace.mean;
    this.diagnostics.rhythm = this.pace.rhythm;
    if (!changed || flags.full) return;
    if (this.pace.share !== share) this.resize();
    else this.sizeTargets();
  }

  dispose() {
    this.stop();
    this.erg?.dispose();
    this.stones?.dispose();
    this.drift?.dispose();
    this.crests?.dispose();
    this.shadow?.dispose();
    this.detail?.dispose();
    this.rock?.dispose();
    this.light?.dispose();
    this.post.dispose();
    this.temporal.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss(); // gives the memory back now, not when the browser thinks of it
  }
}
