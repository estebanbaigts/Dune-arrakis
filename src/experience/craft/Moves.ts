import * as THREE from 'three';
import type { Craft } from './Craft';
import { GAITS, mixGait, nearSand, type Gait } from './Gait';
import type { Step } from './Joints';
import { CRANK, FULL } from './Startup';

const { clamp, radToDeg, smoothstep } = THREE.MathUtils;

/** What a craft does, whoever flies it: radians, metres, seconds. */
export interface Doing {
  /** where it is in the score of its start-up */
  clock: number;
  /** 0..1: how much it cruises, how much it climbs */
  gait: readonly [number, number];
  legs: readonly number[];
  /** weights of the craft the wings carry, and which way they are asked to lean it, -1..1 */
  load: number;
  lift: number;
  /** radians per second, radians */
  spin: number;
  nose: number;
  thrust: number;
  /** 1 lying along the ground, 0 free */
  hold: number;
  stands: boolean;
  lands: boolean;
  /** how much higher than on its legs it is */
  over: number;
}

/** The attitude of beating wings. */
export const gaitOf = ([cruise, climb]: readonly [number, number]): Gait => mixGait(mixGait(GAITS.Hover, GAITS.Cruise, cruise), GAITS.Climb, climb);

/** From what a craft does to how each part of it moves: one's own, and those of the others. */
export class Moves {
  /** beats so far, and how many a second now */
  beats = 0;
  beating = 0;
  private readonly tail = { pitch: 0, yaw: 0 };
  private reaches = 0;
  private breath = 0;

  reset() {
    this.beats = this.beating = this.tail.pitch = this.tail.yaw = this.reaches = 0;
  }

  /** `stretch`: how much faster the beats go than they should; `still`: nothing of it can have changed. */
  step(dt: number, craft: Craft, d: Doing, steps: readonly Step[], stretch = 1, still = false) {
    const { startup, power } = craft;
    const t = d.clock;
    const g = gaitOf(d.gait);
    const ease = (quick: number) => 1 - Math.exp(-dt * quick);
    this.breath += dt;
    this.beating = t < CRANK ? 0 : t < FULL ? startup.rate(t) * stretch : power.rate(g.rate);
    this.beats += this.beating * dt;
    const wings = t < FULL ? startup.wings(t) : power.wings(nearSand(d.over, d.stands, d.lands));
    craft.beat = { at: this.beats, rate: this.beating, much: wings.beat };

    // ---- a tail that goes against the lean of the hull, or one that steers it
    const { tail } = this;
    const flown = power.beaten;
    tail.pitch += (flown * (g.tail - GAITS.Hover.tail + radToDeg(d.nose) * 0.35) - (1 - flown) * 1.6 * (d.load - 1) - tail.pitch) * ease(1.8);
    tail.yaw += (radToDeg(d.spin) * 0.42 - tail.yaw) * ease(1.8);

    // ---- its legs stretch towards the sand it comes down to
    const reaches = d.lands && !d.stands ? smoothstep(d.over, 1, 5) : 0;
    this.reaches += (reaches - this.reaches) * ease(4);

    craft.flow(dt, startup.lamps(t, power.flame).turbines, d.thrust);
    if (still) return;
    craft.pose({
      wings, beats: this.beats, load: clamp(d.load, -2, 6.5), lift: d.lift, legs: d.legs, reaches: this.reaches, steps, fan: craft.fan,
      tailPitch: (tail.pitch + 0.5 * flown * Math.sin(this.breath * 0.9)) * (1 - d.hold), tailYaw: tail.yaw * (1 - d.hold),
    }, startup.lamps(t, power.flame));
  }
}
