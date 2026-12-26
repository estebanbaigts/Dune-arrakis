import * as THREE from 'three';
import type { Look } from '../../content/looks';
import type { Journey } from '../play/Journey';
import { EYES } from '../play/Walker';
import type { Land } from '../world/Land';
import type { Cast } from './Cast';
import { Figure } from './Figure';
import type { Limb } from './Limbs';
import { Handful } from './Handful';
import { Shade } from './Shade';

/**
 * One's eyes are that far ahead of one's heart, metres, as one looks straight ahead; how much farther as one looks down at
 * one's feet.
 */
export const SIGHT = { ahead: 0.13, leans: 0.17 };
/** One sees nothing of oneself higher in the picture than so far under the horizon, radians. */
const BELOW = 0.62;

/** Around one's eyes, metres; around the whole of someone whose body has not come yet. */
const [HEAD, ALONE] = [0.15, 0.24];

/** Oneself, seen through one's own eyes: one of the three, from the neck down, and the whole of their shadow. */
export class Own {
  readonly figure: Figure;
  readonly shade: Shade;
  /** what is in one's hand */
  readonly handful: Handful;
  /** one is on foot */
  on = false;
  /** it did, since it was last drawn */
  moved = false;
  private look: Look | null = null;
  private readonly frustum = new THREE.Frustum();
  private readonly m = new THREE.Matrix4();
  private readonly v = new THREE.Vector3();
  private readonly ball = new THREE.Sphere(new THREE.Vector3(), 1.2);

  constructor(private readonly land: Land, uniforms: Record<string, THREE.IUniform>, box: THREE.BoxGeometry, private readonly cast: Cast) {
    this.figure = new Figure(uniforms, cast.phone, true);
    this.shade = new Shade({ ...uniforms, ...this.figure.shadow, ...this.figure.glow }, 'figure', box);
    this.handful = new Handful({ ...uniforms, ...this.figure.shadow }, cast.phone);
  }

  /** One looks like that, as soon as it is there. */
  async wear(look: Look) {
    if (this.look?.who === look.who && this.look.cloak === look.cloak) return;
    this.look = look;
    try {
      const kind = await this.cast.call(look.who);
      if (this.look !== look) return; // one has changed one's mind
      this.figure.wear(look.cloak);
      if (this.figure.kind === kind) return;
      kind.approach();
      this.figure.dress(kind);
      await this.cast.ready(this.figure);
    } catch (e) {
      if (this.look === look) this.look = null; // will be asked for again
      throw e;
    }
  }

  /** A moment further: one's body is where one's eyes are. */
  step(dt: number, journey: Journey) {
    const { mode, walker, gather, azimuth } = journey;
    const { scoop } = gather;
    const pitch = mode === 'kneeling' ? -0.9 : journey.pitch;
    const was = this.on;
    this.on = this.figure.ready && (mode === 'walking' || mode === 'kneeling');
    if (!this.on) return this.handful.hide();
    if (!was) this.figure.appear();
    this.moved = true;
    const { x, z } = walker.position;
    this.at.set(x, z);
    const down = Math.max(-Math.sin(pitch), 0);
    const back = SIGHT.ahead + SIGHT.leans * down;
    this.figure.tall = EYES;
    this.figure.step(dt, { at: [x - back * Math.sin(azimuth), z + back * Math.cos(azimuth)], speed: [walker.speed.x, walker.speed.y], azimuth, pitch, high: journey.raised, kneels: mode === 'kneeling', perch: null }, this.land, azimuth, mode === 'kneeling' && !gather.near ? { at: gather.palm(this.v), roll: scoop.roll, curl: scoop.curl, tip: scoop.tip } : null);
    if (gather.grip === 'digs') this.handful.step(dt, this.figure.palm(this.m), scoop, gather.rich, this.v.y - scoop.high);
    else this.handful.hide();
  }

  /** One's own body as it would be if one stood there; and one's eyes, which are a little ahead of it. */
  limbs({ x, y, z }: Readonly<THREE.Vector3>): readonly Limb[] {
    const { body, figure, on } = this;
    const all = on ? figure.limbs() : [];
    const [dx, dz] = [x - this.at.x, z - this.at.y];
    body.length = all.length + 1;
    all.forEach(({ a, b, r }, i) => {
      const limb = (body[i] ??= { a: new THREE.Vector3(), b: new THREE.Vector3(), r });
      limb.a.copy(a).setX(a.x + dx).setZ(a.z + dz);
      limb.b.copy(b).setX(b.x + dx).setZ(b.z + dz);
      limb.r = r;
    });
    const eyes = (body[all.length] ??= { a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0 });
    const low = on ? figure.group.position.y : y;
    eyes.r = on ? HEAD : ALONE;
    eyes.a.set(x, low + (on ? EYES : 0.4), z);
    eyes.b.set(x, low + EYES, z);
    return body;
  }
  /** One is pushed so far aside, metres. */
  carry(dx: number, dz: number) {
    const { position } = this.figure.group;
    this.at.set(this.at.x + dx, this.at.y + dz);
    [position.x, position.z] = [position.x + dx, position.z + dz];
    this.figure.waist.x += dx;
    this.figure.waist.z += dz;
    this.figure.group.updateMatrixWorld(true);
  }
  private readonly body: Limb[] = [];
  /** where one stood as it was last put there, east and south */
  private readonly at = new THREE.Vector2();

  /** Something of it is in the picture: of oneself, of one's shadow. */
  seen(camera: THREE.PerspectiveCamera, sun: THREE.Vector3) {
    const { frustum, m, ball, figure } = this;
    const half = THREE.MathUtils.degToRad(camera.fov / 2);
    const pitch = Math.asin(THREE.MathUtils.clamp(-camera.matrixWorld.elements[9], -1, 1));
    const self = pitch - half < -BELOW;
    frustum.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let shadow = self;
    // along the way of the light, down to the sand
    const long = 1.9 / Math.max(sun.y, 0.08);
    for (let i = 0; i <= 4 && !shadow; i++) {
      ball.center.copy(figure.waist).addScaledVector(sun, -(i / 4) * long);
      ball.center.y = this.land.height(ball.center.x, ball.center.z, figure.waist.y);
      shadow = frustum.intersectsSphere(ball);
    }
    return { self, shadow };
  }

  dispose() {
    this.figure.dispose();
    this.shade.dispose();
    this.handful.dispose();
  }
}
