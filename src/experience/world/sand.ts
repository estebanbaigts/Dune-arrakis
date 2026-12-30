import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { picture } from '../core/files';
import { groundVertex } from '../shaders/ground.glsl';
import { horizonFragment, horizonVertex, sandFragment } from '../shaders/sand.glsl';

/** Linear albedo, identical to PALETTE in production/blender/scripts/lib/sand_shader.py */
const PALETTE = {
  uIvory: [0.67, 0.51, 0.34],
  uBeige: [0.58, 0.385, 0.215],
  uOchre: [0.51, 0.29, 0.13],
  uCopper: [0.38, 0.18, 0.075],
  uBrown: [0.21, 0.12, 0.07],
  uCompact: [0.33, 0.215, 0.13],
  uSpice: [0.30, 0.085, 0.02],
} as const;

/**
 * The pictures of the erg one above the other, first row at the north: the masks
 * with the share of the sky each place sees, then the relief. Together they
 * count for one: the chips of Apple read sixteen pictures at most in a shader.
 */
function stack(renderer: THREE.WebGLRenderer, [masks, relief]: THREE.Texture[], sky: THREE.Texture, anisotropy: number) {
  const { width, height } = masks.image as HTMLImageElement;
  const target = new THREE.WebGLArrayRenderTarget(width, height, 2, {
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    anisotropy,
  });
  const from = { value: masks };
  const material = new THREE.ShaderMaterial({
    uniforms: { uFrom: from, uSkyView: { value: sky } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `
uniform sampler2D uFrom;
uniform sampler2D uSkyView;     // first row: the south
void main() {
  vec2 q = gl_FragCoord.xy / vec2(textureSize(uFrom, 0));
  gl_FragColor = vec4(texelFetch(uFrom, ivec2(gl_FragCoord.xy), 0).rgb, texture2D(uSkyView, vec2(q.x, 1.0 - q.y)).r);
}`,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new FullScreenQuad(material);
  const previous = renderer.getRenderTarget();
  [masks, relief].forEach((t, layer) => {
    from.value = t;
    renderer.setRenderTarget(target, layer);
    quad.render(renderer);
    t.dispose();
  });
  renderer.setRenderTarget(previous);
  quad.dispose();
  material.dispose();
  return target.texture;
}

/** The sand of the ground (`own`: what its vertices need), and the same sand for the horizon, where nothing was measured. */
export async function sandOf(base: string, renderer: THREE.WebGLRenderer, shared: Record<string, THREE.IUniform>) {
  const pictures = await Promise.all(
    ['erg_masks.webp', 'erg_relief.webp'].map(async (f) => {
      const t = await picture(`${base}/${f}`);
      t.colorSpace = THREE.NoColorSpace;
      t.flipY = t.generateMipmaps = false;
      t.minFilter = THREE.LinearFilter;
      return t;
    }),
  );
  const land = stack(renderer, pictures, shared.uSkyView.value as THREE.Texture, Math.min(8, renderer.capabilities.getMaxAnisotropy()));
  const palette = Object.fromEntries(Object.entries(PALETTE).map(([k, v]) => [k, { value: new THREE.Vector3(...v) }]));
  return {
    /** the masks, as they came */
    masks: pictures[0].image as HTMLImageElement,
    ground: (own: Record<string, THREE.IUniform>) =>
      new THREE.ShaderMaterial({ uniforms: { ...shared, ...palette, uLand: { value: land }, ...own }, vertexShader: groundVertex, fragmentShader: sandFragment }),
    /** where someone digs: the same sand, and what a hand did to it */
    pit: (own: Record<string, THREE.IUniform>, vertexShader: string) =>
      new THREE.ShaderMaterial({ uniforms: { ...shared, ...palette, uLand: { value: land }, ...own }, defines: { PIT: 1 }, vertexShader, fragmentShader: sandFragment }),
    /** around the sietch, and in its shade: `own`, what the rock says of its light */
    court: (own: Record<string, THREE.IUniform>) =>
      new THREE.ShaderMaterial({ uniforms: { ...shared, ...palette, uLand: { value: land }, ...own }, defines: { SIETCH: 1 }, vertexShader: groundVertex, fragmentShader: sandFragment }),
    /** where a boot came down: the same sand, and what that boot did to it; `where`: around the sietch, or where someone may dig */
    print: (where: 'SIETCH' | 'PIT', own: Record<string, THREE.IUniform>, vertexShader: string) =>
      new THREE.ShaderMaterial({ uniforms: { ...shared, ...palette, uLand: { value: land }, ...own }, defines: { [where]: 1, PRINT: 1 }, vertexShader, fragmentShader: sandFragment }),
    /** where a machine went: the same sand, and what its skates did to it */
    furrow: (where: 'SIETCH' | 'OPEN', own: Record<string, THREE.IUniform>, vertexShader: string) =>
      new THREE.ShaderMaterial({ uniforms: { ...shared, ...palette, uLand: { value: land }, ...own }, defines: { [where]: 1, PRINT: 1, FURROW: 1 }, vertexShader, fragmentShader: sandFragment }),
    horizon: new THREE.ShaderMaterial({ uniforms: { ...shared, ...palette }, vertexShader: horizonVertex, fragmentShader: horizonFragment }),
  };
}
