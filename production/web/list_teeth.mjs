// The teeth down the throat of the sandworm, for phones: the light file of Blender stops after the first rows. Reads
// them in the whole file, as the site does, and writes them in a short list, src/experience/worm/throat.bin. To run
// again when a new worm comes from Blender. Node 22.18 or later.
//   npm run assets:teeth
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { NAMES, ROOTS, WORTH, read } from '../../src/experience/worm/Teeth.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

/** The teeth of a file, row after row, metres from the first joint at rest: each file counts in units of its own. */
async function teeth(file) {
  const document = await io.read(join(root, 'public/assets/models/sandworm', file));
  const node = document.getRoot().listNodes().find((n) => n.getMesh()?.getName() === 'Worm_Teeth');
  const [piece] = node.getMesh().listPrimitives();
  const numbers = (a) => new THREE.BufferAttribute(a.getArray(), a.getElementSize(), a.getNormalized());
  const geometry = new THREE.BufferGeometry().setIndex(numbers(piece.getIndices()));
  for (const [name, from] of Object.entries({ position: 'POSITION', color: 'COLOR_0', skinIndex: 'JOINTS_0', skinWeight: 'WEIGHTS_0' })) geometry.setAttribute(name, numbers(piece.getAttribute(from)));
  geometry.morphAttributes.position = piece.listTargets().map((t) => numbers(t.getAttribute('POSITION')));
  const work = read(geometry);
  let step = work.next();
  while (!step.done) step = work.next();
  const joint = new THREE.Matrix4().fromArray(node.getSkin().getInverseBindMatrices().getElement(0, []));
  const v = new THREE.Vector3();
  for (const row of step.value)
    for (const name of ROOTS)
      for (let i = 0; i < row[name].length; i += 4) {
        v.fromArray(row[name], i).applyMatrix4(joint).toArray(row[name], i);
        row[name][i + 3] *= joint.getMaxScaleOnAxis();
      }
  return step.value;
}

const [whole, light] = [await teeth('sandworm.glb'), await teeth('sandworm_light.glb')];
const count = (row) => row.aOwn.length / 4;
const same = (a, b) => count(a) === count(b) && a.aRoot0.every((x, i) => Math.abs(x - b.aRoot0[i]) < 0.1);
if (whole.length !== light.length + 1 || !light.every((row, i) => same(row, whole[i]))) throw new Error(`The light file no longer holds the first rows, and nothing else: ${light.map(count)} teeth out of ${whole.map(count)}`);
const throat = whole.at(-1);
const list = Int16Array.from(NAMES.flatMap((name) => [...throat[name]].map((x) => Math.round(x / WORTH[name]))));
NAMES.forEach((name, k) => throat[name].forEach((x, i) => {
  if (Math.abs(list[k * throat[name].length + i] * WORTH[name] - x) > WORTH[name]) throw new Error(`${name}: ${x} is out of reach`);
}));
writeFileSync(join(root, 'src/experience/worm/throat.bin'), new Uint8Array(list.buffer));
console.log(`${count(throat)} teeth down the throat, ${(list.byteLength / 1e3).toFixed(0)} kB; ${light.map(count).join(' + ')} in the light file`);
