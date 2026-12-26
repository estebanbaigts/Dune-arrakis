import { HAND } from '../shaders/spice.glsl';

/** What one counts of the ground: so many cells along a side, so wide, millimetres. */
const CELLS = 160;
const WIDE = 4;
/** Grams in a square millimetre of pure spice, as deep as the fingers go. */
const GRAMS = 0.0042;
/** Which part of the spice under it a finger gathers over so many millimetres, `WIDE`. */
const BITE = 0.16;
/** The sheltered side of the ripples has more of it than the other: here, their mean. */
const REST = 0.66;

const floor = Math.floor;
const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const ease = (v: number, a: number, b: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// the noise of shaders/spice.glsl.ts, bit for bit
function hash(x: number, y: number, z: number, s: number) {
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683) + Math.imul(s, 974634777)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n = Math.imul(n ^ (n >>> 15), 2246822519);
  return ((n ^ (n >>> 16)) & 0xffffff) / 16777216;
}
const five = (u: number) => u * u * u * (u * (u * 6 - 15) + 10);
function noise(x: number, y: number, z: number, s: number) {
  const [i, j, k] = [floor(x), floor(y), floor(z)];
  const [u, v, w] = [five(x - i), five(y - j), five(z - k)];
  const row = (b: number, c: number) => {
    const a = hash(i, j + b, k + c, s);
    return a + (hash(i + 1, j + b, k + c, s) - a) * u;
  };
  const [a, b, c, d] = [row(0, 0), row(1, 0), row(0, 1), row(1, 1)];
  const [low, high] = [a + (b - a) * v, c + (d - c) * v];
  return low + (high - low) * w;
}
function fbm(x: number, y: number, s: number, octaves: number) {
  let [z, a, t, r] = [3.7, 0.5, 0, 0];
  for (let o = 0; o < octaves; o++) {
    r += a * noise(x, y, z, s + o);
    t += a;
    [x, y, z] = [x * 2.03 + 17.1, y * 2.03 + 5.3, z * 2.03 + 9.7];
    a *= 0.5;
  }
  return r / t;
}

/** The share of spice there, millimetres east and north of the spot: what shaders/spice.glsl.ts draws, but for the ripples. */
export function shareAt(x: number, y: number, s: number, rich: number) {
  const bend = 420 * (fbm(x / 700, y / 700, s + 7, 3) - 0.5);
  const warp = 60 * (fbm(x / 110, y / 110, s + 9, 3) - 0.5);
  const ridge = Math.abs(2 * fbm((x + bend + warp) / 1500, (y - bend - warp) / 760, s, 2) - 1);
  let vein = ease(ridge, 0.42, 0.04) * ease(fbm(x / 900, y / 900, s + 3, 2), 0.3, 0.55);
  const line = 20 + 150 * (fbm(y / 420, 0, s + 5, 2) - fbm(0, 0, s + 5, 2)) + 0.05 * y;
  const off = (x - line + 0.9 * warp) / (y > 0 ? 40 + 0.13 * y : 40);
  const own = Math.exp(-off * off) * ease(y + 1.4 * warp, -95, -25) * ease(y, 6000, 2500);
  vein = Math.max(vein * ease(Math.hypot(x, y), 200, 900), own);
  const thread = fbm((x + 0.4 * warp) / 42, (y + 0.6 * warp) / 15, s + 1, 4);
  return clamp(0.95 * rich * vein * REST * (0.42 + 1.15 * (thread - 0.12)), 0, 0.86);
}

/** The spice around the spot one kneels at, and what the hand has taken of it. */
export class Vein {
  private readonly shares = new Float32Array(CELLS * CELLS);
  private readonly left = new Float32Array(CELLS * CELLS);
  private seed = 0;
  private rich = 1;
  private middle: readonly [number, number] = [0, 0];

  settle(seed: number, rich: number, middle: readonly [number, number]) {
    this.shares.fill(-1);
    this.left.fill(1);
    Object.assign(this, { seed, rich, middle });
  }

  private cell(x: number, y: number) {
    const i = floor((x - this.middle[0]) / WIDE) + CELLS / 2;
    const j = floor((y - this.middle[1]) / WIDE) + CELLS / 2;
    return i < 0 || j < 0 || i >= CELLS || j >= CELLS ? -1 : j * CELLS + i;
  }

  private share(k: number) {
    if (this.shares[k] < 0) {
      const [x, y] = [((k % CELLS) - CELLS / 2 + 0.5) * WIDE, (floor(k / CELLS) - CELLS / 2 + 0.5) * WIDE];
      this.shares[k] = shareAt(x + this.middle[0], y + this.middle[1], this.seed, this.rich);
    }
    return this.shares[k];
  }

  /** What there still is in a disc, grams. */
  within(x: number, y: number, r: number) {
    let sum = 0;
    for (let v = -r; v <= r; v += WIDE)
      for (let u = -r; u <= r; u += WIDE) {
        const k = u * u + v * v > r * r ? -1 : this.cell(x + u, y + v);
        if (k >= 0) sum += this.share(k) * this.left[k];
      }
    return sum * WIDE * WIDE * GRAMS;
  }

  /** A finger goes over that place, 0..1 as deep as it can: what it takes, grams; it comes back for the rest. */
  private dig(x: number, y: number, press: number) {
    let sum = 0;
    const r = HAND.wide * 1.2;
    for (let v = -r; v <= r; v += WIDE)
      for (let u = -r; u <= r; u += WIDE) {
        const k = this.cell(x + u, y + v);
        if (k < 0) continue;
        const takes = this.left[k] * press * BITE;
        if (takes < 0.004) continue;
        sum += takes * this.share(k);
        this.left[k] -= takes;
      }
    return sum * WIDE * WIDE * GRAMS;
  }

  /** The hand goes from there to there, its fingers side by side across `ax`, `ay`: what it takes, grams. */
  rake(x0: number, y0: number, x1: number, y1: number, ax: number, ay: number, press: number) {
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / WIDE));
    let sum = 0;
    for (let s = 1; s <= steps; s++)
      for (let f = 0; f < HAND.fingers; f++) {
        const k = (f - (HAND.fingers - 1) / 2) * HAND.apart;
        sum += this.dig(x0 + ((x1 - x0) * s) / steps + ax * k, y0 + ((y1 - y0) * s) / steps + ay * k, press);
      }
    return sum;
  }
}
