import * as THREE from 'three';
import type { Body } from '../core/Temporal';
import { breathe } from '../core/gently';
import { armFragment, armVertex } from '../shaders/arms.glsl';
import type { Carried } from './Bearing';
import { PARTS, type Part } from './Forge';
import type { Litter } from './Litter';
import { along, CYCLE, LOADING } from './Loading';
import { BORE, forge, HINGE, RINGS, WHEEL } from './Shapes';
import { KINDS, RULES, type ArmKind } from './kinds';

/** Someone farther than this, metres, holds one with fewer sides; beyond the next, nobody sees what they hold. */
const PLAIN = 9;
export const UNSEEN = 260;
/** Every part of it is no farther than this from its middle, metres; which is that far ahead of the hand. */
const REACH = 0.75;
const AHEAD = 0.18;
/** Nobody sees what falls out of one farther than that, metres. */
const FALLS = 24;
/** Where each lets go of what is left of a round, metres; how fast it leaves, metres per second: to the left, up, ahead. */
const PORTS: Record<ArmKind, { at: Three; goes: Three }> = {
  breaker: { at: [-0.026, 0.084, 0.04], goes: [-2.6, 1.5, -0.5] },
  needle: { at: [-0.024, 0.086, -0.01], goes: [-1.9, 1.7, -0.7] },
  rattle: { at: [-0.024, 0.062, 0.05], goes: [-2.3, 0.7, 0.5] },
};
/** The ember in each after a shot: how soon it calms down, per second; how it runs along the rings of the needle, metres per second. */
const CALMS: Record<ArmKind, number> = { breaker: 13, needle: 2.6, rattle: 16 };
const RUNS = 9;
/** How far the lid of the rattle opens, radians. */
const OPENS = 1.5;
type Three = readonly [number, number, number];

/** The shapes of all three, made once. */
export class Armoury {
  /** where what falls out of them goes */
  litter: Litter | null = null;
  readonly shapes = {} as Record<ArmKind, Record<'fine' | 'plain', Map<Part, THREE.BufferGeometry>>>;

  /** One at a time: the visit goes on. */
  static async open(phone: boolean) {
    const all = new Armoury();
    for (const kind of KINDS) {
      const plain = forge(kind, false);
      await breathe();
      all.shapes[kind] = { plain, fine: phone ? plain : forge(kind, true) };
      await breathe();
    }
    return all;
  }

  dispose() {
    for (const { fine, plain } of Object.values(this.shapes)) for (const set of [fine, plain]) for (const g of set.values()) g.dispose();
  }
}

/** One of them, as someone holds it. */
export class Arm implements Body {
  readonly group = new THREE.Group();
  readonly matrix = new THREE.Matrix4();
  readonly before = new THREE.Matrix4();
  readonly reach = REACH;
  readonly material: THREE.ShaderMaterial;
  private readonly heat = { value: 0 };
  private readonly flash = { value: new THREE.Vector3() };
  private readonly meshes = new Map<Part, THREE.Mesh>();
  private shown = '';
  private kind: ArmKind = 'breaker';
  private fresh = true;
  private turned = 0;
  private readonly hot = { value: new THREE.Vector2() };
  private away = 0;
  private shots = 0;
  private was: number | null = null;
  /** what is left of the last round is still in it */
  private full = false;
  /** how much there is of the ember, 0..1; where it runs, millimetres; a clock; how it jumps at each shot, 0..1 */
  private readonly beat = { value: new THREE.Vector4(1, -9e3, 0, 0) };

  /** `uniforms`: the light, and the shadow and the glow of whoever holds it. */
  constructor(private readonly armoury: Armoury, uniforms: Record<string, THREE.IUniform>) {
    this.material = new THREE.ShaderMaterial({ uniforms: { ...uniforms, uHeat: this.heat, uHot: this.hot, uFlash: this.flash, uBeat: this.beat }, vertexShader: armVertex, fragmentShader: armFragment, side: THREE.DoubleSide });
    this.group.name = 'Arm';
    this.group.matrixAutoUpdate = false;
    this.group.visible = false;
    for (const part of PARTS) {
      const mesh = new THREE.Mesh(armoury.shapes.breaker.plain.get(part), this.material);
      mesh.matrixAutoUpdate = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = -2;
      this.meshes.set(part, mesh);
      this.group.add(mesh);
    }
  }

  /** That one; from that far, metres. */
  show(kind: ArmKind, away: number) {
    this.away = away;
    const size = away < PLAIN ? 'fine' : 'plain';
    if (this.shown === kind + size) return;
    this.shown = kind + size;
    this.kind = kind;
    const end = 1e3 * MUZZLES[kind][2];
    this.hot.value.set(end - (kind === 'needle' ? 260 : 130), end);
    for (const [part, mesh] of this.meshes) {
      const shape = this.armoury.shapes[kind][size].get(part);
      mesh.visible = !!shape;
      if (shape) mesh.geometry = shape;
    }
  }

  hide() {
    this.group.visible = false;
    this.fresh = true;
  }

  /** It is there. */
  put(matrix: Readonly<THREE.Matrix4>) {
    const { group } = this;
    this.before.copy(this.matrix);
    group.matrix.copy(matrix);
    group.visible = true;
    group.updateMatrixWorld(true);
    this.matrix.copy(matrix).multiply(M.makeTranslation(0, 0.05, AHEAD));
    if (this.fresh) this.before.copy(this.matrix);
    this.fresh = false;
  }

  /** It is moved aside with whoever holds it. */
  carry(dx: number, dz: number) {
    const e = this.group.matrix.elements;
    e[12] += dx;
    e[14] += dz;
    this.group.updateMatrixWorld(true);
    this.matrix.elements[12] += dx;
    this.matrix.elements[14] += dz;
  }

  /** What moves on it, and what falls out of it. `store`: how far what holds the rounds was taken out; `gone`: it is not there. */
  move(dt: number, { since, shots, loading: t, charge, out }: Carried, store: Readonly<THREE.Vector3>, gone: boolean, heat: number, pressed: boolean) {
    const { kind, meshes, beat: { value: beat } } = this;
    const score = LOADING[kind];
    const part = (name: Part) => meshes.get(name)!.matrix.identity();
    const fresh = shots > this.shots;
    if (fresh) this.full = true;
    this.shots = shots;

    // ---- the ember in it: it goes down with the rounds, jumps at each shot, runs to the eye of the needle
    this.heat.value = heat;
    this.flash.value.set(since < 0.045 ? 0.5 : 0, 0, 0);
    const wakes = t === null ? 0 : smoothstep(t, 0.82, 0.88) * (1 - smoothstep(t, 0.9, 1));
    const some = t !== null && t > score.store.comes ? 1 : charge;
    beat.x += (some - beat.x) * (t !== null && t < 0.8 ? 1 : 1 - Math.exp(-14 * dt));
    beat.w = Math.max(Math.exp(-CALMS[kind] * since), 0.8 * wakes);
    beat.z += dt;
    const runs = t !== null && t > 0.86 ? (t - 0.86) * RULES[kind].loads : since;
    beat.y = kind === 'needle' ? Math.min(RINGS.from - 120 + 1e3 * RUNS * runs * (t === null ? 1 : 0.35), 9e3) : -9e3;

    // ---- what goes back
    const cycles = kind === 'needle' && t === null && since < RULES.needle.rests;
    const back = t !== null ? along(score.bolt, t) : cycles ? along(CYCLE.bolt, since / RULES.needle.rests) : 0;
    if (kind === 'breaker') part('bolt').setPosition(0, 0, -0.034 * Math.max(back, 1 - smoothstep(since, 0.012, 0.06)));
    else if (kind === 'rattle') part('bolt').makeTranslation(0, 0.088, -0.06).multiply(M.makeRotationX(-0.22 * Math.max(back, 1 - smoothstep(since, 0.01, 0.05)))).multiply(M.makeTranslation(0, -0.088, 0.06));
    else part('bolt').makeTranslation(0, 0.078, -0.046 * Math.max(back - 1, 0)).multiply(M.makeRotationZ(-0.95 * Math.min(back, 1))).multiply(M.makeTranslation(0, -0.078, 0));

    // ---- what turns
    const held = part('store');
    meshes.get('store')!.visible = !gone;
    if (kind === 'rattle') {
      const goal = shots + (t === null ? 0 : along(score.spin, t));
      this.turned += (goal - this.turned) * (Math.abs(goal - this.turned) > 20 ? 1 : 1 - Math.exp(-32 * dt));
      if (t === null && this.was !== null) this.turned -= along(score.spin, 1); // what the hand gave it is over
      const [z, y] = WHEEL;
      about(held, y, z, (this.turned * Math.PI) / 6);
      part('spin').makeTranslation(0, BORE * 1e-3, 0).multiply(M.makeRotationZ((this.turned * Math.PI) / 3)).multiply(M.makeTranslation(0, -BORE * 1e-3, 0));
      about(part('lid'), HINGE[1], HINGE[0], t === null ? 0 : OPENS * along(score.lid, t));
    }
    held.premultiply(M.makeTranslation(store.x, store.y, store.z));
    part('trigger').makeTranslation(0, 0, pressed ? -0.006 : 0);
    this.group.updateMatrixWorld(true);

    // ---- what falls out
    const { litter } = this.armoury;
    if (litter && this.away < FALLS && out > 0.5) {
      if (kind === 'needle' ? this.full && back > 1.6 : fresh) {
        this.full = false;
        const { at, goes } = PORTS[kind];
        const chance = () => 0.75 + 0.5 * Math.random();
        litter.shell(kind, AT.set(...at).applyMatrix4(this.group.matrix), GOES.set(goes[0] * chance(), goes[1] * chance(), goes[2] * chance()).applyQuaternion(TURN.setFromRotationMatrix(this.group.matrix)), TURN);
      }
      const { heart, falls, thrown } = score.store;
      if (t !== null && t >= falls && (this.was ?? 0) < falls) {
        const shape = this.armoury.shapes[kind].plain.get('store')!;
        TURN.setFromRotationMatrix(this.group.matrix);
        litter.store(shape, AT.set(...heart), this.group.matrix, HERE.copy(AT).add(store).applyMatrix4(this.group.matrix), GOES.set(...thrown).applyQuaternion(TURN));
      }
    }
    this.was = t;
  }

  /** Where its shots leave it. */
  muzzle(target: THREE.Vector3) {
    return target.set(...MUZZLES[this.kind]).applyMatrix4(this.group.matrix);
  }

  dispose() {
    this.material.dispose();
  }
}

const { smoothstep } = THREE.MathUtils;
const M = new THREE.Matrix4();
const AT = new THREE.Vector3();
const HERE = new THREE.Vector3();
const GOES = new THREE.Vector3();
const TURN = new THREE.Quaternion();
/** Turned about something that lies across the arm there, millimetres. */
const about = (m: THREE.Matrix4, y: number, z: number, turn: number) => m.makeTranslation(0, y * 1e-3, z * 1e-3).multiply(M.makeRotationX(turn)).multiply(M.makeTranslation(0, -y * 1e-3, -z * 1e-3));
const MUZZLES: Record<ArmKind, readonly [number, number, number]> = { breaker: [0, 0.08, 0.525], needle: [0, 0.078, 0.925], rattle: [0, 0.088, 0.25] };
