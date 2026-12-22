import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { picture } from '../core/files';

const vertex = /* glsl */ `varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** A tiling picture computed once by the graphics card, then read like any other texture. */
export function paint(
  renderer: THREE.WebGLRenderer,
  fragmentShader: string,
  size: number,
  type: THREE.TextureDataType,
  anisotropy: number,
  uniforms: Record<string, THREE.IUniform> = {},
) {
  const target = new THREE.WebGLRenderTarget(size, size, {
    type,
    format: THREE.RGBAFormat,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    anisotropy,
  });
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: vertex, fragmentShader, depthTest: false, depthWrite: false });
  const quad = new FullScreenQuad(material);
  const previous = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  quad.render(renderer);
  renderer.setRenderTarget(previous);
  quad.dispose();
  material.dispose();
  return target;
}

/** A height map simulated in Blender's pipeline, as data: no colour space, no flip, tiling. */
export async function loadHeight(url: string) {
  const height = await picture(url);
  height.colorSpace = THREE.NoColorSpace;
  height.wrapS = height.wrapT = THREE.RepeatWrapping;
  height.generateMipmaps = false;
  height.minFilter = height.magFilter = THREE.LinearFilter;
  height.flipY = false;
  return height;
}
