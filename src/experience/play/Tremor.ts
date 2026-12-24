import * as THREE from 'three';
import type { Flight } from './Flight';
import type { Walker } from './Walker';

/**
 * What the sand carries, 0..1: steps, from the lightest to the heaviest; how much of them is left when they do not come
 * as regularly as a heart beats, how much two intervals may differ, and how fast steps make a rhythm; the wings that
 * blow on the sand; the jets, between these heights, metres.
 */
const NOISE = { walk: 0.3, run: 0.9, stray: 0.25, even: 0.2, learn: 0.17, wings: 0.34, jets: 0.8, low: 12, high: 90 };
/** What listens: under this noise it hears nothing; how sure of itself it becomes, and how it forgets, per second; what a landing tells it at once. */
const HEED = { deaf: 0.1, rise: 0.028, fall: 0.03, land: 0.07 };
/** Where it lives when nothing calls it, metres away; how fast it comes, goes back, and goes by, metres per second; how it changes its mind, per second. */
const AWAY = 1500;
const PACE = { come: 28, back: 15, by: 22, keen: 0.7 };
/** Right under the noise, and sure of it, it goes by: for so long, seconds; then it is less curious for a while. */
const BY = { near: 40, sure: 0.97, time: 15, left: 0.12, tired: 45, dull: 0.4 };
/** metres: from where the sand trembles half as hard as right above it; from where it is close */
const FELT = 95;
const NEAR = 380;
/** metres per second: it draws near from the first on, no longer does under the second; the visitor, who moves too, adds no more than the third */
const NEARER = { from: 3, until: -1, most: 40 };

const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const ease = (dt: number, speed: number) => 1 - Math.exp(-dt * speed);
const step = THREE.MathUtils.smoothstep;

/**
 * The noise the visitor makes in the sand, and what hears it. Regular steps,
 * wings close to the ground, a landing: something far away turns round and
 * comes closer, all the faster as one is louder. Stand still, break the rhythm
 * of one's steps, or fly high, and it loses the trail. Nothing is drawn here:
 * only where it is, and how hard the sand trembles where one stands.
 */
export class Tremor {
  /** 0..1: what the sand carries now */
  noise = 0;
  /** 0..1: how regularly the steps follow one another */
  rhythm = 0;
  /** 0..1: how sure it is that someone is there */
  heed = 0;
  /** where it is, and how fast it goes, metres per second */
  readonly at = new THREE.Vector3(AWAY, 0, 0);
  pace = 0;
  /** 0..1: how hard the sand trembles under the visitor */
  quake = 0;
  /** from the visitor to it, metres; how fast that shrinks, metres per second; and whether it draws near */
  away = AWAY;
  private closing = 0;
  private nearer = false;
  /** how many times it went by */
  visits = 0;
  /** the way it goes, one metre long */
  private readonly way = new THREE.Vector3();
  /** where the noise comes from */
  private readonly source = new THREE.Vector3();
  /** seconds since the last step, between the two before; how many steps so far */
  private since = 0;
  private last = 0;
  private steps = 0;
  private grounded = true;
  /** seconds left: it is going by; it is tired of it */
  private by = 0;
  private tired = 0;

  /** All is quiet. */
  rest() {
    this.noise = this.rhythm = this.heed = this.pace = this.quake = this.by = this.tired = this.closing = 0;
    this.away = AWAY;
    this.nearer = false;
  }

  /** `here`: where the visitor is; `high`: how far over the sand, metres; `walker`: null on board. */
  step(dt: number, here: THREE.Vector3, high: number, walker: Walker | null, flight: Flight) {
    // ---- how loud one is
    const feet = walker ? this.tread(dt, walker) : 0;
    const { power } = flight;
    const craft = Math.max(NOISE.wings * flight.wash, NOISE.jets * power.lit * (1 - step(flight.height, NOISE.low, NOISE.high)));
    const loud = Math.max(feet, craft);
    this.noise += (loud - this.noise) * ease(dt, 4);
    const fell = flight.grounded && !this.grounded;
    this.grounded = flight.grounded;

    // ---- how sure it is
    if (this.heed === 0 && (this.noise > HEED.deaf || fell)) {
      // it was somewhere out there
      const a = Math.random() * 2 * Math.PI;
      this.at.set(here.x + Math.cos(a) * AWAY, 0, here.z + Math.sin(a) * AWAY);
      this.pace = 0;
    }
    if (loud > HEED.deaf || fell) this.source.copy(feet > craft ? here : flight.position).setY(0);
    this.tired = Math.max(0, this.tired - dt);
    const curious = this.tired > 0 ? BY.dull : 1;
    if (fell) this.heed += HEED.land * curious;
    if (this.by > 0) this.heed += (BY.left - this.heed) * ease(dt, 3 / BY.time);
    else this.heed += dt * (this.noise > HEED.deaf ? HEED.rise * this.noise * curious : -HEED.fall);
    this.heed = clamp(this.heed);

    // ---- where it goes
    const { at, way } = this;
    if (this.by > 0) {
      this.by -= dt;
      this.pace += (PACE.by - this.pace) * ease(dt, PACE.keen);
    } else {
      way.subVectors(this.source, at);
      const far = way.length();
      way.divideScalar(Math.max(far, 1e-3));
      const wanted = AWAY * (1 - this.heed) ** 1.6;
      this.pace += (clamp(0.4 * (far - wanted), -PACE.back, PACE.come) - this.pace) * ease(dt, PACE.keen);
      if (this.heed > BY.sure && far < BY.near) {
        this.by = BY.time;
        this.tired = BY.time + BY.tired;
        this.visits++;
      }
    }
    if (this.heed > 0) at.addScaledVector(way, this.pace * dt);

    // ---- what one feels of it
    const before = this.away;
    this.away = this.heed > 0 ? Math.hypot(at.x - here.x, at.z - here.z) : AWAY;
    if (dt > 0) this.closing += (clamp((before - this.away) / dt, -NEARER.most, NEARER.most) - this.closing) * ease(dt, 1.5);
    this.nearer = this.closing > (this.nearer ? NEARER.until : NEARER.from);
    this.quake = this.stirring * (1 / (1 + (this.away / FELT) ** 2)) * (1 - step(high, 3, 60));
  }

  /** 0 nothing; 1 something moves; 2 it is close, and draws near */
  get stirs() {
    return this.heed < 0.34 && this.by <= 0 ? 0 : this.away < NEAR && this.nearer ? 2 : 1;
  }

  /** 0..1: it moves; lying still it cannot be felt. */
  get stirring() {
    return this.heed > 0 ? clamp(Math.abs(this.pace) / 9) * step(this.heed, 0, 0.12) : 0;
  }

  /** How loud the steps are, 0..1: heavy ones more, regular ones much more. */
  private tread(dt: number, walker: Walker) {
    this.since += dt;
    if (walker.steps !== this.steps) {
      this.steps = walker.steps;
      this.rhythm += Math.abs(this.since - this.last) < NOISE.even * this.last ? (1 - this.rhythm) * NOISE.learn : -0.5 * this.rhythm;
      this.last = this.since;
      this.since = 0;
    } else if (this.since > 1.6 * this.last) this.rhythm -= this.rhythm * ease(dt, 3); // one more step was due
    if (this.since > 1.6 * this.last && this.since > 0.5) return 0;
    const heavy = clamp((walker.weight - 0.55) / 0.45);
    return (NOISE.walk + (NOISE.run - NOISE.walk) * heavy) * (NOISE.stray + (1 - NOISE.stray) * this.rhythm);
  }
}
