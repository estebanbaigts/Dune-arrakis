import * as THREE from 'three';
import { json } from '../core/files';
import { loadHeight, paint } from './paint';

interface FaceMeta {
  tile_m: number;
  range_m: number;
}

// RG slope along the wall and up the bedding, B share of the sky left by the
// neighbouring relief (skyline followed in twelve directions), A height
const faceFragment = /* glsl */ `
precision highp float;
uniform sampler2D uHeight;
uniform float uTile;
uniform float uRange;
varying vec2 vUv;
float at(vec2 uv) { return textureLod(uHeight, uv, 0.0).r; }
void main() {
  float n = float(textureSize(uHeight, 0).x);
  float cell = uTile / n;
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
  float open = 0.0;
  for (int k = 0; k < 12; k++) {
    float a = 0.5235988 * float(k) + 0.26;
    vec2 to = vec2(cos(a), sin(a)) / n;
    float skyline = 0.0, r = 1.5;
    for (int i = 0; i < 18; i++) {
      skyline = max(skyline, (at(vUv + to * r) - h) * uRange / (r * cell));
      r = r * 1.22 + 0.4;
    }
    open += 1.0 / (1.0 + skyline * skyline);
  }
  // rows go down the bedding: the second slope is turned upwards
  gl_FragColor = vec4(vec2(slope.x, -slope.y) * uRange / cell, open / 12.0, h);
}`;

/**
 * The stone below the size of a mesh triangle: six metres of bare sandstone
 * weathered in Blender's pipeline (simulate_rock_face.py), prepared once on
 * the graphics card, then laid along the beds of every stone.
 */
export class RockDetail {
  readonly uniforms = {
    uFace: { value: null as THREE.Texture | null },
    uFaceTile: { value: 6 },
    uFaceRange: { value: 0.25 },
  };
  private target: THREE.WebGLRenderTarget | null = null;

  static async load(base: string, renderer: THREE.WebGLRenderer, anisotropy: number) {
    const [meta, height] = await Promise.all([
      json<FaceMeta>(`${base}/sandstone.json`),
      loadHeight(`${base}/sandstone.webp`),
    ]);
    const detail = new RockDetail();
    detail.target = paint(renderer, faceFragment, 1024, THREE.HalfFloatType, anisotropy, {
      uHeight: { value: height },
      uTile: { value: meta.tile_m },
      uRange: { value: meta.range_m },
    });
    detail.uniforms.uFace.value = detail.target.texture;
    detail.uniforms.uFaceTile.value = meta.tile_m;
    detail.uniforms.uFaceRange.value = meta.range_m;
    height.dispose();
    return detail;
  }

  dispose() {
    this.target?.dispose();
  }
}
