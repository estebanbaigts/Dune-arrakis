import * as THREE from 'three';
import { model, picture } from '../core/files';
import { breathe } from '../core/gently';
import { SunMap } from '../lighting/SunMap';
import { gouffreCastVertex, gouffreFragment, gouffreVertex } from '../shaders/gouffre.glsl';
import { castFragment } from '../shaders/skin.glsl';
import type { SandFile } from '../world/Whirl';
import type { gouffreOnSand } from './onSand';

/**
 * What Blender taught it. It screws itself out of the sand, then watches; it cries, strikes with one arm, swallows
 * what that arm caught, goes back; or it swims, its point alone out of the sand. All but `Rise` and `Swim` start and end as
 * `Watch` starts.
 */
export type Act = 'Rise' | 'Watch' | 'Roar' | 'Strike' | 'Swallow' | 'Sink' | 'Swim';

/** Seconds of each movement when its arms are all inside: they are not drawn. */
const INSIDE: Partial<Record<Act, readonly [number, number]>> = { Rise: [0, 14.35], Sink: [4.4, 99], Swim: [0, 99] };
const LOOPS: readonly Act[] = ['Watch', 'Swim'];
/** What each matter does: how much sand lies on it, how many times the grit is repeated over its picture, how deep that is. */
const MATTERS: Record<string, { lies: number; times: [number, number]; deep: number; pearl?: true }> = {
  Gouffre_Shell: { lies: 0.45, times: [40, 38], deep: 0.5 },
  Gouffre_Arms: { lies: 0.4, times: [9, 12], deep: 0.4 },
  Gouffre_Head: { lies: 0.35, times: [26, 26], deep: 0.4 },
  Gouffre_Pearl: { lies: 0.25, times: [30, 15], deep: 0.25, pearl: true },
  Gouffre_Horn: { lies: 0.3, times: [8, 10], deep: 0.35 },
};
/** How much light its eyes send. */
const EMBER = 3;
/** Its shell: how much each turn grows, radians from its door to its point, how far apart the balls that stand for it are, radians. */
const SPIRAL = { grows: Math.log(1.46) / (2 * Math.PI), long: 16 * Math.PI, every: 0.4, from: (-81.6 * Math.PI) / 180, lean: (-11 * Math.PI) / 180 };
/** How long its shadow may get, metres: the sun is low and it stands sixteen hundred metres high. */
const FAR = 11000;
/** Its arms lie on the dunes: as long as they are no higher than that over the plain, metres; from there on, less and less. */
const LIE = [70, 260] as const;
const ARMS = 9;
const JOINTS = 20;
/** Joints of an arm that Temporal looks after. */
const LINKS = [0, 6, 12, 19] as const;
/** How thick an arm is, metres: at its root, at its end. */
const THICK = [46, 9] as const;
/** The one that catches; where one hangs from it: how far round it from its first row of hooks, radians, how far from its skin, metres. */
const HAND = 4;
const BESIDE = { angle: 1.22, off: 9 } as const;
const PICTURES = ['uColour', 'uRelief', 'uSkin'] as const;

const thick = (joint: number) => THICK[0] + ((THICK[1] - THICK[0]) * joint) / JOINTS;
const within = (at: number, long: number, again: boolean) => (again ? ((at % long) + long) % long : Math.min(Math.max(at, 0), long - 1e-3));

/** One of its parts that Temporal looks after: where it is; it is not tied to the one before. */
export interface Link {
  readonly matrixWorld: THREE.Matrix4;
  readonly starts: boolean;
}

/**
 * A place on its shell, on its own axes: for whoever climbs it. One goes up as `f` goes down: radians round it from its
 * door, 0, to its point, -16 pi. `q`: radians round the tube, 0 straight out, a quarter turn on top of it, where one walks.
 */
export function onShell(f: number, q: number, out: THREE.Vector3) {
  const k = Math.exp(SPIRAL.grows * f);
  return shell(f, k * (33 + 25 * Math.cos(q)), k * (28 * Math.sin(q) - 136), out);
}

function shell(f: number, away: number, high: number, out: THREE.Vector3) {
  const [a, c, s] = [f + SPIRAL.from, Math.cos(SPIRAL.lean), Math.sin(SPIRAL.lean)];
  const [x, y] = [away * Math.cos(a), away * Math.sin(a)];
  return out.set(y, -s * x + c * high + 166, c * x + s * high + 166 * Math.tan(SPIRAL.lean)).multiplyScalar(10);
}

/**
 * The Gouffre of the Blender scene: a shell that turns like a screw, nine arms, a
 * head behind its door; its own skin, its own bones, its own movements, in the
 * light of the site. Its root is where its axis meets the plain.
 */
export class Gouffre {
  readonly group = new THREE.Group();
  act: Act = 'Watch';
  /** seconds of that movement already gone */
  clock = 0;
  /** how fast its point goes up, metres per second; down: below zero */
  slide = 0;
  /** what Temporal looks after */
  readonly links: Link[] = [];
  /** what it did to the sand of Blender (world/Whirl.ts) */
  readonly sand: SandFile;
  /** what it caught hangs from there */
  readonly held: THREE.Object3D;
  /** when each arm falls on the sand, seconds of `Rise`, and where it lies then, metres to its left and ahead of it */
  readonly falls: { at: number; along: readonly (readonly [number, number])[] }[];
  /** the same for the arm of `Strike` */
  readonly strikes: { at: number; along: readonly (readonly [number, number])[] };
  private readonly body: THREE.Object3D;
  private readonly head: THREE.Object3D;
  private readonly arms: THREE.Object3D[][] = [];
  private readonly limbs: THREE.Object3D[] = [];
  private readonly mixer: THREE.AnimationMixer;
  private readonly clips = new Map<Act, THREE.AnimationAction>();
  private readonly meshes: THREE.Mesh[] = [];
  private readonly casts: { mesh: THREE.Mesh; of: THREE.Mesh }[] = [];
  private readonly castScene = new THREE.Scene();
  private readonly sun: SunMap;
  /** balls that stand for its shell, on its own axes: x, y, z, radius, metres */
  private readonly balls: Float32Array;
  private readonly box = new THREE.Box3();
  private readonly ball = new THREE.Sphere();
  private readonly v = new THREE.Vector3();
  private readonly w = new THREE.Vector3();
  private readonly u = new THREE.Vector3();
  private readonly m = new THREE.Matrix4();
  /** how high its point was */
  private high = 0;
  private readonly peak: THREE.Vector3;

  static async load(base: string, shared: Record<string, THREE.IUniform>, shadow: ReturnType<typeof gouffreOnSand>, mirror: THREE.Texture, land: (x: number, z: number) => number, phone: boolean) {
    const [{ scene, animations, bytes }, grit] = await Promise.all([model(`${base}/${phone ? 'gouffre_light' : 'gouffre'}.glb`, true), picture(`${base}/grain.webp`)]);
    grit.colorSpace = THREE.NoColorSpace;
    grit.wrapS = grit.wrapT = THREE.RepeatWrapping;
    grit.anisotropy = 4;
    return new Gouffre(scene, animations, bytes, grit, shared, shadow, mirror, land, phone);
  }

  private constructor(
    scene: THREE.Object3D,
    animations: THREE.AnimationClip[],
    readonly bytes: number,
    private readonly grit: THREE.Texture,
    shared: Record<string, THREE.IUniform>,
    private readonly shadow: ReturnType<typeof gouffreOnSand>,
    mirror: THREE.Texture,
    /** how high the sand is there, metres */
    private readonly land: (x: number, z: number) => number,
    phone: boolean,
  ) {
    const root = scene.getObjectByName('Gouffre')!;
    root.position.setScalar(0);
    root.quaternion.identity();
    this.group.name = 'Gouffre';
    this.group.visible = false;
    this.group.add(root);
    const { sand, slams, lies, apex, strikes, falls } = root.userData as { sand: SandFile; slams: Record<string, number>; lies: Record<string, [number, number][]>; apex: [number, number, number]; strikes: [number, number][]; falls: number };
    this.sand = sand;
    this.peak = new THREE.Vector3(...apex);
    this.falls = Object.keys(slams).map((k) => ({ at: slams[k], along: lies[k] })).sort((a, b) => a.at - b.at);
    this.strikes = { at: falls, along: strikes };
    [this.body, this.head, this.held] = ['Body', 'Head', 'Held'].map((name) => root.getObjectByName(name)!);
    for (let i = 0; i < ARMS; i++) this.arms.push(Array.from({ length: JOINTS }, (_, j) => root.getObjectByName(`Arm_${i}_${String(j).padStart(2, '0')}`)!));
    for (const joint of this.arms.flat()) joint.matrixWorldAutoUpdate = false; // laid on the dunes by hand
    this.sun = new SunMap(phone ? 1024 : 2048);
    shadow.uGouffreMatrix.value = this.sun.matrix;
    shadow.uGouffreSoft.value = this.sun.soft;
    const uniforms = { ...shared, ...shadow, uMirror: { value: mirror }, uGrit: { value: grit } };
    const cast = new THREE.ShaderMaterial({ vertexShader: gouffreCastVertex, fragmentShader: castFragment, side: THREE.DoubleSide, colorWrite: false });
    const found: THREE.Mesh[] = [];
    root.updateMatrixWorld(true);
    root.traverse((o) => (o as THREE.Mesh).isMesh && found.push(o as THREE.Mesh));
    let skeleton: THREE.Skeleton | null = null;
    for (const mesh of found) {
      const skinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh ? (mesh as THREE.SkinnedMesh) : null;
      // the same bones for all: moved once
      if (skinned) skeleton ? (skinned.skeleton = skeleton) : (skeleton = skinned.skeleton);
      const from = mesh.material as THREE.MeshStandardMaterial;
      const matter = MATTERS[from.name];
      const maps: Record<string, THREE.IUniform<THREE.Texture | null>> = matter ? { uColour: { value: from.map }, uRelief: { value: from.normalMap }, uSkin: { value: from.roughnessMap } } : { uColour: { value: from.emissiveMap } };
      for (const { value } of Object.values(maps)) if (value) value.anisotropy = phone ? 4 : 8;
      mesh.material = new THREE.ShaderMaterial({
        vertexShader: gouffreVertex,
        fragmentShader: gouffreFragment,
        defines: matter ? (matter.pearl ? { PEARL: 1 } : {}) : { GLASS: 1, EMBER: EMBER.toFixed(1) },
        uniforms: { ...uniforms, ...maps, ...(matter ? { uLies: { value: matter.lies }, uTimes: { value: new THREE.Vector2(...matter.times) }, uDeep: { value: matter.deep } } : {}) },
      });
      mesh.frustumCulled = false; // it goes far out of the box measured at rest
      mesh.renderOrder = -1; // before the ground: what it hides is not drawn
      this.meshes.push(mesh);
      if (/Arms|Hooks/.test(mesh.name)) this.limbs.push(mesh);
      if (!matter) continue;
      const own = skinned ? new THREE.SkinnedMesh(mesh.geometry, cast) : null;
      own?.bind(skinned!.skeleton, skinned!.bindMatrix);
      const shade: THREE.Mesh = own ?? new THREE.Mesh(mesh.geometry, cast);
      shade.frustumCulled = shade.matrixAutoUpdate = shade.matrixWorldAutoUpdate = false;
      this.casts.push({ mesh: shade, of: mesh });
      this.castScene.add(shade);
    }
    this.castScene.matrixWorldAutoUpdate = false;
    // ---- what stands for its shell when one bumps into it
    const n = Math.ceil(SPIRAL.long / SPIRAL.every);
    this.balls = new Float32Array(4 * n);
    for (let i = 0; i < n; i++) {
      const f = -i * SPIRAL.every;
      const k = Math.exp(SPIRAL.grows * f);
      shell(f, 33 * k, -136 * k, this.v).toArray(this.balls, 4 * i);
      this.balls[4 * i + 3] = 262 * k;
    }
    // ---- its axis, then its arms
    const foot = new THREE.Object3D();
    foot.position.set(0, 0, 0);
    const point = new THREE.Object3D();
    point.position.copy(this.peak);
    this.body.add(foot, point);
    this.links.push({ matrixWorld: point.matrixWorld, starts: true }, { matrixWorld: foot.matrixWorld, starts: false });
    for (const arm of this.arms) LINKS.forEach((j, i) => this.links.push({ matrixWorld: arm[j].matrixWorld, starts: i === 0 }));
    this.mixer = new THREE.AnimationMixer(root);
    for (const a of animations) {
      const clip = this.mixer.clipAction(a);
      clip.timeScale = 0; // it stands where one puts it
      clip.enabled = false;
      this.clips.set(a.name as Act, clip.play());
    }
  }

  /** Its axis goes into the sand there, and it looks that way: radians, 0 the north, a quarter turn the east. */
  place(x: number, y: number, z: number, heading: number) {
    this.group.position.set(x, y, z);
    this.group.rotation.set(0, Math.PI - heading, 0);
  }

  /**
   * As it is that many seconds into that movement. `from`: the one it comes out of, and how much of that is left, 1..0. `dt`:
   * seconds since the last time; 0: it was somewhere else.
   */
  pose(act: Act, at: number, dt = 0, from?: { act: Act; at: number; left: number }) {
    const left = from && from.left > 0 ? from.left : 0;
    for (const [name, clip] of this.clips) {
      const much = (name === act ? 1 - left : 0) + (from && name === from.act ? left : 0);
      clip.enabled = much > 0;
      clip.weight = much;
      if (much > 0) clip.time = within(name === act ? at : from!.at, clip.getClip().duration, LOOPS.includes(name));
    }
    this.mixer.update(0);
    this.act = act;
    this.clock = at;
    this.group.visible = true;
    const inside = (name: Act, second: number) => {
      const [a, b] = INSIDE[name] ?? [1, 0];
      return second > a - 1e-3 && second < b;
    };
    const out = !inside(act, at) || (left > 0 && !inside(from!.act, from!.at));
    for (const o of this.limbs) o.visible = out;
    this.group.updateMatrixWorld(true);
    this.lay();
    // ---- its point
    const high = this.point(this.v).y;
    if (dt > 0) this.slide += ((high - this.high) / dt - this.slide) * (1 - Math.exp(-dt * 6));
    this.high = high;
    this.measure(out);
  }

  /** Its arms fall on the dunes, not on the plain they were made for. */
  private lay() {
    const { y } = this.group.position;
    for (const arm of this.arms)
      for (const joint of arm) {
        joint.updateMatrix();
        const { elements: e } = joint.matrixWorld.multiplyMatrices(this.body.matrixWorld, joint.matrix);
        const k = 1 - THREE.MathUtils.smoothstep(e[13] - y, ...LIE);
        if (k > 0) e[13] += k * (this.land(e[12], e[14]) - y);
      }
  }

  /** All that is out of the sand is in a ball. */
  private measure(arms: boolean) {
    const { box, ball, v } = this;
    const { x, y, z } = this.group.position;
    box.makeEmpty();
    if (this.point(v).y > y - 20) {
      box.expandByPoint(v);
      // as wide as what is out of its cone
      const wide = 60 + 0.36 * Math.max(v.y - y, 0);
      box.expandByPoint(v.set(x - wide, y - 60, z - wide)).expandByPoint(v.set(x + wide, y + 0.5 * wide, z + wide));
    }
    if (arms) for (const arm of this.arms) for (let j = 1; j < JOINTS; j += 3) {
      const { elements: e } = arm[j].matrixWorld;
      if (e[13] > y - 60) box.expandByPoint(v.set(e[12], e[13], e[14]));
    }
    if (box.isEmpty()) ball.radius = 0;
    else box.getBoundingSphere(ball).radius += 40;
    this.shadow.uGouffreAt.value.set(ball.center.x, ball.center.y, ball.center.z, ball.radius);
  }

  /** The tip of its shell. */
  point(target: THREE.Vector3) {
    return target.copy(this.peak).applyMatrix4(this.body.matrixWorld);
  }

  /** Between its eyes. */
  face(target: THREE.Vector3) {
    return target.setFromMatrixPosition(this.head.matrixWorld);
  }

  /**
   * Where the one its arm carries is: beside that arm, for them to see its mouth come over it, and between two rows of its
   * hooks, which run along it on three sides.
   */
  hand(target: THREE.Vector3) {
    const { v, w, u } = this;
    const j = this.along(target.setFromMatrixPosition(this.held.matrixWorld), v, u);
    const { elements: e } = this.arms[HAND][Math.round(j)].matrixWorld;
    const [c, s] = [Math.cos(BESIDE.angle), Math.sin(BESIDE.angle)];
    w.set(e[0] * c + e[4] * s, e[1] * c + e[5] * s, e[2] * c + e[6] * s);
    w.addScaledVector(u, -w.dot(u)).normalize();
    return target.copy(v).addScaledVector(w, thick(j) + BESIDE.off);
  }

  /** Nobody looks from inside that arm. */
  outside(eye: THREE.Vector3) {
    const { v, w, u } = this;
    const j = this.along(eye, v, u);
    const room = thick(j) + 1.5;
    const d = w.copy(eye).sub(v).length();
    if (d < room && d > 1e-3) eye.copy(v).addScaledVector(w, room / d);
    return eye;
  }

  /** The place of the axis of that arm nearest to `p`, and the way the arm goes there; returns which joint, and how far past it. */
  private along(p: Readonly<THREE.Vector3>, at: THREE.Vector3, way: THREE.Vector3) {
    const arm = this.arms[HAND];
    let [near, joint] = [Infinity, 0];
    for (let i = 5; i < JOINTS - 1; i++) {
      const [a, b] = [arm[i].matrixWorld.elements, arm[i + 1].matrixWorld.elements];
      const [ux, uy, uz] = [b[12] - a[12], b[13] - a[13], b[14] - a[14]];
      const [vx, vy, vz] = [p.x - a[12], p.y - a[13], p.z - a[14]];
      const t = Math.min(Math.max((ux * vx + uy * vy + uz * vz) / Math.max(ux * ux + uy * uy + uz * uz, 1e-6), 0), 1);
      const d = Math.hypot(vx - ux * t, vy - uy * t, vz - uz * t);
      if (d >= near) continue;
      [near, joint] = [d, i + t];
      at.set(a[12] + ux * t, a[13] + uy * t, a[14] + uz * t);
      way.set(ux, uy, uz).normalize();
    }
    return joint;
  }

  /** From where its arm takes someone: metres to its left and ahead of it. */
  static readonly grasps = [-340, 870] as const;

  /** What `onShell` is measured on. */
  get shell() {
    return this.body;
  }

  /** How far its skin is from there, metres. */
  distance(p: THREE.Vector3) {
    const at = this.shadow.uGouffreAt.value;
    if (at.w <= 0) return Infinity;
    const out = Math.hypot(p.x - at.x, p.y - at.y, p.z - at.z) - at.w;
    if (out > 60) return out;
    let d = Infinity;
    const q = this.v.copy(p).applyMatrix4(this.m.copy(this.body.matrixWorld).invert());
    for (let i = 0; i < this.balls.length; i += 4) d = Math.min(d, Math.hypot(q.x - this.balls[i], q.y - this.balls[i + 1], q.z - this.balls[i + 2]) - this.balls[i + 3]);
    if (!this.limbs[0]?.visible) return d;
    for (const arm of this.arms)
      for (let j = 1; j < JOINTS - 1; j++) {
        const [a, b] = [arm[j].matrixWorld.elements, arm[j + 1].matrixWorld.elements];
        const [ux, uy, uz] = [b[12] - a[12], b[13] - a[13], b[14] - a[14]];
        const [vx, vy, vz] = [p.x - a[12], p.y - a[13], p.z - a[14]];
        const t = Math.min(Math.max((ux * vx + uy * vy + uz * vz) / Math.max(ux * ux + uy * uy + uz * uz, 1e-6), 0), 1);
        d = Math.min(d, Math.hypot(vx - ux * t, vy - uy * t, vz - uz * t) - thick(j + t));
      }
    return d;
  }

  /** 0..1: how much of the sun its shell hides from there. */
  hides(p: THREE.Vector3, sun: THREE.Vector3) {
    if (!this.group.visible || this.ball.radius === 0) return 0;
    const down = this.m.copy(this.body.matrixWorld).invert();
    const q = this.v.copy(p).applyMatrix4(down);
    const way = this.w.copy(sun).transformDirection(down);
    let near = Infinity;
    for (let i = 0; i < this.balls.length; i += 4) {
      const [x, y, z] = [this.balls[i] - q.x, this.balls[i + 1] - q.y, this.balls[i + 2] - q.z];
      const along = x * way.x + y * way.y + z * way.z;
      if (along > 0) near = Math.min(near, Math.sqrt(Math.max(x * x + y * y + z * z - along * along, 0)) - this.balls[i + 3]);
    }
    return 1 - THREE.MathUtils.smoothstep(near, -12, 12);
  }

  hide() {
    this.group.visible = false;
    this.slide = 0;
    this.shadow.uGouffreAt.value.w = 0;
  }

  /** What the sun sees of it. To call once it stands where it should, before the picture. */
  shade(renderer: THREE.WebGLRenderer, sun: THREE.Vector3) {
    if (!this.group.visible || this.ball.radius === 0) return;
    this.sun.frame(this.ball.center, this.ball.radius, sun, FAR);
    for (const { mesh, of } of this.casts) {
      mesh.visible = of.visible;
      mesh.matrixWorld.copy(of.matrixWorld);
      if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) (mesh as THREE.SkinnedMesh).bindMatrixInverse.copy(mesh.matrixWorld).invert();
    }
    this.sun.render(renderer, this.castScene);
    this.shadow.uGouffreShadow.value = this.sun.texture;
  }

  /** What a graphics card must have been shown before it is needed, a piece at a time: its pictures, its shadow, its parts. */
  *rehearse(renderer: THREE.WebGLRenderer, sun: THREE.Vector3, show: (part: THREE.Object3D, flies?: boolean) => void): Generator<void> {
    renderer.initTexture(this.grit);
    for (const m of this.meshes)
      for (const name of PICTURES) {
        const picture = (m.material as THREE.ShaderMaterial).uniforms[name]?.value as THREE.Texture | null;
        if (!picture) continue;
        renderer.initTexture(picture);
        yield;
      }
    this.pose('Rise', 20);
    this.shade(renderer, sun);
    this.hide(); // nobody must see that shadow
    yield;
    for (const m of this.meshes) {
      show(m);
      yield;
    }
  }

  /** Prepares its shaders while something else is on the screen. */
  async compile(renderer: THREE.WebGLRenderer, camera: THREE.Camera, solid: THREE.Scene) {
    const all: Promise<unknown>[] = [];
    for (const [part, scene] of [...this.meshes.map((m) => [m, solid] as const), ...this.casts.map((c) => [c.mesh, this.castScene] as const)]) {
      all.push(renderer.compileAsync(part, camera, scene));
      await breathe();
    }
    await Promise.all(all);
  }

  dispose() {
    this.sun.dispose();
    this.grit.dispose();
    for (const m of this.meshes) {
      m.geometry.dispose();
      (m as THREE.SkinnedMesh).skeleton?.dispose();
      const { uniforms } = m.material as THREE.ShaderMaterial;
      for (const name of PICTURES) (uniforms[name]?.value as THREE.Texture | null)?.dispose();
      (m.material as THREE.Material).dispose();
    }
    (this.casts[0]?.mesh.material as THREE.Material).dispose();
  }
}
