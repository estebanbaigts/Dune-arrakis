import * as THREE from 'three';
import { KEPT, RINGS } from '../shaders/ground.glsl';
import { hills } from './noise';
import { spline } from './spline';
import { Whirl } from './Whirl';

/**
 * The picture of the sand it moved: metres along its side, and points along it on a computer and on a phone, powers of two.
 * It goes along with what moves the sand: a place keeps its point as long as it is in it, what goes out on one side leaves
 * its points to what comes in on the other.
 */
const SIDE = 4096;
const POINTS = { computer: 1024, phone: 512 };
/** It moves by so many metres at once, once what it follows is that far from its middle. */
const MOVES = 64;
/** Numbers for one point: metres added, rise per metre to the east and to the north, how much of it was stirred, 0..1. */
const STRIDE = 4;
/**
 * What is left behind it, metres: a trench as deep and as wide as this; on each side of it a bank so high, so far away and
 * so wide; the lumps of sand that fell back, large and small. Nothing is touched farther than `reach`.
 */
const TRAIL = { deep: 7, bed: 115, high: 11, aside: 215, bank: 72, lumps: [4.2, 1.8], reach: 420 };
/**
 * When its back is out of the sand, metres: what it pushes aside stands against its flanks, so high, and falls away from
 * them that steep; under it, a trench so deep, as steep on its sides. It goes through the dunes, not under them: over its
 * back nothing is left that would hide it, `bare` to each side; farther, the sand stands as steep as it can.
 */
const FURROW = { high: 13, steep: 0.34, deep: 24, sides: 0.6, bare: 105, lumps: [3, 1.4], reach: 420 };
/** What it leaves comes out of what it lifts over so many metres behind the crest; it is prepared a little ahead of it. */
const REVEAL = 200;
const EARLY = 30;
/** The sand it pushed out of its hole: how high it stands against the skin, how steep it falls, how far some of it was thrown, metres. */
const RIM = { high: 74, steep: 0.5, skin: 205, thrown: 640 };
/** The hole once it is gone: how deep, how steep its sides, how high its lip and how far from the middle, metres. */
const PIT = { deep: 58, steep: 0.56, lip: 24, at: 235, wide: 95 };
/** What stands or gapes comes down to nothing over so many metres before the border of the picture. */
const BORDER = 260;
/** Rows of a changing piece redone for each picture. */
const ROWS = 90;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/** Where the sand swells: its crest, the way it goes (radians, 0 the north), how high; how far it reaches ahead, behind and aside, metres. */
export interface Swelling {
  x: number;
  z: number;
  way: number;
  high: number;
  ahead: number;
  behind: number;
  aside: number;
  /** how much of the tracks that lie ahead of the crest is still to come, 0..1 */
  veiled: number;
  /** how high the rings of what goes underneath stand on its back, metres */
  rings: number;
}

/** Columns and rows, from and to, counted from the middle of the world: point (0, 0) is just north-east of it. */
type Box = [ja: number, jb: number, ia: number, ib: number];

/** A piece of the picture on its way from one shape to another. */
interface Mould {
  /** first column, first row, columns, rows */
  readonly at: readonly [number, number, number, number];
  readonly from: Float32Array;
  readonly to: Float32Array;
  /** where each row is, 0..1 */
  readonly rows: Float32Array;
  next: number;
}

/**
 * The sand that something moves from below. A swelling that goes through the
 * dunes, computed where it is needed, and what stays behind it, kept in one
 * picture laid over the relief: a trench, its banks, the rim of a hole. Whoever
 * asks the desert how high it is gets it with the rest.
 */
export class Heave {
  /** the sand that turns, and opens */
  readonly whirl = new Whirl();
  readonly uniforms = {
    ...this.whirl.uniforms,
    uTracks: { value: null as THREE.Texture | null },
    /** middle of that picture (east, south), one over its side, how much of it the wind has left */
    uTracksAt: { value: new THREE.Vector4(0, 0, 1 / SIDE, 0) },
    /** crest of the swelling (east, south) and the way it goes (east, south) */
    uSwell: { value: new THREE.Vector4(0, 0, 0, -1) },
    /** how high, how far it reaches ahead, behind and aside, metres */
    uSwellAs: { value: new THREE.Vector4(0, 1, 1, 1) },
    /** how much of the tracks ahead of its crest is still to come; its rings */
    uSwellMore: { value: new THREE.Vector2() },
    /** the hole: east, south, how far from it something was thrown; no hole: 0 */
    uHole: { value: new THREE.Vector3() },
  };
  readonly swelling: Swelling = { x: 0, z: 0, way: 0, high: 0, ahead: 1, behind: 1, aside: 1, veiled: 0, rings: 0 };
  /** 0..1: how much of the tracks the wind has left */
  kept = 0;
  /** 0..1: how far the piece being moulded is */
  grown = 0;
  private size = 0;
  private cell = 1;
  private lift = new Float32Array(0);
  private stir = new Float32Array(0);
  private data = new Uint16Array(0);
  private texture: THREE.DataTexture | null = null;
  private mould: Mould | null = null;
  /** what has changed since the last picture */
  private readonly dirty: Box[] = [];
  private readonly middle = new THREE.Vector2();
  /** first column and first row of the picture */
  private j0 = 0;
  private i0 = 0;

  /** rows of the picture still to be cleaned of what was there before */
  private stale = 0;

  /** The room it takes, once there is something to move the sand. */
  prepare(renderer: THREE.WebGLRenderer, phone: boolean) {
    if (this.texture) return;
    const n = (this.size = phone ? POINTS.phone : POINTS.computer);
    this.cell = SIDE / n;
    this.lift = new Float32Array(n * n);
    this.stir = new Float32Array(n * n);
    this.data = new Uint16Array(n * n * STRIDE);
    this.texture = new THREE.DataTexture(this.data, n, n, THREE.RGBAFormat, THREE.HalfFloatType);
    this.texture.wrapS = this.texture.wrapT = THREE.RepeatWrapping;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.texture.generateMipmaps = true;
    this.texture.anisotropy = phone ? 2 : 4;
    this.texture.needsUpdate = true;
    renderer.initTexture(this.texture);
    this.uniforms.uTracks.value = this.texture;
  }

  /** Is the sand anywhere other than where the wind left it? */
  get moved() {
    return this.kept > 0 || this.swelling.high !== 0 || this.whirl.on;
  }

  /** All is as the wind left it; what comes will be kept around this place. */
  begin(x: number, z: number) {
    this.mould = null;
    this.clean(this.stale);
    this.centre(x, z);
    this.uniforms.uHole.value.z = 0;
    this.kept = 1;
    this.swelling.high = this.swelling.veiled = this.swelling.rings = 0;
  }

  private centre(x: number, z: number) {
    const [j, i] = [Math.round(x / this.cell), Math.round(-z / this.cell)];
    this.middle.set(j * this.cell, -i * this.cell);
    [this.j0, this.i0] = [j - this.size / 2, i - this.size / 2];
  }

  /** What moves the sand has gone on, and the picture goes with it: what enters it is as the wind left it. */
  follow(x: number, z: number) {
    if (Math.max(Math.abs(x - this.middle.x), Math.abs(z - this.middle.y)) < MOVES || this.mould) return;
    const { j0, i0, size: n } = this;
    this.centre(Math.round(x / MOVES) * MOVES, Math.round(z / MOVES) * MOVES);
    const [dj, di] = [this.j0 - j0, this.i0 - i0];
    const flat = (ja: number, jb: number, ia: number, ib: number) => {
      if (ja > jb || ia > ib) return;
      let any = false;
      for (let i = ia; i <= ib; i++)
        for (let j = ja; j <= jb; j++) {
          const k = this.point(j, i);
          if (this.lift[k] === 0 && this.stir[k] === 0) continue;
          this.lift[k] = this.stir[k] = 0;
          any = true;
        }
      if (any) this.touch(ja, jb, ia, ib);
    };
    const [wide, tall] = [Math.min(Math.abs(dj), n), Math.min(Math.abs(di), n)];
    const j = dj > 0 ? this.j0 + n - wide : this.j0;
    const i = di > 0 ? this.i0 + n - tall : this.i0;
    flat(j, j + wide - 1, this.i0, this.i0 + n - 1);
    flat(this.j0, this.j0 + n - 1, i, i + tall - 1);
  }

  /** The wind has filled everything in. */
  end() {
    if (this.kept > 0) this.stale = this.size;
    this.whirl.end();
    this.kept = this.swelling.high = this.swelling.rings = this.swelling.veiled = 0;
    this.mould = null;
  }

  /** So many more rows of the picture are flat again. */
  private clean(rows: number) {
    if (!rows) return;
    const { size: n, j0, i0 } = this;
    const to = this.stale;
    const from = (this.stale = Math.max(to - rows, 0));
    for (let i = i0 + from; i < i0 + to; i++) {
      const row = (i & (n - 1)) * n;
      this.lift.fill(0, row, row + n);
      this.stir.fill(0, row, row + n);
    }
    this.touch(j0, j0 + n - 1, i0 + from, i0 + to - 1);
  }

  /** Which number of the picture holds that point. */
  private point(j: number, i: number) {
    const n = this.size;
    return (i & (n - 1)) * n + (j & (n - 1));
  }

  // ---- how high

  /** Metres added there to the relief. `still`: how high the wind left it, metres. */
  at(x: number, z: number, still = 0) {
    if (!this.moved) return 0;
    const s = this.swelling;
    const [dx, dz] = [x - s.x, z - s.z];
    const [sin, cos] = [Math.sin(s.way), Math.cos(s.way)];
    const along = dx * sin - dz * cos;
    let h = this.whirl.at(x, z, still);
    if (s.high !== 0) {
      const f = Math.min(Math.max(1 - (along > 0 ? along / s.ahead : -along / s.behind), 0), 1);
      const across = (dx * cos + dz * sin) / s.aside;
      const c = Math.max(1 - across ** 2, 0) ** 2;
      const a = f * f * (3 - 2 * f);
      h = c * (s.high * a + s.rings * 4 * a * (1 - a) * Math.cos(((2 * Math.PI) / RINGS) * (along + 0.16 * across ** 2 * s.aside)));
    }
    return this.kept > 0 ? h + this.kept * this.left(x, z) * (1 - s.veiled * smooth(-REVEAL, 0, along)) : h;
  }

  /** What the picture says; between its points, as smooth as a dune: the same as in the shader. */
  private left(x: number, z: number) {
    const edge = Math.max(Math.abs(x - this.middle.x), Math.abs(z - this.middle.y)) / SIDE;
    if (edge >= KEPT[1]) return 0;
    const [fx, fy] = [x / this.cell - 0.5, -z / this.cell - 0.5];
    const [j, i] = [Math.floor(fx), Math.floor(fy)];
    const [a, b] = [spline(fx - j), spline(fy - i)];
    let h = 0;
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) h += b[r] * a[c] * this.lift[this.point(j + c - 1, i + r - 1)];
    return h * (1 - smooth(KEPT[0], KEPT[1], edge));
  }

  /** Lowest and highest it may add to a square of ground. */
  room(x: number, z: number, half: number): readonly [number, number] {
    if (!this.moved) return FLAT;
    const s = this.swelling;
    const tracks = this.kept > 0 && Math.max(Math.abs(x - this.middle.x), Math.abs(z - this.middle.y)) - half < SIDE / 2;
    const swells = s.high !== 0 && Math.hypot(x - s.x, z - s.z) - 1.42 * half < Math.hypot(Math.max(s.behind, s.ahead), s.aside);
    const [low, top] = this.whirl.room(x, z, half) ?? FLAT;
    if (!tracks && !swells && !low) return FLAT;
    return [low + (tracks ? -PIT.deep - 8 : 0) + (swells ? Math.min(s.high, 0) : 0), top + (tracks ? RIM.high * 1.3 + 14 : 0) + (swells ? Math.max(s.high, 0) + s.rings : 0)];
  }

  /** How far that place is from the border of the picture, metres; below zero, nothing is kept there. */
  inside(x: number, z: number) {
    return SIDE / 2 - Math.max(Math.abs(x - this.middle.x), Math.abs(z - this.middle.y));
  }

  // ---- what stays

  /** Columns and rows of the picture that fall in a box; its border stays flat, beyond it there is nothing. */
  private box(x0: number, x1: number, z0: number, z1: number): Box {
    const { size: n, cell, j0, i0 } = this;
    const column = (x: number) => x / cell - 0.5;
    const row = (z: number) => -z / cell - 0.5;
    return [Math.max(Math.ceil(column(x0)), j0 + 2), Math.min(Math.floor(column(x1)), j0 + n - 3), Math.max(Math.ceil(row(z1)), i0 + 2), Math.min(Math.floor(row(z0)), i0 + n - 3)];
  }

  private x(j: number) {
    return (j + 0.5) * this.cell;
  }

  private z(i: number) {
    return -(i + 0.5) * this.cell;
  }

  /** These points, and the slopes of those around them, are to be given to the graphics card again. */
  private touch(ja: number, jb: number, ia: number, ib: number) {
    const { j0, i0, size: n, dirty } = this;
    const own: Box = [Math.max(ja - 1, j0), Math.min(jb + 1, j0 + n - 1), Math.max(ia - 1, i0), Math.min(ib + 1, i0 + n - 1)];
    const size = (b: Box) => (b[1] - b[0] + 1) * (b[3] - b[2] + 1);
    // with another one, if that sends hardly more; never more columns or rows than there are, once the picture has moved
    for (const d of dirty) {
      const both: Box = [Math.min(d[0], own[0]), Math.max(d[1], own[1]), Math.min(d[2], own[2]), Math.max(d[3], own[3])];
      if (Math.max(both[1] - both[0], both[3] - both[2]) >= n || size(both) > 1.25 * (size(d) + size(own))) continue;
      [d[0], d[1], d[2], d[3]] = both;
      return;
    }
    dirty.push(own);
  }

  /** The swelling went on so far, metres: what it leaves there. `much`: 0..1, less as it goes deeper. */
  drag(length: number, much: number) {
    const { deep, bed, high, aside, bank, lumps } = TRAIL;
    this.leave(length, much, TRAIL.reach, (px, pz, across, rough) => {
      const wander = 26 * (hills(px / 170, pz / 170) - 0.5);
      const shape = -deep * Math.exp(-((across / bed) ** 2)) + high * (0.6 + 0.8 * hills(px / 120 + 7, pz / 120)) * Math.exp(-(((across - aside + wander) / bank) ** 2));
      const fell = lumps[0] * (hills(px / 44, pz / 44 + 3) - 0.5) * 2 + lumps[1] * (hills(px / 17 + 9, pz / 17) - 0.5) * 2;
      return shape + rough * fell;
    }, aside);
  }

  /**
   * The same, its back out of the sand: a bank along each of its flanks, and the bed it lies in. `aside`: how far from the
   * middle of its way they are; `back`: how high its back is there, and `still` how high the wind left the sand, metres.
   */
  plough(length: number, much: number, aside: number, back: number, still: (x: number, z: number) => number) {
    const { high, steep, deep, sides, bare, lumps } = FURROW;
    this.leave(length, much, FURROW.reach, (px, pz, across) => {
      const top = high * (0.65 + 0.7 * hills(px / 130 + 7, pz / 130)) + lumps[0] * (hills(px / 47, pz / 47 + 3) - 0.5) * 2;
      const out = across - aside;
      const heap = out > 0 ? top - steep * out * (0.8 + 0.4 * hills(px / 70, pz / 70 + 5)) : Math.max(top + sides * out, -deep);
      const far = out > 0 ? 0.5 * (Math.sqrt(heap * heap + 16) + heap) : heap; // it dies away on the dune
      const most = back + sides * Math.max(across - bare, 0) - still(px, pz);
      return Math.min(far, most) + lumps[1] * (hills(px / 15 + 9, pz / 15) - 0.5) * 2 * smooth(aside + 110, aside, across);
    }, aside + 40);
  }

  /** What something leaves behind it: `shape` says how high, that far to the side of its way. Everything is stirred up to `aside`, metres. */
  private leave(length: number, much: number, reach: number, shape: (px: number, pz: number, across: number, rough: number) => number, aside: number) {
    const { x, z, way } = this.swelling;
    const [sin, cos] = [Math.sin(way), Math.cos(way)];
    const [ex, ez] = [x + sin * EARLY, z - cos * EARLY];
    const thick = length + this.cell;
    const wide = Math.abs(cos) * reach + Math.abs(sin) * thick;
    const tall = Math.abs(sin) * reach + Math.abs(cos) * thick;
    const [ja, jb, ia, ib] = this.box(ex - wide, ex + wide, ez - tall, ez + tall);
    if (ja > jb || ia > ib) return;
    for (let i = ia; i <= ib; i++) {
      const pz = this.z(i);
      for (let j = ja; j <= jb; j++) {
        const px = this.x(j);
        const [dx, dz] = [px - ex, pz - ez];
        const across = Math.abs(dx * cos + dz * sin);
        if (across > reach || Math.abs(dx * sin - dz * cos) > thick) continue;
        const edge = 1 - smooth(0.72 * reach, reach, across);
        const rough = 1 - smooth(aside, reach, across);
        const k = this.point(j, i);
        this.lift[k] = much * edge * shape(px, pz, across, rough);
        this.stir[k] = Math.max(this.stir[k], much * edge * (0.45 + 0.55 * rough));
      }
    }
    this.touch(ja, jb, ia, ib);
  }

  /** It will burst through the sand there: the rim that will stand around the hole, once `grown`. A little at a time. */
  *rim(x: number, z: number): Generator<void> {
    const { high, steep, skin, thrown } = RIM;
    yield* this.cast(x, z, thrown, (px, pz, away, was) => {
      // lobes: more of it falls on some sides than on others
      const [sin, cos] = [(px - x) / away, (pz - z) / away];
      const lobe = 0.72 + 0.34 * hills(3 + 2.2 * cos, 5 + 2.2 * sin) + 0.3 * (hills(11 + 6 * cos, 4 + 6 * sin) - 0.5);
      const heap = Math.max(high * lobe - steep * Math.max(away - skin, 0) * (0.8 + 0.4 * hills(px / 90, pz / 90)), 0);
      const far = 1 - smooth(0.45 * thrown, thrown, away);
      const lumps = far * (9 * Math.max(hills(px / 52, pz / 52) - 0.42, 0) + 5 * Math.max(hills(px / 21 + 5, pz / 21) - 0.45, 0));
      const s = smooth(0.62 * thrown, thrown, away);
      this.made[0] = was * s + (1 - s) * (Math.sqrt(heap * heap + 9) - 3 + lumps * smooth(skin - 40, skin + 60, away));
      this.made[1] = far;
    });
    this.uniforms.uHole.value.set(x, z, thrown);
  }

  /** It is about to go: what will be left of its hole, once `grown`. */
  *pit(x: number, z: number): Generator<void> {
    const { deep, steep, lip, at, wide } = PIT;
    const reach = at + 3 * wide;
    yield* this.cast(x, z, reach, (px, pz, away, was) => {
      const heap = lip * (0.75 + 0.5 * hills(px / 80, pz / 80)) * Math.exp(-(((away - at) / wide) ** 2));
      const w = 1 - smooth(at - 60, at + 60, away);
      const h = Math.min(-deep + steep * Math.max(away - 24, 0), heap) * w + heap * (1 - w) + 2.5 * (hills(px / 26, pz / 26) - 0.5);
      const s = smooth(at + 1.6 * wide, reach, away);
      this.made[0] = was * s + h * (1 - s);
      this.made[1] = 1 - s;
    });
  }

  private readonly made: [number, number] = [0, 0];

  /** Works out the next shape of a disc of the picture: `shape` writes in `made` how high, and how much of it was stirred. */
  private *cast(x: number, z: number, reach: number, shape: (px: number, pz: number, away: number, was: number) => void): Generator<void> {
    const [ja, jb, ia, ib] = this.box(x - reach, x + reach, z - reach, z + reach);
    if (ja > jb || ia > ib) return;
    const [wide, tall] = [jb - ja + 1, ib - ia + 1];
    const [from, to, stirred] = [new Float32Array(wide * tall), new Float32Array(wide * tall), new Float32Array(wide * tall)];
    for (let i = 0; i < tall; i++) {
      const pz = this.z(ia + i);
      for (let j = 0; j < wide; j++) {
        const k = this.point(ja + j, ia + i);
        const px = this.x(ja + j);
        const away = Math.max(Math.hypot(px - x, pz - z), 1e-3);
        const q = i * wide + j;
        from[q] = to[q] = this.lift[k];
        stirred[q] = this.stir[k];
        if (away >= reach) continue;
        shape(px, pz, away, this.lift[k]);
        const whole = smooth(0, BORDER, this.inside(px, pz));
        [to[q], stirred[q]] = [from[q] + (this.made[0] - from[q]) * whole, Math.max(this.made[1] * whole, this.stir[k])];
      }
      yield;
    }
    this.grown = 0;
    this.mould = { at: [ja, ia, wide, tall], from, to, rows: new Float32Array(tall), next: 0 };
    this.coming = stirred;
  }

  private coming = new Float32Array(0);

  /** Some rows of the piece being moulded go where they should be by now. */
  private shape() {
    const m = this.mould;
    if (!m) return;
    const [ja, ia, wide, tall] = m.at;
    let done = 0;
    for (let tried = 0; tried < tall && done < ROWS; tried++, m.next = (m.next + 1) % tall) {
      const i = m.next;
      if (m.rows[i] === this.grown) continue;
      m.rows[i] = this.grown;
      done++;
      for (let j = 0, q = i * wide; j < wide; j++, q++) {
        const k = this.point(ja + j, ia + i);
        this.lift[k] = m.from[q] + (m.to[q] - m.from[q]) * this.grown;
        this.stir[k] += (this.coming[q] - this.stir[k]) * Math.min(3 * this.grown, 1);
      }
      this.touch(ja, ja + wide - 1, ia + i, ia + i);
    }
    if (this.grown >= 1 && !done) this.mould = null;
  }

  /** To call before a picture: gives the graphics card what has changed. */
  update(renderer: THREE.WebGLRenderer) {
    const { uniforms: u, swelling: s, dirty: d } = this;
    u.uTracksAt.value.set(this.middle.x, this.middle.y, 1 / SIDE, this.kept);
    u.uSwell.value.set(s.x, s.z, Math.sin(s.way), -Math.cos(s.way));
    u.uSwellAs.value.set(s.high, s.ahead, s.behind, s.aside);
    u.uSwellMore.value.set(s.veiled, s.rings);
    if (this.kept <= 0) this.clean(Math.min(ROWS, this.stale));
    this.shape();
    if (!d.length) return;
    const { size: n, lift, stir, data, cell } = this;
    const half = THREE.DataUtils.toHalfFloat;
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const { state } = renderer;
    const known = renderer.properties.get(this.texture!) as { __webglTexture: WebGLTexture };
    state.bindTexture(gl.TEXTURE_2D, known.__webglTexture);
    state.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    state.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    state.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    state.pixelStorei(gl.UNPACK_ROW_LENGTH, n);
    for (const [ja, jb, ia, ib] of d) {
      for (let i = ia; i <= ib; i++)
        for (let j = ja; j <= jb; j++) {
          const k = this.point(j, i);
          const q = k * STRIDE;
          data[q] = half(lift[k]);
          data[q + 1] = half((lift[this.point(j + 1, i)] - lift[this.point(j - 1, i)]) / (2 * cell));
          data[q + 2] = half((lift[this.point(j, i + 1)] - lift[this.point(j, i - 1)]) / (2 * cell));
          data[q + 3] = half(stir[k]);
        }
      // each box in one go: three.js would send it row by row. In several, where it goes over the border of the picture
      for (const [ya, yb] of this.cut(ia, ib))
        for (const [xa, xb] of this.cut(ja, jb)) {
          state.pixelStorei(gl.UNPACK_SKIP_PIXELS, xa);
          state.pixelStorei(gl.UNPACK_SKIP_ROWS, ya);
          gl.texSubImage2D(gl.TEXTURE_2D, 0, xa, ya, xb - xa + 1, yb - ya + 1, gl.RGBA, gl.HALF_FLOAT, data);
        }
    }
    state.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    state.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
    state.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    gl.generateMipmap(gl.TEXTURE_2D);
    state.unbindTexture();
    d.length = 0;
  }

  /** Columns or rows, from and to, as the picture has them: in one piece or in two. */
  private cut(from: number, to: number): [number, number][] {
    const n = this.size;
    const [a, b] = [from & (n - 1), to & (n - 1)];
    return a <= b ? [[a, b]] : [[a, n - 1], [0, b]];
  }

  dispose() {
    this.texture?.dispose();
  }
}

const FLAT = [0, 0] as const;
