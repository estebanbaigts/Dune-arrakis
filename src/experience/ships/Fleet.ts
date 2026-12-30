import * as THREE from 'three';
import type { Body } from '../core/Temporal';
import type { Machine } from '../play/Solids';
import type { Solids } from '../play/Solids';
import type { Obstacle } from '../play/Walker';
import type { Land } from '../world/Land';
import { Anvil, type AnvilTold } from './Anvil';
import { Convoy } from './Convoy';
import { Haul, IDLE, type Ask, type Hauled } from './Haul';
import { Ray, type RayTold } from './Ray';
import { Skimmer, type Skimmed } from './Skimmer';
import { Make, type Vessel } from './Vessel';

/** Where the Enclume waits, on flat sand not far from where one begins; how it is turned: its gate looks at whoever comes from there. Metres, radians. */
export const HARBOUR = { x: -768, z: 1272, turn: -1.05 } as const;
/** Farther than that nobody sees them, metres. */
const UNSEEN = { ray: 2600, anvil: 9000 } as const;
/** One gets into a ray from no farther than this from its middle, metres; and out beside it, that far. */
const REACH = 6;
const BESIDE = 3.4;
/** The room a ray takes on the ground, for whoever walks by. */
const ROOM = { long: 3.6, wide: 1.9 } as const;
/** A ray that was left farther than this from everybody goes back to the deck of the Enclume, one that broke much sooner; the Enclume, left so far away, back to where it waits: metres, looked at every so many seconds. */
const LOST = { ray: 700, broken: 260, anvil: 3500, every: 2 } as const;

const v = new THREE.Vector3();

/** The two ships of Blender: the Enclume, a carrier that stands in the desert, and two rays on its deck. */
export class Fleet {
  readonly solid = new THREE.Group();
  readonly air = new THREE.Group();
  readonly haul: Haul;
  readonly skimmers: readonly Skimmer[];
  /** the one whose helm one holds; null: none */
  at: Haul | Skimmer | null = null;
  /** who leads which of them, once others are there */
  readonly convoy = new Convoy(this);
  readonly bodies: Body[] = [];
  /** something of them has moved since the last picture */
  stirs = false;
  private since = 0;
  /** where the Enclume was a moment ago: whoever stands on it goes with it */
  private readonly was = new THREE.Matrix4();
  private readonly by = new THREE.Matrix4();
  private readonly box = new THREE.BoxGeometry(1, 1, 1);

  static async load(base: string, uniforms: Record<string, THREE.IUniform>, land: Land, solids: Solids, phone: boolean) {
    const anvil = await Make.load<AnvilTold>(base, 'anvil', phone);
    const ray = await Make.load<RayTold>(base, 'ray', phone);
    const fleet = new Fleet({ anvil, ray }, uniforms, land, solids);
    await solids.carry(fleet.hull());
    await fleet.haul.anvil.furnish();
    return fleet;
  }

  private constructor(readonly makes: { anvil: Make<AnvilTold>; ray: Make<RayTold> }, uniforms: Record<string, THREE.IUniform>, land: Land, private readonly solids: Solids) {
    const anvil = new Anvil(makes.anvil, uniforms, land, this.box);
    this.haul = new Haul(anvil, land, solids);
    this.skimmers = [0, 1].map(() => new Skimmer(new Ray(makes.ray, uniforms, anvil.shadow, land, this.box), this.haul, land, solids));
    for (const s of this.skimmers) s.taken = (spot) => this.lying(spot, s);
    for (const { group, shade } of this.vessels) {
      this.solid.add(group);
      this.air.add(shade.mesh);
    }
    this.home();
  }

  get vessels(): Vessel[] {
    return [this.haul.anvil, ...this.skimmers.map((s) => s.ray)];
  }

  /** What one bumps into: all of the Enclume but its gangway, on which one walks. */
  private hull(): Machine {
    const { anvil } = this.haul;
    return {
      home: anvil.home,
      *points() {
        const parts: { points: Float32Array; index: THREE.BufferAttribute }[] = [];
        for (const mesh of [...(anvil.solid as THREE.SkinnedMesh[]), ...anvil.unseen]) {
          const { position, skinIndex } = mesh.geometry.attributes;
          const free = new Set(mesh.skeleton.bones.flatMap((b, i) => (/^(ramp|jack|rod|hook|line|radar)/.test(b.name) ? [i] : [])));
          mesh.skeleton.update();
          const points = new Float32Array(position.count * 3);
          const loose = new Uint8Array(position.count);
          for (let i = 0; i < position.count; i++) {
            mesh.getVertexPosition(i, v).applyMatrix4(mesh.bindMatrix).applyMatrix4(anvil.home).toArray(points, i * 3);
            if (free.has(skinIndex.getX(i))) loose[i] = 1;
            if (i % 1024 === 0) yield;
          }
          const index = mesh.geometry.getIndex()!;
          const kept: number[] = [];
          for (let t = 0; t < index.count; t += 3) {
            const [a, b, c] = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
            if (!loose[a] && !loose[b] && !loose[c]) kept.push(a, b, c);
          }
          parts.push({ points, index: new THREE.BufferAttribute(new Uint32Array(kept), 1) });
          yield;
        }
        // one shape out of all of them; what is left out of it goes where the rest is
        const total = parts.reduce((n, p) => n + p.index.count, 0);
        const points = new Float32Array(total * 3);
        const index = new Uint32Array(total);
        let at = 0;
        for (const p of parts)
          for (let i = 0; i < p.index.count; i++, at++) {
            const k = p.index.getX(i) * 3;
            points.set(p.points.subarray(k, k + 3), at * 3);
            index[at] = at;
            if (at % 8192 === 0) yield;
          }
        return { points, index: new THREE.BufferAttribute(index, 1) };
      },
    };
  }

  /** All of them where they wait. */
  home() {
    this.at = null;
    this.convoy.rest();
    this.berth(this.haul);
    for (const s of this.skimmers) this.berth(s);
  }
  /** That one where it waits. */
  berth(ship: Haul | Skimmer) {
    if (ship.kind === 'ray') return ship.berth(this.skimmers.indexOf(ship));
    ship.put(HARBOUR.x, HARBOUR.z, HARBOUR.turn);
    this.was.copy(ship.anvil.group.matrixWorld);
  }

  /** One takes the helm of that one. */
  take(ship: Haul | Skimmer) {
    this.at = ship;
    this.convoy.take(ship);
  }

  /** Is there one on that place of the deck, but that one? */
  private lying(spot: number, but: Skimmer | null) {
    const [x, , z] = this.haul.anvil.told.deck.spots[spot];
    return this.skimmers.some((s) => s !== but && s.on !== null && Math.hypot(s.on.at.x - x, s.on.at.z - z) < 5.5);
  }

  /** The ray one is close enough to get into; the closest. */
  near(at: Readonly<THREE.Vector3>): Skimmer | null {
    let [best, least]: [Skimmer | null, number] = [null, REACH];
    for (const s of this.skimmers) {
      if (!s.down || s === this.at || this.convoy.taken(s)) continue;
      const d = Math.hypot(s.at.x - at.x, s.at.z - at.z);
      if (d < least && Math.abs(s.at.y - at.y) < 3) [best, least] = [s, d];
    }
    return best;
  }

  /** One gets out of a ray, on its left side if there is room there; where one stands then. */
  beside(s: Skimmer, target: THREE.Vector3) {
    const [sin, cos] = [Math.sin(s.turn), Math.cos(s.turn)];
    for (const side of [1, -1]) {
      target.set(s.at.x + side * cos * BESIDE, s.at.y + 1, s.at.z - side * sin * BESIDE);
      const wall = this.haul.walls(target.x, target.z, target.y);
      if (wall !== null ? wall > 0.6 : this.solids.apart(target) > 1.2) break;
    }
    return target;
  }

  /** What stands in the way of whoever walks there: not what lies on the floor above. */
  obstacles({ y }: Readonly<THREE.Vector3>): Obstacle[] {
    return this.skimmers.filter((s) => s !== this.at && (s.state === 'lies' || s.state === 'broken') && Math.abs(s.at.y - y) < 4).map((s) => ({ x: s.at.x, z: s.at.z, heading: s.heading, ...ROOM }));
  }

  /** Whoever stands on the Enclume goes where it goes; how much it turned, radians, azimuth. */
  carry(p: THREE.Vector3) {
    const { group } = this.haul.anvil;
    this.by.copy(this.was).invert().premultiply(group.matrixWorld);
    p.applyMatrix4(this.by);
    return -Math.atan2(this.by.elements[8], this.by.elements[10]);
  }

  /** A moment further. `ask`: what one wants of the one whose helm one holds; `me`: where one is. Those that others lead go where they are told to be. */
  step(dt: number, ask: Readonly<Ask> | null, fires: boolean, me: Readonly<THREE.Vector3>, others: Iterable<Readonly<THREE.Vector3>>) {
    const { haul, at, convoy } = this;
    this.was.copy(haul.anvil.group.matrixWorld);
    if (convoy.leader(haul) <= 0) haul.step(dt, at === haul ? (ask ?? IDLE) : null);
    else this.trail(dt, haul);
    for (const s of this.skimmers)
      if (convoy.leader(s) <= 0) s.step(dt, at === s ? (ask ?? IDLE) : null, at === s && fires);
      else this.trail(dt, s);
    if ((this.since += dt) > LOST.every) {
      this.since = 0;
      this.fetch([me, ...others]);
    }
  }

  /** One has stopped the game, not the others: only what they lead goes on. */
  drift(dt: number) {
    const { haul, convoy } = this;
    this.was.copy(haul.anvil.group.matrixWorld);
    for (const s of [haul, ...this.skimmers]) if (convoy.leader(s) > 0) this.trail(dt, s);
  }

  private trail(dt: number, ship: Haul | Skimmer) {
    const told = this.convoy.told(ship);
    if (ship.kind === 'anvil') return told && ship.follow(told as Hauled, dt);
    if (told) ship.follow(told as Skimmed, dt);
    // it lies on the deck, and nobody has said a word of it yet: it goes with it all the same
    else if (ship.on) ship.show(dt);
  }

  /** What everybody went far from is found where it began. */
  private fetch(everybody: readonly Readonly<THREE.Vector3>[]) {
    const { haul, convoy } = this;
    const far = (p: THREE.Vector3) => Math.min(...everybody.map((e) => Math.hypot(p.x - e.x, p.z - e.z)));
    const mine = (ship: Haul | Skimmer) => ship !== this.at && convoy.leader(ship) === 0;
    if (mine(haul) && haul.state === 'stands' && far(haul.at) > LOST.anvil && Math.hypot(haul.at.x - HARBOUR.x, haul.at.z - HARBOUR.z) > 50) haul.put(HARBOUR.x, HARBOUR.z, HARBOUR.turn);
    for (const s of this.skimmers) {
      if (!mine(s) || s.on !== null || (s.state !== 'lies' && s.state !== 'broken')) continue;
      if (far(s.at) < (s.state === 'broken' ? LOST.broken : LOST.ray)) continue;
      const spot = [0, 1].find((i) => !this.lying(i, s));
      if (spot !== undefined) s.berth(spot);
    }
  }

  /** What the eye and the sun see of them, before the picture. */
  draw(renderer: THREE.WebGLRenderer, eye: Readonly<THREE.Vector3>, sun: THREE.Vector3) {
    this.bodies.length = 0;
    this.stirs = false;
    const { anvil } = this.haul;
    // what lies on the deck, or flies close over it, is in the shadow of the Enclume and throws its own on it
    let changed = false;
    const load = this.skimmers.filter(({ ray }) => ray.heart.distanceTo(anvil.heart) < anvil.scale.reach + 4).map((s) => s.ray);
    if (load.length !== anvil.load.length || load.some((r, i) => r !== anvil.load[i])) changed = true;
    anvil.load.splice(0, 9, ...load);
    if (changed || load.some((r) => r.stirs)) anvil.reshade();
    const show = (vessel: Vessel, far: number, lies: boolean) => {
      if (vessel.heart.distanceTo(eye) > far) return vessel.hide();
      vessel.draw(renderer, eye, sun, lies);
      this.stirs ||= vessel.stirs;
      vessel.stirs = false;
      if (!vessel.before.equals(vessel.matrix)) this.bodies.push(vessel);
    };
    show(anvil, UNSEEN.anvil, false);
    for (const s of this.skimmers) show(s.ray, UNSEEN.ray, s.on !== null || this.haul.deckAt(s.at.x, s.at.z, s.at.y) !== null);
  }

  /** One neither walks nor flies there: nothing of them is seen. */
  hide() {
    this.bodies.length = 0;
    this.stirs = false;
    for (const s of this.vessels) s.hide();
  }

  async compile(renderer: THREE.WebGLRenderer, camera: THREE.Camera, solid: THREE.Scene, air: THREE.Scene) {
    for (const make of [this.makes.anvil, this.makes.ray]) await make.send(renderer);
    const parts = [this.haul.anvil, this.skimmers[0].ray];
    await Promise.all(parts.flatMap((s) => [renderer.compileAsync(s.group, camera, solid), renderer.compileAsync(s.shade.mesh, camera, air), s.compile(renderer, camera)]));
  }

  /** Shows all of them once to the graphics card, a little at a time. */
  *rehearse(renderer: THREE.WebGLRenderer, sun: THREE.Vector3, eye: THREE.Vector3, show: (part: THREE.Object3D, flies?: boolean) => void): Generator<void> {
    for (const s of this.vessels) {
      s.draw(renderer, eye, sun);
      yield;
      for (const m of s.meshes) {
        const was = m.visible;
        m.visible = true;
        show(m);
        m.visible = was;
        yield;
      }
      show(s.shade.mesh, true);
      s.hide();
      yield;
    }
  }

  dispose() {
    for (const s of this.vessels) s.dispose();
    this.makes.anvil.dispose();
    this.makes.ray.dispose();
    this.box.dispose();
  }
}
