import * as THREE from 'three';
import type { Figure } from '../company/Figure';
import type { Body } from '../core/Temporal';
import type { Obstacle } from '../play/Walker';
import type { Solids } from '../play/Solids';
import type { Land } from '../world/Land';
import { Cannon } from './Cannon';
import { Drive, KINDS, NOTHING, type Ask, type Kind } from './Drive';
import { Make, Ride } from './Ride';

/** One gets on from no farther than this from its sides, metres; and off beside it, so far from its middle. */
const REACH = 1.9;
const BESIDE: Record<Kind, number> = { lame: 1.15, rafale: 2.05 };
/** The room each takes, metres: half its length and half its width; the balls that bump into what stands there: how far ahead, how high, how large. */
const ROOM: Record<Kind, { long: number; wide: number }> = { lame: { long: 1.95, wide: 0.5 }, rafale: { long: 2.6, wide: 1.3 } };
const BUMPS: Record<Kind, { ahead: readonly number[]; high: number; reach: number }> = {
  lame: { ahead: [1.45, 0.1, -1.35], high: 0.7, reach: 0.5 },
  rafale: { ahead: [1.45, 0, -1.4], high: 0.85, reach: 1.15 },
};
/** Where each waits for whoever begins: around the heart of the craft, from its nose, radians, and how far, metres; how it is turned, from the heading of the craft. */
const BERTHS: Record<Kind, { round: number; away: number; turned: number }> = {
  lame: { round: 1.13, away: 12.6, turned: 0.5 },
  rafale: { round: 1.55, away: 14.4, turned: 0.42 },
};
/** Free of stones and of whatever stands there, so far around each, metres. */
const CLEAR = 3.2;
/** One that was left farther than this from oneself, metres, goes back to where it waits; looked at every so many seconds. */
const LOST = { away: 420, every: 1.5 } as const;
/** Farther than that, metres, nobody sees one. */
const UNSEEN = 1800;
/** What is lost of its speed when it may not go farther. */
const BACK = 0.25;

/** A machine of the sand: how it goes, what one sees of it, its two guns. */
export interface Machine {
  readonly kind: Kind;
  readonly drive: Drive;
  readonly ride: Ride;
  readonly cannon: Cannon;
}

/** One of one's own two machines, and where it waits. */
export interface Mount extends Machine {
  readonly home: { x: number; z: number; heading: number };
}

/** The room one takes, for whoever walks or drives by. */
export const roomOf = ({ kind, drive }: Machine): Obstacle => ({ x: drive.x, z: drive.z, heading: drive.heading, long: ROOM[kind].long + 0.25, wide: ROOM[kind].wide + 0.25 });

const v = new THREE.Vector3();
const w = new THREE.Vector3();

/** The two machines of the sand one may ride: the Blade and the Gale. They wait beside the craft. */
export class Garage {
  readonly solid = new THREE.Group();
  readonly air = new THREE.Group();
  readonly mounts: readonly Mount[];
  /** the one that carries one */
  on: Mount | null = null;
  /** how hard it has just run into something, metres per second, for one picture */
  hit = 0;
  /** nearer than walls, metres (Walker.walls); nobody rides in there */
  shut: ((at: Readonly<THREE.Vector3>) => boolean) | null = null;
  private since = 0;

  static async load(base: string, uniforms: Record<string, THREE.IUniform>, land: Land, solids: Solids, phone: boolean) {
    const makes: Make[] = [];
    for (const kind of KINDS) makes.push(await Make.load(base, kind, phone));
    return new Garage(makes, uniforms, land, solids, phone);
  }

  private constructor(readonly makes: readonly Make[], private readonly uniforms: Record<string, THREE.IUniform>, private readonly land: Land, private readonly solids: Solids, private readonly phone: boolean) {
    this.mounts = makes.map((make) => ({ ...this.build(make.kind), home: { x: 0, z: 0, heading: 0 } }));
  }

  /** One more of that kind, for oneself or for somebody else. */
  build(kind: Kind): Machine {
    const make = this.makes.find((m) => m.kind === kind)!;
    // on the floor it stands on, where there are several
    const drive: Drive = new Drive(make.rules, (x, z) => this.land.height(x, z, drive ? drive.y + 1.5 : undefined));
    const cannon = new Cannon(kind);
    const ride = new Ride(make, this.uniforms, this.land, cannon, this.box, this.phone);
    this.solid.add(ride.group);
    this.air.add(ride.shade.mesh);
    return { kind, drive, ride, cannon };
  }
  private readonly box = new THREE.BoxGeometry(1, 1, 1);

  /** Both wait beside a craft that stands there, on that side of it: 1, its right. */
  park(at: Readonly<{ x: number; z: number }>, heading: number, side: number) {
    this.on = null;
    for (const m of this.mounts) {
      const { round, away, turned } = BERTHS[m.kind];
      const a = heading + side * round;
      Object.assign(m.home, { x: at.x + Math.sin(a) * away, z: at.z - Math.cos(a) * away, heading: heading + side * turned });
      this.back(m);
    }
  }

  /** Both wait there, on the side where there is room for them: false if there is none. */
  settle(at: Readonly<{ x: number; z: number }>, heading: number, hulls: readonly Obstacle[]) {
    const side = [1, -1].find((k) =>
      KINDS.every((kind) => {
        const { round, away } = BERTHS[kind];
        const a = heading + k * round;
        v.set(at.x + Math.sin(a) * away, 0, at.z - Math.cos(a) * away);
        v.y = this.land.height(v.x, v.z) + 1;
        return this.solids.distance(v) > CLEAR && !this.shut?.(v) && hulls.every((o) => Math.hypot(o.x - v.x, o.z - v.z) > CLEAR + o.long);
      }),
    );
    if (side) this.park(at, heading, side);
    return !!side;
  }

  /** All of them where they wait. */
  home() {
    this.on = null;
    for (const m of this.mounts) this.back(m);
  }

  /** Where it waits. */
  private back({ drive, ride, cannon, home }: Mount) {
    drive.put(home.x, home.z, home.heading);
    cannon.rest();
    ride.appear();
    ride.pose(drive);
  }

  /** The one that is close enough to get on; the closest. */
  near(at: Readonly<THREE.Vector3>): Mount | null {
    let [best, least]: [Mount | null, number] = [null, REACH];
    for (const m of this.mounts) {
      const d = this.away(m, at);
      if (d < least && Math.abs(at.y - m.drive.y) < 2) [best, least] = [m, d];
    }
    return best;
  }

  /** From its sides, metres. */
  private away({ drive, kind }: Mount, { x, z }: Readonly<{ x: number; z: number }>) {
    const [s, c] = [Math.sin(drive.turn), Math.cos(drive.turn)];
    const [dx, dz] = [x - drive.x, z - drive.z];
    const { long, wide } = ROOM[kind];
    return Math.hypot(Math.max(Math.abs(dx * s + dz * c) - long, 0), Math.max(Math.abs(dx * c - dz * s) - wide, 0));
  }

  mount(m: Mount) {
    this.on = m;
    m.drive.runs = true;
    m.drive.wake();
  }

  /** One gets off, on its left side if there is room there; where one stands then. */
  dismount(target: THREE.Vector3) {
    const { drive, cannon, kind } = this.on!;
    drive.runs = false;
    cannon.drop();
    this.on = null;
    const [s, c] = [Math.sin(drive.turn), Math.cos(drive.turn)];
    for (const side of [1, -1]) {
      target.set(drive.x + side * c * BESIDE[kind], drive.y + 1, drive.z - side * s * BESIDE[kind]);
      if (this.solids.distance(target) > 1.2) break;
    }
    return target;
  }

  /** What stands in the way of whoever walks. */
  obstacles(): Obstacle[] {
    return this.mounts.filter((m) => m !== this.on).map(roomOf);
  }

  /** A moment further. `ask`: what one wants of the one one rides; `me`: where one is; `hulls`: what stands there and is no stone; `stirs`: the sand moves by itself. */
  step(dt: number, ask: Readonly<Ask>, me: Readonly<THREE.Vector3>, hulls: readonly Obstacle[], stirs: boolean) {
    this.hit = 0;
    const looks = (this.since += dt) > LOST.every;
    if (looks) this.since = 0;
    for (const m of this.mounts) {
      const { drive, ride, cannon, home } = m;
      const mine = m === this.on;
      cannon.settle(dt);
      if (stirs) drive.wake();
      const [x, z] = [drive.x, drive.z];
      drive.update(dt, mine ? ask : NOTHING);
      if (drive.v !== 0) this.bump(m, x, z, mine ? hulls : []);
      // whoever went far from it finds it where it began
      if (looks && !mine && Math.hypot(drive.x - me.x, drive.z - me.z) > LOST.away && Math.hypot(home.x - me.x, home.z - me.z) > LOST.away / 4 && Math.hypot(home.x - drive.x, home.z - drive.z) > 3) this.back(m);
      ride.pose(drive);
    }
  }

  /** Around the stones and the hulls, not through them. */
  private bump({ drive, kind }: Mount, x: number, z: number, hulls: readonly Obstacle[]) {
    const { ahead, high, reach } = BUMPS[kind];
    for (const a of ahead) {
      const [s, c] = [Math.sin(drive.turn), Math.cos(drive.turn)];
      v.set(drive.x + a * s, drive.y + high, drive.z + a * c);
      if (this.shut?.(v)) {
        this.hit = Math.max(this.hit, Math.abs(drive.v));
        [drive.x, drive.z] = [x, z];
        drive.v *= -BACK;
        return;
      }
      const d = this.solids.distance(v) - reach;
      if (d < 0) {
        const out = this.solids.outward(v, w);
        const flat = Math.hypot(out.x, out.z);
        if (flat > 0.05) this.hit = Math.max(this.hit, drive.push(out.x / flat, out.z / flat, -d, a));
      }
      for (const o of hulls) {
        const [sin, cos] = [Math.sin(o.heading), Math.cos(o.heading)];
        const [dx, dz] = [v.x - o.x, v.z - o.z];
        const k = Math.hypot((dx * sin - dz * cos) / (o.long + reach), (dx * cos + dz * sin) / (o.wide + reach));
        const far = Math.hypot(dx, dz);
        if (k < 1 && far > 1e-3) this.hit = Math.max(this.hit, drive.push(dx / far, dz / far, far * (1 / Math.max(k, 0.05) - 1), a));
      }
    }
  }

  /** What the eye and the sun see of them; `rider`: whoever sits on the one one rides. Before the picture. */
  draw(renderer: THREE.WebGLRenderer, eye: Readonly<THREE.Vector3>, sun: THREE.Vector3, rider: Figure | null) {
    this.bodies.length = 0;
    this.stirs = false;
    for (const m of this.mounts) {
      const { ride } = m;
      if (ride.heart.distanceTo(eye) > UNSEEN) {
        ride.hide();
        continue;
      }
      ride.draw(renderer, eye, sun, m === this.on ? rider : null);
      this.stirs ||= ride.stirs;
      ride.stirs = false;
      this.bodies.push(ride);
    }
  }
  readonly bodies: Body[] = [];
  /** something of them has moved since the last picture */
  stirs = false;

  /** One neither rides nor walks there: nothing of them is seen. */
  hide() {
    this.bodies.length = 0;
    this.stirs = false;
    for (const { ride } of this.mounts) ride.hide();
  }

  /** The two pieces of glass and all the rest, one after the other, while the eyes are shut. */
  async compile(renderer: THREE.WebGLRenderer, camera: THREE.Camera, solid: THREE.Scene, air: THREE.Scene) {
    for (const make of this.makes) await make.send(renderer);
    const [{ ride }] = this.mounts;
    await Promise.all([renderer.compileAsync(ride.group, camera, solid), renderer.compileAsync(ride.shade.mesh, camera, air), ride.compile(renderer, camera)]);
  }

  /** Shows all of them once to the graphics card, a little at a time. */
  *rehearse(renderer: THREE.WebGLRenderer, sun: THREE.Vector3, eye: THREE.Vector3, show: (part: THREE.Object3D, flies?: boolean) => void): Generator<void> {
    for (const { ride } of this.mounts) {
      ride.draw(renderer, eye, sun, null);
      yield;
      for (const m of ride.meshes) {
        m.visible = true;
        show(m);
        yield;
      }
      show(ride.shade.mesh, true);
      ride.hide();
      yield;
    }
  }

  dispose() {
    for (const { ride } of this.mounts) ride.dispose();
    for (const make of this.makes) make.dispose();
    this.box.dispose();
  }
}
