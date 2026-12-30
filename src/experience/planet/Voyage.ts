import * as THREE from 'three';
import type { Region } from '../../content/regions';
import { KM, toward, type Planet } from './Planet';

const { clamp, lerp } = THREE.MathUtils;
const RAD = Math.PI / 180;
/** Slow at both ends. */
const smooth = (x: number) => {
  const t = clamp(x, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
};

/** Where one first sees it from: degrees, radii from its middle; how near and how far one may go; how wide one sees, degrees. */
const FIRST = { lat: 12, lon: 28, far: 5 } as const;
const REACH = { near: 1.32, far: 8, pole: 84, back: 3.4 } as const;
const WIDE = 26;
/** From space: how many times too high its relief is, how thick its air, the exposure; where the sun stands, degrees north and west of the eye. */
const SPACE = { tall: 8, thin: 1, stops: 1.2, sun: [20, 42] } as const;
/** Seconds it takes to go down to a region. */
const DOWN = 5.2;
/** Left alone for so long, seconds, it turns by itself, degrees per second. */
const IDLE = { after: 4, soon: 3, fast: 0.9 } as const;
/** How soon the camera is where it is wanted, per second. */
const SOON = 4.5;

/** The camera around Ocrane: it turns, comes closer, goes down to a region and back. */
export class Voyage {
  /** the region one is in, or on the way to or from */
  name: Region | null = null;
  /** 0..1: the way down to it */
  along = 0;
  /** no movement but what one asks for */
  calm = false;
  /** how far the planet stands from the middle of the picture, to leave room for the words: shares of its width and height; over a region it fills the picture */
  private readonly aside = { x: 0, y: 0 };
  /** how many times farther one stands for it to fit there */
  private room = 1;
  private lat: number = FIRST.lat;
  private lon: number = FIRST.lon;
  private far: number = FIRST.far;
  private readonly want = { lat: FIRST.lat as number, lon: FIRST.lon as number, far: FIRST.far as number };
  /** over a region: how far one leans aside, up, and in, and how far one wants to */
  private readonly lean = { x: 0, y: 0, near: 0 };
  private readonly wish = { x: 0, y: 0, near: 0 };
  private back = false;
  private sought: Region | null = null;
  private rest = 9;
  private arrived: (() => void) | null = null;
  private left: (() => void) | null = null;
  private readonly sun = new THREE.Vector3();

  constructor(private readonly planet: Planet, readonly camera: THREE.PerspectiveCamera) {}

  /** Where the planet stands when one first sees it, 0..1 from the left and from the top of the picture, and its radius, share of its height. */
  frame(x: number, y: number, radius: number) {
    Object.assign(this.aside, { x: x - 0.5, y: y - 0.5 });
    const lens = 2 * radius * Math.tan((WIDE / 2) * RAD);
    this.room = (Math.hypot(1, 1 / lens) - 1) / (FIRST.far - 1);
  }

  /** The camera is on its way, and listens to nobody. */
  get busy() {
    return this.back || (this.name !== null && this.along < 1);
  }

  /** A drag of so many pixels. */
  turn(dx: number, dy: number) {
    if (this.busy) return;
    const { want, wish } = this;
    if (this.name) {
      wish.x = clamp(wish.x - dx * 0.0016, -1, 1);
      wish.y = clamp(wish.y + dy * 0.002, -1, 1);
      return;
    }
    const k = 0.075 * Math.max(this.far - 1, 0.25);
    want.lon -= dx * k * 1.2;
    want.lat = clamp(want.lat + dy * k, -REACH.pole, REACH.pole);
    this.rest = 0;
  }

  /** So many times farther. */
  zoom(k: number) {
    if (this.busy) return;
    if (this.name) this.wish.near = clamp(this.wish.near - Math.log(k) * 0.9, -0.4, 1);
    else this.want.far = clamp(1 + (this.want.far - 1) * k, REACH.near, REACH.far);
    this.rest = 0;
  }

  /** It turns to show a region. */
  face(name: Region) {
    if (this.busy || this.name || this.sought) return;
    const r = this.planet.regions[name];
    this.want.lat = r.lat * 0.92;
    this.want.lon = r.lon + 360 * Math.round((this.want.lon - r.lon) / 360);
    this.rest = 0;
  }

  /** Down to a region: it turns towards it while its files come. False: one had already asked for something else. */
  async visit(name: Region) {
    if (this.busy || this.sought || this.name === name) return false;
    if (this.name) await this.leave();
    this.face(name);
    this.sought = name;
    try {
      await this.planet.show(name);
    } finally {
      this.sought = null;
    }
    Object.assign(this.lean, { x: 0, y: 0, near: 0 });
    Object.assign(this.wish, { x: 0, y: 0, near: 0 });
    this.name = name;
    this.along = this.calm ? 1 : 0;
    if (!this.calm) await new Promise<void>((done) => (this.arrived = done));
    return true;
  }

  /** Back up to space. */
  async leave() {
    if (!this.name || this.busy) return;
    const r = this.planet.regions[this.name];
    this.lat = this.want.lat = r.lat * 0.92;
    this.lon = this.want.lon = r.lon;
    this.far = this.want.far = REACH.back;
    this.back = true;
    if (this.calm) this.along = 0;
    await new Promise<void>((done) => (this.left = done));
  }

  step(dt: number) {
    const { planet, camera, lean, wish, want } = this;
    const k = this.calm ? 1 : 1 - Math.exp(-dt * SOON);
    this.lat += (want.lat - this.lat) * k;
    this.lon += (want.lon - this.lon) * k;
    this.far += (want.far - this.far) * k;
    this.rest += dt;
    if (!this.name && !this.sought && !this.calm && this.rest > IDLE.after) want.lon -= dt * IDLE.fast * Math.min((this.rest - IDLE.after) / IDLE.soon, 1);

    const wide = camera.aspect;
    const far = 1 + (this.far - 1) * this.room;
    const eye = toward(this.lat, this.lon, far);
    const to = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    this.sun.copy(toward(SPACE.sun[0], this.lon - SPACE.sun[1]));
    let beside = 1;
    let [fov, tall, thin, stops]: number[] = [WIDE, SPACE.tall, SPACE.thin, SPACE.stops];
    if (this.name) {
      this.along = clamp(this.along + ((this.back ? -1 : 1) * dt) / DOWN, 0, 1);
      const r = planet.regions[this.name];
      const t = smooth(this.along);
      const low = smooth((this.along - 0.12) / 0.88);
      for (const s of ['x', 'y', 'near'] as const) lean[s] += (wish[s] - lean[s]) * k;
      // from there one may lean to each side, look farther or straight down, and come closer
      const middle = new THREE.Vector3(...r.middle);
      const [from, there] = [new THREE.Vector3(...r.eye), new THREE.Vector3(...r.to)];
      const size = r.wide / KM;
      const ahead = there.clone().sub(from);
      ahead.addScaledVector(middle, -ahead.dot(middle)).normalize();
      const right = ahead.clone().cross(middle);
      from
        .addScaledVector(right, lean.x * 0.2 * size)
        .addScaledVector(middle, (lean.y * 0.1 - Math.max(lean.near, 0) * 0.13 - Math.min(lean.near, 0) * 0.25) * size)
        .addScaledVector(ahead, (lean.near * 0.13 + lean.y * 0.1) * size);
      there.addScaledVector(right, lean.x * 0.12 * size).addScaledVector(ahead, lean.near * 0.1 * size);
      const over = from.clone().normalize();
      const high = Math.exp(lerp(Math.log(far - 1), Math.log(from.length() - 1), t));
      eye.normalize().lerp(over, t).normalize().multiplyScalar(1 + high);
      to.copy(there).multiplyScalar(low);
      if (this.along === 1) up.copy(over);
      else up.lerp(ahead.add(over), low).normalize();
      this.sun.lerp(new THREE.Vector3(...r.sun), t).normalize();
      fov = lerp(fov, (2 * Math.atan(18 / r.lens / Math.max(wide, 1.15))) / RAD, t);
      [tall, thin, stops] = [lerp(tall, r.tall, t), lerp(thin, r.thin, t), lerp(stops, r.stops, t)];
      beside = 1 - low;
      planet.grown = smooth((this.along - 0.22) / 0.5);
      if (this.back && this.along === 0) {
        this.back = false;
        this.name = null;
        this.rest = 0;
        void planet.show(null);
        this.left?.();
        this.left = null;
      } else if (this.along === 1) {
        this.arrived?.();
        this.arrived = null;
      }
    }
    planet.set(this.sun, tall, thin, stops);
    camera.position.copy(eye);
    camera.up.copy(up);
    camera.lookAt(to);
    camera.fov = fov;
    camera.near = Math.max((eye.length() - 1) * 0.15, 0.002);
    camera.far = eye.length() + 1.2;
    camera.setViewOffset(wide, 1, -this.aside.x * beside * wide, -this.aside.y * beside, wide, 1); // it works out the lens too
    camera.updateMatrixWorld();
  }
}
