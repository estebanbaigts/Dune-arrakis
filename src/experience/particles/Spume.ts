import * as THREE from 'three';
import { spumeFragment, spumeVertex } from '../shaders/spume.glsl';
import type { Land } from '../world/Land';

/** The places a crest is looked for, metres: so far along the wind, so far across it; how many of them each way, around the eye; puffs each crest has in the air. */
const CELL = { along: 58, across: 17 } as const;
const MANY = { computer: { along: 18, across: 58, puffs: 5 }, phone: { along: 12, across: 34, puffs: 4 } } as const;
/** Heights read to find the top of a dune, along the wind. */
const READS = 15;
/** How far the sand falls away behind a crest for the wind to tear anything from it, metres, over that many metres. */
const SHARP = { from: 0.7, full: 3.2, over: 13 } as const;
/** Places looked at per picture. */
const PACE = 70;

/** A number between 0 and 1, always the same for the same place. */
function dice(x: number, z: number, k: number) {
  let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(k, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * The crests smoke when the wind is strong. They are looked for around the eye,
 * a few at a time as it goes: wherever the sand climbs along the wind, then
 * falls away. What they send downwind lives on the graphics card.
 */
export class Spume {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly crests: THREE.InstancedBufferAttribute;
  /** which place each of them was found in */
  private readonly held: Int32Array;
  private readonly many: { along: number; across: number; puffs: number };
  private next = 0;
  /** crests found, for the tests */
  found = 0;

  constructor(shared: Record<string, THREE.IUniform>, private readonly land: Land, phone: boolean) {
    const many = (this.many = phone ? MANY.phone : MANY.computer);
    const places = many.along * many.across;
    this.held = new Int32Array(2 * places).fill(2 ** 30);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.crests = new THREE.InstancedBufferAttribute(new Float32Array(4 * places * many.puffs), 4);
    this.crests.setUsage(THREE.DynamicDrawUsage);
    const seed = new Float32Array(2 * places * many.puffs);
    for (let i = 0; i < places; i++) for (let k = 0; k < many.puffs; k++) seed.set([(k + 0.4 * dice(i, k, 1)) / many.puffs, dice(i, 7, 2)], 2 * (i * many.puffs + k));
    geometry.setAttribute('crest', this.crests);
    geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 2));
    geometry.instanceCount = places * many.puffs;
    this.mesh = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: shared,
        vertexShader: spumeVertex,
        fragmentShader: spumeFragment,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.CustomBlending,
        blendSrc: THREE.SrcAlphaFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      }),
    );
    this.mesh.name = 'Spume';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
    this.mesh.visible = false;
  }

  /** `gale`: how hard it blows, 0..1; `all`: every place now, for a picture that must be exact. */
  update(eye: Readonly<THREE.Vector3>, gale: number, all = false) {
    this.mesh.visible = gale > 0.03;
    if (!this.mesh.visible) return;
    const { along, across } = this.many;
    const places = along * across;
    const [i0, j0] = [Math.round(eye.x / CELL.along) - along / 2, Math.round(eye.z / CELL.across) - across / 2];
    let changed = false;
    for (let n = all ? places : PACE; n > 0; n--) {
      const at = this.next;
      this.next = (at + 1) % places;
      // the place around the eye that falls on this one
      const [a, b] = [at % along, Math.floor(at / along)];
      const i = i0 + ((((a - i0) % along) + along) % along);
      const j = j0 + ((((b - j0) % across) + across) % across);
      if (this.held[2 * at] === i && this.held[2 * at + 1] === j) continue;
      this.held[2 * at] = i;
      this.held[2 * at + 1] = j;
      this.look(at, i, j);
      changed = true;
    }
    if (changed) this.crests.needsUpdate = true;
  }

  /** The top of the sand along the wind there, if it is one the wind can tear anything from. */
  private look(at: number, i: number, j: number) {
    const { land, crests } = this;
    const { puffs } = this.many;
    const z = (j + dice(i, j, 3)) * CELL.across;
    let best = -Infinity;
    let where = 0;
    for (let k = 0; k <= READS; k++) {
      const x = (i + k / READS) * CELL.along;
      const h = land.height(x, z);
      if (h > best) [best, where] = [h, k];
    }
    let sharp = 0;
    let x = (i + where / READS) * CELL.along;
    // the end of the place is no top
    if (where > 0 && where < READS) {
      for (const d of [-2, -1, 1, 2]) {
        const h = land.height(x + d, z);
        if (h > best) [best, x] = [h, x + d];
      }
      sharp = THREE.MathUtils.smoothstep(best - land.height(x + SHARP.over, z), SHARP.from, SHARP.full);
    }
    const had = crests.getW(at * puffs) > 0;
    this.found += (sharp > 0 ? 1 : 0) - (had ? 1 : 0);
    for (let k = 0; k < puffs; k++) crests.setXYZW(at * puffs + k, x, best, z, sharp);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
