import * as THREE from 'three';
import type { Drive, Foot } from '../rides/Drive';
import { sprayFragment, sprayVertex } from '../shaders/spray.glsl';
import type { Land } from '../world/Land';
import { Dust } from './Dust';

/** How many grains and how many puffs of dust there may be at once; which share of what Blender throws. */
const MANY = { computer: { grains: 12000, puffs: 150, much: 1.8 }, phone: { grains: 3000, puffs: 50, much: 0.5 } } as const;
/** Seconds a grain flies at most. */
const LIVES = 2.2;
/** All of it nearer than that, metres; no grain farther than this, only dust; and nothing at all from there on. */
const SEEN = { all: 45, grains: 220, dust: 900 } as const;

/** What a round lifts out of the sand is twice as large from so far, metres, and no larger than from there. */
const FARTHER = { twice: 160, most: 400 } as const;

const { clamp } = THREE.MathUtils;
const between = (a: number, b: number) => a + (b - a) * Math.random();

/**
 * The sand the machines throw, as Blender threw it (production/blender/exports/rides/spray.js, branch blender): the wheel
 * throws it back and up, most of it when it digs; a skate opens it, a sheet on each side, the higher one out of the turn;
 * a landing makes a crown of it; the turbine of the Gale lifts what lies behind it.
 */
export class Spray {
  readonly group = new THREE.Group();
  private readonly dust: Dust;
  private readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly born: THREE.InstancedBufferAttribute;
  private readonly goes: THREE.InstancedBufferAttribute;
  private readonly most: number;
  private readonly much: number;
  private next = 0;
  /** how many were thrown since they were last told to the graphics card */
  private fresh = 0;
  private now = 0;
  private last = -Infinity;
  private readonly at = new THREE.Vector3();

  constructor(shared: Record<string, THREE.IUniform>, land: Land, phone: boolean) {
    const { grains, puffs, much } = phone ? MANY.phone : MANY.computer;
    this.most = grains;
    this.much = much;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const own = () => new THREE.InstancedBufferAttribute(new Float32Array(4 * grains), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('born', (this.born = own()));
    g.setAttribute('goes', (this.goes = own()));
    g.instanceCount = grains;
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: { ...shared, uNow: { value: 0 }, uLives: { value: LIVES } },
        vertexShader: sprayVertex, fragmentShader: sprayFragment,
        transparent: true, depthTest: false, depthWrite: false,
        blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      }),
    );
    this.mesh.name = 'Spray';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 22;
    this.mesh.visible = false;
    this.dust = new Dust(shared, land, phone, puffs);
    this.dust.mesh.renderOrder = 21;
    this.group.add(this.dust.mesh, this.mesh);
  }

  private grain(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number) {
    this.born.setXYZW(this.next, x, y, z, this.now - Math.random() * 0.016);
    this.goes.setXYZW(this.next, vx, vy, vz, size);
    this.next = (this.next + 1) % this.most;
    this.fresh++;
    this.last = this.now;
  }

  /** Grains that something else throws: as many as are worth it from so far. */
  fling(count: number, away: number, one: () => readonly [x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number]) {
    const k = count * this.share(away);
    for (let i = Math.floor(k) + (Math.random() < k % 1 ? 1 : 0); i > 0; i--) this.grain(...one());
  }

  private puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, grow: number, thick: number, life: number) {
    this.dust.toss({ x, y, z, vx, vy, vz, size, grow, thick: Math.min(1.9 * thick, 0.95), life: 1.25 * life });
  }

  /** The blast of a gun of a machine, right over the sand, `high` metres: a thread of smoke, and what it lifts; it goes that fast, east and south. */
  blast(at: Readonly<THREE.Vector3>, way: Readonly<THREE.Vector3>, high: number, [vx, vz]: readonly [number, number], eye: Readonly<THREE.Vector3>) {
    const away = at.distanceTo(eye);
    if (away > SEEN.dust) return;
    if (Math.random() < 0.7 * this.much + 0.2) this.puff(at.x + 0.3 * way.x, at.y, at.z + 0.3 * way.z, 5 * way.x + 0.9 * vx, 0.5, 5 * way.z + 0.9 * vz, 0.05, between(0.5, 0.9), 0.1, between(0.4, 0.8));
    const close = clamp(1.5 - high, 0, 1);
    const [x, y, z] = [at.x + 0.5 * way.x, at.y - high, at.z + 0.5 * way.z];
    for (let i = Math.round(46 * close * this.share(away)); i--; ) {
      const [a, r] = [between(0, 2 * Math.PI), between(0.5, 3)];
      this.grain(x + 0.2 * Math.cos(a), y + 0.02, z + 0.2 * Math.sin(a), r * Math.cos(a) + 2 * way.x + 0.5 * vx, between(0.3, 1.5), r * Math.sin(a) + 2 * way.z + 0.5 * vz, between(0.003, 0.008));
    }
    if (close > 0.1 && Math.random() < 0.5) this.puff(x, y + 0.08, z, 3 * way.x + 0.7 * vx, 0.35, 3 * way.z + 0.7 * vz, 0.16, between(1, 1.7), 0.2 * close, between(0.6, 1.1));
  }

  /** One of their rounds meets the sand: a jet that leans back towards the gun, a ring of dust around it. */
  struck(at: Readonly<THREE.Vector3>, way: Readonly<THREE.Vector3>, eye: Readonly<THREE.Vector3>) {
    const away = at.distanceTo(eye);
    if (away > SEEN.dust) return;
    for (let i = Math.round(70 * this.share(away)); i--; ) {
      const [a, r] = [between(0, 2 * Math.PI), 2.6 * Math.random() ** 2];
      this.grain(at.x, at.y + 0.03, at.z, r * Math.cos(a) - way.x * between(0, 1.6), between(1.5, 8.5) * (1 - r / 4), r * Math.sin(a) - way.z * between(0, 1.6), between(0.006, 0.017));
    }
    // from afar only what is large is seen
    const far = 1 + Math.min(away, FARTHER.most) / FARTHER.twice;
    this.puff(at.x, at.y + 0.15, at.z, -0.5 * way.x, 3.4 * far, -0.5 * way.z, 0.14 * far, between(0.7, 1.1) * far, 0.55, between(0.9, 1.5));
    this.puff(at.x, at.y + 0.12, at.z, between(-0.6, 0.6), 0.9, between(-0.6, 0.6), 0.22 * far, between(0.9, 1.5) * far, 0.42, between(1.2, 2.2));
  }

  /** What is worth throwing, that far from the eye, metres. */
  private share(away: number) {
    return this.much * (away > SEEN.grains ? 0 : away < SEEN.all ? 1 : SEEN.all / away);
  }

  /** What a machine throws, for a moment; `eye`: who sees it. */
  throw(drive: Drive, dt: number, eye: Readonly<THREE.Vector3>) {
    const away = Math.hypot(drive.x - eye.x, drive.y - eye.y, drive.z - eye.z);
    if (away > SEEN.dust) return;
    const share = this.share(away);
    const [s, c] = [Math.sin(drive.turn), Math.cos(drive.turn)];
    const side = clamp((drive.v * drive.v * drive.bend) / 9.81, -1.5, 1.5);
    const v = Math.abs(drive.v);
    const way = Math.sign(drive.v) || 1;
    const many = (rate: number) => {
      const k = Math.max(rate, 0) * dt * share;
      return Math.floor(k) + (Math.random() < k % 1 ? 1 : 0);
    };
    const soft = (rate: number) => Math.random() < rate * dt * (this.much < 1 ? 0.5 : 1);
    /** from its own axes, ahead and to its left, to the world, east and south */
    const out = (ahead: number, left: number): [number, number] => [ahead * s + left * c, ahead * c - left * s];
    for (const f of drive.feet) {
      const load = f.over < 0.01 ? Math.min(f.press, 3) : 0;
      if (!load) continue;
      if (f.trail.kind === 'wheel') this.wheel(f, drive.gas, load, v, way, side, many, soft, out);
      else this.skate(f, load, v, way, side, many, soft, out);
    }
    const b = drive.gale;
    if (drive.rules.fan && b > 0.3) {
      const [ax, az] = out(-3.2, between(-0.7, 0.7));
      if (soft(22 * b)) {
        const [bx, bz] = out(-between(2, 7) * b + v * 0.5, between(-1.5, 1.5));
        this.puff(drive.x + ax, drive.y + 0.3, drive.z + az, bx, between(0.3, 1.2), bz, 0.5, between(1.3, 2.4), 0.3 * b, between(1, 2));
      }
      for (let i = many(110 * b); i--; ) {
        const [bx, bz] = out(-between(3, 10) * b + v * 0.6, between(-2, 2));
        this.grain(drive.x + ax, drive.y + 0.05, drive.z + az, bx, between(0.3, 1.8), bz, between(0.003, 0.007));
      }
    }
    if (drive.landed > 1) this.crown(drive, share);
  }

  /** Its paddles throw it back and up; most of it when it digs. */
  private wheel(f: Foot, gas: number, load: number, v: number, way: number, side: number, many: (r: number) => number, soft: (r: number) => boolean, out: (a: number, l: number) => [number, number]) {
    const dig = gas * Math.max(0, 1 - v / 16) + (0.22 + 0.25 * gas) * Math.min(v / 10, 1) + 0.6 * Math.abs(side);
    for (let i = many(2600 * dig * load); i--; ) {
      const [ax, az] = out(-between(0.15, 0.45), between(-0.15, 0.15));
      const [bx, bz] = out(way * v * 0.45 - between(1.5, 7.5) * (0.4 + dig), between(-0.9, 0.9) - side * 3);
      this.grain(f.x + ax, f.y + 0.05, f.z + az, bx, between(0.8, 4.6) * (0.5 + 0.6 * dig), bz, between(0.006, 0.017));
    }
    if (!soft(34 * (0.5 + dig) * Math.min(v / 3 + gas, 1))) return;
    const [bx, bz] = out(way * v * 0.25, between(-0.4, 0.4));
    this.puff(f.x, f.y + 0.25, f.z, bx, between(0.3, 1.1), bz, 0.35, between(1, 1.9), 0.26 + 0.3 * dig, between(1.1, 2.3));
  }

  /** It opens the sand: a sheet on each side, the higher one out of the turn. */
  private skate(f: Foot, load: number, v: number, way: number, side: number, many: (r: number) => number, soft: (r: number) => boolean, out: (a: number, l: number) => [number, number]) {
    const k = Math.min(v / 14, 1.5);
    for (const d of [-1, 1]) {
      const more = Math.max(0.25, 1 - d * Math.sign(side) * Math.min(Math.abs(side) * 1.4, 1));
      for (let i = many(3300 * k * k * load * more * f.share); i--; ) {
        const [ax, az] = out(between(-0.1, 0.5), (d * f.trail.wide) / 2);
        const [bx, bz] = out(way * v * between(0.35, 0.75), d * between(0.4, 2.6) * k * more);
        this.grain(f.x + ax, f.y + 0.03, f.z + az, bx, between(0.4, 2.6) * k * more, bz, between(0.005, 0.014));
      }
    }
    if (!soft(20 * k * load * (0.5 + Math.abs(side)))) return;
    const [bx, bz] = out(way * v * 0.35, -side * 1.5);
    this.puff(f.x, f.y + 0.12, f.z, bx, between(0.2, 0.7), bz, 0.25, between(0.8, 1.5), 0.2 + 0.22 * Math.abs(side), between(0.9, 1.8));
  }

  /** All around each foot, as it comes down. */
  private crown({ feet, landed, v, turn }: Drive, share: number) {
    const [s, c] = [Math.sin(turn), Math.cos(turn)];
    for (const f of feet)
      for (let i = Math.round(Math.min(landed, 7) * 45 * share); i--; ) {
        const a = between(0, 2 * Math.PI);
        const r = between(0.8, 3.2) * Math.min(landed / 4, 1.4);
        this.grain(f.x + 0.25 * Math.cos(a), f.y + 0.04, f.z + 0.25 * Math.sin(a), r * Math.cos(a) + v * s * 0.6, between(0.6, 3.6) * Math.min(landed / 4, 1.3), r * Math.sin(a) + v * c * 0.6, between(0.004, 0.011));
        if (i % 24 === 0) this.puff(f.x, f.y + 0.2, f.z, r * Math.cos(a) * 0.8 + v * s * 0.4, between(0.4, 1.1), r * Math.sin(a) * 0.8 + v * c * 0.4, 0.4, 1.8, 0.5, 1.8);
      }
  }

  step(dt: number) {
    this.now += dt;
    this.dust.step(dt, this.at, 0, 0, 0);
  }

  /** What was thrown since goes to the graphics card. Before the picture. */
  draw() {
    this.mesh.visible = this.now - this.last < LIVES;
    this.mesh.material.uniforms.uNow.value = this.now;
    if (!this.fresh) return;
    const n = Math.min(this.fresh, this.most);
    const from = (this.next - n + this.most) % this.most;
    for (const a of [this.born, this.goes]) {
      a.clearUpdateRanges();
      a.addUpdateRange(4 * from, 4 * Math.min(n, this.most - from));
      if (from + n > this.most) a.addUpdateRange(0, 4 * (from + n - this.most));
      a.needsUpdate = true;
    }
    this.fresh = 0;
  }

  /** The air is clear again. */
  clear() {
    this.last = -Infinity;
    (this.goes.array as Float32Array).fill(0);
    this.fresh = this.most;
    this.dust.clear();
  }

  dispose() {
    this.dust.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
