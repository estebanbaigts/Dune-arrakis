import * as THREE from 'three';
import { blurFragment, blurVertex } from '../shaders/craft.glsl';
import type { Zone } from './Craft';
import type { Blades, Rig } from './Rig';

/** The shutter of the Blender film stays open this long, seconds. */
export const SHUTTER = 1 / 48;
/** Beats per second above which the eye no longer follows the wings. */
const LOST = 3.1;

/** Where the wings are in their beat, and how to find them at another moment of it. */
export interface Beat {
  at: number;
  rate: number;
  blades: (at: number) => Blades;
}

/**
 * Fifteen beats per second: no eye and no camera sees the wings any more, only
 * the fan they sweep. Each picture adds up the wings themselves, a little
 * lighter, at many moments of the time a shutter would stay open; what they
 * hide and what they send adds up as it does on a film.
 */
export class Blur {
  readonly group = new THREE.Group();
  readonly moments: number;
  /** the wings are drawn here, not with the craft */
  on = false;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly weight = { value: 1 };
  private turn = 0;

  constructor(
    private readonly rig: Rig,
    from: THREE.BufferGeometry,
    /** start and count of each wing piece in the index */
    ranges: { zone: Zone; start: number; count: number }[],
    uniforms: Record<string, THREE.IUniform>,
    private readonly bones: THREE.DataTexture,
    phone: boolean,
  ) {
    this.moments = phone ? 10 : 18;
    const all = from.index!.array;
    const index = new Uint32Array(ranges.reduce((n, r) => n + r.count, 0));
    let n = 0;
    for (const { start, count } of ranges) {
      index.set(all.subarray(start, start + count), n);
      n += count;
    }
    for (const [name, a] of Object.entries(from.attributes)) this.geometry.setAttribute(name, a);
    this.geometry.setIndex(new THREE.BufferAttribute(index, 1));
    this.geometry.setAttribute('moment', new THREE.InstancedBufferAttribute(Float32Array.from({ length: this.moments }, (_, i) => i + 1), 1));
    this.geometry.instanceCount = this.moments;
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2);
    for (const side of [1, -1]) {
      const m = new THREE.Mesh(
        this.geometry,
        new THREE.ShaderMaterial({
          uniforms: { ...uniforms, uSide: { value: side }, uWeight: this.weight },
          vertexShader: blurVertex,
          fragmentShader: blurFragment,
          side: THREE.DoubleSide,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          blending: THREE.CustomBlending,
          blendSrc: THREE.OneFactor,
          blendDst: THREE.OneFactor,
          blendSrcAlpha: THREE.OneFactor,
          blendDstAlpha: THREE.OneFactor,
        }),
      );
      m.name = `Wings_${side > 0 ? 'L' : 'R'}`;
      m.matrixAutoUpdate = false;
      m.matrix.makeScale(side, 1, 1);
      m.frustumCulled = false;
      m.renderOrder = 1;
      this.group.add(m);
    }
    this.group.matrixAutoUpdate = false;
    this.group.visible = false;
  }

  get triangles() {
    return this.on ? (this.geometry.index!.count / 3) * this.moments * 2 : 0;
  }

  /** Lays the moments of this picture side by side in the table of the bones. */
  update(beat: Beat, world: THREE.Matrix4) {
    this.on = beat.rate > LOST;
    this.group.visible = this.on;
    if (!this.on) return;
    this.group.matrix.copy(world);
    this.group.matrixWorldNeedsUpdate = true;
    const n = this.moments;
    const arc = beat.rate * SHUTTER;
    const data = this.bones.image.data as Float32Array;
    const row = 4 * this.bones.image.width;
    this.turn = (this.turn + 0.618034) % 1; // each picture looks between the moments of the last one
    for (let i = 0; i < n; i++) {
      const blades = beat.blades(beat.at + ((i + this.turn) / n - 1) * arc);
      const at = row * (i + 1);
      this.rig.beat(blades, data, at);
      for (let k = 0; k < 3; k++) data[at + k] = blades[k].open; // the hull does not move: its place in these rows is free
    }
    this.weight.value = 1 / n;
    this.bones.needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
    for (const m of this.group.children) ((m as THREE.Mesh).material as THREE.Material).dispose();
  }
}
