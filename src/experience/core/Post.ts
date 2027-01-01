import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { noisePars } from '../shaders/light.glsl';
import { foldPars } from './Temporal';

const vertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// 13-tap downsample; the first level weighs by brightness so that the sun's
// disc spreads as a steady glow instead of flickering squares
const downFragment = /* glsl */ `
uniform sampler2D uFrom;
uniform vec2 uTexel;
uniform float uFirst;
uniform float uCeiling;
uniform sampler2D uVeils;
uniform float uWalled;
varying vec2 vUv;
vec3 tap(float x, float y) {
  // a ceiling that keeps the hue: the glare of a red sun stays red
  // (one broken pixel would otherwise blacken a whole block)
  vec3 c = clamp(texture2D(uFrom, vUv + uTexel * vec2(x, y)).rgb, 0.0, 6e4);
  return c * min(1.0, uCeiling / max(max(c.r, max(c.g, c.b)), 1e-4));
}
float k(vec3 c) { return uFirst > 0.5 ? 1.0 / (1.0 + dot(c, vec3(0.2126, 0.7152, 0.0722)) * 0.05) : 1.0; }
void main() {
  vec3 a = tap(-2., 2.), b = tap(0., 2.), c = tap(2., 2.), d = tap(-2., 0.), e = tap(0., 0.), f = tap(2., 0.);
  vec3 g = tap(-2., -2.), h = tap(0., -2.), i = tap(2., -2.), j = tap(-1., 1.), l = tap(1., 1.), m = tap(-1., -1.), n = tap(1., -1.);
  vec3 q0 = (j + l + m + n) * 0.25, q1 = (a + b + d + e) * 0.25, q2 = (b + c + e + f) * 0.25, q3 = (d + e + g + h) * 0.25, q4 = (e + f + h + i) * 0.25;
  float w0 = 0.5 * k(q0), w1 = 0.125 * k(q1), w2 = 0.125 * k(q2), w3 = 0.125 * k(q3), w4 = 0.125 * k(q4);
  gl_FragColor = vec4((q0 * w0 + q1 * w1 + q2 * w2 + q3 * w3 + q4 * w4) / (w0 + w1 + w2 + w3 + w4), 1.0);
  // what stands behind a wall of sand does not glow through it
  if (uFirst * uWalled > 0.5) gl_FragColor.rgb *= 1.0 - min(texture2D(uVeils, vUv).a, 1.0);
}`;

const upFragment = /* glsl */ `
uniform sampler2D uFrom;
uniform vec2 uTexel;
uniform float uGain;
varying vec2 vUv;
void main() {
  vec3 s = texture2D(uFrom, vUv).rgb * 4.0;
  s += (texture2D(uFrom, vUv + uTexel * vec2(-1., 0.)).rgb + texture2D(uFrom, vUv + uTexel * vec2(1., 0.)).rgb
      + texture2D(uFrom, vUv + uTexel * vec2(0., -1.)).rgb + texture2D(uFrom, vUv + uTexel * vec2(0., 1.)).rgb) * 2.0;
  s += texture2D(uFrom, vUv + uTexel * vec2(-1., -1.)).rgb + texture2D(uFrom, vUv + uTexel * vec2(1., -1.)).rgb
     + texture2D(uFrom, vUv + uTexel * vec2(-1., 1.)).rgb + texture2D(uFrom, vUv + uTexel * vec2(1., 1.)).rgb;
  gl_FragColor = vec4(s / 16.0 * uGain, 1.0);
}`;

// what makes the picture on the screen: the layers, and Blender's view transform
const viewPars = /* glsl */ `
precision highp sampler3D;
uniform sampler2D uScene;      // rgb scene-linear radiance, a packed distance
uniform sampler2D uVeils;      // flying sand: light it sends, share it hides
uniform sampler2D uGlow;
uniform sampler3D uLut;
uniform vec2 uLutRange;
uniform float uExposure;
uniform float uGlowGain;
uniform float uVeil;           // 0 black .. 1 open
vec3 view(vec3 c) {
  vec3 q = (log2(max(c, vec3(1e-6))) - uLutRange.x) / (uLutRange.y - uLutRange.x);
  float n = float(textureSize(uLut, 0).x);
  return texture(uLut, clamp(q, 0.0, 1.0) * ((n - 1.0) / n) + 0.5 / n).rgb;
}`;

const finalFragment = /* glsl */ `
${noisePars}
${viewPars}
uniform float uHeat;
uniform float uTime;
uniform float uAspect;
uniform vec2 uTexel;
uniform vec4 uJets[2];         // hot air behind the jets of the craft, in heights of the picture: where it starts, where it is lost
uniform vec3 uHeats[2];        // how wide there and there, how hot
uniform vec4 uFlow;            // how far the eye goes while the shutter is open, metres, right, up and back; how much of it shows
uniform vec2 uLens;            // half-width and half-height of the picture one metre ahead
varying vec2 vUv;
${foldPars}
// seen through it, the desert trembles
vec2 exhaust(vec2 at) {
  vec2 off = vec2(0.0);
  for (int i = 0; i < 2; i++) {
    if (uHeats[i].z <= 0.0) continue;
    vec2 a = uJets[i].xy, d = uJets[i].zw - a;
    float l = max(length(d), 1e-4), t = clamp(dot(at - a, d) / (l * l), 0.0, 1.0);
    float wide = mix(uHeats[i].x, uHeats[i].y, t), away = length(at - a - t * d) / wide;
    if (away >= 1.0) continue;
    float k = smoothstep(1.0, 0.35, away) * smoothstep(0.0, 0.06, t) * (1.0 - t) * uHeats[i].z;
    // cells that stream away with the gas, wider and wider, slower and slower
    vec2 e = d / l;
    float s = log2(1.0 + 6.0 * t);
    vec3 q = vec3(s * 6.0 - uTime * 21.0, dot(at - a, vec2(-e.y, e.x)) / wide * 2.4, 31.0 * float(i));
    off += wide * k * 0.17 * vec2(vnoise(q) - 0.5, vnoise(q + 57.0) - 0.5);
  }
  return off / vec2(uAspect, 1.0);
}
// crisp without halos: sharpens less where the contrast is already strong
vec3 crisp(vec2 uv) {
  vec3 c = fold(texture2D(uScene, uv).rgb);
  vec3 n = fold(texture2D(uScene, uv + vec2(0.0, uTexel.y)).rgb), s = fold(texture2D(uScene, uv - vec2(0.0, uTexel.y)).rgb);
  vec3 e = fold(texture2D(uScene, uv + vec2(uTexel.x, 0.0)).rgb), w = fold(texture2D(uScene, uv - vec2(uTexel.x, 0.0)).rgb);
  vec3 lo = min(c, min(min(n, s), min(e, w))), hi = max(c, max(max(n, s), max(e, w)));
  vec3 k = -0.155 * sqrt(clamp(min(lo, 1.0 - hi) / max(hi, vec3(1e-4)), 0.0, 1.0));
  return unfold(clamp((c + (n + s + e + w) * k) / (1.0 + 4.0 * k), 0.0, 0.99988));
}
const float SAME = 0.15;       // two points whose distances differ by less than that share are on the same side of an edge
// What one rushes past leaves a trace on the film; the craft, which the eye follows, does not. From high up nothing is close
// enough for that: beyond so many metres, all but the sky is taken to be as close as that. Heights of the picture, at most
const float CLOSE = 105.0, LONGEST = 0.05;
vec2 trail(vec2 uv, float far) {
  vec3 p = vec3((2.0 * uv - 1.0) * uLens, -1.0);
  vec3 q = p * min(-1500.0 * log(max(1.0 - far, 1e-5)), CLOSE) / length(p) + uFlow.xyz;
  vec2 d = (uv - 0.5 - 0.5 * q.xy / (max(-q.z, 0.5) * uLens)) * uFlow.w;
  float l = length(d * vec2(uAspect, 1.0));
  return l > LONGEST ? d * (LONGEST / l) : d;
}
vec3 streak(vec2 uv, vec2 way, vec3 here) {
  vec3 s = fold(here);
  float w = 1.0, at = hash12(gl_FragCoord.xy + fract(uTime * 5.31) * 523.0);
  ivec2 top = textureSize(uScene, 0) - 1;
  for (int i = 0; i < TAPS; i++) {
    vec2 p = uv + way * ((float(i) + at) / float(TAPS) - 0.5);
    vec4 c = texelFetch(uScene, clamp(ivec2(p / uTexel), ivec2(0), top), 0);
    if (c.a <= 0.0) continue;
    s += fold(c.rgb);
    w += 1.0;
  }
  return unfold(min(s / w, 0.99988));
}
// The flying sand is drawn at half the definition, as it lies behind or before one point out of four. Along the edge of
// something that stands before it, a pixel takes it from the points on its own side of that edge
float awayOf(ivec2 p) { return -log(max(1.0 - abs(texelFetch(uScene, p, 0).a), 1e-5)); }
vec4 beside(vec4 there, float here) { return max(abs(there / max(here, 1e-4) - 1.0) - SAME, 0.0); }
vec4 flying(vec2 uv) {
  ivec2 all = textureSize(uScene, 0), n = textureSize(uVeils, 0), me = min(ivec2(uv * vec2(all)), all - 1);
  vec2 p = uv * vec2(n) - 0.5, f = fract(p);
  ivec2 at = ivec2(floor(p));
  vec4 there, veils[4];
  for (int i = 0; i < 4; i++) {
    ivec2 q = clamp(at + ivec2(i & 1, i >> 1), ivec2(0), n - 1);
    there[i] = awayOf(min(ivec2((vec2(q) + 0.5) * vec2(all) / vec2(n)), all - 1));
    veils[i] = texelFetch(uVeils, q, 0);
  }
  vec4 w = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
  float here = awayOf(me);
  if (beside(there, here) == vec4(0.0)) return veils[0] * w.x + veils[1] * w.y + veils[2] * w.z + veils[3] * w.w;
  // on the edge itself a pixel is a little of both: how much, its colour between theirs tells
  ivec2 near = me, far = me;
  float least = here, most = here;
  for (int i = 0; i < 9; i++) {
    ivec2 q = clamp(me + 2 * (ivec2(i % 3, i / 3) - 1), ivec2(0), all - 1);
    float z = awayOf(q);
    if (z < least) { least = z; near = q; }
    if (z > most) { most = z; far = q; }
  }
  vec3 c = fold(texelFetch(uScene, me, 0).rgb), a = fold(texelFetch(uScene, near, 0).rgb), b = fold(texelFetch(uScene, far, 0).rgb) - a;
  float share = dot(b, b) > 1e-5 ? clamp(dot(c - a, b) / dot(b, b), 0.0, 1.0) : step(0.5 * (least + most), here);
  vec4 x = beside(there, least), y = beside(there, most);
  x = w / (1.0 + 900.0 * x * x) + 1e-6;
  y = w / (1.0 + 900.0 * y * y) + 1e-6;
  x = mix(x / dot(x, vec4(1.0)), y / dot(y, vec4(1.0)), share);
  return veils[0] * x.x + veils[1] * x.y + veils[2] * x.z + veils[3] * x.w;
}
void main() {
  vec2 uv = vUv;
  float far = texture2D(uScene, uv).a;               // below zero on the craft
  if (far > 0.0 && uHeats[0].z + uHeats[1].z > 0.0) {
    vec2 off = exhaust(vec2(uv.x * uAspect, uv.y));
    if (texture2D(uScene, uv + off).a > 0.0) uv += off;
  }
  if (uHeat > 0.0) {
    // hot air: distant things wobble, mostly up and down, in thin flat cells
    float reach = smoothstep(0.22, 0.95, far) * uHeat;
    if (reach > 0.001) {
      vec2 p = vec2(uv.x * uAspect, uv.y);
      float n1 = vnoise(vec3(p * vec2(16.0, 150.0), uTime * 1.4)) - 0.5;
      float n2 = vnoise(vec3(p * vec2(44.0, 420.0), uTime * 3.2)) - 0.5;
      float n3 = vnoise(vec3(p * vec2(10.0, 110.0) + 40.0, uTime * 1.1)) - 0.5;
      vec2 off = vec2(0.35 * n3 / uAspect, 0.75 * n1 + 0.35 * n2) * 0.0042 * reach;
      if (texture2D(uScene, uv + off).a > 0.2) uv += off;
    }
  }
  vec4 veils = flying(vUv);
  veils /= max(veils.a, 1.0);                       // wings that cross hide no more than everything
  vec3 c = crisp(uv);
  if (uFlow.w > 0.0 && far > 0.0 && far < 0.9999) {
    vec2 way = trail(uv, far);
    float run = length(way / uTexel);
    if (run > 0.8) c = mix(c, streak(uv, way, c), smoothstep(0.8, 2.4, run));
  }
  c = c * (1.0 - veils.a) + veils.rgb + texture2D(uGlow, vUv).rgb * uGlowGain;
  vec3 o = view(c * uExposure);
  // eyes opening
  o *= uVeil;
  // photographic grain that is also the dither: the sky never breaks in steps
  float g = hash12(gl_FragCoord.xy + fract(uTime * 7.13) * 619.0) + hash12(gl_FragCoord.xy + 77.7 + fract(uTime * 3.7) * 411.0) - 1.0;
  float l = dot(o, vec3(0.3, 0.6, 0.1));
  o += g * (1.0 + 2.2 * l * (1.0 - l)) / 255.0;
  gl_FragColor = vec4(o, 1.0);
}`;

/** How many letters can ask for their ink at once. */
const LETTERS = 16;

// behind each letter of the interface, the share of the picture on which the
// ivory ink reads better than the brown one: both have the same contrast, 3.9,
// on a luminance of 0.188
const toneFragment = /* glsl */ `
${viewPars}
uniform vec4 uAreas[${LETTERS}];       // centre and half-size
void main() {
  vec4 a = uAreas[int(gl_FragCoord.x)];
  float dark = 0.0;
  for (int j = 0; j < 8; j++)
    for (int i = 0; i < 8; i++) {
      vec2 uv = a.xy + a.zw * (vec2(float(i) + 0.5, float(j) + 0.5) / 4.0 - 1.0);
      vec4 veils = texture2D(uVeils, uv);
      veils /= max(veils.a, 1.0);
      vec3 c = texture2D(uScene, uv).rgb * (1.0 - veils.a) + veils.rgb + texture2D(uGlow, uv).rgb * uGlowGain;
      dark += step(dot(pow(view(c * uExposure) * uVeil, vec3(2.2)), vec3(0.2126, 0.7152, 0.0722)), 0.188);
    }
  gl_FragColor = vec4(vec3(dark / 64.0), 1.0);
}`;

/** The definition of the flying sand, beside that of the desert; shares of the screen's own, at least and at most. */
const VEILS = { beside: 0.85, least: 0.34, most: 0.5 } as const;

/** Scene-linear picture -> glow -> hot air -> Blender's view transform -> screen. */
export class Post {
  /** the desert, coarse and shifted: raw material for Temporal */
  readonly target: THREE.WebGLRenderTarget;
  /** the flying sand, on its own: it is soft, half the definition is plenty, and less where the desert is coarse */
  readonly veils: THREE.WebGLRenderTarget;
  readonly uniforms = {
    uScene: { value: null as THREE.Texture | null },
    uVeils: { value: null as THREE.Texture | null },
    uGlow: { value: null as THREE.Texture | null },
    uLut: { value: null as THREE.Data3DTexture | null },
    uLutRange: { value: new THREE.Vector2(-12.5, 5) },
    uExposure: { value: 0.15 },
    uGlowGain: { value: 0.05 },
    uHeat: { value: 0.4 },
    uTime: { value: 0 },
    uAspect: { value: 1.6 },
    uVeil: { value: 1 },
    uTexel: { value: new THREE.Vector2(1, 1) },
    uJets: { value: [new THREE.Vector4(), new THREE.Vector4()] },
    uHeats: { value: [new THREE.Vector3(), new THREE.Vector3()] },
    uFlow: { value: new THREE.Vector4() },
    uLens: { value: new THREE.Vector2(1, 1) },
  };
  private readonly levels: THREE.WebGLRenderTarget[] = [];
  private readonly quad = new FullScreenQuad();
  private readonly down: THREE.ShaderMaterial;
  private readonly up: THREE.ShaderMaterial;
  private readonly final: THREE.ShaderMaterial;
  private readonly tone: THREE.ShaderMaterial;
  private readonly toneTarget = new THREE.WebGLRenderTarget(LETTERS, 1, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });

  /** `depth`: how far the glow spreads; `taps`: how many points make a trace. */
  constructor(private readonly depth = 6, taps = 9) {
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.veils = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false });
    this.uniforms.uVeils.value = this.veils.texture;
    for (let i = 0; i < depth; i++) {
      this.levels.push(new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false }));
    }
    const base = { vertexShader: vertex, depthTest: false, depthWrite: false };
    this.down = new THREE.ShaderMaterial({
      ...base,
      fragmentShader: downFragment,
      uniforms: { uFrom: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 }, uCeiling: { value: 2600 }, uVeils: this.uniforms.uVeils, uWalled: { value: 0 } },
    });
    this.up = new THREE.ShaderMaterial({
      ...base,
      fragmentShader: upFragment,
      uniforms: { uFrom: { value: null }, uTexel: { value: new THREE.Vector2() }, uGain: { value: 1 } },
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      transparent: true,
    });
    this.final = new THREE.ShaderMaterial({ ...base, fragmentShader: finalFragment, uniforms: this.uniforms, defines: { TAPS: taps } });
    this.tone = new THREE.ShaderMaterial({
      ...base,
      fragmentShader: toneFragment,
      uniforms: { ...this.uniforms, uAreas: { value: Array.from({ length: LETTERS }, () => new THREE.Vector4()) } },
    });
  }

  /** `width` x `height`: the screen; the desert is drawn at `scale` times that. */
  resize(width: number, height: number, scale: number) {
    this.target.setSize(Math.max(2, Math.round(width * scale)), Math.max(2, Math.round(height * scale)));
    const soft = THREE.MathUtils.clamp(VEILS.beside * scale, VEILS.least, VEILS.most);
    this.veils.setSize(Math.max(2, Math.round(width * soft)), Math.max(2, Math.round(height * soft)));
    let w = width;
    let h = height;
    for (const l of this.levels) {
      w = Math.max(2, Math.round(w / 2));
      h = Math.max(2, Math.round(h / 2));
      l.setSize(w, h);
    }
    this.uniforms.uAspect.value = width / height;
    this.uniforms.uTexel.value.set(1 / width, 1 / height);
  }

  /** A sandstorm stands there: what flies hides the glow of what is behind it. */
  set walled(on: boolean) {
    this.down.uniforms.uWalled.value = on ? 1 : 0;
  }

  private pass(renderer: THREE.WebGLRenderer, material: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) {
    this.quad.material = material;
    renderer.setRenderTarget(to);
    this.quad.render(renderer);
  }

  render(renderer: THREE.WebGLRenderer, picture: THREE.WebGLRenderTarget) {
    let from = picture;
    this.levels.forEach((l, i) => {
      this.down.uniforms.uFrom.value = from.texture;
      this.down.uniforms.uTexel.value.set(1 / from.width, 1 / from.height);
      this.down.uniforms.uFirst.value = i === 0 ? 1 : 0;
      this.pass(renderer, this.down, l);
      from = l;
    });
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    for (let i = this.depth - 1; i > 0; i--) {
      const l = this.levels[i];
      this.up.uniforms.uFrom.value = l.texture;
      this.up.uniforms.uTexel.value.set(1 / l.width, 1 / l.height);
      this.up.uniforms.uGain.value = 0.92;
      this.pass(renderer, this.up, this.levels[i - 1]);
    }
    renderer.autoClear = auto;
    this.uniforms.uScene.value = picture.texture;
    this.uniforms.uGlow.value = this.levels[0].texture;
    this.pass(renderer, this.final, null);
  }

  /**
   * Share of dark picture under some rectangles of the screen (centre x, y,
   * half-width, half-height, from the bottom left, 0..1): tells the interface
   * which letters to write in light. No more than `LETTERS` of them.
   */
  async darkness(renderer: THREE.WebGLRenderer, areas: readonly (readonly [number, number, number, number])[]): Promise<number[]> {
    const places = this.tone.uniforms.uAreas.value as THREE.Vector4[];
    const n = Math.min(areas.length, LETTERS);
    for (let i = 0; i < n; i++) places[i].set(...areas[i]);
    this.pass(renderer, this.tone, this.toneTarget);
    renderer.setRenderTarget(null);
    const buffer = new Uint8Array(LETTERS * 4);
    await renderer.readRenderTargetPixelsAsync(this.toneTarget, 0, 0, LETTERS, 1, buffer);
    return Array.from({ length: n }, (_, i) => buffer[4 * i] / 255);
  }

  dispose() {
    this.target.dispose();
    this.veils.dispose();
    this.toneTarget.dispose();
    this.levels.forEach((l) => l.dispose());
    [this.down, this.up, this.final, this.tone].forEach((m) => m.dispose());
    this.quad.dispose();
  }
}
