import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { inflated, json } from '../core/files';
import { slopesFragment } from '../shaders/ground.glsl';
import { Heave } from './Heave';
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
    for (let n = this.size / 2; n >= 8; n /= 2) {
      const from = this.levels[this.levels.length - 1];
      const to = new Uint16Array(n * n);
      for (let i = 0; i < n; i++) {
        const [a, b] = [4 * i * n, 4 * i * n + 2 * n];
        for (let j = 0; j < n; j++) to[i * n + j] = (from[a + 2 * j] + from[a + 2 * j + 1] + from[b + 2 * j] + from[b + 2 * j + 1] + 2) >> 2;
      }
      this.levels.push(to);
    }
    const t = new THREE.DataTexture(data, this.size, this.size, THREE.RedIntegerFormat, THREE.UnsignedShortType);
    t.internalFormat = 'R16UI';
    t.mipmaps = this.levels.map((l, k) => ({ data: l, width: this.size >> k, height: this.size >> k })) as typeof t.mipmaps;
    t.minFilter = THREE.NearestMipmapNearestFilter;
    t.magFilter = THREE.NearestFilter;
    t.needsUpdate = true;
    this.texture = t;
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
    const cell = this.extent / size;
    const from = this.levels[level];
    const h = new Float32Array(size * size);
    for (let i = 0, k = 0; i < size; i++) {
      const north = -this.extent / 2 + (i + 0.5) * cell;
      for (let j = 0; j < size; j++, k++) {
        const east = -this.extent / 2 + (j + 0.5) * cell;
        h[k] = this.sheet.min_m + from[k] * this.sheet.step_m - (east * east + north * north) / (2 * radius);
      }
    }
    return new Relief(h, size, this.extent);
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

function spline(t: number) {
  const [t2, t3] = [t * t, t * t * t];
  return [(1 - 3 * t + 3 * t2 - t3) / 6, (4 - 6 * t2 + 3 * t3) / 6, (1 + 3 * t + 3 * t2 - 3 * t3) / 6, t3 / 6];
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
  const material = new THREE.ShaderMaterial({
    uniforms: { uFrom: { value: heights.texture }, uScale: { value: heights.scale[1] / (8 * heights.cell) } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: slopesFragment,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new FullScreenQuad(material);
  const previous = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  quad.render(renderer);
  renderer.setRenderTarget(previous);
  quad.dispose();
  material.dispose();
  return target;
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

  /** Height of the sand, metres. */
  height(x: number, z: number) {
    const edge = Math.max(Math.abs(x), Math.abs(z));
    const out = this.erg.extent / 2 - 8;
    const k = THREE.MathUtils.smoothstep(edge, out - SEAM, out);
    const h = k >= 1 ? this.country.at(x, z) : k <= 0 ? this.erg.at(x, z) : this.erg.at(x, z) * (1 - k) + this.country.at(x, z) * k;
    return h - (x * x + z * z) / (2 * this.radius) + this.heave.at(x, z);
  }

  /** Direction the sand faces, over a disc of `r` metres. */
  normal(x: number, z: number, target: THREE.Vector3, r = 1.5) {
    const [e, w, s, n] = [this.height(x + r, z), this.height(x - r, z), this.height(x, z + r), this.height(x, z - r)];
    return target.set(w - e, 2 * r, n - s).normalize();
  }

  dispose() {
    this.slopes.forEach((t) => t.dispose());
    this.heave.dispose();
    this.erg.texture.dispose();
    this.country.texture.dispose();
  }
}
