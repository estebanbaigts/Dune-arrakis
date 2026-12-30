import * as THREE from 'three';
import type { Land } from '../world/Land';
import { armFragment, armVertex } from '../shaders/arms.glsl';
import type { Kind } from '../rides/Drive';
import type { ArmKind } from './kinds';
import { Forge } from './Forge';

const G = 9.81;
/** How many there may be at once: what each round leaves, and what held them. */
const MOST = { computer: { shells: 90, stores: 5 }, phone: { shells: 30, stores: 2 } } as const;
/** How large what is left of a round is, next to that of the breaker; for how many seconds it lies there. */
const SHELLS: Record<ArmKind | Kind, readonly [size: number, lasts: number]> = { breaker: [1, 14], needle: [1.9, 14], rattle: [0.72, 14], lame: [2.7, 30], rafale: [3.2, 30] };
/** What held them lies there for so many seconds, then the sand has it, as it has them. What they give back as they hit it; how soon they are cold, per second. */
const LIES = { stores: 24, sinks: 2.5 } as const;
const HITS = { back: 0.32, across: 0.5, stops: 0.35 } as const;
const COLD = 1.3;

/** What falls: what is left of a round, what held them. */
export type Fallen = 'shell' | 'store';

interface Thing {
  readonly at: THREE.Vector3;
  readonly goes: THREE.Vector3;
  readonly turn: THREE.Quaternion;
  /** what it turns about, radians per second */
  readonly spin: THREE.Vector3;
  size: number;
  age: number;
  lasts: number;
  /** how far its middle is from the sand once it lies there, metres */
  thick: number;
  lies: boolean;
  /** it has touched the sand once */
  fell: boolean;
}

/** What falls out of the arms: what is left of each round, still hot, and what held them, thrown away. It lies on the sand for a while. */
export class Litter {
  readonly group = new THREE.Group();
  /** it touches the sand for the first time, there */
  onFalls: ((what: Fallen, at: Readonly<THREE.Vector3>) => void) | null = null;
  private readonly shells: Thing[] = [];
  private readonly stores: (Thing & { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; there: boolean })[] = [];
  private readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly lit: THREE.InstancedBufferAttribute;
  private readonly most: { shells: number; stores: number };
  private turn = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  /** `uniforms`: the light, and the shadow of whoever plays. */
  constructor(uniforms: Record<string, THREE.IUniform>, private readonly land: Land, phone: boolean) {
    this.most = phone ? MOST.phone : MOST.computer;
    // a little cup of bronze, and the ember it leaves
    const f = new Forge(!phone);
    f.put().lathe([[0.01, -11], [4.6, -11], [5.2, -10], [5.2, -8.6], [4.4, -8], [4.6, 7], [4.2, 9.4], [3.4, 9.8]], 'bronze', 12);
    f.glow(0).lathe([[3.4, 9.4], [2, 10.4], [0.01, 10.8]], 'cell', 12);
    const shell = f.done().get('body')!;
    this.lit = new THREE.InstancedBufferAttribute(new Float32Array(this.most.shells), 1).setUsage(THREE.DynamicDrawUsage);
    shell.setAttribute('lit', this.lit);
    const material = () => new THREE.ShaderMaterial({ uniforms: { ...uniforms, uHeat: { value: 0 }, uHot: { value: new THREE.Vector2(1e6, 2e6) }, uFlash: { value: new THREE.Vector3() }, uBeat: { value: new THREE.Vector4(0, 9, 0, 0) } }, vertexShader: armVertex, fragmentShader: armFragment, side: THREE.DoubleSide });
    this.mesh = new THREE.InstancedMesh(shell, material(), this.most.shells);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.group.name = 'Litter';
    this.group.add(this.mesh);
    for (let i = 0; i < this.most.stores; i++) {
      const mesh = new THREE.Mesh(shell as THREE.BufferGeometry, material());
      mesh.matrixAutoUpdate = false;
      mesh.visible = false;
      this.stores.push({ ...thing(), mesh, there: false });
      this.group.add(mesh);
    }
    for (const mesh of [this.mesh, ...this.stores.map((s) => s.mesh)]) {
      mesh.frustumCulled = false;
      mesh.renderOrder = -2;
    }
  }

  /** What is left of a round leaves an arm, from there, that fast. */
  shell(kind: ArmKind | Kind, at: Readonly<THREE.Vector3>, goes: Readonly<THREE.Vector3>, turn: Readonly<THREE.Quaternion>) {
    if (this.shells.length >= this.most.shells) this.shells.shift();
    const one = thing();
    one.at.copy(at);
    one.goes.copy(goes);
    one.turn.copy(turn);
    one.spin.set(18 * (Math.random() - 0.5), 26 * (Math.random() - 0.5), 30 * (Math.random() - 0.5));
    [one.size, one.lasts] = SHELLS[kind];
    one.thick = 0.0045 * one.size;
    this.shells.push(one);
  }

  /** What held them is thrown away: its shape, whose middle is `heart`, where the arm is. */
  store(shape: THREE.BufferGeometry, heart: Readonly<THREE.Vector3>, arm: Readonly<THREE.Matrix4>, at: Readonly<THREE.Vector3>, goes: Readonly<THREE.Vector3>) {
    const one = this.stores[this.turn++ % this.stores.length];
    one.mesh.geometry = shape;
    one.mesh.userData.heart = heart.clone();
    one.at.copy(at);
    one.goes.copy(goes);
    one.turn.setFromRotationMatrix(arm);
    one.spin.set(7 * (Math.random() - 0.3), 4 * (Math.random() - 0.5), 8 * (Math.random() - 0.3));
    one.age = 0;
    one.thick = 0.018;
    one.lies = one.fell = false;
    one.there = true;
  }

  step(dt: number) {
    const { shells, stores, mesh, land, m, q, v, s } = this;
    let kept = 0;
    for (const one of shells) if ((one.age += dt) < one.lasts) shells[kept++] = one;
    shells.length = kept;
    const sink = (one: Thing) => (one.lies ? 0.05 * Math.max(0, (one.age - one.lasts + LIES.sinks) / LIES.sinks) : 0);
    shells.forEach((one, i) => {
      this.fall(one, dt, land, 'shell');
      m.compose(v.copy(one.at).setY(one.at.y - sink(one)), one.turn, s.setScalar(one.size));
      mesh.setMatrixAt(i, m);
      this.lit.array[i] = Math.exp(-COLD * one.age);
    });
    mesh.count = kept;
    mesh.visible = kept > 0;
    if (kept) mesh.instanceMatrix.needsUpdate = this.lit.needsUpdate = true;
    for (const one of stores) {
      one.there &&= (one.age += dt) < one.lasts;
      one.mesh.visible = one.there;
      if (!one.there) continue;
      this.fall(one, dt, land, 'store');
      const heart = one.mesh.userData.heart as THREE.Vector3;
      one.mesh.matrix.compose(v.copy(one.at).setY(one.at.y - 1.6 * sink(one)), q.copy(one.turn), s.setScalar(1)).multiply(m.makeTranslation(-heart.x, -heart.y, -heart.z));
    }
    this.group.updateMatrixWorld(true);
  }

  private fall(one: Thing, dt: number, land: Land, what: Fallen) {
    if (one.lies) return;
    const { at, goes, spin, turn, thick } = one;
    goes.y -= G * dt;
    at.addScaledVector(goes, dt);
    const w = spin.length();
    if (w > 1e-3) turn.premultiply(this.q.setFromAxisAngle(this.v.copy(spin).divideScalar(w), w * dt)).normalize();
    const floor = land.height(at.x, at.z) + thick;
    if (at.y > floor) return;
    at.y = floor;
    if (!one.fell) this.onFalls?.(what, at);
    one.fell = true;
    goes.set(goes.x * HITS.across, -goes.y * HITS.back, goes.z * HITS.across);
    spin.multiplyScalar(0.45);
    if (goes.length() > HITS.stops) return;
    // it comes to rest on its side: what was up lies down on the sand
    one.lies = true;
    const n = land.normal(at.x, at.z, this.s, 0.4);
    const flat = this.v.set(thick > 0.01 ? 1 : 0, thick > 0.01 ? 0 : 1, 0).applyQuaternion(turn);
    if (flat.dot(n) < 0) flat.negate();
    turn.premultiply(this.q.setFromUnitVectors(flat.normalize(), n));
  }

  clear() {
    this.shells.length = 0;
    for (const one of this.stores) one.there = false;
    this.step(0);
  }

  dispose() {
    this.mesh.geometry.dispose();
    for (const { material } of [this.mesh, ...this.stores.map((s) => s.mesh)]) material.dispose();
    this.mesh.dispose();
  }
}

const thing = (): Thing => ({ at: new THREE.Vector3(), goes: new THREE.Vector3(), turn: new THREE.Quaternion(), spin: new THREE.Vector3(), size: 1, age: 0, lasts: LIES.stores, thick: 0.005, lies: false, fell: false });
