import * as THREE from 'three';
import {
  sandColorFragment,
  sandCommon,
  sandFogFragment,
  sandNormalFragment,
  sandRoughnessFragment,
  sandVertexMain,
  sandVertexPars,
} from '../shaders/sandChunks';

// Linear albedo, identical to PALETTE in production/blender/scripts/lib/sand_shader.py
export const SAND_PALETTE = {
  ivory: [0.67, 0.51, 0.34],
  beige: [0.58, 0.385, 0.215],
  ochre: [0.51, 0.29, 0.13],
  copper: [0.38, 0.18, 0.075],
  brown: [0.21, 0.12, 0.07],
  compact: [0.33, 0.215, 0.13],
  spice: [0.47, 0.17, 0.06],
} as const;

export interface SandUniforms {
  uHazeColor: { value: THREE.Color };
  uVisibility: { value: number };
  uHazeStrength: { value: number };
  uDetail: { value: number };
  uTime: { value: number };
  uHeat: { value: number };
  uMirageColor: { value: THREE.Color };
  uHeroClip: { value: number };
}

/**
 * MeshStandardMaterial extended with the Arrakis sand layers.
 * Other systems that also patch the shader (cascaded shadow maps) must be
 * composed with `patch`: see withPatch().
 */
export function createSandMaterial(masks: THREE.Texture, relief: THREE.Texture): {
  material: THREE.MeshStandardMaterial;
  uniforms: SandUniforms;
  patch: (shader: THREE.WebGLProgramParametersWithUniforms) => void;
} {
  const linear = (c: readonly number[]) => new THREE.Color().setRGB(c[0], c[1], c[2], THREE.LinearSRGBColorSpace);
  const uniforms = {
    uMasks: { value: masks },
    uRelief: { value: relief },
    uIvory: { value: linear(SAND_PALETTE.ivory) },
    uBeige: { value: linear(SAND_PALETTE.beige) },
    uOchre: { value: linear(SAND_PALETTE.ochre) },
    uCopper: { value: linear(SAND_PALETTE.copper) },
    uBrown: { value: linear(SAND_PALETTE.brown) },
    uCompact: { value: linear(SAND_PALETTE.compact) },
    uSpice: { value: linear(SAND_PALETTE.spice) },
    uRippleLength: { value: 0.085 },
    uDetail: { value: 1 },
    uHazeColor: { value: new THREE.Color(0.84, 0.58, 0.36) },
    uVisibility: { value: 24000 },
    uHazeStrength: { value: 1 },
    uTime: { value: 0 },
    uHeat: { value: 0.8 },
    uMirageColor: { value: new THREE.Color(0.93, 0.82, 0.68) },
    uHeroClip: { value: 0 },
  };
  const material = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, dithering: true });
  material.name = 'MAT_ErgSand';
  const patch = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${sandVertexPars}`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\n${sandVertexMain}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${sandCommon}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${sandColorFragment}`)
      .replace('#include <roughnessmap_fragment>', sandRoughnessFragment)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${sandNormalFragment}`)
      .replace('#include <fog_fragment>', sandFogFragment);
  };
  material.onBeforeCompile = patch;
  material.customProgramCacheKey = () => 'arrakis-sand-v3';
  return { material, uniforms, patch };
}

/** Run an existing onBeforeCompile (e.g. set by CSM.setupMaterial) and then `patch`. */
export function withPatch(material: THREE.Material, patch: (shader: THREE.WebGLProgramParametersWithUniforms) => void) {
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    patch(shader);
  };
}
