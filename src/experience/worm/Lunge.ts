import * as THREE from 'three';
import type { Way } from './Worm';

/** Metres: straight up out of its hole, then over how long it bends; how finely its way is followed, and how far it goes on behind the one it takes. */
const STRAIGHT = 100;
const BEND = 900;
const STEP = 10;
const PAST = 600;
/** How far from upright its mouth may end, radians: right over, or hardly more than level. */
const LEAN: readonly [number, number] = [1.6, 3];

const smooth = THREE.MathUtils.smoothstep;
const LEFT = new THREE.Vector3(1, 0, 0);

/**
 * The way it throws itself on someone: up, over, and down on them with its
 * mouth open. All of its body goes where its mouth has gone. Metres, along the
 * way itself, from the sand; ahead of the hole, and over it.
 */
export class Lunge implements Way {
  /** from the sand to the one it takes */
  long = 0;
  private lean = 2;
  private ahead = new Float32Array(1);
  private high = new Float32Array(1);

  /** Someone is that far from the hole, and that high over it. */
  aim(away: number, high: number) {
    let [a, b] = LEAN;
    for (let i = 0; i < 18; i++) {
      this.lean = (a + b) / 2;
      if (this.passes(away) > high) a = this.lean;
      else b = this.lean;
    }
    const n = Math.ceil((this.long + PAST) / STEP) + 2;
    if (this.ahead.length < n) [this.ahead, this.high] = [new Float32Array(n + 40), new Float32Array(n + 40)];
    let [x, y] = [0, 0];
    for (let i = 0; i < this.ahead.length; i++) {
      this.ahead[i] = x;
      this.high[i] = y;
      const a = this.turned((i + 0.5) * STEP);
      x += Math.sin(a) * STEP;
      y += Math.cos(a) * STEP;
    }
    return this;
  }

  /** How high it is when it gets there, for the lean it has now; `long` is how far it went. */
  private passes(away: number) {
    let [x, y, l] = [0, 0, 0];
    for (; x < away && l < 6000; l += STEP) {
      const a = this.turned(l + STEP / 2);
      const s = Math.sin(a);
      if (l > STRAIGHT + BEND && s < 0.02) return -Infinity;
      x += s * STEP;
      y += Math.cos(a) * STEP;
    }
    this.long = l;
    return y;
  }

  /** How far from upright it goes there, radians: nothing straight up, half a turn straight down. */
  turned(l: number) {
    return this.lean * smooth(l, STRAIGHT, STRAIGHT + BEND);
  }

  /** Where that is: ahead of the hole (z) and over it (y). */
  at(l: number, out: THREE.Vector3) {
    if (l <= 0) return out.set(0, l, 0);
    const i = Math.min(Math.floor(l / STEP), this.ahead.length - 2);
    const k = l / STEP - i;
    return out.set(0, THREE.MathUtils.lerp(this.high[i], this.high[i + 1], k), THREE.MathUtils.lerp(this.ahead[i], this.ahead[i + 1], k));
  }

  pose(l: number, at: THREE.Vector3, turn: THREE.Quaternion) {
    this.at(l, at);
    turn.setFromAxisAngle(LEFT, this.turned(l) - Math.PI / 2);
    return at.y;
  }
}
