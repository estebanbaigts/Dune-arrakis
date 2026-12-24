// The sandworm as the browser gets it.
//   node production/blender/scripts/pack_sandworm.mjs <dir written by export_sandworm.py> [where the .glb go]
//
//   sandworm.glb         for computers
//   sandworm_light.glb   for phones, and for computers when it is far away
//
// Needs, from npm: @gltf-transform/core, extensions and functions 4.5, meshoptimizer 1.3, sharp 0.35.
// Standard glTF: skin, two shapes for the mouth, movements by name. Compressed with meshopt, pictures in WebP.
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP, KHRMaterialsEmissiveStrength, KHRMaterialsSpecular } from '@gltf-transform/extensions';
import { quantize, reorder, resample } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const [src, dst = src] = process.argv.slice(2);
mkdirSync(dst, { recursive: true });
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const meta = JSON.parse(readFileSync(join(src, 'worm.json')));
const bin = readFileSync(join(src, 'worm.bin'));
const read = (Kind, [at, n]) => new Kind(bin.buffer.slice(bin.byteOffset + at, bin.byteOffset + at + n * Kind.BYTES_PER_ELEMENT));

/** kind: which meshes; size: pictures, pixels a side. */
async function pack(kind, size, file) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  doc.createExtension(EXTTextureWebP).setRequired(true);
  const accessor = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const floats = (type, where) => accessor(type, read(Float32Array, where));

  const picture = async (name, side, options) => {
    const data = await sharp(join(src, `${name}.png`)).resize(side, side, { kernel: 'mitchell' }).webp({ effort: 6, smartSubsample: true, ...options }).toBuffer();
    return doc.createTexture(name).setImage(new Uint8Array(data)).setMimeType('image/webp').setURI(`${name}.webp`);
  };
  const LINEAR = 9729, MIPS = 9987, REPEAT = 10497, CLAMP = 33071;
  const wrap = (info) => info.setWrapS(REPEAT).setWrapT(CLAMP).setMagFilter(LINEAR).setMinFilter(MIPS);
  const dull = doc.createExtension(KHRMaterialsSpecular).createSpecular().setSpecularFactor(0.5);             // half the shine of plastic, as in Blender
  const hide = async (name, material) => {
    material.setExtension('KHR_materials_specular', dull);
    material.setBaseColorTexture(await picture(`${name}_colour`, size, { quality: 86, alphaQuality: 70 })).setNormalTexture(await picture(`${name}_normal`, size, { quality: 86 })).setMetallicFactor(0);
    const rough = await picture(`${name}_rough`, size / 2, { quality: 90 });                         // red: how much open air is seen; green: roughness; blue: how high the ring in front stands
    material.setOcclusionTexture(rough).setMetallicRoughnessTexture(rough);
    for (const info of [material.getBaseColorTextureInfo(), material.getNormalTextureInfo(), material.getOcclusionTextureInfo(), material.getMetallicRoughnessTextureInfo()]) wrap(info);
    return material;
  };
  const body = await hide('rings', doc.createMaterial('Worm_Hide'));
  const head = (await hide('head', doc.createMaterial('Worm_Head'))).setEmissiveTexture(await picture('head_embers', size / 4, { quality: 75 })).setEmissiveFactor([1.0, 0.2, 0.035]);
  wrap(head.getEmissiveTextureInfo());
  head.setExtension('KHR_materials_emissive_strength', doc.createExtension(KHRMaterialsEmissiveStrength).createEmissiveStrength().setEmissiveStrength(0.55));
  const crystal = doc.createMaterial('Worm_Crystal').setMetallicFactor(0).setRoughnessFactor(0.11);

  const scene = doc.createScene('Sandworm');
  const root = doc.createNode('Sandworm');
  scene.addChild(root);
  const bones = meta.bones.map((z, k) => doc.createNode(`Bone_${String(k).padStart(2, '0')}`).setTranslation([0, 0, z]));
  bones.forEach((b) => root.addChild(b));
  const inverse = new Float32Array(16 * bones.length);
  meta.bones.forEach((z, k) => inverse.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -z, 1], 16 * k));
  const skin = doc.createSkin('Worm').setSkeleton(root).setInverseBindMatrices(accessor('MAT4', inverse));
  bones.forEach((b) => skin.addJoint(b));

  const mouths = [];
  let triangles = 0;
  for (const [name, m] of Object.entries(meta.kinds[kind])) {
    const p = doc.createPrimitive().setMaterial(name === 'Worm_Head' ? head : name === 'Worm_Teeth' ? crystal : body).setIndices(accessor('SCALAR', read(Uint32Array, m.index)))
      .setAttribute('POSITION', floats('VEC3', m.position)).setAttribute('NORMAL', floats('VEC3', m.normal)).setAttribute('JOINTS_0', accessor('VEC4', read(Uint8Array, m.joints)));
    const w = read(Float32Array, m.weights), whole = new Uint8Array(w.length);
    for (let i = 0; i < w.length; i += 4) {                                                       // whole numbers that add up to 255
      let left = 255, most = 0;
      for (let k = 0; k < 4; k++) {
        left -= whole[i + k] = Math.round(255 * w[i + k]);
        if (w[i + k] > w[i + most]) most = k;
      }
      whole[i + most] += left;
    }
    p.setAttribute('WEIGHTS_0', accessor('VEC4', whole).setNormalized(true));
    if (m.uv) p.setAttribute('TEXCOORD_0', floats('VEC2', m.uv));
    if (m.tangent) p.setAttribute('TANGENT', floats('VEC4', m.tangent));
    if (m.colour) p.setAttribute('COLOR_0', floats('VEC3', m.colour));
    m.shapes.forEach((s, k) => p.addTarget(doc.createPrimitiveTarget(['half_open', 'shut'][k]).setAttribute('POSITION', floats('VEC3', s.position)).setAttribute('NORMAL', floats('VEC3', s.normal))));
    const mesh = doc.createMesh(name).addPrimitive(p);
    const node = doc.createNode(name).setMesh(mesh).setSkin(skin);
    if (m.shapes.length) {
      mesh.setWeights([0, 0]).setExtras({ targetNames: ['half_open', 'shut'] });
      mouths.push(node);
    }
    root.addChild(node);
    triangles += m.triangles;
  }

  for (const [name, c] of Object.entries(meta.clips)) {
    const clip = doc.createAnimation(name), time = floats('SCALAR', c.time), n = c.time[1];
    const channel = (node, path, output) => {
      const s = doc.createAnimationSampler().setInput(time).setOutput(output).setInterpolation('LINEAR');
      clip.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(s));
    };
    const place = read(Float32Array, c.place), turn = read(Float32Array, c.turn), mouth = floats('SCALAR', c.mouth);
    bones.forEach((b, k) => {
      channel(b, 'translation', accessor('VEC3', place.slice(3 * n * k, 3 * n * (k + 1))));
      channel(b, 'rotation', accessor('VEC4', turn.slice(4 * n * k, 4 * n * (k + 1))));
    });
    mouths.forEach((m) => channel(m, 'weights', mouth));
  }

  await doc.transform(
    resample({ tolerance: 1e-4 }),
    reorder({ encoder: MeshoptEncoder, target: 'size' }),
    quantize({ quantizePosition: 16, quantizeNormal: 10, quantizeTexcoord: 14, quantizeColor: 8, quantizeWeight: 8, quantizationVolume: 'mesh' }),
  );
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(join(dst, file), doc);
  console.log(file, `${(statSync(join(dst, file)).size / 1e6).toFixed(2)} MB, ${triangles} triangles, pictures`, doc.getRoot().listTextures().map((t) => `${t.getName()} ${(t.getImage().length / 1e3).toFixed(0)} kB`).join(', '));
}

await pack('computer', 2048, 'sandworm.glb');
await pack('phone', 1024, 'sandworm_light.glb');
