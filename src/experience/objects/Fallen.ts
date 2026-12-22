import * as THREE from 'three';
import type { Block } from '../lighting/Shelter';
import type { Relief } from '../world/Relief';

/** letter, shape, x, y (metres from the stone's axis), size, turn, lean, lean, share under the sand, bed */
export type Place = [number, number, number, number, number, number, number, number, number, number];

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const AWAY = new THREE.Vector3(0, 0, -1);

/**
 * Blocks of one shape fallen from the stones, on the sand around their feet.
 * Their places come from the Blender scene (build_letters.py); only the height
 * is found here, on the dune.
 */
export class Fallen {
  readonly mesh: THREE.InstancedMesh;
  /** room each takes on the ground, for the light around it */
  readonly blocks: Block[] = [];
  private readonly size: THREE.Vector3;

  constructor(
    readonly shape: THREE.Mesh,
    private readonly places: Place[],
    material: THREE.ShaderMaterial,
  ) {
    const g = shape.geometry.clone();
    const beds = g.getAttribute('_rock');
    let sum = 0;
    for (let i = 0; i < beds.count; i++) sum += beds.getX(i);
    const middle = sum / beds.count / 100;
    g.computeBoundingBox();
    this.size = g.boundingBox!.clone().applyMatrix4(shape.matrixWorld).getSize(new THREE.Vector3());
    const own = new Float32Array(places.length * 3);
    places.forEach((p, i) => own.set([p[4], p[9], middle], i * 3));
    g.setAttribute('_fallen', new THREE.InstancedBufferAttribute(own, 3));
    this.mesh = new THREE.InstancedMesh(g, material, places.length);
  }

  /** the stone they fell from; those of the gate are never mixed with the others */
  get letter() {
    return this.places[0][0];
  }

  /** `stones`: where each letter stands, its scale included. */
  lay(stones: THREE.Object3D[], relief: Relief) {
    const at = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    const step = new THREE.Quaternion();
    const m = new THREE.Matrix4();
    const heading = new THREE.Euler(0, 0, 0, 'YXZ');
    this.places.forEach(([letter, , x, y, size, yaw, a, b, sunk], i) => {
      const stone = stones[letter];
      const scale = size * stone.scale.x;
      at.set(x, 0, -y).multiplyScalar(stone.scale.x).applyQuaternion(stone.quaternion).add(stone.position);
      at.y = relief.height(at.x, at.z) + 0.5 * this.size.y * (1 - 2 * sunk) * scale;
      turn.copy(stone.quaternion).multiply(step.setFromAxisAngle(Y, yaw)).multiply(step.setFromAxisAngle(AWAY, b)).multiply(step.setFromAxisAngle(X, a));
      m.compose(at, turn, new THREE.Vector3(scale, scale, scale)).multiply(this.shape.matrixWorld);
      this.mesh.setMatrixAt(i, m);
      this.blocks[i] = {
        position: at.clone(),
        yaw: heading.setFromQuaternion(turn).y,
        size: [0.45 * this.size.x * scale, 0.45 * this.size.z * scale, this.size.y * (1 - sunk) * scale],
      };
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.computeBoundingBox();
    this.mesh.computeBoundingSphere();
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
