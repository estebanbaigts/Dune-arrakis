// Web delivery of the Blender exports: quantisation + meshopt compression.
//   node production/web/optimize_assets.mjs [DIR] [name...]
// Reads  DIR/*.glb  (straight from export_glb.py, `blender` branch;
//        public/assets/models/erg/raw by default), or only the names given
// Writes public/assets/models/erg/*.glb      (what the browser downloads)
// The site only needs `erg_horizon`: nearer than that, the ground is drawn from
// its heights (public/assets/light/ground_*.bin, export_light.py).
// Quantisation: 14 bits for the positions (6 cm over a chunk of 1024 m), 10 for
// the normals (0.05 degree on average). Measured against the raw export.
// The horizon surrounds the camera: it is cut into tiles, so that those out of
// the picture cost nothing. Their edges meet exactly: they share one grid, of
// 16 bits.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, dedup, prune, quantize } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import { readdirSync, statSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const rawDir = process.argv[2] ?? join(root, 'public/assets/models/erg/raw');
const only = process.argv.slice(3);
const outDir = join(root, 'public/assets/models/erg');
mkdirSync(outDir, { recursive: true });

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

/** tiles along each side */
const TILES = { erg_horizon: 6 };

function cut(doc, across) {
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const [prim] = mesh.listPrimitives();
    const from = Object.fromEntries(prim.listSemantics().map((s) => [s, prim.getAttribute(s)]));
    const index = prim.getIndices().getArray();
    const at = from.POSITION.getArray();
    const [lo, hi] = [from.POSITION.getMin([]), from.POSITION.getMax([])];
    const cell = (v, k) => Math.min(across - 1, Math.floor(((at[v * 3 + k] - lo[k]) / (hi[k] - lo[k])) * across));
    const tiles = new Map();
    for (let i = 0; i < index.length; i += 3) {
      // a square of the grid is two triangles: both go with its first corner
      const v = Math.min(index[i], index[i + 1], index[i + 2]);
      const key = cell(v, 2) * across + cell(v, 0);
      if (!tiles.has(key)) tiles.set(key, []);
      tiles.get(key).push(index[i], index[i + 1], index[i + 2]);
    }
    for (const [key, corners] of tiles) {
      const own = new Map();
      const idx = corners.map((v) => own.get(v) ?? (own.set(v, own.size), own.size - 1));
      const part = doc.createPrimitive().setMaterial(prim.getMaterial()).setIndices(
        doc.createAccessor().setType('SCALAR').setArray(own.size > 65535 ? new Uint32Array(idx) : new Uint16Array(idx)).setBuffer(prim.getIndices().getBuffer()));
      for (const [name, a] of Object.entries(from)) {
        const n = a.getElementSize();
        const [src, dst] = [a.getArray(), new (a.getArray().constructor)(own.size * n)];
        for (const [v, i] of own) for (let k = 0; k < n; k++) dst[i * n + k] = src[v * n + k];
        part.setAttribute(name, doc.createAccessor().setType(a.getType()).setNormalized(a.getNormalized()).setArray(dst).setBuffer(a.getBuffer()));
      }
      node.addChild(doc.createNode(`${node.getName()}_${key}`).setMesh(doc.createMesh(`${node.getName()}_${key}`).addPrimitive(part)));
    }
    node.setMesh(null);
  }
}

let rawTotal = 0;
let outTotal = 0;
const files = readdirSync(rawDir).filter((f) => f.endsWith('.glb') && (!only.length || only.includes(f.slice(0, -4)))).sort();
for (const f of files) {
  const doc = await io.read(join(rawDir, f));
  const tiles = TILES[f.slice(0, -4)];
  if (tiles) cut(doc, tiles);
  const grid = tiles ? { quantizePosition: 16, quantizeNormal: 12, quantizationVolume: 'scene' } : { quantizePosition: 14, quantizeNormal: 10 };
  await doc.transform(dedup(), prune(), quantize(grid));
  // `meshopt` rounds once more, on a grid of its own, unless it is told the same
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium', ...grid }));
  const out = join(outDir, f);
  await io.write(out, doc);
  const a = statSync(join(rawDir, f)).size;
  const b = statSync(out).size;
  rawTotal += a;
  outTotal += b;
  console.log(`${f.padEnd(24)} ${(a / 1024).toFixed(0).padStart(7)} KB -> ${(b / 1024).toFixed(0).padStart(6)} KB`);
}
console.log(`total ${(rawTotal / 1048576).toFixed(1)} MB -> ${(outTotal / 1048576).toFixed(1)} MB (${files.length} files)`);
