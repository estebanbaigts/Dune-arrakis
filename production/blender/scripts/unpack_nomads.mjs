/* The nomads of the game, unpacked so that Blender's Python module can open them (it has no meshopt decoder).
   node production/blender/scripts/unpack_nomads.mjs   ->   production/blender/cache/nomads/{sentinel,bearer,elder}.glb */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dequantize } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const to = join(root, 'cache', 'nomads');
mkdirSync(to, { recursive: true });
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
for (const who of ['sentinel', 'bearer', 'elder']) {
  const doc = await io.read(join(root, 'exports', 'nomads', `fremen_${who}.glb`));
  await doc.transform(dequantize());
  for (const t of doc.getRoot().listTextures()) t.setImage(new Uint8Array(await sharp(Buffer.from(t.getImage())).png().toBuffer())).setMimeType('image/png');
  for (const e of doc.getRoot().listExtensionsUsed()) if (/meshopt|webp/i.test(e.extensionName)) e.dispose();
  await io.write(join(to, `${who}.glb`), doc);
}
