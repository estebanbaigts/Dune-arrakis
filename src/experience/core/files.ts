import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import list, { type PackEntry } from 'virtual:packs';
import { download, pause } from './download';
import { Pack } from './Pack';

/** Times a file is asked for before giving up, and once its pack was already asked for in vain. */
const TRIES = 6;
const LAST_TRIES = 3;
/** What the visitor does not wait for is asked for again until the connection comes back. */
const PATIENCE = 40;

/** Where the files of the world are, whatever the page they are read from. */
const BASE = `${import.meta.env.BASE_URL}assets/`;
const TYPES: Record<string, string> = { png: 'image/png', webp: 'image/webp', json: 'application/json' };

/** The pack each file is in, for the device in use. */
const inPack = new Map<string, PackEntry>();
const packs = new Map<PackEntry, Pack>();
const heard = new Set<() => void>();

function open(entry: PackEntry) {
  let pack = packs.get(entry);
  if (!pack) packs.set(entry, (pack = new Pack(BASE, entry, () => heard.forEach((f) => f()))));
  return pack;
}

/**
 * Starts the downloads the first picture waits for, all at once. `onShare`
 * follows them byte after byte, from 0 to 1. False without packs: nothing to follow.
 */
export function prepare(device: 'phone' | 'computer', onShare: (share: number) => void) {
  inPack.clear();
  packs.clear();
  heard.clear();
  for (const entry of list) if (entry.device === 'both' || entry.device === device) for (const [name] of entry.files) inPack.set(name, entry);
  return ahead('opening', onShare);
}

/** Starts the downloads of a chapter, all at once, and follows them until they are over: what comes after is not its concern. */
export function ahead(when: PackEntry['when'], onShare: (share: number) => void) {
  const own = [...new Set(inPack.values())].filter((e) => e.when === when).map(open);
  const size = own.reduce((n, p) => n + p.size, 0);
  const tell = () => {
    const share = own.reduce((n, p) => n + p.got, 0) / size;
    if (share >= 1) heard.delete(tell);
    onShare(Math.min(1, share));
  };
  if (own.length) heard.add(tell);
  return own.length > 0;
}

/**
 * Every file of the world goes through here: out of its pack if it has one, on
 * its own otherwise, or if the pack is lost. A request can fail on the way: it is
 * made again, a little later each time, instead of ending the journey. A file
 * that arrives broken (an error page in place of a model) counts as not arrived.
 */
async function bring<T>(url: string, read: (file: Blob) => Promise<T>, patient = false): Promise<T> {
  const name = url.startsWith(BASE) ? url.slice(BASE.length) : url;
  const type = TYPES[name.split('.').pop()!] ?? '';
  const entry = inPack.get(name);
  if (entry) {
    try {
      return await read(new Blob([await open(entry).read(name)], { type }));
    } catch (e) {
      console.warn(`${name} did not come out of ${entry.file}`, e);
    }
  }
  const tries = patient ? PATIENCE : entry ? LAST_TRIES : TRIES;
  for (let i = 0; ; i++) {
    try {
      const parts: Uint8Array<ArrayBuffer>[] = [];
      await download(url, (part) => parts.push(part), { again: i > 0 });
      return await read(new Blob(parts, { type }));
    } catch (e) {
      if (i === tries - 1) throw new Error(`${name.split('/').pop()}: ${e instanceof Error ? e.message : String(e)}`);
      await pause(i);
    }
  }
}

export const json = <T>(url: string) => bring(url, async (file) => JSON.parse(await file.text()) as T);

/** Numbers without a header: only their count tells whether they all arrived. */
async function counted(length: number, file: Promise<ArrayBuffer>) {
  const { byteLength } = await file;
  if (byteLength !== length) throw new Error(`${byteLength} bytes instead of ${length}`);
  return file;
}

export const bytes = (url: string, length: number) => bring(url, (file) => counted(length, file.arrayBuffer()));

/** As it is: whoever reads it will know if it is broken. */
export const raw = (url: string, patient = false) => bring(url, (file) => file.arrayBuffer(), patient);

/** The same, compressed with zlib. */
export const inflated = (url: string, length: number) =>
  bring(url, (file) => counted(length, new Response(file.stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()));

/** The image element cannot ask twice, so it is given a picture already downloaded. */
export const picture = (url: string) =>
  bring(url, async (file) => {
    const local = URL.createObjectURL(file);
    try {
      return await new THREE.TextureLoader().loadAsync(local);
    } finally {
      URL.revokeObjectURL(local);
    }
  });

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

export const model = (url: string, patient = false) =>
  bring(
    url,
    async (file) => {
      const { scene, animations } = await loader.parseAsync(await file.arrayBuffer(), '');
      scene.updateMatrixWorld(true);
      return { scene, animations, bytes: file.size };
    },
    patient,
  );
