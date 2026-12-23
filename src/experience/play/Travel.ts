import * as THREE from 'three';
import type { Land } from '../world/Land';
import { towards } from './Flight';
import { EYES } from './Walker';

/** Points along the way. */
const POINTS = 72;
/** A moment to leave and to stop, seconds; metres per second on the way; and more time to go round the craft: seconds per radian beyond the first. */
const PACE = { least: 2.3, speed: 46, round: 0.75 };
/** Share of the way on which one comes down from the pass; the rest is skimmed. */
const SWOOP = 0.72;
/** Metres over the ripples where it goes fastest, on top of the height of the eyes. */
const SKIM = 1;
/** Degrees the picture opens by when it goes fastest: only once one is well on the way, or the craft would seem to draw back. */
const RUSH = 7;
/** The ground under the way, smoothed over this many metres on either side: one floats over the bumps. */
const FLOAT = 16;

const clamp = (x: number) => Math.min(Math.max(x, 0), 1);
const smoother = (x: number) => {
  const t = clamp(x);
  return t * t * t * (t * (6 * t - 15) + 10);
};

/**
 * From the guided visit to the craft, in one movement: down the slope, along
 * the sand, and one stands in front of it. It never leaves the picture; the
 * gaze is handed over to the visitor on the way.
 */
export class Travel {
  readonly eye = new THREE.Vector3();
  /** radians, as in Journey */
  azimuth = 0;
  pitch = 0;
  fov = 50;
  /** 0 leaving .. 1 there */
  share = 1;
  /** metres per second */
  speed = 0;
  /** how long it takes, seconds */
  time = 1;
  private t = 1;
  private length = 1;
  private readonly x = new Float64Array(POINTS + 1);
  private readonly z = new Float64Array(POINTS + 1);
  /** metres travelled at each point, and the height of the eye there */
  private readonly far = new Float64Array(POINTS + 1);
  private readonly y = new Float64Array(POINTS + 1);
  /** where the gaze is from the craft, radians, and the angle of the picture, when one leaves */
  private readonly from = { azimuth: 0, pitch: 0, fov: 50 };

  constructor(private readonly land: Land) {}

  /** From a camera to a place on the sand, `craft` being what one goes to see. */
  begin(camera: THREE.PerspectiveCamera, to: THREE.Vector3, craft: THREE.Vector3) {
    const { x, y, z, far } = this;
    const p = camera.position;
    const d = Math.hypot(to.x - p.x, to.z - p.z);
    const back = Math.max(Math.hypot(to.x - craft.x, to.z - craft.z), 1e-3);
    // it leaves straight ahead and comes in facing the craft
    const [ax, az] = [p.x + (to.x - p.x) * 0.36, p.z + (to.z - p.z) * 0.36];
    const run = Math.min(0.34 * d, 70) / back;
    const [bx, bz] = [to.x + (to.x - craft.x) * run, to.z + (to.z - craft.z) * run];
    for (let i = 0; i <= POINTS; i++) {
      const t = i / POINTS;
      const s = 1 - t;
      const [k0, k1, k2, k3] = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t];
      x[i] = k0 * p.x + k1 * ax + k2 * bx + k3 * to.x;
      z[i] = k0 * p.z + k1 * az + k2 * bz + k3 * to.z;
      far[i] = i ? far[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]) : 0;
    }
    this.length = Math.max(far[POINTS], 1e-3);
    const ground = Float64Array.from(x, (v, i) => this.land.height(v, z[i]));
    const floor = ground.map((_, i) => {
      let [sum, w] = [0, 0];
      for (let j = 0; j <= POINTS; j++) {
        const k = Math.exp(-(((far[j] - far[i]) / FLOAT) ** 2) * 2);
        sum += ground[j] * k;
        w += k;
      }
      // it ends on one's feet: there the ground is the true one
      return sum / w + (ground[i] - sum / w) * THREE.MathUtils.smoothstep(far[i], this.length - 1.5 * FLOAT, this.length);
    });
    const high = p.y - floor[0] - EYES;
    for (let i = 0; i <= POINTS; i++) {
      const s = far[i] / this.length;
      const over = EYES + high * (1 - smoother(s / SWOOP)) + SKIM * Math.sin(Math.PI * s) ** 2 * THREE.MathUtils.smoothstep(this.length, 20, 90);
      y[i] = Math.max(floor[i] + over, ground[i] + Math.min(EYES, over) * 0.8);
    }
    const look = this.toCraft(p, craft);
    const e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
    this.from.azimuth = towards(look.azimuth, -e.y);
    this.from.pitch = e.x - look.pitch;
    this.from.fov = camera.fov;
    const round = Math.abs(towards(Math.atan2(p.x - craft.x, craft.z - p.z), Math.atan2(to.x - craft.x, craft.z - to.z)));
    this.time = PACE.least + this.length / PACE.speed + PACE.round * Math.max(0, round - 1);
    this.t = this.share = this.speed = 0;
    this.eye.copy(p);
    this.azimuth = -e.y;
    this.pitch = e.x;
    this.fov = camera.fov;
  }

  /** Straight to the end. */
  finish() {
    this.t = this.time;
  }

  get over() {
    return this.t >= this.time;
  }

  /** How much of the gaze is already the visitor's, 0..1. */
  get given() {
    return smoother((this.t / this.time - 0.3) / 0.62);
  }

  /** `gaze`: where the visitor will look once there, and the angle of the picture then. */
  step(dt: number, craft: THREE.Vector3, gaze: { azimuth: number; pitch: number; fov: number }) {
    this.t = Math.min(this.t + dt, this.time);
    const t = this.t / this.time;
    const before = this.share;
    this.share = smoother(t ** 0.86);
    this.speed = dt > 0 ? ((this.share - before) * this.length) / dt : 0;
    const { x, y, z, far, eye } = this;
    const at = this.share * this.length;
    let i = 0;
    while (i < POINTS - 1 && far[i + 1] < at) i++;
    const k = clamp((at - far[i]) / Math.max(far[i + 1] - far[i], 1e-6));
    const mix = (v: Float64Array) => {
      // a smooth line through the points
      const [a, b, c, d] = [v[Math.max(i - 1, 0)], v[i], v[i + 1], v[Math.min(i + 2, POINTS)]];
      return b + 0.5 * k * (c - a + k * (2 * a - 5 * b + 4 * c - d + k * (3 * (b - c) + d - a)));
    };
    eye.set(mix(x), mix(y), mix(z));
    const look = this.toCraft(eye, craft);
    const there = this.toCraft(this.v.set(x[POINTS], y[POINTS], z[POINTS]), craft);
    const g = this.given;
    const off = this.from.azimuth;
    this.azimuth = look.azimuth + off + (towards(there.azimuth, gaze.azimuth) - off) * g;
    this.pitch = look.pitch + this.from.pitch + (gaze.pitch - there.pitch - this.from.pitch) * g;
    const { share } = this;
    this.fov = this.from.fov + (gaze.fov - this.from.fov) * smoother(share ** 1.4) + RUSH * Math.min(this.speed / PACE.speed, 1.2) * THREE.MathUtils.smoothstep(share, 0.12, 0.5);
  }

  private readonly v = new THREE.Vector3();

  private toCraft(from: THREE.Vector3, craft: THREE.Vector3) {
    const [x, y, z] = [craft.x - from.x, craft.y - from.y, craft.z - from.z];
    return { azimuth: Math.atan2(x, -z), pitch: Math.atan2(y, Math.hypot(x, z)) };
  }
}
