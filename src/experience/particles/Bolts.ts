import * as THREE from 'three';
import { LOADS, type Shooter } from '../play/loads';
import { Blaze } from './Blaze';
import { boltFragment, boltVertex } from '../shaders/bolt.glsl';

const G = 9.81;
/** How many of each there may be at once. */
const MOST = { computer: { bolts: 110, sparks: 150 }, phone: { bolts: 70, sparks: 60 } } as const;
/** A bolt: how long the light behind it is, how far its glow goes, metres. */
const BOLT = { long: 20, wide: 1.25 };
/** A spark: how long the trace it leaves lasts, seconds; how soon the air stops it, per second. */
const SPARK = { trace: 0.045, slow: 2.4 };
/** An ember out of an arm: smaller, and its trace shorter. */
const EMBER = { wide: 0.012, trace: 0.014, light: 0.9 } as const;

/** The needle leaves its thread in the air: how wide it is, metres, how bright, for how many seconds after. */
const THREAD = { wide: 0.06, light: 0.95, lasts: 0.6, most: 5 } as const;

/** Lightning: how wide, metres, how far it strays for each metre of its way, for how many seconds one sees each of its shapes, how many bends, how many branches. */
const ARC = { wide: 0.16, strays: 0.055, lasts: 0.06, bends: 14, branches: 2 } as const;

/** One bolt in the air: where, which way, metres per second; who shot it, 0: oneself. */
export interface Bolt {
  readonly at: THREE.Vector3;
  readonly way: THREE.Vector3;
  who: number;
  /** seconds since it left, and for which it flies */
  age: number;
  life: number;
  /** how far it went, metres; for how many more nothing hard stands in its way */
  gone: number;
  clear: number;
  /** out of the hands of someone on foot, which arm; out of a machine of the sand, which one; none: out of a craft */
  out: Shooter | null;
  /** what it may already have met before it left, from there on */
  start: THREE.Vector3 | null;
}

interface Spark {
  readonly at: THREE.Vector3;
  readonly way: THREE.Vector3;
  wide: number;
  light: number;
  /** it falls as anything does, 1, or stays, 0 */
  heavy: number;
  age: number;
  life: number;
  /** out of an arm in someone's hands */
  fine: boolean;
  /** lightning, not fire */
  cold: boolean;
}

/** The flame at the mouth of an arm lights what is around like a ball that wide, metres. */
const SPITS = 1.5;

/** Everything that burns in the air for a moment: the bolts of the guns, the flame at their mouths, the sparks they strike. */
export class Bolts {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  readonly bolts: Bolt[] = [];
  /** the fire at the mouth of what one carries, and what flies out of it: laid over the finished picture, as fine as the screen */
  readonly close = new THREE.Scene();
  private readonly blaze: Blaze;
  private readonly soft: Lines;
  private readonly fine: Lines;
  private readonly laid = { uBehind: { value: null as THREE.Texture | null }, uVeilTexel: { value: new THREE.Vector2(1, 1) }, uOpen: { value: 1 } };
  private readonly threads: { from: THREE.Vector3; bolt: Bolt; to: THREE.Vector3; after: number }[] = [];
  private readonly sparks: Spark[] = [];
  private readonly arcs: { points: THREE.Vector3[]; wide: number; age: number }[] = [];
  private readonly most: { bolts: number; sparks: number };
  private readonly glare = { value: 1 };
  private readonly v = new THREE.Vector3();

  constructor(shared: Record<string, THREE.IUniform>, phone: boolean) {
    this.most = phone ? MOST.phone : MOST.computer;
    const n = this.most.bolts + this.most.sparks + THREAD.most + 2 * ARC.bends;
    this.soft = new Lines(n, { ...shared, uGlare: this.glare }, false);
    this.mesh = this.soft.mesh;
    this.mesh.name = 'Bolts';
    this.mesh.renderOrder = 30; // over the dust: it burns
    this.mesh.visible = false;
    this.fine = new Lines(n, { ...shared, ...this.laid }, true);
    this.blaze = new Blaze({ ...shared, ...this.laid });
    this.close.add(this.fine.mesh, this.blaze.mesh);
  }

  /** Something burns there, that wide, for so many seconds: what is around is lit by it. */
  onLight: ((at: Readonly<THREE.Vector3>, wide: number, life: number) => void) | null = null;

  /** One leaves from there, that way. */
  shoot(from: Readonly<THREE.Vector3>, way: Readonly<THREE.Vector3>, fast: number, life: number, who: number) {
    if (this.bolts.length >= this.most.bolts) this.bolts.shift();
    const bolt: Bolt = { at: from.clone(), way: way.clone().multiplyScalar(fast), who, age: 0, life, gone: 0, clear: 0, out: null, start: null };
    this.bolts.push(bolt);
    return bolt;
  }

  /** Out of an arm in someone's hands, or of a machine that goes that fast: the flame at its mouth, and what stays of it in the air. */
  spit(bolt: Bolt, arm: Shooter, from: Readonly<THREE.Vector3>, way: Readonly<THREE.Vector3>, going?: Readonly<THREE.Vector3>) {
    bolt.out = arm;
    this.onLight?.(from, SPITS, 0.07);
    this.blaze.light(arm, from, way, going, (at, out, count, fast) => {
      for (let i = 0; i < count; i++) {
        const v = this.v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.75).add(out);
        v.multiplyScalar(fast * (0.25 + Math.random()));
        if (going) v.add(going);
        this.spark(at, v, EMBER.wide, EMBER.light * (0.4 + 0.6 * Math.random()), 0.12 + 0.4 * Math.random(), 0.45, true);
      }
    });
    if (arm !== 'needle') return;
    if (this.threads.length >= THREAD.most) this.threads.shift();
    this.threads.push({ from: from.clone(), bolt, to: from.clone(), after: 0 });
  }

  /** Lightning, from there to there, for as long as it is asked for: never twice the same. */
  arc(from: Readonly<THREE.Vector3>, to: Readonly<THREE.Vector3>) {
    const { arcs } = this;
    if (arcs.length && arcs[0].age < 0.6 * ARC.lasts) return void arcs.forEach((a) => a.points[0].copy(from));
    arcs.length = 0;
    const long = from.distanceTo(to);
    const r = (by: number) => 2 * by * (Math.random() - 0.5);
    for (let k = 0; k <= ARC.branches; k++) {
      const n = k ? ARC.bends / 2 : ARC.bends;
      const end = k ? new THREE.Vector3().lerpVectors(from, to, 0.4 + 0.4 * Math.random()).add(this.v.set(r(0.2 * long), r(0.2 * long), r(0.2 * long))) : to;
      const points = Array.from({ length: n + 1 }, (_, i) => {
        const by = ARC.strays * long * Math.sin(Math.PI * Math.min((1.15 * i) / n, 1));
        return new THREE.Vector3().lerpVectors(from, end, i / n).add(this.v.set(r(by), r(by), r(by)));
      });
      arcs.push({ points, wide: k ? ARC.wide / 2 : ARC.wide, age: 0 });
    }
  }

  /** A ball of light, for a moment. */
  flash(at: Readonly<THREE.Vector3>, wide: number, light: number, life: number, way?: Readonly<THREE.Vector3>) {
    this.spark(at, way ?? this.v.set(0, 0, 0), wide, light, life, 0);
    this.onLight?.(at, wide * light, life);
  }

  /** Lightning lets go there: a ball of light that wide, metres, and its sparks. */
  shock(at: Readonly<THREE.Vector3>, wide: number, count: number) {
    this.spark(at, this.v.set(0, 0, 0), wide, 0.9, 0.16, 0, true, true);
    for (let i = 0; i < count; i++) {
      const v = this.v.set(Math.random() - 0.5, Math.random() - 0.2, Math.random() - 0.5).normalize().multiplyScalar(4 + 18 * Math.random());
      this.spark(at, v, 0.035, 0.6 + 0.4 * Math.random(), 0.2 + 0.5 * Math.random(), 1, true, true);
    }
  }

  /** Sparks struck out of something hard, which looks that way. */
  strike(at: Readonly<THREE.Vector3>, out: Readonly<THREE.Vector3>, count: number, fast: number, fine = false) {
    for (let i = 0; i < count; i++) {
      const v = this.v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(1.7).add(out).normalize();
      this.spark(at, v.multiplyScalar(fast * (0.3 + 0.9 * Math.random())), fine ? 0.03 : 0.09, 0.35 + 0.5 * Math.random(), 0.2 + 0.5 * Math.random(), 1, fine);
    }
  }

  private spark(at: Readonly<THREE.Vector3>, way: Readonly<THREE.Vector3>, wide: number, light: number, life: number, heavy: number, fine = false, cold = false) {
    if (this.sparks.length >= this.most.sparks) this.sparks.shift();
    this.sparks.push({ at: at.clone(), way: way.clone(), wide, light, life, heavy, age: 0, fine, cold });
  }

  /** `meets`: does it meet something between these two places, metres apart? It ends there. */
  step(dt: number, meets: (bolt: Bolt, from: Readonly<THREE.Vector3>, to: Readonly<THREE.Vector3>) => boolean) {
    const { bolts, sparks, v } = this;
    let kept = 0;
    for (const b of bolts) {
      // the last one shot has only been out for a part of this picture
      const t = Math.min(dt, b.life - b.age);
      v.copy(b.start ?? b.at);
      b.start = null;
      b.at.addScaledVector(b.way, t);
      b.age += dt;
      b.gone += b.way.length() * t;
      if (!meets(b, v, b.at) && b.age < b.life) bolts[kept++] = b;
    }
    bolts.length = kept;
    kept = 0;
    for (const s of sparks) {
      s.age += dt;
      if (s.age >= s.life) continue;
      s.way.multiplyScalar(Math.exp(-SPARK.slow * s.heavy * dt)).y -= G * s.heavy * dt;
      s.at.addScaledVector(s.way, dt);
      sparks[kept++] = s;
    }
    sparks.length = kept;
    const { threads } = this;
    kept = 0;
    for (const t of threads) {
      t.to.copy(t.bolt.at);
      if (!bolts.includes(t.bolt)) t.after += dt;
      if (t.after < THREAD.lasts) threads[kept++] = t;
    }
    threads.length = kept;
    this.blaze.step(dt);
    if (this.arcs.length && (this.arcs.forEach((a) => (a.age += dt)), this.arcs[0].age > ARC.lasts)) this.arcs.length = 0;
  }

  /** `exposure`: how open the eye is. */
  update(exposure: number) {
    const { bolts, sparks, threads, soft, fine, v } = this;
    this.glare.value = 1 / exposure;
    soft.start();
    fine.start();
    for (const { at, way, age, life, gone, out } of bolts) {
      const { long, wide } = out ? LOADS[out].bolt : BOLT;
      const k = Math.min(long, gone) / Math.max(way.length(), 1);
      // it goes out at the end of its way
      (out ? fine : soft).write(at, way, k, wide, Math.min(6 * (1 - age / life), 1));
    }
    for (const { at, way, wide, light, age, life, fine: small, cold } of sparks) (small ? fine : soft).write(at, way, small && !cold ? EMBER.trace : SPARK.trace, cold ? -wide : wide, light * (1 - age / life) ** 2);
    for (const { from, to, after } of threads) fine.write(to, v.subVectors(to, from), 1, THREAD.wide * (1 + after), THREAD.light * (1 - after / THREAD.lasts) ** 2);
    for (const { points, wide } of this.arcs) for (let i = 1; i < points.length; i++) fine.write(points[i], v.subVectors(points[i], points[i - 1]), 1, -wide, 0.7 + 0.3 * Math.random());
    soft.end();
    fine.end();
    this.blaze.update();
  }

  /** What is that fine, over the finished picture. `behind`: how far what is in it is; `open`: how far open one's eyes are, 0..1. */
  over(renderer: THREE.WebGLRenderer, camera: THREE.Camera, behind: THREE.Texture, open: number) {
    if (!this.fine.mesh.visible && !this.blaze.mesh.visible) return;
    const { uBehind, uVeilTexel, uOpen } = this.laid;
    uBehind.value = behind;
    renderer.getDrawingBufferSize(uVeilTexel.value);
    uVeilTexel.value.set(1 / uVeilTexel.value.x, 1 / uVeilTexel.value.y);
    uOpen.value = open;
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(null);
    renderer.render(this.close, camera);
    renderer.autoClear = auto;
  }

  clear() {
    this.bolts.length = this.sparks.length = this.threads.length = this.arcs.length = 0;
    this.blaze.clear();
    this.mesh.visible = this.fine.mesh.visible = false;
  }

  dispose() {
    this.blaze.dispose();
    this.soft.dispose();
    this.fine.dispose();
  }
}

/** Lines of light, all drawn at once. */
class Lines {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly tail: THREE.InstancedBufferAttribute;
  private readonly head: THREE.InstancedBufferAttribute;
  private count = 0;

  /** `fine`: laid over the finished picture. */
  constructor(private readonly most: number, uniforms: Record<string, THREE.IUniform>, fine: boolean) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.tail = new THREE.InstancedBufferAttribute(new Float32Array(4 * most), 4).setUsage(THREE.DynamicDrawUsage);
    this.head = new THREE.InstancedBufferAttribute(new Float32Array(4 * most), 4).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('tail', this.tail);
    geometry.setAttribute('head', this.head);
    geometry.instanceCount = 1; // nothing yet, but for the graphics card to have met it
    this.mesh = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({
        uniforms,
        defines: fine ? { FINE: 1 } : {},
        vertexShader: boltVertex,
        fragmentShader: boltFragment,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: fine ? THREE.OneMinusSrcColorFactor : THREE.OneFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
      }),
    );
    this.mesh.frustumCulled = false;
  }

  start() {
    this.count = 0;
  }

  write(at: THREE.Vector3, way: THREE.Vector3, back: number, wide: number, light: number) {
    if (this.count >= this.most) return;
    const o = 4 * this.count++;
    const [tail, head] = [this.tail.array as Float32Array, this.head.array as Float32Array];
    [tail[o], tail[o + 1], tail[o + 2], tail[o + 3]] = [at.x - way.x * back, at.y - way.y * back, at.z - way.z * back, wide];
    [head[o], head[o + 1], head[o + 2], head[o + 3]] = [at.x, at.y, at.z, light];
  }

  end() {
    this.mesh.visible = this.count > 0;
    this.mesh.geometry.instanceCount = this.count;
    if (this.count) this.tail.needsUpdate = this.head.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
