import type { RigFile } from './Rig';

// Where a leg must bend for its foot to be somewhere. The thigh and the shin
// open or close like a pair of compasses: they bring the foot up or down, near
// or far. The hip turns almost about the line that goes to the foot: it cannot
// move it, it lays it on its side, along the slope. Axes of the craft, a left
// leg; a right one is its mirror image.

type Vec = readonly [number, number, number];
export type Leg = RigFile['legs']['fore'];

/** What a standing leg adds to each of its joints, degrees. */
export interface Step {
  hip: number;
  thigh: number;
  shin: number;
  foot: number;
}

const DEG = 180 / Math.PI;
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
/** `v` turned by `a` radians about the unit axis `k`. */
function turned(v: Vec, k: Vec, a: number): Vec {
  const [c, s, d, w] = [Math.cos(a), Math.sin(a), dot(k, v), cross(k, v)];
  return [0, 1, 2].map((i) => v[i] * c + w[i] * s + k[i] * d * (1 - c)) as unknown as Vec;
}

/** One leg, and what it can reach. */
export class Reach {
  /** the ball of the foot, when the leg stands as it was modelled */
  readonly ball: Vec;
  /** which way the toes point */
  private readonly toes: Vec;
  /** upwards, square to the toes, in the plane of the leg; which way the leg turns to lift them */
  private readonly over: Vec;
  private readonly across: Vec;
  private readonly heel: Vec;
  /** how much of a turn of the hip lays the foot on its side */
  private readonly share: number;
  private readonly thigh: number;
  private readonly shin: number;
  /** on which side of the line to the ankle the knee is; which way the shin turns to open it */
  private readonly way: number;
  private readonly open: number;
  private readonly rest: { aim: number; hip: number; knee: number };

  /** `root`: where the leg is hinged to the hull. */
  constructor(private readonly leg: Leg, private readonly root: Vec) {
    const [hip, knee, ankle, back, ball, front] = leg.joints;
    this.ball = ball;
    const t = sub(front, back);
    const long = Math.hypot(...t);
    this.toes = [t[0] / long, t[1] / long, t[2] / long];
    this.over = cross(leg.pin, this.toes);
    this.heel = sub(ankle, ball);
    this.across = cross(this.toes, this.over);
    this.share = dot(leg.turret, this.toes);
    this.thigh = Math.hypot(...sub(knee, hip));
    this.shin = Math.hypot(...sub(ankle, knee));
    this.way = Math.sign(dot(leg.pin, cross(sub(ankle, hip), sub(knee, hip))));
    this.open = Math.sign(dot(leg.pin, cross(sub(hip, knee), sub(ankle, knee))));
    this.rest = this.bend(ankle);
  }

  /** Opening of the compasses for an ankle at `to`, in the plane of the leg, radians. */
  private bend(to: Vec) {
    const { thigh, shin } = this;
    const v = sub(to, this.leg.joints[0]);
    const far = clamp(Math.hypot(...v), Math.abs(thigh - shin) + 0.12, thigh + shin - 0.06);
    return {
      aim: Math.atan2(dot(v, this.over), dot(v, this.toes)),
      hip: Math.acos(clamp((thigh * thigh + far * far - shin * shin) / (2 * thigh * far), -1, 1)),
      knee: Math.acos(clamp((thigh * thigh + shin * shin - far * far) / (2 * thigh * shin), -1, 1)),
    };
  }

  /** How the foot must lie on ground whose normal is `n`, radians: its toes up, itself on its side. */
  lay(n: Vec): [tip: number, side: number] {
    const up = Math.max(dot(n, this.over) * Math.sign(this.over[1]), 0.2) * Math.sign(this.over[1]);
    return [Math.atan(-dot(n, this.toes) / up), Math.atan(dot(n, this.across) / up)];
  }

  /**
   * The joints that bring the ball of the foot to `at`, the foot laid as `lay` says; `ball`: where it truly is then,
   * a little aside if the hip has turned.
   */
  to(at: Vec, tip: number, side: number): { step: Step; ball: Vec } {
    const { leg, root, rest, way } = this;
    const [hip] = leg.joints;
    const yaw = side / this.share;
    const home = turned(sub(at, root), leg.turret, -yaw);
    // what is out of the plane of the leg is out of its reach
    const off = dot(sub(add(home, root), hip), leg.pin);
    const flat: Vec = [home[0] + root[0] - off * leg.pin[0], home[1] + root[1] - off * leg.pin[1], home[2] + root[2] - off * leg.pin[2]];
    const now = this.bend(add(flat, turned(this.heel, leg.pin, tip)));
    const thigh = Math.atan2(Math.sin(now.aim - rest.aim), Math.cos(now.aim - rest.aim)) + way * (now.hip - rest.hip);
    const shin = this.open * (now.knee - rest.knee);
    return {
      step: { hip: yaw * DEG, thigh: thigh * DEG, shin: shin * DEG, foot: (tip - thigh - shin) * DEG },
      ball: add(turned(sub(flat, root), leg.turret, yaw), root),
    };
  }
}
