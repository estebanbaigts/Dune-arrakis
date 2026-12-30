// The rampart as the browser gets it.
//   python export_rampart.py rock <dir>
//   node pack_rampart.mjs lighten <dir>       fewer triangles: light.bin, light.json (points of rock.bin that are kept, and their triangles)
//   python export_rampart.py light <dir>
//   node pack_rampart.mjs pack <dir> <where the .glb go> [gorges]      the Twin Walls instead of the rampart
//
// Needs, from npm: @gltf-transform/core and extensions 4.5, meshoptimizer 1.3.
import { MeshoptSimplifier } from 'meshoptimizer';
import { openSync, readSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const [, , mode, dir] = isMainThread ? process.argv : [0, 0, workerData.mode, workerData.dir];
const HANDS = 4, TURN = [0.04, 0.02];             // how much a normal that turns by one radian matters, beside a surface that strays as far as it may: near, from afar
/** For a computer and for a phone: how far the surface may stray, beside what the block asks for; near, then from afar */
const SIZES = { computer: [1, 2.6], phone: [3.2, 7.5] };
const FAR = { computer: [9, 60000], phone: [14, 26000] };       // the whole barrier in one piece, from the other side of the desert: metres, triangles at most
const STONES = [0.03, 0.12];                      // the blocks that have fallen, for one of a metre: near, from afar

const read = (fd, Kind, at, n) => { const v = new Kind(n); readSync(fd, new Uint8Array(v.buffer), 0, v.byteLength, at); return v; };
const block = (fd, b) => ({ position: read(fd, Float32Array, b.position, 3 * b.points), normal: read(fd, Float32Array, b.normal, 3 * b.points), bed: read(fd, Float32Array, b.bed, b.points), index: read(fd, Uint32Array, b.index, 3 * b.triangles), still: b.still === undefined ? null : read(fd, Uint8Array, b.still, b.points) });
function lighten(p, stray, level) {
  const t = TURN[level] * stray;
  return MeshoptSimplifier.simplifyWithAttributes(p.index, p.position, 3, p.normal, 3, [t, t, t], p.still, 0, stray, ['ErrorAbsolute', 'Prune'])[0];
}

if (!isMainThread) {
  await MeshoptSimplifier.ready;
  const { blocks } = JSON.parse(readFileSync(join(dir, 'rock.json'))), fd = openSync(join(dir, 'rock.bin'));
  for (let k = workerData.from; k < blocks.length; k += HANDS) {
    const b = blocks[k], p = block(fd, b), out = {};
    for (const [size, by] of Object.entries(SIZES)) { const near = lighten(p, b.stray * by[0], 0); out[size] = [near, lighten({ ...p, index: near }, b.stray * by[1], 1)]; }
    parentPort.postMessage({ k, out });
  }
  process.exit(0);
}

if (mode === 'lighten') {
  await MeshoptSimplifier.ready;
  const told = JSON.parse(readFileSync(join(dir, 'rock.json'))), { blocks } = told, got = [], bytes = [], sum = {}, parts = [];
  await Promise.all(Array.from({ length: HANDS }, (_, from) => new Promise((done, fail) => new Worker(fileURLToPath(import.meta.url), { workerData: { mode, dir, from } }).on('message', (m) => { got[m.k] = m.out; }).on('error', fail).on('exit', done))));
  let at = 0;
  const write = (v) => { bytes.push(Buffer.from(v.buffer, v.byteOffset, v.byteLength)); at += v.byteLength; return { at: at - v.byteLength, n: v.length }; };
  got.forEach((out, k) => parts.push(Object.fromEntries(Object.entries(out).map(([size, lists]) => [size, lists.map((l, i) => { const key = `${size} ${i} ${blocks[k].part}`; sum[key] = (sum[key] ?? 0) + l.length / 3; return write(l); })]))));
  // from very far: every block, joined where they touch
  const fd = openSync(join(dir, 'rock.bin')), whole = { position: [], normal: [], from: [], index: [] }, seen = new Map();
  got.forEach((out, k) => {
    const p = block(fd, blocks[k]), to = new Map();
    for (const i of out.computer[1]) {
      let j = to.get(i);
      if (j === undefined) {
        const key = `${p.position[3 * i].toFixed(1)} ${p.position[3 * i + 1].toFixed(1)} ${p.position[3 * i + 2].toFixed(1)}`;
        j = seen.get(key);
        if (j === undefined) { j = whole.from.length / 2; seen.set(key, j); whole.from.push(k, i); for (const name of ['position', 'normal']) for (let e = 0; e < 3; e++) whole[name].push(p[name][3 * i + e]); }
        to.set(i, j);
      }
      whole.index.push(j);
    }
  });
  const w = { position: Float32Array.from(whole.position), normal: Float32Array.from(whole.normal), index: Uint32Array.from(whole.index) }, far = {};
  for (const [size, [stray, most]] of Object.entries(FAR)) {
    const t = 0.02 * stray, l = MeshoptSimplifier.simplifyWithAttributes(w.index, w.position, 3, w.normal, 3, [t, t, t], null, 3 * most, 4 * stray, ['ErrorAbsolute', 'Prune'])[0];
    sum[`${size} far`] = l.length / 3; far[size] = write(l);
  }
  const from = write(Uint32Array.from(whole.from));
  const stones = told.stones.map((b) => { const p = block(fd, b), near = lighten(p, STONES[0], 0); return [near, lighten({ ...p, index: near }, STONES[1], 0)].map((l, i) => { sum[`stones ${i}`] = (sum[`stones ${i}`] ?? 0) + l.length / 3; return write(l); }); });
  writeFileSync(join(dir, 'light.bin'), Buffer.concat(bytes));
  writeFileSync(join(dir, 'light.json'), JSON.stringify({ parts, far, from, stones }));
  console.log(sum);
}

// ---------------------------------------------------------------------------------------------------- the files of the browser
if (mode === 'pack') {
  const { NodeIO, Document } = await import('@gltf-transform/core');
  const { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization } = await import('@gltf-transform/extensions');
  const { MeshoptEncoder } = await import('meshoptimizer');
  await MeshoptEncoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  const load = (n) => JSON.parse(readFileSync(join(dir, n))), cut = (b, Kind, at, n) => new Kind(b.buffer.slice(b.byteOffset + at, b.byteOffset + at + n * Kind.BYTES_PER_ELEMENT));
  const told = load('rock.json'), { blocks } = told, light = load('light.json'), lit = load('lit.json'), fallen = load('fallen.json');
  const fd = openSync(join(dir, 'rock.bin')), lb = readFileSync(join(dir, 'light.bin')), gb = readFileSync(join(dir, 'lit.bin'));
  const glow = cut(gb, Float32Array, 0, 3 * lit.points), own = cut(gb, Uint32Array, 12 * lit.points, lit.points), lineOf = [];
  { let i = 0; for (const n of lit.blocks) { const m = new Map(); for (let k = 0; k < n; k++, i++) m.set(own[i], i); lineOf.push(m); } }
  // 64 steps of light are plenty; the beds lean by 35 thousandths and wave by three metres and a half at most: only the wave is written, on one byte
  const byte = (v) => Math.max(0, Math.min(252, 4 * Math.round(v * 63))), LEAN = 0.035, WAVE = 3.6, wave = (bed, x, z) => Math.max(0, Math.min(255, Math.round(((bed - z - LEAN * x) / WAVE + 1) * 127.5)));
  // where the beds bend (the Twin Walls), how far they are from level is written on two bytes
  const NAME = process.argv[5] ?? 'rampart', FINE = { pass: 32, front: 16, wings: 8, crack: 16, flanks: 8 };
  let bent = null;
  const LEVEL = 34, site = (a, i, up = 0) => [-a[3 * i], a[3 * i + 2] + up, a[3 * i + 1]];        // turned by half a turn: see export_rampart.py
  const kept = blocks.map((b) => block(fd, b));
  if (told.bent) { let lo = 1e9, hi = -1e9; for (const p of kept) for (let i = 0; i < p.bed.length; i++) { const v = p.bed[i] - p.position[3 * i + 2]; lo = Math.min(lo, v); hi = Math.max(hi, v); } bent = [Math.floor(lo), Math.ceil(hi) - Math.floor(lo)]; }

  for (const size of ['computer', 'phone']) {
    const doc = new Document(), buffer = doc.createBuffer(), root = doc.createNode('Rampart');
    doc.createScene('Rampart').addChild(root);
    doc.createExtension(KHRMeshQuantization).setRequired(true);
    doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
    const put = (type, array, normalized = false) => doc.createAccessor().setType(type).setArray(array).setNormalized(normalized).setBuffer(buffer);
    const look = doc.createMaterial('Stone').setBaseColorFactor([0.4, 0.25, 0.15, 1]).setRoughnessFactor(0.9).setMetallicFactor(0);
    /** Points (`fine`: steps in a metre), and lists of triangles that share them -> one mesh for each list, under a node. */
    const add = (name, fine, P, N, rock, lists, bend) => {
      // each list in the order that packs best, then the points in the order in which they are called
      lists = lists.map((l) => { const c = Uint32Array.from(l), [to] = MeshoptEncoder.reorderMesh(c, true, true), back = new Uint32Array(to.length); to.forEach((j, i) => { if (j !== 0xffffffff) back[j] = i; }); return c.map((j) => back[j]); });
      const remap = new Uint32Array(P.length / 3).fill(0xffffffff); let count = 0; for (const l of lists) for (const i of l) if (remap[i] === 0xffffffff) remap[i] = count++;
      if (!count) return;
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (let i = 0; i < P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], P[i]); hi[i % 3] = Math.max(hi[i % 3], P[i]); }
      const wide = Math.max(...hi.map((v, k) => v - lo[k])) / 2 + 1, step = Math.min(fine, 2 ** Math.floor(Math.log2(32767 / wide))), mid = lo.map((v, k) => Math.round((v + hi[k]) / 2 * Math.min(step, 8)) / Math.min(step, 8));
      const p = new Int16Array(3 * count), n = new Int8Array(3 * count), x = new Uint8Array(4 * count), e = new Uint16Array(count);
      for (let i = 0; i < P.length / 3; i++) { const j = remap[i]; if (j === 0xffffffff) continue; for (let k = 0; k < 3; k++) { p[3 * j + k] = Math.round((P[3 * i + k] - mid[k]) * step); n[3 * j + k] = Math.round(N[3 * i + k] * 127); } for (let k = 0; k < 4; k++) x[4 * j + k] = rock[4 * i + k]; if (bend) e[j] = bend[i]; }
      const at = { POSITION: put('VEC3', p), NORMAL: put('VEC3', n, true), _ROCK: put('VEC4', x, true), ...(bend && { _BEND: put('SCALAR', e, true) }) }, node = doc.createNode(name).setTranslation(mid).setScale([1 / step, 1 / step, 1 / step]);
      lists.forEach((l, q) => {
        if (!l.length) return;
        const prim = doc.createPrimitive().setMaterial(look).setIndices(put('SCALAR', count < 65535 ? Uint16Array.from(l, (i) => remap[i]) : Uint32Array.from(l, (i) => remap[i])));
        for (const [k, a] of Object.entries(at)) prim.setAttribute(k, a);
        node.addChild(doc.createNode(`${name}_${q}`).setMesh(doc.createMesh(`${name}_${q}`).addPrimitive(prim)));
      });
      root.addChild(node);
    };
    const heap = (get, lists) => {
      const to = new Map(), P = [], N = [], rock = [], bend = bent && [];
      const out = lists.map((l) => Uint32Array.from(l, (i) => { let j = to.get(i); if (j === undefined) { j = to.size; to.set(i, j); const { p, i: a, line } = get(i), s = site(p.position, a, LEVEL); P.push(...(p.still[a] ? s.map((v) => Math.round(8 * v) / 8) : s));      // where two blocks meet, the same place for both, whatever their steps
         if (bent) bend.push(Math.round(((p.bed[a] - p.position[3 * a + 2] - bent[0]) / bent[1]) * 65535));
         N.push(...site(p.normal, a)); rock.push(wave(p.bed[a], p.position[3 * a], p.position[3 * a + 2]), byte(glow[3 * line]), byte(glow[3 * line + 1]), Math.max(0, Math.min(255, Math.round((glow[3 * line + 2] + 5) * 8)))); } return j; }));
      return [P, N, rock, out, bend];
    };
    const total = [0, 0, 0], list = (l) => cut(lb, Uint32Array, l.at, l.n);
    light.parts.forEach((q, k) => { const lists = q[size].map(list); lists.forEach((l, i) => { total[i] += l.length / 3; }); add(`rock_${blocks[k].part}_${k}`, FINE[blocks[k].part], ...heap((i) => ({ p: kept[k], i, line: lineOf[k].get(i) }), lists)); });
    { const from = list(light.from), l = list(light.far[size]); total[2] = l.length / 3; add('far', 2, ...heap((i) => ({ p: kept[from[2 * i]], i: from[2 * i + 1], line: lineOf[from[2 * i]].get(from[2 * i + 1]) }), [l])); }
    // the blocks that have fallen: six stones, and the places of each: x, y, z, size, turned (a quaternion), height in the bedding, sky and sand it sees, metres from the sand to its middle
    const places = told.stones.map(() => []);
    fallen.kind.forEach((kind, i) => {
      const [x, y, z] = fallen.at[i], [a, b] = fallen.lean[i], c = fallen.turn[i] + Math.PI, r = [[a, [1, 0, 0]], [b, [0, 0, -1]], [c, [0, 1, 0]]];       // about x, then y, then z of Blender, in the axes of the game
      let q = [0, 0, 0, 1];
      for (const [t, [u, v, w]] of r) { const s = Math.sin(t / 2), k = Math.cos(t / 2), [x1, y1, z1, w1] = [u * s, v * s, w * s, k], [x2, y2, z2, w2] = q; q = [w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2, w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2, w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2, w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2]; }
      places[kind].push([-x, z + LEVEL, y, fallen.size[i], ...q, [96, 222, 490][fallen.tint[i]], ...lit.fallen[i], fallen.high[i]].map((v, k) => +v.toFixed(k > 3 ? 3 : 2)));
    });
    told.stones.forEach((b, k) => { const p = block(fd, b), lists = light.stones[k].map(list), P = [], N = [], rock = []; for (let i = 0; i < b.points; i++) { P.push(p.position[3 * i], p.position[3 * i + 2], -p.position[3 * i + 1]); N.push(p.normal[3 * i], p.normal[3 * i + 2], -p.normal[3 * i + 1]); rock.push(wave(p.bed[i], p.position[3 * i], p.position[3 * i + 2]), 252, 0, 0); } add(`stone_${k}`, 2048, P, N, rock, lists); });
    root.setExtras({ level: LEVEL, lean: LEAN, wave: WAVE, ...(bent && { bent }), stones: told.scale, places });
    const file = join(process.argv[4], size === 'computer' ? `${NAME}.glb` : `${NAME}_light.glb`);
    writeFileSync(file, await io.writeBinary(doc));
    console.log(file, (readFileSync(file).length / 1e6).toFixed(1), 'MB', total.map(Math.round));
  }
}
