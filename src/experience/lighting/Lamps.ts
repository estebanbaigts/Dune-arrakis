import * as THREE from 'three';
import { beamFragment, beamVertex } from '../shaders/beam.glsl';
import { LAMPS } from '../shaders/lamp.glsl';

/** What a lamp is made of: its colour, W/sr facing it; how wide its heart is and how far it reaches, metres; how wide its beam opens, degrees (0: it shines all around). */
export interface Lamp {
  readonly color: readonly [number, number, number];
  readonly heart: number;
  readonly reach: number;
  readonly opens: number;
}

/** The landing light of a craft; the headlight of a machine; the floods of the harvester; what a jet burns; the light of a ray, the floods of the Enclume, all that burns under it. */
export const LIGHTS = {
  craft: { color: [30000, 24600, 17400], heart: 7, reach: 240, opens: 36 },
  lame: { color: [19000, 15400, 10600], heart: 6, reach: 150, opens: 38 },
  rafale: { color: [23000, 18400, 12500], heart: 7, reach: 160, opens: 42 },
  flood: { color: [36000, 26500, 14500], heart: 17, reach: 300, opens: 74 },
  ray: { color: [25000, 22000, 18500], heart: 6, reach: 230, opens: 34 },
  hull: { color: [30000, 23000, 14000], heart: 14, reach: 240, opens: 80 },
  lift: { color: [5200, 1900, 420], heart: 9, reach: 150, opens: 0 },
  jet: { color: [360, 130, 26], heart: 3, reach: 60, opens: 0 },
} as const satisfies Record<string, Lamp>;
/**
 * A shot: what it sends for each metre of flame, how far it is seen; all that burns at once is no brighter than that.
 * It dies out over `fades` seconds at least, and the next one from about there (`apart`, metres) takes it up: a burst glows,
 * it never flickers over the whole picture.
 */
const FLASH = { color: [60, 30, 9], heart: 1.8, reach: 19, most: 6, fades: 0.34, apart: 12 } as const;
/** Share of the light that a metre of air sends back, by a clear night. */
const THICK = 0.00004;

interface Flash {
  readonly at: THREE.Vector3;
  readonly wide: number;
  readonly life: number;
  age: number;
}
interface Lit {
  readonly at: THREE.Vector4;
  readonly of: THREE.Vector4;
  readonly to: THREE.Vector4;
  weighs: number;
}

/**
 * The lamps of the night: those of the machines, the shots, the fires. They
 * light every surface near them and the dust of the air. Told anew for each
 * picture, only those that matter most to the eye are kept. By day none is.
 */
export class Lamps {
  readonly uniforms = {
    uLampAt: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4()) },
    uLampOf: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4()) },
    uLampTo: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4(0, -1, 0, -2)) },
    uLampsLit: { value: 0 },
  };
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** 0 by day .. 1 when it is time to light them */
  dark = 0;
  private readonly most: number;
  private readonly eye = new THREE.Vector3();
  private readonly pool: Lit[] = Array.from({ length: 48 }, () => ({ at: new THREE.Vector4(), of: new THREE.Vector4(), to: new THREE.Vector4(), weighs: 0 }));
  private readonly told: Lit[] = [];
  private readonly flashes: Flash[] = [];

  constructor(behind: Record<string, THREE.IUniform>, phone: boolean) {
    this.most = phone ? LAMPS / 2 : LAMPS;
    const triangle = new THREE.BufferGeometry();
    triangle.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.mesh = new THREE.Mesh(triangle, new THREE.ShaderMaterial({
      uniforms: { ...behind, ...this.uniforms, uThick: { value: THICK } }, vertexShader: beamVertex, fragmentShader: beamFragment, transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    }));
    this.mesh.name = 'Beams';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
    this.mesh.visible = false;
  }

  /** Something has just burnt there, that wide, for so many seconds. */
  readonly flash = (at: Readonly<THREE.Vector3>, wide: number, life: number) => {
    if (this.dark <= 0) return;
    const { flashes } = this;
    const known = flashes.findIndex((f) => f.at.distanceTo(at) < FLASH.apart);
    const before = known < 0 ? 0 : flashes[known].wide * Math.max(1 - flashes[known].age / flashes[known].life, 0);
    if (known >= 0) flashes.splice(known, 1);
    else if (flashes.length >= 24) flashes.shift();
    flashes.push({ at: at.clone(), wide: Math.max(before, Math.min(wide, FLASH.most)), life: Math.max(life, FLASH.fades), age: 0 });
  };

  step(dt: number) {
    for (const f of this.flashes) f.age += dt;
    for (let i = this.flashes.length - 1; i >= 0; i--) if (this.flashes[i].age >= this.flashes[i].life) this.flashes.splice(i, 1);
  }

  /** A new picture, seen from there. */
  begin(eye: Readonly<THREE.Vector3>, dark: number) {
    this.dark = dark;
    this.eye.copy(eye);
    this.told.length = 0;
    if (dark <= 0) this.flashes.length = 0;
  }

  /** One is lit there, that much, and looks that way. */
  add({ color, heart, reach, opens }: Lamp, at: Readonly<THREE.Vector3>, power: number, way?: Readonly<THREE.Vector3>) {
    const p = power * this.dark;
    const far = at.distanceTo(this.eye);
    if (p < 0.004 || this.told.length >= this.pool.length) return;
    const lit = this.pool[this.told.length];
    lit.at.set(at.x, at.y, at.z, reach);
    lit.of.set(color[0] * p, color[1] * p, color[2] * p, heart * heart);
    if (way && opens) lit.to.set(way.x, way.y, way.z, Math.cos(THREE.MathUtils.degToRad(opens)));
    else lit.to.set(0, -1, 0, -2);
    lit.weighs = (color[1] * p * (reach + 30)) / (Math.max(far - reach, 0) + 0.2 * far + 30) ** 2;
    this.told.push(lit);
  }

  /** Those that matter most are lit. */
  end() {
    for (const f of this.flashes) {
      const left = 1 - f.age / f.life;
      if (left > 0) this.add({ ...FLASH, reach: FLASH.reach * Math.sqrt(1 + f.wide), opens: 0 }, f.at, f.wide * left);
    }
    const { uniforms: u, told } = this;
    told.sort((a, b) => b.weighs - a.weighs);
    const n = Math.min(told.length, this.most);
    for (let i = 0; i < n; i++) {
      u.uLampAt.value[i].copy(told[i].at);
      u.uLampOf.value[i].copy(told[i].of);
      u.uLampTo.value[i].copy(told[i].to);
    }
    u.uLampsLit.value = n;
    this.mesh.visible = n > 0;
  }
}
