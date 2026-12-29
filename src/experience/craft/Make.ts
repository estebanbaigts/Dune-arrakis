import * as THREE from 'three';
import { model } from '../core/files';
import { breathe } from '../core/gently';

type Vec = [number, number, number];
type Side = 'L' | 'R';
/** What Blender measured on it: metres, x to its left, y up, z ahead, from its heart. */
export interface Info {
  marks: Record<`${'muzzle' | 'jet' | 'sole'}_${Side}` | 'seat' | 'eye' | 'centre', Vec>;
  jet: { way: Vec; radius: number };
  size: { open: number; perched: number; dive: number; long: number; stands: number; belly: number; top: number };
  leg: { hip: Vec; thigh: number; shin: number; ankle: Vec; sole: number; rest: { thigh: Vec; shin: Vec } };
  /** how much their load bends the wings at rest */
  load: number;
}

/** The moves of the wings and of the legs: those of one kind move the same bones. */
export const MOVES = { wings: ['wake', 'beat', 'glide', 'dive', 'brake'], legs: ['legs_tucked', 'legs_reach', 'legs_stand'] } as const;
export type Kind = keyof typeof MOVES;
export type Move = (typeof MOVES)[Kind][number];

/** One of them, read at even moments. */
export interface Clip {
  seconds: number;
  count: number;
  /** for each moment, bone after bone: how it is turned, where it is from the one that carries it */
  turns: Float32Array;
  places: Float32Array;
  /** for each moment: how much the left wing and the right one bend under what they carry */
  loads: Float32Array;
}

/** What a piece of it is made of. */
export type Matter = 'metal' | 'throat' | 'inside' | 'eye' | 'jets' | 'embers' | 'mark' | 'glass';
export interface Piece {
  geometry: THREE.BufferGeometry;
  matter: Matter;
  from: THREE.MeshStandardMaterial;
  near: boolean;
  wing: Side | null;
}

const NONE = /^martinet_(throat|inside|eye|jets|embers|mark|glass)$/;

/** The martinet as Blender made it: as many as one likes may look like it. */
export class Make {
  readonly info: Info;
  readonly names: string[];
  /** which one carries each bone, -1: the hull itself; in which order they are to be gone through */
  readonly parents: Int16Array;
  readonly order: Int16Array;
  /** where each bone is from the one that carries it, and from the heart, wings open and legs in; none is turned */
  readonly pins: Float32Array;
  readonly heads: Float32Array;
  /** from the numbers its points are written in to metres from each bone: how large, how far */
  readonly scale: number;
  readonly binds: Float32Array;
  readonly moved: Record<Kind, Int16Array>;
  readonly clips: Record<Move, Clip>;
  readonly pieces: Piece[] = [];
  private readonly pictures: THREE.Texture[] = [];

  static async load(base: string, phone: boolean) {
    const { scene, animations, bytes } = await model(`${base}/martinet${phone ? '_light' : ''}.glb`);
    return new Make(scene.getObjectByName('martinet')!, animations, bytes, phone);
  }

  private constructor(root: THREE.Object3D, animations: THREE.AnimationClip[], readonly bytes: number, phone: boolean) {
    this.info = root.userData as Info;
    root.removeFromParent();
    let skeleton: THREE.Skeleton | null = null;
    root.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh) return;
      skeleton ??= mesh.skeleton;
      const size = mesh.parent === root ? mesh.name : mesh.parent!.name;
      const from = mesh.material as THREE.MeshStandardMaterial;
      const wing = (/^wing_([LR])_/.exec(size)?.[1] ?? null) as Side | null;
      const { geometry } = mesh;
      // the one shape the wings take: read as any other number of a point
      const bent = geometry.morphAttributes.position?.[0];
      if (wing && !bent) throw new Error(`${size} does not bend`);
      if (bent) geometry.setAttribute('bent', bent);
      geometry.morphAttributes = {};
      this.pieces.push({ geometry, matter: (NONE.exec(from.name)?.[1] ?? 'metal') as Matter, from, near: size.endsWith('_near'), wing });
      for (const t of [from.map, from.normalMap, from.roughnessMap, from.emissiveMap]) {
        if (!t || this.pictures.includes(t)) continue;
        t.anisotropy = phone ? 2 : 6;
        this.pictures.push(t);
      }
    });
    const { bones, boneInverses } = skeleton! as THREE.Skeleton;
    this.names = bones.map((b) => b.name);
    this.parents = Int16Array.from(bones, (b) => bones.indexOf(b.parent as THREE.Bone));
    const deep = (i: number): number => (i < 0 ? 0 : 1 + deep(this.parents[i]));
    this.order = Int16Array.from(bones.map((_, i) => i).sort((a, b) => deep(a) - deep(b)));
    this.pins = Float32Array.from(bones.flatMap((b) => b.position.toArray()));
    this.heads = new Float32Array(this.pins.length);
    for (const i of this.order) for (let k = 0; k < 3; k++) this.heads[3 * i + k] = this.pins[3 * i + k] + (this.parents[i] < 0 ? 0 : this.heads[3 * this.parents[i] + k]);
    this.scale = boneInverses[0].elements[0];
    this.binds = Float32Array.from(boneInverses.flatMap(({ elements: e }) => {
      if (Math.abs(e[0] - this.scale) + Math.abs(e[5] - this.scale) + Math.abs(e[10] - this.scale) + Math.abs(e[1]) + Math.abs(e[2]) + Math.abs(e[6]) > 1e-4) throw new Error('a bone is turned at rest');
      return [e[12], e[13], e[14]];
    }));

    const clip = (name: string) => animations.find((a) => a.name === name)!;
    const kinds = Object.entries(MOVES) as [Kind, readonly Move[]][];
    this.moved = {} as Record<Kind, Int16Array>;
    this.clips = {} as Record<Move, Clip>;
    for (const [kind, moves] of kinds) {
      const all = new Set(moves.flatMap((m) => clip(m).tracks.map((t) => this.names.indexOf(t.name.split('.')[0]))));
      all.delete(-1);
      this.moved[kind] = Int16Array.from(all);
      for (const m of moves) this.clips[m] = this.read(clip(m), this.moved[kind]);
    }
  }

  private read(clip: THREE.AnimationClip, bones: Int16Array): Clip {
    const count = Math.max(...clip.tracks.map((t) => t.times.length));
    const [turns, places, loads] = [new Float32Array(4 * count * bones.length), new Float32Array(3 * count * bones.length), new Float32Array(2 * count)];
    const at = (track: THREE.KeyframeTrack | undefined, i: number) =>
      track && ((track as unknown as { createInterpolant(): THREE.Interpolant }).createInterpolant().evaluate((clip.duration * i) / (count - 1)) as ArrayLike<number>);
    const track = (name: string) => clip.tracks.find((t) => t.name === name);
    bones.forEach((b, k) => {
      const [turn, place] = [track(`${this.names[b]}.quaternion`), track(`${this.names[b]}.position`)];
      for (let i = 0; i < count; i++) {
        turns.set(at(turn, i) ?? [0, 0, 0, 1], 4 * (i * bones.length + k));
        places.set(at(place, i) ?? this.pins.subarray(3 * b, 3 * b + 3), 3 * (i * bones.length + k));
      }
    });
    for (const [k, side] of (['L', 'R'] as const).entries()) {
      const bends = clip.tracks.find((t) => t.name.startsWith(`wing_${side}_`) && t.name.endsWith('.morphTargetInfluences'));
      for (let i = 0; i < count; i++) loads[2 * i + k] = at(bends, i)?.[0] ?? 0;
    }
    return { seconds: clip.duration, count, turns, places, loads };
  }

  bone(name: string) {
    const i = this.names.indexOf(name);
    if (i < 0) throw new Error(`no bone ${name}`);
    return i;
  }

  /** Its pictures go to the graphics card, one at a time: the visit goes on. */
  async send(renderer: THREE.WebGLRenderer) {
    for (const t of this.pictures) {
      renderer.initTexture(t);
      await breathe();
    }
  }

  dispose() {
    for (const t of this.pictures) t.dispose();
    for (const p of this.pieces) p.geometry.dispose();
  }
}
