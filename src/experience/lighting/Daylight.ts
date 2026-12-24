import * as THREE from 'three';
import { bytes, json } from '../core/files';

/** One key moment of the day, measured in Blender (export_light.py). */
interface Moment {
  sun_elevation_deg: number;
  sky: string;
  sun_irradiance: number;
  sun_color: [number, number, number];
  sky_irradiance: number;
  ground_irradiance: number;
  haze_chroma: [number, number, number];
  visibility_m: number;
  exposure_stops: number;
}

interface LightFile {
  sky_size: [number, number];
  dust_height_m: number;
  sun_angular_diameter_deg: number;
  haze_glow: { albedo: number; base: number; forward: number; power: number };
  lut: { file: string; size: number; log2_min: number; log2_max: number };
  moments: Moment[];
}

/** Average albedo of the erg: what the ground sends back up. */
const GROUND_ALBEDO = [0.5, 0.33, 0.19];
const DEG = Math.PI / 180;

/**
 * The light of Arrakis at any time between the measured moments. Radiance and
 * irradiance are in Blender's units, so the shaders reproduce the Cycles
 * renders without hand-tuned intensities.
 */
export class Daylight {
  readonly uniforms = {
    uSunDir: { value: new THREE.Vector3(0, 0.1, -1) },
    uSunE: { value: new THREE.Vector3() },
    uSh: { value: Array.from({ length: 6 }, () => new THREE.Vector3()) },
    uHaze: { value: new THREE.Vector3() },
    uHazeGlow: { value: new THREE.Vector3(0.8, 0.9, 4) },
    uVisibility: { value: 26000 },
    uDustHeight: { value: 900 },
    uSky: { value: null as THREE.DataArrayTexture | null },
    /** the two measured moments around this one, and the share of the second */
    uSkyAt: { value: new THREE.Vector3() },
    uSunEl: { value: 0.06 },
    uSunRadius: { value: 0.0054 },
  };
  readonly lut: THREE.Data3DTexture;
  readonly lutRange: THREE.Vector2;
  elevation = 0;
  azimuth = 0;
  /** exposure in stops, before any fade */
  exposure = -2.7;

  private constructor(
    private readonly file: LightFile,
    skies: THREE.DataArrayTexture,
    private readonly sh: THREE.Vector3[][],
    lut: Uint16Array<ArrayBuffer>,
  ) {
    const n = file.lut.size;
    this.lut = new THREE.Data3DTexture(lut, n, n, n);
    this.lut.format = THREE.RGBAFormat;
    this.lut.type = THREE.HalfFloatType;
    this.lut.minFilter = this.lut.magFilter = THREE.LinearFilter;
    this.lut.unpackAlignment = 1;
    this.lut.needsUpdate = true;
    this.lutRange = new THREE.Vector2(file.lut.log2_min, file.lut.log2_max);
    this.uniforms.uSky.value = skies;
    this.uniforms.uDustHeight.value = file.dust_height_m;
    this.uniforms.uSunRadius.value = (file.sun_angular_diameter_deg / 2) * DEG;
    this.uniforms.uHazeGlow.value.set(file.haze_glow.base, file.haze_glow.forward, file.haze_glow.power);
  }

  static async load(base: string, moments?: number): Promise<Daylight> {
    const file = await json<LightFile>(`${base}/arrakis_light.json`);
    if (moments) file.moments = file.moments.slice(0, moments);
    const [w, h] = file.sky_size;
    /** half floats, four per point */
    const points = async (name: string, count: number) => new Uint16Array(await bytes(`${base}/${name}`, 8 * count));
    const [lut, ...raw] = await Promise.all([points(file.lut.file, file.lut.size ** 3), ...file.moments.map((m) => points(m.sky, w * h))]);
    // the last row of each, the zenith, was only half filled: a dark spot right above one's head
    for (const sky of raw) sky.copyWithin(4 * w * (h - 1), 4 * w * (h - 2), 4 * w * (h - 1));
    const all = new Uint16Array(4 * w * h * raw.length);
    raw.forEach((data, i) => all.set(data, 4 * w * h * i));
    const skies = new THREE.DataArrayTexture(all, w, h, raw.length);
    skies.type = THREE.HalfFloatType;
    skies.minFilter = skies.magFilter = THREE.LinearFilter;
    skies.needsUpdate = true;
    const sh = file.moments.map((m, i) => projectSky(m, raw[i], w, h, file));
    return new Daylight(file, skies, sh, lut);
  }

  /** Sun position in degrees; azimuth clockwise from north (Blender +Y, three -Z). */
  set(elevation: number, azimuth: number) {
    const list = this.file.moments;
    const e = THREE.MathUtils.clamp(elevation, list[0].sun_elevation_deg, list[list.length - 1].sun_elevation_deg);
    this.elevation = e;
    this.azimuth = azimuth;
    let i = 0;
    while (i < list.length - 2 && e > list[i + 1].sun_elevation_deg) i++;
    const a = list[i];
    const b = list[Math.min(i + 1, list.length - 1)];
    const t = b === a ? 0 : (e - a.sun_elevation_deg) / (b.sun_elevation_deg - a.sun_elevation_deg);
    const mix = (x: number, y: number) => x + (y - x) * t;
    const grow = (x: number, y: number) => Math.exp(mix(Math.log(x), Math.log(y)));
    const u = this.uniforms;
    const el = e * DEG;
    const az = azimuth * DEG;
    u.uSunDir.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    u.uSunEl.value = el;
    const sun = grow(a.sun_irradiance, b.sun_irradiance);
    u.uSunE.value.set(
      sun * mix(a.sun_color[0], b.sun_color[0]),
      sun * mix(a.sun_color[1], b.sun_color[1]),
      sun * mix(a.sun_color[2], b.sun_color[2]),
    );
    const glow = (this.file.haze_glow.albedo * grow(a.ground_irradiance, b.ground_irradiance)) / Math.PI;
    u.uHaze.value.set(
      glow * mix(a.haze_chroma[0], b.haze_chroma[0]),
      glow * mix(a.haze_chroma[1], b.haze_chroma[1]),
      glow * mix(a.haze_chroma[2], b.haze_chroma[2]),
    );
    u.uVisibility.value = mix(a.visibility_m, b.visibility_m);
    u.uSkyAt.value.set(i, Math.min(i + 1, list.length - 1), t);
    const sa = this.sh[i];
    const sb = this.sh[Math.min(i + 1, list.length - 1)];
    for (let k = 0; k < 6; k++) u.uSh.value[k].copy(sa[k]).lerp(sb[k], t);
    this.exposure = mix(a.exposure_stops, b.exposure_stops);
  }

  dispose() {
    this.lut.dispose();
    this.uniforms.uSky.value?.dispose();
  }
}

/**
 * Ambient light: the sky (dust included) and the sunlit ground, projected on
 * second-order spherical harmonics. The sky is symmetric about the vertical
 * plane of the sun, so six terms are enough. Frame: x towards the sun, y up.
 */
function projectSky(m: Moment, raw: Uint16Array, w: number, h: number, file: LightFile): THREE.Vector3[] {
  const half = THREE.DataUtils.fromHalfFloat;
  const sunEl = m.sun_elevation_deg;
  const texel = (r: number, c: number, k: number) => half(raw[(r * w + c) * 4 + k]);
  const sky = (el: number, az: number, k: number) => {
    const v = el < sunEl ? 0.5 - 0.5 * Math.sqrt(1 - el / sunEl) : 0.5 + 0.5 * Math.sqrt((el - sunEl) / (90 - sunEl));
    const y = Math.min(v * (h - 1), h - 1.001);
    const x = Math.min(Math.sqrt(az / 180) * (w - 1), w - 1.001);
    const r = Math.floor(y);
    const c = Math.floor(x);
    const fy = y - r;
    const fx = x - c;
    return (
      (texel(r, c, k) * (1 - fx) + texel(r, c + 1, k) * fx) * (1 - fy) +
      (texel(r + 1, c, k) * (1 - fx) + texel(r + 1, c + 1, k) * fx) * fy
    );
  };
  const glow = (file.haze_glow.albedo * m.ground_irradiance) / Math.PI;
  const out = Array.from({ length: 6 }, () => new THREE.Vector3());
  const basis = [0, 0, 0, 0, 0, 0];
  const N = 64;
  for (let i = 0; i < N; i++) {
    const y = -1 + ((i + 0.5) / N) * 2; // uniform in solid angle
    const el = Math.asin(y) / DEG;
    const c = Math.sqrt(1 - y * y);
    for (let j = 0; j < N; j++) {
      const az = ((j + 0.5) / N) * 180;
      const x = c * Math.cos(az * DEG);
      const zz = c * c - x * x;
      const dw = ((2 / N) * (Math.PI / N)) * 2; // both sides of the sun's plane
      basis[0] = 0.282095;
      basis[1] = 0.488603 * y;
      basis[2] = 0.488603 * x;
      basis[3] = 1.092548 * x * y;
      basis[4] = 0.315392 * (3 * y * y - 1);
      basis[5] = 0.546274 * (x * x - zz);
      for (let k = 0; k < 3; k++) {
        let L: number;
        if (y > 0) {
          const path = file.dust_height_m / Math.sqrt(y * y + (file.dust_height_m / 110000) ** 2);
          const dust = 1 - Math.exp(-path / m.visibility_m);
          const cosSun = x * Math.cos(sunEl * DEG) + y * Math.sin(sunEl * DEG);
          const fwd = file.haze_glow.base + file.haze_glow.forward * (0.5 + 0.5 * cosSun) ** file.haze_glow.power;
          L = sky(el, az, k) * (1 - dust) + glow * m.haze_chroma[k] * fwd * dust;
        } else {
          L = (GROUND_ALBEDO[k] * m.ground_irradiance) / Math.PI;
        }
        for (let b = 0; b < 6; b++) out[b].setComponent(k, out[b].getComponent(k) + L * basis[b] * dw);
      }
    }
  }
  // convolution with the cosine lobe, and the basis constants folded in
  const A = [Math.PI * 0.282095, ((2 * Math.PI) / 3) * 0.488603, ((2 * Math.PI) / 3) * 0.488603, (Math.PI / 4) * 1.092548, (Math.PI / 4) * 0.315392, (Math.PI / 4) * 0.546274];
  out.forEach((v, b) => v.multiplyScalar(A[b]));
  return out;
}
