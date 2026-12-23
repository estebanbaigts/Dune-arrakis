import { mixBlade, step, type Wings } from './Gait';
import type { Blades, Gait } from './Rig';
import { swell } from './Startup';

// What carries the craft: its wings, which beat while the jets are cold, or its
// jets, once the wings are locked, spread and still. From one to the other,
// second by second; the sounds were made from the same numbers
// (production/blender/scripts/make_flight_sound.py).

/** Seconds after the order at which the bolt of each pair of wings slams home, or lets it go. */
const HOME = [0.47, 0.56, 0.65] as const;
const FREE = [0, 0.07, 0.14] as const;
/** the wings lose their beat in that time; they find it again between these two moments */
const SLOW = 0.46;
const AGAIN = [0.08, 0.92] as const;
/** the igniters start this long after the order: three sparks, a jet, then the other */
export const IGNITION = 0.42;
const SPARK = [0.04, 0.16, 0.28] as const;
const JET = [0.34, 0.64] as const;
/** light of a jet that is only kept alive */
const IDLE = 0.34;

const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);

export class Power {
  /** on its jets, or about to be */
  jets = false;
  /** seconds since the order */
  since = 9;
  /** light of the two flames, left and right, 0..1 */
  flame: [number, number] = [0, 0];
  onOrder: ((jets: boolean) => void) | null = null;
  onIgnite: (() => void) | null = null;

  constructor(private readonly wings: Wings) {}

  /** Nothing is on its way from one to the other: it may be asked to change. */
  get settled() {
    return this.since > (this.jets ? IGNITION + JET[1] : AGAIN[1]);
  }

  /** 0 the wings carry nothing .. 1 they carry everything. */
  get beaten() {
    return this.jets ? 1 - step(this.since, 0, SLOW) : step(this.since, ...AGAIN);
  }

  /** How much of the two jets burns, 0..1. */
  get lit() {
    if (!this.jets) return 0;
    const [a, b] = JET.map((at) => 1 - Math.exp(-Math.max(this.since - IGNITION - at, 0) / 0.12));
    return (a + b) / 2;
  }

  order(jets: boolean) {
    if (this.jets === jets) return;
    this.jets = jets;
    this.since = 0;
    this.onOrder?.(jets);
  }

  /** On its wings, as if it had never done anything else. */
  reset() {
    this.jets = false;
    this.since = 9;
    this.flame = [0, 0];
  }

  /** `thrust`: 0..1, what is asked from the jets. */
  step(dt: number, thrust: number) {
    const before = this.since;
    this.since += dt;
    const t = this.since - IGNITION;
    if (this.jets && before < IGNITION && t >= 0) this.onIgnite?.();
    this.flame = this.flame.map((now, i) => {
      if (!this.jets) return now < 0.003 ? 0 : now * Math.exp(-dt / 0.1);
      const k = t - JET[i];
      if (k < 0) return SPARK.reduce((most, s) => (t >= s ? Math.max(most, 0.22 * Math.exp(-(t - s) / 0.04)) : most), 0);
      const breath = 0.018 * (Math.sin(61 * t + 2 * i) + Math.sin(97 * t + 1.3)); // the flame breathes; the craft does not
      return clamp((1 - Math.exp(-k / 0.035)) * (IDLE + (1 - IDLE) * thrust + 0.6 * Math.exp(-k / 0.22)) + breath);
    }) as [number, number];
  }

  /** Beats per second, when `full` is what the flight asks for. */
  rate(full: number) {
    return full * this.beaten;
  }

  /** 0 this pair beats .. 1 it is locked. */
  private held(i: number) {
    return this.jets ? swell(this.since, 0.04, HOME[i]) : 1 - swell(this.since, FREE[i], FREE[i] + 0.44);
  }

  /** The wings of one side after `beats`; `load` and `lift`: see Wings.locked. */
  blades(gait: Gait, beats: number, load: number, lift: number): Blades {
    if (!this.jets && this.since > 1) return this.wings.beat(gait, beats, 1);
    const locked = this.wings.locked(load, lift);
    if (this.jets && this.since > 1.2) return locked;
    const free = this.wings.beat(gait, beats, this.beaten ** 1.5);
    return free.map((b, i) => {
      const k = this.held(i);
      const blade = mixBlade(b, locked[i], k);
      if (this.jets) {
        const s = this.since - HOME[i];
        blade.bend += 2.6 * Math.sin(2 * Math.PI * clamp(s / 0.5)) * Math.exp(-Math.max(s, 0) / 0.16); // it springs when its bolt slams home
      }
      return blade;
    }) as Blades;
  }
}
