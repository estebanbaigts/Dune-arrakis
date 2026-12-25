import * as THREE from 'three';
import { boltFragment, boltVertex } from '../shaders/bolt.glsl';

const G = 9.81;
/** How many of each there may be at once. */
const MOST = { computer: { bolts: 110, sparks: 150 }, phone: { bolts: 70, sparks: 60 } } as const;
/** A bolt: how long the light behind it is, how far its glow goes, metres. */
const BOLT = { long: 20, wide: 1.25 };
/** A spark: how long the trace it leaves lasts, seconds; how soon the air stops it, per second. */
const SPARK = { trace: 0.045, slow: 2.4 };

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
}

/** Everything that burns in the air for a moment: the bolts of the guns, the flame at their mouths, the sparks they strike. */
export class Bolts {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  readonly bolts: Bolt[] = [];
  private readonly sparks: Spark[] = [];
  private readonly most: { bolts: number; sparks: number };
  private readonly tail: THREE.InstancedBufferAttribute;
  private readonly head: THREE.InstancedBufferAttribute;
  private readonly glare = { value: 1 };
  private readonly v = new THREE.Vector3();

  constructor(shared: Record<string, THREE.IUniform>, phone: boolean) {
    this.most = phone ? MOST.phone : MOST.computer;
    const n = this.most.bolts + this.most.sparks;
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.tail = new THREE.InstancedBufferAttribute(new Float32Array(4 * n), 4).setUsage(THREE.DynamicDrawUsage);
    this.head = new THREE.InstancedBufferAttribute(new Float32Array(4 * n), 4).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('tail', this.tail);
    geometry.setAttribute('head', this.head);
    geometry.instanceCount = 1; // nothing yet, but for the graphics card to have met it
    this.mesh = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: { ...shared, uGlare: this.glare },
        vertexShader: boltVertex,
        fragmentShader: boltFragment,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
      }),
    );
    this.mesh.name = 'Bolts';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 30; // over the dust: it burns
    this.mesh.visible = false;
  }

  /** One leaves from there, that way. */
  shoot(from: Readonly<THREE.Vector3>, way: Readonly<THREE.Vector3>, fast: number, life: number, who: number) {
    if (this.bolts.length >= this.most.bolts) this.bolts.shift();
    const bolt: Bolt = { at: from.clone(), way: way.clone().multiplyScalar(fast), who, age: 0, life, gone: 0, clear: 0 };
    this.bolts.push(bolt);
    return bolt;
  }

  /** A ball of light, for a moment. */
  flash(at: Readonly<THREE.Vector3>, wide: number, light: number, life: number, way?: Readonly<THREE.Vector3>) {
    this.spark(at, way ?? this.v.set(0, 0, 0), wide, light, life, 0);
  }

  /** Sparks struck out of something hard, which looks that way. */
  strike(at: Readonly<THREE.Vector3>, out: Readonly<THREE.Vector3>, count: number, fast: number) {
    for (let i = 0; i < count; i++) {
      const v = this.v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(1.7).add(out).normalize();
      this.spark(at, v.multiplyScalar(fast * (0.3 + 0.9 * Math.random())), 0.09, 0.35 + 0.5 * Math.random(), 0.2 + 0.5 * Math.random(), 1);
    }
  }

  private spark(at: Readonly<THREE.Vector3>, way: Readonly<THREE.Vector3>, wide: number, light: number, life: number, heavy: number) {
    if (this.sparks.length >= this.most.sparks) this.sparks.shift();
    this.sparks.push({ at: at.clone(), way: way.clone(), wide, light, life, heavy, age: 0 });
  }

  /** `meets`: does it meet something between these two places, metres apart? It ends there. */
  step(dt: number, meets: (bolt: Bolt, from: Readonly<THREE.Vector3>, to: Readonly<THREE.Vector3>) => boolean) {
    const { bolts, sparks, v } = this;
    let kept = 0;
    for (const b of bolts) {
      // the last one shot has only been out for a part of this picture
      const t = Math.min(dt, b.life - b.age);
      v.copy(b.at);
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
  }

  /** `exposure`: how open the eye is. */
  update(exposure: number) {
    const { bolts, sparks, mesh } = this;
    const n = bolts.length + sparks.length;
    mesh.visible = n > 0;
    if (!n) return;
    this.glare.value = 1 / exposure;
    const [tail, head] = [this.tail.array as Float32Array, this.head.array as Float32Array];
    let o = 0;
    for (const { at, way, age, life, gone } of bolts) {
      const k = Math.min(BOLT.long, gone) / Math.max(way.length(), 1);
      // it goes out at the end of its way
      this.write(tail, head, o++, at, way, k, BOLT.wide, Math.min(6 * (1 - age / life), 1));
    }
    for (const { at, way, wide, light, age, life } of sparks) this.write(tail, head, o++, at, way, SPARK.trace, wide, light * (1 - age / life) ** 2);
    mesh.geometry.instanceCount = n;
    this.tail.needsUpdate = this.head.needsUpdate = true;
  }

  private write(tail: Float32Array, head: Float32Array, i: number, at: THREE.Vector3, way: THREE.Vector3, back: number, wide: number, light: number) {
    const o = 4 * i;
    [tail[o], tail[o + 1], tail[o + 2], tail[o + 3]] = [at.x - way.x * back, at.y - way.y * back, at.z - way.z * back, wide];
    [head[o], head[o + 1], head[o + 2], head[o + 3]] = [at.x, at.y, at.z, light];
  }

  clear() {
    this.bolts.length = this.sparks.length = 0;
    this.mesh.visible = false;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
