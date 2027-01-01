import * as THREE from 'three';
import { behindPars } from '../shaders/drift.glsl';
import { lightPars } from '../shaders/light.glsl';
import { skyVertex } from '../shaders/sky.glsl';
import { wallFragment } from '../shaders/tempest.glsl';

/** Places looked at on the way to the wall. */
const STEPS = { computer: 22, phone: 13 } as const;

/** The wall of sand in the picture: laid over the finished desert before anything that flies, for it is behind all that is not in it. */
export class Front {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly pixel = { value: 0.001 };

  constructor(shared: Record<string, THREE.IUniform>, phone: boolean) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.mesh = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: { ...shared, uPixel: this.pixel },
        vertexShader: skyVertex,
        fragmentShader: `${lightPars}${behindPars}uniform float uPixel;${wallFragment}`,
        defines: { STEPS: phone ? STEPS.phone : STEPS.computer },
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      }),
    );
    this.mesh.name = 'Front';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -5;
    this.mesh.visible = false;
  }

  /** `tall`: how many points the picture of what flies is high. */
  update(on: boolean, camera: THREE.PerspectiveCamera, tall: number) {
    this.mesh.visible = on;
    this.pixel.value = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / tall;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
