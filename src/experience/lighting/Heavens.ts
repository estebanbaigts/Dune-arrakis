import * as THREE from 'three';

/** A whole day, seconds, and how long the sun is up: 25 minutes, then 15 of night. */
export const DAY = { lasts: 2400, sun: 1500 } as const;
/** Hours of a clock in a day, and the one the sun comes out at. */
const CLOCK = { hours: 24, dawn: 5 } as const;
/** How high they climb, degrees; how much slower they go near the horizon by day, and by night. */
const HIGH = { sun: 54, moon: 42 } as const;
const LINGER = { day: 0.35, night: 1 - (0.65 * (DAY.lasts - DAY.sun)) / DAY.sun } as const;
/** The moon is out that long before the sun is gone and after it is back, seconds; it comes out that far aside of the place opposite, degrees. */
const MOON = { early: 110, aside: 14 } as const;
const RAD = Math.PI / 180;

/** Where something stands in the sky, degrees; azimuth clockwise from north. */
export interface Place {
  elevation: number;
  azimuth: number;
}

/** On a circle that leaves the horizon at `rises` and climbs up to `high`, that far along it, radians. */
function along(turn: number, rises: number, high: number): Place {
  const [out, up] = [Math.cos(turn), Math.sin(turn)];
  return { elevation: Math.asin(up * Math.sin(high * RAD)) / RAD, azimuth: rises + Math.atan2(up * Math.cos(high * RAD), out) / RAD };
}

/** How far the sun is on its circle, radians: 0 it comes out, half a turn later it is gone. `share`: of a day, since midnight. */
function turned(share: number) {
  const s = ((((share - CLOCK.dawn / CLOCK.hours) * DAY.lasts) % DAY.lasts) + DAY.lasts) % DAY.lasts;
  const [x, k, from] = s < DAY.sun ? [s / DAY.sun, LINGER.day, 0] : [(s - DAY.sun) / (DAY.lasts - DAY.sun), LINGER.night, Math.PI];
  return from + Math.PI * (x - (k * Math.sin(2 * Math.PI * x)) / (2 * Math.PI));
}

/**
 * The sun and the moon of Ocrane. Nothing but the hour says where they are: the
 * same for everyone, without a word from the server. The sun lingers near the
 * horizon, where the light is at its best; a full moon takes its place.
 */
export class Heavens {
  readonly sun: Place = { elevation: 0, azimuth: 0 };
  readonly moon: Place = { elevation: 0, azimuth: 0 };
  /** the stars turn around it, once a day; how far they are, radians */
  readonly pole = new THREE.Vector3();
  turn = 0;
  private readonly rises: number;

  /** One morning the sun stood at `azimuth`, that high: its circle goes through there. */
  constructor(private readonly morning: Place) {
    const k = Math.sin(morning.elevation * RAD) / Math.sin(HIGH.sun * RAD);
    this.rises = morning.azimuth - along(Math.asin(k), 0, HIGH.sun).azimuth;
    const at = this.rises * RAD;
    // straight out of the circle: towards where it rises, crossed with towards its top
    this.pole.set(Math.sin(at), 0, -Math.cos(at)).cross(new THREE.Vector3(Math.cos(at) * Math.cos(HIGH.sun * RAD), Math.sin(HIGH.sun * RAD), Math.sin(at) * Math.cos(HIGH.sun * RAD))).normalize();
  }

  /** `share`: of a day, since midnight. */
  at(share: number) {
    this.turn = turned(share);
    Object.assign(this.sun, along(this.turn, this.rises, HIGH.sun));
    const dusk = CLOCK.dawn / CLOCK.hours + DAY.sun / DAY.lasts;
    const s = ((((share - dusk) * DAY.lasts + MOON.early) % DAY.lasts) + DAY.lasts) % DAY.lasts;
    Object.assign(this.moon, along((Math.PI * s) / (DAY.lasts - DAY.sun + 2 * MOON.early), this.rises + 180 + MOON.aside, HIGH.moon));
    return this;
  }

  /** The share of a day at which the sun stood that high, in the morning. */
  when(elevation: number) {
    let [a, b] = [CLOCK.dawn / CLOCK.hours, CLOCK.dawn / CLOCK.hours + DAY.sun / DAY.lasts / 2];
    for (let i = 0; i < 30; i++) {
      const m = (a + b) / 2;
      if (along(turned(m), 0, HIGH.sun).elevation < elevation) a = m;
      else b = m;
    }
    return a;
  }

  /** The morning everything was drawn for: the light of the visit. */
  get first() {
    return this.when(this.morning.elevation);
  }
}

/** The share of a day since midnight; `hour`: seconds since the first day. */
export const shareOf = (hour: number) => (((hour % DAY.lasts) + DAY.lasts) % DAY.lasts) / DAY.lasts;
/** The share of a day a clock shows, and back. */
export const fromClock = (h: number) => h / CLOCK.hours;
export const toClock = (share: number) => share * CLOCK.hours;
