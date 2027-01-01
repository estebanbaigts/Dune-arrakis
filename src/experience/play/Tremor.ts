import * as THREE from 'three';
import type { Flight } from './Flight';
import type { Walker } from './Walker';

/**
 * What the sand carries, 0..1: steps, from the lightest to the heaviest; how much of them is left when they do not come
 * as regularly as a heart beats, how much two intervals may differ, and how fast steps make a rhythm; the wings that
 * blow on the sand; the engine of a machine that goes over it; a hand that rakes it; the jets, and the guns, between these heights, metres; what a bolt that meets the sand makes; one's own voice, and what the hull of a craft lets out of it. One who goes as the
 * wind does: their steps, and how much of the noise of their hand is left; less than anything can hear (BEARS in Hunt.ts).
 */
const NOISE = { soft: 0.035, gently: 0.09, walk: 0.3, run: 0.9, stray: 0.25, even: 0.2, learn: 0.17, wings: 0.34, ride: 0.72, hand: 0.45, jets: 0.8, low: 12, high: 90, guns: 0.9, bolt: 1, voice: 0.7, hull: 0.4 };
/** A strong wind covers that share of what feet and hands make. */
const COVERS = 0.5;
/** And a sandstorm, that blows harder still: between which winds, and how much of the rest it covers. */
const BURIES = { from: 0.95, to: 1.2, most: 0.92 } as const;
/** Seconds for which the sand still carries a shot, or a bolt that met it. */
const BANG = 0.3;
/**
 * What listens: under this noise it hears nothing; how sure of itself it becomes, and how it forgets, per second; what a
 * landing tells it at once; for as long as it is tired of it, it is that much less curious; between two sentences, or two bursts, for
 * so many seconds, it forgets that much more slowly.
 */
const HEED = { deaf: 0.1, rise: 0.036, fall: 0.03, land: 0.07, dull: 0.4, waits: 6, slowly: 0.4 };
/** Seconds between two steps of whoever walks the slowest; one who waited longer was standing still. */
const SLOWEST = 1.5;

const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const ease = (dt: number, speed: number) => 1 - Math.exp(-dt * speed);
const step = THREE.MathUtils.smoothstep;

/**
 * The noise the visitor makes in the sand, and how sure what lives below is
 * that someone is there. Regular steps, wings close to the ground, a landing,
 * a voice, a shot tell it, and a bolt that meets the sand tells it from where it does; stand still, break the rhythm of one's steps, say nothing, or fly high, and it
 * forgets. What it does then: play/Hunt.ts.
 */
export class Tremor {
  /** 0..1: what the sand carries now */
  noise = 0;
  /** 0..1: how regularly the steps follow one another */
  rhythm = 0;
  /** 0..1: how sure it is that someone is there; never more than `most`: as long as nothing can come, nothing is sure */
  heed = 0;
  most = 0.3;
  /** seconds for which it will be less curious */
  tired = 0;
  /** 0..1: how loud the visitor speaks, told by the microphone; how much of it the sand carries */
  voice = 0;
  speech = 0;
  /** seconds since they last said something, or a shot was heard */
  private hushed = Infinity;
  /** where the last noise came from */
  readonly source = new THREE.Vector3();
  /** what the guns just did: how loud, for how long still, seconds, and where */
  private readonly bang = { loud: 0, left: 0, at: new THREE.Vector3() };
  /** seconds since the last step, between the two before; how many steps so far */
  private since = 0;
  private last = 0;
  private steps = 0;
  private grounded = true;

  /** All is quiet. */
  rest() {
    this.noise = this.rhythm = this.heed = this.tired = this.speech = this.bang.left = 0;
    this.hushed = Infinity;
  }

  /** The guns shoot, from that high over the sand, metres; or, without it, a bolt meets the sand there: that is where it is heard from. `of`: how loud it is next to the guns of a craft. */
  shot(at: Readonly<THREE.Vector3>, height: number | null = null, of = 1) {
    const { bang } = this;
    const loud = of * (height === null ? NOISE.bolt : NOISE.guns * (1 - step(height, NOISE.low, NOISE.high)));
    if (loud < HEED.deaf || (bang.left > 0 && bang.loud > loud)) return;
    bang.loud = loud;
    bang.left = BANG;
    bang.at.copy(at);
  }

  /** `here`: where the visitor is; `walker`: null on board; `rakes`: 0..1, how hard a hand rakes the sand; `stone`: the craft stands on rock, or flies right over it: nothing below hears it; `soft`: one goes as the wind does; `roars`: 0..1, how loud the engine is under whoever rides; `blows`: 0..1, how hard a strong wind blows. */
  step(dt: number, here: THREE.Vector3, walker: Walker | null, flight: Flight, rakes = 0, stone = false, soft = false, roars = 0, blows = 0) {
    // ---- how loud one is
    const covered = (1 - COVERS * Math.min(blows, 1)) * (1 - BURIES.most * step(blows, BURIES.from, BURIES.to));
    const feet = Math.max(covered * Math.max(walker ? this.tread(dt, walker, soft) : 0, NOISE.hand * rakes * (soft ? NOISE.gently : 1)), NOISE.ride * roars);
    const { power } = flight;
    const craft = stone ? 0 : Math.max(NOISE.wings * flight.wash, NOISE.jets * power.lit * (1 - step(flight.height, NOISE.low, NOISE.high)));
    this.speech = NOISE.voice * this.voice * (walker || roars ? 1 : NOISE.hull * (1 - step(flight.height, NOISE.low, NOISE.high)));
    const { bang } = this;
    bang.left = Math.max(0, bang.left - dt);
    const guns = bang.left > 0 ? bang.loud : 0;
    this.hushed = Math.max(this.speech, guns) > HEED.deaf ? 0 : this.hushed + dt;
    const loud = Math.max(feet, craft, this.speech, guns);
    this.noise += (loud - this.noise) * ease(dt, 4);
    const fell = flight.grounded && !this.grounded && !stone;
    this.grounded = flight.grounded;
    if (loud > HEED.deaf || fell) this.source.copy(guns === loud && !fell ? bang.at : Math.max(feet, this.speech) > craft ? here : flight.position).setY(0);

    // ---- how sure it is
    this.tired = Math.max(0, this.tired - dt);
    const curious = this.tired > 0 ? HEED.dull : 1;
    if (fell) this.heed += HEED.land * curious;
    this.heed += dt * (this.noise > HEED.deaf ? HEED.rise * this.noise * curious : -HEED.fall * (this.hushed < HEED.waits ? HEED.slowly : 1));
    this.heed = clamp(this.heed, 0, this.most);
  }

  /** How loud the steps are, 0..1: heavy ones more, regular ones much more. */
  private tread(dt: number, walker: Walker, soft: boolean) {
    this.since += dt;
    if (walker.steps !== this.steps) {
      this.steps = walker.steps;
      this.rhythm += Math.abs(this.since - this.last) < NOISE.even * this.last ? (1 - this.rhythm) * NOISE.learn : -0.5 * this.rhythm;
      this.last = Math.min(this.since, SLOWEST);
      this.since = 0;
    } else if (this.since > 1.6 * this.last) this.rhythm -= this.rhythm * ease(dt, 3); // one more step was due
    if (this.since > 1.6 * this.last && this.since > 0.5) return 0;
    if (soft) {
      this.rhythm -= this.rhythm * ease(dt, 3);
      return NOISE.soft;
    }
    const heavy = clamp((walker.weight - 0.55) / 0.45);
    return (NOISE.walk + (NOISE.run - NOISE.walk) * heavy) * (NOISE.stray + (1 - NOISE.stray) * this.rhythm);
  }
}
