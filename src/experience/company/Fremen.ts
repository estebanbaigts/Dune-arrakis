import * as THREE from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { WOVEN, type Who } from '../../content/looks';
import { model } from '../core/files';
import { breathe } from '../core/gently';
import { fremenCastFragment, fremenCastVertex, fremenFragment, fremenVertex } from '../shaders/company.glsl';

/** From that tall in the picture, pixels, each is drawn: up close, a few steps away, from afar. */
const SIZES = { near: 240, mid: 62, far: 0 } as const;
type Size = keyof typeof SIZES;
/** What each is made of; the last ones are of the cloth one is told by. */
const PARTS = ['Body', 'Gear', 'Cloak', 'Front', 'Back'] as const;
const DYED = 2;
/** Seen from outside, their cloth counts as that much nearer to the eye, metres: no shoulder comes through it. */
const CLOTH = '0.085';
/** The pictures of the largest size are worth it from there on, metres. */
const CLOSE = 22;

/** What they do, and how quickly they take to it, per second. */
const SOON = { idle: 5, walk: 7, run: 7, hang: 6, ride: 3.2, fall: 7 };
export type Act = keyof typeof SOON;
/** Metres per second of the walk and of the run Blender gave them. */
const PACES = { walk: 2.6, run: 6.4 };
/** From that small on, pixels, nobody counts the pictures of a stride: so many per second are enough. */
const RARE = [[14, 12], [34, 25]] as const;
/** On a slope the steps are shorter, share of their length, from so steep to so steep; the hips go down with the lower foot, no more than that, metres; how quickly they do, and come back, per second. */
const SLOPE = { short: 0.66, from: 0.12, to: 0.62, low: 0.42, down: 40, up: 12 };
/** A foot is on the sand as long as its ball is no higher than at rest by the first one, metres; in the air from the second on. */
const LIFTED = [0.02, 0.1] as const;
/** A leg is never quite straight: share of its length. */
const REACHES = 0.995;
/** They turn their head to what they look at, and the rest of them a little: shares of the angle. */
const TURNS = { chest: 0.22, neck: 0.3, head: 0.48 };

interface Clip {
  seconds: number;
  metres: number;
}

/** One of the three, as Blender made it. As many as one likes may look like it: they share its shapes and its pictures. */
export class Kind {
  readonly clips: Record<string, Clip>;
  readonly sizes: Size[];
  /** the pictures of the largest size are on the graphics card */
  fine = false;
  /** how much of the light their cloth gives back, 0..1 */
  readonly gives: number;
  private asked = false;
  private readonly pictures = new Map<Size, Set<THREE.Texture>>();

  static async load(base: string, who: Who, renderer: THREE.WebGLRenderer, phone: boolean) {
    const { scene, animations } = await model(`${base}/fremen_${who}${phone ? '_light' : ''}.glb`, true);
    const kind = new Kind(who, scene.getObjectByName('Fremen')!, animations, renderer, phone);
    // one at a time: the visit goes on
    for (const size of kind.sizes) if (size !== 'near') await kind.send(size);
    return kind;
  }

  private constructor(who: Who, readonly root: THREE.Object3D, readonly animations: THREE.AnimationClip[], private readonly renderer: THREE.WebGLRenderer, phone: boolean) {
    this.gives = WOVEN[who].gives;
    this.clips = root.userData.clips as Record<string, Clip>;
    this.sizes = (Object.keys(SIZES) as Size[]).filter((s) => root.getObjectByName(`Body_${s}`));
    for (const size of this.sizes) {
      const found = new Set<THREE.Texture>();
      for (const part of PARTS) {
        const { map, normalMap, roughnessMap } = this.mesh(root, part, size).material as THREE.MeshStandardMaterial;
        for (const t of [map!, normalMap!, roughnessMap!]) {
          t.anisotropy = phone ? 2 : 4;
          found.add(t);
        }
      }
      this.pictures.set(size, found);
    }
  }

  mesh(root: THREE.Object3D, part: (typeof PARTS)[number], size: Size) {
    return root.getObjectByName(`${part}_${size}`) as THREE.SkinnedMesh;
  }

  /** Someone who looks like that comes near: the finest pictures are asked for. */
  approach() {
    if (this.asked || !this.sizes.includes('near')) return;
    this.asked = true;
    void this.send('near').then(() => (this.fine = true));
  }

  private async send(size: Size) {
    for (const t of this.pictures.get(size)!) {
      this.renderer.initTexture(t);
      await breathe();
    }
  }

  dispose() {
    for (const set of this.pictures.values()) for (const t of set) t.dispose();
    this.root.traverse((o) => (o as THREE.Mesh).isMesh && (o as THREE.Mesh).geometry.dispose());
  }
}

/** Where the sand is under a place of theirs, metres: to their left, ahead of them; from the height they stand at. */
export type Under = (x: number, z: number) => number;
export interface Doing {
  /** what they do, and how much of each; none: they stand, walk or run */
  acts?: Partial<Record<Act, number>>;
  /** metres per second, the way they face; backwards: below zero */
  pace?: number;
  /** what they look at: to their left, up, radians */
  look?: readonly [yaw: number, pitch: number];
  /** how much farther they bend, radians */
  bend?: number;
  /** their feet are on the sand */
  under?: Under | null;
}

interface Leg {
  thigh: THREE.Bone;
  shin: THREE.Bone;
  foot: THREE.Bone;
  toe: THREE.Bone;
  /** where its ankle must be, and how its foot is turned */
  goal: THREE.Vector3;
  turned: THREE.Quaternion;
}

/** Someone who looks like one of the three: their own bones, their own cloth. Their feet are at the origin, they face +z, their left hand is along +x. */
export class Fremen {
  /** what is drawn; the bones stay where they were made, and what is drawn is put where they are */
  readonly meshes: THREE.SkinnedMesh[] = [];
  private readonly bones: THREE.Object3D;
  private readonly sized = new Map<Size, THREE.SkinnedMesh[]>();
  private readonly mixer: THREE.AnimationMixer;
  private readonly acts = {} as Record<Act, { act: THREE.AnimationAction; share: number; at: number }>;
  private readonly hands: THREE.Object3D[];
  private readonly legs: Leg[];
  /** the bones moved by something else than what Blender taught them, and how it had left them */
  private readonly led: { bone: THREE.Object3D; q: THREE.Quaternion; p: THREE.Vector3 }[];
  private readonly named: Record<'hips' | 'spine1' | 'chest' | 'neck' | 'head', THREE.Object3D>;
  /** how high the ball of a foot is as one stands, metres */
  private readonly ball: number;
  private stride = 0;
  private pace = 0;
  private low = 0;
  private wait = 0;
  private every = 0;
  private fresh = true;

  constructor(readonly kind: Kind, uniforms: Record<string, THREE.IUniform>, dye: THREE.IUniform<THREE.Vector4>) {
    const plain = { value: new THREE.Vector4(0, 0, 0, 0) };
    this.bones = clone(kind.root);
    for (const size of kind.sizes)
      this.sized.set(size, PARTS.map((part, i) => {
        const mesh = kind.mesh(this.bones, part, size);
        const { map, normalMap, roughnessMap, side } = mesh.material as THREE.MeshStandardMaterial;
        mesh.material = new THREE.ShaderMaterial({
          uniforms: { ...uniforms, uColour: { value: map }, uRelief: { value: normalMap }, uShine: { value: roughnessMap }, uDye: i < DYED ? plain : dye, uGives: { value: kind.gives } },
          vertexShader: fremenVertex, fragmentShader: fremenFragment, side, defines: i < DYED ? {} : { CLOTH },
        });
        mesh.bindMode = THREE.DetachedBindMode;
        mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 2);
        mesh.renderOrder = -1;
        mesh.visible = false;
        this.meshes.push(mesh);
        return mesh;
      }));
    for (const m of this.meshes) m.removeFromParent();
    this.mixer = new THREE.AnimationMixer(this.bones);
    for (const clip of kind.animations) {
      if (!(clip.name in SOON)) continue;
      const act = this.mixer.clipAction(clip).play();
      this.acts[clip.name as Act] = { act, share: 0, at: Math.random() * clip.duration };
    }
    const bone = (name: string) => this.bones.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name)) as THREE.Bone;
    this.hands = ['L', 'R'].map((s) => bone(`fingers1.${s}`));
    this.legs = ['L', 'R'].map((s) => ({ thigh: bone(`thigh.${s}`), shin: bone(`shin.${s}`), foot: bone(`foot.${s}`), toe: bone(`toe.${s}`), goal: new THREE.Vector3(), turned: new THREE.Quaternion() }));
    this.named = { hips: bone('hips'), spine1: bone('spine1'), chest: bone('chest'), neck: bone('neck'), head: bone('head') };
    this.led = [...Object.values(this.named), ...this.legs.flatMap(({ thigh, shin, foot }) => [thigh, shin, foot])].map((b) => ({ bone: b, q: b.quaternion.clone(), p: b.position.clone() }));
    this.bones.updateMatrixWorld(true);
    this.ball = at(this.legs[0].toe, V[0]).y;
  }

  /** They were elsewhere a moment ago. */
  appear() {
    this.fresh = true;
  }

  /** How tall they are in the finished picture, pixels, and how far, metres. */
  see(tall: number, away: number) {
    const { kind } = this;
    if (away < CLOSE) kind.approach();
    const size = kind.sizes.find((s) => tall >= SIZES[s] && (s !== 'near' || kind.fine)) ?? kind.sizes[kind.sizes.length - 1];
    this.every = 1 / (RARE.find(([least]) => tall < least)?.[1] ?? Infinity);
    for (const [s, meshes] of this.sized) for (const m of meshes) m.visible = s === size;
  }

  /** A moment further. */
  step(dt: number, { acts: does, pace = 0, look = [0, 0], bend = 0, under = null }: Doing) {
    const { acts, kind, fresh } = this;
    const { smoothstep, lerp } = THREE.MathUtils;
    this.fresh = false;
    this.pace += (pace - this.pace) * (fresh ? 1 : 1 - Math.exp(-dt * 10));
    let want = does;
    if (!want) {
      const go = Math.abs(this.pace);
      const moves = smoothstep(go, 0.08, 1.1);
      const run = smoothstep(go, PACES.walk + 0.3, PACES.run - 0.6);
      want = { idle: 1 - moves, walk: moves * (1 - run), run: moves * run };
    }
    // up or down along the way they go
    const steep = under ? smoothstep(Math.abs(under(0, 0.5) - under(0, -0.5)), SLOPE.from, SLOPE.to) : 0;
    const short = lerp(1, SLOPE.short, steep);
    // two steps cover what the walk and the run cover, as much of each as is seen
    const { walk, run } = acts;
    const gone = walk.share + run.share;
    const long = short * (gone > 1e-3 ? (walk.share * kind.clips.walk.metres + run.share * kind.clips.run.metres) / gone : kind.clips.walk.metres);
    this.stride = THREE.MathUtils.euclideanModulo(this.stride + (this.pace * dt) / long, 1);
    let sum = 0;
    for (const name in acts) {
      const a = acts[name as Act];
      const goal = want[name as Act] ?? 0;
      a.share += (goal - a.share) * (fresh ? 1 : 1 - Math.exp(-dt * SOON[name as Act]));
      if (a.share < 2e-3 && !goal) a.share = 0;
      sum += a.share;
      a.at = (a.at + dt) % a.act.getClip().duration;
    }
    this.wait += dt;
    if (this.wait < this.every && !fresh) return;
    const since = this.wait;
    this.wait = 0;
    for (const name in acts) {
      const { act, share, at: t } = acts[name as Act];
      act.enabled = share > 0;
      act.setEffectiveWeight(share / sum);
      act.time = kind.clips[name].metres ? this.stride * act.getClip().duration : t;
    }
    // the mixer writes only what it changes: it must find the bones as it left them
    for (const { bone, q, p } of this.led) {
      bone.quaternion.copy(q);
      bone.position.copy(p);
    }
    this.mixer.update(0);
    for (const { bone, q, p } of this.led) {
      q.copy(bone.quaternion);
      p.copy(bone.position);
    }
    const { spine1, chest, neck, head } = this.named;
    const [yaw, pitch] = look;
    spine1.rotateX(bend);
    for (const [bone, k] of [[chest, TURNS.chest], [neck, TURNS.neck], [head, TURNS.head]] as const) bone.rotateY(k * yaw);
    neck.rotateX(-0.35 * (pitch + 0.8 * bend));
    head.rotateX(-0.45 * (pitch + 0.8 * bend));
    if (under) this.plant(under, short, fresh ? 1 : since);
    else this.low = 0;
    this.bones.updateMatrixWorld(true);
  }

  /** Each foot on its own sand, as high and as steep as it is there; the knees do the rest. */
  private plant(under: Under, short: number, dt: number) {
    const { legs, named: { hips } } = this;
    const [hip, knee, ankle, ball, normal] = V;
    const e = 0.12;
    this.bones.updateMatrixWorld(true);
    let low = 0;
    for (const { thigh, shin, foot, toe, goal, turned } of legs) {
      at(thigh, hip);
      at(shin, knee);
      at(foot, ankle);
      at(toe, ball);
      const stands = 1 - THREE.MathUtils.smoothstep(ball.y - this.ball, ...LIFTED);
      // the foot turns about its ball, which is what stays in its place
      const [x, z] = [ball.x, ball.z * short];
      normal.set(under(x - e, z) - under(x + e, z), 2 * e, under(x, z - e) - under(x, z + e)).normalize();
      const tilt = Q[0].setFromUnitVectors(UP, normal);
      goal.subVectors(ankle, ball).applyQuaternion(tilt);
      goal.set(goal.x + x, goal.y + ball.y + under(x, z), goal.z + z);
      turned.multiplyQuaternions(tilt, foot.getWorldQuaternion(Q[1]));
      const long = (hip.distanceTo(knee) + knee.distanceTo(ankle)) * REACHES;
      const flat = Math.min(Math.hypot(goal.x - hip.x, goal.z - hip.z), 0.98 * long);
      low = Math.max(low, stands * (hip.y - goal.y - Math.sqrt(long * long - flat * flat)));
    }
    low = Math.min(low, SLOPE.low);
    this.low += (low - this.low) * (1 - Math.exp(-dt * (low > this.low ? SLOPE.down : SLOPE.up)));
    hips.position.y -= this.low;
    this.bones.updateMatrixWorld(true);
    for (const { thigh, shin, foot, goal, turned } of legs) {
      reach(thigh, shin, foot, goal);
      foot.quaternion.copy(shin.getWorldQuaternion(Q[1]).invert().multiply(turned));
    }
  }

  /** Where that hand closes, from their feet: 0 the left one, 1 the right one. */
  hand(i: 0 | 1, target: THREE.Vector3) {
    return at(this.hands[i], target);
  }

  dispose() {
    this.mixer.stopAllAction();
    for (const m of this.meshes) (m.material as THREE.Material).dispose();
    this.meshes[0].skeleton.dispose();
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const V = Array.from({ length: 5 }, () => new THREE.Vector3());
const Q = Array.from({ length: 3 }, () => new THREE.Quaternion());
const W = new THREE.Vector3();
const at = (o: THREE.Object3D, target: THREE.Vector3) => target.setFromMatrixPosition(o.matrixWorld);

/** A thigh and a shin, so that the ankle is there; the knee stays on the side it was. */
function reach(thigh: THREE.Bone, shin: THREE.Bone, foot: THREE.Bone, goal: THREE.Vector3) {
  const [hip, knee, ankle, a, b] = V;
  const turn = (bone: THREE.Object3D, by: THREE.Quaternion) => {
    // `by` is said in their own axes, the bone turns in those of its parent
    const parent = bone.parent!.getWorldQuaternion(Q[1]);
    bone.quaternion.premultiply(Q[2].copy(parent).invert().multiply(by).multiply(parent));
    bone.updateMatrixWorld(true);
  };
  at(thigh, hip);
  at(shin, knee);
  at(foot, ankle);
  const [up, down] = [hip.distanceTo(knee), knee.distanceTo(ankle)];
  const far = THREE.MathUtils.clamp(hip.distanceTo(goal), Math.abs(up - down) + 0.02, REACHES * (up + down));
  // the knee bends as much as it takes
  a.subVectors(hip, knee);
  b.subVectors(ankle, knee);
  const bent = Math.acos(THREE.MathUtils.clamp((up * up + down * down - far * far) / (2 * up * down), -1, 1));
  const axis = W.crossVectors(a, b);
  if (axis.lengthSq() < 1e-8) axis.set(1, 0, 0);
  turn(shin, Q[0].setFromAxisAngle(axis.normalize(), bent - a.angleTo(b)));
  // then the whole leg goes there
  at(foot, ankle);
  turn(thigh, Q[0].setFromUnitVectors(a.subVectors(ankle, hip).normalize(), b.subVectors(goal, hip).normalize()));
}

/** What the sun sees of them. */
export const castMaterial = () => new THREE.ShaderMaterial({ vertexShader: fremenCastVertex, fragmentShader: fremenCastFragment, side: THREE.DoubleSide, colorWrite: false });
