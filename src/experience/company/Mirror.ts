import * as THREE from 'three';
import type { Look } from '../../content/looks';
import { PLACE } from '../scenes/ornithopter';
import { angle, lay, orient, wideness } from '../scenes/camera';
import type { Land } from '../world/Land';
import type { Cast } from './Cast';
import { Figure } from './Figure';
import { Shade } from './Shade';

const DEG = Math.PI / 180;
/** Where one stands, from the craft: degrees from the north, metres. */
const SPOT = { around: 301, away: 22 };
/** Where the eye is, from them: degrees from the north, metres in a wide picture and in a tall one, metres over the sand; it looks at that height of theirs; its lens, millimetres. */
const EYE = { around: 326, away: [5.5, 7.3], lift: 0.65, at: 1.02, lens: 50 } as const;
/** Where they stand in the picture, across and down: beside the words in a wide one, over them in a tall one. */
const WIDE = [0.7, 0.53] as const;
const TALL = [0.5, 0.225] as const;
/** They stand a little turned from whoever looks at them, radians. */
const ASIDE = 0.42;
/** How quickly they turn as far as one asked, per second. */
const SOON = 7;
/** Stops, and the height of the sun, degrees. */
export const LIGHT = { exposure: -0.9, sun: 12 };

/** Before one goes to the others: oneself, as they will see one, standing in the desert next to one's craft. */
export class Mirror {
  readonly figure: Figure;
  readonly shade: Shade;
  /** one looks at oneself */
  on = false;
  /** how far one turned them, radians, and how far they have turned */
  private asked = 0;
  private turned = 0;
  private look: Look | null = null;
  private readonly at = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();
  private readonly to = new THREE.Vector3();

  constructor(private readonly land: Land, uniforms: Record<string, THREE.IUniform>, box: THREE.BoxGeometry, private readonly cast: Cast) {
    this.figure = new Figure(uniforms, cast.phone);
    this.shade = new Shade({ ...uniforms, ...this.figure.shadow, ...this.figure.glow }, 'figure', box);
    const place = (from: { x: number; z: number }, around: number, away: number, target: THREE.Vector3) => target.set(from.x + Math.sin(around * DEG) * away, 0, from.z - Math.cos(around * DEG) * away);
    place(PLACE, SPOT.around, SPOT.away, this.at);
    this.at.y = land.height(this.at.x, this.at.z);
  }

  /** They look like that, as soon as it is there: what one saw stays until then. */
  async wear(look: Look) {
    this.look = look;
    const kind = await this.cast.call(look.who);
    if (this.look !== look) return; // one has changed one's mind
    this.figure.wear(look.cloak);
    this.figure.dress(kind);
  }

  /** One turns them, radians. */
  turn(by: number) {
    this.asked += by;
  }

  open() {
    this.on = true;
    this.asked = this.turned = 0;
    this.figure.appear();
    this.step(0);
  }

  close() {
    this.on = this.figure.group.visible = this.shade.mesh.visible = false;
    this.look = null;
  }

  step(dt: number) {
    this.turned += (this.asked - this.turned) * (1 - Math.exp(-dt * SOON));
    const { x, z } = this.at;
    const gaze = EYE.around * DEG;
    this.figure.step(dt, { at: [x, z], speed: [0, 0], azimuth: gaze + ASIDE + this.turned, pitch: 0, high: 0, kneels: false, perch: null }, this.land, gaze);
  }

  /** The eye that looks at them. */
  aim(camera: THREE.PerspectiveCamera) {
    const { at, eye, to, land } = this;
    const k = wideness(camera.aspect);
    const mix = (tall: number, wide: number) => tall + (wide - tall) * k;
    const away = mix(EYE.away[1], EYE.away[0]);
    eye.set(at.x + Math.sin(EYE.around * DEG) * away, 0, at.z - Math.cos(EYE.around * DEG) * away);
    eye.y = Math.max(land.height(eye.x, eye.z) + 0.5, at.y + EYE.lift);
    camera.position.copy(eye);
    camera.fov = angle(camera.aspect, EYE.lens);
    const { azimuth, pitch } = lay(eye, to.set(at.x, at.y + EYE.at, at.z), mix(TALL[0], WIDE[0]), mix(TALL[1], WIDE[1]), camera.fov, camera.aspect);
    orient(camera, azimuth, pitch);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  }

  dispose() {
    this.figure.dispose();
    this.shade.dispose();
  }
}
