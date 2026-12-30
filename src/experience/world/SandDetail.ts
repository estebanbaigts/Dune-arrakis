import * as THREE from 'three';
import { json } from '../core/files';
import { layers, loadHeight, paint } from './paint';

interface RippleMeta {
  tile_m: number;
  wavelength_m: number;
  range_m: number;
  /** root mean square slope, across and along the crests */
  slope: [number, number];
}

interface FlowMeta {
  across_m: number;
  down_m: number;
  range_m: number;
}
/** Points along a side of the tiles. */
const SIZE = 1024;

// slope of the simulated ripples, and the skyline each point sees towards the
// sun: a crest a few millimetres high shades the whole hollow behind it when
// the sun is low, which is what makes sand look like sand at sunrise
const ripplesFragment = /* glsl */ `
precision highp float;
uniform sampler2D uHeight;
uniform float uTile;
uniform float uRange;
uniform vec2 uTowards;
varying vec2 vUv;
float at(vec2 uv) { return textureLod(uHeight, vec2(uv.x, 1.0 - uv.y), 0.0).r; }   // first row: the north, as in Blender
void main() {
  float n = float(textureSize(uHeight, 0).x);
  float g[5] = float[5](0.0545, 0.2442, 0.4026, 0.2442, 0.0545);
  float d[5] = float[5](-0.1179, -0.2642, 0.0, 0.2642, 0.1179);
  vec2 slope = vec2(0.0);
  float h = 0.0;
  for (int j = 0; j < 5; j++)
    for (int i = 0; i < 5; i++) {
      float s = at(vUv + (vec2(i, j) - 2.0) / n);
      slope += s * vec2(d[i] * g[j], g[i] * d[j]);
      h += s * g[i] * g[j];
    }
  float cell = uTile / n;
  float skyline = -1.0, r = 1.5;
  for (int k = 0; k < 44; k++) {
    skyline = max(skyline, (at(vUv + uTowards * r / n) - h) * uRange / (r * cell));
    r = r * 1.07 + 0.3;
  }
  gl_FragColor = vec4(slope * uRange / cell, skyline, h);
}`;

// sand that ran down a slope (simulate_flows.py): slope across the dune, slope
// towards its foot, how much of the sky the banks leave, height
const flowsFragment = /* glsl */ `
precision highp float;
uniform sampler2D uHeight;     // eleven bits: the high ones in red
uniform vec2 uCell;            // metres between two points
uniform float uRange;
varying vec2 vUv;
float at(ivec2 q) {
  ivec2 n = textureSize(uHeight, 0);
  vec2 v = texelFetch(uHeight, ((q % n) + n) % n, 0).rg * 255.0;
  return (v.x * 256.0 + v.y) / 2047.0;
}
void main() {
  ivec2 q = ivec2(vUv * vec2(textureSize(uHeight, 0)));      // first row: the top of the slope
  float g[5] = float[5](0.0545, 0.2442, 0.4026, 0.2442, 0.0545);
  float d[5] = float[5](-0.1179, -0.2642, 0.0, 0.2642, 0.1179);
  vec2 slope = vec2(0.0);
  float h = 0.0, wide = 0.0;
  for (int j = 0; j < 5; j++)
    for (int i = 0; i < 5; i++) {
      float s = at(q + ivec2(i, j) - 2);
      slope += s * vec2(d[i] * g[j], g[i] * d[j]);
      h += s * g[i] * g[j];
    }
  for (int k = 0; k < 24; k++) {
    float a = 2.399963 * float(k), r = 1.5 + 0.55 * float(k);
    wide += at(q + ivec2(round(vec2(cos(a), 0.6 * sin(a)) * r))) / 24.0;
  }
  float sky = clamp(1.0 - (wide - h) * uRange / 0.045, 0.55, 1.25);
  gl_FragColor = vec4(slope * uRange / uCell, sky, h);
}`;

// the broad, low undulations of the flat sand (lib/sand_shader.py, "Megaripples"):
// slope east, slope north, for one metre between the lowest and the highest
const swellsFragment = /* glsl */ `
precision highp float;
uniform vec2 uTile;            // metres
varying vec2 vUv;
const float CELLS = 16.0;
vec2 lean(vec2 i) {
  vec3 q = fract(vec3(i.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  float a = 6.2831853 * fract((q.x + q.y) * q.z);
  return vec2(cos(a), sin(a));
}
float wave(vec2 uv, float n, float seed) {
  vec2 q = uv * n, i = floor(q), f = q - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 a = mod(i, n) + seed, b = mod(i + 1.0, n) + seed;
  return mix(mix(dot(lean(a), f), dot(lean(vec2(b.x, a.y)), f - vec2(1.0, 0.0)), u.x),
             mix(dot(lean(vec2(a.x, b.y)), f - vec2(0.0, 1.0)), dot(lean(b), f - 1.0), u.x), u.y);
}
float height(vec2 uv) {
  float s = 0.0, a = 1.0, t = 0.0, n = CELLS;
  for (int k = 0; k < 4; k++) { s += a * wave(uv, n, 17.0 + 131.0 * float(k)); t += a; a *= 0.45; n *= 2.0; }
  return 0.5 + 0.5 * s / t;
}
void main() {
  float e = 1.0 / 1024.0;
  vec2 g = vec2(height(vUv + vec2(e, 0.0)) - height(vUv - vec2(e, 0.0)), height(vUv + vec2(0.0, e)) - height(vUv - vec2(0.0, e)));
  gl_FragColor = vec4(g / (2.0 * e * uTile), height(vUv), 1.0);
}`;

const periodic = /* glsl */ `
precision highp float;
varying vec2 vUv;
float rnd(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float cells(vec2 uv, float period, float seed) {
  vec2 q = uv * period, i = floor(q), f = q - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 j = mod(i + 1.0, period) + seed;
  i = mod(i, period) + seed;
  return mix(mix(rnd(i), rnd(vec2(j.x, i.y)), u.x), mix(rnd(vec2(i.x, j.y)), rnd(j), u.x), u.y);
}`;

const noiseFragment = /* glsl */ `
${periodic}
float field(float seed) {
  float a = 0.5, s = 0.0, t = 0.0, period = 8.0;
  for (int i = 0; i < 5; i++) {
    s += a * cells(vUv, period, seed + 61.0 * float(i));
    t += a;
    a *= 0.5;
    period *= 2.0;
  }
  return s / t;
}
void main() { gl_FragColor = vec4(field(0.0), field(1000.0), field(2000.0), field(3000.0)); }`;

// R tone of the grains, GB slopes, A a number of their own (for the glints)
const grainFragment = /* glsl */ `
${periodic}
const float TILE = 0.7;          // metres
const float COARSE = 330.0;      // coarse grains across the tile
vec2 coarse(vec2 uv) {           // height (m), number of the grain (0 none)
  vec2 q = uv * COARSE, i = floor(q), f = q - i;
  vec2 best = vec2(0.0);
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      vec2 c = vec2(x, y), id = mod(i + c, COARSE) + 7.0;
      float pick = rnd(id + 300.0);
      if (pick < 0.80) continue;
      vec2 o = c + vec2(rnd(id), rnd(id + 57.0)) - f;
      float r = mix(0.12, 0.30, rnd(id + 131.0));
      float dome = r * r - dot(o, o);
      if (dome > 0.0) {
        float h = sqrt(dome) * 0.35 * TILE / COARSE;
        if (h > best.x) best = vec2(h, pick);
      }
    }
  return best;
}
float relief(vec2 uv) {
  float h = 0.0, period = 11.0, slope = 0.014;
  for (int k = 0; k < 6; k++) {
    h += (cells(uv, period, 500.0 + 71.0 * float(k)) - 0.5) * slope * TILE / period;
    period *= 2.0;
    slope *= 1.45;
  }
  return h + coarse(uv).x;
}
void main() {
  float e = 1.0 / 1024.0;
  float h = relief(vUv);
  vec2 s = vec2(relief(vUv + vec2(e, 0.0)) - relief(vUv - vec2(e, 0.0)), relief(vUv + vec2(0.0, e)) - relief(vUv - vec2(0.0, e))) / (2.0 * e * TILE);
  vec2 g = coarse(vUv);
  float id = rnd(floor(vUv * 1024.0) + 11.0);
  float tone = 0.5 + 0.20 * (id - 0.5) + 0.05 * (cells(vUv, 44.0, 900.0) - 0.5);
  // coarse grains: dark minerals, or pale quartz
  if (g.y > 0.0) tone += g.y > 0.93 ? 0.13 : (g.y < 0.86 ? -0.17 : -0.03);
  gl_FragColor = vec4(tone, clamp(s, -1.0, 1.0) * 0.5 + 0.5, id);
}`;

// sand snakes, 36 m along the wind by 9 m across: R thin filaments that fork
// and fray, G the haze of grains they drag along
const streamersFragment = /* glsl */ `
${periodic}
float web(vec2 uv, vec2 period, float seed) {
  vec2 q = uv * period, i = floor(q), f = q - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 j = mod(i + 1.0, period) + seed;
  i = mod(i, period) + seed;
  return mix(mix(rnd(i), rnd(vec2(j.x, i.y)), u.x), mix(rnd(vec2(i.x, j.y)), rnd(j), u.x), u.y);
}
float thread(float n, float thin) { return pow(1.0 - abs(2.0 * n - 1.0), thin); }
void main() {
  vec2 uv = vUv;
  uv.y += 0.070 * (web(vUv, vec2(4.0, 3.0), 10.0) - 0.5) + 0.022 * (web(vUv, vec2(11.0, 8.0), 20.0) - 0.5) + 0.006 * (web(vUv, vec2(29.0, 23.0), 30.0) - 0.5);
  float a = thread(web(uv, vec2(5.0, 11.0), 40.0), 9.0) * smoothstep(0.30, 0.75, web(vUv, vec2(7.0, 9.0), 50.0));
  float b = thread(web(uv, vec2(8.0, 27.0), 60.0), 7.0) * smoothstep(0.42, 0.80, web(vUv, vec2(12.0, 16.0), 70.0));
  float c = thread(web(uv, vec2(13.0, 61.0), 80.0), 5.0) * smoothstep(0.45, 0.85, web(vUv, vec2(19.0, 24.0), 90.0));
  float fray = mix(0.45, 1.0, web(uv, vec2(46.0, 230.0), 100.0)) * mix(0.6, 1.0, web(uv, vec2(120.0, 380.0), 110.0));
  float haze = 0.55 * web(uv, vec2(6.0, 9.0), 120.0) + 0.30 * web(uv, vec2(14.0, 22.0), 130.0) + 0.15 * web(uv, vec2(31.0, 57.0), 140.0);
  gl_FragColor = vec4(clamp((a + 0.75 * b + 0.5 * c) * fray, 0.0, 1.0), smoothstep(0.36, 0.72, haze), 0.0, 1.0);
}`;

// as they are: height, how it leans away from the middle and around it
const whirlFragment = /* glsl */ `
uniform sampler2D uFrom;
void main() { gl_FragColor = vec4(texelFetch(uFrom, ivec2(gl_FragCoord.xy), 0).rgb, 1.0); }`;
// three pictures one above the other, laid in three quarters of one
const banksFragment = /* glsl */ `
uniform sampler2D uFrom;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  int n = textureSize(uFrom, 0).x, k = at.x / n + 2 * (at.y / n);
  gl_FragColor = k > 2 ? vec4(0.0) : vec4(texelFetch(uFrom, at % n + ivec2(0, k * n), 0).rgb, 1.0);
}`;

/**
 * The sand below the size of a mesh triangle, prepared once on the graphics
 * card: ripples and sand that ran down the steep sides (both simulated in
 * Blender's pipeline, simulate_ripples.py and simulate_flows.py), grains, and the
 * slow noises that vary them. Reading a prepared picture costs a
 * phone twenty times less than computing the noise again for every pixel.
 */
export class SandDetail {
  readonly uniforms = {
    uRipples: { value: null as THREE.Texture | null },
    uGrain: { value: null as THREE.Texture | null },
    uNoise: { value: null as THREE.Texture | null },
    uStreamers: { value: null as THREE.Texture | null },
    uRippleTile: { value: 4.335 },
    uRippleRange: { value: 0.0086 },
    uRippleSpread: { value: new THREE.Vector2() },
    /** metres across and down the tile of the sand that ran */
    uFlowTile: { value: new THREE.Vector2(8, 14) },
    /** metres across the tile of the undulations, east and north: sixteen waves of Blender's noise */
    uSwellTile: { value: new THREE.Vector2(16 / 0.35, 16 / (0.35 * 0.45)) },
  };
  private readonly targets: { dispose(): void }[] = [];
  private azimuth = 0;
  /** the simulated ripples, as they came */
  height!: THREE.Texture;
  /** What the sand looks like where something turns it (world/Whirl.ts), once there is: two pictures of the branch blender. */
  whirl!: (whirl: THREE.Texture, banks: THREE.Texture) => void;
  /** paints the ripples again, for a sun that stands elsewhere */
  private ripples!: (azimuth: number) => void;

  static async load(base: string, renderer: THREE.WebGLRenderer, sunAzimuth: number, anisotropy: number) {
    const [meta, height, run, flows] = await Promise.all([
      json<RippleMeta>(`${base}/ripples.json`),
      loadHeight(`${base}/ripples.webp`),
      json<FlowMeta>(`${base}/flows.json`),
      loadHeight(`${base}/flows.webp`),
    ]);
    const detail = new SandDetail();
    detail.uniforms.uRippleTile.value = meta.tile_m;
    detail.uniforms.uRippleRange.value = meta.range_m;
    detail.uniforms.uRippleSpread.value.set(meta.slope[0] ** 2, meta.slope[1] ** 2);
    detail.uniforms.uFlowTile.value.set(run.across_m, run.down_m);
    const tiles = layers(renderer, SIZE, 5, THREE.HalfFloatType, anisotropy); // the last two wait for what turns the sand
    detail.whirl = (whirl, banks) => {
      for (const t of [whirl, banks]) t.minFilter = t.magFilter = THREE.NearestFilter;
      tiles.draw(3, whirlFragment, { uFrom: { value: whirl } });
      tiles.draw(4, banksFragment, { uFrom: { value: banks } });
    };
    detail.ripples = (azimuth) => {
      const az = THREE.MathUtils.degToRad(azimuth);
      detail.azimuth = azimuth;
      tiles.draw(0, ripplesFragment, {
        uHeight: { value: height },
        uTile: { value: meta.tile_m },
        uRange: { value: meta.range_m },
        uTowards: { value: new THREE.Vector2(Math.sin(az), Math.cos(az)) },
      });
    };
    flows.minFilter = flows.magFilter = THREE.NearestFilter;
    tiles.draw(1, flowsFragment, {
      uHeight: { value: flows },
      uCell: { value: new THREE.Vector2(run.across_m / SIZE, run.down_m / SIZE) },
      uRange: { value: run.range_m },
    });
    flows.dispose();
    tiles.draw(2, swellsFragment, { uTile: detail.uniforms.uSwellTile });
    detail.ripples(sunAzimuth);
    detail.targets.push(tiles.target);
    detail.uniforms.uRipples.value = tiles.target.texture;
    detail.uniforms.uGrain.value = detail.paint(renderer, grainFragment, 1024, THREE.UnsignedByteType, Math.min(4, anisotropy));
    detail.uniforms.uNoise.value = detail.paint(renderer, noiseFragment, 512, THREE.UnsignedByteType, 1);
    detail.uniforms.uStreamers.value = detail.paint(renderer, streamersFragment, 1024, THREE.UnsignedByteType, Math.min(4, anisotropy));
    detail.height = height;
    return detail;
  }

  /** The shadow a crest throws depends on where the sun stands; `least`: how far it must have turned, degrees. */
  aim(azimuth: number, least = 0.5) {
    const off = Math.abs(azimuth - this.azimuth) % 360;
    if (Math.min(off, 360 - off) >= least) this.ripples(azimuth);
  }

  private paint(...how: Parameters<typeof paint>) {
    const target = paint(...how);
    this.targets.push(target);
    return target.texture;
  }

  dispose() {
    this.height.dispose();
    this.targets.forEach((t) => t.dispose());
  }
}
