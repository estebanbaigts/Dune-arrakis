import * as THREE from 'three';
import { dustFragment, dustVertex } from '../shaders/dust.glsl';
import type { Land } from '../world/Land';

/** the wind of the erg carries what flies: metres per second, east */
const WIND = 3.4;
/** sand that hangs in the air still goes up that fast, metres per second */
const RISES = 0.35;
/**
 * A craft that rushes low over the sand leaves a wake, all of it between these two speeds, metres per second: seconds
 * behind it where it rises, how much narrower it starts, how many times larger, higher and thicker than what the wings blow away.
 */
const WAKE = { from: 48, to: 100, behind: 0.1, narrow: 0.35, size: 2.2, grow: 2.6, up: 3.2, thick: 0.9 };

/** One of them; metres, metres per second, seconds. */
export interface Puff {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  grow: number;
  turn: number;
  spin: number;
  thick: number;
  /** how fast it goes up in the end; it is smoke, not sand */
  rises: number;
  soot: boolean;
  age: number;
  life: number;
}

/**
 * What the wings blow away when the craft is close to the sand: it leaves in a
 * ring from under the hull, rolls over the ripples, rises and thins out, taken
 * by the wind. The puffs stay where they were born: a craft that runs low over
 * the dunes draws a long trail.
 */
export class Dust {
  readonly mesh: THREE.Mesh;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly puffs: Puff[];
  private readonly place: THREE.InstancedBufferAttribute;
  private readonly look: THREE.InstancedBufferAttribute;
  private next = 0;
  private due = 0;
  private alive = 0;

  constructor(shared: Record<string, THREE.IUniform>, private readonly land: Land, private readonly phone: boolean, n = phone ? 64 : 150) {
    this.puffs = Array.from({ length: n }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0, grow: 0, turn: 0, spin: 0, thick: 0, rises: RISES, soot: false, age: 1, life: 1 }));
    this.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    this.geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.place = new THREE.InstancedBufferAttribute(new Float32Array(4 * n), 4).setUsage(THREE.DynamicDrawUsage);
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(4 * n), 4).setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('puff', this.place);
    this.geometry.setAttribute('look', this.look);
    this.geometry.instanceCount = n;
    this.mesh = new THREE.Mesh(
      this.geometry,
      new THREE.ShaderMaterial({
        uniforms: { ...shared, uStretch: { value: 0.72 } },
        vertexShader: dustVertex,
        fragmentShader: dustFragment,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.SrcAlphaFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      }),
    );
    this.mesh.name = 'Dust';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
    this.mesh.visible = false;
  }

  /** `wash`: 0..1, how hard the wings blow on the sand under `at`; `vx, vz`: how fast the craft goes. */
  step(dt: number, at: THREE.Vector3, wash: number, vx: number, vz: number) {
    // ---- new ones
    const rate = (this.phone ? 20 : 46) * wash;
    this.due = Math.min(this.due + rate * dt, 6);
    while (this.due >= 1) {
      this.due--;
      this.throw(at, wash, vx, vz, dt);
    }
    if (!this.alive && !this.mesh.visible) return;
    // ---- and all of them on their way
    this.alive = 0;
    const [place, look] = [this.place.array as Float32Array, this.look.array as Float32Array];
    const slow = Math.exp(-1.25 * dt);
    this.puffs.forEach((p, i) => {
      p.age += dt / p.life;
      const o = 4 * i;
      if (p.age >= 1) {
        look[o] = 0;
        return;
      }
      this.alive++;
      p.vx = WIND + (p.vx - WIND) * slow;
      p.vz *= slow;
      p.vy = p.rises + (p.vy - p.rises) * slow;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.y += p.vy * dt;
      p.size += p.grow * dt * (1.3 - p.age);
      p.turn += p.spin * dt;
      p.y = Math.max(p.y, this.land.height(p.x, p.z) + 0.2 * p.size);
      place[o] = p.x;
      place[o + 1] = p.y;
      place[o + 2] = p.z;
      place[o + 3] = p.size;
      const out = 1 - p.age;
      look[o] = p.thick * Math.min(p.age * 9, 1) * out * out * (3 - 2 * out);
      look[o + 1] = p.turn;
      look[o + 3] = p.age;
    });
    this.mesh.visible = this.alive > 0;
    this.place.needsUpdate = this.look.needsUpdate = true;
  }

  /** One of them, wherever something else than the wings throws it up. */
  toss(puff: Omit<Puff, 'age' | 'turn' | 'spin' | 'rises' | 'soot'> & Partial<Puff>) {
    const i = this.next;
    this.next = (i + 1) % this.puffs.length;
    const { soot = false, rises = RISES } = puff;
    Object.assign(this.puffs[i], { turn: Math.random() * 6.3, spin: (Math.random() - 0.5) * 0.7, ...puff, soot, rises, age: 0 });
    // below zero, it is soot (shaders/dust.glsl.ts)
    (this.look.array as Float32Array)[4 * i + 2] = (soot ? -1 : 1) * (1 + i + 40 * Math.random());
    this.alive++;
  }

  /** The air is clear again. */
  clear() {
    for (const p of this.puffs) p.age = 1;
    this.alive = this.due = 0;
    this.mesh.visible = false;
  }

  private throw(at: THREE.Vector3, wash: number, vx: number, vz: number, dt: number) {
    const i = this.next;
    this.next = (i + 1) % this.puffs.length;
    const p = this.puffs[i];
    const fast = THREE.MathUtils.smoothstep(Math.hypot(vx, vz), WAKE.from, WAKE.to);
    const a = Math.random() * 2 * Math.PI;
    const r = (2.2 + 5.2 * Math.sqrt(Math.random())) * (1 - WAKE.narrow * fast);
    const back = Math.random() * dt + WAKE.behind * fast;
    p.x = at.x + Math.cos(a) * r - vx * back;
    p.z = at.z + Math.sin(a) * r - vz * back;
    const out = (5.5 + 8 * Math.random()) * (0.45 + 0.55 * wash);
    p.vx = Math.cos(a) * out + 0.12 * vx;
    p.vz = Math.sin(a) * out + 0.12 * vz;
    p.vy = 0.5 + 1.9 * Math.random() * wash * (1 + WAKE.up * fast);
    p.size = (0.8 + 1.1 * Math.random()) * (1 + WAKE.size * fast);
    p.grow = (1.5 + 1.7 * Math.random()) * (1 + WAKE.grow * fast);
    p.y = this.land.height(p.x, p.z) + 0.2 * p.size;
    p.turn = Math.random() * 6.3;
    p.spin = (Math.random() - 0.5) * 0.7;
    p.thick = (0.2 + 0.36 * Math.random()) * wash * (this.phone ? 1.25 : 1) * (1 + WAKE.thick * fast);
    p.age = 0;
    p.life = 1.9 + 2.3 * Math.random();
    (this.look.array as Float32Array)[4 * i + 2] = i + 40 * Math.random();
    this.alive++;
  }

  dispose() {
    this.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
