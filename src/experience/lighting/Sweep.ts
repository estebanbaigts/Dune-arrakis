import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

/** Heights in metres, seen from above: first row at the south. */
export interface Plain {
  texture: THREE.Texture;
  size: number;
  /** side of the picture and of one of its points, metres */
  extent: number;
  cell: number;
  /** from the lowest point to the highest one, metres */
  tall: number;
}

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

/** A material that fills a picture seen from above. */
export function fromAbove(fragmentShader: string, uniforms: Record<string, THREE.IUniform>) {
  return new THREE.ShaderMaterial({ uniforms, vertexShader: vertex, fragmentShader, depthTest: false, depthWrite: false });
}

/** Two pictures of numbers precise to the millimetre, for the passes to go from one to the other. */
export function pair(size: number) {
  const make = () =>
    new THREE.WebGLRenderTarget(size, size, { type: THREE.FloatType, format: THREE.RGFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
  return [make(), make()] as const;
}

/**
 * The passes that find, for every point of a relief, the altitude below which
 * the sun is hidden, and how far the hiding crest is (which gives the width of
 * the penumbra: the sun is a disc). Each one looks twice as far as the one
 * before: no cascades, no acne, and shadows kilometres long.
 */
export class Sweep {
  private readonly quad = new FullScreenQuad();
  private readonly start = this.make(startFragment);
  private readonly spread = this.make(spreadFragment);

  private make(fragmentShader: string) {
    return fromAbove(fragmentShader, { uFrom: { value: null }, uDir: { value: new THREE.Vector2() }, uStep: { value: 1 }, uDrop: { value: 0 }, uCell: { value: 1 } });
  }

  /** One pass each time it is asked for the next; at the end, gives the picture that holds the result. `most`: how far to look, in cells. */
  *passes(
    renderer: THREE.WebGLRenderer,
    relief: Plain,
    sun: THREE.Vector3,
    [a, b]: readonly [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget],
    most = relief.size,
  ): Generator<void, THREE.Texture> {
    const flat = Math.hypot(sun.x, sun.z);
    const dir = new THREE.Vector2(sun.x / flat, -sun.z / flat);
    const drop = (sun.y / flat) * relief.cell;
    const pass = (m: THREE.ShaderMaterial, from: THREE.Texture, to: THREE.WebGLRenderTarget, step: number) => {
      m.uniforms.uFrom.value = from;
      m.uniforms.uDir.value.copy(dir);
      m.uniforms.uStep.value = step;
      m.uniforms.uDrop.value = drop;
      m.uniforms.uCell.value = relief.cell;
      this.quad.material = m;
      renderer.setRenderTarget(to);
      this.quad.render(renderer);
    };
    pass(this.start, relief.texture, a, 1.25);
    // the highest crest of all throws its shadow that far, no further: the lower the sun, the more passes
    const reach = Math.min(relief.tall / Math.max(drop, 1e-3), most);
    let [from, to] = [a, b];
    for (let step = 1; step < reach; step *= 2) {
      yield;
      pass(this.spread, from.texture, to, step);
      [from, to] = [to, from];
    }
    yield;
    return from.texture;
  }

  dispose() {
    this.start.dispose();
    this.spread.dispose();
    this.quad.dispose();
  }
}
