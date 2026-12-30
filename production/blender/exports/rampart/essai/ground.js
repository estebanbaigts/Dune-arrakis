/** The desert of the rampart for the test page: the sheets of ground.json, their sand, their light. The game has its own. */
import { BackSide, BufferAttribute, BufferGeometry, Color, DataTexture, DirectionalLight, HemisphereLight, LinearFilter, Mesh, MeshStandardMaterial, NearestFilter, PMREMGenerator, RedFormat, RedIntegerFormat, Scene, ShaderMaterial, SphereGeometry, UnsignedByteType, UnsignedShortType, Vector2, Vector3 } from 'three';
import { furrowsPars } from '../../rides/furrows.js';
import { unpacked } from '../rampart.js';

/** Light: what the sun brings, the colours of the sky at the horizon and above, and how far one sees (metres). */
export const LIGHT = { sun: new Color(8.0, 5.7, 3.5), haze: new Color(0.215, 0.195, 0.165), zenith: new Color(0.062, 0.078, 0.112), sky: new Color(0.33, 0.36, 0.38), far: 9000 };
const vec = (c) => `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;

/** What rampart.js asks for: the light of this desert, in GLSL. */
/** How far one sees where the eye stands, metres: between high walls the sun does not light the dust of the air, and far less of it is seen. */
const clear = { value: LIGHT.far };
export const air = (uniforms) => ({
  uniforms: { ...uniforms, uClear: clear }, pars: `uniform sampler2D uShade; uniform vec3 uEye; uniform float uClear;
float shadeAt(vec2 xz) { vec2 q = vec2(xz.x, -xz.y) / 8192.0 + 0.5; return any(greaterThan(abs(q - 0.5), vec2(0.495))) ? 1.0 : smoothstep(0.0, 1.0, texture(uShade, q).r); }`,
  sky: `${vec(LIGHT.sky)} * (0.62 + 0.38 * n.y)`, sun: 'shadeAt(world.xz)',
  through: `mix(${vec(LIGHT.haze)}, light, exp(-distance(world, cameraPosition) / uClear))`,
});

export class Ground {
  static async load(at, light) {
    const told = await (await fetch(new URL('ground.json', at))).json(), sheets = {};
    await Promise.all([['near', light ? 'light' : 'fine'], ['far', light ? 'far_light' : 'far']].map(async ([k, name]) => {
      const q = told.sheets[name], raw = new Uint8Array(await new Response((await fetch(new URL(q.file, at))).body.pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
      sheets[k] = { n: q.resolution, extent: q.extent_m, low: q.min_m, step: q.step_m, v: unpacked(raw, q.resolution, q.resolution) };
    }));
    return new Ground(sheets);
  }

  constructor(sheets) {
    this.sheets = sheets;
    const read = ({ n, extent, low, step, v }, x, z) => {
      const p = Math.min(Math.max((x / extent + 0.5) * n - 0.5, 0), n - 1.001), q = Math.min(Math.max((-z / extent + 0.5) * n - 0.5, 0), n - 1.001), j = Math.floor(p), i = Math.floor(q), a = p - j, b = q - i, o = i * n + j;
      return low + step * ((v[o] * (1 - a) + v[o + 1] * a) * (1 - b) + (v[o + n] * (1 - a) + v[o + n + 1] * a) * b);
    };
    this.at = (x, z) => read(Math.max(Math.abs(x), Math.abs(z)) < 4092 ? sheets.near : sheets.far, x, z);
  }

  /** Where the dunes throw their shade: from each place, a walk towards the sun. */
  shade(sun) {
    const { n, v, step } = this.sheets.near, M = 1024, k = n / M, h = new Float32Array(M * M), out = new Uint8Array(M * M), cell = 8192 / M, flat = Math.hypot(sun.x, sun.z), sx = sun.x / flat, sz = -sun.z / flat, rise = sun.y / flat;
    for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) h[i * M + j] = v[i * k * n + j * k + (k > 1 ? (n + 1) * (k >> 1) : 0)] * step;
    for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) {
      const h0 = h[i * M + j] + 0.6; let lit = 1;
      for (let d = 1.5; d < 190 && lit > 0; d *= 1.09, d += 0.5) { const a = Math.round(i + sz * d), b = Math.round(j + sx * d); if (a < 0 || b < 0 || a >= M || b >= M) break; const over = h0 + d * cell * rise; if (over > h0 + 250) break; lit = Math.min(lit, 0.5 + (over - h[a * M + b]) / (1.6 + 0.10 * d)); }
      out[i * M + j] = Math.max(0, lit) * 255;
    }
    const t = this.shades ?? new DataTexture(out, M, M, RedFormat, UnsignedByteType);
    t.image.data = out; t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true;
    return (this.shades = t);
  }

  build(scene, renderer, furrows, sun, open, { fine = 1 } = {}) {
    const sheet = ({ n, v }) => { const t = new DataTexture(v, n, n, RedIntegerFormat, UnsignedShortType); t.internalFormat = 'R16UI'; t.minFilter = t.magFilter = NearestFilter; t.unpackAlignment = 2; t.needsUpdate = true; return t; }, { near, far } = this.sheets;
    this.sun = sun.clone();
    const uniforms = (this.uniforms = { uNear: { value: sheet(near) }, uFar: { value: sheet(far) }, uShade: { value: this.shade(sun) }, uOpen: { value: open }, uFurrows: { value: furrows.texture }, uFurrowsAt: { value: furrows.at }, uMid: { value: new Vector2() }, uEye: { value: new Vector3() }, uSunTo: { value: this.sun }, uUndo: { value: new Vector2(1, 1) }, uClear: clear, uBounce: { value: new Color(1, 1, 1) } });
    const told = (s) => `vec4(${s.extent.toFixed(1)}, ${s.n.toFixed(1)}, ${s.low.toFixed(5)}, ${s.step.toFixed(8)})`;
    this.pars = /* glsl */ `
uniform highp usampler2D uNear, uFar; uniform vec2 uMid; uniform vec3 uSunTo;
float sheet(highp usampler2D m, vec4 s, vec2 xz) { vec2 p = clamp((vec2(xz.x, -xz.y) / s.x + 0.5) * s.y - 0.5, 0.0, s.y - 1.001), b = floor(p), f = p - b; ivec2 i = ivec2(b);
  vec4 h = vec4(texelFetch(m, i, 0).r, texelFetch(m, i + ivec2(1, 0), 0).r, texelFetch(m, i + ivec2(0, 1), 0).r, texelFetch(m, i + ivec2(1, 1), 0).r); return s.z + s.w * mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
float high(vec2 xz) { return max(abs(xz.x), abs(xz.y)) < 4092.0 ? sheet(uNear, ${told(near)}, xz) : sheet(uFar, ${told(far)}, xz); }`;
    const sand = (this.sand = new MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, envMapIntensity: 0 }));
    this.ready = (sunMap) => {
      sand.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, uniforms, sunMap.uniforms);
        s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${this.pars}\n${furrowsPars}\nvarying vec3 vAt;`)
          .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
          .replace('#include <begin_vertex>', `vec2 at = uMid + position.xz; float r = length(position.xz);
  vec3 transformed = vec3(at.x, high(at) + (r < 26.0 ? furrow(at).x : 0.0), at.y); vAt = transformed;`);
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${this.pars}\n${furrowsPars}\n${sunMap.glsl}\n${air({}).pars}\nuniform sampler2D uOpen; uniform vec2 uUndo; uniform vec3 uBounce;\nvarying vec3 vAt;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
float some(vec2 p) { return 0.55 * noise(p) + 0.3 * noise(p * 2.03 + 5.0) + 0.15 * noise(p * 4.1 + 11.0); }
vec4 stirred; vec3 lie;
// the ripples that the wind draws, one every 19 cm: a long side, a short one
float ripple(vec2 p) { vec2 q = vec2(dot(p, vec2(0.94, -0.34)), dot(p, vec2(0.34, 0.94))); float w = fract(q.x / 0.19 + 2.6 * noise(p * 0.55) + 1.1 * noise(vec2(q.x * 0.9, q.y * 1.7) + 9.0)); w = w < 0.7 ? w / 0.7 : (1.0 - w) / 0.3; return w * w * (3.0 - 2.0 * w); }`)
          .replace('#include <color_fragment>', `
  stirred = furrow(vAt.xz);
  float away = distance(vAt, uEye), wide = length(fwidth(vAt.xz)), near = 1.0 - smoothstep(3.0, 14.0, away);
  // what is finer than the screen can show would draw rings on it: grains and ripples fade before that
  float grain = 0.5 + 0.6 * (noise(vAt.xz * 330.0) - 0.5) * (1.0 - smoothstep(0.0012, 0.0036, wide)) + 0.4 * (noise(vAt.xz * 790.0) - 0.5) * (1.0 - smoothstep(0.0005, 0.0015, wide));
  vec3 sandy = mix(vec3(0.53, 0.33, 0.175), mix(vec3(0.36, 0.21, 0.10), vec3(0.70, 0.45, 0.25), smoothstep(0.2, 0.8, grain)), 0.65 * near);
  sandy *= mix(1.0, 0.86, smoothstep(0.35, 0.7, some(vAt.xz * 0.04)));
  sandy = mix(sandy, vec3(0.40, 0.23, 0.115), 0.34 * stirred.w);
  diffuseColor.rgb = sandy;`)
          .replace('#include <normal_fragment_begin>', `
  float e = max(1.6, 0.004 * away); vec2 lean = vec2(high(vAt.xz + vec2(e, 0.0)) - high(vAt.xz - vec2(e, 0.0)), high(vAt.xz + vec2(0.0, e)) - high(vAt.xz - vec2(0.0, e))) / (2.0 * e);
  lie = normalize(vec3(-lean.x, 1.0, -lean.y));
  float steep = length(lean), calm = (1.0 - stirred.w) * (1.0 - smoothstep(6.0, 42.0, away)) * (1.0 - smoothstep(0.26, 0.58, fwidth(dot(vAt.xz, vec2(0.94, -0.34))) / 0.19)) * mix(0.25, 1.0, smoothstep(0.3, 0.62, noise(vAt.xz * 0.22))) * (1.0 - 0.7 * smoothstep(0.42, 0.6, steep));
  float d = 0.012 + 0.0016 * away, rp = ripple(vAt.xz);
  lean += 0.0048 * calm * vec2(ripple(vAt.xz + vec2(d, 0.0)) - rp, ripple(vAt.xz + vec2(0.0, d)) - rp) / d;
  lean += vec2(stirred.y, -stirred.z);
  vec2 k = vAt.xz * 26.0;
  lean += (0.22 * stirred.w * (1.0 - smoothstep(6.0, 22.0, away)) + 0.05 * near) * (1.0 - smoothstep(0.004, 0.013, wide)) * vec2(some(k + vec2(0.35, 0.0)) - some(k - vec2(0.35, 0.0)), some(k + vec2(0.0, 0.35)) - some(k - vec2(0.0, 0.35))) * 2.0;
  vec3 normal = normalize((viewMatrix * vec4(normalize(vec3(-lean.x, 1.0, -lean.y)), 0.0)).xyz);
  vec3 nonPerturbedNormal = normal;`)
          .replace('#include <normal_fragment_maps>', '')
          .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
  { vec2 q = vec2(vAt.x, vAt.z) / 8192.0 + 0.5; float open = any(greaterThan(abs(q - 0.5), vec2(0.495))) ? 1.0 : texture(uOpen, vec2(q.x, q.y)).r, lit = shadeAt(vAt.xz) * rampartSun(vAt, lie) * uUndo.x; open *= open / (open + 0.05);
    reflectedLight.directDiffuse *= lit; reflectedLight.directSpecular *= 0.0;
    // where little of the sky is seen, what comes has already touched the red rock
    reflectedLight.indirectDiffuse *= 1.0 + 0.42 * calm * (rp - 0.6);      // the sky does not reach the bottom of the ripples
    reflectedLight.indirectDiffuse *= mix(uBounce, vec3(1.0), smoothstep(0.08, 0.85, open)) * uUndo.y * open * (1.0 - 0.30 * clamp(-stirred.x / 0.05, 0.0, 1.0));
    reflectedLight.indirectDiffuse += diffuseColor.rgb * RECIPROCAL_PI * ${vec(LIGHT.sun)} * vec3(0.30, 0.20, 0.09) * 0.11 * (1.0 - open) * smoothstep(0.02, 0.30, open); }`)
          .replace('#include <opaque_fragment>', `#include <opaque_fragment>
  gl_FragColor.rgb = mix(${vec(LIGHT.haze)}, gl_FragColor.rgb, exp(-away / uClear));`);
      };
      sand.needsUpdate = true;
    };
    // ---- a disc around the eye, finer in its middle
    const rings = [0];
    while (rings.at(-1) < 14000) rings.push(rings.at(-1) + Math.max(0.06 / fine, (rings.at(-1) - 5) * 0.026 / fine));
    const around = Math.round(620 * fine), P = new Float32Array(rings.length * around * 3), I = [];
    rings.forEach((r, i) => { for (let j = 0; j < around; j++) { const a = (2 * Math.PI * (j + 0.5 * (i % 2))) / around; P.set([r * Math.sin(a), 0, r * Math.cos(a)], 3 * (i * around + j)); } });
    for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < around; j++) { const k = (j + 1) % around, a = i * around, b = a + around; I.push(a + j, b + j, a + k, a + k, b + j, b + k); }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(P, 3));
    g.setIndex(new BufferAttribute(new Uint32Array(I), 1));
    this.mesh = Object.assign(new Mesh(g, sand), { frustumCulled: false, receiveShadow: true });
    // ---- the sky
    const sky = (this.sky = new Mesh(new SphereGeometry(100, 48, 32), new ShaderMaterial({
      side: BackSide, depthWrite: false, depthTest: false, uniforms: { uSunTo: uniforms.uSunTo, uDisc: { value: 0 } },
      vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0); }',
      fragmentShader: `varying vec3 vD; uniform vec3 uSunTo; uniform float uDisc;
void main() { vec3 d = normalize(vD); float up = max(d.y, 0.0), s = max(dot(d, uSunTo), 0.0);
  vec3 c = mix(${vec(LIGHT.haze)}, ${vec(LIGHT.zenith)}, 1.0 - exp(-up * 2.6)); c += (pow(s, 6.0) * 0.16 * exp(-up * 1.5) + pow(s, 60.0) * 0.6) * vec3(1.0, 0.68, 0.40) + uDisc * smoothstep(0.99990, 0.99996, s) * vec3(300.0, 200.0, 110.0);
  if (d.y < 0.0) c = mix(c, vec3(0.20, 0.12, 0.06), smoothstep(0.0, -0.04, d.y) * (1.0 - uDisc)); gl_FragColor = vec4(c * (1.0 + 0.02 * (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5)), 1.0); }` })));
    Object.assign(sky, { renderOrder: -1, frustumCulled: false });
    const small = new Scene().add(sky), pmrem = new PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(small, 0, 0.1, 5000).texture;
    sky.material.uniforms.uDisc.value = 1;
    this.lamp = new DirectionalLight(LIGHT.sun, 1);
    this.lamp.castShadow = true;
    const c = this.lamp.shadow;
    c.mapSize.set(1024, 1024);
    Object.assign(c.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 140 });
    c.bias = -0.0004; c.normalBias = 0.02;
    scene.add(this.mesh, sky, this.lamp, this.lamp.target, (this.air = new HemisphereLight(LIGHT.sky, new Color(0.20, 0.13, 0.08), 1)));
  }

  /** The light on whoever stands there (the sand has its own, computed at each point): the part of the sun, of the sky, 0 to 1. */
  on(sun, sky) {
    this.lamp.intensity = Math.max(sun, 0.02); this.air.intensity = Math.max(sky, 0.04);
    this.uniforms.uUndo.value.set(1 / this.lamp.intensity, 1 / this.air.intensity);
  }

  /** at: what everything turns around. */
  /** open: the share of the sky that is seen where the eye stands. */
  clears(open) { const k = Math.min(Math.max((0.62 - open) / 0.4, 0), 1); clear.value = LIGHT.far * (1 + 3.6 * k * k * (3 - 2 * k)); }
  follow(at, eye) {
    this.uniforms.uMid.value.set(eye.x, eye.z);
    this.uniforms.uEye.value.copy(eye);
    this.sky.position.copy(eye);
    this.lamp.target.position.copy(at);
    this.lamp.position.copy(at).addScaledVector(this.sun, 60);
    this.lamp.target.updateMatrixWorld();
  }
}
