import { STIRS, WAKES, step, swell, type Wings } from './Gait';

// What carries the craft: its wings, which beat, or the air alone, once they are
// locked, spread and still. Only then may the jets be lit, and put out, as often
// as one likes; only then do the wings lie back along the hull, for a dive. From
// one to the other, second by second; the sounds follow the same numbers
// (audio/Voice).

/** Seconds after the order at which the shoulder, the elbow and the wrist lock, one after the other; the time they take to be let go. */
const HOME = [0.47, 0.56, 0.65] as const;
const FREE = 0.55;
/** the wings lose their beat in that time; they find it again between these two moments */
const SLOW = 0.46;
const AGAIN = [0.08, 0.92] as const;
/** the wings must be locked for this long before the igniters start: three sparks, a jet, then the other */
const IGNITION = 0.42;
const SPARK = [0.04, 0.16, 0.28] as const;
const JET = [0.34, 0.64] as const;
/** light of a jet that is only kept alive; seconds one that is put out takes to fade */
const IDLE = 0.34;
const FADE = 0.1;
/** Seconds after the order between which each part of a wing goes back along the hull, the wrist first; comes out again, the shoulder first. */
const BACK = [[0.14, 0.72], [0.07, 0.63], [0, 0.54]] as const;
const OUT = [[0, HOME[0]], [0.05, HOME[1]], [0.1, HOME[2]]] as const;

const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);

/** A wing springs when its lock slams home, `s` seconds ago: degrees. */
const spring = (s: number) => 2.6 * Math.sin(2 * Math.PI * clamp(s / 0.5)) * Math.exp(-Math.max(s, 0) / 0.16);

export class Power {
  /** the wings are locked, or about to be */
  locked = false;
  /** seconds since they were locked, or let go */
  since = 9;
  /** the jets burn, or are about to: never without locked wings */
  jets = false;
  /** seconds since their igniters started */
  burning = 0;
  /** how much of the two jets burns, 0..1 */
  lit = 0;
  /** light of the two flames, left and right, 0..1 */
  flame: [number, number] = [0, 0];
  /** the wings lie back along the hull, or are about to: only locked ones do */
  swept = false;
  /** seconds since they were asked to, or to come out; where each part of them was then: 0 out .. 1 back */
  turned = 9;
  private were: [number, number, number] = [0, 0, 0];
  onSweep: ((swept: boolean) => void) | null = null;
  onLock: ((locked: boolean) => void) | null = null;
  onIgnite: (() => void) | null = null;
  onDouse: (() => void) | null = null;

  /** The wings are not on their way from one to the other: they may be asked to change. */
  get settled() {
    return this.since > (this.locked ? HOME[2] : AGAIN[1]);
  }

  /** 0 the wings carry nothing .. 1 they carry everything. */
  get beaten() {
    return this.locked ? 1 - step(this.since, 0, SLOW) : step(this.since, ...AGAIN);
  }

  /** Locks the wings, or lets them beat again: then the jets go out. */
  lock(locked: boolean) {
    if (this.locked === locked) return;
    if (!locked) {
      this.fire(false);
      this.were = [this.back(0), this.back(1), this.back(2)];
      this.swept = false;
      this.turned = 0;
    }
    this.locked = locked;
    this.since = 0;
    this.onLock?.(locked);
  }

  /** 0 this part of them is spread .. 1 it lies along the hull. */
  private back(i: number) {
    const to = this.swept ? 1 : 0;
    const [from, until] = (this.swept ? BACK : OUT)[i];
    return this.were[i] + (to - this.were[i]) * swell(this.turned, from, until);
  }

  /** How much of the wings the air finds: 1 spread .. 0 along the hull. */
  get spread() {
    return 1 - (this.back(0) + this.back(1) + this.back(2)) / 3;
  }

  /** The wings may be asked to go back, or to come out. */
  get steady() {
    return this.turned > 0.75;
  }

  /** Lays the wings back along the hull, or brings them out. */
  sweep(swept: boolean) {
    if (this.swept === swept || (swept && !this.locked)) return;
    this.were = [this.back(0), this.back(1), this.back(2)];
    this.swept = swept;
    this.turned = 0;
    this.onSweep?.(swept);
  }

  /** Lights the jets, or puts them out. */
  fire(jets: boolean) {
    if (this.jets === jets || (jets && !this.locked)) return;
    this.jets = jets;
    this.burning = 0;
    if (!jets) this.onDouse?.();
  }

  /** On its wings, as if it had never done anything else. */
  reset() {
    this.locked = this.jets = this.swept = false;
    this.since = this.turned = 9;
    this.were = [0, 0, 0];
    this.burning = this.lit = 0;
    this.flame = [0, 0];
  }

  /** `thrust`: 0..1, what is asked from the jets. */
  step(dt: number, thrust: number) {
    this.since += dt;
    this.turned += dt;
    if (this.jets && this.since >= IGNITION) {
      if (this.burning === 0) this.onIgnite?.();
      this.burning += dt;
    }
    const t = this.burning;
    const out = Math.exp(-dt / FADE);
    this.lit = this.jets ? JET.reduce((sum, at) => sum + (1 - Math.exp(-Math.max(t - at, 0) / 0.12)) / JET.length, 0) : this.lit < 0.003 ? 0 : this.lit * out;
    this.flame = this.flame.map((now, i) => {
      if (!this.jets) return now < 0.003 ? 0 : now * out;
      const k = t - JET[i];
      if (k < 0) return SPARK.reduce((most, s) => (t >= s ? Math.max(most, 0.22 * Math.exp(-(t - s) / 0.04)) : most), now * out);
      const breath = 0.018 * (Math.sin(61 * t + 2 * i) + Math.sin(97 * t + 1.3)); // the flame breathes; the craft does not
      return clamp((1 - Math.exp(-k / 0.035)) * (IDLE + (1 - IDLE) * thrust + 0.6 * Math.exp(-k / 0.22)) + breath);
    }) as [number, number];
  }

  /** Beats per second, when `full` is what the flight asks for. */
  rate(full: number) {
    return full * this.beaten;
  }

  /** 0 they beat .. 1 they are locked. */
  private get held() {
    return this.locked ? swell(this.since, 0.04, HOME[2]) : 1 - swell(this.since, 0, FREE);
  }

  /** What the wings do. `sand`, `brakes`: see nearSand. */
  wings({ sand, brakes }: { sand: number; brakes: number }): Wings {
    const { held, spread } = this;
    const free = 1 - held;
    const wake = free * sand * (1 - STIRS);
    const brake = free * (1 - sand) * brakes;
    // it springs as it locks, and as it takes the air at the end of a dive
    const bend = (this.locked ? spring(this.since - HOME[2]) : 0) + (this.swept ? 0 : this.were[1] * spring(this.turned - OUT[2][1]));
    return { wake, woken: WAKES, beat: free - wake - brake, glide: held * spread, dive: held * (1 - spread), brake, bend };
  }
}
