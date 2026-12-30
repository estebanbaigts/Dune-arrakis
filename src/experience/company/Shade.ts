import * as THREE from 'three';
import { shadeFragment, shadeVertex } from '../shaders/company.glsl';
import type { Land } from '../world/Land';

/** Farther than this a shadow falls out of sight, metres. */
const FAR = 1600;
/** Beyond this from the eye nobody misses it, metres. */
export const UNSEEN = { craft: 2500, figure: 260, ride: 700, machine: 4000, ray: 1800, carrier: 4000 };

/**
 * The shadow of someone else, laid over the finished desert as the flying sand
 * is: the sand itself only knows the craft of the visitor.
 */
export class Shade {
  readonly mesh: THREE.Mesh<THREE.BoxGeometry, THREE.ShaderMaterial>;
  private readonly p = new THREE.Vector3();

  /** `of` what: a craft, someone, a machine of the sand, the harvester, a ray, the Enclume. */
  constructor(uniforms: Record<string, THREE.IUniform>, private readonly of: keyof typeof UNSEEN, box: THREE.BoxGeometry) {
    this.mesh = new THREE.Mesh(
      box,
      new THREE.ShaderMaterial({
        uniforms,
        defines: { [of.toUpperCase()]: 1 },
        vertexShader: shadeVertex,
        fragmentShader: shadeFragment,
        side: THREE.BackSide,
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
    this.mesh.name = 'Shade';
    this.mesh.renderOrder = -1;
    this.mesh.visible = false;
  }

  /** Around `heart`, that far, metres; the light comes from `sun`. */
  lay(heart: THREE.Vector3, reach: number, sun: THREE.Vector3, land: Land, eye: THREE.Vector3) {
    const { mesh, p } = this;
    mesh.visible = false;
    if (sun.y < 0.02) return;
    let t = 0;
    for (; t < FAR; ) {
      p.copy(heart).addScaledVector(sun, -t);
      const over = p.y - land.height(p.x, p.z, p.y);
      if (over <= 0) break;
      t += Math.max(over * 0.6, 1);
    }
    if (t >= FAR || p.distanceTo(eye) > UNSEEN[this.of]) return;
    // as far as the lowest sand around may take it
    const long = t + reach * (1 + 1.6 / Math.max(sun.y, 0.12));
    mesh.position.copy(heart).addScaledVector(sun, (reach - long) / 2);
    mesh.scale.set(2 * reach, 2 * reach, long + reach);
    p.copy(mesh.position).add(sun);
    mesh.lookAt(p);
    mesh.updateMatrixWorld(true);
    mesh.visible = true;
  }

  dispose() {
    this.mesh.material.dispose();
  }
}
