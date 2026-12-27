/** A square kilometre of the dunes of Ocrane for the test page: its heights, its sand, its evening. The game has its own; only `furrowsPars` is of use there. */
import { BackSide, BufferAttribute, BufferGeometry, Color, DataTexture, DirectionalLight, FloatType, HemisphereLight, Mesh, MeshStandardMaterial, NearestFilter, PMREMGenerator, RedFormat, Scene, ShaderMaterial, SphereGeometry, Vector2, Vector3 } from 'three';
import { furrowsPars } from '../furrows.js';

const N = 512, STEP = 2, FINE = 4, M = N * FINE, CELL = STEP / FINE, LOW = 84.828, HIGH = 164.001;
export const SUN = new Vector3(-0.62, 0.36, 0.52).normalize();
const HAZE = new Color(0.66, 0.40, 0.25), ZENITH = new Color(0.20, 0.25, 0.36);

export class Desert {
  constructor(raw) {
    const a = new Uint16Array(raw), h = new Float32Array(N * N);
    for (let i = 0; i < a.length; i++) h[i] = LOW + (a[i] / 65535) * (HIGH - LOW) - 100;
    // ---- a curve through the measures, one every half metre, with the low swells that a machine feels
    const at = (i, j) => h[mirror(i) * N + mirror(j)], w = Array.from({ length: FINE }, (_, k) => { const t = k / FINE; return [-0.5 * t + t * t - 0.5 * t ** 3, 1 - 2.5 * t * t + 1.5 * t ** 3, 0.5 * t + 2 * t * t - 1.5 * t ** 3, -0.5 * t * t + 0.5 * t ** 3]; });
    const f = (this.h = new Float32Array(M * M)), rows = new Float32Array(N * M);
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const q = w[j % FINE], b = Math.floor(j / FINE); rows[i * M + j] = q[0] * at(i, b - 1) + q[1] * at(i, b) + q[2] * at(i, b + 1) + q[3] * at(i, b + 2); }
    const seed = Float32Array.from({ length: 65536 }, ((s) => () => (s = (s * 16807) % 2147483647) / 1073741823 - 1)(77)), noise = (x, y) => {
      const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v), g = (p, q) => seed[((p & 255) << 8) | (q & 255)];
      return (g(i, j) * (1 - su) + g(i + 1, j) * su) * (1 - sv) + (g(i, j + 1) * (1 - su) + g(i + 1, j + 1) * su) * sv;
    };
    for (let i = 0; i < M; i++) {
      const q = w[i % FINE], b = Math.floor(i / FINE), r = [-1, 0, 1, 2].map((k) => mirror(b + k) * M);
      for (let j = 0; j < M; j++) f[i * M + j] = q[0] * rows[r[0] + j] + q[1] * rows[r[1] + j] + q[2] * rows[r[2] + j] + q[3] * rows[r[3] + j] + 0.075 * noise(j * 0.09, i * 0.1) + 0.05 * noise(j * 0.17 + 40, i * 0.22);
    }
    // ---- where the dunes throw their shade: from each place, a walk towards the sun
    const shade = new Float32Array(N * N), sx = SUN.x / Math.hypot(SUN.x, SUN.z), sz = -SUN.z / Math.hypot(SUN.x, SUN.z), rise = SUN.y / Math.hypot(SUN.x, SUN.z);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      let lit = 1;
      const h0 = h[i * N + j] + 0.15;
      for (let k = 1; k < 80 && lit > 0; k++) { const d = k * 1.3; lit = Math.min(lit, 0.5 + (h0 + d * STEP * rise - at(Math.round(i + sz * d), Math.round(j + sx * d))) / (0.35 + 0.10 * d)); }
      shade[i * N + j] = Math.max(lit, 0);
    }
    const map = (v, n) => { const t = new DataTexture(v, n, n, RedFormat, FloatType); t.minFilter = t.magFilter = NearestFilter; t.needsUpdate = true; return t; };
    this.heights = map(f, M);
    this.shade = map(shade, N);
    this.ground = (x, z) => {                                  // the same sums as in the shader below
      const u = x / CELL + M / 2, v = -z / CELL + M / 2, j = Math.floor(u), i = Math.floor(v), a_ = u - j, b_ = v - i, g = (p, q) => f[fold(p) * M + fold(q)];
      return (g(i, j) * (1 - a_) + g(i, j + 1) * a_) * (1 - b_) + (g(i + 1, j) * (1 - a_) + g(i + 1, j + 1) * a_) * b_;
    };
  }

  build(scene, renderer, furrows, { fine = 1 } = {}) {
    const uniforms = (this.uniforms = { uHeights: { value: this.heights }, uShade: { value: this.shade }, uFurrows: { value: furrows.texture }, uFurrowsAt: { value: furrows.at }, uMid: { value: new Vector2() }, uEye: { value: new Vector3() }, uSunTo: { value: SUN } });
    const pars = /* glsl */ `
uniform highp sampler2D uHeights, uShade; uniform vec2 uMid; uniform vec3 uEye, uSunTo;
int fold(int i, int n) { i = i % (2 * n); if (i < 0) i += 2 * n; return i < n ? i : 2 * n - 1 - i; }
float cell(sampler2D m, vec2 p, int n) { vec2 b = floor(p), f = p - b; ivec2 i = ivec2(b);
  return mix(mix(texelFetch(m, ivec2(fold(i.x, n), fold(i.y, n)), 0).r, texelFetch(m, ivec2(fold(i.x + 1, n), fold(i.y, n)), 0).r, f.x), mix(texelFetch(m, ivec2(fold(i.x, n), fold(i.y + 1, n)), 0).r, texelFetch(m, ivec2(fold(i.x + 1, n), fold(i.y + 1, n)), 0).r, f.x), f.y); }
float high(vec2 xz) { return cell(uHeights, vec2(xz.x, -xz.y) / ${CELL.toFixed(1)} + ${M / 2}.0, ${M}); }
${furrowsPars}`;
    const sand = (this.sand = new MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, envMapIntensity: 0.55 }));
    sand.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uniforms);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${pars}\nvarying vec3 vAt;`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
        .replace('#include <begin_vertex>', `vec2 at = uMid + position.xz; float r = length(position.xz);
  vec3 transformed = vec3(at.x, high(at) + (r < 26.0 ? furrow(at).x : 0.0), at.y); vAt = transformed;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${pars}\nvarying vec3 vAt;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
float some(vec2 p) { return 0.55 * noise(p) + 0.3 * noise(p * 2.03 + 5.0) + 0.15 * noise(p * 4.1 + 11.0); }
vec4 stirred;
// the ripples that the wind draws, one every 19 cm: a long side, a short one
float ripple(vec2 p) { vec2 q = vec2(dot(p, vec2(0.94, -0.34)), dot(p, vec2(0.34, 0.94))); float w = fract(q.x / 0.19 + 2.6 * noise(p * 0.55) + 1.1 * noise(vec2(q.x * 0.9, q.y * 1.7) + 9.0)); w = w < 0.7 ? w / 0.7 : (1.0 - w) / 0.3; return w * w * (3.0 - 2.0 * w); }`)
        .replace('#include <color_fragment>', `
  stirred = furrow(vAt.xz);
  float away = distance(vAt, uEye), grain = noise(vAt.xz * 330.0) * 0.6 + noise(vAt.xz * 790.0) * 0.4, near = 1.0 - smoothstep(3.0, 14.0, away);
  vec3 sandy = mix(vec3(0.43, 0.257, 0.13), mix(vec3(0.27, 0.15, 0.068), vec3(0.60, 0.375, 0.20), smoothstep(0.2, 0.8, grain)), 0.65 * near);
  sandy = mix(sandy, vec3(0.36, 0.205, 0.10), 0.35 * smoothstep(0.35, 0.7, some(vAt.xz * 0.35)));
  sandy = mix(sandy, vec3(0.33, 0.185, 0.088), 0.34 * stirred.w);
  diffuseColor.rgb = sandy;`)
        .replace('#include <normal_fragment_begin>', `
  float e = 0.6; vec2 lean = vec2(high(vAt.xz + vec2(e, 0.0)) - high(vAt.xz - vec2(e, 0.0)), high(vAt.xz + vec2(0.0, e)) - high(vAt.xz - vec2(0.0, e))) / (2.0 * e);
  float steep = length(lean), calm = (1.0 - stirred.w) * (1.0 - smoothstep(12.0, 75.0, away)) * mix(0.35, 1.0, smoothstep(0.3, 0.62, noise(vAt.xz * 0.22))) * (1.0 - 0.7 * smoothstep(0.42, 0.6, steep));
  float d = 0.012 + 0.0016 * away, rp = ripple(vAt.xz);
  lean += 0.0085 * calm * vec2(ripple(vAt.xz + vec2(d, 0.0)) - rp, ripple(vAt.xz + vec2(0.0, d)) - rp) / d;
  lean += vec2(stirred.y, -stirred.z);
  float lump = near * 0.35 + 0.0; vec2 k = vAt.xz * 26.0;
  lean += (0.22 * stirred.w * (1.0 - smoothstep(6.0, 22.0, away)) + 0.05 * near) * vec2(some(k + vec2(0.35, 0.0)) - some(k - vec2(0.35, 0.0)), some(k + vec2(0.0, 0.35)) - some(k - vec2(0.0, 0.35))) * 2.0;
  vec3 normal = normalize((viewMatrix * vec4(normalize(vec3(-lean.x, 1.0, -lean.y)), 0.0)).xyz);
  vec3 nonPerturbedNormal = normal;`)
        .replace('#include <normal_fragment_maps>', '')
        .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
  float open = smoothstep(0.0, 1.0, cell(uShade, vec2(vAt.x, -vAt.z) / ${STEP}.0 + ${N / 2}.0 - 0.0, ${N})); reflectedLight.directDiffuse *= open; reflectedLight.directSpecular *= 0.0;
  reflectedLight.indirectDiffuse *= 1.0 - 0.30 * clamp(-stirred.x / 0.05, 0.0, 1.0);`)
        .replace('#include <opaque_fragment>', `#include <opaque_fragment>
  vec3 look = normalize(vAt - uEye); float into = pow(max(dot(look, uSunTo), 0.0), 7.0);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(${HAZE.toArray().map((v) => v.toFixed(3))}) + into * vec3(0.75, 0.40, 0.15), 1.0 - exp(-away / 900.0));`);
    };
    // ---- a disc around the machine, finer in its middle
    const rings = [0];
    while (rings.at(-1) < 2600) rings.push(rings.at(-1) + Math.max(0.05 / fine, (rings.at(-1) - 4.5) * 0.034 / fine));
    const around = Math.round(560 * fine), P = new Float32Array(rings.length * around * 3), I = [];
    rings.forEach((r, i) => { for (let j = 0; j < around; j++) { const a_ = (2 * Math.PI * (j + 0.5 * (i % 2))) / around; P.set([r * Math.sin(a_), 0, r * Math.cos(a_)], 3 * (i * around + j)); } });
    for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < around; j++) { const k = (j + 1) % around, a_ = i * around, b = a_ + around; I.push(a_ + j, b + j, a_ + k, a_ + k, b + j, b + k); }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(P, 3));
    g.setIndex(new BufferAttribute(new Uint32Array(I), 1));
    this.mesh = new Mesh(g, sand);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    // ---- the evening
    const sky = new Mesh(new SphereGeometry(3000, 48, 32), new ShaderMaterial({
      side: BackSide, depthWrite: false, uniforms: { uSunTo: { value: SUN }, uHaze: { value: HAZE }, uZenith: { value: ZENITH }, uDisc: { value: 1 } },
      vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0); }',
      fragmentShader: /* glsl */ `
varying vec3 vD; uniform vec3 uSunTo, uHaze, uZenith; uniform float uDisc;
void main() {
  vec3 d = normalize(vD); float up = max(d.y, 0.0), s = max(dot(d, uSunTo), 0.0);
  vec3 c = mix(uHaze, uZenith, 1.0 - exp(-up * 3.6));
  c += pow(s, 7.0) * vec3(0.75, 0.40, 0.15) * exp(-up * 1.5) + pow(s, 90.0) * vec3(1.6, 1.0, 0.5) + uDisc * smoothstep(0.99955, 0.99975, s) * vec3(40.0, 27.0, 15.0);
  if (d.y < 0.0) c = mix(c, vec3(0.30, 0.165, 0.08), smoothstep(0.0, -0.04, d.y) * (1.0 - uDisc));
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` }));
    sky.renderOrder = -1;
    sky.frustumCulled = false;
    this.sky = sky;
    sky.material.uniforms.uDisc.value = 0;
    const small = new Scene().add(sky), pmrem = new PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(small, 0, 0.1, 5000).texture;
    sky.material.uniforms.uDisc.value = 1;
    this.sun = new DirectionalLight(new Color(1.0, 0.72, 0.46), 5.4);
    this.sun.castShadow = true;
    const c = this.sun.shadow;
    c.mapSize.set(2048, 2048);
    Object.assign(c.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 90 });
    c.bias = -0.0004;
    c.normalBias = 0.02;
    scene.add(this.mesh, sky, this.sun, this.sun.target, new HemisphereLight(new Color(0.55, 0.60, 0.75), new Color(0.62, 0.36, 0.18), 0.55));
  }

  /** at: what everything turns around. */
  follow(at, eye) {
    this.uniforms.uMid.value.set(at.x, at.z);
    this.uniforms.uEye.value.copy(eye);
    this.sky.position.copy(eye);
    this.sun.target.position.copy(at);
    this.sun.position.copy(at).addScaledVector(SUN, 45);
    this.sun.target.updateMatrixWorld();
  }

  /** Light on what stands there: 0 in the shade of a dune. */
  open(x, z) {
    const i = mirror(Math.round(-z / STEP + N / 2)), j = mirror(Math.round(x / STEP + N / 2)), v = this.shade.image.data[i * N + j];
    return v * v * (3 - 2 * v);
  }
}
const mirror = (i) => { i = ((i % (2 * N)) + 2 * N) % (2 * N); return i < N ? i : 2 * N - 1 - i; };
const fold = (i) => { i = ((i % (2 * M)) + 2 * M) % (2 * M); return i < M ? i : 2 * M - 1 - i; };
