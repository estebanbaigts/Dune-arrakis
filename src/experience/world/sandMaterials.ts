import * as THREE from 'three';
import { picture } from '../core/files';
import { sandFragment, sandVertex } from '../shaders/sand.glsl';

/** Linear albedo, identical to PALETTE in production/blender/scripts/lib/sand_shader.py */
const PALETTE = {
  uIvory: [0.67, 0.51, 0.34],
  uBeige: [0.58, 0.385, 0.215],
  uOchre: [0.51, 0.29, 0.13],
  uCopper: [0.38, 0.18, 0.075],
  uBrown: [0.21, 0.12, 0.07],
  uCompact: [0.33, 0.215, 0.13],
  uSpice: [0.47, 0.17, 0.06],
} as const;

function flat(r: number, g: number, b: number) {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
}

/** Sand of the erg, and the same sand for the far field (no masks there). */
export async function sandMaterials(base: string, shared: Record<string, THREE.IUniform>, extent: number, anisotropy: number) {
  const [masks, relief] = await Promise.all(
    ['erg_masks.webp', 'erg_relief.webp'].map(async (f) => {
      const t = await picture(`${base}/${f}`);
      t.colorSpace = THREE.NoColorSpace;
      t.anisotropy = anisotropy;
      return t;
    }),
  );
  const palette = Object.fromEntries(Object.entries(PALETTE).map(([k, v]) => [k, { value: new THREE.Vector3(...v) }]));
  const make = (own: Record<string, THREE.IUniform>) =>
    new THREE.ShaderMaterial({ uniforms: { ...shared, ...palette, ...own }, vertexShader: sandVertex, fragmentShader: sandFragment });
  const near = make({ uMasks: { value: masks }, uRelief: { value: relief }, uHeroClip: { value: 0 } });
  const far = make({ uMasks: { value: flat(255, 0, 0) }, uRelief: { value: flat(40, 30, 20) }, uHeroClip: { value: extent / 2 - 8 } });
  return { near, far };
}
