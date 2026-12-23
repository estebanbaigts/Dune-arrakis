import * as THREE from 'three';

/**
 * Many ranges of one index drawn at once: each piece of the craft at the level
 * of detail it deserves, in a single call where the browser allows it. three.js
 * does this for its BatchedMesh; this one borrows the same path without giving
 * every piece a matrix of its own (the skeleton does that).
 */
export class Pieces extends THREE.Mesh<THREE.BufferGeometry, THREE.Material> {
  readonly isBatchedMesh = true;
  readonly _multiDrawStarts: Int32Array;
  readonly _multiDrawCounts: Int32Array;
  _multiDrawCount = 0;
  readonly _multiDrawInstances = null;
  readonly _matricesTexture = null;
  readonly _indirectTexture = null;
  readonly _colorsTexture = null;
  private end = -1;

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, most: number) {
    super(geometry, material);
    this._multiDrawStarts = new Int32Array(most);
    this._multiDrawCounts = new Int32Array(most);
    this.frustumCulled = false; // the pieces are sorted one by one
    this.matrixAutoUpdate = false;
  }

  empty() {
    this._multiDrawCount = 0;
    this.end = -1;
  }

  /** `start`, `count`: in the index. Neighbours are drawn together. */
  push(start: number, count: number) {
    if (!count) return;
    if (start === this.end) this._multiDrawCounts[this._multiDrawCount - 1] += count;
    else {
      this._multiDrawStarts[this._multiDrawCount] = 4 * start;
      this._multiDrawCounts[this._multiDrawCount++] = count;
    }
    this.end = start + count;
  }

  /** To call once the ranges are known. */
  close() {
    this.visible = this._multiDrawCount > 0;
  }
}
