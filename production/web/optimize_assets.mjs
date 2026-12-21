// Web delivery of the Blender exports: quantisation + meshopt compression.
//   node production/web/optimize_assets.mjs
// Reads  public/assets/models/erg/raw/*.glb  (straight from export_glb.py)
// Writes public/assets/models/erg/*.glb      (what the browser downloads)
// Quantisation: positions 16 bit (1.6 cm over a 1024 m chunk, 5 mm in height),
// normals 12 bit, UVs 16 bit. Silhouettes and crests are checked against the
// raw export by tests/import_test.mjs before an asset is accepted.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { quantize, meshopt, dedup, prune } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import { readdirSync, statSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const rawDir = join(root, 'public/assets/models/erg/raw');
const outDir = join(root, 'public/assets/models/erg');
mkdirSync(outDir, { recursive: true });

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

let rawTotal = 0;
let outTotal = 0;
const files = readdirSync(rawDir).filter((f) => f.endsWith('.glb')).sort();
for (const f of files) {
  const doc = await io.read(join(rawDir, f));
  await doc.transform(
    dedup(),
    prune(),
    quantize({ quantizePosition: 16, quantizeNormal: 12, quantizeTexcoord: 16 }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  );
  const out = join(outDir, f);
  await io.write(out, doc);
  const a = statSync(join(rawDir, f)).size;
  const b = statSync(out).size;
  rawTotal += a;
  outTotal += b;
  console.log(`${f.padEnd(24)} ${(a / 1024).toFixed(0).padStart(7)} KB -> ${(b / 1024).toFixed(0).padStart(6)} KB`);
}
console.log(`total ${(rawTotal / 1048576).toFixed(1)} MB -> ${(outTotal / 1048576).toFixed(1)} MB (${files.length} files)`);
