import * as THREE from 'three';
import { bytes, json } from '../core/files';
import { COURT_SUN, LAMPS, POOL, WELL, WELL_SUN } from '../shaders/sietch.glsl';
import * as deck from './Deck';
import type { Sietch } from './Sietch';

interface Sheet {
  /** where it starts in the file, its rows and its columns */
  at: number;
  rows: number;
  columns: number;
  kind: 'float16' | 'int16' | 'uint8';
  /** metres from one point to the next, and where the first one is */
  step: number;
  from_: [number, number];
}
interface Told {
  place: [number, number];
  turn: number;
  level: number;
  sheets: Record<'floor' | 'wall' | 'cell' | 'light' | 'court' | 'around' | 'sand', Sheet>;
}
type Numbers = Uint16Array | Int16Array | Uint8Array;
type Read = Sheet & { v: Numbers };

/**
 * The light around somebody, for the shader that draws them (`uGlow`, shaders/company.glsl.ts), W/m2: from above, and how
 * far one is between the walls, 0..1; from below, and the share of a sun that comes there; what one side gets more than the
 * other, and the share of the sun of the desert that the rock leaves; that side; towards the sun of that place; what it brings.
 */
export type Glow = THREE.Vector4[];
export const glowOf = () => ({ uGlow: { value: Array.from({ length: 6 }, (_, i): THREE.Vector4 => new THREE.Vector4(0, 0, 0, i === 2 ? 1 : 0)) } });

/** No wall nearer than that, metres. */
const CLEAR = 8;
/** One is between its walls, or right in front of its cleft, as far out as that, metres: farther, only the rock itself is known. */
const MOUTH = -205;
/** The great door: across the way, how deep; under so much of its way it lets nobody through; from so near one moves it: metres. */
const DOOR = { across: -0.9, half: 5.6, deep: 58, thick: 0.3, opens: 0.7, near: 9 };
/** Light goes from wall to wall and takes that colour. */
const SENT = [1.42, 0.95, 0.6] as const;
/** The brightest lamp written there. */
const MOST = 240;
/** The hall starts that deep, the court ends there, metres. */
const [HALL, COURT] = [61, 42];
/** The six ways it was measured: east, south.. in the axes of the sietch */
const SIDES = 6;
/** The sun of the court, for one of that of the desert. */
const HIGH = [1.25, 1.35, 1.48] as const;
/** The desert is as flat as in Blender around the rock, and round again between these distances from its middle, metres. */
const FLAT = [440, 740] as const;
/**
 * Behind the great door the sand goes on as far as the stone of the hall: its file lets it sink too soon, and one walked over a
 * hole. How deep it is whole there, where it may sink again, under that stone; how far across; how low it lies; metres.
 */
const LAID = { from: [58, 64], to: [92, 112], wide: [10, 22], low: 0.1 } as const;
/** Under the vault up there: W/m2 of its lamps, and the share of the sky from above, from below, by its mouth. */
const VAULT = { lamps: 9, over: 0.1, under: 0.12, mouth: 0.45 } as const;
/** One comes in from the open desert between these depths, metres. */
const OUT = [-196, -168] as const;

/** Where one stands in the sietch: its floor, its walls, the light there, and the sand the rock has shaped around it. */
export class Walk {
  /** for the sand: the light around, from near and from far */
  readonly uniforms;
  readonly place: readonly [x: number, z: number];
  /** how far around there the sand is not that of the desert, metres */
  readonly reach: number;
  private readonly sheets: Record<keyof Told['sheets'], Read>;
  private readonly cos: number;
  private readonly sin: number;
  private readonly six = new Float32Array(3 * SIDES);

  static async load(base: string, sietch: Sietch, radius: number) {
    const told = await json<Told>(`${base}/sietch_walk.json`);
    const sizes = { float16: 2, int16: 2, uint8: 1 };
    const length = Math.max(...Object.values(told.sheets).map((s) => s.at + s.rows * s.columns * sizes[s.kind]));
    // written by fours
    return new Walk(told, await bytes(`${base}/sietch_walk.bin`, 4 * Math.ceil(length / 4)), sietch, radius);
  }

  private constructor(private readonly told: Told, all: ArrayBuffer, private readonly sietch: Sietch, private readonly radius: number) {
    const kinds = { float16: Uint16Array, int16: Int16Array, uint8: Uint8Array };
    this.sheets = Object.fromEntries(Object.entries(told.sheets).map(([k, s]) => [k, { ...s, v: new kinds[s.kind](all, s.at, s.rows * s.columns) }])) as Record<keyof Told['sheets'], Read>;
    this.cos = Math.cos(told.turn);
    this.sin = Math.sin(told.turn);
    const { sand, court, around } = this.sheets;
    this.place = [sand.from_[0] + (sand.step * (sand.columns - 1)) / 2, -(sand.from_[1] + (sand.step * (sand.rows - 1)) / 2)];
    this.reach = (sand.step * (Math.max(sand.rows, sand.columns) - 1)) / 2;
    const picture = (s: Read) => Object.assign(new THREE.DataTexture(s.v as Uint8Array<ArrayBuffer>, s.columns / 4, s.rows), { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, needsUpdate: true });
    this.uniforms = { uCourt_: { value: picture(court) }, uAround_: { value: picture(around) } };
  }

  /** In the axes of the sietch: across, and deep, metres. */
  own(x: number, z: number): [number, number] {
    const [a, b] = [x - this.told.place[0], -z - this.told.place[1]];
    return [this.cos * a + this.sin * b, -this.sin * a + this.cos * b];
  }

  /** Back in those of the desert. */
  world(across: number, deep: number): [x: number, z: number] {
    return [this.told.place[0] + this.cos * across - this.sin * deep, -(this.told.place[1] + this.sin * across + this.cos * deep)];
  }

  private read(s: Read, x: number, y: number) {
    const [f, g] = [(x - s.from_[0]) / s.step, (y - s.from_[1]) / s.step];
    if (!(f >= 0 && g >= 0 && f <= s.columns - 1.001 && g <= s.rows - 1.001)) return null;
    const [j, i] = [Math.floor(f), Math.floor(g)];
    const [u, v] = [f - j, g - i];
    const at = (a: number, b: number) => THREE.DataUtils.fromHalfFloat(s.v[a * s.columns + b]);
    return (at(i, j) * (1 - u) + at(i, j + 1) * u) * (1 - v) + (at(i + 1, j) * (1 - u) + at(i + 1, j + 1) * u) * v;
  }

  /** Height of its floor, metres; null: one is not in there. `from`: for someone at that height, who may be on the place where craft land, or in the lift. */
  floor(x: number, z: number, from?: number) {
    const [a, b] = this.own(x, z);
    if (from !== undefined && b < COURT) {
      const high = from - this.told.level;
      if (deck.over(a, high, b)) return this.told.level + deck.DECK.high;
      const cage = this.sietch.hoist.holds(a, high, b);
      if (cage !== null) return this.told.level + cage;
    }
    const y = this.read(this.sheets.floor, a, b);
    return y === null ? null : y + this.told.level;
  }

  /** Metres to the nearest wall, below 0 in the rock; null: one is not between them. The water and the great door, when it is shut, are walls too. */
  wall(x: number, z: number) {
    const [a, b] = this.own(x, z);
    const d = b < MOUTH ? null : this.read(this.sheets.wall, a, b);
    if (d === null) return null;
    const pool = this.pool(x, z);
    const door = this.sietch.open < DOOR.opens ? Math.hypot(Math.max(Math.abs(a - DOOR.across) - DOOR.half, 0), b - DOOR.deep) - DOOR.thick : CLEAR;
    return Math.min(d, pool, door);
  }

  /** Metres to the edge of the place where craft land, or to the walls of its cave; null: they are not up there. */
  ledge(x: number, y: number, z: number) {
    const [a, b] = this.own(x, z);
    return deck.over(a, y - this.told.level, b) ? deck.rim(a, b) : null;
  }

  /** Metres to the edge of the basin, nearly. */
  pool(x: number, z: number) {
    const [a, b] = this.own(x, z);
    return (Math.hypot((a - POOL[0]) / (POOL[2] + 0.6), (b - POOL[1]) / (POOL[3] + 0.6)) - 1) * 16;
  }

  /** One is on its sand or on its stone, behind the first walls of the cleft. */
  holds(x: number, z: number) {
    const [a, b] = this.own(x, z);
    return b > OUT[1] && Math.abs(a) < 76 && b < 187;
  }

  atDoor(x: number, z: number) {
    const [a, b] = this.own(x, z);
    return Math.abs(a - DOOR.across) < DOOR.half + 2 && Math.abs(b - DOOR.deep) < DOOR.near;
  }

  /** What the rock did to the sand of the desert there, which `was` so high, metres; the planet is round, and the rock was set on a flat one. */
  readonly sand = (x: number, z: number, was: number) => {
    const round = (x * x + z * z) / (2 * this.radius);
    const flat = 1 - THREE.MathUtils.smoothstep(Math.hypot(x - this.told.place[0], z + this.told.place[1]), ...FLAT);
    const more = (this.read(this.sheets.sand, x, -z) ?? 0) + flat * round;
    const [a, b] = this.own(x, z);
    const laid = THREE.MathUtils.smoothstep(b, ...LAID.from) * (1 - THREE.MathUtils.smoothstep(b, ...LAID.to)) * (1 - THREE.MathUtils.smoothstep(Math.abs(a - DOOR.across), ...LAID.wide));
    return laid > 0 ? more + (this.told.level - LAID.low + round - was - more) * laid : more;
  };

  /** What comes to somebody who stands there. */
  lit(x: number, y: number, z: number, sky: THREE.Vector3, glow: Glow) {
    const [a, b] = this.own(x, z);
    const vault = deck.inside(a, y - this.told.level, b);
    if (vault > 0) return this.vaulted(vault, sky, glow);
    glow[0].w = THREE.MathUtils.smoothstep(b, ...OUT) * (1 - THREE.MathUtils.smoothstep(Math.abs(a), 72, 76));
    if (glow[0].w <= 0) return;
    const { cell, light } = this.sheets;
    const [f, g] = [(a - cell.from_[0]) / cell.step, (b - cell.from_[1]) / cell.step];
    const [i, j] = [Math.floor(g), Math.floor(f)];
    const { six } = this;
    const { uSunLight, uTurn_, uDay } = this.sietch.uniforms;
    const inside = b > HALL;
    const sun = inside ? WELL.map((v, m) => v * uDay.value.getComponent(m)) : uSunLight.value.toArray();
    const much = inside ? 1 : 2 - THREE.MathUtils.clamp((b - COURT) / 18, 0, 1);
    let [sum, seen] = [0, 0];
    six.fill(0);
    for (let k = 0; k < 4; k++) {
      const [r, c] = [i + (k >> 1), j + (k & 1)];
      if (r < 0 || c < 0 || r >= cell.rows || c >= cell.columns) continue;
      const n = cell.v[r * cell.columns + c];
      const w = (1 - Math.abs(g - r)) * (1 - Math.abs(f - c));
      if (n < 0 || w < 1e-4) continue;
      sum += w;
      const v = light.v;
      seen += (w * v[24 * n + 11]) / 255 / (inside ? WELL_SUN.y : COURT_SUN.y * 1.55);
      for (let s = 0; s < SIDES; s++) {
        const o = 24 * n + 4 * s;
        const [back, lamp] = [(v[o + 1] / 255) ** 2 * much, (v[o + 2] / 255) ** 2 * MOST];
        for (let m = 0; m < 3; m++) six[3 * s + m] += w * ((v[o] / 255) * sky.getComponent(m) + back * SENT[m] * sun[m] + lamp * LAMPS[m]);
      }
    }
    if (sum < 1e-3) return void (glow[0].w = 0);
    for (let m = 0; m < 3; m++) {
      const e = (k: number) => six[3 * k + m] / sum;
      const [p, q] = [e(0) - e(3), e(1) - e(4)];
      const all = (e(0) + e(1) + e(3) + e(4)) / 4;
      const over = (e(2) - e(5)) / 2;
      glow[0].setComponent(m, Math.max(0.8 * e(2), all + over));
      glow[1].setComponent(m, Math.max(0.8 * e(5), all - over));
      const lean = Math.hypot(p, q);
      glow[2].setComponent(m, 0.7 * lean);
      glow[5].setComponent(m, inside ? sun[m] : sun[m] * HIGH[m]);
      if (m === 0) glow[3].set(...this.way.set(p, 0.25 * lean + 1e-3, -q).applyMatrix3(uTurn_.value).normalize().toArray(), 0);
    }
    glow[1].w = Math.min(1, seen / sum);
    glow[4].set(...this.way.copy(inside ? WELL_SUN : COURT_SUN).applyMatrix3(uTurn_.value).toArray(), 0);
  }
  /** Under the vault behind the place where craft land: its lamps, and the sky by its mouth. */
  private vaulted(k: number, sky: THREE.Vector3, glow: Glow) {
    glow[0].w = 0.94 * k;
    for (let m = 0; m < 3; m++) {
      const [lamp, day] = [VAULT.lamps * LAMPS[m], sky.getComponent(m)];
      glow[0].setComponent(m, lamp + VAULT.over * day);
      glow[1].setComponent(m, 0.45 * lamp + VAULT.under * day);
      glow[2].setComponent(m, VAULT.mouth * day);
      glow[5].setComponent(m, 0);
    }
    glow[1].w = 0;
    glow[3].set(...this.way.set(0, 0.2, 1).applyMatrix3(this.sietch.uniforms.uTurn_.value).normalize().toArray(), 0);
    glow[4].set(...this.way.set(0, 1, 0).toArray(), 0);
  }
  private readonly way = new THREE.Vector3();

  dispose() {
    for (const { value } of Object.values(this.uniforms)) value.dispose();
  }
}
