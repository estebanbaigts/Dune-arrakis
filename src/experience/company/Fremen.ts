import * as THREE from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { WOVEN, type Who } from '../../content/looks';
import { model } from '../core/files';
import { breathe } from '../core/gently';
import { Hands, HOLDS as HANDS, type Hold } from './Hands';
import { BODY, type Limb } from './Limbs';
import { fremenCastFragment, fremenCastVertex, fremenFragment, fremenVertex } from '../shaders/company.glsl';

/** From that tall in the picture, pixels, each is drawn: up close, a few steps away, from afar. */
const SIZES = { near: 240, mid: 62, far: 0 } as const;
type Size = keyof typeof SIZES;
/** What each is made of; the last ones are of the cloth one is told by. */
const PARTS = ['Body', 'Gear', 'Cloak', 'Front', 'Back'] as const;
const DYED = 2;
const CLOAK = 2;
/** The pictures of the largest size are worth it from there on, metres. */
const CLOSE = 22;

/** Metres: how high their eyes are over the joint of their head; how far under that of their neck one's own body begins. */
const EYES = { over: 0.075, neck: 0.03 } as const;

/** What they do, and how quickly they take to it, per second. */
const SOON = { idle: 5, walk: 7, run: 7, fall: 7 };
export type Act = keyof typeof SOON;
/** Metres per second of the walk and of the run Blender gave them. */
const PACES = { walk: 2.6, run: 6.4 };
/** From that small on, pixels, nobody counts the pictures of a stride: so many per second are enough. */
const RARE = [[14, 12], [34, 25]] as const;
/** On a slope the steps are shorter, share of their length, from so steep to so steep; the hips go down with the lower foot, no more than that, metres; how quickly they do, and come back, per second. */
const SLOPE = { short: 0.66, from: 0.12, to: 0.62, low: 0.42, down: 40, up: 12 };
/** A foot is on the sand as long as its ball is no higher than at rest by the first one, metres; in the air from the second on. */
const LIFTED = [0.02, 0.1] as const;
/** A boot has left the sand once its ball is that high, metres. */
const LEAVES = 0.034;
/** A leg is never quite straight: share of its length. */
const REACHES = 0.995;
/**
 * How they take a handful, seconds of the move Blender made of it: one knee is on the ground, their hand is in the sand; it
 * is in their pouch, they stand up, they stand. How long they need to go down, and to stand; one handful after the other; how
 * soon they go from one to the next. A hand that something else leads: where that move waits, bent to the sand or upright.
 */
const TAKES = { down: 1.2, stowed: 5.75, up: 5.9, ends: 6.9, goes: 0.75, stands: 0.7, blends: 0.35, bent: 1.9, upright: 4.3 } as const;
/** What they hold of the sand meanwhile, seconds of that move: it runs out of their fist as it goes up, they open it and look; then it goes into the pouch. Shares of a full hand. */
const HOLD = { lifts: [2.9, 3.2], opens: [3.7, 4.1], stows: [4.8, 5.05], fist: 0.85, open: 0.4, full: 0.8 } as const;
/** What they carry is in their hand as long as it is no farther from it, metres. */
const STAFF = 0.3;
/**
 * A hand that takes sand: how far it turns until its palm looks up, radians; how much farther than their first joint its fingers
 * go, how deep its hollow is, metres. For so many metres their arm lacks they bend by a radian, and no more than so many.
 * Through their own eyes they do not, their chest would come before them: that arm is so much longer, and their shoulder goes
 * the rest of the way, where nobody sees it.
 */
const HOLDS = { turns: 2.75, fingers: 0.055, deep: 0.022, longer: 1.14, leans: 0.42, bends: 0.6 } as const;
/**
 * With an arm in their hands: how far their left shoulder comes ahead, and they lean into it, radians; how much longer than they
 * are their arms may get, through their own eyes and through those of others. Their staff goes on their back: from the middle of
 * their chest, metres; how it is tilted, radians. On their back, an arm hangs there.
 */
const BEARS = { twists: 0.5, leans: 0.09, longer: [1.3, 1.08], staff: [0.02, -0.02, -0.2], tilt: 0.5, hangs: [0.05, 0.02, -0.21] } as const;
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
  /** how tall they are, what they wear with them, and how far that goes from their waist, metres */
  readonly tall: number;
  readonly reach: number;
  /** they lean on a staff, in their right hand */
  readonly staff: boolean;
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
    this.tall = root.userData.tall as number;
    this.reach = this.wide();
    this.staff = who === 'sentinel';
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

  /** How far from their waist what they wear goes, metres. */
  private wide() {
    let far = 0;
    for (const part of PARTS) {
      const mesh = this.mesh(this.root, part, this.sizes[this.sizes.length - 1]);
      const { position } = mesh.geometry.attributes;
      for (let i = 0; i < position.count; i++) far = Math.max(far, mesh.applyBoneTransform(i, V[0].fromBufferAttribute(position, i)).applyMatrix4(mesh.matrixWorld).distanceTo(WAIST));
    }
    return far;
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
/** How their left hand is held, instead of raking: where its palm is, as they are turned; 0..1: from palm down to palm up, how closed; how much its fingers point down, radians; whether they sit upright meanwhile, or bend to the sand. */
export interface Held {
  at: THREE.Vector3;
  roll: number;
  curl: number;
  tip: number;
  upright?: boolean;
}
/** An arm in both hands, from their feet: where it is, 0..1 how much they hold it; in its axes, where the hollow of each hand lies, which way its thumb and its fingers go. */
export interface Bears {
  arm: THREE.Matrix4;
  share: number;
  hands: readonly [left: Lies, right: Lies];
}
interface Lies {
  at: Readonly<THREE.Vector3>;
  thumb: Readonly<THREE.Vector3>;
  along: Readonly<THREE.Vector3>;
  hold: Hold;
  /** how it was held before, and how much of the way it has come since, 0..1 */
  was: Hold;
  closed: number;
}
/** On a machine of the sand, in its axes: where their hips and the soles of their feet are, metres; the bars, and where each hand holds them; how far they lean over them and aside, radians. */
export interface Rides {
  seat: THREE.Vector3;
  peg: readonly [number, number, number];
  bars: THREE.Matrix4;
  grip: readonly [number, number, number];
  lean: number;
  tip: number;
}
export interface Doing {
  bears?: Bears | null;
  /** they ride */
  rides?: Rides | null;
  /** what they do, and how much of each; none: they stand, walk or run */
  acts?: Partial<Record<Act, number>>;
  /** metres per second, the way they face; backwards: below zero */
  pace?: number;
  /** what they look at: to their left, up, radians */
  look?: readonly [yaw: number, pitch: number];
  /** how much farther they bend, radians */
  bend?: number;
  /** how much lower their hips are than as they stand, metres */
  low?: number;
  /** their feet are on the sand */
  under?: Under | null;
  /** they are down on one knee; they take spice out of the sand, unless something else leads their hand */
  gathers?: boolean;
  hand?: Held | null;
  /** on their feet: where their left hand goes: metres to their left, up, ahead of them; how much of it, 0..1 */
  raise?: { at: THREE.Vector3; much: number } | null;
  /** they had too much, 0..1 both: how far their knees have given way; how far they lie, on their face, as if that were upright */
  dies?: { knees: number; lies: number } | null;
}

/**
 * Someone who lies on their face: where their hands are, metres to their left, up along their body, ahead of them, that is
 * under them; how far their feet stretch, how far their head is turned, radians; where what they carried lies.
 */
const LIES = { hands: [new THREE.Vector3(0.44, 1.62, 0.07), new THREE.Vector3(-0.4, 0.78, 0.05)], feet: 1.05, head: 0.62, held: new THREE.Vector3(-0.62, 0.9, 0.02) } as const;

/**
 * How one rides: shares of the lean that go up the back, bone after bone, and what the neck keeps of it; which way the knees
 * and the elbows go, how the feet are turned, out and down, radians; how far under the ankle the sole is, and before it, metres.
 * The hands: their fingers go over the bars and down, as steeply, radians, their thumb under them, towards the other one.
 */
const RIDES = {
  back: { hips: 0.45, spine1: 0.65, spine2: 0.85, chest: 1 }, neck: 0.6, knees: [0.45, 0.55, 1], elbows: [0.9, -0.35, -0.35],
  feet: { out: 0.157, down: -0.14, sole: 0.09, back: -0.05 }, fingers: 0.42, turns: { neck: 0.35, most: 1.25 },
} as const;

interface Leg {
  thigh: THREE.Bone;
  shin: THREE.Bone;
  foot: THREE.Bone;
  toe: THREE.Bone;
  /** where its ankle must be, and how its foot is turned */
  goal: THREE.Vector3;
  turned: THREE.Quaternion;
  /** it is on the sand; where the ball of that foot is, to their left and ahead of them, metres, and which way it points */
  down: boolean;
  sole: THREE.Vector4;
}

/** Someone who looks like one of the three: their own bones, their own cloth. Their feet are at the origin, they face +z, their left hand is along +x. */
export class Fremen {
  /** what is drawn; the bones stay where they were made, and what is drawn is put where they are */
  readonly meshes: THREE.SkinnedMesh[] = [];
  private readonly bones: THREE.Object3D;
  private readonly sized = new Map<Size, THREE.SkinnedMesh[]>();
  private readonly mixer: THREE.AnimationMixer;
  private readonly acts = {} as Record<Act, { act: THREE.AnimationAction; share: number; at: number }>;
  /** the handful they take, and the next one: seconds of it; which one they are at, and how much of the way from the other, 0..1 */
  private readonly takes: { act: THREE.AnimationAction; at: number }[] = [];
  private taking = 0;
  private taken = 1;
  private kneels = false;
  private readonly holds = { full: 0, spills: 0 };
  private fell = false;
  /** the hollow of each hand, as Blender has it */
  private readonly hands: THREE.Object3D[];
  private readonly legs: Leg[];
  /** the right one */
  private readonly arms: Record<'upper' | 'fore' | 'hand', THREE.Bone>[];
  /** their staff, for whoever has one; where the right hand is as they stand, and how it is turned */
  private readonly held: THREE.Object3D;
  private readonly grip = { at: new THREE.Vector3(), turned: new THREE.Quaternion(), staff: false };
  /** the bones that go half of the way of another one, at the shoulders, elbows and knees, or half of its turn around the arm, at the wrists; what hangs from the arms */
  private readonly helps: { bone: THREE.Object3D; of: THREE.Object3D; much: number; along: THREE.Vector3 | null }[];
  private readonly loose: THREE.Object3D[];
  /** the bones their body is made of, two by two */
  private readonly rods: { a: THREE.Object3D; b: THREE.Object3D; on: number }[];
  /** the bones moved by something else than what Blender taught them, and how it had left them */
  private readonly led: { bone: THREE.Object3D; q: THREE.Quaternion; p: THREE.Vector3 }[];
  private readonly named: Record<'hips' | 'spine1' | 'spine2' | 'chest' | 'neck' | 'head', THREE.Object3D>;
  /** the left hand: from its bone to thumb, palm and fingers; how long it is, metres; the bones of that arm */
  private readonly left: { rest: THREE.Quaternion; long: number; arm: [THREE.Vector3, THREE.Vector3] };
  private readonly fingers: Hands;
  /** how high the ball of a foot is as one stands, metres */
  private readonly ball: number;
  private stride = 0;
  private pace = 0;
  private low = 0;
  /** 0..1: how far down they are on one knee; what leads their hand, and how much, 0..1 */
  private squat = 0;
  private readonly lead: Held = { at: new THREE.Vector3(), roll: 0, curl: 0, tip: 0 };
  private follows = 0;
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
          uniforms: { ...uniforms, uColour: { value: map }, uRelief: { value: normalMap }, uShine: { value: roughnessMap }, uDye: i < DYED ? plain : dye, uGives: { value: kind.gives }, ...(own && { uHeight: { value: kind.height(kind.mesh(kind.root, part, size)) }, uNeck: { value: kind.neck }, uHead: { value: mesh.skeleton.bones.findIndex((b) => b.name === 'head') } }) },
          vertexShader: fremenVertex, fragmentShader: fremenFragment, side: own ? THREE.DoubleSide : side, defines: own ? { OWN: 1 } : {},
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
      if (clip.name === 'gather') for (const c of [clip, clip.clone()]) this.takes.push({ act: this.mixer.clipAction(c).play(), at: TAKES.ends });
      if (!(clip.name in SOON)) continue;
      const act = this.mixer.clipAction(clip).play();
      this.acts[clip.name as Act] = { act, share: 0, at: Math.random() * clip.duration };
    }
    const bone = (name: string) => this.bones.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name)) as THREE.Bone;
    this.hands = ['L', 'R'].map((s) => bone(`socket.${s}`));
    this.legs = ['L', 'R'].map((s) => ({ thigh: bone(`thigh.${s}`), shin: bone(`shin.${s}`), foot: bone(`foot.${s}`), toe: bone(`toe.${s}`), goal: new THREE.Vector3(), turned: new THREE.Quaternion(), down: false, sole: new THREE.Vector4() }));
    this.named = { hips: bone('hips'), spine1: bone('spine1'), spine2: bone('spine2'), chest: bone('chest'), neck: bone('neck'), head: bone('head') };
    this.arms = ['L', 'R'].map((s) => ({ upper: bone(`upperarm.${s}`), fore: bone(`forearm.${s}`), hand: bone(`hand.${s}`) }));
    this.held = bone('held');
    this.rods = BODY.map(({ from, to, on = 0 }) => ({ a: bone(from), b: bone(to), on: 1 + on }));
    this.left = this.measure(this.arms[0], bone('fingers1.L'), bone('thumb1.L'));
    this.fingers = new Hands(this.bones);
    const { follow, hang } = kind.root.userData as { follow: Record<string, { of: string; turn?: number; twist?: number }>; hang: Record<string, string> };
    this.helps = Object.entries(follow).map(([name, { of, turn, twist }]) => ({ bone: bone(name), of: bone(of), much: (turn ?? twist)!, along: twist ? bone(of).position.clone().normalize() : null }));
    this.loose = Object.keys(hang).map(bone);
    this.led = [this.held, ...Object.values(this.named), ...this.arms.flatMap((arm) => Object.values(arm)), ...this.legs.flatMap(({ thigh, shin, foot }) => [thigh, shin, foot]), ...this.fingers.bones, ...this.helps.map((h) => h.bone), ...this.loose].map((b) => ({ bone: b, q: b.quaternion.clone(), p: b.position.clone() }));
    this.bones.updateMatrixWorld(true);
    this.ball = at(this.legs[0].toe, V[0]).y;
  }

  private measure({ fore, hand }: Record<'fore' | 'hand', THREE.Bone>, fingers: THREE.Bone, thumb: THREE.Bone) {
    this.bones.updateMatrixWorld(true);
    const from = at(hand, new THREE.Vector3());
    const f = at(fingers, new THREE.Vector3()).sub(from);
    const long = f.length();
    const s = at(thumb, new THREE.Vector3()).sub(from);
    s.addScaledVector(f.normalize(), -s.dot(f)).normalize();
    const n = new THREE.Vector3().crossVectors(f, s);
    const rest = new THREE.Quaternion().setFromRotationMatrix(M.makeBasis(s, n, f)).invert().multiply(hand.getWorldQuaternion(new THREE.Quaternion()));
    return { rest, long, arm: [fore.position.clone(), hand.position.clone()] as [THREE.Vector3, THREE.Vector3] };
  }

  /** Their feet, the left one, then the right one. */
  get feet(): readonly Pick<Leg, 'down' | 'sole'>[] {
    return this.legs;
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
  step(dt: number, { acts: does, pace = 0, look = [0, 0], bend = 0, low = 0, under = null, gathers = false, hand = null, raise = null, bears = null, dies = null, rides = null }: Doing) {
    const { acts, kind, fresh } = this;
    const { smoothstep, lerp } = THREE.MathUtils;
    this.fresh = false;
    this.pace += (pace - this.pace) * (fresh ? 1 : 1 - Math.exp(-dt * 10));
    this.kneel(dt, gathers, hand && (hand.upright ? TAKES.upright : TAKES.bent), dies ? dies.knees : null, fresh);
    if (hand) {
      this.lead.at.copy(hand.at);
      Object.assign(this.lead, { roll: hand.roll, curl: hand.curl, tip: hand.tip });
    }
    this.follows += ((hand && !dies ? 1 : 0) - this.follows) * (fresh ? 1 : 1 - Math.exp(-dt * 12));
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
    // on their way down, they are soon at nothing else
    const { squat, takes } = this;
    const busy = smoothstep(squat, 0, 0.2);
    takes.forEach(({ act, at: t }, i) => {
      const much = busy * (i === this.taking ? this.taken : 1 - this.taken);
      act.enabled = much > 0;
      act.setEffectiveWeight(much);
      act.time = t;
    });
    for (const name in acts) {
      const { act, share, at: t } = acts[name as Act];
      act.enabled = share > 0 && busy < 1;
      act.setEffectiveWeight((share / sum) * (1 - busy));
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
    this.hold();
    if (rides) return this.straddle(rides, look);
    if (bears) this.brace(bears.share);
    // what they look at then is their hand
    const [yaw, pitch] = [look[0] * (1 - squat), look[1] * (1 - squat)];
    spine1.rotateX(bend);
    for (const [bone, k] of [[chest, TURNS.chest], [neck, TURNS.neck], [head, TURNS.head]] as const) bone.rotateY(k * yaw);
    neck.rotateX(-0.35 * (pitch + 0.8 * bend));
    head.rotateX(-0.45 * (pitch + 0.8 * bend));
    if (under) this.plant(under, short, fresh ? 1 : since, low);
    else {
      this.low = 0;
      for (const leg of this.legs) leg.down = false;
    }
    if (raise && raise.much > 0) this.raise(raise.at, raise.much);
    if (dies) this.lie(dies.lies);
    else this.carry();
    if (squat > 0 && this.follows > 1e-3 && !dies) this.scoop(this.lead, squat * this.follows);
    if (bears) this.bear(bears);
    this.follow();
    this.bones.updateMatrixWorld(true);
  }

  /** Down on one knee, one handful after the other, and up again. `waits`: something else leads their hand, the move stays there; `dies`: their knees give way, so far. */
  private kneel(dt: number, gathers: boolean, waits: number | null, dies: number | null, fresh: boolean) {
    const { takes } = this;
    if (dies !== null) {
      this.fell = true;
      this.taken = 1;
      takes[this.taking].at = TAKES.down * (this.squat = dies);
      return;
    }
    const { down, stowed, up, ends } = TAKES;
    const go = (to: number) => {
      this.taking = 1 - this.taking;
      this.taken = fresh ? 1 : 0;
      takes[this.taking].at = to;
    };
    this.taken = Math.min(1, this.taken + dt / TAKES.blends);
    const { at: t } = takes[this.taking];
    if (fresh || this.fell) {
      this.fell = false;
      this.kneels = gathers;
      go(gathers ? (waits ?? down) : ends);
    } else if (gathers !== this.kneels) {
      this.kneels = gathers;
      if (!this.squat) takes[this.taking].at = 0;
      else if (gathers) go(down * (1 - (t - up) / (ends - up)));
      else go(t < down ? ends - (t / down) * (ends - up) : up);
    }
    const now = takes[this.taking];
    if (!this.kneels) now.at = Math.min(ends, now.at + (dt * (ends - up)) / TAKES.stands);
    else if (now.at < down) now.at = Math.min(down, now.at + (dt * down) / TAKES.goes);
    else if (!waits) now.at += dt;
    else if (now.at <= waits) now.at = Math.min(waits, now.at + dt);
    else if (this.taken === 1 && now.at - waits > 0.01) go(waits);
    if (this.kneels && !waits && now.at > stowed) go(down);
    const { at: is } = takes[this.taking];
    this.squat = this.kneels ? Math.min(1, is / down) : THREE.MathUtils.clamp((ends - is) / (ends - up), 0, 1);
  }

  /** The bones between two others take their share of what these did; what hangs from the arms stays upright. */
  private follow() {
    for (const { bone, of, much, along } of this.helps) {
      if (!along) {
        bone.position.copy(of.position);
        bone.quaternion.identity().slerp(of.quaternion, much);
        continue;
      }
      // the part of its turn that goes around the arm
      const { x, y, z, w } = of.quaternion;
      let turn = 2 * Math.atan2(x * along.x + y * along.y + z * along.z, w);
      if (turn > Math.PI) turn -= 2 * Math.PI;
      else if (turn < -Math.PI) turn += 2 * Math.PI;
      bone.position.copy(of.position).multiplyScalar(much);
      bone.quaternion.setFromAxisAngle(along, much * turn);
    }
    if (!this.loose.length) return;
    this.bones.updateMatrixWorld(true);
    const { x, z } = V[0].copy(AHEAD).applyQuaternion(this.named.hips.quaternion);
    const upright = Q[0].setFromAxisAngle(UP, Math.atan2(x, z));
    for (const bone of this.loose) bone.quaternion.copy(bone.parent!.getWorldQuaternion(Q[1]).invert().multiply(upright));
  }

  /** Their staff goes through their hand: before anything else moves them. */
  private hold() {
    const { grip, held, kind } = this;
    if (!kind.staff) return;
    const { hand } = this.arms[1];
    this.bones.updateMatrixWorld(true);
    at(hand, grip.at);
    hand.getWorldQuaternion(grip.turned);
    // it stays on the sand: it moves across, never along
    const by = at(this.hands[1], V[1]).sub(held.position);
    by.addScaledVector(V[2].copy(UP).applyQuaternion(held.quaternion), -by.dot(V[2]));
    grip.staff = by.length() < STAFF;
    if (grip.staff) held.position.add(by);
  }

  /** They have turned and bent since: the arm goes back to the staff. */
  private carry() {
    const { grip } = this;
    if (!grip.staff) return;
    this.bones.updateMatrixWorld(true);
    const { upper, fore, hand } = this.arms[1];
    reach(upper, fore, hand, grip.at);
    hand.quaternion.copy(fore.getWorldQuaternion(Q[1]).invert().multiply(grip.turned));
  }

  /** Nothing holds their arms, their feet nor their head any more; what they carried lies beside them. */
  private lie(k: number) {
    const { arms, legs, named: { neck, head }, held, grip } = this;
    this.bones.updateMatrixWorld(true);
    arms.forEach(({ upper, fore, hand }, i) => reach(upper, fore, hand, V[5].copy(LIES.hands[i]).lerp(at(hand, V[6]), 1 - k)));
    for (const { foot } of legs) foot.rotateX(LIES.feet * k);
    neck.rotateY(0.5 * LIES.head * k);
    head.rotateY(LIES.head * k);
    if (grip.staff) held.position.lerp(V[5].copy(LIES.held).setY(held.position.y), k);
  }

  /** They turn their shoulder to it. */
  private brace(k: number) {
    const { chest, neck } = this.named;
    chest.rotateY(-BEARS.twists * k);
    chest.rotateX(BEARS.leans * k);
    neck.rotateY(BEARS.twists * k);
  }

  /** Both hands go to the arm they hold, and their staff goes on their back. */
  private bear({ arm, share, hands }: Bears) {
    const { fingers, held, grip, named: { chest } } = this;
    this.bones.updateMatrixWorld(true);
    if (grip.staff && share > 0.02) {
      const turned = chest.getWorldQuaternion(Q[0]);
      held.position.set(...BEARS.staff).applyQuaternion(turned).add(at(chest, V[0]));
      held.quaternion.copy(turned).multiply(Q[1].setFromAxisAngle(AHEAD, BEARS.tilt));
    }
    const world = Q[3].setFromRotationMatrix(arm);
    const longer = BEARS.longer[this.own ? 0 : 1];
    for (const side of [0, 1] as const) {
      const { at: to, thumb, along, hold, was: before, closed } = hands[side];
      const { upper, fore, hand } = this.arms[side];
      if (closed < 1) fingers.hold(side, before, share);
      fingers.hold(side, hold, share * closed);
      const goal = H[0].copy(to).applyMatrix4(arm);
      const turned = fingers.lie(side, H[1].copy(thumb).applyQuaternion(world), H[2].copy(along).applyQuaternion(world), Q[4]);
      // from the hollow of the hand back to its wrist
      goal.sub(fingers.reach(side, H[3]).applyQuaternion(turned));
      at(upper, H[4]);
      const long = H[4].distanceTo(at(fore, V[0])) + V[0].distanceTo(at(hand, V[1]));
      const size = THREE.MathUtils.clamp(H[4].distanceTo(goal) / (0.97 * long), 1, longer);
      if (size > 1) {
        for (const bone of [fore, hand]) bone.position.multiplyScalar(size);
        upper.updateMatrixWorld(true);
      }
      const was = hand.getWorldQuaternion(Q[5]);
      reach(upper, fore, hand, goal.lerp(at(hand, V[6]), 1 - share));
      hand.quaternion.copy(fore.getWorldQuaternion(Q[1]).invert().multiply(turned.slerp(was, 1 - share)));
      hand.updateMatrixWorld(true);
    }
  }

  /** Hips on the seat, both hands on the bars, both feet on the pegs. */
  private straddle({ seat, peg, bars, grip, lean, tip }: Rides, [yaw, pitch]: readonly [number, number]) {
    const { named, legs, arms, fingers, held, grip: staff } = this;
    const { hips, neck, head, chest } = named;
    const [x, y, z] = H;
    const face = (bone: THREE.Object3D, q: THREE.Quaternion) => {
      bone.quaternion.copy(bone.parent!.getWorldQuaternion(Q[1]).invert().multiply(q));
      bone.updateMatrixWorld(true);
    };
    this.bones.updateMatrixWorld(true);
    hips.position.copy(seat);
    for (const name of ['hips', 'spine1', 'spine2', 'chest'] as const) {
      const k = RIDES.back[name];
      face(named[name], Q[0].setFromAxisAngle(AHEAD, -tip * k).multiply(Q[2].setFromAxisAngle(ASIDE, lean * k)));
    }
    const turns = THREE.MathUtils.clamp(yaw, -RIDES.turns.most, RIDES.turns.most);
    face(neck, Q[0].setFromAxisAngle(UP, RIDES.turns.neck * turns).multiply(Q[2].setFromAxisAngle(ASIDE, lean * RIDES.neck)));
    face(head, Q[0].setFromAxisAngle(UP, turns).multiply(Q[2].setFromAxisAngle(ASIDE, -pitch)));
    if (staff.staff) {
      const turned = chest.getWorldQuaternion(Q[0]);
      held.position.set(...BEARS.staff).applyQuaternion(turned).add(at(chest, V[0]));
      held.quaternion.copy(turned).multiply(Q[1].setFromAxisAngle(AHEAD, BEARS.tilt));
    }
    const { feet, knees, elbows } = RIDES;
    const world = Q[3].setFromRotationMatrix(bars);
    for (const side of [0, 1] as const) {
      const k = side ? -1 : 1;
      const { thigh, shin, foot } = legs[side];
      bend(thigh, shin, foot, x.set(k * peg[0], peg[1] + feet.sole, peg[2] + feet.back), y.set(k * knees[0], knees[1], knees[2]));
      face(foot, Q[0].setFromAxisAngle(UP, k * feet.out).multiply(Q[2].setFromAxisAngle(ASIDE, feet.down)));
      const { upper, fore, hand } = arms[side];
      fingers.hold(side, HANDS.grip, 1);
      const turned = fingers.lie(side, x.set(-k, 0, 0.18).applyQuaternion(world), y.set(0, -Math.sin(RIDES.fingers), Math.cos(RIDES.fingers)).applyQuaternion(world), Q[4]);
      const goal = z.set(k * grip[0], grip[1], grip[2]).applyMatrix4(bars).sub(fingers.reach(side, H[3]).applyQuaternion(turned));
      bend(upper, fore, hand, goal, y.set(k * elbows[0], elbows[1], elbows[2]));
      face(hand, turned);
    }
    for (const leg of legs) leg.down = false;
    this.follow();
    this.bones.updateMatrixWorld(true);
  }

  /** Where an arm hangs on their back, from their feet. */
  back(target: THREE.Matrix4) {
    const { chest } = this.named;
    const turned = chest.getWorldQuaternion(Q[0]);
    const p = V[0].set(...BEARS.hangs).applyQuaternion(turned).add(at(chest, V[1]));
    // its muzzle over their left shoulder, its flat side against them
    turned.multiply(Q[1].setFromAxisAngle(AHEAD, -0.55 + Math.PI)).multiply(Q[2].setFromAxisAngle(ASIDE, Math.PI / 2)).multiply(Q[1].setFromAxisAngle(AHEAD, Math.PI / 2));
    return target.compose(p, turned, V[2].set(1, 1, 1));
  }

  /** Each foot on its own sand, as high and as steep as it is there; the knees do the rest. */
  private plant(under: Under, short: number, dt: number, crouch: number) {
    const { legs, named: { hips } } = this;
    const [hip, knee, ankle, ball, normal] = V;
    const e = 0.12;
    this.bones.updateMatrixWorld(true);
    let low = 0;
    for (const leg of legs) {
      const { thigh, shin, foot, toe, goal, turned, sole } = leg;
      at(thigh, hip);
      at(shin, knee);
      at(foot, ankle);
      at(toe, ball);
      const stands = 1 - THREE.MathUtils.smoothstep(ball.y - this.ball, ...LIFTED);
      // the foot turns about its ball, which is what stays in its place
      const [x, z] = [ball.x, ball.z * short];
      leg.down = ball.y - this.ball < (leg.down ? LEAVES : LIFTED[0]);
      sole.set(x, z, ball.x - ankle.x, ball.z - ankle.z);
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
    hips.position.y -= this.low + crouch * (1 - this.squat);
    this.bones.updateMatrixWorld(true);
    for (const { thigh, shin, foot, goal, turned } of legs) {
      reach(thigh, shin, foot, goal);
      foot.quaternion.copy(shin.getWorldQuaternion(Q[1]).invert().multiply(turned));
    }
  }

  /** Their left hand goes there, as they stand or walk. */
  private raise({ x, y, z }: Readonly<THREE.Vector3>, k: number) {
    const { upper, fore, hand } = this.arms[0];
    this.bones.updateMatrixWorld(true);
    reach(upper, fore, hand, V[5].set(x, y, z).lerp(at(hand, V[6]), 1 - k));
    this.fingers.hold(0, HANDS.open, k);
  }

  /** Their left hand goes there, and is held like that. */
  private scoop({ at: to, roll, curl, tip }: Held, k: number) {
    const [{ upper, fore, hand }] = this.arms;
    const { rest, long } = this.left;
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
    const { arm } = this.left;
    const reaches = 0.985 * (arm[0].length() + arm[1].length()) * (this.own ? HOLDS.longer : 1);
    const lacks = Math.max(0, a.distanceTo(goal) - reaches);
    if (this.own) {
      for (const [bone, i] of [[fore, 0], [hand, 1]] as const) bone.position.copy(arm[i]).multiplyScalar(1 + (HOLDS.longer - 1) * k);
      const by = V[0].subVectors(goal, a).setLength(lacks * k).applyQuaternion(upper.parent!.getWorldQuaternion(Q[0]).invert());
      upper.position.add(by);
      this.bones.updateMatrixWorld(true);
    } else if (lacks > 0) {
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
    this.fingers.hold(0, HANDS.dig, k);
    this.fingers.hold(0, HANDS.claw, k * curl * (1 - roll));
    this.fingers.hold(0, HANDS.bowl, k * roll);
  }

  /** What is in it, and how much of that runs out, 0..1; null: nothing, or something else leads it. */
  get handful() {
    const { takes, taking, taken, kneels, follows, holds } = this;
    if (!kneels || follows > 0.01 || taken < 1) return null;
    const { at: t } = takes[taking];
    const { smoothstep } = THREE.MathUtils;
    const [lifts, opens, stows] = [HOLD.lifts, HOLD.opens, HOLD.stows].map(([a, b]) => smoothstep(t, a, b));
    holds.full = HOLD.full * opens * (1 - stows);
    holds.spills = lifts * THREE.MathUtils.lerp(HOLD.fist, HOLD.open, opens) * (1 - stows);
    return holds.spills > 0 ? holds : null;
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

  /** Down on one knee, how far their head is from where their feet are, to their left, up, ahead of them, and how far down they are, 0..1. */
  bowed(target: THREE.Vector4) {
    const { x, y, z } = at(this.named.head, V[0]);
    return target.set(x, y, z, this.squat);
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
const WAIST = new THREE.Vector3(0, 0.9, 0);
const AHEAD = new THREE.Vector3(0, 0, 1);
const V = Array.from({ length: 7 }, () => new THREE.Vector3());
const Q = Array.from({ length: 6 }, () => new THREE.Quaternion());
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

/** Two bones that reach a point, the joint between them that way. */
function bend(upper: THREE.Bone, lower: THREE.Bone, end: THREE.Bone, goal: THREE.Vector3, way: THREE.Vector3) {
  const [from, joint, d, side, was] = V;
  const turn = (bone: THREE.Object3D, by: THREE.Quaternion) => {
    const parent = bone.parent!.getWorldQuaternion(Q[1]);
    bone.quaternion.premultiply(Q[2].copy(parent).invert().multiply(by).multiply(parent));
    bone.updateMatrixWorld(true);
  };
  at(upper, from);
  const [a, b] = [from.distanceTo(at(lower, joint)), joint.distanceTo(at(end, was))];
  d.subVectors(goal, from);
  const far = Math.min(d.length(), 0.997 * (a + b));
  d.normalize();
  const x = (a * a - b * b + far * far) / (2 * far);
  side.copy(way).addScaledVector(d, -way.dot(d)).normalize();
  const to = W.copy(from).addScaledVector(d, x).addScaledVector(side, Math.sqrt(Math.max(a * a - x * x, 0)));
  turn(upper, Q[0].setFromUnitVectors(joint.sub(from).normalize(), to.sub(from).normalize()));
  at(lower, joint);
  turn(lower, Q[0].setFromUnitVectors(at(end, was).sub(joint).normalize(), side.copy(from).addScaledVector(d, far).sub(joint).normalize()));
}
