import * as THREE from 'three';
import { Track } from '../animation/track';
import type { Land } from '../world/Land';
import { angle, lay, orient, wideness } from './camera';

const DEG = Math.PI / 180;

/** Where the ornithopter waits: a flat of the ground below the pass. Axes of three.js; heading 0 is the north, a quarter turn the east. */
export const PLACE = { x: -1128, z: 1232, heading: 292 * DEG };
/** From the sand to the middle of the craft, metres. */
const MIDDLE = 2.5;

/** The end of the first scene: the craft stands clear of the words, on their right or above them. */
export const PASS = { lens: 35, iris: -1, wide: [0.65, 0.61], tall: [0.5, 0.44] } as const;

/** The craft, as the camera aims at it. */
export const heart = (land: Land) => new THREE.Vector3(PLACE.x, land.height(PLACE.x, PLACE.z) + MIDDLE, PLACE.z);

/**
 * Scene 2. From the pass one sees the ornithopter, alone on the sand under the
 * sun. Scrolling slides down the slope towards it, against the light, skims the
 * sand around its nose and stops where the sun lights every plate of its hull.
 */
export class OrnithopterScene {
  /** around the craft: degrees from the north, metres; metres over the sand */
  private around!: Track;
  private away!: Track;
  private lift!: Track;
  private readonly lens = new Track([[0, PASS.lens], [0.5, 31], [1, 34]]);
  /** the craft in the picture, across and down, in a tall one and in a wide one */
  private readonly across = [new Track([[0, PASS.tall[0]], [1, 0.5]]), new Track([[0, PASS.wide[0]], [0.12, PASS.wide[0]], [0.5, 0.5], [0.8, 0.54], [1, 0.62]])];
  private readonly down = [new Track([[0, PASS.tall[1]], [0.12, PASS.tall[1]], [0.5, 0.5], [1, 0.38]]), new Track([[0, PASS.wide[1]], [0.12, PASS.wide[1]], [0.5, 0.56], [1, 0.47]])];
  /** a tall picture is narrow: it ends farther away, nearer the nose, to hold all of the craft; metres, degrees */
  private readonly tall = { away: new Track([[0, 0], [0.5, 0], [1, 7]]), around: new Track([[0, 0], [0.7, 0], [1, -10]]) };
  /** stops: against the sun, then with it */
  private readonly iris = new Track([[0, PASS.iris], [0.45, -1.02], [0.74, -0.6], [1, -0.56]]);
  private readonly heart: THREE.Vector3;

  constructor(private readonly land: Land) {
    this.heart = heart(land);
  }

  /** `from`: where the first scene leaves the camera. */
  follow(from: THREE.Vector3) {
    const [x, z] = [from.x - this.heart.x, from.z - this.heart.z];
    const a = (Math.atan2(x, -z) / DEG + 360) % 360;
    const d = Math.hypot(x, z);
    const h = from.y - this.land.height(from.x, from.z);
    this.around = new Track([[0, a], [0.14, a], [0.46, 214], [0.7, 262], [0.88, 312], [1, 329]]);
    this.away = new Track([[0, d], [0.1, d - 3], [0.44, 86], [0.64, 44], [0.82, 31], [1, 28]]);
    this.lift = new Track([[0, h], [0.1, h - 0.4], [0.44, 9.5], [0.64, 3.6], [0.82, 2.1], [1, 1.9]]);
  }

  /** Camera at a place of the scene, 0..1. */
  pose(q: number, camera: THREE.PerspectiveCamera) {
    const k = wideness(camera.aspect);
    const a = (this.around.at(q) + this.tall.around.at(q) * (1 - k)) * DEG;
    const d = this.away.at(q) + this.tall.away.at(q) * (1 - k);
    const p = camera.position;
    p.set(this.heart.x + Math.sin(a) * d, 0, this.heart.z - Math.cos(a) * d);
    p.y = this.land.height(p.x, p.z) + this.lift.at(q);
    camera.fov = angle(camera.aspect, this.lens.at(q));
    const at = (t: Track[]) => t[0].at(q) + (t[1].at(q) - t[0].at(q)) * k;
    const to = lay(p, this.heart, at(this.across), at(this.down), camera.fov, camera.aspect);
    orient(camera, to.azimuth, to.pitch);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  }

  exposure(q: number) {
    return this.iris.at(q);
  }
}
