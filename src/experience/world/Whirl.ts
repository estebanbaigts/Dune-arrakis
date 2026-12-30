import * as THREE from 'three';

/** Around it the dunes are as flat as the plain it was made on: up to so far from its middle, metres; from there on they come back. */
export const EVEN = [640, 1040] as const;
/** Nothing of what it does to the sand goes farther than that, metres. */
export const REACH = 1400;
/** The funnel meets the plain over so many metres. */
const EDGE = 60;
/** Lowest and highest it makes the sand, metres. */
const DEEPEST = -275;
const HIGHEST = 150;

/** What it did to the sand, as measured in Blender: so many numbers per second, from that second on. */
interface Told {
  start: number;
  rate: number;
  rim: number[];
  slope: number[];
  phase: number[];
  trace: number[];
  collar: number[];
  high: number[];
  bank: number[];
  arms?: number[];
}

/** The numbers that come with the model (`userData.sand` of its root). */
export interface SandFile {
  Rise: Told;
  Sink: Told;
  /** half the side of the pictures of its banks, metres */
  reach: number;
  /** what one stands for in the pictures; when each arm falls */
  full: { banks: [number, number, number]; falls: [number, number] };
}

/** What moves the sand there: it rises, or goes back; or it stands there, as rising left it. */
export type Turning = 'Rise' | 'Sink' | 'stands';

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/**
 * What the Gouffre does to the sand (sand.js of the branch blender): it turns,
 * opens like a funnel, is pushed up around its shell and its arms, and closes
 * again. The same numbers serve the picture (shaders/ground.glsl.ts) and those who
 * walk there.
 */
export class Whirl {
  readonly uniforms = {
    /** its middle (east, south); cosine and sine of how it is turned */
    uWhirlAt: { value: new THREE.Vector4(0, 0, 1, 0) },
    /** second of what it does; 1 while there is anything to see; how high the plain is, metres; how much of the dunes is gone, 0..1 */
    uWhirlAs: { value: new THREE.Vector4(-99, 0, 0, 0) },
    /** how far its edge is, how steep it is, how far the sand has turned, how strong its traces are */
    uFunnel: { value: new THREE.Vector4(40, 0, 0, 0) },
    /** the sand in front of the shell: how far from the middle, how high; how much of the last bank there is, how much of those of the arms */
    uPushed: { value: new THREE.Vector4() },
  };
  /** 0..1: how much of the dunes around it is gone; how much there is of all the rest */
  even = 0;
  much = 1;
  /** radians per second the sand turns */
  turns = 0;
  private sand: SandFile | null = null;
  /** its banks: three pictures one above the other, three numbers per point */
  private banks: Uint8ClampedArray = new Uint8ClampedArray(0);
  private side = 0;

  /** What the model says of it. `banks`: the picture of its banks, as numbers. */
  learn(sand: SandFile, banks: Uint8ClampedArray, side: number) {
    [this.sand, this.banks, this.side] = [sand, banks, side];
  }

  /** Is the sand there anything but what the wind made? */
  get on() {
    return this.uniforms.uWhirlAs.value.y > 0;
  }

  /** Where it will open: turned like whoever comes out of it, on a plain that high, metres. */
  place(x: number, z: number, heading: number, level: number) {
    const turn = Math.PI - heading;
    this.uniforms.uWhirlAt.value.set(x, z, Math.cos(turn), Math.sin(turn));
    this.uniforms.uWhirlAs.value.z = level;
  }

  /** How high the plain should be that it opens in, metres: as the dunes are there, one with the other. */
  static level(x: number, z: number, still: (x: number, z: number) => number) {
    let [sum, n] = [0, 0];
    for (let r = 40; r < EVEN[0]; r += 60)
      for (let a = 0; a < 2 * Math.PI; a += 40 / r + 0.16) {
        sum += still(x + r * Math.cos(a), z + r * Math.sin(a)) * r * (40 / r + 0.16);
        n += r * (40 / r + 0.16);
      }
    return sum / n;
  }

  /** From metres to its left and ahead of it to the desert: east, south. */
  world(left: number, ahead: number, target: THREE.Vector2) {
    const { x, y, z, w } = this.uniforms.uWhirlAt.value;
    return target.set(x + z * left + w * ahead, y - w * left + z * ahead);
  }

  /** What the shell pushes up in front of it: how far from the middle, how high, metres. */
  get collar(): readonly [number, number] {
    const { x, y } = this.uniforms.uPushed.value;
    return [x, y];
  }

  /** How far the edge of the funnel is, metres. */
  get rim() {
    return this.uniforms.uFunnel.value.x;
  }

  /** The wind has taken everything back. */
  end() {
    this.even = this.turns = 0;
    this.much = 1;
    this.uniforms.uWhirlAs.value.set(-99, 0, 0, 0);
    this.uniforms.uFunnel.value.set(40, 0, 0, 0);
    this.uniforms.uPushed.value.setScalar(0);
  }

  private told(from: Told, name: 'rim' | 'slope' | 'phase' | 'trace' | 'collar' | 'high' | 'bank' | 'arms', second: number) {
    const list = from[name];
    if (!list) return 1;
    const x = Math.min(list.length - 1.001, Math.max(0, (second - from.start) * from.rate));
    const i = Math.floor(x);
    return list[i] * (1 - x + i) + list[i + 1] * (x - i);
  }

  /** The second of what it does: from -6.5 for `Rise`, as far as 22 for `Sink`, once nothing is left of it on the screen. */
  tell(move: Turning, second = 0) {
    const { sand, uniforms: u } = this;
    if (!sand) return;
    const from = move === 'Sink' ? sand.Sink : sand.Rise;
    const s = move === 'stands' ? 99 : second;
    const told = (name: Parameters<Whirl['told']>[1], at = s) => this.told(from, name, at);
    const { much } = this;
    u.uFunnel.value.set(told('rim'), much * told('slope'), told('phase'), much * told('trace'));
    u.uPushed.value.set(told('collar'), much * told('high'), much * told('bank'), much * told('arms'));
    this.turns = (told('phase', s + 0.1) - told('phase', s - 0.1)) / 0.2;
    u.uWhirlAs.value.x = move === 'Sink' ? 99 : s;
    u.uWhirlAs.value.y = 1;
    u.uWhirlAs.value.w = this.even;
  }

  /** Metres added there to sand that high. `still`: how high the wind left it, metres. */
  at(x: number, z: number, still: number) {
    if (!this.on) return 0;
    const { uWhirlAt: { value: at }, uWhirlAs: { value: as }, uFunnel: { value: f }, uPushed: { value: p } } = this.uniforms;
    const [dx, dz] = [x - at.x, z - at.y];
    const r = Math.max(Math.hypot(dx, dz), 6);
    if (r > REACH) return 0;
    const level = as.w * (1 - smooth(EVEN[0], EVEN[1], r)) * (as.z - still);
    const q = (f.x - r) / EDGE;
    let h = -f.y * EDGE * (q < -1 ? 0 : q < 1 ? 0.25 * (q + 1) ** 2 : q);
    if (p.y > 0.5) {
      const c = p.y - 0.62 * Math.max(r - p.x, 0);
      h += Math.max(0, 0.5 * (c + Math.sqrt(c * c + 60)) - 0.45);
    }
    if (p.z > 0 || p.w > 0) {
      const { reach, full } = this.sand!;
      const [px, pz] = [at.z * dx - at.w * dz, at.w * dx + at.z * dz];
      const [a, b] = [((px / (2 * reach) + 0.5) * this.side) - 0.5, (pz / (2 * reach) + 0.5) * this.side - 0.5];
      if (a > 0 && b > 0 && a < this.side - 1.01 && b < this.side - 1.01) {
        if (p.z > 0) h = Math.max(h, this.bank(0, 2, a, b) * full.banks[2] * p.z);
        if (p.w > 0) h = Math.max(h, this.bank(1, 2, a, b) * full.banks[2] * p.w * smooth(-0.3, 0.7, as.x - full.falls[0] - full.falls[1] * this.bank(2, 0, a, b)));
      }
    }
    return level + h;
  }

  private bank(k: number, channel: number, a: number, b: number) {
    const [j, i] = [Math.floor(a), Math.floor(b)];
    const [u, v] = [a - j, b - i];
    const get = (di: number, dj: number) => this.banks[4 * ((k * this.side + i + di) * this.side + j + dj) + channel];
    return ((get(0, 0) * (1 - u) + get(0, 1) * u) * (1 - v) + (get(1, 0) * (1 - u) + get(1, 1) * u) * v) / 255;
  }

  /** How the sand runs there, metres per second to the east and to the south: around, and towards the middle. */
  runs(x: number, z: number, target: THREE.Vector2) {
    const { uWhirlAt: { value: at }, uFunnel: { value: f } } = this.uniforms;
    const [dx, dz] = [x - at.x, z - at.y];
    const r = Math.max(Math.hypot(dx, dz), 6);
    const fast = this.on ? this.turns * smooth(1.02, 0.8, r / f.x) : 0;
    // its angles grow from its ahead to its left, whichever way it is turned
    return target.set(fast * (dz - dx / 2), fast * (-dx - dz / 2));
  }

  /** Lowest and highest it may add to a square of ground; null: nothing. */
  room(x: number, z: number, half: number): readonly [number, number] | null {
    const { uWhirlAt: { value: at } } = this.uniforms;
    if (!this.on || Math.hypot(x - at.x, z - at.y) - 1.42 * half > REACH) return null;
    return ROOM;
  }
}

/** With the dunes it takes away, and those it fills. */
const ROOM = [DEEPEST - 60, HIGHEST + 60] as const;
