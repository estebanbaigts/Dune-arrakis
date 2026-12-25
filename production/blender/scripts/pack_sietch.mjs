// The sietch as the browser gets it.
//   python export_sietch.py rock <dir>
//   python export_sietch.py ground, then things <dir>
//   node pack_sietch.mjs lighten <dir>       fewer triangles: light.bin, light.json (points of rock.bin that are kept, and their triangles)
//   python export_sietch.py light <dir>
//   node pack_sietch.mjs pack <dir> <where the .glb go>
//
// Needs, from npm: @gltf-transform/core and extensions 4.5, meshoptimizer 1.3.
import { MeshoptSimplifier } from 'meshoptimizer';
import { openSync, readSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const [, , mode, dir] = isMainThread ? process.argv : [0, 0, workerData.mode, workerData.dir];
const HANDS = 3, TURN = [0.45, 0.16, 0.10];       // how much a normal that turns by one radian matters, beside a surface that strays as far as it may: near, from afar, from very far
/** For a computer and for a phone: how far the surface may stray, beside what the block asks for; near, then from afar */
const SIZES = { computer: [1, 4], phone: [2.6, 8] };
/** The hall is seen from close by, alone, in the light of its lamps, which shows every facet: finer there. How far it may stray, how much a normal matters */
const FINER = { hall: { computer: [0.6, 3], phone: [0.6, 2] } };
/** Everything else: how far its surface may stray, metres, and how much a facet that turns matters */
const THINGS = { door: [0.012, 5], lamp: [0.003, 3], small_door: [0.012, 3], globe: [0.004, 0.5], Boulder: [0.035, 2], Dew: [0.012, 0.1], Cloth: [0.02, 2], catchers: [0.05, 2], Stairs: [0.01, 0], Pool: [0.01, 0], other: [0.018, 3] };
const FAR = { computer: 0.9, phone: 1.8 };       // metres: the whole rock in one piece, seen from the other side of the desert

function block(fd, b) {
  const read = (Kind, at, n) => { const v = new Kind(n); readSync(fd, new Uint8Array(v.buffer), 0, v.byteLength, at); return v; };
  return { position: read(Float32Array, b.position, 3 * b.points), normal: read(Float32Array, b.normal, 3 * b.points), extra: read(Float32Array, b.extra, 4 * b.points), index: read(Uint32Array, b.index, 3 * b.triangles) };
}

/** One object that is not the rock: its triangles, for each size. scale: metres in one of its units. */
function thing(fd, name, m, scale, by) {
  const read = (Kind, at, n) => { const v = new Kind(n); readSync(fd, new Uint8Array(v.buffer), 0, v.byteLength, at); return v; };
  const position = read(Float32Array, m.position, 3 * m.points), normal = read(Float32Array, m.normal, 3 * m.points), marks = read(Float32Array, m.marks, 3 * m.points), slot = read(Uint32Array, m.slot, m.points), index = read(Uint32Array, m.index, 3 * m.triangles);
  const [stray, turn] = THINGS[Object.keys(THINGS).find((k) => name.startsWith(k)) ?? 'other'], error = stray * by / scale, t = turn * error, extra = new Float32Array(m.points * 5);
  for (let i = 0; i < m.points; i++) extra.set([normal[3 * i], normal[3 * i + 1], normal[3 * i + 2], marks[3 * i + 1], Math.exp(-marks[3 * i] * scale / 0.045)], 5 * i);
  const out = [];
  for (let s = 0; s < m.materials.length; s++) {                 // one material after the other: the border between two of them stays
    const l = []; for (let k = 0; k < index.length; k += 3) if (slot[index[k]] === s) l.push(index[k], index[k + 1], index[k + 2]);
    if (l.length) for (const i of MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(l), position, 3, extra, 5, [t, t, t, 0.5 * t, 0.6 * t], null, 0, error, ['ErrorAbsolute', 'Prune', 'Sparse'])[0]) out.push(i);
  }
  return Uint32Array.from(out);
}

function lighten(p, stray, level, care = 1) {
  const n = p.position.length / 3, S = 6, extra = new Float32Array(n * S);
  for (let i = 0; i < n; i++) extra.set([p.normal[3 * i], p.normal[3 * i + 1], p.normal[3 * i + 2], p.extra[4 * i + 1], p.extra[4 * i + 2], p.extra[4 * i + 3]], i * S);
  const t = TURN[level] * stray * care;
  return MeshoptSimplifier.simplifyWithAttributes(p.index, p.position, 3, extra, S, [t, t, t, 0.8 * t, 1.4 * t, 0.8 * t], null, 0, stray, ['ErrorAbsolute', 'Prune', ...(level < 2 ? ['LockBorder'] : [])])[0];
}

if (!isMainThread) {
  await MeshoptSimplifier.ready;
  const { blocks } = JSON.parse(readFileSync(join(dir, 'rock.json'))), fd = openSync(join(dir, 'rock.bin'));
  for (let k = workerData.from; k < blocks.length; k += HANDS) {
    const b = blocks[k], p = block(fd, b), out = {};
    for (const [size, by] of Object.entries(SIZES)) {
      const [k, care] = FINER[b.part]?.[size] ?? [1, 1], near = lighten(p, b.stray * by[0] * k, 0, care);
      out[size] = [near, lighten({ ...p, index: near }, b.stray * by[1], 1)];
    }
    parentPort.postMessage({ k, out });
  }
  process.exit(0);
}

if (mode === 'lighten') {
  await MeshoptSimplifier.ready;
  const { blocks } = JSON.parse(readFileSync(join(dir, 'rock.json'))), got = [];
  await Promise.all(Array.from({ length: HANDS }, (_, from) => new Promise((done, fail) => new Worker(fileURLToPath(import.meta.url), { workerData: { mode, dir, from } }).on('message', (m) => { got[m.k] = m.out; }).on('error', fail).on('exit', done))));
  const parts = [], bytes = [];
  let at = 0;
  const write = (v) => { bytes.push(Buffer.from(v.buffer, v.byteOffset, v.byteLength)); at += v.byteLength; return at - v.byteLength; };
  const sum = {};
  got.forEach((out, k) => {
    const o = {};
    for (const [size, lists] of Object.entries(out)) o[size] = lists.map((l, i) => { const key = `${size} ${i} ${blocks[k].part}`; sum[key] = (sum[key] ?? 0) + l.length / 3; return { at: write(l), n: l.length }; });
    parts.push(o);
  });
  // from very far: every block but the hall, joined where they touch
  const fd = openSync(join(dir, 'rock.bin')), far = {};
  const whole = { position: [], normal: [], extra: [], index: [], from: [] }, seen = new Map();
  got.forEach((out, k) => {
    if (blocks[k].part === 'hall') return;
    const p = block(fd, blocks[k]), to = new Map();
    for (const i of out.computer[1]) {
      let j = to.get(i);
      if (j === undefined) {
        const key = `${p.position[3 * i].toFixed(3)} ${p.position[3 * i + 1].toFixed(3)} ${p.position[3 * i + 2].toFixed(3)}`;
        j = seen.get(key);
        if (j === undefined) {
          j = whole.from.length / 2;
          seen.set(key, j);
          whole.from.push(k, i);
          for (const [name, n] of [['position', 3], ['normal', 3], ['extra', 4]]) for (let e = 0; e < n; e++) whole[name].push(p[name][n * i + e]);
        }
        to.set(i, j);
      }
      whole.index.push(j);
    }
  });
  const w = { position: Float32Array.from(whole.position), normal: Float32Array.from(whole.normal), extra: Float32Array.from(whole.extra), index: Uint32Array.from(whole.index) };
  for (const [size, stray] of Object.entries(FAR)) { const l = lighten(w, stray, 2); sum[`${size} far`] = l.length / 3; far[size] = { at: write(l), n: l.length }; }
  const all = JSON.parse(readFileSync(join(dir, 'things.json'))), td = openSync(join(dir, 'things.bin')), things = {};
  for (const [name, m] of Object.entries(all.meshes)) {
    const q = all.objects.find((o) => o.mesh === name).matrix, scale = Math.hypot(q[0][0], q[1][0], q[2][0]);
    things[name] = Object.fromEntries(Object.entries({ computer: 1, phone: 3 }).map(([size, by]) => { const l = thing(td, name, m, scale, by); sum[`${size} ${name}`] = l.length / 3; return [size, { at: write(l), n: l.length }]; }));
  }
  const from = { at: write(Uint32Array.from(whole.from)), n: whole.from.length };
  writeFileSync(join(dir, 'light.bin'), Buffer.concat(bytes));
  writeFileSync(join(dir, 'light.json'), JSON.stringify({ parts, far, from, things }));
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
  const { blocks } = load('rock.json'), light = load('light.json'), lit = load('lit.json'), all = load('things.json'), ground = load('ground.json');
  const fd = openSync(join(dir, 'rock.bin')), lb = readFileSync(join(dir, 'light.bin')), tb = readFileSync(join(dir, 'things.bin')), gb = readFileSync(join(dir, 'lit.bin'));
  const rows = lit.rock + lit.things, glow = cut(gb, Float32Array, 0, 4 * rows), back = cut(gb, Uint32Array, 16 * rows, 2 * lit.rock), own = cut(gb, Int32Array, 16 * rows + 8 * lit.rock, lit.things);
  const lineOf = blocks.map(() => new Map());                    // block -> its point -> its light
  for (let i = 0; i < lit.rock; i++) lineOf[back[2 * i]].set(back[2 * i + 1], i);
  const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255))), root_ = (v, most) => byte(Math.sqrt(Math.max(v, 0) / most));
  const MOST = { sun: 1, lamp: 240 }, STEP = 256;               // the brightest that is written; positions: 256ths of a metre
  const site = (a, i, s = 1) => [a[3 * i] * s, a[3 * i + 2] * s, -a[3 * i + 1] * s];
  const shine = (i) => [glow[4 * i], glow[4 * i + 1], glow[4 * i + 2], glow[4 * i + 3]].map((v) => (Number.isFinite(v) ? v : 0));

  for (const size of ['computer', 'phone']) {
    const doc = new Document(), buffer = doc.createBuffer(), scene = doc.createScene('Sietch'), root = doc.createNode('Sietch');
    scene.addChild(root);
    doc.createExtension(KHRMeshQuantization).setRequired(true);
    doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
    const put = (type, array, normalized = false) => doc.createAccessor().setType(type).setArray(array).setNormalized(normalized).setBuffer(buffer);
    const looks = Object.fromEntries([['Stone', [0.4, 0.25, 0.15]], ['Metal', [0.1, 0.08, 0.06]], ['Cloth', [0.3, 0.1, 0.04]], ['Water', [0.01, 0.02, 0.02]]].map(([n, c]) => [n, doc.createMaterial(n).setBaseColorFactor([...c, 1]).setRoughnessFactor(n === 'Water' ? 0.05 : 0.9).setMetallicFactor(n === 'Metal' ? 1 : 0)]));
    /** Points in floats and bytes, and lists of triangles that share them -> one mesh for each list, under a node. */
    const add = (name, look, P, N, extras, lists, parent = root, step = STEP) => {
      const whole = new Uint32Array(lists.reduce((c, l) => c + l.length, 0)); let from = 0; for (const l of lists) { whole.set(l, from); from += l.length; }
      const [remap, count] = MeshoptEncoder.reorderMesh(whole, true, true);
      const mid = [0, 1, 2].map((k) => { let a = 1e9, b = -1e9; for (let i = k; i < P.length; i += 3) { a = Math.min(a, P[i]); b = Math.max(b, P[i]); } return Math.round((a + b) / 2 * step); });
      const p = new Int16Array(4 * count), n = new Int8Array(4 * count), x = Object.fromEntries(Object.keys(extras).map((k) => [k, new Uint8Array(4 * count)]));
      for (let i = 0; i < P.length / 3; i++) { const j = remap[i]; if (j === 0xffffffff) continue; for (let k = 0; k < 3; k++) { const v = Math.round(P[3 * i + k] * step) - mid[k]; if (Math.abs(v) > 32767) throw new Error(`${name} is too large`); p[4 * j + k] = v; n[4 * j + k] = Math.round(N[3 * i + k] * 127); } for (const k in x) for (let e = 0; e < 4; e++) x[k][4 * j + e] = extras[k][4 * i + e]; }
      const three = (a, Kind) => { const o = new Kind(3 * count); for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) o[3 * i + k] = a[4 * i + k]; return o; };
      const at = { POSITION: put('VEC3', three(p, Int16Array)), NORMAL: put('VEC3', three(n, Int8Array), true), ...Object.fromEntries(Object.entries(x).map(([k, v]) => [k, put('VEC4', v, true)])) };
      const node = doc.createNode(name).setTranslation(mid.map((v) => v / step)).setScale([1 / step, 1 / step, 1 / step]);
      lists.forEach((l, q) => {
        if (!l.length) return;
        const prim = doc.createPrimitive().setMaterial(looks[look]).setIndices(put('SCALAR', count < 65535 ? Uint16Array.from(l, (i) => remap[i]) : Uint32Array.from(l, (i) => remap[i])));
        for (const [k, a] of Object.entries(at)) prim.setAttribute(k, a);
        node.addChild(doc.createNode(`${name}_${q}`).setMesh(doc.createMesh(`${name}_${q}`).addPrimitive(prim)));
      });
      parent.addChild(node);
      return node;
    };
    const total = { rock: [0, 0], far: 0, metal: 0 };

    // the rock, one node for each block, with its two sizes
    const heap = (get, lists) => {                                // points used by the lists, in one row
      const to = new Map(), P = [], N = [], rock = [], shade = [];
      const out = lists.map((l) => Uint32Array.from(l, (i) => { let j = to.get(i); if (j === undefined) { j = to.size; to.set(i, j); const { p, i: a, line } = get(i), [sky, sun, lamp] = shine(line), bed = Math.round((p.extra[4 * a] + 40) * 200); P.push(...site(p.position, a)); N.push(...site(p.normal, a)); rock.push(bed >> 8, bed & 255, byte(p.extra[4 * a + 1]), root_(lamp, MOST.lamp)); shade.push(byte(p.extra[4 * a + 2]), byte(p.extra[4 * a + 3]), byte(sky), root_(sun, MOST.sun)); } return j; }));
      return [P, N, { _ROCK: rock, _SHADE: shade }, out];
    };
    const kept = blocks.map((b) => block(fd, b));
    light.parts.forEach((q, k) => {
      const lists = q[size].map((l) => cut(lb, Uint32Array, l.at, l.n));
      lists.forEach((l, i) => { total.rock[i] += l.length / 3; });
      add(`rock_${blocks[k].part}_${k}`, 'Stone', ...heap((i) => ({ p: kept[k], i, line: lineOf[k].get(i) }), lists));
    });
    { const from = cut(lb, Uint32Array, light.from.at, light.from.n), l = cut(lb, Uint32Array, light.far[size].at, light.far[size].n); total.far = l.length / 3;
      add('far', 'Stone', ...heap((i) => ({ p: kept[from[2 * i]], i: from[2 * i + 1], line: lineOf[from[2 * i]].get(from[2 * i + 1]) }), [l]), root, 64); }

    // metal, cloth, stairs, water: what stands still is joined, in the open and in the hall
    const KIT = ['Shell', 'Armour', 'Dark', 'Frame', 'Bronze', 'Cast', 'Steel', 'Chrome', 'Shoes', 'Cloth_Rust', 'Cloth_Ochre', 'Cloth_Night'], groups = {}, many = {}, doors = {};
    const who = new Map(lit.who.map(([n, at, count]) => [n, [at, count]]));
    for (const o of all.objects) {
      const m = all.meshes[o.mesh], W = o.matrix, [first, count] = who.get(o.name), base = lit.rock + first;
      if (/^(Boulder|globe|lamp)/.test(o.mesh)) (many[o.mesh] ??= []).push([...W[0], ...W[1], ...W[2]].map((v) => +v.toFixed(4)).concat(shine(base).slice(0, 3).map((v) => +v.toFixed(4))));
      if (/^(Boulder|globe|Dew|lamp)/.test(o.mesh) && groups[o.mesh]) continue;
      const alone = /^(Boulder|globe|Dew|lamp)/.test(o.mesh), moves = /^door_(L|R|ram)/.test(o.mesh), position = cut(tb, Float32Array, m.position, 3 * m.points), normal = cut(tb, Float32Array, m.normal, 3 * m.points), marks = cut(tb, Float32Array, m.marks, 3 * m.points), slot = cut(tb, Uint32Array, m.slot, m.points), bed = cut(tb, Float32Array, m.bed, m.points);
      const l = light.things[o.mesh][size], index = cut(lb, Uint32Array, l.at, l.n), scale = Math.hypot(W[0][0], W[1][0], W[2][0]), stone = /^(Stairs|Boulder)/.test(o.mesh);
      const name = alone || moves ? o.mesh : o.mesh === 'Stairs' ? 'stairs' : o.mesh === 'Pool' ? 'pool' : o.mesh.startsWith('Cloth') ? 'cloths' : W[1][3] > 61 || /^(harp|tanks)$/.test(o.mesh) ? 'metal_hall' : /^(catchers|shelf)$/.test(o.mesh) ? 'metal_high' : 'metal';
      const g = (groups[name] ??= { P: [], N: [], a: [], b: [], index: [], look: stone ? 'Stone' : o.mesh === 'Pool' ? 'Water' : o.mesh.startsWith('Cloth') ? 'Cloth' : 'Metal' });
      const lines = new Map(); if (!alone) for (let i = 0; i < count; i++) lines.set(own[first + i], base + i);
      const to = new Map(), turn = alone || moves ? [[scale, 0, 0, 0], [0, scale, 0, 0], [0, 0, scale, 0]] : W;
      let low = 1e9, high = -1e9; for (let i = 2; i < position.length; i += 3) { low = Math.min(low, position[i]); high = Math.max(high, position[i]); }
      for (const i of index) {
        let j = to.get(i);
        if (j === undefined) {
          j = g.P.length / 3; to.set(i, j);
          const p = [0, 1, 2].map((r) => turn[r][0] * position[3 * i] + turn[r][1] * position[3 * i + 1] + turn[r][2] * position[3 * i + 2] + turn[r][3]), n = [0, 1, 2].map((r) => (turn[r][0] * normal[3 * i] + turn[r][1] * normal[3 * i + 1] + turn[r][2] * normal[3 * i + 2])), q = Math.hypot(...n) || 1;
          g.P.push(...site(p, 0)); g.N.push(...site(n.map((v) => v / q), 0));
          const [sky, sun, lamp, direct] = lines.has(i) ? shine(lines.get(i)) : [1, 0, 0, 1];
          if (stone) { const b = Math.round((bed[i] % 100 + 40) * 200), e = /Stairs/.test(o.mesh) ? 255 : 0; g.a.push(b >> 8, b & 255, e, root_(lamp, MOST.lamp)); g.b.push(0, e ? 70 : 50, byte(sky), root_(sun, MOST.sun)); }
          else { g.a.push(Math.max(0, KIT.indexOf(m.materials[slot[i]].replace(/^(Harvester|MAT)_/, ''))), byte(marks[3 * i + 1]), byte(o.mesh.startsWith('Cloth') ? (high - position[3 * i + 2]) / (high - low) : Math.exp(-marks[3 * i] * scale / 0.045)), byte(direct)); g.b.push(byte(sky), root_(sun, MOST.sun), root_(lamp, MOST.lamp), 0); }
        }
        g.index.push(j);
      }
    }
    for (const [name, g] of Object.entries(groups)) if (g.index.length && !name.startsWith('globe') && !name.startsWith('Dew')) { total.metal += g.index.length / 3; add(name, g.look, g.P, g.N, g.look === 'Stone' ? { _ROCK: g.a, _SHADE: g.b } : { _THING: g.a, _SHADE: g.b }, [g.index], root, { metal: 256, pool: 256, cloths: 256, metal_high: 96, metal_hall: 384, stairs: 384 }[name] ?? 1024); }
    // each drop of the harp: its middle and its size
    { const m = all.meshes.Dew, p = cut(tb, Float32Array, m.position, 3 * m.points), index = cut(tb, Uint32Array, m.index, 3 * m.triangles), up = Int32Array.from({ length: m.points }, (_, i) => i), top = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
      for (let t = 0; t < index.length; t += 3) { up[top(index[t])] = top(index[t + 1]); up[top(index[t + 1])] = top(index[t + 2]); }
      const drops = new Map(); for (let i = 0; i < m.points; i++) { const d = drops.get(top(i)) ?? drops.set(top(i), [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]).get(top(i)); for (let k = 0; k < 3; k++) { d[k] = Math.min(d[k], p[3 * i + k]); d[k + 3] = Math.max(d[k + 3], p[3 * i + k]); } }
      many.dew = [...drops.values()].map((d) => [(d[0] + d[3]) / 2, (d[2] + d[5]) / 2, -(d[1] + d[4]) / 2, (d[5] - d[2]) / 2].map((v) => +v.toFixed(3))); }
    for (const [n, [[x, y, z], turned]] of Object.entries(all.doors)) doors[n] = { at: [x, z, -y], turn: turned };
    root.setExtras({ place: [ground.place[0], ground.place[1]], level: ground.level, turn: ground.turn, most: MOST, lamps: all.globes.map(([x, y, z, w]) => [x, y, z, w]), kit: KIT, many, doors, blocks: blocks.map((b, k) => ({ name: `rock_${b.part}_${k}`, part: b.part })) });
    const file = join(process.argv[4], size === 'computer' ? 'sietch.glb' : 'sietch_light.glb');
    writeFileSync(file, await io.writeBinary(doc));
    console.log(file, (readFileSync(file).length / 1e6).toFixed(1), 'MB', JSON.stringify(total), Object.fromEntries(Object.entries(groups).map(([k, g]) => [k, g.index.length / 3])), 'drops', many.dew.length);
  }
}
