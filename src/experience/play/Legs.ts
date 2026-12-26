import * as THREE from 'three';
import { PAIRS, LEGS_AT, LEG_BONES, type Rig } from '../craft/Rig';
import { Reach, type Step } from '../craft/Reach';
import type { Land } from '../world/Land';
import { SUNK } from './stance';

/** Off the ground the feet hang this much lower; standing, a leg finds sand this far under it, or this far above it, metres. */
const HANG = 0.34;
const FAR = { down: 1.15, up: 0.95, aside: 0.75 };
/** A foot that flies low stays this far over the sand, metres. */
const CLEAR = 0.15;
/** A foot in the sand holds against a leg that pulls it aside by less than this, metres. */
const SLIDE = 0.2;
/** how quickly a free foot goes where it is wanted; lies down on the slope, and forgets it, per second */
const QUICK = { move: 6.5, lay: 12, loose: 6 };
/** When the hull leaves, a leg that was already stretched still gives this much, metres. */
const GIVE = 0.12;
/** the most a foot tips, toes up or down, and lies on its side, radians */
const LEAN = { tip: 0.55, side: 0.3 };

const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);

/** Goes to `to` and stops there, without a jolt: where it is then, and how fast it goes. */
function follow(x: number, speed: number, to: number, firm: number, dt: number): [x: number, speed: number] {
  const [gap, e] = [x - to, Math.exp(-firm * dt)];
  const d = speed + firm * gap;
  return [to + (gap + d * dt) * e, (speed - d * firm * dt) * e];
}

/** On its feet, about to be, or in the air. */
export type Footing = 'stand' | 'land' | 'fly';

interface Foot {
  reach: Reach;
  /** 1 a left leg, -1 a right one */
  side: 1 | -1;
  pair: number;
  /** in the sand, at this place */
  stands: boolean;
  at: THREE.Vector3;
  /** how far the foot is from where it was modelled, and how fast it goes, axes of the craft (left side), metres */
  off: THREE.Vector3;
  speed: THREE.Vector3;
  /** how it lies, radians, and how fast that changes: toes up, on its side */
  tip: number;
  lie: number;
  tipping: number;
  lying: number;
  /** how far its leg was stretched when the hull left */
  stretch: number;
  step: Step;
}

/**
 * Six legs that each find their own ground. In the air the feet hang; the first
 * that meets the sand stays there while the hull still comes down, moves or
 * leans above it; the leg folds or stretches to follow. When the hull leaves,
 * each foot holds on until its leg is too short.
 */
export class Legs {
  readonly steps: Step[];
  /** how many feet stand on the sand */
  standing = 0;
  private readonly feet: Foot[];
  /** the joint at the ball of a foot is this far over the sand its sole lies in, metres */
  private readonly thick: number;
  private readonly back = new THREE.Quaternion();
  private readonly n = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private readonly to = new THREE.Vector3();

  constructor(rig: Rig, private readonly land: Land) {
    const reaches = PAIRS.map((p, i) => new Reach(rig.file.legs[p], rig.heads[LEGS_AT + LEG_BONES * i]));
    this.feet = ([1, -1] as const).flatMap((side) =>
      reaches.map((reach, pair) => ({
        reach, side, pair, stands: false, at: new THREE.Vector3(), off: new THREE.Vector3(), speed: new THREE.Vector3(), tip: 0, lie: 0, tipping: 0, lying: 0, stretch: 0,
        step: { hip: 0, thigh: 0, shin: 0, foot: 0 },
      })),
    );
    this.thick = rig.file.legs.fore.joints[4][1] - rig.file.ground - SUNK;
    this.steps = this.feet.map((f) => f.step);
  }

  /** From the axes of a leg to the desert. */
  private out(f: Foot, x: number, y: number, z: number, place: THREE.Vector3, turn: THREE.Quaternion) {
    return this.v.set(f.side * x, y, z).applyQuaternion(turn).add(place);
  }

  /** How far the ball of the foot, `off` from where it was modelled, is over the place it would have in the sand. */
  private over(f: Foot, off: { x: number; y: number; z: number }, place: THREE.Vector3, turn: THREE.Quaternion) {
    const [x, y, z] = f.reach.ball;
    const w = this.out(f, x + off.x, y + off.y, z + off.z, place, turn);
    return w.y - this.land.height(w.x, w.z, place.y) - this.thick;
  }

  /** How far down the leg must go to find the sand, metres. */
  private depth(f: Foot, place: THREE.Vector3, turn: THREE.Quaternion, upright: number) {
    let y = 0;
    for (let i = 0; i < 3; i++) y -= this.over(f, { x: 0, y, z: 0 }, place, turn) / upright;
    return -y;
  }

  /** Puts the six feet on the sand at once, under a hull that stands at `place`. */
  plant(place: THREE.Vector3, turn: THREE.Quaternion) {
    for (const f of this.feet) {
      f.stands = false;
      f.speed.set(0, 0, 0);
      f.off.set(0, 0, 0);
    }
    this.move(0, place, turn, [0, 0, 0], 'stand');
  }

  /** The craft is at `place`, turned by `turn`; `folded`: 0 its legs are out .. 1 they are away, pair after pair. */
  move(dt: number, place: THREE.Vector3, turn: THREE.Quaternion, folded: readonly number[], footing: Footing) {
    this.back.copy(turn).invert();
    const upright = Math.max(1 - 2 * (turn.x * turn.x + turn.z * turn.z), 0.3);
    this.standing = 0;
    for (const f of this.feet) {
      const away = folded[f.pair];
      const { ball } = f.reach;
      const { off, speed } = f;
      const deep = away > 0 ? 9 : this.depth(f, place, turn, upright);
      const was = this.to.copy(off);

      // ---- a foot in the sand stays there; it lets go when its leg cannot follow
      if (f.stands) {
        const t = this.v.copy(f.at).sub(place).applyQuaternion(this.back);
        off.set(f.side * t.x - ball[0], t.y - ball[1], t.z - ball[2]);
        if (footing !== 'fly') f.stretch = -off.y;
        const low = footing === 'fly' ? Math.max(HANG, f.stretch + GIVE) : FAR.down + 0.05;
        if (away > 0 || -off.y > low || off.y > FAR.up + 0.05 || Math.hypot(off.x, off.z) > FAR.aside) {
          f.stands = false;
          off.copy(was);
        } else if (dt > 0) speed.copy(off).sub(was).divideScalar(dt).clampLength(0, 3);
      }
      // ---- a free foot hangs, or looks for the sand
      if (!f.stands) {
        const aim = footing === 'stand' ? -Math.min(deep + 0.06, FAR.down) : footing === 'land' ? -Math.min(deep + 0.06, HANG) : -Math.min(deep - CLEAR, HANG);
        const y = clamp(aim, -FAR.down, FAR.up);
        if (dt === 0) off.set(0, y, 0);
        else for (const [k, goal] of [['x', 0], ['y', y], ['z', 0]] as const) [off[k], speed[k]] = follow(off[k], speed[k], goal, QUICK.move, dt);
        const over = away > 0 ? 9 : this.over(f, off, place, turn);
        if (over <= 0) {
          // the sand stops it
          off.y = Math.min(off.y - over / upright, FAR.up);
          if (footing !== 'fly') {
            f.stands = true;
            f.at.copy(this.out(f, ball[0] + off.x, ball[1] + off.y, ball[2] + off.z, place, turn));
          }
        }
      }

      // ---- the foot lies down on the slope, a little before it touches it
      const near = f.stands ? 1 : footing === 'fly' || away > 0 ? 0 : 1 - THREE.MathUtils.smoothstep(deep + off.y, 0.1, 1.2);
      let [tip, lie] = [0, 0];
      const w = this.out(f, ball[0] + off.x, ball[1] + off.y, ball[2] + off.z, place, turn);
      if (near > 0) {
        const n = this.land.normal(w.x, w.z, this.n, 0.7, place.y).applyQuaternion(this.back);
        [tip, lie] = f.reach.lay([f.side * n.x, n.y, n.z]);
      }
      tip = near * clamp(tip, -LEAN.tip, LEAN.tip);
      lie = near * clamp(lie, -LEAN.side, LEAN.side);
      if (dt > 0) {
        const firm = near > 0 ? QUICK.lay : QUICK.loose;
        [f.tip, f.tipping] = follow(f.tip, f.tipping, tip, firm, dt);
        [f.lie, f.lying] = follow(f.lie, f.lying, lie, firm, dt);
      } else [f.tip, f.lie, f.tipping, f.lying] = [tip, lie, 0, 0];

      // ---- the joints; what the hip takes aside goes back to the height of the sand it is on
      let y = ball[1] + off.y;
      let got = f.reach.to([ball[0] + off.x, y, ball[2] + off.z], f.tip, f.lie);
      if (f.stands) {
        for (let i = 0; i < 2; i++) {
          y -= this.over(f, { x: got.ball[0] - ball[0], y: got.ball[1] - ball[1], z: got.ball[2] - ball[2] }, place, turn) / upright;
          got = f.reach.to([ball[0] + off.x, y, ball[2] + off.z], f.tip, f.lie);
        }
        // pulled aside, where the leg does not go: the foot slides in the sand, or comes out of it
        const slid = Math.hypot(got.ball[0] - ball[0] - off.x, got.ball[2] - ball[2] - off.z);
        if (slid > SLIDE) {
          if (footing === 'fly') f.stands = false;
          else f.at.lerp(this.out(f, got.ball[0], got.ball[1], got.ball[2], place, turn), 1 - SLIDE / slid);
        }
        if (f.stands) this.standing++;
      }
      const out = 1 - THREE.MathUtils.smoothstep(away, 0, 0.32);
      f.step.hip = got.step.hip * out;
      f.step.thigh = got.step.thigh * out;
      f.step.shin = got.step.shin * out;
      f.step.foot = got.step.foot * out;
    }
  }
}
