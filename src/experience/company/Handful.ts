import * as THREE from 'three';
import { handfulFragment, heapVertex, spillVertex } from '../shaders/handful.glsl';

/** How many grains may be on their way down at once. */
const GRAINS = { computer: 900, phone: 380 } as const;

/** What is in one's hand, and what runs out of it. */
export class Handful {
  readonly group = new THREE.Group();
  private readonly heap: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private readonly spill: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly own = { uFull: { value: 0 }, uRich: { value: 0.5 }, uFrom: { value: new THREE.Vector3() }, uGoing: { value: new THREE.Vector3() }, uSpills: { value: 0 }, uBeat: { value: 0 }, uSand: { value: 0 } };
  private readonly v = new THREE.Vector3();

  constructor(uniforms: Record<string, THREE.IUniform>, phone: boolean) {
    const material = (vertexShader: string) => new THREE.ShaderMaterial({ uniforms: { ...uniforms, ...this.own }, vertexShader, fragmentShader: handfulFragment });
    this.heap = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), material(heapVertex));
    this.heap.matrixAutoUpdate = false;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const n = phone ? GRAINS.phone : GRAINS.computer;
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: 4 * n }, () => Math.random()), 4));
    g.instanceCount = n;
    this.spill = new THREE.Mesh(g, material(spillVertex));
    for (const m of [this.heap, this.spill]) {
      m.frustumCulled = false;
      m.renderOrder = -1;
      m.visible = false;
      this.group.add(m);
    }
    this.group.name = 'Handful';
  }

  /** `palm`: its hollow, as it is turned; how full it is, how much runs out of it, how much of that is spice, 0..1; `sand`: how high the ground is there. */
  step(dt: number, palm: Readonly<THREE.Matrix4>, { full, spills }: { full: number; spills: number }, rich: number, sand: number) {
    const { own, heap, spill, v } = this;
    v.setFromMatrixPosition(palm);
    if (dt > 0) own.uGoing.value.copy(v).sub(own.uFrom.value).divideScalar(dt).clampLength(0, 3);
    own.uFrom.value.copy(v);
    heap.matrix.copy(palm);
    heap.matrixWorldNeedsUpdate = true;
    own.uFull.value = full;
    own.uSpills.value = spills;
    own.uRich.value = rich;
    own.uSand.value = sand;
    own.uBeat.value = (own.uBeat.value + dt) % 420;
    heap.visible = full > 0.03;
    spill.visible = spills > 0.02;
  }

  hide() {
    this.heap.visible = this.spill.visible = false;
  }

  dispose() {
    for (const m of [this.heap, this.spill]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}
