import * as THREE from 'three';
import { hookFragment, hookVertex, ropeVertex } from '../shaders/hook.glsl';

/**
 * A hook of forged iron. Metres, from its ring to its point: towards whoever holds it, over the hide, half as thick as it
 * is there. It goes over the edge, and its point is in the hide.
 */
const IRON = [
  [1.5, 0.09, 0.019], [1.05, 0.11, 0.022], [0.5, 0.15, 0.025], [0.06, 0.2, 0.028], [-0.13, 0.235, 0.03],
  [-0.29, 0.21, 0.029], [-0.385, 0.12, 0.026], [-0.4, 0.0, 0.021], [-0.365, -0.12, 0.013], [-0.32, -0.21, 0.003],
] as const;
/** Its ring, and the rope wound around its shaft: metres. */
const RING = { at: 1.55, round: 0.055, thick: 0.014 };
const WOUND = { from: 1.0, to: 1.36, thick: 0.034 };
/** Whoever holds them, seen from afar: how wide the cloak is at that height, metres. */
const CLOAK = [[0.02, 0.4], [0.25, 0.35], [0.8, 0.27], [1.15, 0.25], [1.38, 0.28], [1.47, 0.19], [1.53, 0.1], [1.6, 0.13], [1.7, 0.13], [1.79, 0.075], [1.81, 0]] as const;
/** How tall they are at least in the picture, how thick a rope is, shares of its height: seen from where all of the worm shows they would not be a point of it. */
const LEAST = { tall: 0.018, thick: 0.0011 };
const LOOKS = { iron: [0.1, 0.075, 0.06, 1], rope: [0.3, 0.215, 0.125, 0], cloth: [0.17, 0.125, 0.09, 0] } as const;
/** A rope: half as thick as it is, metres; pieces along it, around it. How many times per second it trembles, how far, share of its length, and how much of that as soon as it is taut. */
const ROPE = { thick: 0.021, long: 22, round: 7, trembles: 9, much: 0.0016, taut: 0.35 };
const SIDES = 9;

/** One hook in the world: where it goes over the hide, the way that faces there; the hand that holds its rope; how low that hangs, share of its length. */
export interface Planted {
  at: THREE.Vector3;
  up: THREE.Vector3;
  hand: THREE.Vector3;
  hangs: number;
}

const painted = (g: THREE.BufferGeometry, look: readonly number[]) => {
  const n = g.getAttribute('position').count;
  g.deleteAttribute('uv');
  return g.setAttribute('aLook', new THREE.BufferAttribute(new Float32Array(Array.from({ length: n }, () => look).flat()), 4));
};

const joined = (parts: THREE.BufferGeometry[]) => {
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'aLook']) {
    const all = parts.map((p) => p.getAttribute(name) as THREE.BufferAttribute);
    g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(all.flatMap((a) => [...a.array])), all[0].itemSize));
  }
  let first = 0;
  const index = parts.flatMap((p) => {
    const own = [...p.getIndex()!.array].map((i) => i + first);
    first += p.getAttribute('position').count;
    return own;
  });
  parts.forEach((p) => p.dispose());
  return g.setIndex(index);
};

/** Hammered, not turned: the sides of its shaft are flat. */
const forged = () => {
  const curve = new THREE.CatmullRomCurve3(IRON.map(([z, y]) => new THREE.Vector3(0, y, z)), false, 'centripetal');
  const thick = (t: number) => {
    const f = t * (IRON.length - 1);
    const i = Math.min(Math.floor(f), IRON.length - 2);
    return THREE.MathUtils.lerp(IRON[i][2], IRON[i + 1][2], f - i);
  };
  const steps = 40;
  const tube = new THREE.TubeGeometry(curve, steps, 1, SIDES, false);
  const at = tube.getAttribute('position');
  const middle = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let k = 0; k <= steps; k++) {
    curve.getPointAt(k / steps, middle);
    const r = thick(curve.getUtoTmapping(k / steps, 0));
    for (let i = k * (SIDES + 1); i < (k + 1) * (SIDES + 1); i++) {
      v.fromBufferAttribute(at, i).sub(middle).multiplyScalar(r).add(middle);
      at.setXYZ(i, v.x, v.y, v.z);
    }
  }
  const ring = new THREE.TorusGeometry(RING.round, RING.thick, 6, 14).translate(0, 0.09, RING.at);
  const wound = new THREE.CylinderGeometry(WOUND.thick, WOUND.thick, WOUND.to - WOUND.from, SIDES, 1, true).rotateX(Math.PI / 2 + 0.045).translate(0, 0.108, (WOUND.from + WOUND.to) / 2);
  return joined([painted(tube, LOOKS.iron), painted(ring, LOOKS.iron), painted(wound, LOOKS.rope)]);
};

/** Points of a rope: how far along it, and where around it; which part of a turn that is. */
const twisted = () => {
  const at: number[] = [];
  const turn: number[] = [];
  const index: number[] = [];
  for (let k = 0; k <= ROPE.long; k++)
    for (let i = 0; i <= ROPE.round; i++) {
      const a = (i / ROPE.round) * 2 * Math.PI;
      at.push(k / ROPE.long, Math.cos(a), Math.sin(a));
      turn.push(i / ROPE.round);
      if (k === ROPE.long || i === ROPE.round) continue;
      const p = k * (ROPE.round + 1) + i;
      index.push(p, p + 1, p + ROPE.round + 1, p + 1, p + ROPE.round + 2, p + ROPE.round + 1);
    }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)).setAttribute('aTurn', new THREE.Float32BufferAttribute(turn, 1)).setIndex(index);
};

/** What one holds the worm by: two hooks, two ropes; and, for the eye that is far away, whoever holds them. */
export class Hooks {
  readonly group = new THREE.Group();
  readonly someone: THREE.Mesh;
  private readonly irons: THREE.Mesh[];
  private readonly ropes: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[];
  private clock = 0;
  private readonly x = new THREE.Vector3();
  private readonly y = new THREE.Vector3();
  private readonly z = new THREE.Vector3();
  private readonly m = new THREE.Matrix4();

  constructor(private readonly uniforms: Record<string, THREE.IUniform>) {
    const solid = (tall: number, least: number) =>
      new THREE.ShaderMaterial({ uniforms: { ...uniforms, uLeast: { value: least / tall } }, vertexShader: hookVertex, fragmentShader: hookFragment });
    const metal = solid(1, 0);
    const iron = forged();
    const rope = twisted();
    this.irons = [0, 1].map(() => new THREE.Mesh(iron, metal));
    this.ropes = [0, 1].map(() => {
      const own = { uTo: { value: new THREE.Vector3(0, 0, 1) }, uThick: { value: ROPE.thick }, uHangs: { value: new THREE.Vector2() }, uLeast: { value: LEAST.thick } };
      return new THREE.Mesh(rope, new THREE.ShaderMaterial({ uniforms: { ...uniforms, ...own }, vertexShader: ropeVertex, fragmentShader: hookFragment, side: THREE.DoubleSide }));
    });
    this.someone = new THREE.Mesh(painted(new THREE.LatheGeometry(CLOAK.map(([y, r]) => new THREE.Vector2(r, y)), 12), LOOKS.cloth), solid(CLOAK[CLOAK.length - 1][0], LEAST.tall));
    this.group.name = 'Hooks';
    this.group.visible = false;
    for (const m of this.parts) {
      m.frustumCulled = false;
      m.renderOrder = -1;
      this.group.add(m);
    }
  }

  /** The same, in the hands of someone else. */
  twin() {
    return new Hooks(this.uniforms);
  }

  get parts(): THREE.Mesh[] {
    return [...this.irons, ...this.ropes, this.someone];
  }

  /** A moment further. `shakes`: 0..1, how hard it does. Whoever holds them: where they stand, and look, radians. */
  hold(dt: number, planted: readonly Planted[], shakes: number, feet: Readonly<THREE.Vector3>, azimuth: number) {
    const { x, y, z, m } = this;
    this.clock += dt;
    this.group.visible = true;
    planted.forEach(({ at, up, hand, hangs }, i) => {
      const iron = this.irons[i];
      z.subVectors(hand, at);
      // its shaft goes to the hand, its point into the hide
      y.copy(up).addScaledVector(z, -up.dot(z) / z.lengthSq()).normalize();
      z.normalize();
      x.crossVectors(y, z);
      iron.position.copy(at);
      iron.quaternion.setFromRotationMatrix(m.makeBasis(x, y, z));
      const rope = this.ropes[i];
      rope.position.copy(at).addScaledVector(z, RING.at + RING.round).addScaledVector(y, 0.09);
      const { uTo, uHangs } = rope.material.uniforms;
      uTo.value.subVectors(hand, rope.position);
      const long = uTo.value.length();
      const trembles = Math.max(shakes, hangs < 0.004 ? ROPE.taut : 0) * Math.sin(2 * Math.PI * ROPE.trembles * this.clock + 2 * i);
      uHangs.value.set(hangs * long, ROPE.much * long * trembles);
    });
    this.someone.position.copy(feet);
    this.someone.rotation.set(-0.16, -azimuth, 0, 'YXZ');
  }

  rest() {
    this.group.visible = this.someone.visible = false;
  }

  dispose() {
    for (const { geometry, material } of this.parts) {
      geometry.dispose();
      (material as THREE.Material).dispose();
    }
  }
}
