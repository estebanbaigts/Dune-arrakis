import * as THREE from 'three';
import { Arm, type Armoury } from '../arms/Arm';
import { Bearing } from '../arms/Bearing';
import type { Look } from '../../content/looks';
import type { Journey } from '../play/Journey';
import { EYES } from '../play/Walker';
import type { Land } from '../world/Land';
import type { Cast } from './Cast';
import { Figure, STILL } from './Figure';
import type { Limb } from './Limbs';
import { Handful } from './Handful';
import { Shade } from './Shade';

/**
 * One's eyes are that far ahead of one's heart, metres, as one looks straight ahead; how much farther as one looks down at
 * one's feet.
 */
export const SIGHT = { ahead: 0.13, leans: 0.17 };
/** Down on one knee one is bent double, and one's body stays behind one's eyes: how far those are ahead of the joint of one's head, metres. */
const BOWED = 0.1;
/** With an arm in one's hands, one leans over it: metres. */
const OVER = 0.02;
/** One sees nothing of oneself higher in the picture than so far under the horizon, radians. */
const BELOW = 0.62;

const NOWHERE: Readonly<THREE.Vector3> = new THREE.Vector3();
/** One's eye must be out of one's hood before one sees it, metres. */
const OUT = 0.9;
/** Around one's eyes, metres; around the whole of someone whose body has not come yet. */
const [HEAD, ALONE] = [0.15, 0.24];

/** Oneself, seen through one's own eyes: one of the three, from the neck down, and the whole of their shadow. */
export class Own {
  readonly figure: Figure;
  readonly shade: Shade;
  /** the whole of oneself, as others see one, for whoever dies on foot: their eye leaves them; it is there now */
  readonly whole: Figure;
  readonly under: Shade;
  parted = false;
  /** what is in one's hand */
  readonly handful: Handful;
  /** one is on foot */
  on = false;
  /** it did, since it was last drawn */
  moved = false;
  /** the arm in one's hands, and how one holds it; one looks through its glass: nothing of oneself is seen */
  readonly bearing = new Bearing();
  armed = false;
  private glass = false;
  private look: Look | null = null;
  private readonly frustum = new THREE.Frustum();
  private readonly m = new THREE.Matrix4();
  private readonly v = new THREE.Vector3();
  private readonly ball = new THREE.Sphere(new THREE.Vector3(), 1.2);

  constructor(private readonly land: Land, private readonly uniforms: Record<string, THREE.IUniform>, box: THREE.BoxGeometry, private readonly cast: Cast) {
    this.figure = new Figure(uniforms, cast.phone, true);
    this.shade = new Shade({ ...uniforms, ...this.figure.shadow, ...this.figure.glow }, 'figure', box);
    this.whole = new Figure(uniforms, cast.phone);
    this.under = new Shade({ ...uniforms, ...this.whole.shadow, ...this.whole.glow }, 'figure', box);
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
      this.whole.wear(look.cloak);
      if (this.figure.kind === kind) return;
      kind.approach();
      this.figure.dress(kind);
      this.whole.dress(kind);
      await this.cast.ready(this.figure);
      await this.cast.ready(this.whole);
    } catch (e) {
      if (this.look === look) this.look = null; // will be asked for again
      throw e;
    }
  }

  /** One may carry one of those from now on. */
  equip(armoury: Armoury) {
    const { figure, uniforms } = this;
    this.whole.arm = new Arm(armoury, { ...uniforms, ...this.whole.shadow, ...this.whole.glow });
    figure.arm = new Arm(armoury, { ...uniforms, ...figure.shadow, ...figure.glow });
    return figure.arm;
  }

  /** What one holds, before one's body is put behind it. */
  private bear(dt: number, { arms, eye, turned, walker, calm }: Journey) {
    const { figure: { arm }, bearing } = this;
    this.armed = this.on && !!arm && !!arms && arms.out > 0;
    if (!this.armed) return arm?.hide();
    this.glass = arms!.glass > 0.5;
    const { stride, swing } = walker;
    bearing.step(dt, arms!, eye, turned, stride, swing, true, calm);
    arm!.show(arms!.kind, 0);
    arm!.put(bearing.matrix);
    arm!.move(dt, arms!, bearing.store, bearing.gone, arms!.heat, arms!.pulled);
  }

  /** A moment further: one's body is where one's eyes are. */
  step(dt: number, journey: Journey) {
    const { mode, walker, gather, azimuth } = journey;
    const { scoop } = gather;
    const pitch = mode === 'kneeling' ? -0.9 : journey.pitch;
    const was = this.on;
    this.rode &&= this.rides;
    this.rides = false;
    this.on = this.figure.ready && (mode === 'walking' || mode === 'kneeling') && !journey.parts && !journey.rises;
    this.fall(dt, journey);
    this.bear(dt, journey);
    if (!this.on) return this.handful.hide();
    if (!was) this.figure.appear();
    this.moved = true;
    const { x, z } = walker.position;
    this.at.set(x, z);
    const down = Math.max(-Math.sin(pitch), 0);
    const armed = this.armed ? this.bearing.share : 0;
    const { x: left, z: ahead, w: low } = this.figure.bowed(this.bow);
    const back = THREE.MathUtils.lerp(THREE.MathUtils.lerp(SIGHT.ahead, OVER, armed) + SIGHT.leans * down, ahead + BOWED, low);
    const [sin, cos] = [Math.sin(azimuth), Math.cos(azimuth)];
    this.figure.tall = EYES;
    this.figure.step(dt, { at: [x - back * sin + low * left * cos, z + back * cos + low * left * sin], speed: [walker.speed.x, walker.speed.y], azimuth, pitch, high: journey.raised, kneels: mode === 'kneeling', soft: journey.soft }, this.land, azimuth, mode === 'kneeling' && !gather.near ? { at: gather.palm(this.v), roll: scoop.roll, curl: scoop.curl, tip: scoop.tip } : null, STILL, this.armed ? this.bearing : null);
    if (gather.grip === 'digs') this.handful.step(dt, this.figure.palm(this.m), scoop, gather.rich, this.v.y - scoop.high);
    else this.handful.hide();
  }

  /** One dies on foot: seen from where one's eye goes. */
  private fall(dt: number, { parts, harm, walker, eye, azimuth, raised, arms, garage, pitch: gaze, aside }: Journey) {
    const { whole } = this;
    const was = this.parted;
    this.parted = parts && whole.ready && Math.hypot(eye.x - walker.position.x, eye.z - walker.position.z) > OUT;
    if (!this.parted) return this.ride(dt, { garage, azimuth, pitch: gaze, aside, arms }, was);
    if (!was) whole.appear();
    this.moved = true;
    const { x, z } = walker.position;
    whole.die(dt, { at: [x, z], speed: [0, 0], azimuth, pitch: 0, high: raised, kneels: false }, this.land, harm.out!);
    const { arm } = whole;
    if (!arm || !arms?.ready) return;
    arm.show(arms.kind, 0);
    arm.put(whole.back());
    arm.move(dt, { kind: arms.kind, out: 0, aim: 0, low: 1, loading: null, since: Infinity, shots: arms.shots, charge: arms.charge }, NOWHERE, false, 0, false);
  }

  /** One rides: one sees oneself from behind, on the machine. */
  private ride(dt: number, { garage, azimuth, pitch, aside, arms }: Pick<Journey, 'garage' | 'azimuth' | 'pitch' | 'aside' | 'arms'>, was: boolean) {
    const { whole } = this;
    const { arm } = whole;
    const on = garage?.on ?? null;
    this.rides = on !== null && whole.ready;
    if (!on || !this.rides) return arm?.hide();
    if (was || !this.rode) whole.appear();
    this.rode = this.rides;
    this.moved = true;
    whole.sit(dt, on.ride, on.drive, azimuth + aside.azimuth, pitch + aside.pitch);
    if (!arm || !arms?.ready) return;
    arm.show(arms.kind, 0);
    arm.put(whole.back());
    arm.move(dt, { kind: arms.kind, out: 0, aim: 0, low: 1, loading: null, since: Infinity, shots: arms.shots, charge: arms.charge }, NOWHERE, false, 0, false);
  }
  /** one's whole body is on a machine of the sand; it was a moment ago */
  rides = false;
  private rode = false;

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
    if (this.armed) this.figure.arm!.carry(dx, dz);
    const { position } = this.figure.group;
    this.at.set(this.at.x + dx, this.at.y + dz);
    [position.x, position.z] = [position.x + dx, position.z + dz];
    this.figure.waist.x += dx;
    this.figure.waist.z += dz;
    this.figure.group.updateMatrixWorld(true);
  }
  private readonly body: Limb[] = [];
  private readonly bow = new THREE.Vector4();
  /** where one stood as it was last put there, east and south */
  private readonly at = new THREE.Vector2();

  /** Something of it is in the picture: of oneself, of one's shadow. */
  seen(camera: THREE.PerspectiveCamera, sun: THREE.Vector3) {
    const { frustum, m, ball, figure } = this;
    const half = THREE.MathUtils.degToRad(camera.fov / 2);
    const pitch = Math.asin(THREE.MathUtils.clamp(-camera.matrixWorld.elements[9], -1, 1));
    const self = this.armed ? !this.glass : pitch - half < -BELOW;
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
    this.whole.dispose();
    this.under.dispose();
    this.figure.dispose();
    this.shade.dispose();
    this.handful.dispose();
  }
}
