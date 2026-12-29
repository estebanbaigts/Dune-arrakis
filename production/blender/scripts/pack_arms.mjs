// The three arms one carries, as the browser gets them.
//   node production/blender/scripts/pack_arms.mjs <dir written by export_arms.py pack> [where the .glb go] [name ...]
//
//   <name>.glb         for computers: two sizes, <part>_near and <part>_far, pictures of 2048 points
//   <name>_light.glb   for phones: the lighter size, pictures of 1024 points
//
// Needs, from npm: @gltf-transform/core and extensions 4, meshoptimizer 1, sharp.
// One node for each part that moves, in the axes of the arm. Its matters: <name>, <name>_ember (burns), <name>_cell (the windows on the rounds left), <name>_glass (the sight one looks through).
// _HOT: how much the metal there glows when it has shot too much, 0..1. _SHARE: which share of the rounds a window tells of, 0..1; past 1, how far along the arm it is, millimetres.
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP, KHRMaterialsEmissiveStrength, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const src = process.argv[2], dst = process.argv[3] ?? src;
const names = process.argv.length > 4 ? process.argv.slice(4) : readdirSync(src).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
const VERSIONS = [{ tail: '', sizes: ['near', 'far'], wide: 2048 }, { tail: '_light', sizes: ['far'], wide: 1024 }];
const QUALITY = { color: { quality: 88 }, shade: { quality: 84 }, relief: { quality: 86, smartSubsample: true }, light: { quality: 82 }, gleam: { quality: 82 } };
const KIND = { float32: Float32Array, uint32: Uint32Array };

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

async function deliver(name, { tail, sizes, wide }) {
  const meta = JSON.parse(readFileSync(join(src, `${name}.json`))), bin = readFileSync(join(src, `${name}.bin`));
  const read = (key) => { const v = meta.views[key], K = KIND[v.type], n = v.shape.reduce((a, b) => a * b, 1); return new K(bin.buffer.slice(bin.byteOffset + v.at, bin.byteOffset + v.at + n * K.BYTES_PER_ELEMENT)); };
  const doc = new Document(), buffer = doc.createBuffer();
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  doc.createExtension(EXTTextureWebP).setRequired(true);
  const put = (type, array, normalized = false) => doc.createAccessor().setType(type).setArray(array).setNormalized(normalized).setBuffer(buffer);
  const root = doc.createNode(name);
  doc.createScene('Scene').addChild(root);

  // ---- what it is made of: one set of pictures
  const picture = async (kind, size = wide) => {
    const image = await sharp(join(src, `${name}_${kind}.png`)).resize({ width: size, withoutEnlargement: true, kernel: 'lanczos3' }).webp({ ...QUALITY[kind], effort: 6 }).toBuffer();
    return doc.createTexture(`${name}_${kind}`).setImage(image).setMimeType('image/webp');
  };
  const [color, shade, relief, light, gleam] = await Promise.all([picture('color'), picture('shade'), picture('relief'), picture('light', wide / 2), picture('gleam', wide / 2)]);
  const strong = doc.createExtension(KHRMaterialsEmissiveStrength);
  const matter = (called) => doc.createMaterial(called).setBaseColorTexture(color).setMetallicRoughnessTexture(shade).setOcclusionTexture(shade).setNormalTexture(relief).setMetallicFactor(1).setRoughnessFactor(1).setDoubleSided(true);
  const burns = (m, picture = light, shine = meta.shine) => m.setEmissiveTexture(picture).setEmissiveFactor([1, 1, 1]).setExtension('KHR_materials_emissive_strength', strong.createEmissiveStrength().setEmissiveStrength(shine));
  const matters = { solid: burns(matter(name), gleam, meta.gleam), ember: burns(matter(`${name}_ember`)), cell: burns(matter(`${name}_cell`)),
    glass: doc.createMaterial(`${name}_glass`).setBaseColorFactor([0.30, 0.02, 0.01, 0.2]).setMetallicFactor(0).setRoughnessFactor(0.04).setAlphaMode('BLEND').setDoubleSided(true) };

  // ---- the parts
  const parts = {}, said = Object.fromEntries(sizes.map((s) => [s, 0]));
  for (const { part } of Object.values(meta.meshes)) if (!parts[part]) root.addChild((parts[part] = doc.createNode(part)));
  for (const size of sizes) for (const part of Object.keys(parts)) {
    const list = Object.entries(meta.meshes).filter(([, m]) => m.part === part && m.size === size);
    if (!list.length) continue;
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const [key] of list) read(`${key}|p`).forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); });
    const mid = lo.map((v, k) => (v + hi[k]) / 2), reach = Math.max(...lo.map((v, k) => (hi[k] - v) / 2)), shape = doc.createMesh(`${part}_${size}`);
    for (const [key, m] of list) {
      const [p, n, uv, index] = ['p', 'n', 'uv', 'i'].map((k) => read(`${key}|${k}`));
      const [remap, count] = MeshoptEncoder.reorderMesh(index, true, true), back = [];
      remap.forEach((to, i) => { if (to !== 0xffffffff) back[to] = i; });
      const pick = (K, w, f) => { const out = new K(count * w); back.forEach((i, to) => out.set(f(i), to * w)); return out; };
      const byte = (v) => Math.max(-127, Math.min(127, Math.round(v * 127)));
      const prim = doc.createPrimitive().setMaterial(matters[m.kind]).setIndices(put('SCALAR', count < 65535 ? Uint16Array.from(index) : index))
        .setAttribute('POSITION', put('VEC3', pick(Int16Array, 3, (i) => [0, 1, 2].map((k) => Math.round(((p[3 * i + k] - mid[k]) / reach) * 32767))), true))
        .setAttribute('NORMAL', put('VEC3', pick(Int8Array, 3, (i) => [0, 1, 2].map((k) => byte(n[3 * i + k]))), true))
        .setAttribute('TEXCOORD_0', put('VEC2', pick(Uint16Array, 2, (i) => [0, 1].map((k) => Math.max(0, Math.min(65535, Math.round(uv[2 * i + k] * 65535))))), true));
      if (meta.views[`${key}|h`]) { const h = read(`${key}|h`); prim.setAttribute('_HOT', put('SCALAR', pick(Uint8Array, 1, (i) => [Math.round(h[i] * 255)]), true)); }
      if (meta.views[`${key}|s`]) { const s = read(`${key}|s`); prim.setAttribute('_SHARE', put('SCALAR', pick(Float32Array, 1, (i) => [s[i]]))); }
      shape.addPrimitive(prim);
      said[size] += m.triangles;
    }
    parts[part].addChild(doc.createNode(`${part}_${size}`).setMesh(shape).setTranslation(mid).setScale([reach, reach, reach]));
  }
  root.setExtras(meta.extras);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  mkdirSync(dst, { recursive: true });
  const file = join(dst, `${name}${tail}.glb`);
  await io.write(file, doc);
  console.log(`${name}${tail}.glb: ${(statSync(file).size / 1e6).toFixed(2)} MB; ${Object.keys(parts).length} parts; triangles: ${sizes.map((s) => `${s} ${said[s]}`).join(', ')}`);
}

for (const name of names) for (const v of VERSIONS) await deliver(name, v);
