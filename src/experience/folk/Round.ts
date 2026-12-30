import type { Does, Spot, Stop } from '../../content/folk';

/** How near the corners of a way are cut, metres; how long one takes to stop or to start, seconds. */
const CUTS = 1.4;
const EASE = 0.7;
const CUT = 4;

/** Where the hour wants somebody: in the axes of the rock, metres; which way they go, metres per second, nothing: they are there; what they do there, for how long already, and turned to what. */
export interface Post {
  at: [number, number];
  goes: [number, number];
  does: Does | null;
  since: number;
  faces: Spot;
}
interface Leg {
  /** its places, and how far each is along it, metres */
  way: Spot[];
  far: number[];
  /** when they leave and when they are there, seconds of the round; until when they stay */
  leaves: number;
  comes: number;
  ends: number;
  stop: Stop;
}

const mod = (a: number, n: number) => ((a % n) + n) % n;

/** Somebody's round, worked out once; then nothing but the hour says where they are in it. */
export class Round {
  /** seconds */
  readonly long: number;
  private readonly legs: Leg[] = [];

  constructor(stops: readonly Stop[], private readonly pace: number, private readonly since: number) {
    let t = 0;
    stops.forEach((stop, i) => {
      const from = stops[(i + stops.length - 1) % stops.length].at;
      const way = [from, ...(stop.by ?? []), stop.at];
      const far = [0];
      for (let k = 1; k < way.length; k++) far.push(far[k - 1] + Math.hypot(way[k][0] - way[k - 1][0], way[k][1] - way[k - 1][1]));
      const metres = far[far.length - 1];
      const comes = metres > 0 ? t + metres / pace + EASE : t;
      this.legs.push({ way, far, leaves: t, comes, ends: comes + stop.stays, stop });
      t = comes + stop.stays;
    });
    this.long = t;
  }

  /** For those who asked their machine to move less: everyone stays at their first place. */
  stay(to: Post) {
    const [{ stop }] = this.legs;
    return Object.assign(to, { at: [...stop.at], goes: [0, 0], does: stop.does, since: 0, faces: stop.faces });
  }

  /** `hour`: seconds since the first day. */
  at(hour: number, to: Post): Post {
    const t = mod(hour + this.since, this.long);
    const leg = this.legs.find((l) => t < l.ends) ?? this.legs[this.legs.length - 1];
    to.faces = leg.stop.faces;
    if (t >= leg.comes) {
      to.at = [leg.stop.at[0], leg.stop.at[1]];
      to.goes = [0, 0];
      to.does = leg.stop.does;
      to.since = t - leg.comes;
      return to;
    }
    // from rest to rest: as far as at a steady pace that starts half of that later
    const { pace } = this;
    const [u, left] = [t - leg.leaves, leg.comes - t];
    const metres = leg.far[leg.far.length - 1];
    const s = u < EASE ? (pace * u * u) / (2 * EASE) : left < EASE ? metres - (pace * left * left) / (2 * EASE) : pace * (u - EASE / 2);
    const v = pace * Math.min(1, u / EASE, left / EASE);
    to.at = place(leg, s);
    const [a, b] = [place(leg, Math.max(s - 0.15, 0)), place(leg, Math.min(s + 0.15, metres))];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    to.goes = [((b[0] - a[0]) / long) * v, ((b[1] - a[1]) / long) * v];
    to.does = null;
    to.since = u;
    return to;
  }
}

export const nowhere = (): Post => ({ at: [0, 0], goes: [0, 0], does: null, since: 0, faces: [0, 0] });

/** So far along: the middle of what is just before and just after, so that corners are round. */
function place({ way, far }: Leg, s: number): [number, number] {
  const metres = far[far.length - 1];
  const r = Math.min(CUTS, s, metres - s);
  let [x, y] = [0, 0];
  for (let i = -CUT; i <= CUT; i++) {
    const at = Math.min(Math.max(s + (r * i) / CUT, 0), metres);
    let k = 1;
    while (k < far.length - 1 && far[k] < at) k++;
    const f = far[k] > far[k - 1] ? (at - far[k - 1]) / (far[k] - far[k - 1]) : 1;
    x += way[k - 1][0] + (way[k][0] - way[k - 1][0]) * f;
    y += way[k - 1][1] + (way[k][1] - way[k - 1][1]) * f;
  }
  return [x / (2 * CUT + 1), y / (2 * CUT + 1)];
}

/** A number between 0 and 1 that is the same for everyone: of whom, of what. */
export function chance(a: number, b: number) {
  const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Those who talk: whose turn it is, 0 to `many` - 1, and for how long they have had it, seconds; now and then nobody says anything. */
export function turn(hour: number, circle: number, many: number): { who: number; since: number } {
  const LONG = 5.5;
  const n = Math.floor(hour / LONG);
  // numbers that large lose their decimals in a sine
  const k = n % 9973;
  return { who: chance(k, circle) < 0.16 ? -1 : Math.floor(chance(k, circle + 50) * many), since: hour - n * LONG };
}
