import * as THREE from 'three';

/**
 * A picture kept twice in a stack: the last one made and the one before it. The
 * eye goes smoothly from one to the other while the next one is prepared; when
 * it is there, it takes the place of the oldest, which nobody sees any more.
 */
export class Turns {
  /** for the shaders: layer of the one before, layer of the last one, how far from one to the other */
  readonly at: THREE.Vector3;

  constructor(first: number) {
    this.at = new THREE.Vector3(first, first + 1, 1);
  }

  /** nobody looks at the oldest */
  get free() {
    return this.at.z > 0.999;
  }

  /** where the next one goes */
  get next() {
    return this.at.x;
  }

  /** The next one is there. */
  turn() {
    this.at.set(this.at.y, this.at.x, 0);
  }

  step(share: number) {
    this.at.z = Math.min(1, this.at.z + share);
  }
}
