// The Gouffre as the browser gets it.
//   node production/blender/scripts/pack_maw.mjs <dir written by export_maw.py> [where the .glb go]
//
//   gouffre.glb         for computers
//   gouffre_light.glb   for phones, and for computers when it is far away
//
// Needs, from npm: @gltf-transform/core, extensions and functions 4.5, meshoptimizer 1.3, sharp 0.35.
// Standard glTF: one skin, movements by name. Compressed with meshopt, pictures in WebP.
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP, KHRMaterialsEmissiveStrength, KHRMaterialsSpecular } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const [src, dst = src] = process.argv.slice(2);
mkdirSync(dst, { recursive: true });
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const meta = JSON.parse(readFileSync(join(src, 'maw.json')));
const bin = readFileSync(join(src, 'maw.bin'));
const read = (Kind, [at, n]) => new Kind(bin.buffer.slice(bin.byteOffset + at, bin.byteOffset + at + n * Kind.BYTES_PER_ELEMENT));

// each mesh: its pictures, and the bone it hangs from when it follows only one
const DRESS = { Shell: ['shell', 'Body'], Lances: ['horn', 'Body'], Lip: ['pearl', 'Body'], Throat: ['pearl', 'Throat'], Flesh: ['head'], Thorns: ['horn'], Arms: ['arms'], Hooks: ['horn'], Glass: ['glass'] };
const SIZES = { shell: [4096, 2048], arms: [2048, 2048], head: [2048, 2048], pearl: [2048, 1024], horn: [2048, 1024] };

/** The moments that the others do not give back when a line is drawn between them. a: n moments of k numbers. */
function needed(time, a, k, close) {
  const n = time.length, keep = new Uint8Array(n), todo = [[0, n - 1]];
  keep[0] = keep[n - 1] = 1;
  while (todo.length) {
    const [i, j] = todo.pop();
    let most = close, at = -1;
    for (let m = i + 1; m < j; m++) {
      const f = (time[m] - time[i]) / (time[j] - time[i]);
      let off = 0;
      for (let e = 0; e < k; e++) off += (a[m * k + e] - (a[i * k + e] * (1 - f) + a[j * k + e] * f)) ** 2;
      if (Math.sqrt(off) > most) (most = Math.sqrt(off)), (at = m);
    }
    if (at > 0) (keep[at] = 1), todo.push([i, at], [at, j]);
  }
  return keep;
}

/** kind: which meshes; share: how large its pictures are; close: how far (metres) a bone may be from where it should be, between two moments that are kept. */
async function pack(kind, share, close, file) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  doc.createExtension(EXTTextureWebP).setRequired(true);
  const accessor = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const floats = (type, where) => accessor(type, read(Float32Array, where));

  const picture = async (name, [w, h], options) => {
    const data = await sharp(join(src, `${name}.png`)).resize(Math.round(w), Math.round(h), { kernel: 'mitchell', fit: 'fill' }).webp({ effort: 6, smartSubsample: true, ...options }).toBuffer();
    return doc.createTexture(name).setImage(new Uint8Array(data)).setMimeType('image/webp').setURI(`${name}.webp`);
  };
  const LINEAR = 9729, MIPS = 9987, REPEAT = 10497;
  const wrap = (info) => info.setWrapS(REPEAT).setWrapT(REPEAT).setMagFilter(LINEAR).setMinFilter(MIPS);
  const materials = {};
  for (const [name, [w, h]] of Object.entries(SIZES)) {
    const size = [w * share, h * share], m = doc.createMaterial(`Gouffre_${name[0].toUpperCase()}${name.slice(1)}`).setMetallicFactor(0).setRoughnessFactor(1);
    m.setBaseColorTexture(await picture(`${name}_colour`, size, { quality: 84, alphaQuality: 60 })).setBaseColorFactor([1, 1, 1, 1]).setNormalTexture(await picture(`${name}_normal`, size, { quality: 78 }));
    const rough = await picture(`${name}_rough`, size.map((v) => v / 2), { quality: 88 });                 // red: how much open air its hollows see; green: how rough it is
    m.setOcclusionTexture(rough).setMetallicRoughnessTexture(rough);
    for (const info of [m.getBaseColorTextureInfo(), m.getNormalTextureInfo(), m.getOcclusionTextureInfo(), m.getMetallicRoughnessTextureInfo()]) wrap(info);
    materials[name] = m;
  }
  const { width, height } = await sharp(join(src, 'glass_light.png')).metadata();
  const glass = doc.createMaterial('Gouffre_Glass').setMetallicFactor(0).setRoughnessFactor(0.2).setBaseColorFactor([0.012, 0.012, 0.014, 1]).setEmissiveFactor([1, 0.8, 0.6]);
  glass.setEmissiveTexture(await picture('glass_light', [width * Math.min(1, 2 * share), height * Math.min(1, 2 * share)], { quality: 88 }));
  wrap(glass.getEmissiveTextureInfo());
  glass.setExtension('KHR_materials_specular', doc.createExtension(KHRMaterialsSpecular).createSpecular().setSpecularFactor(0.18));              // its pupil stays black, but for the sun in it
  materials.glass = glass.setExtension('KHR_materials_emissive_strength', doc.createExtension(KHRMaterialsEmissiveStrength).createEmissiveStrength().setEmissiveStrength(30));

  const scene = doc.createScene('Scene');
  const root = doc.createNode('Gouffre').setExtras(meta.facts);
  scene.addChild(root);
  const { place, turn, size, held } = meta.bones;                                            // as it stands when it watches
  const bones = meta.names.map((name, k) => doc.createNode(name).setTranslation(place[k]).setRotation(turn[k]).setScale([size[k], size[k], size[k]]));
  bones.forEach((b, k) => (meta.parents[k] < 0 ? root : bones[meta.parents[k]]).addChild(b));
  const inverse = new Float32Array(16 * bones.length);
  meta.pivots.forEach(([x, y, z], k) => inverse.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1], 16 * k));
  const skin = doc.createSkin('Gouffre').setSkeleton(root).setInverseBindMatrices(accessor('MAT4', inverse));
  bones.forEach((b) => skin.addJoint(b));
  const hand = doc.createNode('Held').setTranslation(held);
  root.addChild(hand);

  let triangles = 0;
  for (const [name, m] of Object.entries(meta.kinds[kind])) {
    const [dress, only] = DRESS[name], position = read(Float32Array, m.position), pivot = only ? meta.pivots[meta.names.indexOf(only)] : [0, 0, 0];
    for (let i = 0; i < position.length; i++) position[i] -= pivot[i % 3];
    const p = doc.createPrimitive().setMaterial(materials[dress]).setIndices(accessor('SCALAR', read(Uint32Array, m.index)))
      .setAttribute('POSITION', accessor('VEC3', position)).setAttribute('NORMAL', floats('VEC3', m.normal)).setAttribute('TEXCOORD_0', floats('VEC2', m.uv)).setAttribute('COLOR_0', floats('VEC4', m.colour));
    if (dress !== 'glass') p.setAttribute('TANGENT', floats('VEC4', m.tangent));
    const node = doc.createNode(`Gouffre_${name}`).setMesh(doc.createMesh(name).addPrimitive(p));
    if (only) bones[meta.names.indexOf(only)].addChild(node);
    else {
      const w = read(Float32Array, m.weights), whole = new Uint8Array(w.length);
      for (let i = 0; i < w.length; i += 4) {                                                   // whole numbers that add up to 255
        let left = 255, most = 0;
        for (let k = 0; k < 4; k++) {
          left -= whole[i + k] = Math.round(255 * w[i + k]);
          if (w[i + k] > w[i + most]) most = k;
        }
        whole[i + most] += left;
      }
      const joints = read(Uint8Array, m.joints);
      for (let i = 0; i < w.length; i++) if (!whole[i]) joints[i] = 0;
      p.setAttribute('JOINTS_0', accessor('VEC4', joints)).setAttribute('WEIGHTS_0', accessor('VEC4', whole).setNormalized(true));
      root.addChild(node.setSkin(skin));
    }
    triangles += m.triangles;
  }

  let moments = 0;
  const fine = (v) => Math.round(v * 128) / 128;                                             // 8 mm: whole numbers pack better
  for (const [name, c] of Object.entries(meta.clips)) {
    const clip = doc.createAnimation(name), time = read(Float32Array, c.time), n = time.length, times = new Map();
    /** a: n moments of k numbers; rest: what the bone does when no movement moves it. */
    const channel = (node, path, a, k, rest, off) => {
      const keep = needed(time, a, k, off);
      let still = true;
      for (let i = 0; still && i < a.length; i++) still = Math.abs(a[i] - rest[i % k]) < off * 0.5;
      if (still) return;
      const kept = [...keep.keys()].filter((i) => keep[i]), id = kept.join();
      if (!times.has(id)) times.set(id, accessor('SCALAR', Float32Array.from(kept, (i) => time[i])));
      const values = path === 'rotation' ? new Int16Array(4 * kept.length) : new Float32Array(3 * kept.length);
      kept.forEach((i, j) => {
        for (let e = 0; e < (path === 'rotation' ? 4 : 3); e++) values[j * (path === 'rotation' ? 4 : 3) + e] = path === 'rotation' ? Math.round(32767 * a[4 * i + e]) : path === 'scale' ? a[i] : fine(a[3 * i + e]);
      });
      const s = doc.createAnimationSampler().setInput(times.get(id)).setOutput(accessor(path === 'rotation' ? 'VEC4' : 'VEC3', values).setNormalized(path === 'rotation')).setInterpolation('LINEAR');
      clip.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(s));
      moments += kept.length;
    };
    const P = read(Float32Array, c.place), Q = read(Float32Array, c.turn), S = read(Float32Array, c.size);
    bones.forEach((b, k) => {
      channel(b, 'translation', P.subarray(3 * n * k, 3 * n * (k + 1)), 3, place[k], close);
      channel(b, 'rotation', Q.subarray(4 * n * k, 4 * n * (k + 1)), 4, turn[k], close / 160);
      channel(b, 'scale', S.subarray(n * k, n * (k + 1)), 1, [size[k]], 1e-3);
    });
    channel(hand, 'translation', read(Float32Array, c.held), 3, held, close);
  }

  await doc.transform(
    reorder({ encoder: MeshoptEncoder, target: 'size' }),
    quantize({ quantizePosition: 16, quantizeNormal: 10, quantizeTexcoord: 14, quantizeColor: 8, quantizeWeight: 8, quantizationVolume: 'scene' }),                                                                      // one skin for all its meshes
  );
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(join(dst, file), doc);
  console.log(file, `${(statSync(join(dst, file)).size / 1e6).toFixed(2)} MB, ${triangles} triangles, ${moments} moments of ${bones.length} bones, pictures`, doc.getRoot().listTextures().map((t) => `${t.getName()} ${(t.getImage().length / 1e3).toFixed(0)} kB`).join(', '));
}

await sharp(join(src, 'grain.png')).webp({ quality: 82, effort: 6 }).toFile(join(dst, 'grain.webp'));                     // the same for both
await sharp(join(src, 'whirl.png')).webp({ quality: 88, effort: 6, smartSubsample: true }).toFile(join(dst, 'whirl.webp'));
await sharp(join(src, 'banks.png')).webp({ quality: 90, effort: 6, smartSubsample: true }).toFile(join(dst, 'banks.webp'));
const only = process.argv[4];
if (only !== 'phone') await pack('computer', 1, 0.10, 'gouffre.glb');
if (only !== 'computer') await pack('phone', 0.5, 0.35, 'gouffre_light.glb');
