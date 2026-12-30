import * as THREE from 'three';
import { deckFragment, holdCastVertex, holdFragment, holdVertex } from '../shaders/hold.glsl';
import { castFragment } from '../shaders/skin.glsl';

// The hold of the Enclume, and what one uses on its deck. In the file of Blender it is only made to be seen from the sand, through
// the gate: from inside one would look at the back of the hull through hollow boxes. So this one is built here, plate by plate,
// and drawn instead. Metres, on the axes of the ship: x to its left, y up, z ahead.

/** The room: half its width, its floor, where its walls begin to lean, how wide and how high it is at the top, from where to where ahead. */
const ROOM = { wide: 5.6, floor: 8.6, leans: 16.4, top: 4.3, high: 19.6, back: -7.2, ahead: 3.9 } as const;
/** What leads to it from the gate, and how far; beyond the slot of the doors, its jambs. */
const LOBBY = { wide: 4.05, leans: 16.4, top: 2.6, high: 19.05, ahead: 14.05, jamb: [15.0, 16.45] } as const;
/** The leaves of its gate, as one sees them from inside: just before those of Blender, with which they slide; how thick. */
const LEAF = { z: 14.12, thick: 0.4 } as const;
/** The platform of its lift: half its width, from where to where. */
const LIFT = { wide: 1.6, back: -6.95, front: -3.7, high: 0.1 } as const;
/** Its stores: how far aside the middle of each shelf is, and where; how much room there is for a box; how many floors. */
const SHELF = { aside: 4.28, at: [1.55, -2.72], long: 4.06, wide: 2.2, floor: 2.06, floors: [[4, 3], [3, 4]] } as const;
/** On the deck: where its helm stands, one is just behind it; where the lift comes out. */
const DECK = { helm: [1.5, 37.12, -3.7], hatch: [1.5, 37.12, -6.95] } as const;

/** What a plate is; the shader knows each by its number (shaders/hold.glsl.ts). */
const KIND = { plate: 0, sheet: 1, tread: 2, lamp: 3, beam: 4, stripes: 5, sign: 6, void: 7, pipe: 8, screen: 9, leaf: 10, brink: 11 } as const;
type Kind = keyof typeof KIND;
type Three = readonly [number, number, number];

/** What they are painted with: linear light. */
const PAINT = {
  steel: [0.112, 0.113, 0.112], dark: [0.05, 0.051, 0.053], bronze: [0.158, 0.124, 0.09], bone: [0.36, 0.32, 0.25], rust: [0.235, 0.078, 0.036], olive: [0.098, 0.112, 0.082], sand: [0.3, 0.212, 0.12],
  floor: [0.08, 0.078, 0.076], amber: [1, 0.36, 0.07], white: [1, 0.74, 0.47], black: [0.004, 0.004, 0.004],
} as const satisfies Record<string, Three>;
type Paint = keyof typeof PAINT;

/** What lights it: tubes, from one end to the other, how strong; the first four are those one sees shine in the metal (LAMPS in the shader). */
const TUBES: readonly { a: Three; b: Three; power: number; amber?: boolean }[] = [
  { a: [2.3, 19.2, -2.6], b: [2.3, 19.2, 3.2], power: 1 }, { a: [-2.3, 19.2, -2.6], b: [-2.3, 19.2, 3.2], power: 1 },
  { a: [1.5, 18.7, 5.2], b: [1.5, 18.7, 13], power: 0.8 }, { a: [-1.5, 18.7, 5.2], b: [-1.5, 18.7, 13], power: 0.8 },
  { a: [0, 12.6, -4], b: [0, 12.6, -6.6], power: 0.42 },
  ...[1, -1].flatMap((s) => [0.9, -1.3, -3.5].map((z) => ({ a: [s * 5.2, 9.3, z] as Three, b: [s * 5.2, 12, z] as Three, power: 0.05, amber: true }))),
  ...[1, -1].flatMap((s) => [6.4, 9.6, 12.8].map((z) => ({ a: [s * 3.7, 9.6, z] as Three, b: [s * 3.7, 13.6, z] as Three, power: 0.12, amber: true }))),
];
/** How its light is worked out: rays from each corner, points along a tube; how much of it the walls send back. */
const BAKES = { rays: 26, along: 4, walls: 0.32 } as const;

/** Drawn with the metal of the ship (Vessel.ts). */
const METAL = -1.3;
/** From where ahead one begins to be in it, until where: metres. */
const DEEP = { from: 19, to: 12 } as const;
/** How bright its lamps are for whoever stands in it, where the eye no longer cares about the hour (Experience.ts): as in the morning of the site. */
const WITHIN = 150;
const clamp = THREE.MathUtils.clamp;

/** 0..1: how deep in it that place is, on the axes of the ship. */
export function deep({ x, y, z }: Readonly<THREE.Vector3>) {
  const inside = clamp(5.8 - Math.abs(x), 0, 1) * clamp(y - ROOM.floor + 1, 0, 1) * clamp(ROOM.floor + 9 - y, 0, 1) * clamp(z + 12, 0, 1);
  return inside * THREE.MathUtils.smoothstep(-z, -DEEP.from, -DEEP.to);
}

type Box = readonly [number, number, number, number, number, number];
const V = () => new THREE.Vector3();
const [e1, e2, n0, a0, a1, p0, d0] = Array.from({ length: 7 }, V);

/** Plates, one after the other: where, which way they look and lie, what each is, how large. */
class Heap {
  readonly at: number[] = [];
  readonly out: number[] = [];
  readonly side: number[] = [];
  /** where on the plate, how large it is: metres */
  readonly place: number[] = [];
  /** its paint, its kind */
  readonly made: number[] = [];
  readonly index: number[] = [];

  /** `coarse`: how much larger each piece may be: on a phone. */
  constructor(private readonly coarse: number) {}

  /** A plate between four corners, turning left as one looks at it; cut every so often, for the light. */
  plate(kind: Kind, paint: Paint, a: Three, b: Three, c: Three, d: Three, cut = 0.75) {
    e1.fromArray(b).sub(a0.fromArray(a));
    e2.fromArray(d).sub(a0);
    n0.crossVectors(e1, e2).normalize();
    const [wide, high] = [(e1.length() + a1.fromArray(c).distanceTo(p0.fromArray(d))) / 2, (e2.length() + a1.distanceTo(p0.fromArray(b))) / 2];
    e1.normalize();
    const [nu, nv] = [Math.max(1, Math.round(wide / cut / this.coarse)), Math.max(1, Math.round(high / cut / this.coarse))];
    const first = this.at.length / 3;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const [u, v] = [i / nu, j / nv];
        for (let k = 0; k < 3; k++) this.at.push((a[k] * (1 - u) + b[k] * u) * (1 - v) + (d[k] * (1 - u) + c[k] * u) * v);
        this.out.push(n0.x, n0.y, n0.z);
        this.side.push(e1.x, e1.y, e1.z);
        this.place.push(u * wide, v * high, wide, high);
        this.made.push(...PAINT[paint], KIND[kind]);
      }
    this.weave(first, nu, nv);
  }
  private weave(first: number, nu: number, nv: number) {
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const k = first + j * (nu + 1) + i;
        this.index.push(k, k + 1, k + nu + 2, k, k + nu + 2, k + nu + 1);
      }
  }

  /** A block; `bare`: the sides one never sees. */
  block(kind: Kind, paint: Paint, [x0, x1, y0, y1, z0, z1]: Box, bare = '', cut = 0.75) {
    const on = (s: string) => !bare.includes(s);
    if (on('L')) this.plate(kind, paint, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], cut);
    if (on('R')) this.plate(kind, paint, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], cut);
    if (on('F')) this.plate(kind, paint, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], cut);
    if (on('B')) this.plate(kind, paint, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], cut);
    if (on('T')) this.plate(kind, paint, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], cut);
    if (on('D')) this.plate(kind, paint, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], cut);
  }

  /** A square bar from one point to another. `up`: where one of its sides looks. */
  bar(kind: Kind, paint: Paint, a: Three, b: Three, wide: number, thick = wide, up: Three = [0, 1, 0], cut = 1.1) {
    const [along, h, w, p] = [V().fromArray(b).sub(V().fromArray(a)).normalize(), V().fromArray(up), V(), V()];
    w.crossVectors(along, h).normalize().multiplyScalar(wide / 2);
    h.crossVectors(w, along).normalize().multiplyScalar(thick / 2);
    const at = (end: Three, i: number, j: number) => p.fromArray(end).addScaledVector(w, i).addScaledVector(h, j).toArray() as unknown as Three;
    const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]] as const;
    for (let k = 0; k < 4; k++) {
      const [q, r] = [corners[k], corners[(k + 1) % 4]];
      this.plate(kind, paint, at(a, q[0], q[1]), at(b, q[0], q[1]), at(b, r[0], r[1]), at(a, r[0], r[1]), cut);
    }
    this.plate(kind, paint, at(b, 1, 1), at(b, 1, -1), at(b, -1, -1), at(b, -1, 1), cut);
    this.plate(kind, paint, at(a, 1, 1), at(a, -1, 1), at(a, -1, -1), at(a, 1, -1), cut);
  }

  /** Something round along a line; `ends`: closed. */
  round(kind: Kind, paint: Paint, a: Three, b: Three, r: number, round = 14, ends = false, cut = 1.1) {
    const sides = Math.max(6, Math.round(round / this.coarse));
    const along = V().fromArray(b).sub(V().fromArray(a));
    const long = along.length();
    along.normalize();
    const u = V().crossVectors(along, Math.abs(along.y) > 0.9 ? V().set(1, 0, 0) : V().set(0, 1, 0)).normalize();
    const w = V().crossVectors(along, u);
    const nv = Math.max(1, Math.round(long / cut / this.coarse));
    const first = this.at.length / 3;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= sides; i++) {
        const q = (-i / sides) * 2 * Math.PI;
        n0.copy(u).multiplyScalar(Math.cos(q)).addScaledVector(w, Math.sin(q));
        p0.fromArray(a).addScaledVector(along, (long * j) / nv).addScaledVector(n0, r);
        e1.crossVectors(along, n0).negate();
        this.at.push(p0.x, p0.y, p0.z);
        this.out.push(n0.x, n0.y, n0.z);
        this.side.push(e1.x, e1.y, e1.z);
        this.place.push((i / sides) * 2 * Math.PI * r, (long * j) / nv, 2 * Math.PI * r, long);
        this.made.push(...PAINT[paint], KIND[kind]);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < sides; i++) {
        const k = first + j * (sides + 1) + i;
        this.index.push(k, k + sides + 2, k + 1, k, k + sides + 1, k + sides + 2);
      }
    if (!ends) return;
    for (const [end, s] of [[a, -1], [b, 1]] as const) {
      const m = this.at.length / 3;
      n0.copy(along).multiplyScalar(s);
      for (let i = 0; i <= sides; i++) {
        const q = (i / sides) * 2 * Math.PI;
        p0.fromArray(end);
        if (i < sides) p0.addScaledVector(u, r * Math.cos(q)).addScaledVector(w, r * Math.sin(q));
        this.at.push(p0.x, p0.y, p0.z);
        this.out.push(n0.x, n0.y, n0.z);
        this.side.push(u.x, u.y, u.z);
        this.place.push(r + r * Math.cos(q), r + r * Math.sin(q), 2 * r, 2 * r);
        this.made.push(...PAINT[paint], KIND.pipe);
      }
      for (let i = 0; i < sides; i++) this.index.push(m + sides, ...(s > 0 ? [m + i, m + ((i + 1) % sides)] : [m + ((i + 1) % sides), m + i]));
    }
  }
}

/** A number of its own for each thing, always the same: 0..1. */
const chance = (k: number) => {
  const s = Math.sin(k * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** A box of the stores: full, its sides ribbed, a frame of bars, two latches. x, y, z: the middle of its underside. */
function crate(h: Heap, x: number, y: number, z: number, wide: number, high: number, long: number, paint: Paint, bare = '') {
  const [w, l, t] = [wide / 2, long / 2, 0.075];
  h.block('sheet', paint, [x - w + 0.04, x + w - 0.04, y + 0.05, y + high - 0.04, z - l + 0.04, z + l - 0.04], `D${bare}`);
  for (const s of [1, -1]) {
    for (const f of [1, -1]) h.bar('beam', 'dark', [x + s * (w - t / 2), y, z + f * (l - t / 2)], [x + s * (w - t / 2), y + high, z + f * (l - t / 2)], t * 1.35, t * 1.35, [1, 0, 0]);
    for (const v of [y + t / 2, y + high - t / 2]) {
      h.bar('beam', 'dark', [x + s * (w - t / 2), v, z - l + t], [x + s * (w - t / 2), v, z + l - t], t, t);
      h.bar('beam', 'dark', [x - w + t, v, z + s * (l - t / 2)], [x + w - t, v, z + s * (l - t / 2)], t, t);
    }
    // its latches, on the side of the lane
    const lane = x > 0 ? x - w : x + w;
    h.block('beam', 'steel', [lane - 0.03, lane + 0.03, y + high * 0.42, y + high * 0.62, z + s * l * 0.42 - 0.07, z + s * l * 0.42 + 0.07], '', 2);
  }
}

/** All of the hold; and what is in the way of its light. */
function build(coarse: number) {
  const h = new Heap(coarse);
  const stands: Box[] = [];
  const { floor } = ROOM;
  // ---- the room, then what leads to it: floor, walls, ceiling, one bay after the other
  const hall = (r: { wide: number; leans: number; top: number; high: number }, z0: number, z1: number, bays: number, tones: readonly Paint[]) => {
    for (let i = 0; i < bays; i++) {
      const [a, b] = [z0 + ((z1 - z0) * i) / bays, z0 + ((z1 - z0) * (i + 1)) / bays];
      const rows = [floor, floor + 1.35, floor + 4.6, r.leans];
      rows.slice(0, 3).forEach((y0, k) => {
        const y1 = rows[k + 1];
        const tone = tones[(i + k) % tones.length];
        h.plate('plate', tone, [r.wide, y0, a], [r.wide, y0, b], [r.wide, y1, b], [r.wide, y1, a], 0.55);
        h.plate('plate', tone, [-r.wide, y0, b], [-r.wide, y0, a], [-r.wide, y1, a], [-r.wide, y1, b], 0.55);
      });
      h.plate('plate', 'bronze', [r.wide, r.leans, a], [r.wide, r.leans, b], [r.top, r.high, b], [r.top, r.high, a], 0.8);
      h.plate('plate', 'bronze', [-r.wide, r.leans, b], [-r.wide, r.leans, a], [-r.top, r.high, a], [-r.top, r.high, b], 0.8);
      for (const [x0, x1] of [[-r.top, 0], [0, r.top]]) h.plate('plate', 'steel', [x0, r.high, a], [x1, r.high, a], [x1, r.high, b], [x0, r.high, b], 0.8);
    }
  };
  /** A rib: up a wall, along the lean, across, down again. */
  const rib = (r: { wide: number; leans: number; top: number; high: number }, z: number, out: number) => {
    const t = 0.3;
    for (const s of [1, -1]) {
      h.bar('beam', 'steel', [s * (r.wide - out / 2), floor, z], [s * (r.wide - out / 2), r.leans, z], t, out, [1, 0, 0], 0.8);
      h.bar('beam', 'steel', [s * (r.wide - out / 2), r.leans - 0.06, z], [s * (r.top - 0.05), r.high - out / 2, z], t, out, [s, 0.45, 0], 0.8);
    }
    h.bar('beam', 'steel', [-r.top, r.high - out / 2, z], [r.top, r.high - out / 2, z], t, out, [0, 1, 0], 0.8);
  };
  hall(ROOM, ROOM.back, ROOM.ahead, 5, ['bronze', 'steel', 'steel']);
  hall({ ...LOBBY }, ROOM.ahead, LOBBY.ahead, 4, ['steel', 'bronze', 'steel']);
  for (let i = 0; i <= 5; i++) rib(ROOM, ROOM.back + 0.16 + ((ROOM.ahead - ROOM.back - 0.32) * i) / 5, 0.24);
  for (let i = 0; i <= 4; i++) rib(LOBBY, ROOM.ahead + 0.16 + ((LOBBY.ahead - ROOM.ahead - 0.32) * i) / 4, 0.16);
  for (const s of [1, -1]) {
    // the jambs, on the other side of the doors
    const [a, b] = LOBBY.jamb;
    const x = s * LOBBY.wide;
    if (s < 0) h.plate('plate', 'steel', [x, floor, b], [x, floor, a], [x, LOBBY.leans, a], [x, LOBBY.leans, b]);
    else h.plate('plate', 'steel', [x, floor, a], [x, floor, b], [x, LOBBY.leans, b], [x, LOBBY.leans, a]);
    stands.push(s > 0 ? [x, 9, 7, 22, ROOM.ahead, 17] : [-9, x, 7, 22, ROOM.ahead, 17]);
  }
  // ---- its gate from inside: two leaves, amber and black where they meet
  for (const s of [1, -1]) {
    const z = LEAF.z;
    const x = (k: number) => s * (0.012 + k);
    [floor, 10.9, 13.2, 15.5, 17.4, LOBBY.high + 0.1].forEach((y0, i, rows) => {
      if (i === rows.length - 1) return;
      const [y1, a, b, c] = [rows[i + 1], x(0), x(0.34), x(LOBBY.wide + 0.1)];
      const lay = (kind: Kind, p: number, q: number) => h.plate(kind, i % 2 ? 'steel' : 'dark', [Math.max(p, q), y0, z], [Math.min(p, q), y0, z], [Math.min(p, q), y1, z], [Math.max(p, q), y1, z], 0.8);
      lay('brink', a, b);
      lay('leaf', b, c);
    });
    const [n, f] = s > 0 ? [z + LEAF.thick, z] : [z, z + LEAF.thick];
    h.plate('leaf', 'dark', [x(0), floor, f], [x(0), floor, n], [x(0), LOBBY.high + 0.1, n], [x(0), LOBBY.high + 0.1, f], 1.2);
  }
  // ---- around the way in, seen from the back
  {
    const z = ROOM.ahead;
    const r = ROOM;
    const l = LOBBY;
    for (const [y0, y1] of [[floor, floor + 4.6], [floor + 4.6, r.leans]]) {
      h.plate('plate', 'bronze', [r.wide, y0, z], [l.wide, y0, z], [l.wide, y1, z], [r.wide, y1, z], 0.6);
      h.plate('plate', 'bronze', [-l.wide, y0, z], [-r.wide, y0, z], [-r.wide, y1, z], [-l.wide, y1, z], 0.6);
    }
    h.plate('plate', 'steel', [r.wide, r.leans, z], [l.wide, r.leans, z], [l.top, l.high, z], [r.top, r.high, z], 0.6);
    h.plate('plate', 'steel', [-l.wide, r.leans, z], [-r.wide, r.leans, z], [-r.top, r.high, z], [-l.top, l.high, z], 0.6);
    h.plate('plate', 'steel', [l.top, l.high, z], [-l.top, l.high, z], [-r.top, r.high, z], [r.top, r.high, z], 0.8);
  }
  // ---- the back wall, the shaft of the lift in the middle of it
  {
    const z = ROOM.back;
    const cols = [-ROOM.wide, -3.6, -1.75, 1.75, 3.6, ROOM.wide];
    cols.slice(0, 5).forEach((x0, i) => {
      const rows = i === 2 ? [floor, floor + 2.6, floor + 5.2, ROOM.leans] : [floor, floor + 1.35, floor + 4.6, ROOM.leans];
      rows.slice(0, 3).forEach((y0, k) => h.plate('plate', i === 2 ? 'dark' : (i + k) % 2 ? 'steel' : 'bronze', [x0, y0, z], [cols[i + 1], y0, z], [cols[i + 1], rows[k + 1], z], [x0, rows[k + 1], z], 0.6));
    });
    h.plate('plate', 'steel', [-ROOM.wide, ROOM.leans, z], [0, ROOM.leans, z], [0, ROOM.high, z], [-ROOM.top, ROOM.high, z], 0.8);
    h.plate('plate', 'steel', [0, ROOM.leans, z], [ROOM.wide, ROOM.leans, z], [ROOM.top, ROOM.high, z], [0, ROOM.high, z], 0.8);
  }
  // ---- the floor: plates one's boots hold on, two rails, a line along the lane
  const lay = (x0: number, x1: number, z0: number, z1: number, nx: number, nz: number) => {
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const [a, b] = [x0 + ((x1 - x0) * i) / nx, x0 + ((x1 - x0) * (i + 1)) / nx];
        const [c, d] = [z0 + ((z1 - z0) * j) / nz, z0 + ((z1 - z0) * (j + 1)) / nz];
        h.plate('tread', 'floor', [a, floor, d], [b, floor, d], [b, floor, c], [a, floor, c], 0.42);
      }
  };
  lay(-ROOM.wide, ROOM.wide, ROOM.back, ROOM.ahead, 6, 5);
  lay(-LOBBY.wide - 0.12, LOBBY.wide + 0.12, ROOM.ahead, 17.55, 4, 6);
  for (const s of [1, -1]) {
    h.bar('beam', 'steel', [s * 1.15, floor + 0.012, LIFT.front], [s * 1.15, floor + 0.012, 17.4], 0.09, 0.04, [0, 1, 0], 0.7);
    h.bar('beam', 'steel', [s * 1.32, floor + 0.008, LIFT.front], [s * 1.32, floor + 0.008, 17.4], 0.05, 0.03, [0, 1, 0], 0.7);
    h.block('stripes', 'sand', [s * 2.86 - 0.06, s * 2.86 + 0.06, floor - 0.01, floor + 0.006, ROOM.back + 2.4, ROOM.ahead], 'LRFBD', 0.7);
  }
  // ---- the stores: shelves, and boxes on them, none quite like the next
  const tones: Paint[] = ['bone', 'olive', 'sand', 'rust', 'olive', 'bronze', 'bone', 'steel'];
  let k = 0;
  for (const s of [1, -1])
    SHELF.at.forEach((z, i) => {
      const x = s * SHELF.aside;
      const [w, l] = [SHELF.wide / 2, SHELF.long / 2];
      const floors = SHELF.floors[s > 0 ? 0 : 1][i];
      for (const f of [1, -1]) for (const g of [1, -1]) h.bar('beam', 'steel', [x + f * w, floor, z + g * (l + 0.06)], [x + f * w, floor + 4 * SHELF.floor, z + g * (l + 0.06)], 0.12, 0.12, [1, 0, 0]);
      for (let j = 0; j < 4; j++) {
        const y = floor + j * SHELF.floor;
        if (j) {
          h.block('beam', 'steel', [x - w - 0.03, x + w, y - 0.1, y, z - l, z + l], '', 0.9);
          stands.push([x - w, x + w, y - 0.1, y, z - l, z + l]);
        }
        if (j >= floors) continue;
        // one long box, or two short ones; none pushed quite as far
        const two = chance(k + 3) > 0.45;
        for (const m of two ? [1, -1] : [0]) {
          const long = two ? l - 0.09 : 2 * l - 0.14;
          const high = 1.72 - 0.34 * (chance(k + 17) > 0.7 ? 1 : 0);
          const [cx, cz] = [x + s * 0.09 * (chance(k + 5) - 0.6), z + (m * l) / 2 + 0.05 * (chance(k + 9) - 0.5)];
          crate(h, cx, y + 0.01, cz, SHELF.wide - 0.2, high, long, tones[Math.floor(chance(k + 1) * tones.length)], s > 0 ? 'L' : 'R');
          stands.push([cx - w + 0.1, cx + w - 0.1, y, y + high, cz - long / 2, cz + long / 2]);
          k++;
        }
      }
    });
  // ---- on both sides of the lift, what it drinks: two tanks, their pipes
  for (const s of [1, -1]) {
    const [x, z] = [s * 3.75, -6.02];
    h.round('pipe', 'rust', [x, floor + 0.35, z], [x, floor + 4.5, z], 0.82, 28, true, 0.6);
    for (const y of [0.8, 2.4, 4.0]) h.round('pipe', 'dark', [x, floor + y, z], [x, floor + y + 0.12, z], 0.86, 28, true, 1);
    h.round('pipe', 'dark', [x, floor, z], [x, floor + 0.35, z], 0.6, 20, false, 1);
    h.round('pipe', 'bronze', [x, floor + 4.4, z], [x, ROOM.high, z], 0.13, 12, false, 0.9);
    stands.push([x - 0.7, x + 0.7, floor, floor + 4.5, z - 0.7, z + 0.7]);
    // along the lean of the walls, from the gate to the back
    [[0.16, 0.12], [0.5, 0.08], [0.74, 0.08]].forEach(([u, r], i) => {
      const [px, py] = [ROOM.wide - 0.38 + (ROOM.top - ROOM.wide) * u, ROOM.leans - 0.1 + (ROOM.high - ROOM.leans) * u];
      h.round('pipe', i ? 'dark' : 'bronze', [s * px, py, ROOM.back], [s * px, py, ROOM.ahead], r, 12, false, 0.9);
    });
  }
  // ---- the lift: a platform between four posts, lit from above, a gate one can lean on, the board that calls it
  {
    const { wide, back, front, high } = LIFT;
    const y = floor + high;
    h.block('stripes', 'sand', [-wide, wide, floor, y, back, front], 'DT', 0.6);
    h.plate('stripes', 'sand', [-wide, y, front], [wide, y, front], [wide, y, front - 0.26], [-wide, y, front - 0.26], 0.6);
    h.plate('tread', 'bronze', [-wide, y, front - 0.26], [wide, y, front - 0.26], [wide, y, back], [-wide, y, back], 0.4);
    for (const s of [1, -1]) {
      for (const z of [back + 0.1, front - 0.1]) h.bar('beam', 'bronze', [s * (wide + 0.05), floor, z], [s * (wide + 0.05), ROOM.high, z], 0.2, 0.2, [1, 0, 0], 0.7);
      for (const v of [0.55, 1.1]) h.round('pipe', 'sand', [s * (wide + 0.03), y + v, back + 0.1], [s * (wide + 0.03), y + v, front - 0.1], 0.032, 10, false, 0.8);
      h.bar('beam', 'steel', [s * (wide + 0.05), floor + 4.15, back], [s * (wide + 0.05), floor + 4.15, front - 0.1], 0.14, 0.2, [0, 1, 0], 0.8);
      // the light runs up its two front posts: that is what one sees from the gate
      h.block('lamp', 'white', [s * (wide - 0.075) - 0.018, s * (wide - 0.075) + 0.018, y + 0.1, floor + 3.95, front - 0.03, front + 0.012], 'D', 9);
      h.block('lamp', 'amber', [s * (wide - 0.02) - 0.02, s * (wide - 0.02) + 0.02, y - 0.02, y + 0.012, back + 0.2, front - 0.3], 'D', 9);
    }
    // over one's head: a sign, an arrow that says up
    h.block('beam', 'dark', [-wide - 0.1, wide + 0.1, floor + 3.98, floor + 4.72, front - 0.2, front], '', 0.7);
    h.plate('sign', 'amber', [-0.95, floor + 4.06, front + 0.012], [0.95, floor + 4.06, front + 0.012], [0.95, floor + 4.64, front + 0.012], [-0.95, floor + 4.64, front + 0.012], 9);
    h.block('lamp', 'white', [-1.1, 1.1, floor + 3.985, floor + 4.0, -6.4, -4.1], 'LRFBT', 9);
    h.block('beam', 'dark', [-1.2, 1.2, floor + 4.0, floor + 4.12, -6.5, -4.0], 'D', 0.8);
    // the shaft above
    h.block('void', 'black', [-1.3, 1.3, ROOM.high - 0.03, ROOM.high, back + 0.2, front - 0.2], 'LRFBT', 1.4);
    for (const x of [-0.5, 0.5]) h.round('pipe', 'dark', [x, floor + 4.1, -5.3], [x, ROOM.high, -5.3], 0.03, 8, false, 1.2);
    // the board
    const [bx, bz] = [2.12, front + 0.02];
    h.block('beam', 'steel', [bx - 0.09, bx + 0.09, floor, floor + 1.05, bz - 0.09, bz + 0.09], 'D', 0.6);
    h.block('beam', 'dark', [bx - 0.2, bx + 0.2, floor + 1.02, floor + 1.5, bz - 0.09, bz + 0.09], '', 0.6);
    h.plate('sign', 'amber', [bx - 0.15, floor + 1.08, bz + 0.095], [bx + 0.15, floor + 1.08, bz + 0.095], [bx + 0.15, floor + 1.44, bz + 0.095], [bx - 0.15, floor + 1.44, bz + 0.095], 9);
  }
  // ---- its lamps; a beam under the ceiling, its hoist, its hook
  for (const { a, b, amber } of TUBES.filter((_, i) => i !== 4)) {
    const long = Math.abs(b[2] - a[2]) > 1;
    if (long) {
      const y = a[1] + 0.06;
      h.block('beam', 'dark', [a[0] - 0.2, a[0] + 0.2, y, y + 0.16, a[2] - 0.15, b[2] + 0.15], '', 0.9);
      h.block('lamp', 'white', [a[0] - 0.11, a[0] + 0.11, y - 0.03, y, a[2], b[2]], 'T', 9);
    } else if (amber) h.block('lamp', 'amber', [a[0] - 0.03, a[0] + 0.03, a[1], b[1], a[2] - 0.035, a[2] + 0.035], '', 9);
  }
  h.bar('beam', 'bronze', [0, 18.6, ROOM.back + 3.6], [0, 18.6, LOBBY.ahead], 0.26, 0.34, [0, 1, 0], 0.8);
  h.block('beam', 'rust', [-0.42, 0.42, 17.7, 18.4, 0.5, 1.7], '', 0.6);
  h.round('pipe', 'dark', [-0.5, 17.95, 1.1], [0.5, 17.95, 1.1], 0.24, 18, true, 0.6);
  for (const x of [-0.09, 0.09]) h.round('pipe', 'steel', [x, 14.75, 1.1], [x, 17.8, 1.1], 0.022, 7, false, 1.4);
  h.block('beam', 'sand', [-0.17, 0.17, 14.35, 14.8, 1.0, 1.2], '', 0.6);
  for (let i = 0; i < 9; i++) {
    const at = (q: number): Three => [0.19 * Math.cos(q), 14.02 + 0.19 * Math.sin(q), 1.1];
    const [q0, q1] = [Math.PI / 2 - i * 0.5, Math.PI / 2 - (i + 1) * 0.5];
    h.round('pipe', 'steel', i ? at(q0) : [0, 14.4, 1.1], at(q1), 0.045 - 0.0025 * i, 9, i === 8, 1);
  }
  return { heap: h, stands };
}

/** On its deck, in the open air: its helm, a wheel behind a desk that glows; the plate where the lift comes out. */
function above(coarse: number) {
  const h = new Heap(coarse);
  {
    const [x, y, z] = DECK.helm;
    h.block('stripes', 'sand', [x - 0.85, x + 0.85, y, y + 0.07, z - 1.75, z + 0.42], 'DT', 0.6);
    h.plate('stripes', 'sand', [x - 0.85, y + 0.07, z + 0.42], [x + 0.85, y + 0.07, z + 0.42], [x + 0.85, y + 0.07, z + 0.24], [x - 0.85, y + 0.07, z + 0.24]);
    h.plate('tread', 'bronze', [x - 0.85, y + 0.07, z + 0.24], [x + 0.85, y + 0.07, z + 0.24], [x + 0.85, y + 0.07, z - 1.75], [x - 0.85, y + 0.07, z - 1.75]);
    h.block('plate', 'steel', [x - 0.34, x + 0.34, y + 0.07, y + 0.95, z - 0.1, z + 0.28], 'D');
    // the desk leans towards whoever stands behind it
    const [w, y0, y1, z0, z1] = [0.72, y + 0.95, y + 1.22, z - 0.24, z + 0.32];
    h.plate('plate', 'dark', [x + w, y0, z0], [x - w, y0, z0], [x - w, y1, z1], [x + w, y1, z1]);
    h.plate('plate', 'steel', [x - w, y0 - 0.2, z1], [x + w, y0 - 0.2, z1], [x + w, y1, z1], [x - w, y1, z1]);
    h.plate('plate', 'steel', [x + w, y0 - 0.12, z0], [x - w, y0 - 0.12, z0], [x - w, y0, z0], [x + w, y0, z0]);
    h.plate('plate', 'steel', [x - w, y0 - 0.12, z0], [x + w, y0 - 0.12, z0], [x + w, y0 - 0.2, z1], [x - w, y0 - 0.2, z1]);
    h.plate('plate', 'steel', [x + w, y0 - 0.2, z1], [x + w, y0 - 0.12, z0], [x + w, y0, z0], [x + w, y1, z1]);
    h.plate('plate', 'steel', [x - w, y0 - 0.12, z0], [x - w, y0 - 0.2, z1], [x - w, y1, z1], [x - w, y0, z0]);
    for (const [u0, u1] of [[-0.62, -0.24], [0.24, 0.62]]) {
      const up = (v: number): [number, number] => [y0 + (y1 - y0) * v + 0.008, z0 + (z1 - z0) * v - 0.004];
      const [[ya, za], [yb, zb]] = [up(0.18), up(0.86)];
      h.plate('screen', 'amber', [x + u1, ya, za], [x + u0, ya, za], [x + u0, yb, zb], [x + u1, yb, zb], 9);
    }
    // the wheel
    const [cy, cz, r] = [y + 1.12, z - 0.36, 0.4];
    const at = (q: number, k = r): Three => [x + k * Math.cos(q), cy + k * Math.sin(q), cz];
    for (let i = 0; i < 24; i++) h.round('pipe', 'bronze', at((i * Math.PI) / 12), at(((i + 1.05) * Math.PI) / 12), 0.026, 10, false, 1);
    for (let i = 0; i < 6; i++) h.round('pipe', 'bronze', at((i * Math.PI) / 3, 0.04), at((i * Math.PI) / 3, r + 0.13), 0.017, 8, true, 1);
    h.round('pipe', 'dark', [x, cy, cz - 0.05], [x, cy, z + 0.02], 0.07, 14, true, 1);
    // two levers, and a lamp on a mast: one finds it from afar
    for (const s of [1, -1]) {
      h.round('pipe', 'steel', [x + s * 0.8, y + 0.07, z - 0.1], [x + s * 0.84, y + 1.02, z - 0.34], 0.022, 9, true, 1);
      h.round('pipe', 'rust', [x + s * 0.836, y + 0.98, z - 0.325], [x + s * 0.846, y + 1.13, z - 0.37], 0.042, 12, true, 1);
    }
    h.round('pipe', 'steel', [x - 0.6, y, z + 0.36], [x - 0.6, y + 2.7, z + 0.36], 0.035, 10, true, 1);
    h.round('lamp', 'amber', [x - 0.6, y + 2.7, z + 0.36], [x - 0.6, y + 2.94, z + 0.36], 0.075, 14, false, 1);
    h.round('pipe', 'dark', [x - 0.6, y + 2.94, z + 0.36], [x - 0.6, y + 3.0, z + 0.36], 0.1, 14, true, 1);
  }
  {
    const [x, y, z] = DECK.hatch;
    const [w, t] = [1, 0.05];
    for (const [x0, x1, z0, z1] of [[-w, w, w - 0.2, w], [-w, w, -w, -w + 0.2], [-w, -w + 0.2, -w + 0.2, w - 0.2], [w - 0.2, w, -w + 0.2, w - 0.2]]) h.block('stripes', 'sand', [x + x0, x + x1, y, y + t, z + z0, z + z1], 'D');
    h.plate('tread', 'bronze', [x - w + 0.2, y + 0.03, z + w - 0.2], [x + w - 0.2, y + 0.03, z + w - 0.2], [x + w - 0.2, y + 0.03, z - w + 0.2], [x - w + 0.2, y + 0.03, z - w + 0.2]);
    for (const g of [1, -1]) {
      h.round('pipe', 'dark', [x + w, y, z + g * w], [x + w, y + 0.42, z + g * w], 0.06, 12, false, 1);
      h.round('lamp', 'amber', [x + w, y + 0.42, z + g * w], [x + w, y + 0.52, z + g * w], 0.055, 12, false, 1);
      h.round('pipe', 'dark', [x + w, y + 0.52, z + g * w], [x + w, y + 0.56, z + g * w], 0.07, 12, true, 1);
    }
  }
  return h;
}

/** How far along that way the nearest box is; Infinity: none before `most`. */
function hits(boxes: readonly Box[], o: THREE.Vector3, d: THREE.Vector3, most: number) {
  const [ix, iy, iz] = [1 / (d.x || 1e-9), 1 / (d.y || 1e-9), 1 / (d.z || 1e-9)];
  let near = Infinity;
  for (const b of boxes) {
    const [ax, bx] = [(b[0] - o.x) * ix, (b[1] - o.x) * ix];
    const [ay, by] = [(b[2] - o.y) * iy, (b[3] - o.y) * iy];
    const [az, bz] = [(b[4] - o.z) * iz, (b[5] - o.z) * iz];
    const t0 = Math.max(Math.min(ax, bx), Math.min(ay, by), Math.min(az, bz));
    const t1 = Math.min(Math.max(ax, bx), Math.max(ay, by), Math.max(az, bz));
    if (t1 > Math.max(t0, 0) && t0 > 1e-3 && t0 < most && t0 < near) near = t0;
  }
  return near;
}

/** What each corner of it is lit by: its white lamps, the open gate, its amber lamps, and how much it sees of what is around it. */
function* light({ at, out }: Heap, stands: readonly Box[]): Generator<void, Float32Array> {
  const lit = new Float32Array((at.length / 3) * 4);
  const [o, n, d, u, w] = [V(), V(), V(), V(), V()];
  const { rays, along } = BAKES;
  for (let i = 0; i < at.length / 3; i++) {
    n.fromArray(out, i * 3);
    o.fromArray(at, i * 3).addScaledVector(n, 0.03);
    let [white, amber] = [0, 0];
    for (const t of TUBES) {
      const long = d0.fromArray(t.b).distanceTo(a0.fromArray(t.a));
      let sum = 0;
      for (let k = 0; k < along; k++) {
        d.fromArray(t.a).lerp(d0, (k + 0.5) / along).sub(o);
        const far = d.length();
        d.divideScalar(far);
        const cos = d.dot(n);
        if (cos <= 0 || hits(stands, o, d, far - 0.25) < Infinity) continue;
        sum += cos / Math.max(far * far, 0.12);
      }
      if (t.amber) amber += (sum * t.power * long) / along;
      else white += (sum * t.power * long) / along;
    }
    // what is around: the open gate, or walls, the closer the darker
    u.set(Math.abs(n.y) > 0.9 ? 1 : 0, Math.abs(n.y) > 0.9 ? 0 : 1, 0).cross(n).normalize();
    w.crossVectors(n, u);
    let [gate, free] = [0, 0];
    for (let k = 0; k < rays; k++) {
      const q = (k * 2.39996 + chance(i % 97) * 6.283);
      const r = Math.sqrt((k + 0.5) / rays);
      d.copy(n).multiplyScalar(Math.sqrt(1 - r * r)).addScaledVector(u, r * Math.cos(q)).addScaledVector(w, r * Math.sin(q));
      const far = hits(stands, o, d, 40);
      if (d.z > 0) {
        const t = (LOBBY.jamb[1] - o.z) / d.z;
        const [x, y] = [Math.abs(o.x + d.x * t), o.y + d.y * t];
        if (t > 0 && t < far && x < LOBBY.wide && y > ROOM.floor && y < LOBBY.high - Math.max(x - LOBBY.top, 0) * 1.8) {
          gate++;
          continue;
        }
      }
      const wall = Math.min(far, d.x ? ((d.x > 0 ? ROOM.wide : -ROOM.wide) - o.x) / d.x : 40, d.y ? ((d.y > 0 ? ROOM.high : ROOM.floor) - o.y) / d.y : 40, d.z ? ((d.z > 0 ? 17 : ROOM.back) - o.z) / d.z : 40);
      free += Math.max(wall, 0) / (Math.max(wall, 0) + 0.9);
    }
    lit.set([white, gate / rays, amber, free / (rays - gate || 1)], i * 4);
    if (i % 24 === 0) yield;
  }
  // what the walls send back of all that: as much everywhere, less where little is seen
  let [mean, warm] = [0, 0];
  for (let i = 0; i < lit.length; i += 4) {
    mean += Math.min(lit[i], 1.2);
    warm += Math.min(lit[i + 2], 0.6);
  }
  [mean, warm] = [(BAKES.walls * mean * 4) / lit.length, (BAKES.walls * warm * 4) / lit.length];
  for (let i = 0; i < lit.length; i += 4) {
    lit[i] += mean * lit[i + 3];
    lit[i + 2] += warm * lit[i + 3];
  }
  return lit;
}

function geometry(h: Heap, lit: Float32Array) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(h.at, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(h.out, 3));
  g.setAttribute('aSide', new THREE.Float32BufferAttribute(h.side, 3));
  g.setAttribute('aPlace', new THREE.Float32BufferAttribute(h.place, 4));
  g.setAttribute('aMade', new THREE.Float32BufferAttribute(h.made, 4));
  g.setAttribute('aLit', new THREE.BufferAttribute(lit, 4));
  g.setIndex(h.index);
  return g;
}

/** The hold of the Enclume as one sees it from inside, and what one uses on its deck. */
export class Hold {
  readonly room: THREE.Mesh;
  readonly deck: THREE.Mesh;
  /** what the sun sees of what stands on the deck */
  readonly cast: THREE.Mesh;
  /** 0 shut .. 1 open: how much of the day its gate lets in */
  readonly gate = { value: 1 };
  /** how far each leaf has slid aside, metres */
  readonly leaf = { value: 0 };
  /** its lamps */
  private readonly bright = { value: new THREE.Vector3() };
  private readonly eye = { value: new THREE.Vector3() };
  private readonly ship = { value: new THREE.Matrix3() };

  /** A little at a time: what a visitor looks at meanwhile goes on. */
  static *build(uniforms: Record<string, THREE.IUniform>, phone: boolean): Generator<void, Hold> {
    const { heap, stands } = build(phone ? 1.6 : 1);
    yield;
    const lit = yield* light(heap, stands);
    const top = above(phone ? 1.6 : 1);
    return new Hold(geometry(heap, lit), geometry(top, new Float32Array((top.at.length / 3) * 4).fill(1)), uniforms);
  }

  private constructor(room: THREE.BufferGeometry, deck: THREE.BufferGeometry, uniforms: Record<string, THREE.IUniform>) {
    const own = {
      ...uniforms, uGateOpen: this.gate, uLeaf: this.leaf, uEyeIn: this.eye, uShip: this.ship,
      uTubes: { value: TUBES.slice(0, 4).flatMap(({ a, b }) => [new THREE.Vector3(...a), new THREE.Vector3(...b)]) },
    };
    const lamps = uniforms.uBright as THREE.IUniform<THREE.Vector3>;
    const make = (g: THREE.BufferGeometry, fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => {
      const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: holdVertex, fragmentShader, uniforms }));
      mesh.frustumCulled = false;
      mesh.renderOrder = METAL;
      mesh.onBeforeRender = (_, __, camera) => {
        this.ship.value.setFromMatrix4(mesh.matrixWorld);
        this.eye.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(back.copy(mesh.matrixWorld).invert());
        const all = lamps.value;
        this.bright.value.copy(all).multiplyScalar((WITHIN / all.x) ** deep(this.eye.value));
      };
      return mesh;
    };
    this.room = make(room, holdFragment, { ...own, uBright: this.bright });
    this.deck = make(deck, deckFragment, own);
    this.cast = new THREE.Mesh(deck, new THREE.ShaderMaterial({ vertexShader: holdCastVertex, fragmentShader: castFragment, side: THREE.DoubleSide }));
    this.cast.frustumCulled = false;
  }

  dispose() {
    for (const m of [this.room, this.deck, this.cast]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}
const back = new THREE.Matrix4();
