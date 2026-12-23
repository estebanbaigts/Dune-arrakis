import * as THREE from 'three';
import { smooth, Track } from '../animation/track';
import type { Relief } from '../world/Relief';
import type { Stones } from '../objects/Stones';
import { angle, lay, orient, wideness } from './camera';
import { PASS } from './ornithopter';

const DEG = Math.PI / 180;

/** CAM_Arrival of the Blender scene, in three.js axes. */
const EYE = { x: -1650, z: 2350, height: 1.4 };
const AIM = { x: -1470, z: 1930, height: 6 };
const AIM_AZIMUTH = Math.atan2(AIM.x - EYE.x, EYE.z - AIM.z) / DEG;

/** The sun stands six degrees to the right of the first gaze, over the pass. */
export const SUN_AZIMUTH = AIM_AZIMUTH + 6;
/** Sun height of the reference pictures rendered by Blender. */
export const BLENDER_SUN = 3.5;
/** Sun height: hidden by the dune, then out. */
const SUNRISE = { from: 1.5, to: 4.7 };
/** A tall picture shows the sand at one's feet: more sun, or it stays in the shade of the dune. */
const TALL = 1.0;

const LENS = 28;
/** Metres travelled past the gate at the end of the sequence. */
const BEYOND = 260;

/**
 * Scene 1. Crouched on the sand, one sees the sun come out behind the dune and
 * the word standing on the ridges. Scrolling skims the valley floor, passes
 * under the bar of the middle A, then rises above the pass: the whole erg, and
 * the ornithopter alone on the sand.
 */
export class ArrivalScene {
  // position along the route, as a share of the way to the gate
  private readonly travel = new Track([[0, 0], [0.05, 0.002], [0.22, 0.11], [0.45, 0.46], [0.64, 0.83], [0.77, 1.0], [0.87, 1.1], [0.95, 1.18], [1, 1.2], [1.1, 1.2]]); // it comes to a stop
  private readonly lift = new Track([[0, 1.4], [0.05, 1.4], [0.22, 2.6], [0.45, 6.5], [0.64, 9.5], [0.77, 12], [0.88, 20], [1, 26]]);
  /** the gaze, from the one of the arrival; past the gate it comes to rest on the craft (`route`) */
  private yaw = new Track([[0, 0], [1, 0]]);
  private pitch = this.yaw;
  private readonly lens = new Track([[0, LENS], [0.4, LENS], [0.7, 25], [0.85, 29], [1, PASS.lens]]);
  private readonly sun = new Track([[0, 0], [0.3, 0.5], [0.75, 2.6], [1, 4.2]]);
  private tall = 0;

  /** stops: the eye closes as one comes out of the shade, facing the sun */
  private readonly iris = new Track([[0, 0], [0.45, -0.05], [0.68, -0.3], [0.8, -0.75], [1, PASS.iris]]);

  private readonly start = new THREE.Vector3();
  private readonly gate = new THREE.Vector3();
  private readonly out = new THREE.Vector3();
  private readonly floor: number[] = [];
  private basePitch = 0;
  private length = 800;

  constructor(private readonly relief: Relief) {
    this.start.set(EYE.x, relief.height(EYE.x, EYE.z) + EYE.height, EYE.z);
    const ty = relief.height(AIM.x, AIM.z) + AIM.height;
    this.basePitch = Math.atan2(ty - this.start.y, Math.hypot(AIM.x - EYE.x, AIM.z - EYE.z)) / DEG;
  }

  /** Put the camera at the point of arrival (the only place where the word reads). */
  opening(camera: THREE.PerspectiveCamera) {
    this.tall = TALL * (1 - smooth(0.7, 1.3, camera.aspect));
    camera.fov = angle(camera.aspect, LENS);
    camera.position.copy(this.start);
    orient(camera, AIM_AZIMUTH, this.basePitch);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  }

  /** Route through the middle of the gate, once the stones are in place; at its end the camera looks at the craft, `heart`. */
  route(stones: Stones, heart: THREE.Vector3, aspect: number) {
    const across = new THREE.Vector3(Math.cos(stones.gate.yaw), 0, -Math.sin(stones.gate.yaw));
    this.gate.copy(stones.gate.position).addScaledVector(across, stones.gateOffset(12));
    this.gate.y = 0;
    this.length = Math.hypot(this.gate.x - this.start.x, this.gate.z - this.start.z);
    const az = (AIM_AZIMUTH + 4.5) * DEG;
    this.out.set(this.gate.x + Math.sin(az) * BEYOND, 0, this.gate.z - Math.cos(az) * BEYOND);
    // ground under the route, smoothed so that the camera floats over the bumps
    const step = 6;
    const raw: number[] = [];
    const p = new THREE.Vector3();
    for (let s = 0; s <= this.length + BEYOND + step; s += step) {
      this.along(s, p);
      raw.push(this.relief.height(p.x, p.z));
    }
    this.floor.length = 0;
    for (let i = 0; i < raw.length; i++) {
      let sum = 0;
      let w = 0;
      for (let k = -9; k <= 9; k++) {
        const j = Math.min(Math.max(i + k, 0), raw.length - 1);
        const g = Math.exp(-(k * k) / 32) * (i * step < 60 ? 0.0001 ** Math.min(Math.abs(k), 1) : 1);
        sum += raw[j] * g;
        w += g;
      }
      this.floor.push(Math.max(sum / w, raw[i] - 1.5));
    }
    const k = wideness(aspect);
    const [u, v] = [0, 1].map((i) => PASS.tall[i] + (PASS.wide[i] - PASS.tall[i]) * k);
    const end = lay(this.place(1, p), heart, u, v, angle(aspect, PASS.lens), aspect);
    this.yaw = new Track([[0, 0], [0.12, 0], [0.45, 1.2], [0.7, 4.5], [0.8, 3], [1, end.azimuth - AIM_AZIMUTH]]);
    this.pitch = new Track([[0, 0], [0.2, 0.5], [0.45, 2.2], [0.63, 6.5], [0.74, 6], [0.85, 0.5], [1, end.pitch - this.basePitch]]);
  }

  private along(s: number, target: THREE.Vector3) {
    const t = s / this.length;
    if (t <= 1) return target.lerpVectors(this.start, this.gate, t);
    return target.lerpVectors(this.gate, this.out, (s - this.length) / BEYOND);
  }

  /** Where the eye is at a place of the scene, 0..1. */
  place(p: number, target: THREE.Vector3) {
    if (p <= 0) return target.copy(this.start);
    const t = this.travel.at(p);
    const s = t <= 1 ? t * this.length : this.length + ((t - 1) / 0.2) * BEYOND;
    this.along(s, target);
    const f = Math.min(s / 6, this.floor.length - 1.001);
    const i = Math.floor(f);
    const ground = this.floor[i] + (this.floor[Math.min(i + 1, this.floor.length - 1)] - this.floor[i]) * (f - i);
    target.y = ground + this.lift.at(p);
    return target;
  }

  /** Camera at a place of the scene, 0..1. Pure function: scrubbing is exact both ways. */
  pose(p: number, camera: THREE.PerspectiveCamera) {
    this.place(p, camera.position);
    camera.fov = angle(camera.aspect, this.lens.at(p));
    orient(camera, AIM_AZIMUTH + this.yaw.at(p), this.basePitch + this.pitch.at(p));
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  }

  exposure(p: number) {
    return this.iris.at(p);
  }

  /** Degrees above the horizon. `dawn`: the sunrise of the opening, 0..1; then it climbs as one walks. */
  sunHeight(p: number, dawn: number) {
    const up = 1 - (1 - dawn) ** 2.2;
    const tall = this.tall * (1 - smooth(0.1, 0.8, p));
    return SUNRISE.from + (SUNRISE.to + tall - SUNRISE.from) * up + this.sun.at(p);
  }
}
