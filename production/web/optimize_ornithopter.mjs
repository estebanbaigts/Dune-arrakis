// Web delivery of the ornithopter.
//   node production/web/optimize_ornithopter.mjs <dir written by export_ornithopter.py>
//
// Blender hands over what shows of the craft from outside, one side only for
// what exists twice. Nothing is redrawn or baked: each piece keeps the points
// of the Blender model, and a chain of lighter versions of itself for when it
// is further away. Written to public/assets/models/ornithopter/:
//   craft.glb         for computers: from close up, no point strays by more than FINE[0]
//   craft_light.glb   for phones
//   craft.json        pieces and their versions, materials, skeleton, gait
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const src = process.argv[2] ?? workerData?.src;

/** How far the surface may stray, metres, from the closest version to the furthest. */
const FINE = [0.0012, 0.0035, 0.009, 0.022, 0.055, 0.13];
const LIGHT = [0.0045, 0.011, 0.026, 0.065, 0.15];
/** A surface that turns by one radian too much is as wrong as this displacement, metres at the finest version. */
const TURN = 9;
/** The border of each sheet is worn on its first millimetres, soiled on a few centimetres: how much their width matters, on the same scale. */
const RUBBED = 10;
const worn = (edge) => Math.exp(-edge / 0.009), soiled = (edge) => Math.min(edge / 0.05, 1);
const AXIS = 32767;                              // positions: whole numbers either side of the middle of the craft
const UV = { from: [-9, -4.5], step: 21 / 65535 };
const EDGE = 0.35;                               // beyond this distance to the border of a sheet, nothing changes, metres
const SIGHT = 2;                                 // largest number written for the side a point is open on
const KINDS = { Thopter_Glass: 'glass', Thopter_Lens: 'glass', Thopter_Leaf: 'leaf', Thopter_Plume: 'plume' };

const meta = JSON.parse(readFileSync(join(src, 'craft.json')));
const file = readFileSync(join(src, 'craft.bin'));
const floats = (at, n) => new Float32Array(file.buffer.slice(file.byteOffset + at, file.byteOffset + at + 4 * n));

function read(p) {
  const of = (key, n = 1) => floats(p.at[key], p.points * n);
  return {
    ...p, position: of('position', 3), normal: of('normal', 3), uv: of('uv', 2), tone: of('tone'), edge: of('edge'), heat: of('heat'), open: of('open'), sight: of('sight', 4), slot: of('slot'),
    index: new Uint32Array(file.buffer.slice(file.byteOffset + p.at.index, file.byteOffset + p.at.index + 12 * p.triangles)),
  };
}

/** Lighter and lighter versions of the triangles of one kind: each uses points of the one before. */
function lighten(p, index, errors) {
  const S = 7;
  const extra = new Float32Array(p.points * S);
  for (let i = 0; i < p.points; i++) {
    extra.set([p.normal[3 * i], p.normal[3 * i + 1], p.normal[3 * i + 2], p.open[i], p.heat[i], worn(p.edge[i]), soiled(p.edge[i])], i * S);
  }
  const levels = [];
  let from = index;
  for (const e of errors) {
    const t = TURN * e ** 0.72 * 0.0012 ** 0.28;               // from afar the light on a facet counts less and less
    [from] = MeshoptSimplifier.simplifyWithAttributes(from, p.position, 3, extra, S, [t, t, t, 0.5 * t, t, (RUBBED / TURN) * t, (RUBBED / TURN) * t], null, 0, e, ['ErrorAbsolute', 'Prune', 'Sparse']);
    levels.push(from);
  }
  return levels;
}

if (!isMainThread) {
  await MeshoptSimplifier.ready;
  const { from, step, errors } = workerData;
  for (let k = from; k < meta.pieces.length; k += step) {
    const p = read(meta.pieces[k]);
    const sorts = {};
    for (let t = 0; t < p.index.length; t += 3) (sorts[KINDS[meta.materials[p.slot[p.index[t]]]] ?? 'solid'] ??= []).push(p.index[t], p.index[t + 1], p.index[t + 2]);
    for (const [kind, index] of Object.entries(sorts)) parentPort.postMessage({ k, kind, levels: lighten(p, Uint32Array.from(index), errors) });
  }
  process.exit(0);
}

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

const all = (errors) =>
  Promise.all([0, 1, 2, 3].map((from) => new Promise((done, fail) => {
    const got = [];
    new Worker(fileURLToPath(import.meta.url), { workerData: { src, from, step: 4, errors } }).on('message', (m) => got.push(m)).on('error', fail).on('exit', () => done(got));
  }))).then((parts) => parts.flat().sort((a, b) => a.k - b.k || (a.kind < b.kind ? -1 : 1)));

const bones = meta.rig.bones.map((b) => b.name);
const reach = Math.max(...meta.pieces.map((p) => read(p).position.reduce((m, v) => Math.max(m, Math.abs(v)), 0)));
const STEP = reach / AXIS;
const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));

/** Direction of the surface on an octahedron, twelve bits a side. */
function octahedron([x, y, z]) {
  const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let [a, b] = [x / s, y / s];
  if (z < 0) [a, b] = [(1 - Math.abs(b)) * (a >= 0 ? 1 : -1), (1 - Math.abs(a)) * (b >= 0 ? 1 : -1)];
  return [Math.round(a * 2047) * 16, Math.round(b * 2047) * 16];
}

/** How much of a wing's point follows its second and third bone (lib/rig.py, skin_wing). */
function bend(p, i) {
  const which = /^wing1_(\w+)_L$/.exec(p.bone)?.[1];
  if (!which) return [0, 0];
  const w = meta.rig.wings[which];
  const x = (p.position[3 * i] - w.hinge[0]) / w.length;
  const smooth = (from, wide) => { const t = Math.max(0, Math.min(1, (x - from) / wide)); return t * t * (3 - 2 * t); };
  const [a, b] = [smooth(0.36, 0.26), smooth(0.62, 0.28)];
  return [a * (1 - b), b];
}

async function deliver(name, errors) {
  const zones = await all(errors);
  const position = [], turn = [], uv = [], paint = [], part = [], sight = [];
  const levels = errors.map(() => []);
  const said = [];
  let points = 0;
  for (const z of zones) {
    const p = read(meta.pieces[z.k]);
    if (!z.levels[0].length) continue;
    // the points in the order in which the finest version meets them
    const finest = z.levels[0].slice();
    const [remap, count] = MeshoptEncoder.reorderMesh(finest, true, true);
    const back = new Uint32Array(count);
    remap.forEach((to, i) => { if (to !== 0xffffffff) back[to] = i; });
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const i of back) {
      const at = [0, 1, 2].map((k) => p.position[3 * i + k]);
      at.forEach((v, k) => { lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); });
      position.push(...at.map((v) => Math.round(v / STEP)));
      turn.push(...octahedron([p.normal[3 * i], p.normal[3 * i + 1], p.normal[3 * i + 2]]));
      uv.push(...[0, 1].map((k) => Math.max(0, Math.min(65535, Math.round((p.uv[2 * i + k] - UV.from[k]) / UV.step)))));
      paint.push(byte(p.tone[i]), byte(Math.min(p.edge[i] / EDGE, 1)), byte(p.heat[i]), byte(p.open[i]));
      sight.push(...[0, 1, 2, 3].map((k) => Math.max(-127, Math.min(127, Math.round((p.sight[4 * i + k] / SIGHT) * 127)))));
      const [b, c] = bend(p, i);
      part.push(bones.indexOf(p.bone), p.slot[i], byte(b), byte(c));
    }
    const ranges = z.levels.map((l, k) => {
      let own = Uint32Array.from(l, (i) => remap[i]);
      if (k === 0) own = finest;
      else if (own.length) {
        const copy = own.slice();
        const [again, n] = MeshoptEncoder.reorderMesh(copy, true, true);
        const undo = new Uint32Array(n);
        again.forEach((to, i) => { if (to !== 0xffffffff) undo[to] = i; });
        own = copy.map((i) => undo[i]);
      }
      const start = levels[k].length;
      for (const i of own) levels[k].push(points + i);
      return [start, own.length];
    });
    const middle = lo.map((v, k) => (v + hi[k]) / 2);
    said.push({ name: p.name, kind: z.kind, bone: bones.indexOf(p.bone), twin: p.twin, points: [points, count], levels: ranges, middle: middle.map((v) => +v.toFixed(3)), reach: +Math.hypot(...hi.map((v, k) => (v - lo[k]) / 2)).toFixed(3) });
    points += count;
  }
  const doc = new Document();
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  const buffer = doc.createBuffer();
  const put = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const shared = {
    POSITION: put('VEC3', Int16Array.from(position)).setNormalized(true), _TURN: put('VEC2', Int16Array.from(turn)).setNormalized(true),
    TEXCOORD_0: put('VEC2', Uint16Array.from(uv)), _PAINT: put('VEC4', Uint8Array.from(paint)).setNormalized(true), _PART: put('VEC4', Uint8Array.from(part)),
    _SIGHT: put('VEC4', Int8Array.from(sight)).setNormalized(true),
  };
  const mesh = doc.createMesh('Ornithopter');
  for (const l of levels) {
    const prim = doc.createPrimitive().setIndices(put('SCALAR', Uint32Array.from(l)));
    for (const [key, a] of Object.entries(shared)) prim.setAttribute(key, a);
    mesh.addPrimitive(prim);
  }
  doc.createScene().addChild(doc.createNode('Ornithopter').setMesh(mesh).setScale([reach, reach, reach]));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  const dst = join(root, 'public/assets/models/ornithopter');
  mkdirSync(dst, { recursive: true });
  await io.write(join(dst, `${name}.glb`), doc);
  const drawn = levels.map((_, k) => said.reduce((n, z) => n + (z.levels[k][1] / 3) * (z.twin ? 2 : 1), 0));
  console.log(`${name}.glb: ${(statSync(join(dst, `${name}.glb`)).size / 1048576).toFixed(2)} MB, ${points} points, triangles on the craft: ${drawn.map((d, k) => `${(d / 1000).toFixed(0)}k (${errors[k] * 1000} mm)`).join(', ')}`);
  return { errors, zones: said };
}

const [fine, light] = [await deliver('craft', FINE), await deliver('craft_light', LIGHT)];
writeFileSync(join(root, 'public/assets/models/ornithopter/craft.json'), JSON.stringify({ metres: reach, uv: UV, edge_m: EDGE, materials: meta.materials, fine, light, rig: meta.rig }));
