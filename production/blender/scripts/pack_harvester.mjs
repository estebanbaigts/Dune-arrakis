// The spice harvester as the browser gets it.
//   node production/blender/scripts/pack_harvester.mjs <dir written by export_harvester.py> [where the .glb go]
//
//   harvester.glb         for computers
//   harvester_light.glb   for phones, and for computers when it is far away
//
// Needs, from npm: @gltf-transform/core and extensions 4.5, meshoptimizer 1.3.
// Standard glTF: one skinned mesh for the whole machine, one for its painted marks, one for its panes, and one shoe and one cutter repeated along
// the belts and chains. No picture: what each sheet is made of, how worn it is and how much sky it sees is written on its points, for a shader to
// draw as in Blender. What the machine needs to move is in the extras of its root (see exports/harvester/harvester.js).
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshGPUInstancing, EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const src = process.argv[2] ?? workerData?.src, dst = process.argv[3] ?? src;

/** How far the surface may stray, metres, and how much a facet that turns by one radian matters beside that: what stands near the ground, where
 *  people walk; the rest; the wheels, half hidden behind their skirts; the dark hearts behind the plates; the marks; one shoe, one cutter. */
const COMPUTER = { low: [0.035, 7], high: [0.060, 7], wheel: [0.060, 1], heart: [0.15, 0.1], mark: [0.015, 2], shoe: [0.060, 0.7], cutter: [0.050, 1] };
const PHONE = { low: [0.16, 1], high: [0.20, 1], wheel: [0.25, 0.7], heart: [0.25, 0.05], mark: [0.05, 1], shoe: [0.20, 0.5], cutter: [0.15, 0.7] };
const LOW = /^(track|mandible|crown|funnel|leg_\w+_(foot|shin|lamp)|snout)/;
const EDGE = 1.75;                               // metres: further than this from the border of a sheet, nothing changes
const SIGHT = 2;                                 // largest number written for the side a point is open on
const GLOW = 40;                                 // brightest light written for the lamps of the machine
const BACK = 0.35, TILT = 0.5;                   // the most light of the sun that comes back to a point; the most it changes when the sun moves
const worn = (edge) => Math.exp(-edge / 0.045), soiled = (edge) => Math.min(edge / 0.25, 1);

const meta = JSON.parse(readFileSync(join(src, 'harvester.json')));
const bin = readFileSync(join(src, 'harvester.bin'));
const read = (Kind, at, n) => new Kind(bin.buffer.slice(bin.byteOffset + at, bin.byteOffset + at + n * Kind.BYTES_PER_ELEMENT));
const SOLID = 0, MARK = 1, PANE = 2, sort = meta.materials.map((m) => (m.startsWith('mark_') ? MARK : m === 'glass' ? PANE : SOLID));

function load(p) {
  const of = (key, n = 1) => read(Float32Array, p.at[key], p.points * n);
  return { ...p, position: of('position', 3), normal: of('normal', 3), uv: of('uv', 2), tone: of('tone'), edge: of('edge'), heat: of('heat'), slot: read(Uint8Array, p.at.slot, p.points), index: read(Uint32Array, p.at.index, 3 * p.triangles) };
}

/** A lighter version of some triangles: it uses points of the first one. own: the light of its lamps, and of the sun, that it sends back there. */
function lighten(p, index, open, nook, [error, turn], own) {
  const S = 10, extra = new Float32Array(p.points * S);
  for (let i = 0; i < p.points; i++) extra.set([p.normal[3 * i], p.normal[3 * i + 1], p.normal[3 * i + 2], open[i], p.heat[i], worn(p.edge[i]), soiled(p.edge[i]), nook[i], own?.[2 * i] ?? 0, own?.[2 * i + 1] ?? 0], i * S);
  const t = turn * error;
  return MeshoptSimplifier.simplifyWithAttributes(index, p.position, 3, extra, S, [t, t, t, 0.7 * t, 0.5 * t, 2 * t, t, 0.4 * t, t, t], null, 0, error, ['ErrorAbsolute', 'Prune', 'Sparse'])[0];
}

if (!isMainThread) {
  await MeshoptSimplifier.ready;
  const { from, step, sizes } = workerData;
  for (let k = from; k < meta.pieces.length; k += step) {
    const p = load(meta.pieces[k]), lists = [[], [], []], open = new Float32Array(p.points), nook = new Float32Array(p.points), n = p.name;
    for (let t = 0; t < p.index.length; t += 3) lists[sort[p.slot[p.index[t]]]].push(p.index[t], p.index[t + 1], p.index[t + 2]);
    for (const c of p.copies) for (const [list, at] of [[open, c.open], [nook, c.nook]]) read(Float32Array, at, p.points).forEach((v, i) => { list[i] += v / p.copies.length; });
    const own = new Float32Array(2 * p.points);
    for (const c of p.copies) { const l = read(Float32Array, c.light, 3 * p.points), s = read(Float32Array, c.sun, 5 * p.points); for (let i = 0; i < p.points; i++) { own[2 * i] += Math.sqrt(Math.min(l[3 * i + 2] / GLOW, 1)) / p.copies.length; own[2 * i + 1] += Math.sqrt(Math.min((s[5 * i] + s[5 * i + 1]) / 2 / BACK, 1)) / p.copies.length; } }
    const size = [n.startsWith('wheel') ? sizes.wheel : n.startsWith('heart') ? sizes.heart : LOW.test(n) ? sizes.low : sizes.high, sizes.mark, sizes.mark];
    parentPort.postMessage({ k, lists: lists.map((l, i) => (l.length ? lighten(p, Uint32Array.from(l), open, nook, size[i], own) : null)) });
  }
  process.exit(0);
}

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const HANDS = 3;
const all = (sizes) => Promise.all(Array.from({ length: HANDS }, (_, from) => new Promise((done, fail) => {
  const got = [];
  new Worker(fileURLToPath(import.meta.url), { workerData: { src, from, step: HANDS, sizes } }).on('message', (m) => got.push(m)).on('error', fail).on('exit', () => done(got));
}))).then((parts) => parts.flat().sort((a, b) => a.k - b.k));

const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255))), signed = (v, most) => Math.max(-most, Math.min(most, Math.round(v * most)));
const near = (edge) => byte(Math.sqrt(Math.min(edge / EDGE, 1)));          // finer beside the border, where the paint is rubbed off
const fine = (tone) => { const v = Math.max(0, Math.min(65535, Math.round(tone * 65535))); return [v >> 8, v & 255]; };   // a sheet draws its alloy, its paint and its grain from it: a byte would change some
const bones = meta.rig.bones, boneOf = (name) => bones.findIndex((b) => b.name === name);
const other = bones.map((b) => boneOf(b.name.replace(/_L$/, '_R')));
const U = meta.rig.unit, site = ([x, y, z]) => [x * U, z * U, -y * U];

/** Points and triangles gathered from every piece, on both sides. */
class Heap {
  constructor() { this.position = []; this.normal = []; this.uv = []; this.paint = []; this.sight = []; this.part = []; this.light = []; this.sun = []; this.joints = []; this.weights = []; this.index = []; this.points = 0; }
  add(p, index, copy, side) {
    const own = new Map(), open = read(Float32Array, copy.open, p.points), nook = read(Float32Array, copy.nook, p.points), sight = read(Float32Array, copy.sight, 4 * p.points), light = read(Float32Array, copy.light, 3 * p.points), sun = read(Float32Array, copy.sun, 5 * p.points), sand = read(Float32Array, copy.sand, 2 * p.points), here = side < 0 ? 1 : 0;
    const who = p.bend && read(Uint8Array, p.bend.bones, 4 * p.points), share = p.bend && read(Float32Array, p.bend.shares, 4 * p.points);
    const flip = (b) => (side < 0 ? other[b] : b);
    for (const i of index) if (!own.has(i)) {
      own.set(i, this.points + own.size);
      this.position.push(side * (p.position[3 * i] + copy.at[0]), p.position[3 * i + 1] + copy.at[1], p.position[3 * i + 2] + copy.at[2]);
      this.normal.push(side * p.normal[3 * i], p.normal[3 * i + 1], p.normal[3 * i + 2]);
      this.uv.push(p.uv[2 * i], p.uv[2 * i + 1]);
      this.paint.push(0, near(p.edge[i]), byte(p.heat[i]), byte(open[i]));
      for (let k = 0; k < 4; k++) this.sight.push(signed((k === 0 ? side : 1) * sight[4 * i + k] / SIGHT, 127));
      this.light.push(byte(light[3 * i]), byte(light[3 * i + 1]), byte(Math.sqrt(Math.min(light[3 * i + 2] / GLOW, 1))), byte(sand[2 * i + here]));
      this.sun.push(signed(2 * Math.sqrt(Math.max(0, Math.min(sun[5 * i + here] / BACK, 1))) - 1, 127), ...[side, 1, 1].map((m, k) => signed((m * sun[5 * i + 2 + k]) / TILT, 127)));
      this.part.push(p.slot[i], byte(nook[i]), ...fine(p.tone[i]));
      if (!p.bend) { this.joints.push(flip(copy.bone), 0, 0, 0); this.weights.push(255, 0, 0, 0); continue; }
      const w = [0, 1, 2, 3].map((k) => Math.round(255 * share[4 * i + k]));
      w[0] += 255 - w.reduce((s, v) => s + v, 0);
      for (let k = 0; k < 4; k++) { this.joints.push(w[k] ? flip(who[4 * i + k]) : 0); this.weights.push(w[k]); }
    }
    for (let t = 0; t < index.length; t += 3) this.index.push(own.get(index[t]), own.get(index[t + (side < 0 ? 2 : 1)]), own.get(index[t + (side < 0 ? 1 : 2)]));
    this.points += own.size;
  }
  /** In the order in which the triangles meet the points. */
  packed() {
    const index = Uint32Array.from(this.index), [remap, count] = MeshoptEncoder.reorderMesh(index, true, true);
    const put = (Kind, a, n) => { const out = new Kind(count * n); for (let i = 0; i < this.points; i++) if (remap[i] !== 0xffffffff) for (let k = 0; k < n; k++) out[remap[i] * n + k] = a[i * n + k]; return out; };
    return { count, index, position: put(Float32Array, this.position, 3), normal: put(Float32Array, this.normal, 3), uv: put(Float32Array, this.uv, 2), paint: put(Uint8Array, this.paint, 4), sight: put(Int8Array, this.sight, 4), part: put(Uint8Array, this.part, 4), light: put(Uint8Array, this.light, 4), sun: put(Int8Array, this.sun, 4), joints: put(Uint8Array, this.joints, 4), weights: put(Uint8Array, this.weights, 4) };
  }
}

const COLOURS = { glass: [0.3, 0.2, 0.1, 0, 0.05], paint: [0.13, 0.09, 0.055, 1, 0.42], mark_dark: [0.56, 0.475, 0.355, 0, 0.55], mark_rust: [0.255, 0.062, 0.024, 0, 0.55], tread: [0.3, 0.255, 0.205, 1, 0.46], titan: [0.47, 0.4, 0.33, 1, 0.34] };

async function deliver(file, sizes) {
  const cut = await all(sizes), gathered = [new Heap(), new Heap(), new Heap()];
  for (const { k, lists } of cut) {
    const p = load(meta.pieces[k]);
    for (const c of p.copies) for (const side of p.twin ? [1, -1] : [1]) {
      lists.forEach((l, i) => { if (l?.length) gathered[i].add(p, l, c, side); });
    }
  }
  const doc = new Document(), buffer = doc.createBuffer();
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  const put = (type, array, normalized = false) => doc.createAccessor().setType(type).setArray(array).setNormalized(normalized).setBuffer(buffer);
  const material = (name, [r, g, b, metal, rough]) => doc.createMaterial(name).setBaseColorFactor([r, g, b, 1]).setMetallicFactor(metal).setRoughnessFactor(rough);
  const scene = doc.createScene('Harvester'), root = doc.createNode('Harvester');
  scene.addChild(root);

  // positions: whole numbers in the box of the machine. A skinned mesh ignores where its node stands: the matrices of the skin put it back
  const heaps = [['Harvester_Body', 'paint'], ['Harvester_Marks', 'mark_dark'], ['Harvester_Glass', 'glass']].map(([name, look], i) => [name, gathered[i].packed(), look]);
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const [, h] of heaps) h.position.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); });
  const mid = lo.map((v, k) => (v + hi[k]) / 2), reach = Math.max(...lo.map((v, k) => (hi[k] - v) / 2));
  const uvs = [0, 1].map((k) => { let a = 1e9, b = -1e9; for (const [, h] of heaps) for (let i = k; i < h.uv.length; i += 2) { a = Math.min(a, h.uv[i]); b = Math.max(b, h.uv[i]); } return [a, b - a]; });
  const joints = bones.map((b) => doc.createNode(b.name).setTranslation(site(b.head)));
  joints.forEach((j) => root.addChild(j));
  const inverse = new Float32Array(16 * bones.length);
  bones.forEach((b, k) => { const [x, y, z] = site(b.head); inverse.set([reach, 0, 0, 0, 0, reach, 0, 0, 0, 0, reach, 0, mid[0] - x, mid[1] - y, mid[2] - z, 1], 16 * k); });
  const skin = doc.createSkin('Harvester').setSkeleton(root).setInverseBindMatrices(put('MAT4', inverse));
  joints.forEach((j) => skin.addJoint(j));
  const said = [];
  for (const [name, h, look] of heaps) {
    const prim = doc.createPrimitive().setMaterial(material(name, COLOURS[look])).setIndices(put('SCALAR', h.index))
      .setAttribute('POSITION', put('VEC3', Int16Array.from(h.position, (v, i) => Math.round(((v - mid[i % 3]) / reach) * 32767)), true))
      .setAttribute('NORMAL', put('VEC3', Int8Array.from(h.normal, (v) => signed(v, 127)), true))
      .setAttribute('TEXCOORD_0', put('VEC2', Uint16Array.from(h.uv, (v, i) => Math.round(((v - uvs[i % 2][0]) / uvs[i % 2][1]) * 65535)), true))
      .setAttribute('_PAINT', put('VEC4', h.paint, true)).setAttribute('_SIGHT', put('VEC4', h.sight, true)).setAttribute('_PART', put('VEC4', h.part)).setAttribute('_LIGHT', put('VEC4', h.light, true)).setAttribute('_SUN', put('VEC4', h.sun, true))
      .setAttribute('JOINTS_0', put('VEC4', h.joints)).setAttribute('WEIGHTS_0', put('VEC4', h.weights, true));
    root.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)).setSkin(skin));
    said.push(`${name} ${(h.index.length / 3000).toFixed(0)}k triangles, ${(h.count / 1000).toFixed(0)}k points`);
  }
  // what runs: one shoe and one cutter, and where all of them stand when the machine is still
  const many = doc.createExtension(EXTMeshGPUInstancing).setRequired(false);
  for (const [name, r] of Object.entries(meta.runs)) {
    const p = load({ ...r, copies: [] }), open = read(Float32Array, r.at.open, r.points), nook = read(Float32Array, r.at.nook, r.points), index = lighten(p, p.index, open, nook, sizes[name]);
    const [remap, count] = MeshoptEncoder.reorderMesh(index, true, true), back = [];
    remap.forEach((to, i) => { if (to !== 0xffffffff) back[to] = i; });
    const pick = (Kind, n, f) => { const out = new Kind(count * n); back.forEach((i, to) => out.set(f(i), to * n)); return out; };
    const prim = doc.createPrimitive().setMaterial(material(`Harvester_${name}`, COLOURS[name === 'shoe' ? 'tread' : 'titan'])).setIndices(put('SCALAR', index))
      .setAttribute('POSITION', put('VEC3', pick(Float32Array, 3, (i) => p.position.subarray(3 * i, 3 * i + 3)))).setAttribute('NORMAL', put('VEC3', pick(Int8Array, 3, (i) => [...p.normal.subarray(3 * i, 3 * i + 3)].map((v) => signed(v, 127))), true))
      .setAttribute('TEXCOORD_0', put('VEC2', pick(Uint16Array, 2, (i) => [0, 1].map((k) => Math.max(0, Math.min(65535, Math.round(((p.uv[2 * i + k] - uvs[k][0]) / uvs[k][1]) * 65535))))), true))
      .setAttribute('_PAINT', put('VEC4', pick(Uint8Array, 4, (i) => [0, near(p.edge[i]), byte(p.heat[i]), byte(open[i])]), true)).setAttribute('_PART', put('VEC4', pick(Uint8Array, 4, (i) => [p.slot[i], byte(nook[i]), ...fine(p.tone[i])])));
    const places = name === 'shoe' ? shoes() : cutters();
    const batch = many.createInstancedMesh().setAttribute('TRANSLATION', put('VEC3', Float32Array.from(places.flatMap((q) => q.at)))).setAttribute('ROTATION', put('VEC4', Float32Array.from(places.flatMap((q) => q.turn))));
    const node = doc.createNode(`Harvester_${name}s`).setMesh(doc.createMesh(`Harvester_${name}`).addPrimitive(prim)).setExtension('EXT_mesh_gpu_instancing', batch);
    root.addChild(node);
    said.push(`${name} ${index.length / 3} triangles x ${places.length}`);
  }
  // how much of the sky the machine hides from the sand under it and around it, as a sheet lying on the ground
  if (meta.shade) {
    const { size: [w, h], half: [a, b], at } = meta.shade, px = Buffer.alloc(w * h * 4), seen = read(Uint8Array, at, w * h);
    seen.forEach((v, i) => { px[4 * i + 3] = 255 - v; });
    const file = await sharp(px, { raw: { width: w, height: h, channels: 4 } }).png({ compressionLevel: 9 }).toBuffer();
    const look = doc.createMaterial('Harvester_shade').setBaseColorTexture(doc.createTexture('Harvester_shade').setImage(file).setMimeType('image/png')).setAlphaMode('BLEND').setRoughnessFactor(1).setMetallicFactor(0);
    look.getBaseColorTextureInfo().setWrapS(33071).setWrapT(33071);
    const sheet = doc.createPrimitive().setMaterial(look).setIndices(put('SCALAR', Uint16Array.from([0, 1, 2, 2, 1, 3]))).setAttribute('POSITION', put('VEC3', Float32Array.from([-a, 0, -b, -a, 0, b, a, 0, -b, a, 0, b])))
      .setAttribute('NORMAL', put('VEC3', Float32Array.from([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]))).setAttribute('TEXCOORD_0', put('VEC2', Float32Array.from([0, 0, 0, 1, 1, 0, 1, 1])));
    root.addChild(doc.createNode('Harvester_Shade').setMesh(doc.createMesh('Harvester_Shade').addPrimitive(sheet)));
  }
  root.setExtras({ rig: meta.rig, materials: meta.materials, places: Object.fromEntries(Object.entries(meta.runs).map(([k, r]) => [k, r.places])), uv: uvs.map(([a, b]) => [+a.toFixed(5), +b.toFixed(5)]), edge: EDGE, sight: SIGHT, light: { sun: meta.sun, back: BACK, tilt: TILT, glow: GLOW } });
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  mkdirSync(dst, { recursive: true });
  await io.write(join(dst, file), doc);
  console.log(`${file}: ${(statSync(join(dst, file)).size / 1e6).toFixed(2)} MB; ${said.join('; ')}`);
}

// ---------------------------------------------------------------- where the shoes and the cutters stand
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** The turn whose axes are x, y, z. */
function quaternion(x, y, z) {
  const m = [x[0], x[1], x[2], y[0], y[1], y[2], z[0], z[1], z[2]], t = m[0] + m[4] + m[8];
  if (t > 0) { const s = 0.5 / Math.sqrt(t + 1); return [(m[5] - m[7]) * s, (m[6] - m[2]) * s, (m[1] - m[3]) * s, 0.25 / s]; }
  if (m[0] > m[4] && m[0] > m[8]) { const s = 2 * Math.sqrt(1 + m[0] - m[4] - m[8]); return [0.25 * s, (m[3] + m[1]) / s, (m[6] + m[2]) / s, (m[5] - m[7]) / s]; }
  if (m[4] > m[8]) { const s = 2 * Math.sqrt(1 + m[4] - m[0] - m[8]); return [(m[3] + m[1]) / s, 0.25 * s, (m[7] + m[5]) / s, (m[6] - m[2]) / s]; }
  const s = 2 * Math.sqrt(1 + m[8] - m[0] - m[4]); return [(m[6] + m[2]) / s, (m[7] + m[5]) / s, 0.25 * s, (m[1] - m[3]) / s];
}
const way = ([x, y, z]) => [x, z, -y];                                                  // a direction of the machine, on the axes of the site
/** A template written x, y, z on the axes of Blender, turned so that they become a, b, c. */
const placed = (at, a, b, c) => { const [X, Y, Z] = [a, c, b.map((v) => -v)].map(way); return { at: site(at), turn: quaternion(X, Y, Z) }; };

function shoes() {
  const { belt, legs, leg_order } = meta.rig, n = belt.loop.length, out = [], hinge = (k) => belt.loop[Math.round((k * n) / belt.shoes) % n];
  for (const w of leg_order) for (const side of [1, -1]) for (const x of [-1, 1]) for (let k = 0; k < belt.shoes; k++) {
    const h = hinge(k), b = hinge(k + 1), l = Math.hypot(b[0] - h[0], b[1] - h[1]), d = [(b[0] - h[0]) / l, (b[1] - h[1]) / l], at = legs[w].at;
    out.push(placed([side * (at[0] + x * belt.apart), at[1] + (h[0] + b[0]) / 2, at[2] + (h[1] + b[1]) / 2], [-1, 0, 0], [0, d[0], d[1]], [0, d[1], -d[0]]));
  }
  return out;
}

function cutters() {
  const { chain } = meta.rig, n = chain.path.length, out = [];
  for (const side of [1, -1]) for (let k = 0; k < chain.cutters; k++) {
    const u = (k * n) / chain.cutters, i = Math.floor(u), f = u - i, q = (j) => chain.path[((j % n) + n) % n], at = q(i).map((v, a) => v * (1 - f) + q(i + 1)[a] * f);
    const t = q(i + 1).map((v, a) => v - q(i - 1)[a]), l = Math.hypot(...t), d = t.map((v) => v / l), o = cross([0, 0, 1], d), m = Math.hypot(...o), y = o.map((v) => (v / m) * chain.side), z = cross(d, y);
    const mirror = ([a, b, c]) => [side * a, b, c];
    out.push(placed(mirror(at), mirror(d), mirror(y), mirror(z).map((v) => v * side)));
  }
  return out;
}

await deliver('harvester.glb', COMPUTER);
await deliver('harvester_light.glb', PHONE);
