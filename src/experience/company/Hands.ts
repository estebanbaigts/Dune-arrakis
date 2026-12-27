import * as THREE from 'three';

/**
 * Each hand of the three has its fifteen bones, and all three have the same hands: millimetres from the wrist as the model
 * rests, the left one (to its left, up, ahead). Thumb, then from the first finger to the little one: three joints and the tip.
 */
const JOINTS: readonly (readonly (readonly [number, number, number])[])[] = [
  [[1, -7, 51], [-23, -16, 76], [-37, -31, 113], [-43, -50, 137]],
  [[31, -43, 111], [35, -60, 135], [35, -78, 155], [31, -100, 176]],
  [[50, -57, 91], [59, -86, 116], [62, -109, 136], [62, -134, 154]],
  [[59, -66, 71], [70, -93, 89], [75, -117, 104], [78, -144, 118]],
  [[61, -77, 49], [68, -98, 59], [70, -115, 66], [73, -135, 75]],
];

type Three = readonly [number, number, number];
/** How a hand is held: for each finger how far its three joints bend, and how far it goes towards the thumb, degrees; for the thumb, where its three bones point: towards its own side, out of the palm, along the fingers. */
export interface Hold {
  fingers: readonly (readonly [number, number, number, number])[];
  thumb: readonly [Three, Three, Three];
}

export const HOLDS = {
  /** wide open: they fall */
  open: { fingers: [[-14, -8, -6, 5], [-16, -10, -6, 0], [-14, -10, -6, -4], [-10, -8, -6, -9]], thumb: [[0.72, 0.28, 0.63], [0.68, 0.24, 0.7], [0.55, 0.18, 0.8]] },
  /** around the handle of an arm: the thumb goes round the other way and lies over the fingers */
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

const DEG = Math.PI / 180;
const SIDES = ['L', 'R'] as const;
/** The bones of a finger, 0 the thumb, as Blender calls them. */
const name = (f: number, k: number, s: string) => `finger${f + 1}${k}${s}`;
const flip = (q: THREE.Quaternion) => q.set(q.x, -q.y, -q.z, q.w);

/** How a hand is made. */
export class Anatomy {
  /** the left one, from its wrist: joints and tips, metres; towards its thumb, out of its palm, along its fingers */
  readonly joints: THREE.Vector3[][];
  readonly s = new THREE.Vector3();
  readonly n = new THREE.Vector3();
  readonly f = new THREE.Vector3();

  constructor() {
    this.joints = JOINTS.map((finger) => finger.map(([x, y, z]) => new THREE.Vector3(x, y, z).multiplyScalar(1e-3)));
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

const ANATOMY = new Anatomy();

/** Both hands of somebody: how they are held. */
export class Hands {
  private readonly sides;
  /** from the last joint of each finger to its tip, the left one */
  private readonly tips: THREE.Vector3[];
  private readonly known = new Map<Hold, THREE.Quaternion[]>();

  constructor(bones: THREE.Object3D) {
    const bone = (n: string) => bones.getObjectByName(n)!;
    this.tips = ANATOMY.joints.map((finger) => finger[3].clone().sub(finger[2]));
    this.sides = SIDES.map((s) => ({
      fingers: [0, 1, 2, 3, 4].flatMap((f) => [1, 2, 3].map((k) => bone(name(f, k, s)))),
      hand: bone(`hand${s}`),
    }));
  }

  private turns(hold: Hold) {
    let turns = this.known.get(hold);
    if (!turns) this.known.set(hold, (turns = ANATOMY.turns(hold)));
    return turns;
  }

  /** The bones of its fingers. */
  get bones() {
    return this.sides.flatMap((side) => side.fingers);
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

  /** The middle of what it closes on, from their feet, metres. */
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
    const { s, f } = ANATOMY;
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
