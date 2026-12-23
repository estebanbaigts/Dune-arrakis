import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { fromAbove, type Plain } from './Sweep';
import { Turns } from './Turns';

/** Height of the sand and share of the sun it receives, in a picture that can be read coarser and coarser. */
const litFragment = /* glsl */ `
precision highp float;
uniform highp sampler2D uHeights;
uniform highp sampler2D uShadow;
uniform vec3 uSunDir;
uniform float uCell;
uniform float uBlock;          // points of the relief in one of ours
float at(ivec2 i) { return texelFetch(uHeights, clamp(i, ivec2(0), textureSize(uHeights, 0) - 1), 0).r; }
void main() {
  ivec2 o = ivec2(floor(gl_FragCoord.xy) * uBlock);
  float h = 0.0, lit = 0.0;
  int n = int(uBlock);
  for (int j = 0; j < n; j++)
    for (int i = 0; i < n; i++) {
      ivec2 k = o + ivec2(i, j);
      float y = at(k);
      vec3 up = normalize(vec3(at(k - ivec2(1, 0)) - at(k + ivec2(1, 0)), 2.0 * uCell, at(k + ivec2(0, 1)) - at(k - ivec2(0, 1))));
      float shade = texelFetch(uShadow, k, 0).r;
      h += y;
      lit += max(dot(up, uSunDir), 0.0) * smoothstep(-0.4, 0.4, y - shade);
    }
  gl_FragColor = vec4(vec2(h, lit) / (uBlock * uBlock), 0.0, 1.0);
}`;

// Around a point the dunes hide the bottom of the sky. What they send instead
// is added direction by direction, from the sand at one's feet to the crest
// that closes the view
const gatherFragment = /* glsl */ `
precision highp float;
uniform highp sampler2D uFrom;
uniform float uExtent;
const int AROUND = 20;
const int FAR = 13;
void main() {
  vec2 size = vec2(textureSize(uFrom, 0));
  vec2 uv = gl_FragCoord.xy / size;
  float cell = uExtent / size.x, h0 = textureLod(uFrom, uv, 0.0).r + 0.5;
  vec2 e = vec2(1.0 / size.x, 0.0);
  vec2 rise = vec2(textureLod(uFrom, uv + e.xy, 0.0).r - textureLod(uFrom, uv - e.xy, 0.0).r, textureLod(uFrom, uv + e.yx, 0.0).r - textureLod(uFrom, uv - e.yx, 0.0).r) / (2.0 * cell);
  vec3 up = normalize(vec3(-rise.x, 1.0, rise.y));
  vec3 sent = vec3(0.0), hidden = vec3(0.0);
  for (int i = 0; i < AROUND; i++) {
    float a = 6.2831853 * (float(i) + 0.5) / float(AROUND);
    vec2 dir = vec2(sin(a), cos(a));                     // east, north
    float low = atan(dot(rise, dir)), d = 0.9 * cell;
    for (int k = 0; k < FAR; k++) {
      vec2 q = uv + dir * d / uExtent;
      if (any(lessThan(q, vec2(0.0))) || any(greaterThan(q, vec2(1.0)))) break;
      vec2 s = textureLod(uFrom, q, max(log2(d * 0.3 / cell), 0.0)).rg;
      float high = atan(s.r - h0, d);
      if (high > low) {
        vec2 o = vec2(low, high);
        vec2 flat_ = 0.5 * (o + sin(o) * cos(o)), tall = 0.5 * sin(o) * sin(o);
        vec3 seen = vec3(dir.x * (flat_.y - flat_.x), tall.y - tall.x, -dir.y * (flat_.y - flat_.x));
        sent += seen * s.g;
        hidden += seen;
        low = high;
      }
      d *= 1.38;
    }
  }
  float share = 6.2831853 / float(AROUND);
  gl_FragColor = vec4(sent * share, max(dot(hidden, up), 0.0) * share);
}`;

/** Rows added at a time: this is the slowest part of the work of the sun. */
const ROWS = 32;

/**
 * Light the dunes send to one another. In Blender a slope that turns its back
 * to the sun is warm: it faces others in full light. For each point of the erg,
 * what comes from the sunlit sand it sees (a direction times a strength), and
 * how much of its sky the dunes hide. Computed on the relief when the sun moves.
 */
export class Bounce {
  readonly turns = new Turns(0);
  readonly uniforms;
  private readonly lit: THREE.WebGLRenderTarget;
  private readonly sum: THREE.WebGLArrayRenderTarget;
  private readonly quad = new FullScreenQuad();
  private readonly light: THREE.ShaderMaterial;
  private readonly gather: THREE.ShaderMaterial;

  constructor(relief: Plain, private readonly size: number) {
    this.lit = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.sum = new THREE.WebGLArrayRenderTarget(size, size, 2, { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
    this.sum.scissorTest = true;
    this.light = fromAbove(litFragment, {
      uHeights: { value: relief.texture },
      uShadow: { value: null },
      uSunDir: { value: new THREE.Vector3() },
      uCell: { value: relief.cell },
      uBlock: { value: relief.size / size },
    });
    this.gather = fromAbove(gatherFragment, { uFrom: { value: this.lit.texture }, uExtent: { value: relief.extent } });
    this.uniforms = { uBounce: { value: this.sum.texture }, uBounceAt: { value: this.turns.at } };
  }

  /** `shadow`: altitude hidden from the sun, one point for one point of the relief. */
  *passes(renderer: THREE.WebGLRenderer, sun: THREE.Vector3, shadow: THREE.Texture): Generator<void> {
    this.light.uniforms.uSunDir.value.copy(sun);
    this.light.uniforms.uShadow.value = shadow;
    this.quad.material = this.light;
    renderer.setRenderTarget(this.lit);
    this.quad.render(renderer);
    yield;
    while (!this.turns.free) yield;
    for (let row = 0; row < this.size; row += ROWS) {
      this.quad.material = this.gather;
      this.sum.scissor.set(0, row, this.size, ROWS);
      renderer.setRenderTarget(this.sum, this.turns.next);
      this.quad.render(renderer);
      yield;
    }
    this.turns.turn();
  }

  dispose() {
    this.lit.dispose();
    this.sum.dispose();
    this.light.dispose();
    this.gather.dispose();
    this.quad.dispose();
  }
}
