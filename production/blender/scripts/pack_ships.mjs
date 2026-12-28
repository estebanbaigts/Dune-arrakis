// The ray and the Enclume as the browser gets them.
//   node production/blender/scripts/pack_ships.mjs <dir written by export_ships.py> [where the .glb go] [ray] [anvil]
//
//   <name>.glb         for computers: two sizes, <name>_near and <name>_far, pictures of 4096 points
//   <name>_light.glb   for phones: one size, <name>_light, pictures of 2048 points
//
// Needs, from npm: @gltf-transform/core and extensions 4, meshoptimizer 1, sharp.
// One skeleton each, and no animation: exports/ships/ships.js turns the bones, from what is in the extras of the root. As the file comes no bone is turned: each stands
// where it turns, the wings of the ray are raised and still, the Enclume stands with its gangway down and its gate shut.
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP, KHRMaterialsEmissiveStrength, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const src = process.argv[2], dst = process.argv[3] ?? src;
const names = process.argv.length > 4 ? process.argv.slice(4) : ['ray', 'anvil'];
const VERSIONS = [{ tail: '', sizes: ['near', 'far'], set: 'near', wide: 4096 }, { tail: '_light', sizes: ['light'], set: 'light', wide: 2048 }];
const QUALITY = { color: { quality: 82, alphaQuality: 90 }, shade: { quality: 74 }, relief: { quality: 78, smartSubsample: true }, light: { quality: 78 } };
const KIND = { float32: Float32Array, uint32: Uint32Array };
/** how strongly each thing shines, once lit: the code turns them up and down one by one */
const GLOW = { eye: 1, jets: 1, lift: 1, embers: 0.3, sting: 1, lamps: 0.6 };

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

async function deliver(name, { tail, sizes, set, wide }) {
  const meta = JSON.parse(readFileSync(join(src, `${name}.json`))), bin = readFileSync(join(src, `${name}.bin`));
  const read = (key) => { const v = meta.views[key], K = KIND[v.type], n = v.shape.reduce((a, b) => a * b, 1); return new K(bin.buffer.slice(bin.byteOffset + v.at, bin.byteOffset + v.at + n * K.BYTES_PER_ELEMENT)); };
  const doc = new Document(), buffer = doc.createBuffer();
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  doc.createExtension(EXTTextureWebP).setRequired(true);
  const put = (type, array, normalized = false) => doc.createAccessor().setType(type).setArray(array).setNormalized(normalized).setBuffer(buffer);
  const root = doc.createNode(name).setExtras(meta.extras);
  doc.createScene('Scene').addChild(root);

  // ---- what it is made of
  const picture = async (kind, size = wide) => {
    const image = await sharp(join(src, `${name}_${set}_${kind}.png`), { limitInputPixels: false }).resize({ width: size, withoutEnlargement: true, kernel: 'lanczos3' }).webp({ ...QUALITY[kind], effort: 5 }).toBuffer();
    return doc.createTexture(`${name}_${kind}`).setImage(image).setMimeType('image/webp');
  };
  const [color, shade, relief, light] = await Promise.all([picture('color'), picture('shade', wide / 2), picture('relief'), picture('light', wide / 2)]);
  const strong = doc.createExtension(KHRMaterialsEmissiveStrength), M = {};
  M.solid = doc.createMaterial(name).setBaseColorTexture(color).setMetallicRoughnessTexture(shade).setOcclusionTexture(shade).setNormalTexture(relief).setMetallicFactor(1).setRoughnessFactor(1).setDoubleSided(true);
  // where little daylight comes in, a browser does not know it: darker, and reddened by the ember
  const hollow = (what, k, red) => doc.createMaterial(`${name}_${what}`).setBaseColorTexture(color).setBaseColorFactor([k, k, k, 1]).setMetallicRoughnessTexture(shade).setOcclusionTexture(shade).setNormalTexture(relief)
    .setMetallicFactor(1).setRoughnessFactor(1).setDoubleSided(true).setEmissiveFactor(red);
  M.throat = hollow('throat', 0.05, [0.005, 0.0009, 0.0002]);
  M.inside = hollow('inside', 0.05, [0.006, 0.0014, 0.0004]);
  M.lintel = hollow('lintel', 0.3, [0.02, 0.004, 0.001]);           // the upper blade of the gate, in the shade of its frame
  // the hold: what its own lamps light is in the picture of what glows
  M.hold = hollow('hold', 0.25, [1, 1, 1]).setEmissiveTexture(light).setExtension('KHR_materials_emissive_strength', strong.createEmissiveStrength().setEmissiveStrength(meta.lamps));
  M.mark = doc.createMaterial(`${name}_mark`).setBaseColorTexture(color).setAlphaMode('BLEND').setMetallicFactor(0).setRoughnessFactor(0.6).setDoubleSided(true);
  M.glass = doc.createMaterial(`${name}_glass`).setBaseColorFactor([0.020, 0.010, 0.004, 0.80]).setAlphaMode('BLEND').setMetallicFactor(0).setRoughnessFactor(0.07).setDoubleSided(false);
  for (const [k, how] of Object.entries(GLOW)) M[k] = doc.createMaterial(`${name}_${k}`).setBaseColorFactor([0, 0, 0, 1]).setMetallicFactor(0).setRoughnessFactor(0.6).setDoubleSided(true)
    .setEmissiveTexture(light).setEmissiveFactor([1, 1, 1]).setExtension('KHR_materials_emissive_strength', strong.createEmissiveStrength().setEmissiveStrength(meta.shine * how));

  // ---- the skeleton
  const bones = {}, back = [], place = Object.fromEntries(meta.bones.map((b) => [b.name, b.at]));
  for (const { name: bone, parent, at } of meta.bones) {
    const up = parent ? place[parent] : [0, 0, 0];
    bones[bone] = doc.createNode(bone).setTranslation(at.map((v, k) => v - up[k]));
    (parent ? bones[parent] : root).addChild(bones[bone]);
    back.push(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -at[0], -at[1], -at[2], 1);
  }
  for (const [mark, [bone, at]] of Object.entries(meta.extras.marks)) bones[bone].addChild(doc.createNode(mark).setTranslation(at.map((v, k) => v - place[bone][k])));
  delete meta.extras.marks;

  // ---- its skin. The points are counted in a box around the whole craft; the bones take them back to metres
  const lists = Object.entries(meta.meshes).filter(([, m]) => sizes.includes(m.size)), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], said = {};
  for (const [key] of lists) read(`${key}|p`).forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); });
  const mid = lo.map((v, k) => (v + hi[k]) / 2), reach = Math.max(...lo.map((v, k) => (hi[k] - v) / 2));
  const inverse = new Float32Array(back.length);
  for (let b = 0; b < back.length / 16; b++) {                 // T(-pivot) · T(mid) · S(reach)
    for (let k = 0; k < 3; k++) { inverse[16 * b + 5 * k] = reach; inverse[16 * b + 12 + k] = back[16 * b + 12 + k] + mid[k]; }
    inverse[16 * b + 15] = 1;
  }
  const skin = doc.createSkin(name).setSkeleton(bones.body).setInverseBindMatrices(put('MAT4', inverse));
  for (const b of meta.bones) skin.addJoint(bones[b.name]);
  for (const size of sizes) {
    const mine = lists.filter(([, m]) => m.size === size), shape = doc.createMesh(`${name}_${size}`);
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
      shape.addPrimitive(prim);
      said[size] = (said[size] ?? 0) + m.triangles;
    }
    root.addChild(doc.createNode(`${name}_${size}`).setMesh(shape).setSkin(skin));
  }
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  mkdirSync(dst, { recursive: true });
  const file = join(dst, `${name}${tail}.glb`);
  await io.write(file, doc);
  console.log(`${name}${tail}.glb: ${(statSync(file).size / 1e6).toFixed(2)} MB; ${meta.bones.length} bones; pictures ${[color, shade, relief, light].map((t) => (t.getImage().length / 1e6).toFixed(2)).join(' + ')} MB; triangles`, said);
}
for (const name of names) await Promise.all(VERSIONS.map((v) => deliver(name, v)));
