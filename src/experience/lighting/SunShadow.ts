import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import type { Relief } from '../world/Relief';

const vertex = /* glsl */ `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const read = /* glsl */ `
precision highp float;
uniform highp sampler2D uFrom;
uniform vec2 uDir;       // towards the sun, in cells
uniform float uStep;     // cells
uniform float uDrop;     // metres lost per cell along a sun ray
uniform float uCell;     // metres
vec2 fetchSmooth(vec2 p) {
  ivec2 n = textureSize(uFrom, 0);
  vec2 q = clamp(p, vec2(0.0), vec2(n) - 1.001);
  ivec2 i = ivec2(q);
  vec2 f = q - vec2(i);
  vec2 a = mix(texelFetch(uFrom, i, 0).rg, texelFetch(uFrom, i + ivec2(1, 0), 0).rg, f.x);
  vec2 b = mix(texelFetch(uFrom, i + ivec2(0, 1), 0).rg, texelFetch(uFrom, i + ivec2(1, 1), 0).rg, f.x);
  return mix(a, b, f.y);
}`;

const startFragment = /* glsl */ `${read}
void main() {
  vec2 q = gl_FragCoord.xy - 0.5 + uDir * uStep;
  gl_FragColor = vec4(fetchSmooth(q).r - uDrop * uStep, uStep * uCell, 0.0, 1.0);
}`;

// S(p) = max over s of h(p + s d) - s tan(el): doubling the reach at each pass
const spreadFragment = /* glsl */ `${read}
void main() {
  vec2 p = gl_FragCoord.xy - 0.5;
  vec2 here = texelFetch(uFrom, ivec2(p), 0).rg;
  vec2 q = p + uDir * uStep;
  vec2 n = vec2(textureSize(uFrom, 0));
  if (any(lessThan(q, vec2(0.0))) || any(greaterThan(q, n - 1.0))) { gl_FragColor = vec4(here, 0.0, 1.0); return; }
  vec2 far = fetchSmooth(q);
  far.r -= uDrop * uStep;
  far.g += uStep * uCell;
  gl_FragColor = vec4(far.r > here.r ? far : here, 0.0, 1.0);
}`;

/**
 * Shadows of the dunes, computed on the relief itself. Each texel holds the
 * altitude below which the sun is hidden, and how far the hiding crest is
 * (which gives the width of the penumbra: the sun is a disc). A dozen small
 * passes when the sun moves, then a single lookup per pixel: no cascades, no
 * acne, and shadows kilometres long.
 */
export class SunShadow {
  readonly uniforms = {
    uShadow: { value: null as THREE.Texture | null },
    uErgExtent: { value: 8192 },
  };
  private readonly a: THREE.WebGLRenderTarget;
  private readonly b: THREE.WebGLRenderTarget;
  private readonly quad = new FullScreenQuad();
  private readonly start: THREE.ShaderMaterial;
  private readonly spread: THREE.ShaderMaterial;
  private readonly last = new THREE.Vector3(9, 9, 9);

  constructor(private readonly relief: Relief) {
    const opts = { type: THREE.FloatType, format: THREE.RGFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false };
    this.a = new THREE.WebGLRenderTarget(relief.size, relief.size, opts);
    this.b = this.a.clone();
    const make = (fragmentShader: string) =>
      new THREE.ShaderMaterial({
        uniforms: { uFrom: { value: null }, uDir: { value: new THREE.Vector2() }, uStep: { value: 1 }, uDrop: { value: 0 }, uCell: { value: relief.cell } },
        vertexShader: vertex,
        fragmentShader,
        depthTest: false,
        depthWrite: false,
      });
    this.start = make(startFragment);
    this.spread = make(spreadFragment);
    this.uniforms.uErgExtent.value = relief.extent;
  }

  /** Recompute when the sun has moved by more than a fraction of its own width. */
  update(renderer: THREE.WebGLRenderer, sun: THREE.Vector3) {
    if (this.last.distanceTo(sun) < 0.0006) return;
    this.last.copy(sun);
    const flat = Math.hypot(sun.x, sun.z);
    const dir = new THREE.Vector2(sun.x / flat, -sun.z / flat);
    const drop = (sun.y / flat) * this.relief.cell;
    const previous = renderer.getRenderTarget();
    const pass = (m: THREE.ShaderMaterial, from: THREE.Texture, to: THREE.WebGLRenderTarget, step: number) => {
      m.uniforms.uFrom.value = from;
      m.uniforms.uDir.value.copy(dir);
      m.uniforms.uStep.value = step;
      m.uniforms.uDrop.value = drop;
      this.quad.material = m;
      renderer.setRenderTarget(to);
      this.quad.render(renderer);
    };
    let from = this.a;
    let to = this.b;
    pass(this.start, this.relief.texture, from, 1.25);
    for (let k = 0; k < 10; k++) {
      pass(this.spread, from.texture, to, 2 ** k);
      [from, to] = [to, from];
    }
    renderer.setRenderTarget(previous);
    this.uniforms.uShadow.value = from.texture;
  }

  dispose() {
    this.a.dispose();
    this.b.dispose();
    this.start.dispose();
    this.spread.dispose();
    this.quad.dispose();
  }
}
