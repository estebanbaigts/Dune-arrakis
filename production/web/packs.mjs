// Joins the hundred files of the world in a few packs, in the order they are needed.
// Vite plugin: `npm run build` writes them in dist/assets/packs and tells the site
// where each file is. While developing there are no packs, files are read one by one.
//   packs.json is written by plan_packs.mjs (which piece of terrain, at which detail)
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
/** Bytes, once unpacked. A connection that drops loses one pack at most. */
const LARGEST = 3e6;
const ID = 'virtual:packs';

function gather(assets) {
  const plan = JSON.parse(readFileSync(join(root, 'production/web/packs.json'), 'utf8'));
  const packs = [];
  for (const [when, devices] of Object.entries(plan))
    for (const [device, files] of Object.entries(devices)) {
      let open = null;
      for (const name of files) {
        const data = readFileSync(join(assets, name));
        if (!open || (open.size && open.size + data.length > LARGEST)) packs.push((open = { when, device, size: 0, files: [], parts: [] }));
        open.files.push([name, data.length]);
        open.parts.push(data);
        open.size += data.length;
      }
    }
  return packs.map(({ when, device, size, files, parts }, i) => {
    // zlib: a third less to download; its header and its sum tell the pack from an error page or a cut file
    const data = deflateSync(Buffer.concat(parts), { level: 9 });
    const mark = createHash('sha256').update(data).digest('hex').slice(0, 8);
    return { data, entry: { file: `packs/${when}-${device}-${i}-${mark}.bin`, when, device, size, files } };
  });
}

export function packs() {
  let building = false;
  let made = [];
  let out = '';
  return {
    name: 'packs',
    configResolved(config) {
      building = config.command === 'build';
      out = resolve(config.root, config.build.outDir, 'assets');
    },
    buildStart() {
      if (building) made = gather(join(root, 'public/assets'));
    },
    resolveId: (id) => (id === ID ? '\0' + ID : null),
    load: (id) => (id === '\0' + ID ? `export default ${JSON.stringify(made.map((p) => p.entry))}` : null),
    closeBundle() {
      if (!made.length) return;
      mkdirSync(join(out, 'packs'), { recursive: true });
      for (const p of made) writeFileSync(join(out, p.entry.file), p.data);
      for (const p of made) console.log(`${p.entry.file} ${(p.entry.size / 1e6).toFixed(2)} -> ${(p.data.length / 1e6).toFixed(2)} MB`);
    },
  };
}
