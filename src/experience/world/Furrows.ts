import * as THREE from 'three';
import type { Foot } from '../rides/Drive';
import { furrowVertex, PIT } from '../shaders/furrow.glsl';
import type { Land } from './Land';
import { LASTS, Sheet } from './Prints';

/** So many pieces of furrow are kept, on a computer and on a phone. */
const MOST = { computer: 7000, phone: 2600 } as const;
/** Farther than that, metres, nobody could tell one from the ripples; they are chosen again once the eye has moved so far. */
const SEEN = { computer: 300, phone: 130, moves: 8 } as const;
/** Squares each piece is drawn on, across and along. */
const GRID = { computer: [6, 8], phone: [4, 5] } as const;
/** A piece ends after so many metres, or once it has turned that much, radians, but not before so many metres. */
const PIECE = { most: 2.6, turns: 0.07, least: 0.35 } as const;
/** A foot that has gone farther than that since the last picture, metres, is somewhere else: nothing between. */
const LEAP = 4;
/** On rock there is too little sand to press, metres over the sand. */
const FLOOR = 0.05;

/** What presses the sand as it goes: a machine and its feet, a ray and the tips of its wings. */
export interface Presses {
  v: number;
  turn: number;
  bend: number;
  /** how high it is: on a floor, nothing is pressed */
  y: number;
  feet: readonly Pick<Foot, 'name' | 'x' | 'z' | 'over' | 'press' | 'trail'>[];
}

type Sand = (own: Record<string, THREE.IUniform>, vertex: string) => THREE.ShaderMaterial;

/** What one foot of a machine is drawing now. */
interface Line {
  /** where its last piece ended, the way it went there, and how it pressed; east and south */
  x: number;
  z: number;
  sin: number;
  cos: number;
  deep: number;
  slip: number;
  /** metres it has run */
  run: number;
  /** the piece that grows: its place among all of them; -1: none yet */
  slot: number;
  /** when that place was given: another may have taken it since */
  turn: number;
}

/**
 * What the skates and the wheel of a machine leave in the sand: each its own furrow, the front ones first, the back ones
 * over them. Pieces of the same sand laid end to end, the last one growing with the machine; the oldest ones make room for
 * the new ones, and the wind closes them all, as it does with steps (world/Prints.ts). What their rounds dig is kept with them.
 */
export class Furrows {
  readonly group = new THREE.Group();
  count = 0;
  drawn = 0;
  private now = 0;
  private next = 0;
  /** how many were begun so far */
  private begun = 0;
  private readonly most: number;
  /** from, to, shape, load: what the graphics card is told of each */
  private readonly all: readonly [Float32Array, Float32Array, Float32Array, Float32Array];
  private readonly lasts = { value: new THREE.Vector3(0, LASTS.fades, LASTS.gone) };
  private readonly sheets: Sheet[] = [];
  private readonly eye = new THREE.Vector3(Infinity, 0, 0);
  private fresh = false;
  private there: ((x: number, z: number) => boolean) | null = null;
  private readonly lines = new WeakMap<Presses, Record<string, Line>>();

  constructor(sand: Sand, private readonly land: Land, private readonly phone: boolean) {
    this.most = phone ? MOST.phone : MOST.computer;
    const own = () => new Float32Array(4 * this.most);
    this.all = [own(), own(), own(), own()];
    this.group.name = 'Furrows';
    this.add(sand);
  }

  private add(sand: Sand) {
    const sheet = new Sheet('Furrows', sand({ uLasts: this.lasts }, furrowVertex), this.phone ? GRID.phone : GRID.computer, this.most, ['from', 'to', 'shape', 'load'], 0);
    sheet.mesh.renderOrder = 0.05; // over the ground; the steps, and the hole a hand digs, over them
    this.sheets.push(sheet);
    this.group.add(sheet.mesh);
    return sheet.mesh;
  }

  /** Where it says so, they are in that other sand. */
  split(sand: Sand, there: (x: number, z: number) => boolean) {
    this.there = there;
    this.fresh = true;
    return this.add(sand);
  }

  /** What the feet of a machine have pressed since the last time. */
  press(drive: Presses) {
    let mine = this.lines.get(drive);
    if (!mine) this.lines.set(drive, (mine = {}));
    const slip = THREE.MathUtils.clamp((drive.v * drive.v * drive.bend) / 9.81, -1.2, 1.2);
    // the front ones first: what follows goes over them
    for (const f of drive.feet) this.draw_(mine, f, drive, slip);
  }

  private draw_(mine: Record<string, Line>, f: Presses['feet'][number], drive: Presses, slip: number) {
    const { trail } = f;
    const early = trail.early / 2;
    const [s, c] = [Math.sin(drive.turn), Math.cos(drive.turn)];
    const [x, z] = [f.x + early * s, f.z + early * c];
    const deep = f.over < 0.004 && !this.stone(x, z, drive.y) ? trail.deep * THREE.MathUtils.clamp(0.35 + 0.65 * f.press, 0, 1.6) : 0;
    const old = mine[f.name];
    const gap = old ? Math.hypot(x - old.x, z - old.z) : Infinity;
    if (!old || gap > LEAP || (!deep && !old.deep)) {
      mine[f.name] = { x, z, sin: s, cos: -c, deep, slip, run: old ? old.run % 190 : 0, slot: -1, turn: 0 };
      return;
    }
    if (gap < 0.04) return;
    // it goes that way, whichever way the machine looks
    const [sin, cos] = [(x - old.x) / gap, -(z - old.z) / gap];
    if (old.slot < 0 || old.turn !== this.turns[old.slot]) {
      old.slot = this.next;
      this.next = (this.next + 1) % this.most;
      this.count = Math.min(this.count + 1, this.most);
      old.turn = this.turns[old.slot] = ++this.begun;
    }
    const [from, to, shape, load] = this.all;
    const k = 4 * old.slot;
    const long = gap;
    // a new line begins the way it goes
    const fresh = old.run === 0 || (old.sin * sin + old.cos * cos < 0.5);
    if (fresh) [old.sin, old.cos] = [sin, cos];
    from.set([old.x, old.z, old.sin, old.cos], k);
    // the way it goes at its end: as much beyond the straight line as it was before it
    const turned = Math.atan2(old.sin * cos - old.cos * sin, old.sin * sin + old.cos * cos);
    const [a, b] = fresh ? [sin, cos] : [sin * Math.cos(turned) - cos * Math.sin(turned), cos * Math.cos(turned) + sin * Math.sin(turned)];
    to.set([x, z, a, b], k);
    shape.set([(trail.kind === 'wheel' ? -0.5 : 0.5) * trail.wide, old.run, long, this.now], k);
    load.set([old.deep, deep, old.slip, slip], k);
    this.fresh = true;
    if (gap < PIECE.least || (gap < PIECE.most && Math.abs(turned) < PIECE.turns && deep > 0)) return;
    mine[f.name] = { x, z, sin: a, cos: b, deep, slip, run: old.run + long, slot: -1, turn: 0 };
  }
  private readonly turns: number[] = [];

  /** A round of a machine has met the sand there: a small hole, and its rim. */
  pit(x: number, z: number, y: number, radius: number, deep: number) {
    if (this.stone(x, z, y)) return;
    const { all: [from, to, shape, load], next: slot } = this;
    this.next = (slot + 1) % this.most;
    this.count = Math.min(this.count + 1, this.most);
    this.turns[slot] = ++this.begun;
    const [k, r] = [4 * slot, 2 * radius];
    from.set([x, z + r, 0, 1], k);
    to.set([x, z - r, 0, 1], k);
    shape.set([PIT + radius, -r, 2 * r, this.now], k);
    load.set([deep, deep, 0, 0], k);
    this.fresh = true;
  }

  /** On stone nothing is pressed. */
  private stone(x: number, z: number, y: number) {
    const floor = this.land.under(x, z, y + 1);
    return floor != null && floor > this.land.still(x, z) + FLOOR;
  }

  /** It is somewhere else. */
  forget(drive: Presses) {
    this.lines.delete(drive);
  }

  /** Smooth sand again. */
  clear() {
    this.count = this.next = 0;
    this.fresh = true;
  }

  step(dt: number) {
    this.now += dt;
    this.lasts.value.x = this.now;
  }

  /** Chooses the ones this eye may see. */
  draw(eye: Readonly<THREE.Vector3>) {
    if (!this.fresh && eye.distanceTo(this.eye) < SEEN.moves) return;
    this.fresh = false;
    this.eye.copy(eye);
    const far = (this.phone ? SEEN.phone : SEEN.computer) + SEEN.moves;
    const { all, sheets, there, now, count, most } = this;
    const [from, , shape] = all;
    for (const s of sheets) s.count = 0;
    this.drawn = 0;
    // from the oldest: what came last is over the others
    for (let n = 0; n < count; n++) {
      const i = count < most ? n : (this.next + n) % most;
      const [x, z] = [from[4 * i], from[4 * i + 1]];
      if (now - shape[4 * i + 3] > LASTS.gone || Math.hypot(x - eye.x, z - eye.z) > far) continue;
      sheets[there?.(x, z) ? 1 : 0].put(all, 4 * i);
      this.drawn++;
    }
    for (const s of sheets) s.told();
  }

  dispose() {
    for (const s of this.sheets) s.dispose();
  }
}
