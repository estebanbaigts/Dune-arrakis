import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { inflated, json } from '../core/files';
import { slopesFragment } from '../shaders/ground.glsl';
import { Heave } from './Heave';
import type { Prints, Tread } from './Prints';
import { spline } from './spline';
import { Relief } from './Relief';

interface Sheet {
  file: string;
  resolution: number;
  extent_m: number;
  min_m: number;
  step_m: number;
}
interface LandFile {
  planet_radius_m: number;
  sheets: Record<'fine' | 'light' | 'far' | 'far_light', Sheet>;
  /** what those who measured these dunes ask to have written */
  credits?: string[];
}

/** Around the erg, the relief of the country beyond takes over on this width, metres. */
const SEAM = 160;

/** A part of a relief: from this column and this row to those, both counted in. */
interface Part {
  j0: number;
  i0: number;
  j1: number;
  i1: number;
}

/** A relief kept as whole numbers, row 0 at the south, with coarser and coarser versions of itself. */
export class Heights {
  readonly size: number;
  readonly extent: number;
  readonly cell: number;
  readonly levels: Uint16Array<ArrayBuffer>[];
  readonly texture: THREE.DataTexture;

  constructor(
    private readonly sheet: Sheet,
    data: Uint16Array<ArrayBuffer>,
  ) {
    this.size = sheet.resolution;
    this.extent = sheet.extent_m;
    this.cell = this.extent / this.size;
    this.levels = [data];
    for (let n = this.size / 2; n >= 8; n /= 2) this.levels.push(new Uint16Array(n * n));
    this.thin({ j0: 0, i0: 0, j1: this.size - 1, i1: this.size - 1 });
    const t = new THREE.DataTexture(data, this.size, this.size, THREE.RedIntegerFormat, THREE.UnsignedShortType);
    t.internalFormat = 'R16UI';
    t.mipmaps = this.levels.map((l, k) => ({ data: l, width: this.size >> k, height: this.size >> k })) as typeof t.mipmaps;
    t.minFilter = THREE.NearestMipmapNearestFilter;
    t.magFilter = THREE.NearestFilter;
    t.needsUpdate = true;
    this.texture = t;
  }

  /** The coarser versions of that part. */
  private thin({ j0, i0, j1, i1 }: Part) {
    for (let k = 1; k < this.levels.length; k++) {
      const [from, to] = [this.levels[k - 1], this.levels[k]];
      const n = this.size >> k;
      for (let i = i0 >> k; i <= i1 >> k; i++) {
        const [a, b] = [4 * i * n, 4 * i * n + 2 * n];
        for (let j = j0 >> k; j <= j1 >> k; j++) to[i * n + j] = (from[a + 2 * j] + from[a + 2 * j + 1] + from[b + 2 * j] + from[b + 2 * j + 1] + 2) >> 2;
      }
    }
  }

  /** The points around there, as far as `reach`, metres. */
  part(x: number, z: number, reach: number): Part {
    const at = (v: number) => THREE.MathUtils.clamp(Math.round((v + this.extent / 2) / this.cell - 0.5), 2, this.size - 3);
    return { j0: at(x - reach), i0: at(-z - reach), j1: at(x + reach), i1: at(-z + reach) };
  }

  /** The heights of a part, to put them back one day. */
  cut({ j0, i0, j1, i1 }: Part) {
    const w = j1 - j0 + 1;
    const own = new Uint16Array(w * (i1 - i0 + 1));
    for (let i = i0; i <= i1; i++) own.set(this.levels[0].subarray(i * this.size + j0, i * this.size + j1 + 1), (i - i0) * w);
    return own;
  }

  /** Other heights for a part, in memory and on the graphics card. */
  put(renderer: THREE.WebGLRenderer, part: Part, own: Uint16Array) {
    const { j0, i0, j1, i1 } = part;
    const w = j1 - j0 + 1;
    for (let i = i0; i <= i1; i++) this.levels[0].set(own.subarray((i - i0) * w, (i - i0 + 1) * w), i * this.size + j0);
    this.thin(part);
    this.levels.forEach((data, k) => {
      const n = this.size >> k;
      const from = new THREE.DataTexture(data, n, n, THREE.RedIntegerFormat, THREE.UnsignedShortType);
      const box = new THREE.Box2(new THREE.Vector2(j0 >> k, i0 >> k), new THREE.Vector2((j1 >> k) + 1, (i1 >> k) + 1));
      renderer.copyTextureToTexture(from, this.texture, box, box.min, 0, k);
    });
  }

  static async load(base: string, sheet: Sheet) {
    const n = sheet.resolution;
    const half = n * n;
    const raw = new Uint8Array(await inflated(`${base}/${sheet.file}`, 2 * half));
    const h = new Uint16Array(half);
    // each point was written as its distance to the plane through its neighbours
    const away = (k: number) => {
      const z = raw[k] | (raw[half + k] << 8);
      return (z >>> 1) ^ -(z & 1);
    };
    h[0] = away(0);
    for (let j = 1; j < n; j++) h[j] = h[j - 1] + away(j);
    for (let i = 1, k = n; i < n; i++) {
      h[k] = h[k - n] + away(k);
      k++;
      for (let j = 1; j < n; j++, k++) h[k] = h[k - 1] + h[k - n] - h[k - n - 1] + away(k);
    }
    return new Heights(sheet, h);
  }

  /** Where the numbers start and what one of them is worth, metres. */
  get scale(): [number, number] {
    return [this.sheet.min_m, this.sheet.step_m];
  }

  /** One of the coarser versions, with `points` along a side: in metres, planet curvature included. */
  relief(points: number, radius: number) {
    const level = Math.max(0, Math.round(Math.log2(this.size / points)));
    const size = this.size >> level;
    const h = new Float32Array(size * size);
    this.tell(h, level, radius, { j0: 0, i0: 0, j1: size - 1, i1: size - 1 });
    return new Relief(h, size, this.extent);
  }

  /** A part of such a relief once more. */
  retell(relief: Relief, radius: number, { j0, i0, j1, i1 }: Part) {
    const level = Math.round(Math.log2(this.size / relief.size));
    this.tell(relief.heights, level, radius, { j0: j0 >> level, i0: i0 >> level, j1: j1 >> level, i1: i1 >> level });
    relief.texture.needsUpdate = true;
  }

  private tell(h: Float32Array, level: number, radius: number, { j0, i0, j1, i1 }: Part) {
    const size = this.size >> level;
    const cell = this.extent / size;
    const from = this.levels[level];
    for (let i = i0; i <= i1; i++) {
      const north = -this.extent / 2 + (i + 0.5) * cell;
      for (let j = j0, k = i * size + j0; j <= j1; j++, k++) {
        const east = -this.extent / 2 + (j + 0.5) * cell;
        h[k] = this.sheet.min_m + from[k] * this.sheet.step_m - (east * east + north * north) / (2 * radius);
      }
    }
  }

  /** The same spline as in the shader. */
  at(x: number, z: number) {
    const n = this.size;
    const fx = Math.min(Math.max((x + this.extent / 2) / this.cell - 0.5, 1), n - 3.01);
    const fy = Math.min(Math.max((this.extent / 2 - z) / this.cell - 0.5, 1), n - 3.01);
    const j = Math.floor(fx);
    const i = Math.floor(fy);
    const [a, b] = [spline(fx - j), spline(fy - i)];
    const h = this.levels[0];
    let v = 0;
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) v += b[r] * a[c] * h[(i + r - 1) * n + j + c - 1];
    return this.sheet.min_m + v * this.sheet.step_m;
  }
}

/** What the slopes of a relief look like from above: rise per metre towards the east and towards the north. */
function slopes(renderer: THREE.WebGLRenderer, heights: Heights, anisotropy: number) {
  const target = new THREE.WebGLRenderTarget(heights.size, heights.size, {
    type: THREE.HalfFloatType,
    format: THREE.RGFormat,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    anisotropy,
  });
  lean(renderer, heights, target);
  return target;
}

/** Draws them; `part`: nothing but that part. */
function lean(renderer: THREE.WebGLRenderer, heights: Heights, target: THREE.WebGLRenderTarget, part?: Part) {
  const material = new THREE.ShaderMaterial({
    uniforms: { uFrom: { value: heights.texture }, uScale: { value: heights.scale[1] / (8 * heights.cell) } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: slopesFragment,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new FullScreenQuad(material);
  const previous = renderer.getRenderTarget();
  if (part) target.scissor.set(part.j0 - 1, part.i0 - 1, part.j1 - part.j0 + 3, part.i1 - part.i0 + 3);
  target.scissorTest = part !== undefined;
  renderer.setRenderTarget(target);
  quad.render(renderer);
  renderer.setRenderTarget(previous);
  quad.dispose();
  material.dispose();
}

/**
 * The heights of the desert, thirty kilometres of it, in two pictures that stay
 * in memory: the erg every two metres, the country around it every sixteen
 * (every four and every thirty-two on a phone).
 */
export class Land {
  /** what moves the sand from below, and what it leaves there */
  readonly heave = new Heave();
  /** for the shaders: heights and slopes (shaders/ground.glsl.ts) */
  readonly uniforms;
  private readonly slopes: THREE.WebGLRenderTarget[];

  private constructor(
    renderer: THREE.WebGLRenderer,
    readonly erg: Heights,
    readonly country: Heights,
    readonly radius: number,
    readonly credits: readonly string[],
    anisotropy: number,
  ) {
    this.slopes = [slopes(renderer, erg, anisotropy), slopes(renderer, country, anisotropy)];
    this.uniforms = {
      uFineHeights: { value: erg.texture },
      uFarHeights: { value: country.texture },
      uFineScale: { value: new THREE.Vector4(...erg.scale, erg.extent, erg.size) },
      uFarScale: { value: new THREE.Vector4(...country.scale, country.extent, country.size) },
      uFineSlopes: { value: this.slopes[0].texture },
      uFarSlopes: { value: this.slopes[1].texture },
      uErgExtent: { value: erg.extent },
      uFarExtent: { value: country.extent },
      uSeam: { value: new THREE.Vector2(erg.extent / 2 - SEAM - 8, erg.extent / 2 - 8) },
      uBend: { value: 1 / (2 * radius) },
      ...this.heave.uniforms,
    };
  }

  static async load(base: string, renderer: THREE.WebGLRenderer, phone: boolean) {
    const { sheets, planet_radius_m, credits = [] } = await json<LandFile>(`${base}/ground.json`);
    const [erg, country] = await Promise.all([Heights.load(base, phone ? sheets.light : sheets.fine), Heights.load(base, phone ? sheets.far_light : sheets.far)]);
    return new Land(renderer, erg, country, planet_radius_m, credits, Math.min(phone ? 4 : 12, renderer.capabilities.getMaxAnisotropy()));
  }

  /**
   * Other sand around there, as far as `reach`, metres: on the screen as under one's feet. `more`: what is added to it, where it `was` so high.
   * What was drawn from it, in turn: `relief`, the erg from afar. Gives back what undoes it.
   */
  shape(renderer: THREE.WebGLRenderer, relief: Relief, [x, z]: readonly [number, number], reach: number, more: (x: number, z: number, was: number) => number) {
    const { erg } = this;
    const part = erg.part(x, z, reach);
    const was = erg.cut(part);
    const own = was.slice();
    const [low, step] = erg.scale;
    for (let i = part.i0, k = 0; i <= part.i1; i++)
      for (let j = part.j0; j <= part.j1; j++, k++) own[k] = THREE.MathUtils.clamp(Math.round(was[k] + more((j + 0.5) * erg.cell - erg.extent / 2, erg.extent / 2 - (i + 0.5) * erg.cell, low + was[k] * step) / step), 0, 65535);
    const lay = (heights: Uint16Array) => {
      erg.put(renderer, part, heights);
      lean(renderer, erg, this.slopes[0], part);
      erg.retell(relief, this.radius, part);
    };
    lay(own);
    return () => lay(was);
  }

  /** A floor of stone lies over the sand there: its height, metres, or null. `from`: for someone at that height; without it, the lowest. */
  floor: ((x: number, z: number, from?: number) => number | null) | null = null;

  /** The same of what flies: the deck and the hold of the Enclume. Those who walk stand on it; no craft of the visitor does. */
  deck: ((x: number, z: number, from?: number) => number | null) | null = null;

  /** The floor one would stand on there, whatever it belongs to; null: only sand. */
  under(x: number, z: number, from?: number) {
    return this.floor?.(x, z, from) ?? this.deck?.(x, z, from) ?? null;
  }

  /** Height of what one stands on, metres: the sand, or a floor; the one under `from`, where there are several. */
  height(x: number, z: number, from?: number) {
    return this.under(x, z, from) ?? this.ground(x, z);
  }

  /** The same, of what a craft may come down on: never on a deck. */
  rock(x: number, z: number, from?: number) {
    return this.floor?.(x, z, from) ?? this.ground(x, z);
  }

  private ground(x: number, z: number) {
    const still = this.still(x, z);
    return still + this.heave.at(x, z, still);
  }

  /** What keeps the steps of those who walk (world/Prints.ts). */
  prints: Pick<Prints, 'tread'> | null = null;

  /** Someone has walked there, on what is under `from`; stone keeps nothing. */
  tread(step: Tread, from?: number) {
    if (!this.prints) return;
    const stone = this.under(step.x, step.z, from);
    if (stone != null && stone > this.still(step.x, step.z) + 0.05) return;
    this.prints.tread(step);
  }

  /** The same, as the wind left it: whatever moves it now. */
  still(x: number, z: number) {
    const edge = Math.max(Math.abs(x), Math.abs(z));
    const out = this.erg.extent / 2 - 8;
    const k = THREE.MathUtils.smoothstep(edge, out - SEAM, out);
    const h = k >= 1 ? this.country.at(x, z) : k <= 0 ? this.erg.at(x, z) : this.erg.at(x, z) * (1 - k) + this.country.at(x, z) * k;
    return h - (x * x + z * z) / (2 * this.radius);
  }

  /** Direction the sand faces, over a disc of `r` metres. */
  normal(x: number, z: number, target: THREE.Vector3, r = 1.5, from?: number) {
    const [e, w, s, n] = [this.height(x + r, z, from), this.height(x - r, z, from), this.height(x, z + r, from), this.height(x, z - r, from)];
    return target.set(w - e, 2 * r, n - s).normalize();
  }

  dispose() {
    this.slopes.forEach((t) => t.dispose());
    this.heave.dispose();
    this.erg.texture.dispose();
    this.country.texture.dispose();
  }
}
