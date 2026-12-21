import * as THREE from 'three';
import type { Heightfield } from '../world/Heightfield';

// Two layers of wind-blown sand, both GPU-animated and deterministic in time
// (state is a pure function of uTime, so scrubbing the scroll back and forth
// never desynchronises them):
//   1. the saltation sheet: sand streaming a few centimetres above the surface
//      around the camera, gathered in moving streamers
//   2. spindrift: veils of fine sand torn off the dune crests by the wind,
//      blown downwind over the slip faces, glowing when backlit

const common = /* glsl */ `
uniform float uTime;
uniform vec2 uWindDir;       // three.js xz
uniform float uWindSpeed;    // m/s
uniform sampler2D uHeight;   // erg heightfield, metres (row 0 = south)
uniform float uExtent;
uniform float uPlanetRadius;
uniform float uViewportH;
uniform float uTanHalfFov;
uniform vec3 uSunDir;
uniform float uVisibility;
varying float vFog;
varying float vAlpha;
varying float vGlow;
varying float vShade;

float terrainHeight(vec2 xz) {
  ivec2 size = textureSize(uHeight, 0);
  vec2 f = vec2(xz.x + uExtent * 0.5, -xz.y + uExtent * 0.5) / uExtent * vec2(size) - 0.5;
  ivec2 i = clamp(ivec2(floor(f)), ivec2(0), size - 2);
  vec2 t = clamp(f - vec2(i), 0.0, 1.0);
  float a = texelFetch(uHeight, i, 0).r, b = texelFetch(uHeight, i + ivec2(1, 0), 0).r;
  float c = texelFetch(uHeight, i + ivec2(0, 1), 0).r, d = texelFetch(uHeight, i + ivec2(1, 1), 0).r;
  // same planet curvature as the meshes (d^2 / 2R around the origin)
  return mix(mix(a, b, t.x), mix(c, d, t.x), t.y) - dot(xz, xz) / (2.0 * uPlanetRadius);
}
float h11(float p) { return fract(sin(p * 127.1) * 43758.5453); }
float n2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = h11(i.x + i.y * 57.0), b = h11(i.x + 1.0 + i.y * 57.0);
  float c = h11(i.x + (i.y + 1.0) * 57.0), d = h11(i.x + 1.0 + (i.y + 1.0) * 57.0);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float pointSize(float metres, vec4 mv) {
  return clamp(metres * uViewportH / (2.0 * uTanHalfFov) / max(-mv.z, 0.1), 0.0, 90.0);
}
void lighting(vec3 world) {
  vec3 view = normalize(world - cameraPosition);
  float mu = max(dot(view, uSunDir), 0.0);
  vGlow = pow(mu, 10.0) * 2.2 + pow(mu, 3.0) * 0.35;  // forward scattering
  vShade = 0.65 + 0.35 * clamp(uSunDir.y * 3.0, 0.0, 1.0);
  vFog = 1.0 - exp(-length(world - cameraPosition) / uVisibility);
}
`;

const sheetVertex = /* glsl */ `
${common}
attribute vec4 aSeed;
uniform vec3 uFocus;
uniform float uRadius;
void main() {
  float speed = uWindSpeed * (0.45 + 0.9 * aSeed.x);
  vec2 p = (aSeed.yz * 2.0 - 1.0) * uRadius + uWindDir * speed * uTime;
  p = mod(p + uRadius, 2.0 * uRadius) - uRadius;
  vec2 xz = uFocus.xz + p;
  float hop = abs(sin(uTime * (3.0 + 5.0 * aSeed.x) + aSeed.w * 6.283)) * (0.02 + 0.35 * aSeed.x * aSeed.x);
  vec3 world = vec3(xz.x, terrainHeight(xz) + 0.04 + hop, xz.y);
  // streamers: sand moves in braided ribbons that travel with the wind
  vec2 q = xz * vec2(0.045, 0.16) - uWindDir * uTime * 0.25;
  float streamer = smoothstep(0.5, 0.78, n2(q) * 0.7 + n2(q * 2.3 + 11.0) * 0.3);
  float edge = 1.0 - smoothstep(0.7, 1.0, length(p) / uRadius);
  vAlpha = streamer * edge * (0.35 + 0.5 * aSeed.w);
  lighting(world);
  vec4 mv = viewMatrix * vec4(world, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = pointSize(0.05 + 0.06 * aSeed.x, mv);
  if (gl_PointSize < 0.6) vAlpha *= gl_PointSize / 0.6;
  gl_PointSize = max(gl_PointSize, 1.0);
}`;

const plumeVertex = /* glsl */ `
${common}
attribute vec4 aSeed;
attribute vec4 aEmitter;    // xyz crest point, w strength
void main() {
  float life = 3.5 + 5.0 * aSeed.x;
  float t = fract(uTime / life + aSeed.y);
  float dist = t * life * uWindSpeed * (1.1 + 0.6 * aSeed.w);
  vec2 side = vec2(-uWindDir.y, uWindDir.x);
  // gusts: the crest does not smoke continuously
  float gust = smoothstep(0.35, 0.75, n2(vec2(aEmitter.x * 0.01 + aEmitter.z * 0.013, uTime * 0.18 - aSeed.y)));
  vec2 xz = aEmitter.xz + uWindDir * dist + side * (aSeed.z - 0.5) * (3.0 + 22.0 * t)
          + side * sin(uTime * 0.7 + aSeed.w * 6.0) * 2.0 * t;
  float rise = (1.2 + 7.0 * aSeed.w * aSeed.w) * sin(3.14159 * min(t * 1.4, 1.0));
  float y = aEmitter.y + rise - max(0.0, dist - 8.0) * 0.32;
  y = max(y, terrainHeight(xz) + 0.15);
  vec3 world = vec3(xz.x, y, xz.y);
  vAlpha = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.45, 1.0, t)) * aEmitter.w * gust * 0.32;
  lighting(world);
  vec4 mv = viewMatrix * vec4(world, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = pointSize(0.8 + 11.0 * t, mv);
  gl_PointSize = max(gl_PointSize, 1.0);
}`;

// Drifting sand: translucent layers draped on the dunes, a few centimetres to
// a metre above the surface. Streamers ("sand snakes") are noise stretched
// along the wind and advected fast; higher layers are fainter and slower.
const driftVertex = /* glsl */ `
${common}
uniform vec3 uFocus;
uniform float uRadius;
uniform float uLayerHeight;
varying vec2 vXZ;
varying float vEdge;
void main() {
  vec2 xz = uFocus.xz + position.xy;
  vXZ = xz;
  vEdge = 1.0 - smoothstep(0.6, 1.0, length(position.xy) / uRadius);
  vec3 world = vec3(xz.x, terrainHeight(xz) + uLayerHeight, xz.y);
  lighting(world);
  vAlpha = 1.0;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const driftFragment = /* glsl */ `
uniform float uTime;
uniform vec2 uWindDir;
uniform float uWindSpeed;
uniform float uLayerOpacity;
uniform float uLayerSpeed;
uniform float uLayerSeed;
uniform vec3 uSandLit;
uniform vec3 uSunColor;
uniform vec3 uHazeColor;
varying vec2 vXZ;
varying float vEdge;
varying float vGlow;
varying float vShade;
varying float vFog;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2d(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y);
}
void main() {
  vec2 side = vec2(-uWindDir.y, uWindDir.x);
  float a = dot(vXZ, uWindDir) - uTime * uWindSpeed * uLayerSpeed;   // along the wind, advected
  float c = dot(vXZ, side);
  // long braided streamers: low frequency across the wind meanders them
  float meander = (n2d(vec2(a * 0.012, c * 0.03) + uLayerSeed) - 0.5) * 5.0;
  vec2 q = vec2(a * 0.12, (c + meander) * 2.2);
  // filter by pixel footprint: far away the filaments average into a veil
  float fw = length(fwidth(q));
  float s = n2d(q + uLayerSeed) * 0.5 + n2d(q * vec2(1.9, 2.6) + 7.3) * 0.3 + n2d(q * vec2(3.7, 5.3) + 2.1) * 0.2;
  float sharp = mix(0.12, 0.5, smoothstep(0.15, 1.2, fw));
  float streak = smoothstep(0.66 - sharp, 0.66 + sharp, s);
  // streamers break up along the wind: wisps, not rails
  streak *= smoothstep(0.35, 0.65, n2d(vec2(a * 0.045, c * 0.35) + uLayerSeed * 3.0));
  streak = mix(streak, 0.12, smoothstep(0.4, 1.5, fw));
  // wide, slow modulation: streamers bunch into braided bands
  float band = smoothstep(0.3, 0.7, n2d(vec2(a * 0.02, c * 0.09) + uLayerSeed * 2.0));
  // gusts: the whole field breathes
  float gust = 0.4 + 0.6 * smoothstep(0.25, 0.75, n2d(vec2(a * 0.004, c * 0.004 + uTime * 0.05) + 3.0));
  float alpha = uLayerOpacity * streak * (0.35 + 0.65 * band) * gust * vEdge;
  if (alpha < 0.002) discard;
  vec3 col = uSandLit * vShade + uSunColor * vGlow * 0.6;
  col = mix(col, uHazeColor, vFog);
  gl_FragColor = vec4(col, alpha);
}`;

const fragment = /* glsl */ `
uniform vec3 uSandLit;      // display-referred sand colour in sunlight
uniform vec3 uSunColor;
uniform vec3 uHazeColor;
varying float vAlpha;
varying float vGlow;
varying float vShade;
varying float vFog;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  if (r2 > 1.0) discard;
  float a = vAlpha * (1.0 - r2) * (1.0 - r2);
  vec3 col = uSandLit * vShade + uSunColor * vGlow;
  col = mix(col, uHazeColor, vFog);
  gl_FragColor = vec4(col, a);
}`;

export interface WindSandOptions {
  sheetCount: number;
  plumeEmitters: number;
  particlesPerPlume: number;
  sheetRadius: number;
}

export const WIND_SAND_DESKTOP: WindSandOptions = { sheetCount: 30000, plumeEmitters: 70, particlesPerPlume: 420, sheetRadius: 220 };
export const WIND_SAND_MOBILE: WindSandOptions = { sheetCount: 10000, plumeEmitters: 30, particlesPerPlume: 260, sheetRadius: 140 };

/** Drift layers: height above the sand (m), opacity, speed factor. */
const DRIFT_LAYERS = [
  { height: 0.1, opacity: 0.45, speed: 0.9 },
  { height: 0.35, opacity: 0.2, speed: 0.75 },
  { height: 0.9, opacity: 0.08, speed: 0.6 },
];

export class WindSand {
  readonly group = new THREE.Group();
  readonly uniforms;
  private sheet: THREE.Points;
  private plumes: THREE.Points;
  private lastEmitFocus = new THREE.Vector3(1e9, 0, 0);
  private drift: THREE.Mesh[] = [];

  constructor(
    private readonly heights: Heightfield,
    private readonly opts: WindSandOptions,
    windDir = new THREE.Vector2(1, 0),
  ) {
    this.uniforms = {
      uTime: { value: 0 },
      uWindDir: { value: windDir.clone().normalize() },
      uWindSpeed: { value: 9 },
      uHeight: { value: heights.texture },
      uExtent: { value: heights.extent },
      uPlanetRadius: { value: heights.meta.planet_radius_m ?? 6.0e6 },
      uViewportH: { value: 900 },
      uTanHalfFov: { value: Math.tan(THREE.MathUtils.degToRad(15)) },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: { value: new THREE.Color(1, 0.85, 0.65) },
      uSandLit: { value: new THREE.Color(0.86, 0.68, 0.48) },
      uFocus: { value: new THREE.Vector3() },
      uHazeColor: { value: new THREE.Color(0.84, 0.58, 0.36) },
      uVisibility: { value: 24000 },
      uRadius: { value: opts.sheetRadius },
    };
    const mat = (vertexShader: string) =>
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader,
        fragmentShader: fragment,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        dithering: true,
      });
    const rng = mulberry32(7);
    const sheetGeo = new THREE.BufferGeometry();
    const seeds = new Float32Array(opts.sheetCount * 4).map(() => rng());
    sheetGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    sheetGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(opts.sheetCount * 3), 3));
    this.sheet = new THREE.Points(sheetGeo, mat(sheetVertex));
    this.sheet.frustumCulled = false;
    this.sheet.name = 'SaltationSheet';

    const n = opts.plumeEmitters * opts.particlesPerPlume;
    const plumeGeo = new THREE.BufferGeometry();
    plumeGeo.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(n * 4).map(() => rng()), 4));
    plumeGeo.setAttribute('aEmitter', new THREE.BufferAttribute(new Float32Array(n * 4), 4));
    plumeGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.plumes = new THREE.Points(plumeGeo, mat(plumeVertex));
    this.plumes.frustumCulled = false;
    this.plumes.name = 'Spindrift';
    this.group.add(this.sheet, this.plumes);

    // drift layers share one draped grid (about 2.5 m between vertices)
    const seg = Math.round((opts.sheetRadius * 2) / 2.5);
    const grid = new THREE.PlaneGeometry(opts.sheetRadius * 2, opts.sheetRadius * 2, seg, seg);
    DRIFT_LAYERS.forEach((l, i) => {
      const m = new THREE.ShaderMaterial({
        uniforms: {
          ...this.uniforms,
          uLayerHeight: { value: l.height },
          uLayerOpacity: { value: l.opacity },
          uLayerSpeed: { value: l.speed },
          uLayerSeed: { value: i * 17.31 },
        },
        vertexShader: driftVertex,
        fragmentShader: driftFragment,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        dithering: true,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(grid, m);
      mesh.frustumCulled = false;
      mesh.renderOrder = 1 + i;
      mesh.name = `SandDrift_${i}`;
      this.drift.push(mesh);
      this.group.add(mesh);
    });
  }

  /** 0 calm .. 1 storm: scales every layer's opacity. */
  setStrength(k: number) {
    this.drift.forEach((m, i) => ((m.material as THREE.ShaderMaterial).uniforms.uLayerOpacity.value = DRIFT_LAYERS[i].opacity * k));
  }

  /** Pick the crests that smoke around `focus` (only when the focus has moved far). */
  private placeEmitters(focus: THREE.Vector3) {
    const rng = mulberry32(Math.floor(focus.x / 300) * 7919 + Math.floor(focus.z / 300));
    const candidates: { x: number; z: number; s: number }[] = [];
    for (let i = 0; i < 4000; i++) {
      const r = 60 + Math.sqrt(rng()) * 1700;
      const a = rng() * Math.PI * 2;
      const x = focus.x + Math.cos(a) * r;
      const z = focus.z + Math.sin(a) * r;
      const s = this.heights.crestScore(x, z);
      if (s > 0.15) candidates.push({ x, z, s });
    }
    candidates.sort((a, b) => b.s - a.s);
    const chosen = candidates.slice(0, this.opts.plumeEmitters);
    const attr = this.plumes.geometry.getAttribute('aEmitter') as THREE.BufferAttribute;
    for (let e = 0; e < this.opts.plumeEmitters; e++) {
      const c = chosen[e % Math.max(chosen.length, 1)] ?? { x: focus.x, z: focus.z, s: 0 };
      const y = this.heights.heightAt(c.x, c.z) + 1.5;
      for (let k = 0; k < this.opts.particlesPerPlume; k++) {
        // spread each emitter along a short stretch of crest (across the wind)
        const along = (rng() - 0.5) * 70;
        const i = e * this.opts.particlesPerPlume + k;
        attr.setXYZW(i, c.x, y, c.z + along, chosen.length ? Math.min(1, 0.4 + c.s) : 0);
      }
    }
    attr.needsUpdate = true;
    this.lastEmitFocus.copy(focus);
  }

  update(time: number, camera: THREE.PerspectiveCamera, viewportH: number, sunDir: THREE.Vector3, sunColor: THREE.Color) {
    const u = this.uniforms;
    u.uTime.value = time;
    u.uViewportH.value = viewportH;
    u.uTanHalfFov.value = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    u.uSunDir.value.copy(sunDir);
    u.uSunColor.value.copy(sunColor);
    // the sheet follows the point on the ground a little ahead of the camera
    const fwd = new THREE.Vector3();
    camera.getWorldDirection(fwd);
    fwd.y = 0;
    fwd.normalize().multiplyScalar(this.opts.sheetRadius * 0.55);
    const snap = 5; // two grid cells: vertices land on the same spots as the focus moves
    u.uFocus.value.set(
      Math.round((camera.position.x + fwd.x) / snap) * snap,
      0,
      Math.round((camera.position.z + fwd.z) / snap) * snap,
    );
    if (this.lastEmitFocus.distanceTo(camera.position) > 400) this.placeEmitters(camera.position);
  }

  dispose() {
    this.drift[0]?.geometry.dispose();
    this.drift.forEach((m) => (m.material as THREE.Material).dispose());
    this.sheet.geometry.dispose();
    this.plumes.geometry.dispose();
    (this.sheet.material as THREE.Material).dispose();
    (this.plumes.material as THREE.Material).dispose();
  }
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
