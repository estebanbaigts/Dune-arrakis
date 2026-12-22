// Web delivery of the standing stones.
//   node production/web/optimize_letters.mjs <dir written by build_letters.py --export>
//
// Blender hands over the full surface of the weathering simulation (five
// million triangles). Each stone keeps the triangles that show from where the
// camera passes; anything finer comes from a tiled relief. Written to
// public/assets/models/letters/:
//   letters.glb   the seven stones of the first picture, and the fallen blocks
//   gate.glb      the stone one walks under and the same blocks, fine
//   strata.png    colours of the beds, bottom to top
//   beds.png      how the tiled relief is laid on each bed
//   around.webp   sky left to the sand around each stone
//   letters.json  sizes, and where the blocks lie
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const src = process.argv[2];
const dst = join(root, 'public/assets/models/letters');
mkdirSync(dst, { recursive: true });
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

/** Triangles of each letter, in thousands, by how close the camera comes. */
const TRIANGLES = [20, 26, 40, 44, 40, 20, 20];
const GATE = 3;
const GATE_FINE = 220;
const BLOCK = 0.3;
const BLOCK_FINE = 3.2;
/** Height of each stone under which no dune ever uncovers it, whatever the shape of the screen (metres). */
const UNSEEN = [-10.5, -11, -8.5, 4, -8.5, 2, -11.5];

const meta = JSON.parse(readFileSync(join(src, 'letters.json')));
const { beds } = meta;
const raw = await io.read(join(src, 'letters_raw.glb'));
const stones = raw.getRoot().listNodes().filter((n) => n.getMesh()).map((node) => {
  const prim = node.getMesh().listPrimitives()[0];
  const get = (name) => prim.getAttribute(name)?.getArray();
  const colour = prim.getAttribute('COLOR_0');
  const n = prim.getAttribute('POSITION').getCount();
  const open = new Float32Array(n);
  const el = [];
  for (let i = 0; i < n; i++) open[i] = colour.getElement(i, el)[0];
  const [, kind, index] = /^([A-Z][a-z]+)_(\d)/.exec(node.getName());
  return {
    kind, index: Number(index), name: node.getName(), n, open,
    position: get('POSITION'), normal: get('NORMAL'), bed: get('_BED'), indices: Uint32Array.from(prim.getIndices().getArray()),
  };
}).sort((a, b) => a.index - b.index);

/** The same stone with fewer triangles: every point kept is a point of the simulation. */
function lighten(s, thousands) {
  let kept = 0;
  const seen = new Uint32Array(s.indices.length);
  for (let t = 0; t < s.indices.length; t += 3) {
    const [a, b, c] = [s.indices[t], s.indices[t + 1], s.indices[t + 2]];
    if (s.kind === 'Letter' && Math.max(s.position[a * 3 + 1], s.position[b * 3 + 1], s.position[c * 3 + 1]) < UNSEEN[s.index]) continue;
    seen[kept++] = a;
    seen[kept++] = b;
    seen[kept++] = c;
  }
  // the light on a face counts as much as its outline: normals and open sky weigh in
  const extra = new Float32Array(s.n * 4);
  for (let i = 0; i < s.n; i++) {
    extra[i * 4] = s.normal[i * 3];
    extra[i * 4 + 1] = s.normal[i * 3 + 1];
    extra[i * 4 + 2] = s.normal[i * 3 + 2];
    extra[i * 4 + 3] = s.open[i];
  }
  const [indices, error] = MeshoptSimplifier.simplifyWithAttributes(seen.slice(0, kept), s.position, 3, extra, 4, [0.35, 0.35, 0.35, 0.25], null, thousands * 3000, 1, ['LockBorder', 'Prune']);
  const [remap, count] = MeshoptEncoder.reorderMesh(indices, true, true);
  const pick = (from, size, Type) => {
    const to = new Type(count * size);
    for (let i = 0; i < s.n; i++) if (remap[i] !== 0xffffffff) for (let k = 0; k < size; k++) to[remap[i] * size + k] = from[i * size + k];
    return to;
  };
  // height in the bedding (cm) and open sky (0..255), side by side
  const rock = new Uint16Array(count * 2);
  for (let i = 0; i < s.n; i++) if (remap[i] !== 0xffffffff) rock.set([Math.round((s.bed[i] - beds.from_m) * 100), Math.round(s.open[i] * 255)], remap[i] * 2);
  const metres = error * MeshoptSimplifier.getScale(s.position, 3);
  console.log(`${s.name}: ${(s.indices.length / 3000).toFixed(0)}k -> ${(indices.length / 3000).toFixed(0)}k triangles, ${count} points, error ${(metres * 100).toFixed(0)} cm`);
  return { name: s.name, indices, rock, position: pick(s.position, 3, Float32Array), normal: pick(s.normal, 3, Float32Array) };
}

/** Whole numbers on a grid of `bits` bits: small steps compress far better than fractions. */
function grid(position, bits) {
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  position.forEach((v, i) => {
    low[i % 3] = Math.min(low[i % 3], v);
    high[i % 3] = Math.max(high[i % 3], v);
  });
  const step = Math.max(...high.map((h, k) => h - low[k])) / (2 ** bits - 1);
  return { low, step, array: Uint16Array.from(position, (v, i) => Math.round((v - low[i % 3]) / step)) };
}

async function deliver(parts, file, bits) {
  const doc = new Document();
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  const buffer = doc.createBuffer();
  const scene = doc.createScene();
  for (const p of parts) {
    const attribute = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
    const at = grid(p.position, bits);
    const prim = doc.createPrimitive()
      .setIndices(attribute('SCALAR', p.position.length / 3 < 65535 ? Uint16Array.from(p.indices) : p.indices))
      .setAttribute('POSITION', attribute('VEC3', at.array))
      .setAttribute('NORMAL', attribute('VEC3', p.normal))
      .setAttribute('_ROCK', attribute('VEC2', p.rock));
    scene.addChild(doc.createNode(p.name).setMesh(doc.createMesh(p.name).addPrimitive(prim)).setTranslation(at.low).setScale([at.step, at.step, at.step]));
  }
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  const out = join(dst, file);
  await io.write(out, doc);
  console.log(`${file}: ${(statSync(out).size / 1024).toFixed(0)} KB, ${doc.getRoot().listMeshes()[0].listPrimitives()[0].listSemantics().join(' ')}`);
}

const letters = stones.filter((s) => s.kind === 'Letter');
const blocks = stones.filter((s) => s.kind === 'Boulder');
await deliver([...letters.map((s) => lighten(s, TRIANGLES[s.index])), ...blocks.map((s) => lighten(s, BLOCK))], 'letters.glb', 12);
await deliver([lighten(letters[GATE], GATE_FINE), ...blocks.map((s) => lighten(s, BLOCK_FINE))], 'gate.glb', 14);
writeFileSync(join(dst, 'letters.json'), JSON.stringify(meta));
for (const strip of ['strata.png', 'beds.png', 'around.webp']) copyFileSync(join(src, strip), join(dst, strip));
