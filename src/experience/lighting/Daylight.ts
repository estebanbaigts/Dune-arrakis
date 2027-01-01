import * as THREE from 'three';
import { bytes, json } from '../core/files';
import { skyOf } from './Air';
import type { Place } from './Heavens';

/** One key moment of the day, measured in Blender (export_light.py), or worked out from the nearest one that was. */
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

/** An hour nobody measured. */
interface Hour {
  /** height of the sun, degrees; what it brings, W/m2, and its colour */
  sun: number;
  brings: number;
  tint: [number, number, number];
  /** the light of the whole sky on the ground, W/m2 */
  sky: number;
  /** how open the eye is, stops; how far one sees, metres; the tint of the haze */
  exposure: number;
  sees: number;
  haze: [number, number, number];
  /** how much of the sky of the night, that of the moon and the stars, the same on every side, is in it already */
  dark: number;
  /** the tint it takes right above, where the dust is thin */
  over: [number, number, number];
}
/** What their sky looks like comes from the nearest measured one, changed as the air changes it (`Air`). */
const REST: Hour[] = [
  { sun: -13, brings: 0.35, tint: [1, 0.72, 0.46], sky: 0.1, exposure: -0.15, sees: 27000, haze: [0.56, 0.99, 2.3], dark: 1, over: [1, 1, 1] },
  { sun: -8, brings: 0.35, tint: [1, 0.72, 0.46], sky: 0.3, exposure: -0.3, sees: 26000, haze: [0.66, 0.99, 2.05], dark: 0.66, over: [0.7, 0.94, 1.5] },
  { sun: -4, brings: 0.35, tint: [1, 0.72, 0.46], sky: 0.9, exposure: -1.1, sees: 25000, haze: [0.9, 0.98, 1.5], dark: 0.36, over: [0.7, 0.95, 1.5] },
  { sun: -1, brings: 0.35, tint: [1, 0.72, 0.46], sky: 1.75, exposure: -1.9, sees: 24000, haze: [1.12, 0.966, 0.98], dark: 0.08, over: [0.84, 0.97, 1.3] },
  { sun: 28, brings: 138, tint: [1, 0.9, 0.775], sky: 13.5, exposure: -4.2, sees: 14500, haze: [1.2, 0.965, 0.76], dark: 0, over: [0.86, 0.99, 1.24] },
  { sun: 54, brings: 165, tint: [1, 0.925, 0.83], sky: 15, exposure: -4.85, sees: 16000, haze: [1.17, 0.968, 0.82], dark: 0, over: [0.7, 0.96, 1.4] },
];
/** Zenith and horizon of the sky of the night, before it is made as bright as said above. */
const NIGHT = { over: [0.16, 0.36, 1.0], low: [0.5, 0.82, 1.6] } as const;
/** What the night leaves of the light of the day where it only comes through a hole. */
const LEFT = [0.03, 0.05, 0.095] as const;
/** From twice as bright, only that much is left of the glow of the sun behind the horizon. */
const GLOW = 0.62;
/** The moon: what it brings to a ground that faces it, W/m2; how high it has to be, and how low the sun, for it to count, degrees. */
const MOON = { light: [0.52, 0.98, 1.95], up: [1.5, 13], dark: [-3.6, -8.5] } as const;
/** The sun is behind the horizon, degrees: from here on what throws the shadows is the moon. */
const GONE = -3;
/** How high it stands when the visit ends: the light everything was drawn in, degrees. */
export const FIRST = { sun: 8.9 } as const;
/** Its light goes with its disc. */
const SETS = { from: 0.5, to: -0.7 } as const;
/** The moon seen from here, degrees across. */
const FULL = 1.9;

/** Under a sky that is all covered: how much of the light of the sun and of the sky still comes down, its tint; how much the eye opens for what is lost, in broad day, with a low sun, then by night: the most at the end of the day, or there is hardly enough to see by; and between which heights of the sun, degrees. */
const COVERED = { leaves: 0.3, tint: [1.01, 1, 0.96], haze: [1.05, 0.99, 0.87], opens: { day: 0.45, low: 0.98, night: 0.42 }, low: [16, 3], night: [-5, -12] } as const;
/** Inside a sandstorm: the same, and how much of it lights the sand that flies where the sun gets through; its colour. */
const BURIED = { leaves: 0.13, lit: 0.42, tint: [1.16, 0.97, 0.72], haze: [1.1, 0.97, 0.76], sand: [0.6, 0.37, 0.19], opens: 0.72, dark: 0.8 } as const;
/** The clouds are nearer to the sun than we are: it is brighter there, and gone a little later; it reddens them before it goes. */
const ALOFT = { more: 1.3, sees: 2.4, gone: [-5, -2.5], red: [1, 0.44, 0.2], reddens: [-3, 13] } as const;

/** What the weather does to the light (weather/Clouds.ts, weather/Tempest.ts). */
export interface Veil {
  /** 0..1: how much the sky is one cloud from side to side */
  closed: number;
  /** how much of the sun is left under them, on average */
  mean: number;
  /** 0..1: how much sand the wind keeps in the air */
  dusty: number;
  /** 0..1: how deep in a sandstorm one is */
  buried: number;
}
const BARE: Veil = { closed: 0, mean: 1, dusty: 0, buried: 0 };
/** In a strong wind one sees only that far, metres. */
const DUSTY = 3400;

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
    uBright: { value: new THREE.Vector3() },
    /** what is left of the light of the day: nearly nothing, and blue, by night */
    uDay: { value: new THREE.Vector3(1, 1, 1) },
    uSh: { value: Array.from({ length: 6 }, () => new THREE.Vector3()) },
    uHaze: { value: new THREE.Vector3() },
    uHazeGlow: { value: new THREE.Vector3(0.8, 0.9, 4) },
    uVisibility: { value: 26000 },
    uDustHeight: { value: 900 },
    uSky: { value: null as THREE.DataArrayTexture | null },
    /** the two measured moments around this one, and the share of the second */
    uSkyAt: { value: new THREE.Vector3() },
    uSunEl: { value: 0.06 },
    /** where the sky is lit from: towards the sun, even behind the horizon */
    uSkyTo: { value: new THREE.Vector3(0, 0.1, -1) },
    /** share of the disc of the sun that is drawn */
    uDisc: { value: 1 },
    /** towards the moon, how much of it shows; the sine of its radius, how far it has turned */
    uMoon: { value: new THREE.Vector4(0, -1, 0, 0) },
    uMoonSize: { value: Math.sin((FULL / 2) * DEG) },
    /** 0 by day .. 1 by night */
    uNight: { value: 0 },
    uSunRadius: { value: 0.0054 },
    /** what a sky that is all covered sends from the zenith; how much it is */
    uOver: { value: new THREE.Vector4() },
    /** what the sand that flies in a sandstorm sends back */
    uWithin: { value: new THREE.Vector3() },
    /** the clouds: what throws light on them and from where, the light of the sky on them, that of the sand */
    uCloudSun: { value: new THREE.Vector3() },
    uCloudTo: { value: new THREE.Vector3(0, 0.1, -1) },
    uCloudSky: { value: new THREE.Vector3() },
    uCloudSand: { value: new THREE.Vector3() },
  };
  readonly lut: THREE.Data3DTexture;
  readonly lutRange: THREE.Vector2;
  elevation = 0;
  azimuth = 0;
  /** exposure in stops, before any fade */
  exposure = -2.7;
  /** the one of the light of the visit: where walls hide the sky, it is always that one */
  usual = -2.7;
  /** the sun, then: what shines by itself is told against it */
  private readonly whole = new THREE.Vector3(1, 1, 1);
  private readonly plain = new THREE.Vector3(1, 1, 1);
  /** 0 by day .. 1: time to light the lamps */
  dark = 0;
  /** 0..1: how much what throws the shadows dazzles */
  glare = 1;

  private constructor(
    private readonly file: LightFile,
    /** below that height of the sun its sky goes on being drawn around a sun that high, degrees */
    private readonly lowest: number,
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
    this.set(FIRST.sun, 0);
    this.usual = this.exposure;
    this.plain.copy(this.uniforms.uSunE.value);
    this.uniforms.uSunRadius.value = (file.sun_angular_diameter_deg / 2) * DEG;
    this.uniforms.uHazeGlow.value.set(file.haze_glow.base, file.haze_glow.forward, file.haze_glow.power);
  }

  static async load(base: string): Promise<Daylight> {
    const file = await json<LightFile>(`${base}/arrakis_light.json`);
    const [w, h] = file.sky_size;
    /** half floats, four per point */
    const points = async (name: string, count: number) => new Uint16Array(await bytes(`${base}/${name}`, 8 * count));
    const [lut, ...raw] = await Promise.all([points(file.lut.file, file.lut.size ** 3), ...file.moments.map((m) => points(m.sky, w * h))]);
    // the last row of each, the zenith, was only half filled: a dark spot right above one's head
    for (const sky of raw) sky.copyWithin(4 * w * (h - 1), 4 * w * (h - 2), 4 * w * (h - 1));
    const day = [...file.moments.map((m, i) => ({ m, sky: raw[i] })), ...beyond(file, raw, w, h)].sort((a, b) => a.m.sun_elevation_deg - b.m.sun_elevation_deg);
    const all = new Uint16Array(4 * w * h * day.length);
    day.forEach(({ sky }, i) => all.set(sky, 4 * w * h * i));
    const skies = new THREE.DataArrayTexture(all, w, h, day.length);
    skies.type = THREE.HalfFloatType;
    skies.minFilter = skies.magFilter = THREE.LinearFilter;
    skies.needsUpdate = true;
    const lowest = file.moments[0].sun_elevation_deg;
    const sh = day.map(({ m, sky }) => projectSky(m, looker(sky, w, h, Math.max(m.sun_elevation_deg, lowest)), file));
    return new Daylight({ ...file, moments: day.map(({ m }) => m) }, lowest, skies, sh, lut);
  }

  /** Sun position in degrees; azimuth clockwise from north (Blender +Y, three -Z). `moon`: once the sun is gone, the light is its own. `veil`: what the clouds take of it. */
  set(elevation: number, azimuth: number, moon: Place | null = null, veil: Veil = BARE) {
    const list = this.file.moments;
    const e = THREE.MathUtils.clamp(elevation, moon ? list[0].sun_elevation_deg : this.lowest, list[list.length - 1].sun_elevation_deg);
    let i = 0;
    while (i < list.length - 2 && e > list[i + 1].sun_elevation_deg) i++;
    const a = list[i];
    const b = list[i + 1];
    const t = (e - a.sun_elevation_deg) / (b.sun_elevation_deg - a.sun_elevation_deg);
    const mix = (x: number, y: number) => x + (y - x) * t;
    const grow = (x: number, y: number) => Math.exp(mix(Math.log(x), Math.log(y)));
    const { smoothstep } = THREE.MathUtils;
    const u = this.uniforms;
    towards(u.uSkyTo.value, Math.max(e, 0), azimuth);
    u.uSunEl.value = Math.max(e, this.lowest) * DEG;
    // what throws the shadows: the sun, then the moon; from one to the other there is a while without either
    const night = moon !== null && e < GONE;
    this.elevation = night ? Math.max(moon.elevation, 1) : Math.max(e, 0.3);
    this.azimuth = night ? moon.azimuth : azimuth;
    towards(u.uSunDir.value, this.elevation, this.azimuth);
    const shines = night ? smoothstep(moon.elevation, ...MOON.up) * (1 - smoothstep(e, MOON.dark[1], MOON.dark[0])) : 0;
    const sun = grow(a.sun_irradiance, b.sun_irradiance) * smoothstep(e, SETS.to, SETS.from);
    for (let k = 0; k < 3; k++) u.uSunE.value.setComponent(k, night ? MOON.light[k] * shines : sun * mix(a.sun_color[k], b.sun_color[k]));
    const { x, y, z } = u.uSunE.value;
    const lit = night ? (0.2126 * x + 0.7152 * y + 0.0722 * z) * u.uSunDir.value.y : 0;
    u.uNight.value = 1 - smoothstep(e, -9.5, -3.5);
    // on the ground: all of it, what the clouds leave of it, and what a covered sky sends down instead
    const { mean, buried } = veil;
    const closed = 1 - (1 - veil.closed) * (1 - buried);
    /** how much of what closes the sky is sand */
    const sandy = closed > 0 ? buried / closed : 0;
    const whole = grow(a.ground_irradiance, b.ground_irradiance) + lit;
    const straight = Math.min(night ? lit : (0.2126 * x + 0.7152 * y + 0.0722 * z) * u.uSunDir.value.y, 0.98 * whole);
    const under = whole * THREE.MathUtils.lerp(COVERED.leaves, BURIED.leaves, sandy);
    for (let k = 0; k < 3; k++) u.uWithin.value.setComponent(k, ((whole * THREE.MathUtils.lerp(BURIED.leaves, BURIED.lit, mean)) / Math.PI) * BURIED.sand[k] * this.hue(k, night, u.uNight.value));
    const ground = (whole - straight * (1 - mean)) * (1 - closed) + under * closed;
    const glow = (this.file.haze_glow.albedo * ground) / Math.PI;
    for (let k = 0; k < 3; k++) u.uHaze.value.setComponent(k, glow * THREE.MathUtils.lerp(mix(a.haze_chroma[k], b.haze_chroma[k]), THREE.MathUtils.lerp(COVERED.haze[k], BURIED.haze[k], sandy) * this.hue(k, night, u.uNight.value), closed));
    // the haze is brighter on the side the light comes from: that of the sun until it is gone, then that of the moon
    const { base, forward, power } = this.file.haze_glow;
    const side = night ? shines : smoothstep(e, GONE, this.lowest);
    u.uHazeGlow.value.set(base + 0.25 * forward * (1 - side) * (1 - closed), forward * side * (1 - 0.85 * closed), power);
    u.uVisibility.value = 1 / THREE.MathUtils.lerp(1 / mix(a.visibility_m, b.visibility_m), 1 / DUSTY, veil.dusty);
    u.uSkyAt.value.set(i, i + 1, t);
    for (let k = 0; k < 6; k++) {
      const sh = u.uSh.value[k].copy(this.sh[i][k]).lerp(this.sh[i + 1][k], t);
      if (lit > 0) for (let c = 0; c < 3; c++) sh.setComponent(c, sh.getComponent(c) + BELOW[k] * GROUND_ALBEDO[c] * u.uSunE.value.getComponent(c) * u.uSunDir.value.y);
    }
    this.gild(e, azimuth, moon, sun, night ? 0 : 1, whole, (k) => mix(a.haze_chroma[k], b.haze_chroma[k]));
    this.cover(closed, under, ground, straight * (1 - mean), night, sandy);
    u.uDisc.value = night ? 0 : 1;
    if (moon) {
      const shown = smoothstep(moon.elevation, -1, 3) * (1 - smoothstep(e, -2, 9));
      const { x: mx, y: my, z: mz } = towards(this.way, moon.elevation, moon.azimuth);
      u.uMoon.value.set(mx, my, mz, shown);
    } else u.uMoon.value.w = 0;
    const sees = THREE.MathUtils.lerp(BURIED.dark, BURIED.opens, smoothstep(e, COVERED.night[1], COVERED.night[0]));
    this.exposure = mix(a.exposure_stops, b.exposure_stops) + THREE.MathUtils.lerp(this.opens(e), sees, sandy) * Math.log2(whole / ground);
    u.uBright.value.copy(this.plain).multiplyScalar(2 ** (this.usual - this.exposure));
    this.dark = 1 - smoothstep(e, -2.5, 2.5);
    u.uDay.value.set(...LEFT).lerp(this.whole, smoothstep(e, -5, 5));
    this.glare = night ? 0 : smoothstep(e, 0, 4);
  }
  private readonly way = new THREE.Vector3();

  /** The tint of the light under a covered sky: that of the day, or of the night. */
  private hue(k: number, night: boolean, dark: number) {
    const cold = NIGHT.low[k] / 0.82;
    return THREE.MathUtils.lerp(1, cold, night ? dark : 0);
  }

  /** What the clouds are lit by. */
  private gild(e: number, azimuth: number, moon: Place | null, sun: number, day: number, whole: number, tint: (k: number) => number) {
    const { smoothstep, lerp } = THREE.MathUtils;
    const u = this.uniforms;
    const byMoon = moon !== null && e < ALOFT.gone[0];
    const { uCloudSun: light, uCloudTo: to, uCloudSky: sky, uCloudSand: sand } = u;
    if (byMoon) {
      towards(to.value, Math.max(moon.elevation, 1), moon.azimuth);
      light.value.set(...MOON.light).multiplyScalar(smoothstep(moon.elevation, ...MOON.up) * (1 - smoothstep(e, MOON.dark[1], ALOFT.gone[0])));
    } else {
      towards(to.value, e + ALOFT.sees, azimuth);
      const red = 1 - smoothstep(e, ALOFT.reddens[0], ALOFT.reddens[1]);
      // what it brings up there does not end with its disc
      const up = (sun * day + 16 * (1 - smoothstep(e, 0, 3.5))) * ALOFT.more * smoothstep(e, ...ALOFT.gone);
      light.value.set(lerp(1, ALOFT.red[0], red), lerp(0.93, ALOFT.red[1], red), lerp(0.84, ALOFT.red[2], red)).multiplyScalar(up);
    }
    const [m, y, , , h] = u.uSh.value;
    for (let k = 0; k < 3; k++) {
      sky.value.setComponent(k, Math.max(m.getComponent(k) + y.getComponent(k) + 2 * h.getComponent(k), 0) / Math.PI);
      sand.value.setComponent(k, (0.16 * tint(k) * whole) / Math.PI);
    }
  }

  /** How much the eye opens for what a covered sky takes, with the sun at that height. */
  private opens(e: number) {
    const { opens, low, night } = COVERED;
    const { lerp, smoothstep } = THREE.MathUtils;
    return e > low[1] ? lerp(opens.low, opens.day, smoothstep(e, low[1], low[0])) : lerp(opens.night, opens.low, smoothstep(e, night[1], night[0]));
  }

  /** The light around one, once clouds are in the way: the sand no longer sends back a sun it does not get, then the sky is one cloud. `under`: what comes down from it, W/m2; `ground`: what the sand gets in all; `lost`: how much less than it did; `sandy`: how much of what hides the sky is sand. */
  private cover(closed: number, under: number, ground: number, lost: number, night: boolean, sandy: number) {
    const u = this.uniforms;
    const zenith = (9 * under) / (7 * Math.PI);
    for (let k = 0; k < 3; k++) {
      const top = zenith * THREE.MathUtils.lerp(COVERED.tint[k], BURIED.tint[k], sandy) * this.hue(k, night, u.uNight.value);
      u.uOver.value.setComponent(k, top);
      for (let b = 0; b < 6; b++) {
        const sh = u.uSh.value[b];
        const open = sh.getComponent(k) - BELOW[b] * GROUND_ALBEDO[k] * lost;
        sh.setComponent(k, open + (DOME[b] * top + BELOW[b] * GROUND_ALBEDO[k] * ground - open) * closed);
      }
    }
    u.uOver.value.w = closed;
  }

  dispose() {
    this.lut.dispose();
    this.uniforms.uSky.value?.dispose();
  }
}

const towards = (to: THREE.Vector3, elevation: number, azimuth: number) => {
  const [el, az] = [elevation * DEG, azimuth * DEG];
  return to.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
};

type Look = (el: number, az: number, k: number) => number;

/** Reads a picture of the sky drawn around a sun that high, degrees. */
function looker(raw: Uint16Array, w: number, h: number, sun: number): Look {
  const half = THREE.DataUtils.fromHalfFloat;
  const texel = (r: number, c: number, k: number) => half(raw[(r * w + c) * 4 + k]);
  return (el, az, k) => {
    const v = el < sun ? 0.5 - 0.5 * Math.sqrt(1 - el / sun) : 0.5 + 0.5 * Math.sqrt((el - sun) / (90 - sun));
    const y = Math.min(v * (h - 1), h - 1.001);
    const x = Math.min(Math.sqrt(az / 180) * (w - 1), w - 1.001);
    const r = Math.floor(y);
    const c = Math.floor(x);
    const fy = y - r;
    const fx = x - c;
    return (texel(r, c, k) * (1 - fx) + texel(r, c + 1, k) * fx) * (1 - fy) + (texel(r + 1, c, k) * (1 - fx) + texel(r + 1, c + 1, k) * fx) * fy;
  };
}

/** Light of the whole sky on the ground. */
function skyLight(look: Look) {
  const N = 40;
  let sum = 0;
  for (let i = 0; i < N; i++) {
    const y = (i + 0.5) / N;
    for (let j = 0; j < N; j++) {
      const [el, az] = [Math.asin(y) / DEG, ((j + 0.5) / N) * 180];
      sum += (0.2126 * look(el, az, 0) + 0.7152 * look(el, az, 1) + 0.0722 * look(el, az, 2)) * y;
    }
  }
  return (sum * 2 * Math.PI) / (N * N);
}

/** The hours nobody measured (`REST`), and their skies. */
function beyond(file: LightFile, raw: Uint16Array[], w: number, h: number): { m: Moment; sky: Uint16Array }[] {
  /** points of the coarse picture that says how two skies differ */
  const N = 25;
  const { moments } = file;
  const last = moments.length - 1;
  const lowest = moments[0].sun_elevation_deg;
  const row = (v: number, sun: number) => (v < 0.5 ? sun * (1 - (1 - 2 * v) ** 2) : sun + (90 - sun) * (2 * v - 1) ** 2);
  const coarse = (sun: number, centre: number) => {
    const all = new Float32Array(3 * N * N);
    const rgb = [0, 0, 0];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) all.set(skyOf(sun, Math.max(row(r / (N - 1), centre), 0.15), 180 * (c / (N - 1)) ** 2, rgb), 3 * (r * N + c));
    return all;
  };
  const known = [0, last].map((i) => ({ ...moments[i], raw: raw[i], air: coarse(moments[i].sun_elevation_deg, moments[i].sun_elevation_deg) }));
  const { fromHalfFloat: half, toHalfFloat } = THREE.DataUtils;
  return REST.map(({ sun, brings, tint, sky: wanted, exposure, sees, haze, dark, over }) => {
    const near = known[sun < lowest ? 0 : 1];
    const centre = Math.max(sun, lowest);
    const air = dark < 1 ? coarse(sun, centre) : null;
    const px = new Float32Array(3 * w * h);
    for (let r = 0; r < h; r++) {
      const v = r / (h - 1);
      const y = Math.min(v * (N - 1), N - 1.001);
      const [i, fy] = [Math.floor(y), y % 1];
      const high = Math.sin(row(v, centre) * DEG) ** 0.55;
      for (let c = 0; c < w; c++) {
        const x = Math.min((c / (w - 1)) * (N - 1), N - 1.001);
        const [j, fx] = [Math.floor(x), x % 1];
        for (let k = 0; k < 3; k++) {
          const o = r * w + c;
          if (!air) {
            px[3 * o + k] = NIGHT.low[k] + (NIGHT.over[k] - NIGHT.low[k]) * high;
            continue;
          }
          const at = (all: Float32Array) => {
            const q = (a: number, b: number) => all[3 * (a * N + b) + k];
            return (q(i, j) * (1 - fx) + q(i, j + 1) * fx) * (1 - fy) + (q(i + 1, j) * (1 - fx) + q(i + 1, j + 1) * fx) * fy;
          };
          px[3 * o + k] = ((half(near.raw[4 * o + k]) * at(air)) / Math.max(at(near.air), 1e-12)) * (1 + (over[k] - 1) * high);
        }
      }
    }
    const sky = new Uint16Array(4 * w * h);
    const write = (gain: number) => {
      for (let o = 0; o < w * h; o++) {
        for (let k = 0; k < 3; k++) sky[4 * o + k] = toHalfFloat(Math.min(px[3 * o + k] * gain, 6e4));
        sky[4 * o + 3] = 15360; // one
      }
    };
    write(1);
    if (air && dark) {
      // the glow the sun leaves is that much brighter than all the rest: the eye does not see it so
      const gain = 1 / skyLight(looker(sky, w, h, centre));
      for (let r = 0; r < h; r++) {
        const high = Math.sin(row(r / (h - 1), centre) * DEG) ** 0.55;
        for (let o = r * w; o < (r + 1) * w; o++) {
          const lum = Math.max((0.2126 * px[3 * o] + 0.7152 * px[3 * o + 1] + 0.0722 * px[3 * o + 2]) * gain, 1e-9);
          for (let k = 0; k < 3; k++) px[3 * o + k] = px[3 * o + k] * gain * lum ** (GLOW - 1) * (1 - dark) + (NIGHT.low[k] + (NIGHT.over[k] - NIGHT.low[k]) * high) * dark * 0.6;
        }
      }
      write(1);
    }
    write(wanted / skyLight(looker(sky, w, h, centre)));
    const m: Moment = {
      sun_elevation_deg: sun,
      sky: '',
      sun_irradiance: brings,
      sun_color: tint,
      sky_irradiance: wanted,
      ground_irradiance: wanted + (sun > 0 ? brings * Math.sin(sun * DEG) : 0),
      haze_chroma: haze,
      visibility_m: sees,
      exposure_stops: exposure,
    };
    return { m, sky };
  });
}

/**
 * Ambient light: the sky (dust included) and the sunlit ground, projected on
 * second-order spherical harmonics. The sky is symmetric about the vertical
 * plane of the sun, so six terms are enough. Frame: x towards the sun, y up.
 */
function projectSky(m: Moment, sky: Look, file: LightFile): THREE.Vector3[] {
  const sunEl = Math.max(m.sun_elevation_deg, 0);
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
  out.forEach((v, b) => v.multiplyScalar(LOBE[b]));
  return out;
}

/** Convolution with the cosine lobe, and the constants of the basis folded in. */
const LOBE = [Math.PI * 0.282095, ((2 * Math.PI) / 3) * 0.488603, ((2 * Math.PI) / 3) * 0.488603, (Math.PI / 4) * 1.092548, (Math.PI / 4) * 0.315392, (Math.PI / 4) * 0.546274];
/** What a white ground sends back up for one of light, in the same six terms: half of all directions, as bright everywhere. */
const BELOW = [2 * 0.282095, -0.488603, 0, 0, 0, 0].map((v, b) => v * LOBE[b]);
/** What a covered sky sends, for one at the zenith and a third of that at the horizon. */
const DOME = [((4 * Math.PI) / 3) * 0.282095, ((7 * Math.PI) / 9) * 0.488603, 0, 0, (Math.PI / 3) * 0.315392, 0].map((v, b) => v * LOBE[b]);
