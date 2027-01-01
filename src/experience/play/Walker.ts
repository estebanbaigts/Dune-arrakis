import * as THREE from 'three';
import type { Land } from '../world/Land';
import type { Wish } from './Controls';
import type { Solids } from './Solids';

/**
 * Metres per second on flat sand, and metres of one step. `climb`: what a slope takes from the pace, against its square;
 * on the slip face of a dune, 34°, that leaves 1.1 m/s to one who walks and 2.2 to one who runs. `leap`: what a steep
 * way down adds to it.
 */
const GAIT = {
  walk: { pace: 2.6, stride: 0.78, climb: 1.15, leap: 0.5 },
  run: { pace: 6.4, stride: 1.35, climb: 2.4, leap: 0.2 },
  soft: { pace: 1.9, stride: 0.72, climb: 1.15, leap: 0 },
};
/** A strong wind takes that share of the pace of whoever walks against it, and gives that one to whoever walks with it. */
const GALE = { against: 0.2, with: 0.07 } as const;
/**
 * The wind's step: no two of them follow one another as steps do. One after the other, how long and how quick each is, times
 * those above. One goes lower then, metres; how soon one is down, per second; each weighs so little, and so much sand is heard to follow it.
 */
const WIND = { long: [0.86, 0.5, 0.72, 0.42, 0.95, 0.6, 0.48], quick: [1.2, 0.5, 1, 1, 0.8, 0.45, 1.1], low: 0.16, soon: 3.5, weighs: 0.16, drags: 0.2 } as const;
/**
 * On a steep face, metres up or down for one ahead between which it is felt. Up: the sand gives way under the foot, which
 * nearly stops at each step (`surge`, 0..1); the steps get shorter (`short`), the head goes down farther (`low`, metres).
 * Down: one goes in leaps, each so much `longer`, metres.
 */
const EFFORT = { from: 0.24, to: 0.6, surge: 0.5, short: 0.28, low: 0.03 };
const LEAP = { from: 0.34, to: 0.6, surge: 0.25, longer: 1.3, low: 0.05 };
export const EYES = 1.7;
/** room between one's heart and a stone, metres; between the walls of the sietch, whose place is known better */
const BODY = 1.15;
const ELBOW = 0.5;

/** Something one cannot walk through: an ellipse on the ground. Axes in radians, metres. */
export interface Obstacle {
  x: number;
  z: number;
  heading: number;
  long: number;
  wide: number;
}

const ease = (dt: number, speed: number) => 1 - Math.exp(-dt * speed);
const step = THREE.MathUtils.smoothstep;

/** On foot in the sand: slowly up the steep side of the dunes, step after heavy step; down it in long leaps. */
export class Walker {
  readonly position = new THREE.Vector3();
  /** metres per second, east and south */
  readonly speed = new THREE.Vector2();
  private readonly slope = new THREE.Vector3();
  stride = 0;
  private feet = 0;
  /** how many steps so far, and how heavy the last one was, 0..1 */
  steps = 0;
  weight = 0;
  private sway = 0;
  private low = 0;
  /** 0..1: one goes as the wind does (WIND) */
  soft = 0;
  /** 0..1: how hard one climbs, how far one leaps down */
  private effort = 0;
  private leap = 0;
  /** `steep`: 0..1, how much of the sand runs down after the foot */
  onStep: ((strength: number, steep: number) => void) | null = null;
  obstacles: Obstacle[] = [];
  /** how far the nearest wall is, metres; null: one is not between walls */
  walls: ((x: number, z: number, y: number) => number | null) | null = null;
  /** the others: they are not walked through either; `wants`: how fast one would go, were nobody there */
  others: ((at: THREE.Vector3, speed: THREE.Vector2, wants: Readonly<THREE.Vector2>) => void) | null = null;
  private readonly wants = new THREE.Vector2();
  private readonly chest = new THREE.Vector3();
  private readonly way = new THREE.Vector3();

  constructor(private readonly land: Land, private readonly solids: Solids) {}

  get pace() {
    return this.speed.length();
  }

  /** Something throws one there, metres per second, east and south. */
  push(x: number, z: number) {
    this.speed.x += x;
    this.speed.y += z;
  }

  /** `from`: on the floor under that height, where there are several. */
  place(x: number, z: number, from?: number) {
    this.position.set(x, this.land.height(x, z, from), z);
    this.speed.set(0, 0);
    this.stride = this.sway = this.effort = this.leap = this.soft = 0;
  }

  /** `calm`: no surge at each step, for those who asked their machine to move less; `soft`: one goes as the wind does; `blows`: 0..1, how hard a strong wind blows. */
  step(dt: number, wish: Wish, azimuth: number, calm = false, soft = false, blows = 0) {
    const p = this.position;
    const [sin, cos] = [Math.sin(azimuth), Math.cos(azimuth)];
    const gait = soft ? GAIT.soft : wish.fast ? GAIT.run : GAIT.walk;
    this.soft += ((soft ? 1 : 0) - this.soft) * ease(dt, WIND.soon);
    const which = this.steps % WIND.long.length;
    let vx = sin * wish.ahead + cos * wish.side;
    let vz = -cos * wish.ahead + sin * wish.side;
    // rise per metre in the direction one walks
    const n = this.land.normal(p.x, p.z, this.slope, 0.8, p.y);
    const will = Math.hypot(vx, vz);
    const up = will > 0 ? -(vx * n.x + vz * n.z) / (will * n.y) : 0;
    const leap = step(-up, LEAP.from, LEAP.to);
    const pace = gait.pace * (soft ? WIND.quick[which] : 1) * (up > 0 ? 1 / (1 + (1.1 + gait.climb * up) * up) : 1 + 0.25 * Math.min(-up, 0.6) + gait.leap * leap) * (will > 0 ? 1 + (vx > 0 ? GALE.with : GALE.against) * blows * (vx / will) : 1);
    vx *= pace;
    vz *= pace;
    const k = ease(dt, 7);
    this.speed.x += (vx - this.speed.x) * k;
    this.speed.y += (vz - this.speed.y) * k;
    this.effort += (step(up, EFFORT.from, EFFORT.to) - this.effort) * ease(dt, 5);
    this.leap += (leap - this.leap) * ease(dt, 5);
    this.touch();
    // the foot sinks and nearly stops, the leg pushes: as far in one step as at a steady pace
    const surge = calm ? 1 : 1 - (EFFORT.surge * this.effort + LEAP.surge * this.leap) * Math.cos(2 * Math.PI * this.stride);
    p.x += this.speed.x * surge * dt;
    p.z += this.speed.y * surge * dt;
    for (const o of this.obstacles) this.keepOut(o);
    this.others?.(p, this.speed, this.wants.set(vx, vz));
    const h = this.land.height(p.x, p.z, p.y);
    p.y += (h - p.y) * ease(dt, 16);
    p.y = Math.max(p.y, h - 0.06);

    // ---- steps
    const go = this.speed.length();
    const { walk, run } = GAIT;
    const running = step(go, walk.pace, run.pace);
    const long = soft ? GAIT.soft.stride * WIND.long[which] : walk.stride + (run.stride - walk.stride) * Math.max(running, wish.fast ? this.effort : 0);
    this.stride += (go * dt) / (long * (1 - EFFORT.short * this.effort) + LEAP.longer * this.leap);
    if (Math.floor(this.stride) !== this.feet) {
      this.feet = Math.floor(this.stride);
      const steep = Math.max(this.effort, this.leap);
      if (go > (soft ? 0.2 : 0.5)) {
        this.steps++;
        this.weight = soft ? WIND.weighs : Math.min(0.55 + 0.45 * running + 0.3 * steep, 1);
        this.onStep?.(this.weight, soft ? WIND.drags : steep);
      }
    }
    this.sway += (Math.min(go / walk.pace, 1) - this.sway) * ease(dt, 6);
    const low = 0.03 + 0.035 * running + (calm ? 0 : EFFORT.low * this.effort + LEAP.low * this.leap);
    this.low += ((go > 0.3 ? low : 0) - this.low) * ease(dt, 5);
  }

  /** Along the stones, not through them. */
  private touch() {
    const { x, y, z } = this.position;
    const wall = this.walls?.(x, z, y) ?? null;
    if (wall !== null) return this.brush(wall - ELBOW, x, z);
    const d = this.solids.distance(this.chest.set(x, y + 1.1, z)) - BODY;
    if (d > 3) return;
    const out = this.solids.outward(this.chest, this.way);
    const flat = Math.hypot(out.x, out.z);
    if (flat < 0.05) return;
    this.slide(d, out.x / flat, out.z / flat);
  }

  /** Along a wall, `d` metres from it. */
  private brush(d: number, x: number, z: number) {
    if (d > 3) return;
    const far = (dx: number, dz: number) => this.walls!(x + dx, z + dz, this.position.y) ?? 0;
    const [ox, oz] = [far(0.4, 0) - far(-0.4, 0), far(0, 0.4) - far(0, -0.4)];
    const flat = Math.hypot(ox, oz);
    if (flat > 1e-3) this.slide(d, ox / flat, oz / flat);
  }

  /** Never faster towards it than one can stop. `ox`, `oz`: away from it. */
  private slide(d: number, ox: number, oz: number) {
    const into = -(this.speed.x * ox + this.speed.y * oz);
    const most = d > 0 ? d * 4 : Math.max(-2, d * 3);
    if (into <= most) return;
    const back = into - most;
    this.speed.x += ox * back;
    this.speed.y += oz * back;
  }

  private keepOut(o: Obstacle) {
    const [sin, cos] = [Math.sin(o.heading), Math.cos(o.heading)];
    const [dx, dz] = [this.position.x - o.x, this.position.z - o.z];
    const along = dx * sin - dz * cos;
    const across = dx * cos + dz * sin;
    const d = Math.hypot(along / o.long, across / o.wide);
    if (d >= 1 || d < 1e-4) return;
    this.position.x += dx * (1 / d - 1);
    this.position.z += dz * (1 / d - 1);
  }

  /** 0..1: how much one's head goes up and down as one walks */
  get swing() {
    return this.sway;
  }

  /** Where the eyes are: they rise and fall with each step, hardly more than one feels. */
  eyes(target: THREE.Vector3, azimuth: number) {
    const a = this.stride * Math.PI;
    const side = Math.sin(a) * 0.018 * this.sway;
    return target.set(
      this.position.x + Math.cos(azimuth) * side,
      this.position.y + EYES - WIND.low * this.soft - this.low + Math.abs(Math.sin(a)) * this.low * 1.6,
      this.position.z + Math.sin(azimuth) * side,
    );
  }
}
