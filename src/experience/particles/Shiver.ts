import * as THREE from 'three';
import { shiverFragment, shiverVertex } from '../shaders/shiver.glsl';

/** How many grains, and the side of the square around the eye they are found in, metres. */
const GRAINS = { computer: 14000, phone: 5000, side: 22 };

/** The sand that trembles under one's feet: its grains hop. All of it lives on the graphics card. */
export class Shiver {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;

  constructor(shared: Record<string, THREE.IUniform>, phone: boolean) {
    const n = phone ? GRAINS.phone : GRAINS.computer;
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: 4 * n }, () => Math.random()), 4));
    geometry.instanceCount = n;
    this.mesh = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: { ...shared, uSide: { value: GRAINS.side }, uQuake: { value: 0 }, uBeat: { value: 0 }, uLit: { value: 1 } },
        vertexShader: shiverVertex,
        fragmentShader: shiverFragment,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.SrcAlphaFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      }),
    );
    this.mesh.name = 'Shiver';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 19;
    this.mesh.visible = false;
  }

  /** `quake`: 0..1; `time`: seconds; `lit`: 0..1, how much of the sun nothing large hides. */
  update(quake: number, time: number, lit = 1) {
    this.mesh.visible = quake > 0.02;
    this.mesh.material.uniforms.uQuake.value = quake;
    this.mesh.material.uniforms.uBeat.value = time % 600;
    this.mesh.material.uniforms.uLit.value = lit;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
