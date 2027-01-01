import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { mirrorFragment, volumeFragment } from '../shaders/craft.glsl';

const vertex = /* glsl */ `varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
type Way = readonly [number, number, number];
/** right, up and ahead of the six pictures of a cube map */
const FACES: readonly (readonly [Way, Way, Way])[] = [
  [[0, 0, -1], [0, -1, 0], [1, 0, 0]],
  [[0, 0, 1], [0, -1, 0], [-1, 0, 0]],
  [[1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[1, 0, 0], [0, 0, -1], [0, -1, 0]],
  [[1, 0, 0], [0, -1, 0], [0, 0, 1]],
  [[-1, 0, 0], [0, -1, 0], [0, 0, -1]],
];

/** Sky and sand all around, for the metal to reflect. Drawn again when the sun has moved, or the clouds have come. */
export class Mirror {
  private readonly cube = new THREE.WebGLCubeRenderTarget(128, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
  });
  private readonly own = { uRight: { value: new THREE.Vector3() }, uUp: { value: new THREE.Vector3() }, uAhead: { value: new THREE.Vector3() } };
  private readonly material: THREE.ShaderMaterial;
  private readonly quad: FullScreenQuad;
  private readonly last = new THREE.Vector3(9, 9, 9);
  /** what the clouds left of the sun, and how much dust there was, in what one sees in it */
  private readonly were = new THREE.Vector2(9, 9);

  constructor(shared: Record<string, THREE.IUniform>) {
    this.material = new THREE.ShaderMaterial({ uniforms: { ...shared, ...this.own }, vertexShader: vertex, fragmentShader: mirrorFragment, depthTest: false, depthWrite: false });
    this.quad = new FullScreenQuad(this.material);
  }

  get texture() {
    return this.cube.texture;
  }

  update(renderer: THREE.WebGLRenderer, sun: THREE.Vector3) {
    const { uDeckAt, uOver } = this.material.uniforms;
    const [left, covered] = [(uDeckAt.value as THREE.Vector3).z, (uOver.value as THREE.Vector4).w];
    if (this.last.distanceTo(sun) < 0.004 && Math.abs(this.were.x - left) + Math.abs(this.were.y - covered) < 0.02) return;
    this.last.copy(sun);
    this.were.set(left, covered);
    const previous = renderer.getRenderTarget();
    const { texture } = this.cube;
    FACES.forEach(([right, up, ahead], i) => {
      this.own.uRight.value.set(...right);
      this.own.uUp.value.set(...up);
      this.own.uAhead.value.set(...ahead);
      texture.generateMipmaps = i === 5;
      renderer.setRenderTarget(this.cube, i);
      this.quad.render(renderer);
    });
    renderer.setRenderTarget(previous);
  }

  dispose() {
    this.cube.dispose();
    this.material.dispose();
    this.quad.dispose();
  }
}

/** The noise every material of the craft reads, computed once by the graphics card. */
export function noiseVolume(renderer: THREE.WebGLRenderer, size = 128) {
  const target = new THREE.WebGL3DRenderTarget(size, size, size, {
    type: THREE.UnsignedByteType,
    format: THREE.RedFormat,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
  });
  const t = target.texture;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  const uniforms = { uLayer: { value: 0 }, uSize: { value: size } };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: vertex, fragmentShader: volumeFragment, depthTest: false, depthWrite: false });
  const quad = new FullScreenQuad(material);
  const previous = renderer.getRenderTarget();
  for (let i = 0; i < size; i++) {
    uniforms.uLayer.value = i;
    t.generateMipmaps = i === size - 1;
    renderer.setRenderTarget(target, i);
    quad.render(renderer);
  }
  renderer.setRenderTarget(previous);
  quad.dispose();
  material.dispose();
  return target;
}
