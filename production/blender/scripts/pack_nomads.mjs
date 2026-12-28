// The nomads as the browser gets them: the same files as pack_fremen.mjs makes, under the names the game knows.
//   node production/blender/scripts/pack_nomads.mjs <dir written by export_nomads.py pack> [where the .glb go] [who ...]
//
//   fremen_<who>.glb         for computers: three sizes      (sentinel: the Spires, bearer: the Voiles, elder: the Muets)
//   fremen_<who>_light.glb   for phones: the same with fewer triangles up close, and smaller pictures
//
// Needs, from npm: @gltf-transform/core and extensions 4, meshoptimizer 1, sharp.
// Body_, Gear_, Cloak_, Front_, Back_ in near, mid, far; a whole skeleton, each finger its own bones; root extras: clips, vrm, follow, hang.

import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const src = process.argv[2], dst = process.argv[3] ?? src;
const who = process.argv.length > 4 ? process.argv.slice(4) : readdirSync(src).filter((f) => /^fremen_\w+\.json$/.test(f)).map((f) => f.slice(7, -5));
const QUALITY = { colour: { quality: 80 }, shine: { quality: 70 }, relief: { quality: 74, smartSubsample: true } };

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const KIND = { float32: Float32Array, uint32: Uint32Array, uint16: Uint16Array, uint8: Uint8Array };

/** The nearest size with that many triangles in all: the same points and pictures, each part as far from its shape as the others. What one looks at first (an eye, a mirror) stays whole. */
function lighter(meshes, count) {
  const least = (error) => meshes.map(({ p, nor, uv, index, stay }) => {
    const n = p.length / 3, more = new Float32Array(5 * n);
    for (let i = 0; i < n; i++) more.set([nor[3 * i], nor[3 * i + 1], nor[3 * i + 2], uv[2 * i], uv[2 * i + 1]], 5 * i);
    return MeshoptSimplifier.simplifyWithAttributes(index, p, 3, more, 5, [0.003, 0.003, 0.003, 0.05, 0.05], stay && stay.map((v) => v & 1), 0, error, ['ErrorAbsolute', 'Prune'])[0];
  });
  let low = 2e-4, high = 0.03, got = null;
  for (let k = 0; k < 9; k++) {
    const middle = Math.sqrt(low * high), tried = least(middle);
    if (tried.reduce((a, i) => a + i.length / 3, 0) > count) low = middle;
    else [high, got] = [middle, tried];
  }
  return got ?? least(high);
}

async function deliver(name, meta, { tail, levels, size, near }) {
  const bin = readFileSync(join(src, `fremen_${name}.bin`));
  const read = (key) => { const v = meta.views[key], K = KIND[v.type], n = v.shape.reduce((a, b) => a * b, 1); return new K(bin.buffer.slice(bin.byteOffset + v.at, bin.byteOffset + v.at + n * K.BYTES_PER_ELEMENT)); };
  const doc = new Document(), buffer = doc.createBuffer();
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  doc.createExtension(EXTTextureWebP).setRequired(true);
  const put = (type, array, normalized = false) => doc.createAccessor().setType(type).setArray(array).setNormalized(normalized).setBuffer(buffer);
  const scene = doc.createScene('Scene'), root = doc.createNode('Fremen');
  scene.addChild(root);

  // ---- the skeleton
  const joints = meta.bones.map((b) => doc.createNode(b.name));
  meta.bones.forEach((b, k) => {
    const from = b.parent < 0 ? [0, 0, 0] : meta.bones[b.parent].at;
    joints[k].setTranslation(b.at.map((v, i) => v - from[i]));
    (b.parent < 0 ? root : joints[b.parent]).addChild(joints[k]);
  });

  // ---- positions: whole numbers in one box; the matrices of the skin put them back
  const pieces = Object.entries(meta.meshes).filter(([n]) => levels.includes(n.split('_').pop()));
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const [n] of pieces) read(`${n}_p`).forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); });
  const mid = lo.map((v, k) => (v + hi[k]) / 2), reach = Math.max(...lo.map((v, k) => (hi[k] - v) / 2));
  const inverse = new Float32Array(16 * joints.length);
  meta.bones.forEach((b, k) => inverse.set([reach, 0, 0, 0, 0, reach, 0, 0, 0, 0, reach, 0, ...mid.map((v, i) => v - b.at[i]), 1], 16 * k));
  const skin = doc.createSkin('Fremen').setSkeleton(root).setInverseBindMatrices(put('MAT4', inverse));
  joints.forEach((j) => skin.addJoint(j));

  // ---- what it is made of
  const looks = {}, made = {};
  const picture = async (key, kind) => {
    const texture = doc.createTexture(`${key}_${kind}`).setMimeType('image/webp'); // before the picture is ready, so that the order never changes
    return texture.setImage(await sharp(join(src, `fremen_${name}_${key}_${kind}.png`)).resize({ width: size[key] / (kind === 'shine' && size[key] > 512 ? 2 : 1), withoutEnlargement: true, kernel: 'lanczos3' }).webp({ ...QUALITY[kind], effort: 6 }).toBuffer());
  };
  const look = async (key, two) => (looks[`${key} ${two}`] ??= await (async () => {
    const [colour, shine, relief] = await (made[key] ??= Promise.all(['colour', 'shine', 'relief'].map((k) => picture(key, k))));
    return doc.createMaterial(key).setBaseColorTexture(colour).setMetallicRoughnessTexture(shine).setOcclusionTexture(shine).setNormalTexture(relief).setMetallicFactor(1).setRoughnessFactor(1).setDoubleSided(two);
  })());

  // ---- the meshes
  const said = [], byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  const shapes = pieces.map(([n, { picture: key, two }]) => { const [p, nor, uv, b, w, index] = ['p', 'n', 'uv', 'b', 'w', 'i'].map((k) => read(`${n}_${k}`)); return { n, key, two, p, nor, uv, b, w, index, stay: meta.views[`${n}_k`] ? read(`${n}_k`) : null }; });
  const close = shapes.filter((m) => m.n.endsWith('_near'));
  // the inner side of a thin lame goes a little further in: simplified, it would come out through the other one
  for (const { p, nor, stay } of close) stay?.forEach((v, i) => { if (v & 2) for (let k = 3 * i; k < 3 * i + 3; k++) p[k] += nor[k] * (near ? 0.003 : 0.001); });
  if (near) lighter(close, near).forEach((index, k) => (close[k].index = index));
  for (const { n, key, two, p, nor, uv, b, w, index } of shapes) {
    const [remap, count] = MeshoptEncoder.reorderMesh(index, true, true), back = [];
    remap.forEach((to, i) => { if (to !== 0xffffffff) back[to] = i; });
    const pick = (K, m, f) => { const out = new K(count * m); back.forEach((i, to) => out.set(f(i), to * m)); return out; };
    const share = (i) => { const s = [0, 1, 2, 3].map((k) => byte(w[4 * i + k])); s[0] += 255 - s.reduce((a, v) => a + v, 0); return s; };
    const prim = doc.createPrimitive().setMaterial(await look(key, two)).setIndices(put('SCALAR', count < 65535 ? Uint16Array.from(index) : index))
      .setAttribute('POSITION', put('VEC3', pick(Int16Array, 3, (i) => [0, 1, 2].map((k) => Math.round(((p[3 * i + k] - mid[k]) / reach) * 32767))), true))
      .setAttribute('NORMAL', put('VEC3', pick(Int8Array, 3, (i) => [0, 1, 2].map((k) => Math.max(-127, Math.min(127, Math.round(nor[3 * i + k] * 127))))), true))
      .setAttribute('TEXCOORD_0', put('VEC2', pick(Uint16Array, 2, (i) => [0, 1].map((k) => Math.max(0, Math.min(65535, Math.round(uv[2 * i + k] * 65535))))), true))
      .setAttribute('JOINTS_0', put('VEC4', pick(Uint8Array, 4, (i) => { const s = share(i); return [0, 1, 2, 3].map((k) => (s[k] ? b[4 * i + k] : 0)); })))
      .setAttribute('WEIGHTS_0', put('VEC4', pick(Uint8Array, 4, share), true));
    const title = n[0].toUpperCase() + n.slice(1);
    root.addChild(doc.createNode(title).setMesh(doc.createMesh(title).addPrimitive(prim)).setSkin(skin));
    said.push(`${title} ${index.length / 3}`);
  }

  // ---- the moves: only what changes
  for (const [act, { seconds, keys }] of Object.entries(meta.clips)) {
    const clip = doc.createAnimation(act), time = put('SCALAR', Float32Array.from({ length: keys }, (_, i) => (seconds * i) / (keys - 1))), n = joints.length;
    const tracks = [['turn', 'rotation', 4, 'VEC4', 1e-4, () => [0, 0, 0, 1]], ['place', 'translation', 3, 'VEC3', 2e-4, (k) => joints[k].getTranslation()], ['size', 'scale', 3, 'VEC3', 1e-3, () => [1, 1, 1]]];
    for (const [key, path, m, type, least, still] of tracks) {
      const all = read(`${act}_${key}`), wide = key === 'size' ? 1 : m;
      for (let k = 0; k < n; k++) {
        const at = (f) => { const v = all.subarray((f * n + k) * wide, (f * n + k + 1) * wide); return key === 'size' ? [v[0], v[0], v[0]] : [...v]; };
        const rest = still(k);
        let moves = false;
        for (let f = 0; f < keys && !moves; f++) moves = at(f).some((v, i) => Math.abs(v - rest[i]) > least);
        if (!moves) continue;
        const out = new (key === 'turn' ? Int16Array : Float32Array)(keys * m);
        for (let f = 0; f < keys; f++) out.set(key === 'turn' ? at(f).map((v) => Math.round(Math.max(-1, Math.min(1, v)) * 32767)) : at(f), f * m);
        const sampler = doc.createAnimationSampler().setInput(time).setOutput(put(type, out, key === 'turn')).setInterpolation('LINEAR');
        clip.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(joints[k]).setTargetPath(path).setSampler(sampler));
      }
    }
  }
  root.setExtras({ who: name, tall: +meta.tall.toFixed(3), clips: Object.fromEntries(Object.entries(meta.clips).map(([k, c]) => [k, { seconds: c.seconds, metres: c.metres }])), ...meta.extras });
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  mkdirSync(dst, { recursive: true });
  const file = join(dst, `fremen_${name}${tail}.glb`);
  await io.write(file, doc);
  console.log(`fremen_${name}${tail}.glb: ${(statSync(file).size / 1e6).toFixed(2)} MB; ${joints.length} bones; triangles: ${said.join(', ')}`);
}

for (const name of who) {
  const meta = JSON.parse(readFileSync(join(src, `fremen_${name}.json`)));
  for (const v of meta.versions) await deliver(name, meta, v);
}
