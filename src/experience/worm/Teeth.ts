import * as THREE from 'three';

/**
 * The teeth, cut again. The file holds every one of them, but with a few points only: enough to know where it is
 * planted, how it is turned, how long it is and where it broke. Their shape is the one Blender gives them
 * (worm_body.blade): here it is as fine as the eye can ask for.
 */

/** Points up to its tip, points across one of its two faces, from near and from afar: the first rows, those behind them, those down the throat. */
const FINE = [[18, 6], [11, 5], [7, 4]] as const;
const COARSE = [[6, 3], [4, 2], [3, 2]] as const;
/** The mouth wide open, half open, shut. */
const STATES = 3;
/** One that never broke. */
const WHOLE = 2;

/** A blade one unit long, at that share of it: half its width, half its thickness, how far it bends, how high it is there. */
const blade = (t: number) => {
  const wide = 0.1 * Math.max(1 - t ** 1.6, 0) ** 0.8 * (1 + 0.45 * Math.exp(-9 * t)) + 0.0012;
  return { wide, thick: wide * (0.66 - 0.24 * t), bend: 0.3 * t * t, high: t - 0.1 * t ** 3 };
};
/** Two faces that meet in two edges: `a` goes round it. */
const around = (t: number, a: number) => {
  const { wide, thick, bend, high } = blade(t);
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return [wide * Math.sign(c) * Math.abs(c) ** 0.9, thick * Math.sign(s) * Math.abs(s) ** 1.35 + bend, high] as const;
};
const FOOT = blade(0);
const TIP = blade(1);

type Vec = readonly [number, number, number];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const half = (a: Vec, b: Vec): Vec => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec): Vec => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** The points of a blade, its facets from near, then from afar. */
function cut(kind: number) {
  const [points, normals, places, facets] = [[], [], [], []] as number[][];
  const lots: { start: number; count: number }[] = [];
  for (const [high, across] of [FINE[kind], COARSE[kind]]) {
    const start = facets.length;
    for (const face of [0, 1]) {
      const first = points.length / 3;
      for (let i = 0; i <= high; i++) {
        const t = 1 - (1 - i / high) ** 1.25; // it curves in the most near its point
        for (let k = 0; k <= across; k++) {
          const a = Math.PI * (face + k / across);
          points.push(...around(t, a));
          // each face has its own light up to the edge
          const near = Math.PI * (face + Math.min(Math.max(k / across, 0.13), 0.87));
          const low = Math.min(Math.max(t, 0.002), 0.97);
          const side = sub(around(low, near + 0.02), around(low, near - 0.02));
          const up = sub(around(low + 0.002, near), around(low - 0.002, near));
          normals.push(...unit(cross(side, up)));
          places.push(Math.cos(a), t);
          if (i < high && k < across) {
            const p = first + i * (across + 1) + k;
            facets.push(p, p + 1, p + across + 1, p + 1, p + across + 2, p + across + 1);
          }
        }
      }
    }
    lots.push({ start, count: facets.length - start });
  }
  return { points, normals, places, facets, lots };
}

/** The colour of the crystal under the light, in red, from what is left of its blue: Blender wrote the two multiplied by how much of the open air is seen from there. */
const bare = (blue: number) => (blue < 0.4167 ? 0.34 + (0.26 * (0.34 * blue - 0.07)) / Math.max(0.18 - 0.26 * blue, 1e-3) : 0.6 + 0.14 * Math.min((0.6 * blue - 0.25) / (0.29 - 0.14 * blue), 1));

/** One half of a tooth of the file: its points, those along its foot from one edge to the other, those it shares with the other half. */
interface Half {
  points: number[];
  foot: number[];
  shared: Set<number>;
}

/** Finds the halves of the teeth in the mesh, two by two. */
function* sort({ index, attributes }: THREE.BufferGeometry): Generator<void, [Half, Half][]> {
  const { position } = attributes;
  const n = position.count;
  const up = Uint32Array.from({ length: n }, (_, i) => i);
  const root = (i: number) => {
    while (up[i] !== i) i = up[i] = up[up[i]];
    return i;
  };
  const corners = index!.array;
  for (let i = 0; i < corners.length; i += 3) for (const k of [1, 2]) up[root(corners[i + k])] = root(corners[i]);
  yield;
  const groups = new Map<number, { points: number[]; facets: number[] }>();
  for (let i = 0; i < n; i++) {
    const r = root(i);
    if (!groups.has(r)) groups.set(r, { points: [], facets: [] });
    groups.get(r)!.points.push(i);
  }
  for (let i = 0; i < corners.length; i++) groups.get(root(corners[i]))!.facets.push(corners[i]);
  yield;
  // the two halves meet along their edges, at the very same places: whole numbers in the file
  const step = (x: number) => Math.round(x * 32767) + 32768;
  const place = (i: number) => (step(position.getX(i)) * 65536 + step(position.getY(i))) * 65536 + step(position.getZ(i));
  const at = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const key = place(i);
    if (at.has(key)) at.get(key)!.push(i);
    else at.set(key, [i]);
    if (i % 8000 === 0) yield;
  }
  const pairs: [Half, Half][] = [];
  const done = new Set<number>();
  for (const [r, { points }] of groups) {
    if (done.has(r)) continue;
    const met = new Map<number, number>();
    for (const i of points) for (const j of at.get(place(i))!) if (root(j) !== r) met.set(root(j), (met.get(root(j)) ?? 0) + 1);
    const other = [...met].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (other === undefined) continue;
    done.add(r).add(other);
    const whole = [r, other].map((q): Half => {
      const { points: own, facets } = groups.get(q)!;
      const shared = new Set(own.filter((i) => at.get(place(i))!.some((j) => root(j) === (q === r ? other : r))));
      // the open border of a half: its foot, and the two edges up to the point
      const sides = new Map<number, [number, number]>();
      for (let i = 0; i < facets.length; i += 3)
        for (let k = 0; k < 3; k++) {
          const [a, b] = [facets[i + k], facets[i + ((k + 1) % 3)]];
          const key = Math.min(a, b) * n + Math.max(a, b);
          if (!sides.delete(key)) sides.set(key, [a, b]);
        }
      const next = new Map([...sides.values()]);
      const before = new Map([...sides.values()].map(([a, b]) => [b, a]));
      const foot = own.filter((i) => next.has(i) && !shared.has(i)).slice(0, 1);
      if (foot.length) {
        while (!shared.has(foot[0]) && foot.length < own.length) foot.unshift(before.get(foot[0])!);
        while (!shared.has(foot[foot.length - 1]) && foot.length < own.length) foot.push(next.get(foot[foot.length - 1])!);
      }
      return { points: own, foot, shared };
    });
    if (whole.every((h) => h.foot.length > 2)) pairs.push(whole as [Half, Half]);
    if (pairs.length % 60 === 0) yield;
  }
  return pairs;
}

/** What is known of a tooth, for a graphics card: where it is planted and how long it is, how it is turned, for each state of the mouth. */
export const NAMES = ['aRoot0', 'aRoot1', 'aRoot2', 'aTurn0', 'aTurn1', 'aTurn2', 'aOwn', 'aAir0', 'aAir1', 'skinIndex', 'skinWeight'] as const;
/** The teeth of the first rows, of those behind them, or of the throat: four numbers under each name for each of them. */
export type Row = Record<(typeof NAMES)[number], Float32Array>;
/** Where they are planted, and their length. */
export const ROOTS = ['aRoot0', 'aRoot1', 'aRoot2'] as const;
/** What a whole number is worth in a list of teeth: metres, shares of a turn, of the light, of the pull of a joint. */
export const WORTH: Readonly<Record<(typeof NAMES)[number], number>> = {
  aRoot0: 0.025, aRoot1: 0.025, aRoot2: 0.025, aTurn0: 1 / 32767, aTurn1: 1 / 32767, aTurn2: 1 / 32767,
  aOwn: 1 / 8192, aAir0: 1 / 32767, aAir1: 1 / 32767, skinIndex: 1, skinWeight: 1 / 32767,
};

/** Reads such a list (production/web/list_teeth.mjs), one name after the other, metres from the first joint at rest: `joint` goes there from the units of the mesh. */
function listed(list: ArrayBuffer, joint: THREE.Matrix4): Row {
  const all = new Int16Array(list);
  const n = all.length / NAMES.length;
  const row = Object.fromEntries(NAMES.map((name, i) => [name, Float32Array.from(all.subarray(i * n, (i + 1) * n), (x) => x * WORTH[name])])) as Row;
  const back = joint.clone().invert();
  const scale = back.getMaxScaleOnAxis();
  const v = new THREE.Vector3();
  for (const name of ROOTS)
    for (let i = 0; i < n; i += 4) {
      v.fromArray(row[name], i).applyMatrix4(back).toArray(row[name], i);
      row[name][i + 3] *= scale;
    }
  return row;
}

/** Reads the teeth of a mesh, row after row. */
export function* read(geometry: THREE.BufferGeometry): Generator<void, Row[]> {
  const { attributes, morphAttributes } = geometry;
  const { position, color, skinIndex, skinWeight } = attributes;
  const pairs = yield* sort(geometry);
  const sizes = [...new Set(pairs.map(([a]) => a.points.length))].sort((a, b) => b - a);
  const rows: Row[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  for (const [kind, size] of sizes.entries()) {
    const own = pairs.filter(([a]) => a.points.length === size);
    const data = Object.fromEntries(NAMES.map((name) => [name, new Float32Array(4 * own.length)])) as Row;
    for (const [i, halves] of own.entries()) {
      const where = (p: number, state: number): Vec => {
        const d = state ? morphAttributes.position![state - 1] : null;
        return [position.getX(p) + (d?.getX(p) ?? 0), position.getY(p) + (d?.getY(p) ?? 0), position.getZ(p) + (d?.getZ(p) ?? 0)];
      };
      const [a, b] = halves;
      const middle = ({ foot }: Half) => foot[(foot.length - 1) / 2];
      const ends = [a.foot[0], a.foot[a.foot.length - 1]];
      const root = half(where(ends[0], 0), where(ends[1], 0));
      const far = (p: number) => Math.hypot(...sub(where(p, 0), root));
      const tip = [...a.shared].reduce((p, r) => (far(r) > far(p) ? r : p));
      // it bends towards its round face; its point is up
      const reach = sub(where(tip, 0), root);
      const sides = [middle(b), middle(a)];
      if (dot(reach, sub(where(sides[1], 0), where(sides[0], 0))) < 0) sides.reverse();
      const right = cross(sub(where(ends[1], 0), where(ends[0], 0)), sub(where(sides[1], 0), where(sides[0], 0)));
      if (dot(right, reach) < 0) ends.reverse();
      let broke = WHOLE;
      for (let state = 0; state < STATES; state++) {
        const [from, to] = [where(ends[0], state), where(ends[1], state)];
        const x = unit(sub(to, from));
        const y0 = sub(where(sides[1], state), where(sides[0], state));
        const k = dot(x, y0);
        const y = unit([y0[0] - k * x[0], y0[1] - k * x[1], y0[2] - k * x[2]]);
        const z = cross(x, y);
        const foot = half(from, to);
        const long = Math.hypot(...sub(to, from)) / (2 * FOOT.wide);
        data[NAMES[state]].set([...foot, long], 4 * i);
        m.set(x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, 0, 0, 0, 1);
        q.setFromRotationMatrix(m);
        const turn = data[NAMES[STATES + state]];
        const first = data.aTurn0;
        const same = first[4 * i] * q.x + first[4 * i + 1] * q.y + first[4 * i + 2] * q.z + first[4 * i + 3] * q.w;
        if (state && same < 0) q.set(-q.x, -q.y, -q.z, -q.w);
        turn.set([q.x, q.y, q.z, q.w], 4 * i);
        if (state) continue;
        const high = dot(sub(where(tip, 0), foot), z) / long;
        if (high < TIP.high - 0.03) broke = high;
        // how much of the open air each face sees, from its foot to its point
        const front = dot(sub(where(middle(a), 0), where(middle(b), 0)), y) > 0 ? a : b;
        for (const face of halves) {
          const seen = face.points
            .map((p) => {
              const r = color.getX(p);
              return [dot(sub(where(p, 0), foot), z) / long / TIP.high, Math.min(r / bare(color.getZ(p) / Math.max(r, 1e-3)), 1)] as const;
            })
            .sort((c, d) => c[0] - d[0]);
          const at = (t: number) => {
            let [much, all] = [0, 0];
            for (const [h, v] of seen) {
              const w = 1e-4 + Math.max(0, 1 - Math.abs(h - t) / 0.34);
              much += w * v;
              all += w;
            }
            return much / all;
          };
          data[face === front ? 'aAir0' : 'aAir1'].set([at(0), at(1 / 3), at(2 / 3), at(1)], 4 * i);
        }
      }
      const luck = (k: number) => {
        const s = Math.sin(12.9898 * (i + 1) + 78.233 * (kind + 1) + 37.719 * k) * 43758.5453;
        return s - Math.floor(s);
      };
      data.aOwn.set([luck(0), broke, 0.35 * (2 * luck(1) - 1), kind], 4 * i);
      const p = a.foot[0];
      data.skinIndex.set([skinIndex.getX(p), skinIndex.getY(p), skinIndex.getZ(p), skinIndex.getW(p)], 4 * i);
      data.skinWeight.set([skinWeight.getX(p), skinWeight.getY(p), skinWeight.getZ(p), skinWeight.getW(p)], 4 * i);
      if (i % 30 === 29) yield;
    }
    rows.push(data);
    yield;
  }
  return rows;
}

export class Teeth {
  readonly meshes: THREE.SkinnedMesh[] = [];
  /** how many there are */
  count = 0;
  private readonly lots: { start: number; count: number }[][] = [];

  /** `mesh`: those of the file, which stay to cast its shadow; `throat`: a list of those that it does not hold. */
  static *plant(mesh: THREE.SkinnedMesh, material: THREE.Material, throat: ArrayBuffer | null): Generator<void, Teeth> {
    const teeth = new Teeth();
    const rows = yield* read(mesh.geometry);
    if (throat) rows.push(listed(throat, mesh.skeleton.boneInverses[0]));
    for (const [kind, data] of rows.entries()) {
      const count = data.aOwn.length / 4;
      const { points, normals, places, facets, lots } = cut(kind);
      yield;
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(places, 2));
      g.setIndex(facets);
      for (const name of NAMES) g.setAttribute(name, name === 'skinIndex' ? new THREE.InstancedBufferAttribute(Uint16Array.from(data[name]), 4) : new THREE.InstancedBufferAttribute(data[name], 4));
      g.instanceCount = count;
      const whole = new THREE.SkinnedMesh(g, material);
      whole.name = `Teeth_${kind}`;
      whole.bind(mesh.skeleton, mesh.bindMatrix);
      whole.frustumCulled = false;
      whole.renderOrder = -1;
      teeth.meshes.push(whole);
      teeth.lots.push(lots);
      teeth.count += count;
      yield;
    }
    teeth.near(true);
    return teeth;
  }

  /** As fine as they can be, or as they need to be from afar. */
  near(near: boolean) {
    this.meshes.forEach((m, i) => {
      const { start, count } = this.lots[i][near ? 0 : 1];
      m.geometry.setDrawRange(start, count);
    });
  }

  dispose() {
    for (const m of this.meshes) m.geometry.dispose();
  }
}
