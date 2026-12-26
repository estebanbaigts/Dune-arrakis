import * as THREE from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { WOVEN, type Who } from '../../content/looks';
import { model } from '../core/files';
import { breathe } from '../core/gently';
import { BODY, type Limb } from './Limbs';
import { fremenCastFragment, fremenCastVertex, fremenFragment, fremenVertex } from '../shaders/company.glsl';

/** From that tall in the picture, pixels, each is drawn: up close, a few steps away, from afar. */
const SIZES = { near: 240, mid: 62, far: 0 } as const;
type Size = keyof typeof SIZES;
/** What each is made of; the last ones are of the cloth one is told by. */
const PARTS = ['Body', 'Gear', 'Cloak', 'Front', 'Back'] as const;
const DYED = 2;
const CLOAK = 2;
/** Seen from outside, their cloth counts as that much nearer to the eye, metres: no shoulder comes through it. */
const CLOTH = '0.085';
/** Through their own eyes, their arms are over it. */
const OWN_CLOTH = '0.015';
/** The pictures of the largest size are worth it from there on, metres. */
const CLOSE = 22;

/** Metres: how high their eyes are over the joint of their head; how far under that of their neck one's own body begins. */
const EYES = { over: 0.075, neck: 0.03 } as const;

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
/**
 * Down on their heels, a hand in the sand: how quickly, per second; how far their hips go down, share of their height, and
 * back, metres; how far they bend, and turn that shoulder ahead, radians; where that hand goes, metres to their left, its
 * wrist over the sand, ahead of them, and how far it rakes, each way; how far down their staff the other one slides.
 */
const SQUAT = { soon: 4.5, down: 0.56, back: 0.14, bends: 1.12, twists: 0.34, hand: [0.1, 0.12, 0.46], rakes: [0.13, 0.08], slides: 0.52 } as const;
/** A hand on a knee, from the middle of it, metres; a hand nearer than this to what they carry holds it. */
const KNEE = new THREE.Vector3(0, 0.09, -0.02);
const STAFF = 0.3;
/**
 * A hand that takes sand: how far it turns until its palm looks up, radians; how much farther than their first joint its fingers
 * go, how deep its hollow is, metres. Through their own eyes, how much longer that arm is; for so many metres it lacks they
 * bend by a radian, and no more than so many.
 */
const HOLDS = { turns: 2.75, fingers: 0.055, deep: 0.022, longer: 0.16, leans: 0.42, bends: 0.6 } as const;
/**
 * As they bend, their cloak lies on their back down to their hips, and hangs from there: about which place, metres over the
 * hips and behind them; between which heights it folds, shares of that of the hips; how near the sand its hem stays, metres.
 */
const HANGS = { over: 0.08, behind: 0.17, folds: [0.94, 1.25], hem: 0.05 } as const;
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
  /** as they stand, metres: how high their eyes are, and where their neck comes out of their clothes */
  readonly eyes: number;
  readonly neck: number;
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
    root.updateMatrixWorld(true);
    this.eyes = at(root.getObjectByName('head')!, V[0]).y + EYES.over;
    this.neck = at(root.getObjectByName('neck')!, V[0]).y - EYES.neck;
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

  /** How high a point of that is as they stand, metres: so much for one of the model, and so much more. */
  height(mesh: THREE.SkinnedMesh) {
    const p = mesh.geometry.getAttribute('position');
    let [low, high] = [0, 0];
    for (let i = 1; i < p.count; i++) {
      if (p.getY(i) < p.getY(low)) low = i;
      if (p.getY(i) > p.getY(high)) high = i;
    }
    const [a, b] = [low, high].map((i) => mesh.applyBoneTransform(i, new THREE.Vector3().fromBufferAttribute(p, i)).applyMatrix4(mesh.matrixWorld).y);
    const by = (b - a) / (p.getY(high) - p.getY(low));
    return new THREE.Vector2(by, a - by * p.getY(low));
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
/** How their left hand is held, instead of raking: where its palm is, as they are turned; 0..1: from palm down to palm up, how closed; how much its fingers point down, radians. */
export interface Held {
  at: THREE.Vector3;
  roll: number;
  curl: number;
  tip: number;
}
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
  /** they take spice out of it */
  gathers?: boolean;
  hand?: Held | null;
  /** on their feet: where their left hand goes, metres to their left, up, ahead of them; how much of it, 0..1 */
  raise?: { at: THREE.Vector3; much: number } | null;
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
  /** the right one */
  private readonly arms: Record<'upper' | 'fore' | 'hand', THREE.Bone>[];
  /** what they carry on foot, a staff or not; where the right hand is as they stand, and how it is turned */
  private readonly held: THREE.Object3D;
  /** the bones of the cloak, and how high each is as they stand */
  private readonly cloth: { bone: THREE.Bone; high: number }[] = [];
  private readonly grip = { at: new THREE.Vector3(), turned: new THREE.Quaternion(), staff: false };
  /** the bones their body is made of, two by two */
  private readonly rods: { a: THREE.Object3D; b: THREE.Object3D; on: number }[];
  /** the bones moved by something else than what Blender taught them, and how it had left them */
  private readonly led: { bone: THREE.Object3D; q: THREE.Quaternion; p: THREE.Vector3 }[];
  private readonly named: Record<'hips' | 'spine1' | 'chest' | 'neck' | 'head', THREE.Object3D>;
  /** the left hand: from its bone to thumb, palm and fingers; how long it is, metres; its fingers, its thumb; the bones of that arm */
  private readonly left: { rest: THREE.Quaternion; long: number; fingers: [THREE.Bone, THREE.Bone]; thumb: THREE.Bone; arm: [THREE.Vector3, THREE.Vector3] };
  /** how high the ball of a foot is as one stands, metres */
  private readonly ball: number;
  /** how high their hips are as they stand, metres */
  private readonly tall: number;
  private stride = 0;
  private pace = 0;
  private low = 0;
  /** 0..1: down on their heels; seconds they have been at it */
  private squat = 0;
  private at = 0;
  private wait = 0;
  private every = 0;
  private fresh = true;

  /** `own`: one sees them through their own eyes. */
  constructor(readonly kind: Kind, uniforms: Record<string, THREE.IUniform>, dye: THREE.IUniform<THREE.Vector4>, private readonly own = false) {
    const plain = { value: new THREE.Vector4(0, 0, 0, 0) };
    this.bones = clone(kind.root);
    for (const size of kind.sizes)
      this.sized.set(size, PARTS.map((part, i) => {
        const mesh = kind.mesh(this.bones, part, size);
        const { map, normalMap, roughnessMap, side } = mesh.material as THREE.MeshStandardMaterial;
        mesh.material = new THREE.ShaderMaterial({
          uniforms: { ...uniforms, uColour: { value: map }, uRelief: { value: normalMap }, uShine: { value: roughnessMap }, uDye: i < DYED ? plain : dye, uGives: { value: kind.gives }, ...(own && { uHeight: { value: kind.height(kind.mesh(kind.root, part, size)) }, uNeck: { value: kind.neck } }) },
          vertexShader: fremenVertex, fragmentShader: fremenFragment, side: own ? THREE.DoubleSide : side, defines: { ...(i >= DYED && { CLOTH: own ? OWN_CLOTH : CLOTH }), ...(own && { OWN: 1 }) },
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
    this.arms = ['L', 'R'].map((s) => ({ upper: bone(`upperarm.${s}`), fore: bone(`forearm.${s}`), hand: bone(`hand.${s}`) }));
    this.held = bone('held');
    this.rods = BODY.map(({ from, to, on = 0 }) => ({ a: bone(from), b: bone(to), on: 1 + on }));
    this.left = this.measure(this.arms[0], [bone('fingers1.L'), bone('fingers2.L')], bone('thumb1.L'));
    this.bones.traverse((o) => /^cape\d/.test(o.name) && this.cloth.push({ bone: o as THREE.Bone, high: 0 }));
    this.led = [...Object.values(this.named), ...this.arms.flatMap((arm) => Object.values(arm)), ...this.legs.flatMap(({ thigh, shin, foot }) => [thigh, shin, foot]), ...this.left.fingers, this.left.thumb, ...this.cloth.map((c) => c.bone)].map((b) => ({ bone: b, q: b.quaternion.clone(), p: b.position.clone() }));
    this.bones.updateMatrixWorld(true);
    this.ball = at(this.legs[0].toe, V[0]).y;
    this.tall = at(this.named.hips, V[0]).y;
  }

  private measure({ fore, hand }: Record<'fore' | 'hand', THREE.Bone>, fingers: [THREE.Bone, THREE.Bone], thumb: THREE.Bone) {
    this.bones.updateMatrixWorld(true);
    const from = at(hand, new THREE.Vector3());
    const f = at(fingers[0], new THREE.Vector3()).sub(from);
    const long = f.length();
    const s = at(thumb, new THREE.Vector3()).sub(from);
    s.addScaledVector(f.normalize(), -s.dot(f)).normalize();
    const n = new THREE.Vector3().crossVectors(f, s);
    const rest = new THREE.Quaternion().setFromRotationMatrix(M.makeBasis(s, n, f)).invert().multiply(hand.getWorldQuaternion(new THREE.Quaternion()));
    return { rest, long, fingers, thumb, arm: [fore.position.clone(), hand.position.clone()] as [THREE.Vector3, THREE.Vector3] };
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
  step(dt: number, { acts: does, pace = 0, look = [0, 0], bend = 0, under = null, gathers = false, hand = null, raise = null }: Doing) {
    const { acts, kind, fresh } = this;
    const { smoothstep, lerp } = THREE.MathUtils;
    this.fresh = false;
    this.pace += (pace - this.pace) * (fresh ? 1 : 1 - Math.exp(-dt * 10));
    this.squat += ((gathers ? 1 : 0) - this.squat) * (fresh ? 1 : 1 - Math.exp(-dt * SQUAT.soon));
    if (this.squat < 2e-3 && !gathers) this.squat = 0;
    this.at += dt;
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
    const { squat } = this;
    if (squat > 0) {
      const { grip, held } = this;
      const { hand } = this.arms[1];
      this.bones.updateMatrixWorld(true);
      at(hand, grip.at);
      hand.getWorldQuaternion(grip.turned);
      grip.staff = at(held, V[0]).distanceTo(grip.at) < STAFF;
      for (const c of this.cloth) c.high = at(c.bone, V[0]).y;
    }
    // what they look at then is their hand
    const [yaw, pitch] = [look[0] * (1 - squat), look[1] * (1 - squat) - 0.25 * squat];
    spine1.rotateX(bend + 0.6 * SQUAT.bends * squat);
    chest.rotateX(0.4 * SQUAT.bends * squat);
    chest.rotateY(-SQUAT.twists * squat);
    for (const [bone, k] of [[chest, TURNS.chest], [neck, TURNS.neck], [head, TURNS.head]] as const) bone.rotateY(k * yaw);
    neck.rotateX(-0.35 * (pitch + 0.8 * bend));
    head.rotateX(-0.45 * (pitch + 0.8 * bend));
    if (under) this.plant(under, short, fresh ? 1 : since);
    else this.low = 0;
    if (under && squat > 0) this.rake(under, squat, hand);
    if (squat > 0) this.drape(bend + SQUAT.bends * squat, under);
    if (raise && raise.much > 0) this.raise(raise.at, raise.much);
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
    hips.position.y -= this.low + SQUAT.down * this.tall * this.squat;
    hips.position.z -= SQUAT.back * this.squat;
    this.bones.updateMatrixWorld(true);
    for (const { thigh, shin, foot, goal, turned } of legs) {
      reach(thigh, shin, foot, goal);
      foot.quaternion.copy(shin.getWorldQuaternion(Q[1]).invert().multiply(turned));
    }
  }

  /** Their left hand goes to and fro in the sand ahead of them; the other one holds the staff, lower, or rests on a knee. */
  private rake(under: Under, k: number, held: Held | null) {
    const [left, right] = this.arms;
    if (held) this.scoop(held, k);
    const [x, y, z] = SQUAT.hand;
    const goal = V[5];
    if (!held) {
      goal.set(x + SQUAT.rakes[0] * Math.sin(1.9 * this.at), 0, z + SQUAT.rakes[1] * Math.sin(3.1 * this.at + 1));
    goal.y = under(goal.x, goal.z) + y;
    this.bones.updateMatrixWorld(true);
    reach(left.upper, left.fore, left.hand, goal.lerp(at(left.hand, V[6]), 1 - k));
    }
    const { grip } = this;
    if (grip.staff) goal.copy(grip.at).setY(grip.at.y - SQUAT.slides * k);
    else at(this.legs[1].shin, goal).add(KNEE).lerp(at(right.hand, V[6]), 1 - k);
    reach(right.upper, right.fore, right.hand, goal);
    if (grip.staff) right.hand.quaternion.copy(right.fore.getWorldQuaternion(Q[1]).invert().multiply(grip.turned));
  }

  /** Their left hand goes there, as they stand or walk. */
  private raise(to: Readonly<THREE.Vector3>, k: number) {
    const [{ upper, fore, hand }] = this.arms;
    this.bones.updateMatrixWorld(true);
    reach(upper, fore, hand, V[5].copy(to).lerp(at(hand, V[6]), 1 - k));
  }

  /** Their left hand goes there, and is held like that. */
  private scoop({ at: to, roll, curl, tip }: Held, k: number) {
    const [{ upper, fore, hand }] = this.arms;
    const { rest, long, thumb } = this.left;
    const { spine1 } = this.named;
    const [f, s, n, goal, a] = [H[0], H[1], H[2], H[3], H[4]];
    this.bones.updateMatrixWorld(true);
    // the fingers go on from the arm
    at(upper, a);
    const aside = 0.55 * Math.atan2(to.x - a.x, Math.max(to.z - a.z, 0.12));
    f.set(Math.sin(aside) * Math.cos(tip), -Math.sin(tip), Math.cos(aside) * Math.cos(tip));
    const turned = -THREE.MathUtils.lerp(0, HOLDS.turns, roll);
    s.set(-Math.cos(aside), 0, Math.sin(aside)).applyAxisAngle(f, turned);
    n.crossVectors(f, s);
    goal.copy(to).addScaledVector(f, -THREE.MathUtils.lerp(long + HOLDS.fingers, 0.8 * long, roll)).addScaledVector(n, -HOLDS.deep * roll);
    // no arm is that long: they lean into it
    if (this.own) for (const [bone, i] of [[fore, 0], [hand, 1]] as const) bone.position.copy(this.left.arm[i]).multiplyScalar(1 + HOLDS.longer * k);
    this.bones.updateMatrixWorld(true);
    const reaches = at(upper, V[0]).distanceTo(at(fore, V[1])) + V[1].distanceTo(at(hand, V[2]));
    const lacks = Math.max(0, V[0].distanceTo(goal) - 0.985 * reaches);
    if (lacks > 0) {
      spine1.rotateX(Math.min(lacks / HOLDS.leans, HOLDS.bends) * k);
      this.bones.updateMatrixWorld(true);
    }
    reach(upper, fore, hand, goal.lerp(at(hand, V[6]), 1 - k));
    // half of the turn of the hand is that of the arm
    const world = (bone: THREE.Object3D, q: THREE.Quaternion) => {
      bone.quaternion.copy(bone.parent!.getWorldQuaternion(Q[1]).invert().multiply(q));
      bone.updateMatrixWorld(true);
    };
    a.subVectors(at(hand, V[1]), at(fore, V[0])).normalize();
    world(fore, Q[0].setFromAxisAngle(a, 0.5 * turned * k).multiply(fore.getWorldQuaternion(Q[2])));
    const was = hand.getWorldQuaternion(new THREE.Quaternion());
    world(hand, Q[0].setFromRotationMatrix(M.makeBasis(s, n, f)).multiply(rest).slerp(was, 1 - k));
    // and its fingers close, towards the palm
    for (const [bone, much] of [[this.left.fingers[0], 0.75], [this.left.fingers[1], 1.15]] as const) world(bone, Q[0].setFromAxisAngle(s, -much * curl * k).multiply(bone.getWorldQuaternion(Q[2])));
    world(thumb, Q[0].setFromAxisAngle(f, 0.55 * curl * k).multiply(thumb.getWorldQuaternion(Q[2])));
  }

  /** The hollow of that hand: its thumb along x, out of the palm along y, the fingers along z. */
  palm(target: THREE.Matrix4) {
    const { hand } = this.arms[0];
    const q = hand.getWorldQuaternion(Q[0]).multiply(Q[1].copy(this.left.rest).invert());
    return target.compose(V[0].set(0, HOLDS.deep, 0.78 * this.left.long).applyQuaternion(q).add(at(hand, V[1])), q, V[2].set(1, 1, 1));
  }

  /** Without their cloak, until they are seen again. */
  bare() {
    for (const meshes of this.sized.values()) meshes[CLOAK].visible = false;
  }

  /** Their cloak, once they have bent so far, radians. */
  private drape(bent: number, under: Under | null) {
    const { hips, chest } = this.named;
    this.bones.updateMatrixWorld(true);
    const from = at(hips, V[0]);
    from.set(from.x, from.y + HANGS.over, from.z - HANGS.behind);
    const back = chest.getWorldQuaternion(Q[1]).invert();
    for (const { bone, high } of this.cloth) {
      const k = 1 - THREE.MathUtils.smoothstep(high, HANGS.folds[0] * this.tall, HANGS.folds[1] * this.tall);
      if (!k) continue;
      const turn = Q[0].setFromAxisAngle(ASIDE, -bent * k);
      const p = at(bone, V[1]).sub(from).applyQuaternion(turn).add(from);
      const low = (under ? under(p.x, p.z) : 0) + HANGS.hem;
      if (p.y < low) p.set(p.x, low, p.z - 0.6 * (low - p.y)); // what is too long lies behind them
      bone.quaternion.copy(Q[2].multiplyQuaternions(back, turn).multiply(bone.getWorldQuaternion(Q[0])));
      bone.position.copy(chest.worldToLocal(p));
    }
  }

  /** Their whole body, bone by bone, as it is put there. */
  limbs(target: Limb[], put: Readonly<THREE.Matrix4>) {
    const size = put.getMaxScaleOnAxis();
    this.rods.forEach(({ a, b, on }, i) => {
      const limb = (target[i] ??= { a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0 });
      at(a, limb.a);
      at(b, limb.b).sub(limb.a).multiplyScalar(on).add(limb.a).applyMatrix4(put);
      limb.a.applyMatrix4(put);
      limb.r = BODY[i].r * size;
    });
    return target;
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
const ASIDE = new THREE.Vector3(1, 0, 0);
const V = Array.from({ length: 7 }, () => new THREE.Vector3());
const Q = Array.from({ length: 3 }, () => new THREE.Quaternion());
const W = new THREE.Vector3();
const H = Array.from({ length: 5 }, () => new THREE.Vector3());
const M = new THREE.Matrix4();
const at = (o: THREE.Object3D, target: THREE.Vector3) => target.setFromMatrixPosition(o.matrixWorld);

/** A thigh and a shin, so that the ankle is there; the knee stays on the side it was. Or an arm, with its elbow and its hand. */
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
