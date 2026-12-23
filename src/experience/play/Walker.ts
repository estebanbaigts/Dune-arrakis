import * as THREE from 'three';
import type { Land } from '../world/Land';
import type { Wish } from './Controls';
import type { Solids } from './Solids';

/** metres per second */
const WALK = 2.6;
const RUN = 6.4;
export const EYES = 1.7;
/** room between one's heart and a stone, metres */
const BODY = 1.15;
/** metres of one step, walking and running */
const STRIDE = [0.78, 1.35] as const;

/** Something one cannot walk through: an ellipse on the ground. Axes in radians, metres. */
export interface Obstacle {
  x: number;
  z: number;
  heading: number;
  long: number;
  wide: number;
}

const ease = (dt: number, speed: number) => 1 - Math.exp(-dt * speed);

/** On foot in the sand: slower uphill, one slides down the steep side of the dunes. */
export class Walker {
  readonly position = new THREE.Vector3();
  /** metres per second, east and south */
  private readonly speed = new THREE.Vector2();
  private readonly slope = new THREE.Vector3();
  private stride = 0;
  private feet = 0;
  private sway = 0;
  private low = 0;
  onStep: ((strength: number) => void) | null = null;
  obstacles: Obstacle[] = [];
  private readonly chest = new THREE.Vector3();
  private readonly way = new THREE.Vector3();

  constructor(private readonly land: Land, private readonly solids: Solids) {}

  get pace() {
    return this.speed.length();
  }

  place(x: number, z: number) {
    this.position.set(x, this.land.height(x, z), z);
    this.speed.set(0, 0);
    this.stride = this.sway = 0;
  }

  step(dt: number, wish: Wish, azimuth: number) {
    const p = this.position;
    const [sin, cos] = [Math.sin(azimuth), Math.cos(azimuth)];
    const top = wish.fast ? RUN : WALK;
    let vx = (sin * wish.ahead + cos * wish.side) * top;
    let vz = (-cos * wish.ahead + sin * wish.side) * top;
    const n = this.land.normal(p.x, p.z, this.slope, 0.8);
    const steep = Math.hypot(n.x, n.z) / n.y;
    if (steep > 0.02) {
      // rise per metre in the direction one walks
      const go = Math.hypot(vx, vz);
      const up = go > 0 ? -(vx * n.x + vz * n.z) / (go * n.y) : 0;
      const k = up > 0 ? 1 / (1 + 3.2 * up * up + 1.1 * up) : 1 + 0.25 * Math.min(-up, 0.6);
      vx *= k;
      vz *= k;
      const slide = 2.6 * THREE.MathUtils.smoothstep(steep, 0.5, 0.68); // the slip face: sand that runs under the feet
      vx += (n.x / Math.hypot(n.x, n.z)) * slide;
      vz += (n.z / Math.hypot(n.x, n.z)) * slide;
    }
    const k = ease(dt, 7);
    this.speed.x += (vx - this.speed.x) * k;
    this.speed.y += (vz - this.speed.y) * k;
    this.touch();
    p.x += this.speed.x * dt;
    p.z += this.speed.y * dt;
    for (const o of this.obstacles) this.keepOut(o);
    const h = this.land.height(p.x, p.z);
    p.y += (h - p.y) * ease(dt, 16);
    p.y = Math.max(p.y, h - 0.06);

    // ---- steps
    const go = this.speed.length();
    const run = THREE.MathUtils.smoothstep(go, WALK, RUN);
    this.stride += (go * dt) / (STRIDE[0] + (STRIDE[1] - STRIDE[0]) * run);
    if (Math.floor(this.stride) !== this.feet) {
      this.feet = Math.floor(this.stride);
      if (go > 0.5) this.onStep?.(0.55 + 0.45 * run);
    }
    this.sway += (Math.min(go / WALK, 1) - this.sway) * ease(dt, 6);
    this.low += ((go > 0.3 ? 0.03 + 0.035 * run : 0) - this.low) * ease(dt, 5);
  }

  /** Along the stones, not through them. */
  private touch() {
    const { x, y, z } = this.position;
    const d = this.solids.distance(this.chest.set(x, y + 1.1, z)) - BODY;
    if (d > 3) return;
    const out = this.solids.outward(this.chest, this.way);
    const flat = Math.hypot(out.x, out.z);
    if (flat < 0.05) return;
    const [ox, oz] = [out.x / flat, out.z / flat];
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

  /** Where the eyes are: they rise and fall with each step, hardly more than one feels. */
  eyes(target: THREE.Vector3, azimuth: number) {
    const a = this.stride * Math.PI;
    const side = Math.sin(a) * 0.018 * this.sway;
    return target.set(
      this.position.x + Math.cos(azimuth) * side,
      this.position.y + EYES - this.low + Math.abs(Math.sin(a)) * this.low * 1.6,
      this.position.z + Math.sin(azimuth) * side,
    );
  }
}
