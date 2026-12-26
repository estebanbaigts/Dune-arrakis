import * as THREE from 'three';
import type { Who } from '../../content/looks';
import { breathe } from '../core/gently';

/**
 * Blender's own body has three bones in each finger; its export keeps two for the four fingers together, and two for the thumb.
 * Here each hand gets its fifteen bones back, where they were: worked out from the same body, millimetres from the wrist as
 * the model rests, the left one (to its left, up, ahead). Thumb, then from the first finger to the little one: three joints and the tip.
 */
const JOINTS: Record<Who, readonly (readonly (readonly [number, number, number])[])[]> = {
  sentinel: [
    [[1, -7, 51], [-23, -16, 76], [-37, -31, 113], [-43, -50, 137]],
    [[31, -43, 111], [35, -60, 135], [35, -78, 155], [31, -100, 176]],
    [[50, -57, 91], [59, -86, 116], [62, -109, 136], [62, -134, 154]],
    [[59, -66, 71], [70, -93, 89], [75, -117, 104], [78, -144, 118]],
    [[61, -77, 49], [68, -98, 59], [70, -115, 66], [73, -135, 75]],
  ],
  bearer: [
    [[1, -9, 40], [-19, -17, 60], [-30, -32, 88], [-35, -49, 107]],
    [[26, -41, 86], [29, -56, 105], [29, -72, 120], [25, -91, 136]],
    [[41, -51, 69], [48, -75, 87], [50, -96, 103], [50, -118, 116]],
    [[48, -57, 53], [57, -81, 66], [60, -101, 76], [63, -123, 86]],
    [[49, -65, 35], [55, -83, 41], [57, -96, 46], [59, -114, 52]],
  ],
  elder: [
    [[1, -6, 44], [-20, -14, 66], [-32, -26, 98], [-38, -43, 119]],
    [[28, -37, 96], [31, -51, 118], [31, -67, 135], [27, -86, 153]],
    [[44, -48, 79], [52, -74, 100], [54, -95, 118], [54, -117, 134]],
    [[52, -57, 62], [61, -81, 77], [65, -101, 90], [68, -125, 102]],
    [[53, -66, 43], [59, -85, 51], [61, -99, 57], [63, -118, 65]],
  ],
};

/** The skin goes from one bone of a finger to the next over so much of the way, metres; at the knuckles, a little more. */
const FOLD = { joint: 0.009, knuckle: 0.015 } as const;
/** A point is of the finger it is nearest to, if the next one is that much farther, metres; the others are of the finger of those around them. So many times each point takes after its neighbours. */
const SURE = 0.004;
const EVEN = 3;
/** The arm turns with the hand along its way, not at the wrist alone: where its two bones are, shares of it. */
const ARM = [0.4, 0.74] as const;

type Three = readonly [number, number, number];
/** How a hand is held: for each finger how far its three joints bend, and how far it goes towards the thumb, degrees; for the thumb, where its three bones point: towards its own side, out of the palm, along the fingers. */
export interface Hold {
  fingers: readonly (readonly [number, number, number, number])[];
  thumb: readonly [Three, Three, Three];
}

export const HOLDS = {
  /** wide open: they fall */
  open: { fingers: [[-14, -8, -6, 5], [-16, -10, -6, 0], [-14, -10, -6, -4], [-10, -8, -6, -9]], thumb: [[0.72, 0.28, 0.63], [0.68, 0.24, 0.7], [0.55, 0.18, 0.8]] },
  /** a hand nobody thinks of: the little finger bends more than the first one, the thumb lies beside it */
  rest: { fingers: [[2, 12, 6, -1], [8, 18, 9, 0], [13, 23, 11, 2], [17, 25, 12, 5]], thumb: [[0.46, 0.5, 0.73], [0.24, 0.42, 0.88], [0.06, 0.42, 0.9]] },
  /** around a staff, a rope, the handle of a jar: the thumb goes round the other way and lies over the fingers */
  grip: { fingers: [[48, 66, 34, 0], [52, 68, 36, 0], [55, 68, 36, 1], [58, 66, 34, 3]], thumb: [[0.34, 0.74, 0.58], [-0.3, 0.86, 0.42], [-0.93, 0.3, 0.2]] },
  /** the fingers that go down into the sand, a little apart */
  dig: { fingers: [[-8, 2, 2, 7], [-10, 2, 2, 2], [-8, 3, 2, -4], [-6, 5, 2, -10]], thumb: [[0.5, 0.44, 0.75], [0.34, 0.4, 0.85], [0.2, 0.42, 0.88]] },
  /** closed on sand */
  claw: { fingers: [[34, 40, 20, 0], [38, 42, 22, 0], [40, 42, 22, 1], [42, 40, 20, 3]], thumb: [[0.3, 0.72, 0.62], [0, 0.72, 0.69], [-0.28, 0.6, 0.75]] },
  /** the handle of an arm: the first finger is on what makes it shoot */
  trigger: { fingers: [[30, 52, 22, 5], [54, 68, 36, 0], [57, 68, 36, 1], [60, 66, 34, 3]], thumb: [[0.4, 0.66, 0.64], [-0.1, 0.72, 0.69], [-0.5, 0.42, 0.76]] },
  /** under something too thick to close on: the fingers come up on the other side */
  cradle: { fingers: [[30, 58, 30, 1], [33, 60, 32, 0], [36, 60, 32, 0], [39, 58, 30, 2]], thumb: [[0.34, 0.7, 0.63], [0.12, 0.66, 0.74], [-0.12, 0.62, 0.77]] },
  /** a bowl: what is in it stays in it */
  bowl: { fingers: [[16, 24, 14, -2], [20, 26, 15, 0], [22, 27, 16, 2], [25, 28, 16, 6]], thumb: [[0.52, 0.52, 0.68], [0.2, 0.62, 0.76], [-0.02, 0.5, 0.87]] },
} as const satisfies Record<string, Hold>;

/** How much Blender closes a hand, and what it looks like then. */
const CLOSED: readonly (readonly [number, keyof typeof HOLDS])[] = [[0.12, 'open'], [0.42, 'rest'], [0.93, 'grip']];
/** Radians that the four fingers turn in Blender as they close altogether. */
const FULL = (62 * Math.PI) / 180;

const DEG = Math.PI / 180;
const SIDES = ['L', 'R'] as const;
const name = (f: number, k: number, s: string) => `finger${f}${k}${s}`;
const flip = (q: THREE.Quaternion) => q.set(q.x, -q.y, -q.z, q.w);

/** How the hands of one of the three are made. */
export class Anatomy {
  /** the left one, from its wrist: joints and tips, metres; towards its thumb, out of its palm, along its fingers */
  readonly joints: THREE.Vector3[][];
  readonly s = new THREE.Vector3();
  readonly n = new THREE.Vector3();
  readonly f = new THREE.Vector3();

  constructor(who: Who) {
    this.joints = JOINTS[who].map((finger) => finger.map(([x, y, z]) => new THREE.Vector3(x, y, z).multiplyScalar(1e-3)));
    const [thumb, , middle] = this.joints;
    this.f.copy(middle[0]).normalize();
    this.s.copy(thumb[0]).addScaledVector(this.f, -thumb[0].dot(this.f)).normalize();
    this.n.crossVectors(this.f, this.s);
  }

  /** The turn of each of its fifteen bones, from the one before, for a hand held like that. */
  turns({ fingers, thumb }: Hold): THREE.Quaternion[] {
    const { joints, s, n, f } = this;
    const all: THREE.Quaternion[] = [];
    const [way, to] = [new THREE.Vector3(), new THREE.Vector3()];
    let last = new THREE.Quaternion();
    for (let k = 0; k < 3; k++) {
      way.subVectors(joints[0][k + 1], joints[0][k]).normalize().applyQuaternion(last);
      const [a, b, c] = thumb[k];
      to.set(0, 0, 0).addScaledVector(s, a).addScaledVector(n, b).addScaledVector(f, c).normalize();
      const now = new THREE.Quaternion().setFromUnitVectors(way, to).multiply(last);
      all.push(last.clone().invert().multiply(now));
      last = now;
    }
    for (let i = 1; i < 5; i++) {
      const axis = way.subVectors(joints[i][2], joints[i][0]).cross(n).normalize();
      const [a, b, c, aside] = fingers[i - 1];
      all.push(new THREE.Quaternion().setFromAxisAngle(n, -aside * DEG).multiply(new THREE.Quaternion().setFromAxisAngle(axis, a * DEG)));
      for (const bend of [b, c]) all.push(new THREE.Quaternion().setFromAxisAngle(axis, bend * DEG));
    }
    return all;
  }
}

/** The bones of both hands and of both arms are added to those of the model; the skin of these sizes follows them. A hand at a time: the visit goes on. */
export async function finger(root: THREE.Object3D, { joints }: Anatomy, meshes: THREE.SkinnedMesh[]) {
  root.updateMatrixWorld(true);
  const skeletons = new Set(meshes.map((m) => m.skeleton));
  for (const s of SIDES) {
    const [fore, hand] = ['forearm', 'hand'].map((n) => root.getObjectByName(n + s)!);
    const add = (parent: THREE.Object3D, called: string, at: THREE.Vector3) => {
      const bone = new THREE.Bone();
      bone.name = called;
      bone.position.copy(at);
      parent.add(bone);
      bone.updateMatrixWorld(true);
      for (const { bones, boneInverses } of skeletons) {
        // at rest every bone leaves the skin where it is: what the others make of it, the packing of the model with it
        const rest = hand.matrixWorld.clone().multiply(boneInverses[bones.indexOf(hand as THREE.Bone)]);
        bones.push(bone);
        boneInverses.push(rest.premultiply(bone.matrixWorld.clone().invert()));
      }
      return bone;
    };
    const mirror = (v: THREE.Vector3) => (s === 'R' ? v.setX(-v.x) : v);
    ARM.forEach((k, i) => add(fore, `turn${i + 1}${s}`, hand.position.clone().multiplyScalar(k)));
    joints.forEach((finger, f) => {
      let parent = hand;
      for (let k = 0; k < 3; k++) parent = add(parent, name(f, k + 1, s), mirror(k ? finger[k].clone().sub(finger[k - 1]) : finger[0].clone()));
    });
  }
  // once: they may share more than their bones
  for (const { skeleton } of meshes) {
    skeleton.boneMatrices = new Float32Array(skeleton.bones.length * 16);
    skeleton.boneTexture?.dispose();
    skeleton.boneTexture = null;
  }
  for (const mesh of meshes)
    for (const s of SIDES) {
      weigh(root, joints, mesh, s);
      await breathe();
    }
}

/** Which bone carries each point of a hand and of its arm, and how much. */
function weigh(root: THREE.Object3D, joints: THREE.Vector3[][], mesh: THREE.SkinnedMesh, s: 'L' | 'R') {
  const { geometry, skeleton } = mesh;
  const [P, J, W] = ['position', 'skinIndex', 'skinWeight'].map((n) => geometry.getAttribute(n) as THREE.BufferAttribute);
  const index = geometry.getIndex()!;
  const of = new Map(skeleton.bones.map((b, i) => [b.name, i]));
  const mine = new Set([`hand${s}`, `fingers1${s}`, `fingers2${s}`, `thumb1${s}`, `thumb2${s}`].map((n) => of.get(n)!));
  const [foreAt, handAt] = [of.get(`forearm${s}`)!, of.get(`hand${s}`)!];
  // the bones a point may follow: the hand, then those of each finger, then the arm and its two others
  const bones = [handAt, ...joints.flatMap((_, f) => [1, 2, 3].map((k) => of.get(name(f, k, s))!)), foreAt, of.get(`turn1${s}`)!, of.get(`turn2${s}`)!];
  const N = bones.length;
  const wrist = new THREE.Vector3().setFromMatrixPosition(root.getObjectByName(`hand${s}`)!.matrixWorld);
  const elbow = new THREE.Vector3().setFromMatrixPosition(root.getObjectByName(`forearm${s}`)!.matrixWorld).sub(wrist);
  const lines = joints.map((finger) => finger.map((p) => (s === 'R' ? p.clone().setX(-p.x) : p)));

  // points at the same place are one: the pictures cut the skin along its seams
  const spot = new Map<string, number>();
  const one = new Int32Array(P.count).fill(-1);
  const at: THREE.Vector3[] = [];
  const hands: number[] = [];
  const v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    let [h, a] = [0, 0];
    for (let k = 0; k < 4; k++) {
      const j = J.getComponent(i, k);
      if (mine.has(j)) h += W.getComponent(i, k);
      else if (j === foreAt) a += W.getComponent(i, k);
    }
    if (h + a < 0.02) continue;
    const key = `${P.getX(i)},${P.getY(i)},${P.getZ(i)}`;
    let n = spot.get(key);
    if (n === undefined) {
      spot.set(key, (n = at.length));
      mesh.applyBoneTransform(i, v.fromBufferAttribute(P, i)).applyMatrix4(mesh.matrixWorld);
      at.push(v.clone().sub(wrist));
      hands.push(h / (h + a));
    }
    one[i] = n;
  }
  const near: Set<number>[] = at.map(() => new Set());
  for (let i = 0; i < index.count; i += 3) {
    const t = [0, 1, 2].map((k) => one[index.getX(i + k)]);
    for (const a of t) for (const b of t) if (a >= 0 && b >= 0 && a !== b) near[a].add(b);
  }

  // whose finger it is: 5, nobody's
  const [ab, ap] = [new THREE.Vector3(), new THREE.Vector3()];
  const along = (p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3) => {
    ab.subVectors(b, a);
    const t = ap.subVectors(p, a).dot(ab) / ab.lengthSq();
    return [t * ab.length(), ap.addScaledVector(ab, -Math.min(Math.max(t, 0), 1)).length()] as const;
  };
  const far = lines.map(() => new Float32Array(at.length));
  const whose = new Int8Array(at.length).fill(-1);
  at.forEach((p, i) => {
    if (hands[i] < 0.5) return void (whose[i] = 5);
    const d = lines.map((line, f) => (far[f][i] = Math.min(...[0, 1, 2].map((k) => along(p, line[k], line[k + 1])[1]))));
    const order = [0, 1, 2, 3, 4].sort((a, b) => d[a] - d[b]);
    if (d[order[1]] - d[order[0]] > SURE) whose[i] = order[0];
  });
  for (let left = 40; left && whose.includes(-1); left--) {
    const was = whose.slice();
    was.forEach((w, i) => {
      if (w >= 0) return;
      const votes = [0, 0, 0, 0, 0];
      for (const j of near[i]) if (was[j] >= 0 && was[j] < 5) votes[was[j]]++;
      const most = Math.max(...votes);
      if (most) whose[i] = votes.indexOf(most);
    });
  }

  const { smoothstep } = THREE.MathUtils;
  let shares = at.map((p, i) => {
    const w = new Float32Array(N);
    const h = hands[i];
    // along the arm, from the elbow to the wrist
    const t = 1 - p.dot(elbow) / elbow.lengthSq();
    const [b, c] = ARM;
    const arm = [1 - smoothstep(t, 0.12, b), 0, 0, 0];
    arm[1] = t < b ? 1 - arm[0] : 1 - smoothstep(t, b, c);
    arm[2] = t < b ? 0 : t < c ? 1 - arm[1] : 1 - smoothstep(t, c, 1);
    arm[3] = 1 - arm[0] - arm[1] - arm[2];
    [w[N - 3], w[N - 2], w[N - 1], w[0]] = [arm[0] * (1 - h), arm[1] * (1 - h), arm[2] * (1 - h), arm[3] * (1 - h)];
    const f = whose[i];
    if (f < 0 || f > 4) return void (w[0] += h), w;
    const line = lines[f];
    const share = [0, 1, 2].map((k) => {
      const wide = k ? FOLD.joint : FOLD.knuckle;
      // how far past that joint, along the middle of the two bones that meet there
      ab.subVectors(line[k + 1], line[k]).normalize();
      if (k) ab.add(ap.subVectors(line[k], line[k - 1]).normalize()).normalize();
      return smoothstep(ap.subVectors(p, line[k]).dot(ab), -wide, wide);
    });
    let left = h;
    for (let k = 0; k < 3; k++) {
      const next = left * share[k];
      w[k ? 3 * f + k : 0] += left - next;
      left = next;
    }
    w[3 * f + 3] += left;
    return w;
  });
  for (let n = 0; n < EVEN; n++)
    shares = shares.map((w, i) => {
      if (hands[i] < 0.5) return w;
      const sum = w.slice();
      let many = 1;
      for (const j of near[i]) {
        many += 0.5;
        for (let b = 0; b < N; b++) sum[b] += 0.5 * shares[j][b];
      }
      return sum.map((x) => x / many);
    });

  for (let i = 0; i < P.count; i++) {
    const n = one[i];
    if (n < 0) continue;
    let took = 0;
    const all: [number, number][] = [];
    for (let k = 0; k < 4; k++) {
      const [j, w] = [J.getComponent(i, k), W.getComponent(i, k)];
      if (mine.has(j) || j === foreAt) took += w;
      else if (w > 0) all.push([j, w]);
    }
    shares[n].forEach((w, b) => w > 1e-3 && all.push([bones[b], took * w]));
    all.sort((a, b) => b[1] - a[1]).length = Math.min(all.length, 4);
    // they are kept in 255 parts, and none may be missing: one would be worth four millimetres
    const sum = all.reduce((x, [, w]) => x + w, 0);
    const parts = all.map(([, w]) => Math.round((255 * w) / sum));
    parts[0] += 255 - parts.reduce((x, w) => x + w, 0);
    for (let k = 0; k < 4; k++) {
      J.setComponent(i, k, all[k]?.[0] ?? 0);
      W.setComponent(i, k, (parts[k] ?? 0) / 255);
    }
  }
  J.needsUpdate = W.needsUpdate = true;
}

/** Both hands of somebody: how they are held. */
export class Hands {
  private readonly sides;
  /** from the last joint of each finger to its tip, the left one */
  private readonly tips: THREE.Vector3[];
  private readonly known = new Map<Hold, THREE.Quaternion[]>();

  constructor(bones: THREE.Object3D, private readonly anatomy: Anatomy) {
    const bone = (n: string) => bones.getObjectByName(n)!;
    this.tips = anatomy.joints.map((finger) => finger[3].clone().sub(finger[2]));
    this.sides = SIDES.map((s) => ({
      fingers: [0, 1, 2, 3, 4].flatMap((f) => [1, 2, 3].map((k) => bone(name(f, k, s)))),
      closes: bone(`fingers1${s}`),
      hand: bone(`hand${s}`),
      turns: [bone(`turn1${s}`), bone(`turn2${s}`)],
      along: bone(`hand${s}`).position.clone().normalize(),
    }));
  }

  private turns(hold: Hold) {
    let turns = this.known.get(hold);
    if (!turns) this.known.set(hold, (turns = this.anatomy.turns(hold)));
    return turns;
  }

  /** As closed as Blender wants it; then so much of what it holds. */
  close(side: 0 | 1) {
    const much = (2 * Math.acos(Math.min(1, Math.abs(this.sides[side].closes.quaternion.w)))) / FULL;
    let i = 1;
    while (i < CLOSED.length - 1 && much > CLOSED[i][0]) i++;
    const [[a, from], [b, to]] = [CLOSED[i - 1], CLOSED[i]];
    this.hold(side, HOLDS[from], 1);
    this.hold(side, HOLDS[to], THREE.MathUtils.smoothstep(much, a, b));
  }

  /** From how it is held to that, 0..1. */
  hold(side: 0 | 1, hold: Hold, k: number) {
    if (k <= 0) return;
    const { fingers } = this.sides[side];
    this.turns(hold).forEach((turn, i) => {
      q.copy(turn);
      if (side) flip(q);
      if (k < 1) fingers[i].quaternion.slerp(q, k);
      else fingers[i].quaternion.copy(q);
    });
  }

  /** The middle of what it closes on, from their feet, metres: the one Blender puts there what they carry. */
  hollow(side: 0 | 1, target: THREE.Vector3) {
    const { hand, fingers } = this.sides[side];
    hand.updateWorldMatrix(true, true);
    target.set(0, 0, 0);
    for (let f = 1; f < 4; f++)
      for (let k = 0; k < 3; k++) {
        const bone = fingers[3 * f + k];
        target.add(v.setFromMatrixPosition(bone.matrixWorld));
        // the next joint, or the tip
        const next = v.copy(k < 2 ? fingers[3 * f + k + 1].position : this.tips[f]);
        if (k === 2 && side) next.x *= -1;
        target.add(next.applyMatrix4(bone.matrixWorld));
      }
    return target.multiplyScalar(1 / 18);
  }

  /** How a hand must be turned for its thumb to be there, and its fingers to go on that way, whatever they do. */
  lie(side: 0 | 1, thumb: THREE.Vector3, along: THREE.Vector3, target: THREE.Quaternion) {
    const { s, f } = this.anatomy;
    const [a, b] = [v.copy(s), w.copy(f)];
    if (side) for (const p of [a, b]) p.x *= -1;
    frame(a, b, target).invert();
    return target.premultiply(frame(thumb, along, q));
  }

  /** From the wrist to the hollow of that hand, as its fingers are now, in the axes of the hand. */
  reach(side: 0 | 1, target: THREE.Vector3) {
    this.hollow(side, target);
    return this.sides[side].hand.worldToLocal(target);
  }

  /** The arms turn with their hands: once these are where they belong. */
  follow() {
    for (const { hand, turns, along } of this.sides) {
      // the part of its turn that goes around the arm
      const { x, y, z, w } = hand.quaternion;
      const d = x * along.x + y * along.y + z * along.z;
      let turn = 2 * Math.atan2(d, w);
      if (turn > Math.PI) turn -= 2 * Math.PI;
      else if (turn < -Math.PI) turn += 2 * Math.PI;
      turns.forEach((bone, i) => bone.quaternion.setFromAxisAngle(along, ARM[i] * turn));
    }
  }
}

const q = new THREE.Quaternion();
const v = new THREE.Vector3();
const w = new THREE.Vector3();
const [X, Y, Z, M] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Matrix4()];
/** Turned so that z goes along, and x nearly to the thumb. */
function frame(thumb: THREE.Vector3, along: THREE.Vector3, target: THREE.Quaternion) {
  Z.copy(along).normalize();
  Y.crossVectors(Z, thumb).normalize();
  X.crossVectors(Y, Z);
  return target.setFromRotationMatrix(M.makeBasis(X, Y, Z));
}
