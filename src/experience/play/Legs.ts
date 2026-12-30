import * as THREE from 'three';
import type { Info } from '../craft/Make';
import type { Step } from '../craft/Joints';
import type { Land } from '../world/Land';
import { SUNK } from './stance';

/** A leg finds sand this far under where it stands, or this far above it, metres; its foot holds that far aside. */
const FAR = { down: 0.5, up: 1.1, aside: 0.8 } as const;
/** How far over the sand a foot begins to turn towards it, metres. */
const SEES = 1.5;
/** how quickly a foot that hangs goes where it is wanted; turns to its slope, and forgets it, per second */
const QUICK = { move: 7, lay: 9, loose: 5 } as const;
/** How far it looks for the slope it lies on, metres; the steepest, against what is up for the craft. */
const SLOPE = { over: 0.9, most: 0.62 } as const;

const { clamp, smoothstep } = THREE.MathUtils;
const UP = new THREE.Vector3(0, 1, 0);

/** On its feet, about to be, or in the air. */
export type Footing = 'stand' | 'land' | 'fly';

interface Foot {
  side: 0 | 1;
  /** under its sole when it stands as Blender has it, axes of the craft; its hip */
  home: THREE.Vector3;
  hip: THREE.Vector3;
  /** in the sand, at this place */
  stands: boolean;
  at: THREE.Vector3;
  /** how far below its home the foot is, axes of the craft, metres */
  low: number;
  step: Step;
}

/**
 * Two legs that each find their own ground. In the air they hang; the first foot that meets the sand stays there while
 * the hull still comes down, moves or leans above it: the leg folds or stretches to follow. When the hull leaves, each
 * foot holds on until its leg is too short.
 */
export class Legs {
  readonly steps: Step[];
  /** how many feet stand on the sand */
  standing = 0;
  private readonly feet: Foot[];
  /** the longest a leg gets, from the hip to under the sole, metres */
  private readonly most: number;
  private readonly back = new THREE.Quaternion();
  private readonly n = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private readonly w = new THREE.Vector3();

  constructor({ marks, leg }: Info, private readonly land: Land) {
    this.feet = ([0, 1] as const).map((side) => {
      const mirror = side ? -1 : 1;
      return {
        side, stands: false, at: new THREE.Vector3(), low: 0,
        home: new THREE.Vector3(...marks[side ? 'sole_R' : 'sole_L']),
        hip: new THREE.Vector3(mirror * leg.hip[0], leg.hip[1], leg.hip[2]),
        step: { at: new THREE.Vector3(...marks[side ? 'sole_R' : 'sole_L']), up: UP.clone(), k: 0 },
      };
    });
    this.most = leg.thigh + leg.shin + leg.sole - 0.03;
    this.steps = this.feet.map((f) => f.step);
  }

  /** How far a point of the craft is over the place a sole would have in the sand, metres. */
  private over(p: THREE.Vector3, place: THREE.Vector3, turn: THREE.Quaternion) {
    const w = this.w.copy(p).applyQuaternion(turn).add(place);
    return w.y - this.land.height(w.x, w.z, place.y) + SUNK;
  }

  /** Puts the two feet on the sand at once, under a hull that stands at `place`. */
  plant(place: THREE.Vector3, turn: THREE.Quaternion) {
    for (const f of this.feet) f.stands = false;
    this.move(0, place, turn, [0, 0], 'stand');
  }

  /** The craft is at `place`, turned by `turn`; `folded`: 0 its legs are out .. 1 they are away, the left one and the right one. */
  move(dt: number, place: THREE.Vector3, turn: THREE.Quaternion, folded: readonly number[], footing: Footing) {
    this.back.copy(turn).invert();
    const upright = Math.max(1 - 2 * (turn.x * turn.x + turn.z * turn.z), 0.3);
    const ease = (quick: number) => (dt > 0 ? 1 - Math.exp(-quick * dt) : 1);
    this.standing = 0;
    for (const f of this.feet) {
      const { home, hip, step, at } = f;
      const away = folded[f.side];
      const p = this.v;

      // ---- a foot in the sand stays there; it lets go when its leg cannot follow
      if (f.stands) {
        p.copy(at).sub(place).applyQuaternion(this.back);
        const aside = Math.hypot(p.x - home.x, p.z - home.z);
        if (away > 0 || p.y > home.y + FAR.up || (footing === 'fly' && p.distanceTo(hip) > this.most)) f.stands = false;
        else if (aside > FAR.aside || p.distanceTo(hip) > this.most) {
          // pulled too far, it drags through the sand
          this.w.set(home.x, p.y, home.z);
          p.lerp(this.w, aside > FAR.aside ? 1 - FAR.aside / aside : ease(QUICK.move));
          this.w.copy(p).applyQuaternion(turn).add(place);
          at.set(this.w.x, this.land.height(this.w.x, this.w.z, place.y) - SUNK, this.w.z);
          p.copy(at).sub(place).applyQuaternion(this.back);
        }
        f.low = home.y - p.y;
      }
      // ---- a free foot hangs, or looks for the sand
      const deep = f.stands || away > 0 ? 0 : this.over(home, place, turn) / upright;
      if (!f.stands) {
        const goal = clamp(footing === 'stand' ? deep : footing === 'land' ? deep + 0.02 : Math.min(deep, 0), -FAR.up, FAR.down);
        f.low += (goal - f.low) * ease(QUICK.move);
        // the sand stops it
        if (away === 0 && f.low >= deep) f.low = deep;
        p.set(home.x, home.y - Math.max(f.low, -FAR.up), home.z);
        if (away === 0 && footing !== 'fly' && (footing === 'stand' ? deep <= FAR.down : f.low >= deep - 0.01)) {
          f.stands = true;
          at.copy(p).applyQuaternion(turn).add(place);
          at.y = this.land.height(at.x, at.z, place.y) - SUNK;
        }
      }
      if (f.stands) this.standing++;
      step.at.copy(p);

      // ---- it turns to its slope a little before it is there
      const near = away > 0 ? 0 : f.stands ? 1 : footing === 'fly' ? (deep < 0 ? 1 : 0) : 1 - smoothstep(deep, FAR.down, SEES);
      this.w.copy(p).applyQuaternion(turn).add(place);
      const n = near > 0 ? this.land.normal(this.w.x, this.w.z, this.n, SLOPE.over, place.y).applyQuaternion(this.back) : this.n.copy(UP);
      const leans = n.angleTo(UP);
      if (leans > SLOPE.most) n.lerp(UP, 1 - SLOPE.most / leans).normalize();
      step.up.lerp(n, ease(near > 0 ? QUICK.lay : QUICK.loose)).normalize();
      step.k += (near - step.k) * ease(near > step.k ? QUICK.lay : QUICK.loose);
      if (away > 0) step.k *= 1 - smoothstep(away, 0, 0.35);
      if (step.k < 1e-3) step.k = 0;
    }
  }
}
