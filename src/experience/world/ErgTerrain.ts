import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export interface ErgManifest {
  extent_m: number;
  chunk_size_m: number;
  chunks_per_side: number;
  lods: { level: number; vertices_per_side: number; spacing_m: number }[];
  chunks: { id: string; cx: number; cy: number; center: [number, number]; files: string[]; height_range: [number, number] }[];
}

/** Distances (m, from camera to chunk centre) at which each LOD takes over. */
const LOD_DISTANCES = [0, 1500, 3200];

/**
 * Streams the Blender-exported erg chunks. Every chunk is a THREE.LOD; the
 * coarse levels load first for the whole erg so the horizon is never empty,
 * then the finest level streams in around the camera.
 */
export class ErgTerrain {
  readonly group = new THREE.Group();
  private readonly loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private readonly lods = new Map<string, THREE.LOD>();
  private readonly loaded = new Set<string>();
  private manifest!: ErgManifest;
  bytesLoaded = 0;

  constructor(private readonly base: string, private readonly material: THREE.Material) {
    this.group.name = 'Erg';
  }

  async init(): Promise<void> {
    this.manifest = await (await fetch(`${this.base}/manifest.json`)).json();
    for (const c of this.manifest.chunks) {
      const lod = new THREE.LOD();
      lod.name = `ErgChunk_${c.id}`;
      // Blender (x, y) -> three (x, -z)
      lod.position.set(c.center[0], 0, -c.center[1]);
      this.lods.set(c.id, lod);
      this.group.add(lod);
    }
  }

  /** Load coarse levels everywhere, then fine levels within `radius` of `focus`. */
  async stream(focus: THREE.Vector3, radius = 2600, onProgress?: (done: number, total: number) => void) {
    const jobs: { id: string; level: number }[] = [];
    const sorted = [...this.manifest.chunks].sort(
      (a, b) => dist(a.center, focus) - dist(b.center, focus),
    );
    const levels = this.manifest.lods.length;
    for (let level = levels - 1; level >= 0; level--) {
      const reach = level === 0 ? radius : level === 1 ? radius * 2.6 : Infinity;
      for (const c of sorted) if (dist(c.center, focus) < reach) jobs.push({ id: c.id, level });
    }
    let done = 0;
    const queue = jobs.filter((j) => !this.loaded.has(`${j.id}:${j.level}`));
    const worker = async () => {
      while (queue.length) {
        const job = queue.shift()!;
        await this.load(job.id, job.level);
        onProgress?.(++done, jobs.length);
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
  }

  private async load(id: string, level: number) {
    const key = `${id}:${level}`;
    if (this.loaded.has(key)) return;
    this.loaded.add(key);
    const chunk = this.manifest.chunks.find((c) => c.id === id)!;
    const url = `${this.base}/${chunk.files[level]}`;
    const res = await fetch(url);
    const buf = await res.arrayBuffer();
    this.bytesLoaded += buf.byteLength;
    const gltf = await this.loader.parseAsync(buf, '');
    const lod = this.lods.get(id)!;
    gltf.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.material = this.material;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });
    // GLB nodes carry world placement; LOD is at the chunk centre, so offset back.
    gltf.scene.position.sub(lod.position);
    lod.addLevel(gltf.scene, LOD_DISTANCES[level] ?? 0);
  }

  dispose() {
    this.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) mesh.geometry.dispose();
    });
    this.group.clear();
  }
}

function dist(c: [number, number], focus: THREE.Vector3) {
  return Math.hypot(c[0] - focus.x, -c[1] - focus.z);
}
