import * as THREE from 'three';
import { breathe } from '../core/gently';
import type { Shades } from '../lighting/Shades';
import type { Deck } from '../play/Pilot';
import type { Machine, Solids } from '../play/Solids';
import { POOL } from '../shaders/sietch.glsl';
import type { Desert } from '../world/Desert';
import type { Relief } from '../world/Relief';
import * as deck from './Deck';
import type { Hoist } from './Hoist';
import { Sietch } from './Sietch';
import { Walk, type Glow } from './Walk';

/** Around its middle the sand is lit by the walls, in the shade of the rock or not, that far; the rock itself reaches that far, and is that high: metres. */
const AROUND = 620;
const ROCK = { wide: 350, tall: 245 };
/** In front of its cleft, where a craft has room: across, and deep. */
const MOUTH = [-36, -236] as const;
const DOOR = [-0.9, 58] as const;
const MOVES = 1e5;
/** Its shadow is followed no farther than that, metres: by then it has no edge. */
const SHADE = 1700;
/** So high over its floor one is no longer between its walls; the rock is known to that much: metres. */
const UNDER = 60;
const GRAIN = 2;

/** The sietch in the desert: the rock, the sand it has shaped, where one walks and what one bumps into. It is only there for those who play: the first pictures were made without it. */
export class Site implements Machine {
  /** it is there now */
  on = false;
  readonly home = new THREE.Matrix4();
  /** in front of its cleft: a craft that is called comes down there */
  readonly mouth: THREE.Vector3;
  /** its great door; the basin in the middle of its hall */
  readonly gate: THREE.Vector3;
  readonly basin: THREE.Vector3;
  /** where craft land high in its rock */
  readonly deck: Deck;
  /** up there, where whoever died opens their eyes, and where their craft stands; which way both look, radians */
  readonly haven: { one: THREE.Vector3; craft: THREE.Vector3; heading: number };
  private undo: (() => void) | null = null;
  private readonly sun = new THREE.Vector2();
  private readonly view = new THREE.Frustum();
  private readonly all = new THREE.Matrix4();
  private readonly ball: THREE.Sphere;
  private readonly towards = new THREE.Vector3(0, 1, 0);
  private readonly up = new THREE.Vector3();

  static async load(base: string, shared: Record<string, THREE.IUniform>, renderer: THREE.WebGLRenderer, desert: Desert, relief: Relief, solids: Solids, phone: boolean) {
    const sietch = await Sietch.load(`${base}/models/sietch`, `${base}/textures/rock`, shared, renderer, phone);
    await breathe();
    return new Site(sietch, await Walk.load(`${base}/models/sietch`, sietch, desert.land.radius), desert, relief, solids);
  }

  /** the steps in its sand */
  readonly trodden: THREE.Object3D | null;
  readonly carved: THREE.Object3D | null;

  private constructor(readonly sietch: Sietch, readonly walk: Walk, private readonly desert: Desert, private readonly relief: Relief, private readonly solids: Solids) {
    sietch.root.visible = false;
    const place = ([x, z]: readonly [number, number]) => new THREE.Vector3(x, sietch.told.level, z);
    this.mouth = place(walk.world(...MOUTH));
    this.gate = place(walk.world(...DOOR));
    this.basin = place(walk.world(POOL[0], POOL[1]));
    const up = ([a, d]: readonly [number, number]) => place(walk.world(a, d)).setY(sietch.told.level + deck.DECK.high);
    this.deck = { at: up([deck.DECK.across, deck.DECK.deep]), air: up(deck.AIR), places: deck.PLACES.map(up) };
    const [one, craft] = [up(deck.WAKES.one), up(deck.WAKES.craft)];
    this.haven = { one, craft, heading: Math.atan2(this.deck.air.x - this.deck.at.x, this.deck.at.z - this.deck.air.z) };
    solids.arms = (p) => (p.y < this.deck.at.y - 2 || p.distanceTo(this.deck.at) > 60 ? Infinity : deck.arms(...this.within(p)));
    this.ball = new THREE.Sphere(sietch.root.position.clone().setY(sietch.told.level + ROCK.tall / 2), Math.hypot(ROCK.wide, ROCK.tall / 2));
    this.home.copy(sietch.uniforms.uOwn.value);
    desert.solid.add(desert.ground.split((own) => desert.court({ ...sietch.uniforms, ...walk.uniforms, ...own }), (x, z, half) => this.near(x, z, half)));
    this.trodden = desert.prints?.split((own, vertex) => desert.print('SIETCH', { ...sietch.uniforms, ...walk.uniforms, ...own }, vertex), (x, z) => this.on && this.near(x, z, 0)) ?? null;
    this.carved = desert.furrows?.split((own, vertex) => desert.furrow('SIETCH', { ...sietch.uniforms, ...walk.uniforms, ...own }, vertex), (x, z) => this.on && this.near(x, z, 0)) ?? null;
  }

  /** The middle of it, east and south. */
  get x() {
    return this.sietch.root.position.x;
  }
  get z() {
    return this.sietch.root.position.z;
  }

  /** Is the sand of that square lit by its walls, or in its shade? */
  private near(x: number, z: number, half: number) {
    const [dx, dz] = [x - this.x, z - this.z];
    const room = half * Math.SQRT2;
    const away = Math.hypot(dx, dz) - room;
    if (away < AROUND) return true;
    if (away > SHADE) return false;
    // away from the sun, and not farther aside than the rock is wide
    const along = -(dx * this.sun.x + dz * this.sun.y);
    return along > 0 && Math.abs(dx * this.sun.y - dz * this.sun.x) - room < ROCK.wide;
  }

  /** It is there, or it is not: what the desert is made of changes with it. */
  set(on: boolean, renderer: THREE.WebGLRenderer, shades: Shades) {
    if (on === this.on) return;
    this.on = on;
    const { land, ground } = this.desert;
    const { place, reach, sand } = this.walk;
    if (on) this.undo = land.shape(renderer, this.relief, place, reach, sand);
    else this.undo!();
    land.floor = on ? (x, z, from) => this.walk.floor(x, z, from) : null;
    ground.renew(...place, reach);
    ground.other!.visible = on;
    shades.renew();
    this.solids.stand(on);
    this.sietch.root.visible = on;
  }

  /** Somebody there is on its stone, or between its walls: nothing below hears them. */
  holds({ x, y, z }: Readonly<THREE.Vector3>) {
    return this.on && y < this.sietch.told.level + UNDER && this.walk.holds(x, z);
  }

  /** In its axes: across, up, deep. */
  private within({ x, y, z }: Readonly<THREE.Vector3>): [number, number, number] {
    const [a, b] = this.walk.own(x, z);
    return [a, y - this.sietch.told.level, b];
  }

  /** From its axes, as its pieces are placed, to the world; `is` 0: a direction. */
  out(p: Readonly<THREE.Vector3>, is = 1) {
    const { root } = this.sietch;
    return is ? new THREE.Vector3().copy(p).applyMatrix4(root.matrixWorld) : new THREE.Vector3().copy(p).transformDirection(root.matrixWorld);
  }

  /** Metres to the nearest wall for one who walks there; null: one is not between walls. */
  wall(x: number, z: number, y: number) {
    return this.on ? (this.walk.ledge(x, y, z) ?? this.walk.wall(x, z)) : null;
  }

  /** The lift of its court; what one may do about it from there; who is in it stays in it. */
  get hoist(): Hoist {
    return this.sietch.hoist;
  }
  /** its floor, in the world */
  get cage() {
    return this.out(this.hoist.keep(this.up.set(0, 0, 0)));
  }
  offers(at: Readonly<THREE.Vector3>) {
    return this.on ? this.hoist.offers(...this.within(at)) : null;
  }
  follow(at: Readonly<THREE.Vector3>) {
    if (this.on) this.hoist.follow(...this.within(at));
  }
  keep(at: THREE.Vector3) {
    return at.copy(this.out(this.hoist.keep(this.up.copy(at).applyMatrix4(this.home))));
  }

  /** They are where craft land, or in the cave behind it, or right over it. */
  onDeck(at: Readonly<THREE.Vector3>) {
    return this.on && at.y < this.deck.at.y + 6 && deck.over(...this.within(at));
  }

  /** That high place is under them: there is no sand there for their wings to blow away. */
  above(at: Readonly<THREE.Vector3>) {
    return this.on && deck.over(...this.within(at));
  }

  /** 0..1: how much of the wind its walls keep away from there. */
  shelter(at: Readonly<THREE.Vector3>) {
    const vault = this.on ? deck.inside(...this.within(at)) : 0;
    if (vault > 0) return 0.9 * vault;
    return this.holds(at) ? THREE.MathUtils.smoothstep(this.walk.own(at.x, at.z)[1], -165, -120) : 0;
  }

  /** 0..1: how far they are inside, behind the great door, on stone. */
  inside(at: Readonly<THREE.Vector3>) {
    const { x, z } = at;
    if (this.onDeck(at)) return 0.35 + 0.35 * deck.inside(...this.within(at));
    return THREE.MathUtils.smoothstep(this.walk.own(x, z)[1], DOOR[1] - 4, DOOR[1] + 26);
  }

  /** They stand beside its basin. */
  atBasin({ x, y, z }: Readonly<THREE.Vector3>) {
    return this.on && y < this.sietch.told.level + 8 && this.walk.pool(x, z) < 3.2;
  }

  /** They stand in front of the great door, on one side or the other. */
  atDoor({ x, y, z }: Readonly<THREE.Vector3>) {
    return this.on && y < this.sietch.told.level + UNDER && this.walk.atDoor(x, z);
  }

  /** Its door is open, or opens. */
  get wide() {
    return this.sietch.wide > 0.5;
  }

  /** One pushes its door. */
  push() {
    this.moved = (this.moved + 1) % MOVES;
    this.sietch.wide = this.wide ? 0 : 1;
  }
  /** how many times anybody did */
  moved = 0;

  /** What the others must know of it: whoever saw it move last is right. */
  get told() {
    return [this.moved, this.wide ? 1 : 0];
  }
  hear([moved, open]: readonly number[]) {
    if (!(moved > this.moved && moved < MOVES)) return;
    this.moved = moved;
    this.sietch.wide = open === 1 ? 1 : 0;
  }

  /** Is any of it in the picture? */
  seen(camera: THREE.PerspectiveCamera) {
    this.view.setFromProjectionMatrix(this.all.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    return this.view.intersectsSphere(this.ball);
  }

  /** The great door goes on, whoever looks at it. */
  step(dt: number, calm: boolean) {
    if (this.on) this.sietch.step(dt, calm);
  }

  get stirs() {
    return this.on && this.sietch.stirs;
  }

  /** Stops: how much more the eye opens there than under the sky. */
  iris(eye: THREE.Vector3) {
    return this.on ? this.sietch.iris(eye) : 0;
  }

  /** 0..1: how little the hour of the desert changes the light there. */
  shut(eye: THREE.Vector3, night: boolean) {
    return this.on ? this.sietch.shut(eye, night) : 0;
  }

  /** Everything the graphics card has never seen of it, and what is only drawn once. */
  *rehearse(renderer: THREE.WebGLRenderer, sun: THREE.Vector3, show: (part: THREE.Object3D) => void): Generator<void> {
    this.sietch.light(renderer, sun);
    yield;
    this.sietch.mirror(renderer);
    yield;
    yield* this.sietch.rehearse(show);
  }

  /** As this eye sees it, in that light. */
  draw(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, sun: THREE.Vector3, tall: number) {
    if (!this.on) return;
    const { sietch } = this;
    this.sun.set(sun.x, sun.z).normalize();
    this.towards.copy(sun);
    sietch.update(camera, tall);
    sietch.follow(renderer, sun);
  }

  /** The light around whoever stands there, their waist at `at`. */
  readonly light = (at: THREE.Vector3, glow: Glow) => {
    glow[0].w = 0;
    glow[2].w = 1;
    if (!this.on) return;
    if (at.y < this.sietch.told.level + UNDER) this.walk.lit(at.x, at.y, at.z, this.sky(), glow);
    if (glow[0].w < 1) glow[2].w = this.sunAt(at);
  };

  /** 0..1: what the rock leaves of the sun of the desert there. */
  sunAt(at: THREE.Vector3) {
    const [x, z] = this.sun.toArray();
    const [dx, dz] = [this.x - at.x, this.z - at.z];
    const along = dx * x + dz * z;
    if (!this.on || along < -ROCK.wide || Math.abs(dx * z - dz * x) > ROCK.wide || along > SHADE) return 1;
    // the nearest the ray comes to the rock, against how wide the sun is from there
    let least = 1;
    for (let i = 0, s = 6; i < 48 && s < along + ROCK.wide; i++) {
      const d = this.solids.cliff(this.up.copy(at).addScaledVector(this.towards, s)) - GRAIN;
      least = Math.min(least, 0.5 + d / (0.02 * s + 2));
      if (least <= 0) return 0;
      s += Math.max(d, 4);
    }
    return least;
  }

  /** What the open sky sends to the ground, W/m2. */
  private sky() {
    const { uSh } = this.sietch.uniforms as unknown as { uSh: THREE.IUniform<THREE.Vector3[]> };
    return this.up.copy(uSh.value[0]).add(uSh.value[1]).addScaledVector(uSh.value[4], 2);
  }

  /** The rock, as something one bumps into. */
  *points(): ReturnType<Machine['points']> {
    const parts = this.sietch.rock();
    const points = new Float32Array(3 * parts.reduce((n, m) => n + m.geometry.getAttribute('position').count, 0));
    const index = new Uint32Array(parts.reduce((n, m) => n + m.geometry.getIndex()!.count, 0));
    const v = new THREE.Vector3();
    let [p, q] = [0, 0];
    for (const m of parts) {
      const at = m.geometry.getAttribute('position');
      const own = m.geometry.getIndex()!;
      const from = p / 3;
      for (let i = 0; i < at.count; i++, p += 3) v.fromBufferAttribute(at, i).applyMatrix4(m.matrixWorld).applyMatrix4(this.home).toArray(points, p);
      // a craft stands on the place where it lands, as on the sand: that floor is not in its way
      const flat = (i: number) => {
        const [x, y, z] = [points[3 * i], points[3 * i + 1], points[3 * i + 2]];
        return Math.abs(y - deck.DECK.high) < 0.4 && deck.under(x, -z);
      };
      for (let i = 0; i < own.count; i += 3) {
        const [a, b, c] = [own.getX(i) + from, own.getX(i + 1) + from, own.getX(i + 2) + from];
        if (!(flat(a) && flat(b) && flat(c))) [index[q], index[q + 1], index[q + 2], q] = [a, b, c, q + 3];
      }
      yield;
    }
    return { points, index: new THREE.BufferAttribute(index.subarray(0, q), 1) };
  }

  dispose() {
    this.sietch.dispose();
    this.walk.dispose();
  }
}

