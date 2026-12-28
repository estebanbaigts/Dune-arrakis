// The martinet as the browser gets it.
//   node production/blender/scripts/pack_martinet.mjs <dir written by export_martinet.py> [where the .glb go]
//
//   martinet.glb         for computers: two sizes, <node>_near and <node>_far, pictures of 4096 points
//   martinet_light.glb   for phones: one size, <node>_light, pictures of 2048 points
//
// Needs, from npm: @gltf-transform/core and extensions 4, meshoptimizer 1, sharp.
// One skeleton. At rest (wings open, legs in) no bone is turned: each stands where it turns. Three nodes: hull, wing_L, wing_R; a wing has one shape key, `load`: its
// blades bend up. Its poses are the animations; what else the code needs is in the extras of the root: see exports/martinet/martinet.js.
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP, KHRMaterialsEmissiveStrength, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const src = process.argv[2], dst = process.argv[3] ?? src;
const VERSIONS = [{ tail: '', sizes: ['near', 'far'], set: 'near', wide: 4096 }, { tail: '_light', sizes: ['light'], set: 'light', wide: 2048 }];
const QUALITY = { color: { quality: 82, alphaQuality: 90 }, shade: { quality: 74 }, relief: { quality: 78, smartSubsample: true }, light: { quality: 78 } };
const KIND = { float32: Float32Array, uint32: Uint32Array };
/** how strongly each thing shines, once lit: the code turns them up and down one by one */
const GLOW = ['eye', 'jets', 'embers'];

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const meta = JSON.parse(readFileSync(join(src, 'martinet.json'))), bin = readFileSync(join(src, 'martinet.bin'));
const read = (key) => { const v = meta.views[key], K = KIND[v.type], n = v.shape.reduce((a, b) => a * b, 1); return new K(bin.buffer.slice(bin.byteOffset + v.at, bin.byteOffset + v.at + n * K.BYTES_PER_ELEMENT)); };

async function deliver({ tail, sizes, set, wide }) {
  const doc = new Document(), buffer = doc.createBuffer();
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  doc.createExtension(EXTTextureWebP).setRequired(true);
  const put = (type, array, normalized = false) => doc.createAccessor().setType(type).setArray(array).setNormalized(normalized).setBuffer(buffer);
  const root = doc.createNode('martinet').setExtras(meta.extras);
  doc.createScene('Scene').addChild(root);

  // ---- what it is made of
  const picture = async (kind, size = wide) => {
    const image = await sharp(join(src, `${set}_${kind}.png`), { limitInputPixels: false }).resize({ width: size, withoutEnlargement: true, kernel: 'lanczos3' }).webp({ ...QUALITY[kind], effort: 5 }).toBuffer();
    return doc.createTexture(`martinet_${kind}`).setImage(image).setMimeType('image/webp');
  };
  const [color, shade, relief, light] = await Promise.all([picture('color'), picture('shade', wide / 2), picture('relief'), picture('light', wide / 2)]);
  const strong = doc.createExtension(KHRMaterialsEmissiveStrength), M = {};
  M.solid = doc.createMaterial('martinet').setBaseColorTexture(color).setMetallicRoughnessTexture(shade).setOcclusionTexture(shade).setNormalTexture(relief).setMetallicFactor(1).setRoughnessFactor(1).setDoubleSided(true);
  // where little daylight comes in, a browser does not know it: darker, and reddened by the ember
  const hollow = (name, k, red) => doc.createMaterial(`martinet_${name}`).setBaseColorTexture(color).setBaseColorFactor([k, k, k, 1]).setMetallicRoughnessTexture(shade).setOcclusionTexture(shade).setNormalTexture(relief)
    .setMetallicFactor(1).setRoughnessFactor(1).setDoubleSided(true).setEmissiveFactor(red);
  M.throat = hollow('throat', 0.06, [0.020, 0.0032, 0.0006]);
  M.inside = hollow('inside', 0.05, [0.006, 0.0014, 0.0004]);
  M.mark = doc.createMaterial('martinet_mark').setBaseColorTexture(color).setAlphaMode('BLEND').setMetallicFactor(0).setRoughnessFactor(0.6).setDoubleSided(true);
  M.glass = doc.createMaterial('martinet_glass').setBaseColorFactor([0.020, 0.010, 0.004, 0.80]).setAlphaMode('BLEND').setMetallicFactor(0).setRoughnessFactor(0.07).setDoubleSided(false);
  for (const k of GLOW) M[k] = doc.createMaterial(`martinet_${k}`).setBaseColorFactor([0, 0, 0, 1]).setMetallicFactor(0).setRoughnessFactor(0.6).setDoubleSided(true)
    .setEmissiveTexture(light).setEmissiveFactor([1, 1, 1]).setExtension('KHR_materials_emissive_strength', strong.createEmissiveStrength().setEmissiveStrength(meta.shine * (k === 'embers' ? 0.35 : 1)));

  // ---- the skeleton
  const bones = {}, back = [], place = Object.fromEntries(meta.bones.map((b) => [b.name, b.at]));
  for (const { name, parent, at } of meta.bones) {
    const up = parent ? place[parent] : [0, 0, 0];
    bones[name] = doc.createNode(name).setTranslation(at.map((v, k) => v - up[k]));
    (parent ? bones[parent] : root).addChild(bones[name]);
    back.push(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -at[0], -at[1], -at[2], 1);
  }
  for (const [name, at] of Object.entries(meta.extras.marks)) bones.body.addChild(doc.createNode(name).setTranslation(at));

  // ---- its skin. The points are counted in a box around the whole craft; the bones take them back to metres
  const lists = Object.entries(meta.meshes).filter(([, m]) => sizes.includes(m.size)), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], said = {};
  for (const [key] of lists) read(`${key}|p`).forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); });
  const mid = lo.map((v, k) => (v + hi[k]) / 2), reach = Math.max(...lo.map((v, k) => (hi[k] - v) / 2));
  const inverse = new Float32Array(back.length);
  for (let b = 0; b < back.length / 16; b++) {                 // T(-pivot) · T(mid) · S(reach)
    for (let k = 0; k < 3; k++) { inverse[16 * b + 5 * k] = reach; inverse[16 * b + 12 + k] = back[16 * b + 12 + k] + mid[k]; }
    inverse[16 * b + 15] = 1;
  }
  const skin = doc.createSkin('martinet').setSkeleton(bones.body).setInverseBindMatrices(put('MAT4', inverse));
  for (const { name } of meta.bones) skin.addJoint(bones[name]);
  const wings = [];
  for (const size of sizes) for (const node of ['hull', 'wing_L', 'wing_R']) {
    const mine = lists.filter(([, m]) => m.node === node && m.size === size), shape = doc.createMesh(`${node}_${size}`);
    for (const [key, m] of mine) {
      const [p, n, index, j, w] = ['p', 'n', 'i', 'j', 'w'].map((k) => read(`${key}|${k}`)), uv = meta.views[`${key}|uv`] && read(`${key}|uv`);
      const [remap, count] = MeshoptEncoder.reorderMesh(index, true, true), from = [];
      remap.forEach((to, i) => { if (to !== 0xffffffff) from[to] = i; });
      const pick = (K, wide_, f) => { const out = new K(count * wide_); from.forEach((i, to) => out.set(f(i), to * wide_)); return out; };
      const byte = (v) => Math.max(-127, Math.min(127, Math.round(v * 127)));
      const prim = doc.createPrimitive().setMaterial(M[m.kind]).setIndices(put('SCALAR', count < 65535 ? Uint16Array.from(index) : index))
        .setAttribute('POSITION', put('VEC3', pick(Int16Array, 3, (i) => [0, 1, 2].map((k) => Math.round(((p[3 * i + k] - mid[k]) / reach) * 32767))), true))
        .setAttribute('NORMAL', put('VEC3', pick(Int8Array, 3, (i) => [0, 1, 2].map((k) => byte(n[3 * i + k]))), true))
        .setAttribute('JOINTS_0', put('VEC4', pick(Uint16Array, 4, (i) => [j[2 * i], j[2 * i + 1], 0, 0])))
        .setAttribute('WEIGHTS_0', put('VEC4', pick(Uint8Array, 4, (i) => { const a = Math.round(w[2 * i] * 255); return [a, 255 - a, 0, 0]; }), true));
      if (uv) prim.setAttribute('TEXCOORD_0', put('VEC2', pick(Uint16Array, 2, (i) => [0, 1].map((k) => Math.max(0, Math.min(65535, Math.round(uv[2 * i + k] * 65535))))), true));
      if (meta.views[`${key}|m`]) {
        const g = read(`${key}|m`);
        prim.addTarget(doc.createPrimitiveTarget('load').setAttribute('POSITION', put('VEC3', pick(Int16Array, 3, (i) => [0, 1, 2].map((k) => Math.round((g[3 * i + k] / reach) * 32767))), true)));
      }
      shape.addPrimitive(prim);
      said[size] = (said[size] ?? 0) + m.triangles;
    }
    const o = doc.createNode(`${node}_${size}`).setMesh(shape).setSkin(skin);
    if (node !== 'hull') { shape.setWeights([0]).setExtras({ targetNames: ['load'] }); wings.push(o); }
    root.addChild(o);
  }

  // ---- its poses. What never leaves its rest place in any of them is left out
  const moved = new Set(), key = (b, k) => `${b}|${k}`;
  for (const [name, { bones: list }] of Object.entries(meta.moves)) for (const b of list) {
    const up = meta.bones.find((x) => x.name === b).parent, rest = place[b].map((v, k) => v - place[up][k]);
    if (read(`${name}|${b}|t`).some((v, i) => Math.abs(v - rest[i % 3]) > 2e-4)) moved.add(key(b, 't'));
    if (read(`${name}|${b}|q`).some((v, i) => i % 4 < 3 && Math.abs(v) > 1e-4)) moved.add(key(b, 'q'));
  }
  for (const [name, { bones: list, load }] of Object.entries(meta.moves)) {
    const act = doc.createAnimation(name), times = put('SCALAR', read(`${name}|times`));
    const track = (target, path, type, array, normalized = false) => {
      const s = doc.createAnimationSampler().setInput(times).setOutput(put(type, array, normalized)).setInterpolation('LINEAR');
      act.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(target).setTargetPath(path).setSampler(s));
    };
    for (const b of list) {
      if (moved.has(key(b, 'q'))) track(bones[b], 'rotation', 'VEC4', Int16Array.from(read(`${name}|${b}|q`), (v) => Math.round(v * 32767)), true);
      if (moved.has(key(b, 't'))) track(bones[b], 'translation', 'VEC3', read(`${name}|${b}|t`));
    }
    if (load) for (const o of wings) track(o, 'weights', 'SCALAR', read(`${name}|load`));
  }
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  mkdirSync(dst, { recursive: true });
  const file = join(dst, `martinet${tail}.glb`);
  await io.write(file, doc);
  console.log(`martinet${tail}.glb: ${(statSync(file).size / 1e6).toFixed(2)} MB; ${meta.bones.length} bones; pictures ${[color, shade, relief, light].map((t) => (t.getImage().length / 1e6).toFixed(2)).join(' + ')} MB; triangles`, said);
}
await Promise.all(VERSIONS.map(deliver));
