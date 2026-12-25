import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { figureFragment, figureVertex } from '../shaders/company.glsl';
import type { Body } from '../core/Temporal';
import type { Land } from '../world/Land';
import type { Walked } from './said';

// Someone else on foot, until the one of Blender is there: a hooded traveller made here, in the light of the desert.

/** Colour, how rough. */
const LOOK = {
  cloak: [0.17, 0.122, 0.08, 0.9], hood: [0.15, 0.106, 0.07, 0.9], scarf: [0.34, 0.255, 0.165, 0.88], suit: [0.075, 0.062, 0.052, 0.62],
  boot: [0.05, 0.038, 0.03, 0.55], strap: [0.09, 0.058, 0.036, 0.6], skin: [0.33, 0.2, 0.13, 0.6], dark: [0.02, 0.016, 0.014, 0.8],
} as const;
/** Metres: where the legs and the arms hang from, how long their two parts are. */
const HIP = { high: 0.93, aside: 0.095, thigh: 0.45, shin: 0.46 };
const ARM = { high: 1.4, aside: 0.19, upper: 0.29, fore: 0.27 };
/** The hood, from its top to its hem: how wide, how high over the neck, metres. */
const HOOD = [[0.004, 0.268], [0.06, 0.26], [0.1, 0.228], [0.12, 0.17], [0.121, 0.1], [0.117, 0.045], [0.128, 0.0], [0.166, -0.045], [0.207, -0.1], [0.222, -0.17]] as const;
/** Metres of one step, walking and running; metres per second. */
const STRIDE = [0.78, 1.35] as const;
const PACE = [2.6, 6.4] as const;
/** How tall they are at least in the picture, share of its height. */
const LEAST = 0.007;
/** One dye for each of the eight: sand, indigo, rust, soot, bone, olive, wine, ochre. */
const DYES = [[1, 1, 1], [0.34, 0.5, 0.86], [1.3, 0.56, 0.3], [0.36, 0.36, 0.38], [2.3, 2.3, 2.2], [0.66, 0.86, 0.5], [0.95, 0.32, 0.34], [1.8, 1.15, 0.36]] as const;
/** What moves with them is no farther than this from their waist, metres. */
const REACH = 1.7;

type Look = readonly number[];
const paint = (g: THREE.BufferGeometry, look: Look) => {
  g.deleteAttribute('uv');
  const n = g.getAttribute('position').count;
  return g.setAttribute('aLook', new THREE.BufferAttribute(Float32Array.from({ length: 4 * n }, (_, i) => look[i % 4]), 4));
};
/** Turned on a lathe, then made less round: `flat`, share of its depth; `folds`: how many, how deep at each height; `open`: in front, to each side, radians. */
const turned = (profile: readonly (readonly [number, number])[], look: Look, flat = 1, folds = 0, deep: (y: number) => number = () => 0, around = 28, open = 0) => {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), around, open, 2 * (Math.PI - open));
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const a = Math.atan2(x, z);
    const k = 1 + deep(y) * (Math.cos(folds * a) + 0.45 * Math.cos((folds * 2 - 3) * a + 1.3));
    p.setXYZ(i, x * k, y, z * k * flat);
  }
  g.computeVertexNormals();
  return paint(g, look);
};
const rod = (from: number, to: number, long: number, look: Look) => paint(new THREE.CylinderGeometry(from, to, long, 10, 2).translate(0, -long / 2, 0), look);
const ball = (r: number, x: number, y: number, z: number, look: Look, sx = 1, sy = 1, sz = 1) => paint(new THREE.SphereGeometry(r, 16, 12).scale(sx, sy, sz).translate(x, y, z), look);

/** They face +z. */
const sew = () => {
  const deep = (y: number) => 0.1 * THREE.MathUtils.smoothstep(1.38 - y, 0, 0.7);
  return {
    trunk: mergeGeometries([
      turned([[0.0, 0.84], [0.15, 0.86], [0.165, 0.98], [0.15, 1.1], [0.175, 1.26], [0.17, 1.38], [0.08, 1.47], [0, 1.48]], LOOK.suit, 0.68),
      turned([[0.172, 1.0], [0.178, 1.02], [0.172, 1.06]], LOOK.strap, 0.7),
      turned([[0.1, 1.38], [0.15, 1.42], [0.135, 1.49], [0.09, 1.53]], LOOK.scarf, 0.9, 5, () => 0.05),
    ]),
    // from the shoulders to the calves, behind and on the sides
    cloak: turned([[0.075, 0.07], [0.16, 0.04], [0.225, -0.02], [0.258, -0.12], [0.265, -0.34], [0.28, -0.6], [0.31, -0.84], [0.335, -0.98]], LOOK.cloak, 0.84, 7, (y) => deep(y + 1.42), 64, 0.42),
    head: mergeGeometries([
      ball(0.094, 0, 0.115, 0.016, LOOK.dark, 0.92, 1.12, 1),
      ball(0.084, 0, 0.135, 0.052, LOOK.skin, 0.95, 0.5, 0.78),
      ball(0.093, 0, 0.07, 0.036, LOOK.scarf, 0.95, 0.72, 0.98),
      hood(),
    ]),
    thigh: rod(0.085, 0.062, HIP.thigh, LOOK.suit),
    shin: mergeGeometries([rod(0.062, 0.05, HIP.shin - 0.06, LOOK.boot), ball(0.06, 0, -HIP.shin + 0.045, 0.045, LOOK.boot, 0.85, 0.72, 1.9)]),
    upper: rod(0.062, 0.047, ARM.upper, LOOK.cloak),
    fore: mergeGeometries([rod(0.05, 0.036, ARM.fore, LOOK.suit), ball(0.045, 0, -ARM.fore - 0.03, 0.005, LOOK.strap, 0.7, 1.15, 0.9)]),
  };
};
/** Drawn over the forehead, open in front of the face, closed again under the chin; it falls over the shoulders. */
const hood = () => {
  const { smoothstep } = THREE.MathUtils;
  const [rows, columns] = [26, 40];
  const line = new THREE.CatmullRomCurve3(HOOD.map(([r, y]) => new THREE.Vector3(r, y, 0)), false, 'centripetal');
  const at: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= rows; i++) {
    const { x: r, y } = line.getPoint(i / rows);
    const face = smoothstep(y, -0.01, 0.07) * (1 - smoothstep(y, 0.2, 0.262));
    const open = 0.84 * face;
    const low = 1 - smoothstep(y, -0.16, 0.02);
    for (let j = 0; j <= columns; j++) {
      const t = (2 * j) / columns - 1;
      const a = open + ((t + 1) / 2) * 2 * (Math.PI - open);
      const edge = Math.abs(t) ** 5 * smoothstep(y, 0.02, 0.17) * smoothstep(r, 0.02, 0.1);
      const wide = r * (1 + 0.045 * low * Math.cos(7 * a + 0.6));
      const back = Math.max(-Math.cos(a), 0);
      at.push(Math.sin(a) * wide * (1 + 0.12 * low), y - 0.02 * back * smoothstep(y, 0.2, 0.28), Math.cos(a) * wide * (1.06 - 0.16 * low) + 0.04 * edge - 0.014 * back * (1 - low));
      if (i < rows && j < columns) {
        const p = i * (columns + 1) + j;
        index.push(p, p + columns + 1, p + 1, p + 1, p + columns + 1, p + columns + 2);
      }
    }
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)).setIndex(index);
  g.computeVertexNormals();
  return paint(g, LOOK.hood);
};

type Part = keyof ReturnType<typeof sew>;
let sewn: ReturnType<typeof sew> | null = null;

export class Figure implements Body {
  readonly group = new THREE.Group();
  readonly matrix = new THREE.Matrix4();
  readonly before = new THREE.Matrix4();
  readonly reach = REACH;
  /** what their shadow needs: four rods, hips to feet twice, the trunk, the cloak and the head */
  readonly limbs = Array.from({ length: 8 }, () => new THREE.Vector4());
  readonly waist = new THREE.Vector3();
  /** top of the head */
  readonly top = new THREE.Vector3();
  private readonly material: THREE.ShaderMaterial;
  private readonly body = new THREE.Group();
  private readonly cloak: THREE.Mesh;
  private readonly head: THREE.Mesh;
  private readonly legs: { thigh: THREE.Mesh; shin: THREE.Mesh }[];
  private readonly arms: { upper: THREE.Mesh; fore: THREE.Mesh }[];
  private readonly dye = new THREE.Vector3(1, 1, 1);
  private stride = 0;
  private facing = NaN;
  private go = 0;
  private lean = 0;
  private readonly v = new THREE.Vector3();

  constructor(uniforms: Record<string, THREE.IUniform>) {
    const parts = (sewn ??= sew());
    this.material = new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uFeet: { value: this.group.position }, uLeast: { value: LEAST / 1.8 }, uDye: { value: this.dye } },
      vertexShader: figureVertex, fragmentShader: figureFragment, side: THREE.DoubleSide,
    });
    const mesh = (part: Part, into: THREE.Object3D, x = 0, y = 0) => {
      const m = new THREE.Mesh(parts[part], this.material);
      m.position.set(x, y, 0);
      m.frustumCulled = false;
      m.renderOrder = -1;
      into.add(m);
      return m;
    };
    mesh('trunk', this.body);
    this.cloak = mesh('cloak', this.body, 0, 1.42);
    this.head = mesh('head', this.body, 0, 1.5);
    this.legs = [1, -1].map((side) => {
      const thigh = mesh('thigh', this.body, side * HIP.aside, HIP.high);
      return { thigh, shin: mesh('shin', thigh, 0, -HIP.thigh) };
    });
    this.arms = [1, -1].map((side) => {
      const upper = mesh('upper', this.body, side * ARM.aside, ARM.high);
      return { upper, fore: mesh('fore', upper, 0, -ARM.upper) };
    });
    this.group.name = 'Figure';
    this.group.add(this.body);
    this.group.visible = false;
  }

  /** Theirs is the cloak of that place. */
  wear(place: number) {
    this.dye.fromArray(DYES[place % DYES.length]);
  }

  /** They were not there a moment ago. */
  appear() {
    this.facing = NaN;
  }

  step(dt: number, { at: [x, z], speed: [vx, vz], azimuth, pitch, high }: Walked, land: Land) {
    const { group, body } = this;
    const { smoothstep, lerp } = THREE.MathUtils;
    const pace = Math.hypot(vx, vz);
    const fresh = Number.isNaN(this.facing);
    this.hangs = false;
    const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
    // the feet go where they go, the eyes where they look: never more than a shoulder apart. Backwards, one still looks ahead
    const way = Math.atan2(vx, -vz);
    const turned = pace > 0.4 ? THREE.MathUtils.clamp(wrap((Math.abs(wrap(way - azimuth)) > 1.9 ? way + Math.PI : way) - azimuth), -0.9, 0.9) : 0;
    const back = pace > 0.4 && Math.abs(wrap(way - azimuth)) > 1.9 ? -1 : 1;
    const goal = azimuth + turned;
    this.facing = fresh ? goal : this.facing + wrap(goal - this.facing) * (1 - Math.exp(-dt * 9));
    this.go += (pace - this.go) * (fresh ? 1 : 1 - Math.exp(-dt * 8));
    const run = smoothstep(this.go, PACE[0], PACE[1]);
    const walk = smoothstep(this.go, 0.15, 1.6);
    this.stride += (back * pace * dt) / lerp(STRIDE[0], STRIDE[1], run);
    const a = this.stride * Math.PI;

    // ---- the legs: one goes back on the sand while the other comes through the air, knee bent
    const swing = walk * lerp(0.44, 0.78, run);
    this.legs.forEach(({ thigh, shin }, i) => {
      const t = a + i * Math.PI;
      const forth = Math.cos(t);
      const lifted = Math.max(-Math.sin(t), 0) * back;
      const knee = walk * (0.12 + lerp(0.85, 1.65, run) * Math.max(lifted, 0) ** 1.2 + 0.25 * run);
      thigh.rotation.x = -swing * forth - 0.4 * knee + 0.06;
      shin.rotation.x = knee;
    });
    // the lower foot is on the sand
    let deepest = Infinity;
    for (const { thigh, shin } of this.legs) deepest = Math.min(deepest, HIP.high - HIP.thigh * Math.cos(thigh.rotation.x) - HIP.shin * Math.cos(thigh.rotation.x + shin.rotation.x));
    const flight = 0.05 * run * Math.abs(Math.sin(a));
    body.position.y = -deepest - 0.03 + flight;

    // ---- the arms, against the legs
    this.arms.forEach(({ upper, fore }, i) => {
      const t = a + (1 - i) * Math.PI;
      upper.rotation.set(-swing * 0.8 * Math.cos(t) + 0.05, 0, (i ? -1 : 1) * 0.13);
      fore.rotation.x = -(0.22 + 1.25 * run);
    });

    // ---- uphill one bends forward; the cloak stays behind
    const [sin, cos] = [Math.sin(this.facing), Math.cos(this.facing)];
    const h = land.height(x, z);
    const rise = (land.height(x + 0.6 * sin, z - 0.6 * cos) - h) / 0.6;
    const lean = walk * (0.05 + 0.2 * run + 0.35 * THREE.MathUtils.clamp(rise, -0.3, 0.6));
    this.lean += (lean - this.lean) * (fresh ? 1 : 1 - Math.exp(-dt * 6));
    body.rotation.x = this.lean;
    this.cloak.rotation.set(-this.lean * 0.7 + walk * 0.05 + 0.3 * run + 0.03 * walk * Math.sin(2 * a), 0, 0.025 * walk * Math.sin(a));
    this.head.rotation.set(-this.lean - 0.8 * pitch, THREE.MathUtils.clamp(-wrap(azimuth - this.facing), -1.1, 1.1), 0);

    this.before.copy(this.matrix);
    group.position.set(x, h + high, z);
    group.rotation.set(0, Math.PI - this.facing, 0);
    group.updateMatrixWorld(true);
    this.waist.set(x, h + high + 0.9, z);
    this.top.set(x, h + high + 1.85, z);
    this.matrix.copy(group.matrixWorld).setPosition(this.waist);
    if (fresh) this.before.copy(this.matrix);
    this.shade();
  }

  /** What hides the sun. */
  private shade() {
    const { limbs, v } = this;
    const rod = (i: number, from: THREE.Object3D, a_: readonly [number, number, number, number], to: THREE.Object3D, b: readonly [number, number, number, number]) => {
      v.set(a_[0], a_[1], a_[2]).applyMatrix4(from.matrixWorld);
      limbs[i].set(v.x, v.y, v.z, a_[3]);
      v.set(b[0], b[1], b[2]).applyMatrix4(to.matrixWorld);
      limbs[i + 1].set(v.x, v.y, v.z, b[3]);
    };
    this.legs.forEach(({ shin }, i) => rod(2 * i, shin, [0, -HIP.shin, 0.03, 0.06], shin, [0, 0.05, 0, 0.09]));
    rod(4, this.cloak, [0, -0.94, 0, 0.27], this.cloak, [0, -0.15, 0, 0.2]);
    rod(6, this.cloak, [0, -0.1, 0, 0.2], this.head, [0, 0.13, 0, 0.13]);
  }

  /** On the worm: their feet there, turned that way. `k`: 0, they hang from their hooks; 1, they stand. `climbed`: how far they have come, metres. */
  hang(dt: number, at: THREE.Vector3, turn: THREE.Quaternion, k: number, climbed: number) {
    const { group, body } = this;
    const { lerp } = THREE.MathUtils;
    this.beat += dt;
    const a = climbed * 1.9;
    const sway = 0.05 * Math.sin(1.7 * this.beat);
    body.position.y = lerp(0, -0.05, k);
    body.rotation.x = lerp(0.02, -0.12 + 0.4 * sway, k);
    this.legs.forEach(({ thigh, shin }, i) => {
      const side = i ? -1 : 1;
      const lifted = 0.5 + 0.5 * Math.sin(a + i * Math.PI);
      thigh.rotation.set(lerp(-0.5 - 0.8 * lifted, -0.2, k), 0, side * lerp(0.12, 0.17, k));
      shin.rotation.x = lerp(0.8 + 0.9 * lifted, 0.3, k);
    });
    this.arms.forEach(({ upper, fore }, i) => {
      const side = i ? -1 : 1;
      upper.rotation.set(lerp(-2.45 + 0.12 * Math.sin(a + i * Math.PI), -0.85 + sway, k), 0, side * lerp(0.05, 0.16, k));
      fore.rotation.x = lerp(-0.35, -0.6, k);
    });
    this.cloak.rotation.set(lerp(0.06, 0.34 + 2 * sway, k), 0, 0.05 * Math.sin(2.3 * this.beat));
    this.head.rotation.set(lerp(-0.3, 0.08, k), 0, 0);
    this.before.copy(this.matrix);
    group.position.copy(at);
    group.quaternion.copy(turn);
    group.updateMatrixWorld(true);
    this.waist.set(0, 0.9, 0).applyMatrix4(group.matrixWorld);
    this.top.set(0, 1.85, 0).applyMatrix4(group.matrixWorld);
    this.matrix.copy(group.matrixWorld).setPosition(this.waist);
    if (!this.hangs) this.before.copy(this.matrix);
    this.hangs = true;
    this.facing = NaN;
    this.shade();
  }

  private beat = 0;
  private hangs = false;

  /** Where that hand is: 0 the one along x, 1 the other. */
  hand(i: 0 | 1, target: THREE.Vector3) {
    return target.set(0, -ARM.fore - 0.03, 0).applyMatrix4(this.arms[i].fore.matrixWorld);
  }

  dispose() {
    this.material.dispose();
  }
}
