import * as THREE from 'three';
import type { ArmKind } from '../arms/kinds';
import { blazeFragment, blazeVertex } from '../shaders/blaze.glsl';

/** At once: more than that nobody sees. */
const MOST = 24;
/** The flame of each: how large its flower is, metres; its petals; how long its tongue is, next to its width; how long it lasts, seconds; embers that fly out of it, how fast. */
const FLAMES: Record<ArmKind, { flower: number; petals: number; tongue: number; long: number; lasts: number; embers: number; fast: number }> = {
  breaker: { flower: 0.25, petals: 3, tongue: 0.3, long: 1.9, lasts: 0.055, embers: 3, fast: 9 },
  needle: { flower: 0.46, petals: 4, tongue: 0.44, long: 3.4, lasts: 0.12, embers: 12, fast: 15 },
  rattle: { flower: 0.17, petals: 6, tongue: 0.2, long: 1.5, lasts: 0.042, embers: 2, fast: 7 },
};

interface Flame {
  at: THREE.Vector3;
  way: THREE.Vector3;
  kind: ArmKind;
  chance: number;
  age: number;
  /** for how long nobody has seen it yet; below zero once it was in a picture */
  waits: number;
}

/** The fire at the mouth of the arms one carries, for the few pictures it lasts. */
export class Blaze {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly flames: Flame[] = [];
  private readonly given: Record<'at' | 'way' | 'like', THREE.InstancedBufferAttribute>;

  constructor(uniforms: Record<string, THREE.IUniform>) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const of = (name: string) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(8 * MOST), 4).setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute(name, a);
      return a;
    };
    this.given = { at: of('at'), way: of('way'), like: of('like') };
    geometry.instanceCount = 1; // nothing yet, but for the graphics card to have met it
    this.mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      uniforms, vertexShader: blazeVertex, fragmentShader: blazeFragment, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    }));
    this.mesh.name = 'Blaze';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 31;
  }

  get any() {
    return this.flames.length > 0;
  }

  /** One, there, that way; `spark`: what throws an ember. */
  light(kind: ArmKind, at: Readonly<THREE.Vector3>, way: Readonly<THREE.Vector3>, spark: (at: Readonly<THREE.Vector3>, way: Readonly<THREE.Vector3>, count: number, fast: number) => void) {
    if (this.flames.length >= MOST / 2) this.flames.shift();
    this.flames.push({ at: at.clone(), way: way.clone(), kind, chance: Math.random(), age: 0, waits: 0 });
    const { embers, fast } = FLAMES[kind];
    spark(at, way, embers, fast);
  }

  step(dt: number) {
    let kept = 0;
    // whatever the pace, the first picture of each is the brightest
    for (const f of this.flames) {
      if (f.waits < 0 || f.waits > 0.2) f.age += dt;
      else f.waits += dt;
      if (f.age < FLAMES[f.kind].lasts) this.flames[kept++] = f;
    }
    this.flames.length = kept;
  }

  update() {
    const { at, way, like } = this.given;
    let i = 0;
    for (const f of this.flames) {
      const { flower, petals, tongue, long, lasts } = FLAMES[f.kind];
      const age = 0.12 + 0.8 * Math.min(f.age / lasts, 1);
      f.waits = -1;
      for (const flat of [1, 0]) {
        at.setXYZW(i, f.at.x, f.at.y, f.at.z, flat ? flower : tongue);
        way.setXYZW(i, f.way.x, f.way.y, f.way.z, age);
        like.setXYZW(i++, f.chance, petals, long, flat);
      }
    }
    this.mesh.geometry.instanceCount = i;
    this.mesh.visible = i > 0;
    if (i) at.needsUpdate = way.needsUpdate = like.needsUpdate = true;
  }

  clear() {
    this.flames.length = 0;
    this.mesh.visible = false;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
