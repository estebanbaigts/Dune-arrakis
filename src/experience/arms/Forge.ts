import * as THREE from 'three';

/** What a piece is made of; the shader knows each by its number (shaders/arms.glsl.ts). */
export const STUFF = { bronze: 0, iron: 1, canvas: 2, hide: 3, glass: 4, ember: 5, cell: 6, steel: 7 } as const;
export type Stuff = keyof typeof STUFF;
/** What moves by itself: nothing, what holds the rounds, what goes back at each shot, the trigger, what turns, what opens. */
export const PARTS = ['body', 'store', 'bolt', 'trigger', 'spin', 'lid'] as const;
export type Part = (typeof PARTS)[number];

type Two = readonly [number, number];
type Three = readonly [number, number, number];

/** Millimetres become metres. */
const MM = 1e-3;
/** Two faces that turn less than this from one another are one round surface: cosine. */
const ROUND = Math.cos((38 * Math.PI) / 180);

/** What one works on for a while: triangles, what each corner is made of. */
interface Heap {
  at: number[];
  out: number[];
  /** stuff, how much of the metal the hands and the sand have bared there, 0..1, how much open air it sees, how far along the piece, millimetres */
  made: number[];
}

/**
 * Where the arms are made, piece by piece, millimetres: x to the left, y up, z towards the muzzle, the middle of the right
 * hand at nothing. Every sharp edge is cut twice, as a file leaves it: that is what catches the light, and what wears.
 */
export class Forge {
  private readonly heaps = new Map<Part, Heap>();
  private part: Part = 'body';
  private share: number | null = null;
  private readonly m = new THREE.Matrix4();
  private readonly n = new THREE.Matrix3();

  /** `fine`: seen from near; otherwise half as many sides to everything round. */
  constructor(private readonly fine: boolean) {}

  /** What follows moves with that. */
  on(part: Part) {
    this.part = part;
    return this;
  }

  /** What follows shines with that share of the ember, or as it runs past there, millimetres; nothing: it says where it is along the piece, as anything does. */
  glow(share: number | null = null) {
    this.share = share;
    return this;
  }

  /** What follows is put there, turned so much, degrees: about x, then y, then z. */
  put([x, y, z]: Three = [0, 0, 0], [a, b, c]: Three = [0, 0, 0], size: Three = [1, 1, 1]) {
    const d = Math.PI / 180;
    this.m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(a * d, b * d, c * d, 'ZYX')), new THREE.Vector3(...size));
    this.n.getNormalMatrix(this.m);
    return this;
  }

  private sides(n: number) {
    return this.fine ? n : Math.max(4, Math.round(n * 0.5));
  }

  private corner(at: THREE.Vector3, out: THREE.Vector3, stuff: Stuff, worn: number, open: number, along: number) {
    let heap = this.heaps.get(this.part);
    if (!heap) this.heaps.set(this.part, (heap = { at: [], out: [], made: [] }));
    P.copy(at).applyMatrix4(this.m);
    N.copy(out).applyMatrix3(this.n).normalize();
    heap.at.push(P.x * MM, P.y * MM, P.z * MM);
    heap.out.push(N.x, N.y, N.z);
    heap.made.push(STUFF[stuff], worn, open, this.share ?? along);
  }

  /** A sheet of corners, `rows` × `cols`, each with its own normal; it turns its face to where these look. */
  private sheet(grid: Corner[][], stuff: Stuff) {
    for (let i = 0; i + 1 < grid.length; i++)
      for (let j = 0; j + 1 < grid[i].length; j++) {
        const [a, b, c, d] = [grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]];
        for (const [u, v, w] of [[a, b, c], [a, c, d]] as const) this.face(u, v, w, stuff);
      }
  }

  private face(a: Corner, b: Corner, c: Corner, stuff: Stuff) {
    U.subVectors(b.at, a.at);
    V.subVectors(c.at, a.at);
    const way = W.crossVectors(U, V);
    if (way.lengthSq() < 1e-9) return;
    // a mirror would turn it inside out
    const turned = way.dot(a.out) + way.dot(b.out) + way.dot(c.out) < 0 !== this.m.determinant() < 0;
    for (const p of turned ? [a, c, b] : [a, b, c]) this.corner(p.at, p.out, stuff, p.worn, p.open, p.along);
  }

  /** Turned on a lathe, along z: how wide, where. Two places nearer than two millimetres are an edge, and worn. */
  lathe(outline: readonly Two[], stuff: Stuff, sides = 24, open = 1) {
    const n = this.sides(sides);
    const steps = outline.slice(1).map((b, i) => [b[0] - outline[i][0], b[1] - outline[i][1]] as const);
    const way = steps.map(([r, z]) => {
      const l = Math.hypot(r, z) || 1;
      return [z / l, -r / l] as const;
    });
    steps.forEach(([r, z], i) => {
      const edge = Math.hypot(r, z) < 2.6 ? 1 : 0.12;
      const near = (j: number) => (way[j] && way[j][0] * way[i][0] + way[j][1] * way[i][1] > ROUND ? [way[i][0] + way[j][0], way[i][1] + way[j][1]] : way[i]);
      const grid = [near(i - 1), near(i + 1)].map(([u, v], k) => {
        const [radius, at] = outline[i + k];
        return Array.from({ length: n + 1 }, (_, j): Corner => {
          const a = (2 * Math.PI * j) / n;
          return { at: new THREE.Vector3(radius * Math.cos(a), radius * Math.sin(a), at), out: new THREE.Vector3(u * Math.cos(a), u * Math.sin(a), v).normalize(), worn: edge, open, along: at };
        });
      });
      this.sheet(grid, stuff);
    });
    return this;
  }

  /** Cut out of a plate that lies along the arm: its outline, z then y; how thick, how much its edges are filed down; what is cut out of it. */
  plate(outline: readonly Two[], thick: number, stuff: Stuff, file = 1.6, open = 1, holes: readonly (readonly Two[])[] = []) {
    const h = thick / 2;
    // one goes round the plate one way, round a hole the other: the metal is always on the same side
    const loops = [outline, ...holes].map((line, k) => {
      let area = 0;
      line.forEach(([z, y], i) => {
        const [u, v] = line[(i + 1) % line.length];
        area += z * v - u * y;
      });
      const round = area > 0 === (k === 0) ? line : [...line].reverse();
      const n = round.length;
      // which way each side looks, and each corner
      const looks = round.map(([z, y], i): Two => {
        const [u, v] = round[(i + 1) % n];
        const l = Math.hypot(u - z, v - y) || 1;
        return [(v - y) / l, -(u - z) / l];
      });
      const inner = round.map(([z, y], i): Two => {
        const [a, b] = [looks[(i + n - 1) % n], looks[i]];
        const k = Math.max(1 + a[0] * b[0] + a[1] * b[1], 0.35);
        return [z - (file * (a[0] + b[0])) / k, y - (file * (a[1] + b[1])) / k];
      });
      return { round, inner, looks, n };
    });
    const [rim, ...cuts] = loops.map(({ inner }) => inner.map(([z, y]) => new THREE.Vector2(z, y)));
    const faces = THREE.ShapeUtils.triangulateShape(rim, cuts);
    const all = loops.flatMap(({ inner }) => inner);
    for (const side of [1, -1] as const) {
      const out = new THREE.Vector3(side, 0, 0);
      const flat = all.map(([z, y]): Corner => ({ at: new THREE.Vector3(side * h, y, z), out, worn: 0.1, open, along: z }));
      for (const [a, b, c] of faces) this.face(flat[a], flat[b], flat[c], stuff);
    }
    for (const { round, inner, looks, n } of loops)
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const [look, before, after] = [looks[i], looks[(i + n - 1) % n], looks[j]];
        const soft = (other: Two) => (other[0] * look[0] + other[1] * look[1] > ROUND ? [look[0] + other[0], look[1] + other[1]] : look);
        const ends = [soft(before), soft(after)].map(([z, y]) => new THREE.Vector3(0, y, z).normalize());
        const grid = (rows: readonly [x: number, where: readonly Two[], tilt: number, worn: number][]) =>
          rows.map(([x, where, tilt, worn]) => [i, j].map((k, e): Corner => ({ at: new THREE.Vector3(x, where[k][1], where[k][0]), out: ends[e].clone().setX(tilt).normalize(), worn, open, along: where[k][0] })));
        this.sheet(grid([[h - file, round, 0, 0.35], [file - h, round, 0, 0.35]]), stuff);
        for (const s of [1, -1]) this.sheet(grid([[s * h, inner, s, 0.8], [s * (h - file), round, s, 1]]), stuff);
      }
    return this;
  }

  /**
   * Milled out of one block, through those sections: where along the arm, how high its top is, how low its bottom, half as wide
   * as it is, how much of its corners is cut off above and below. Each edge is broken, and worn.
   */
  hull(sections: readonly Section[], stuff: Stuff, file = 1.1, open = 1) {
    const rings = sections.map(([z, top, low, wide, cut, under = cut]) => {
      const sharp: Two[] = [[wide, low + under], [wide, top - cut], [wide - cut, top], [cut - wide, top], [-wide, top - cut], [-wide, low + under], [under - wide, low], [wide - under, low]];
      // each corner becomes two
      return { z, places: sharp.flatMap((p, i) => [sharp[(i + 7) % 8], sharp[(i + 1) % 8]].map((q): Two => {
        const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        const k = Math.min(file / l, 0.45);
        return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
      })) };
    });
    const [n, m] = [16, rings.length];
    const at = (i: number, j: number) => new THREE.Vector3(...rings[i].places[(j + n) % n], rings[i].z);
    // which way each of its facets looks
    const looks = rings.slice(1).map((_, i) => Array.from({ length: n }, (_, j) => {
      const [a, b, c, d] = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)];
      return new THREE.Vector3().crossVectors(c.sub(a), d.sub(b)).normalize();
    }));
    const soft = (i: number, j: number, k: number) => {
      const [mine, other] = [looks[i][j], looks[k]?.[j]];
      return other && mine.dot(other) > ROUND ? mine.clone().add(other).normalize() : mine;
    };
    for (let i = 0; i + 1 < m; i++)
      for (let j = 0; j < n; j++) {
        const worn = j % 2 ? 0.12 : 1;
        const [a, b] = [soft(i, j, i - 1), soft(i, j, i + 1)];
        this.sheet([[i, a], [i + 1, b]].map(([k, out]) => [j, j + 1].map((l): Corner => ({ at: at(k as number, l), out: out as THREE.Vector3, worn, open, along: rings[k as number].z }))), stuff);
      }
    for (const [i, s] of [[0, -1], [m - 1, 1]] as const) {
      const out = new THREE.Vector3(0, 0, s);
      const middle = Array.from({ length: n }, (_, j) => at(i, j)).reduce((a, b) => a.add(b)).divideScalar(n);
      const corner = (p: THREE.Vector3, worn: number): Corner => ({ at: p, out, worn, open, along: rings[i].z });
      const near = (j: number) => at(i, j).lerp(middle, 0.1);
      for (let j = 0; j < n; j++) {
        this.sheet([[corner(at(i, j), 0.9), corner(at(i, j + 1), 0.9)], [corner(near(j), 0.15), corner(near(j + 1), 0.15)]], stuff);
        this.face(corner(middle, 0.1), corner(near(j), 0.15), corner(near(j + 1), 0.15), stuff);
      }
    }
    return this;
  }

  /**
   * A rod, bent through those places; how thick it is along its way, 0..1, across and in height; `wound`: a strip of cloth goes
   * round it, so many times, each turn over the last.
   */
  rod(places: readonly Three[], thick: number | ((t: number) => number | Two), stuff: Stuff, { sides = 12, steps = 6 * places.length, wound = 0, worn = 0.2, open = 1, ends = true, tight = 0.5 } = {}) {
    const curve = new THREE.CatmullRomCurve3(places.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', tight);
    const [n, m] = [this.sides(sides), Math.max(places.length - 1, wound ? steps : this.sides(steps))];
    const long = curve.getLength();
    const frames = curve.computeFrenetFrames(m);
    const size = (t: number): Two => {
      const s = typeof thick === 'number' ? thick : thick(t);
      return typeof s === 'number' ? [s, s] : s;
    };
    // its sides are counted from above, whatever way it goes
    const at = Array.from({ length: m + 1 }, (_, i) => {
      const t = i / m;
      const way = curve.getTangentAt(t);
      const side = new THREE.Vector3(0, 1, 0).cross(way);
      if (side.lengthSq() < 1e-4) side.copy(frames.normals[i]);
      side.normalize();
      return { t, p: curve.getPointAt(t), side, up: way.clone().cross(side), way };
    });
    const strip = (t: number, a: number) => {
      const turn = t * wound + a / (2 * Math.PI);
      const k = turn - Math.floor(turn);
      return k; // 0, where the strip comes from under the next one; 1, its edge
    };
    const point = ({ t, p, side, up }: (typeof at)[number], a: number) => {
      const [rx, ry] = size(t);
      const more = wound ? 1.5 * strip(t, a) ** 1.5 - 0.6 : 0;
      return p.clone().addScaledVector(side, (rx + more) * Math.cos(a)).addScaledVector(up, (ry + more) * Math.sin(a));
    };
    const grid = at.map((place) =>
      Array.from({ length: n + 1 }, (_, j): Corner => {
        const a = (2 * Math.PI * j) / n;
        const [rx, ry] = size(place.t);
        const out = new THREE.Vector3().addScaledVector(place.side, Math.cos(a) / rx).addScaledVector(place.up, Math.sin(a) / ry).normalize();
        if (!wound) {
          const [u, v] = [size(Math.max(place.t - 0.01, 0)), size(Math.min(place.t + 0.01, 1))];
          out.addScaledVector(place.way, -(v[0] - u[0]) / (0.02 * long)).normalize();
        }
        const k = wound ? strip(place.t, a) : 0;
        // an edge of cloth is tilted towards where the strip goes, and hides the start of the next turn
        if (wound) out.addScaledVector(place.way, k > 0.82 ? 0.75 : -0.12).normalize();
        return { at: point(place, a), out, worn: wound ? THREE.MathUtils.smoothstep(k, 0.6, 0.95) : worn, open: open * (wound && k < 0.16 ? 0.35 + 4 * k : 1), along: place.t * (wound ? 1e3 * wound : long) + (wound ? (1e3 * a) / (2 * Math.PI) : 0) };
      }),
    );
    this.sheet(grid, stuff);
    if (ends)
      for (const [i, s] of [[0, -1], [m, 1]] as const) {
        const out = at[i].way.clone().multiplyScalar(s);
        const heart: Corner = { at: at[i].p.clone().addScaledVector(out, 0.25 * size(i / m)[0]), out, worn: 0.3, open, along: 0 };
        for (let j = 0; j < n; j++) this.face(heart, { ...grid[i][j], out: grid[i][j].out.clone().addScaledVector(out, 0.8).normalize(), worn: 0.9 }, { ...grid[i][j + 1], out: grid[i][j + 1].out.clone().addScaledVector(out, 0.8).normalize(), worn: 0.9 }, stuff);
      }
    return this;
  }

  /** The head of a rivet on a side of it: where, how wide. Both sides. */
  rivets(places: readonly Two[], x: number, r: number, stuff: Stuff = 'iron') {
    for (const side of [1, -1] as const)
      for (const [z, y] of places) {
        this.put([side * x, y, z], [0, side * 90, 0]);
        this.lathe([[r, -1], [r, 0.5], [r * 0.86, 1.2], [r * 0.5, 1.7], [0.01, 1.8]], stuff, 10);
      }
    return this.put();
  }

  /** All that is made: a piece for each thing that moves. */
  done() {
    const all = new Map<Part, THREE.BufferGeometry>();
    for (const [part, { at, out, made }] of this.heaps) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(at), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(out), 3));
      g.setAttribute('made', new THREE.BufferAttribute(new Float32Array(made), 4));
      all.set(part, g);
    }
    return all;
  }
}

/** Where along the arm, its top, its bottom, half its width, how much is cut off its upper corners, and off the lower ones. */
export type Section = readonly [z: number, top: number, low: number, wide: number, cut: number, under?: number];

interface Corner {
  at: THREE.Vector3;
  out: THREE.Vector3;
  worn: number;
  open: number;
  along: number;
}

const P = new THREE.Vector3();
const N = new THREE.Vector3();
const U = new THREE.Vector3();
const V = new THREE.Vector3();
const W = new THREE.Vector3();

/** A smooth line through a few places, for the outline of a plate. */
export function curved(places: readonly Two[], steps = 5, closed = false): Two[] {
  const line = new THREE.CatmullRomCurve3(places.map(([z, y]) => new THREE.Vector3(z, y, 0)), closed, 'centripetal');
  return line.getPoints(steps * (places.length - (closed ? 0 : 1))).slice(0, closed ? -1 : undefined).map((p) => [p.x, p.y] as const);
}

/** Places on a circle, z then y. */
export const arc = (z: number, y: number, r: number, from: number, to: number, steps: number): Two[] =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / steps) * Math.PI) / 180;
    return [z + r * Math.cos(a), y + r * Math.sin(a)] as const;
  });

/** A slit in a plate, its ends round: its middle, how long, how high; how much it leans forward, millimetres from its foot to its top. */
export function slit(z: number, y: number, long: number, high: number, lean = 0): Two[] {
  const c = Math.min(long, high) * 0.32;
  const [l, h] = [long / 2, high / 2];
  return ([[-l + c, -h], [l - c, -h], [l, -h + c], [l, h - c], [l - c, h], [c - l, h], [-l, h - c], [-l, c - h]] as const).map(([a, b]) => [z + a + (lean * b) / high, y + b]);
}
