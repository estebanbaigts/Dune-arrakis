import * as THREE from 'three';
import { json, model } from '../core/files';

interface Manifest {
  chunk_size_m: number;
  lods: { level: number }[];
  chunks: { id: string; center: [number, number]; files: string[] }[];
}

interface Job {
  file: string;
  far: boolean;
  /** needed by the opening picture */
  first: boolean;
  order: number;
}

/**
 * The dunes exported from Blender. The camera's route is known, so every
 * chunk is given once and for all the level of detail it deserves at its
 * closest: nothing pops while scrolling. What the opening picture shows is
 * downloaded first, the rest streams in behind it.
 */
export class Erg {
  readonly group = new THREE.Group();
  bytes = 0;
  private jobs: Job[] = [];

  constructor(
    private readonly base: string,
    private readonly near: THREE.Material,
    private readonly far: THREE.Material,
  ) {
    this.group.name = 'Erg';
  }

  /** `route`: points the camera passes through; `eye`/`look`: the opening view. */
  async plan(route: THREE.Vector3[], eye: THREE.Vector3, look: THREE.Vector3, coarser: number) {
    const manifest = await json<Manifest>(`${this.base}/manifest.json`);
    const half = manifest.chunk_size_m / 2;
    const dir = look.clone().setY(0).normalize();
    this.jobs = manifest.chunks.map((c) => {
      const x = c.center[0];
      const z = -c.center[1];
      const reach = Math.min(...route.map((p) => Math.hypot(Math.max(Math.abs(p.x - x) - half, 0), Math.max(Math.abs(p.z - z) - half, 0))));
      const level = Math.min(2, (reach < 260 ? 0 : reach < 1500 ? 1 : 2) + coarser);
      const d = Math.hypot(Math.max(Math.abs(eye.x - x) - half, 0), Math.max(Math.abs(eye.z - z) - half, 0));
      const facing = ((x - eye.x) * dir.x + (z - eye.z) * dir.z) / Math.max(Math.hypot(x - eye.x, z - eye.z), 1);
      const first = d < 1 || (d < 2100 && facing > 0.45);
      return { file: c.files[level], far: false, first, order: d - facing * 400 };
    });
    this.jobs.push({ file: 'erg_far.glb', far: true, first: false, order: 1e5 }, { file: 'erg_horizon.glb', far: true, first: false, order: 1e6 });
    this.jobs.sort((a, b) => a.order - b.order);
  }

  async load(first: boolean, onProgress?: (share: number) => void) {
    const queue = this.jobs.filter((j) => j.first === first);
    const total = queue.length;
    let done = 0;
    const worker = async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        const { scene, bytes } = await model(`${this.base}/${job.file}`, !first);
        this.bytes += bytes;
        scene.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          m.material = job.far ? this.far : this.near;
          m.matrixAutoUpdate = false;
        });
        this.group.add(scene);
        onProgress?.(++done / total);
      }
    };
    await Promise.all(Array.from({ length: 5 }, worker));
  }

  dispose() {
    this.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.group.clear();
  }
}
