import * as THREE from 'three';

/** Its hide is known between these distances behind its first joint, metres: the head is no place to stand. */
const FROM = 420;
const TO = 2240;
/** Its triangles are sorted in boxes: so long, metres, so many round it. */
const LONG = 16;
const ROUND = 64;
/**
 * The edges one can get hold of: behind them the hide falls by at least so much within so many metres. They are looked for
 * at that angle from the middle of its back, where they come out of the sand, radians; never two within `apart`, metres.
 */
const EDGE = { falls: 11, within: 5, at: 0.98, apart: 40 };
/**
 * Then each one is followed, from where a hook may bite it to where one stands, radians, every so many; from one of these
 * to the next it wanders by so much along the body at most, metres; it must fall by so much everywhere, and be as high as
 * that a few metres in front of it, for one to stand there.
 */
const ALONG = { from: 0.42, to: 1.34, every: 0.02, wanders: 5, falls: 6, stands: 7, level: 4 };
/** Such an edge falls over that many metres; it starts to at most so many before the steepest of it, where few triangles make a slope of its lip; by so much, it is past it. */
const FALLS = 3;
const LIP = { slopes: 6, past: 2 };
const POINTS = Math.round((ALONG.to - ALONG.from) / ALONG.every) + 1;
/** Triangles sorted before something else may be done. */
const WORK = 6000;

const TURN = 2 * Math.PI;
const wrap = (a: number) => a - TURN * Math.round(a / TURN);

/** The edge of a great ring, on one side of it: how far behind its first joint it is, metres, from the first angle of ALONG to the last. */
export type Edge = Float32Array;

interface Piece {
  mesh: THREE.SkinnedMesh;
  /** each point at rest: metres behind the first joint, angle, metres from the axis */
  polar: Float32Array;
}

/**
 * The hide of the worm as something to hold on to and to stand on: where each
 * place of it is by now, however it bends. A place is known by two numbers, at
 * rest: how far behind its first joint it is, metres, and how far round from the
 * middle of its back, radians, to its right.
 */
export class Hide {
  /** the great rings, from its head to its tail: on its right side, on its left side */
  readonly edges: Record<1 | -1, Edge[]> = { 1: [], [-1]: [] };
  private readonly pieces: Piece[] = [];
  /** which triangles there are in each box: piece and first corner, two numbers for each */
  private readonly boxes: number[][] = Array.from({ length: Math.ceil((TO - FROM) / LONG) * ROUND }, () => []);
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly c = new THREE.Vector3();
  /** what was found last: which piece, its three corners, what each counts for */
  private readonly found = { piece: 0, i: [0, 0, 0], k: [0, 0, 0], r: 0 };

  /** The rings of the file, wherever its mouth is not. */
  static *of(meshes: readonly THREE.SkinnedMesh[]): Generator<void, Hide> {
    const hide = new Hide();
    for (const mesh of meshes) yield* hide.sort(mesh);
    for (const side of [1, -1] as const) yield* hide.search(side);
    return hide;
  }

  private *sort(mesh: THREE.SkinnedMesh): Generator<void> {
    const at = mesh.geometry.getAttribute('position');
    const index = mesh.geometry.getIndex()!;
    const rest = new THREE.Matrix4().multiplyMatrices(mesh.skeleton.boneInverses[0], mesh.bindMatrix);
    const polar = new Float32Array(at.count * 3);
    const v = this.a;
    for (let i = 0; i < at.count; i++) {
      v.fromBufferAttribute(at, i).applyMatrix4(rest);
      polar.set([-v.z, Math.atan2(-v.x, v.y), Math.hypot(v.x, v.y)], 3 * i);
    }
    yield;
    const piece = this.pieces.push({ mesh, polar }) - 1;
    for (let t = 0; t < index.count; t += 3) {
      if (t % (3 * WORK) === 0) yield;
      const [i, j, k] = [3 * index.getX(t), 3 * index.getX(t + 1), 3 * index.getX(t + 2)];
      const [low, high] = [Math.min(polar[i], polar[j], polar[k]), Math.max(polar[i], polar[j], polar[k])];
      if (high < FROM || low >= TO) continue;
      const [q, r] = [wrap(polar[j + 1] - polar[i + 1]), wrap(polar[k + 1] - polar[i + 1])];
      const [left, right] = [polar[i + 1] + Math.min(0, q, r), polar[i + 1] + Math.max(0, q, r)];
      for (let m = Math.max(Math.floor((low - FROM) / LONG), 0); m <= Math.min(Math.floor((high - FROM) / LONG), this.boxes.length / ROUND - 1); m++)
        for (let n = Math.floor((left / TURN) * ROUND); n <= Math.floor((right / TURN) * ROUND); n++) this.boxes[m * ROUND + (((n % ROUND) + ROUND) % ROUND)].push(piece, t);
    }
  }

  /** Finds the hide there, the outermost where it folds: how far it is from the axis at rest, metres; 0: nothing there. */
  radius(behind: number, angle: number) {
    const { found } = this;
    found.r = 0;
    const m = Math.floor((behind - FROM) / LONG);
    const box = this.boxes[m * ROUND + (((Math.floor((angle / TURN) * ROUND) % ROUND) + ROUND) % ROUND)];
    if (!box || behind < FROM) return 0;
    for (let n = 0; n < box.length; n += 2) {
      const { mesh, polar: p } = this.pieces[box[n]];
      const index = mesh.geometry.getIndex()!;
      const t = box[n + 1];
      const [i, j, k] = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
      const [x0, x1, x2] = [p[3 * i] - behind, p[3 * j] - behind, p[3 * k] - behind];
      const [y0, y1, y2] = [wrap(p[3 * i + 1] - angle), wrap(p[3 * j + 1] - angle), wrap(p[3 * k + 1] - angle)];
      const all = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
      if (Math.abs(all) < 1e-9) continue;
      const [a, b] = [(x1 * y2 - x2 * y1) / all, (x2 * y0 - x0 * y2) / all];
      const c = 1 - a - b;
      if (a < -1e-4 || b < -1e-4 || c < -1e-4) continue;
      const r = a * p[3 * i + 2] + b * p[3 * j + 2] + c * p[3 * k + 2];
      if (r > found.r) Object.assign(found, { piece: box[n], i: [i, j, k], k: [a, b, c], r });
    }
    return found.r;
  }

  /** Where that place is by now, in the world, and which way the hide faces there. False: nothing is known of it. */
  place(behind: number, angle: number, at: THREE.Vector3, normal?: THREE.Vector3) {
    if (!this.radius(behind, angle)) return false;
    const { piece, i, k } = this.found;
    const { mesh } = this.pieces[piece];
    const position = mesh.geometry.getAttribute('position');
    const corners = [this.a, this.b, this.c];
    corners.forEach((v, n) => mesh.applyBoneTransform(i[n], v.fromBufferAttribute(position, i[n])).applyMatrix4(mesh.matrixWorld));
    at.set(0, 0, 0);
    corners.forEach((v, n) => at.addScaledVector(v, k[n]));
    if (normal) normal.crossVectors(this.b.sub(this.a), this.c.sub(this.a)).normalize();
    return true;
  }

  /** How much the hide falls right behind that place, metres. */
  private falls(behind: number, angle: number) {
    const r = this.radius(behind, angle);
    let least = r;
    for (let d = 1; d <= EDGE.within; d++) least = Math.min(least, this.radius(behind + d, angle) || r);
    return r - least;
  }

  private *search(side: 1 | -1): Generator<void> {
    let last = -Infinity;
    for (let l = FROM + LONG; l < TO - LONG; l++) {
      if (l % 32 === 0) yield;
      const much = this.falls(l, side * EDGE.at);
      if (much < EDGE.falls || l - last < EDGE.apart) continue;
      // the very edge of it
      let [best, most] = [l, much];
      for (let d = 1; d <= EDGE.within; d++) {
        const f = this.falls(l + d, side * EDGE.at);
        if (f > most) [best, most] = [l + d, f];
      }
      last = best;
      const edge = this.follow(best, side);
      if (edge) this.edges[side].push(edge);
      yield;
    }
  }

  /** From where it was found, up and down. Null: another ring covers it somewhere, or it stops. */
  private follow(from: number, side: 1 | -1): Edge | null {
    const lips = new Float32Array(POINTS);
    const first = Math.round((EDGE.at - ALONG.from) / ALONG.every);
    for (const way of [1, -1])
      for (let n = way === 1 ? first : first - 1, l = from; n >= 0 && n < POINTS; n += way) {
        const angle = side * (ALONG.from + n * ALONG.every);
        const found = this.ridge(l - ALONG.wanders, l + ALONG.wanders, angle, ALONG.falls);
        if (!found || Math.abs(this.radius(found - 0.5, angle) - this.radius(found - ALONG.stands, angle)) > ALONG.level) return null;
        lips[n] = l = found;
      }
    // never past the very edge, and without its smallest jags
    const least = lips.map((_, n) => Math.min(...lips.subarray(Math.max(n - 1, 0), n + 2)));
    return least.map((_, n) => {
      const some = least.subarray(Math.max(n - 1, 0), n + 2);
      return some.reduce((sum, l) => sum + l, 0) / some.length;
    });
  }

  /** The very edge of what falls most between these two places, metres behind its first joint; 0: nothing there falls by so much. */
  ridge(from: number, to: number, angle: number, falls: number) {
    const high = Array.from({ length: Math.ceil(to - from) + FALLS + 1 }, (_, i) => this.radius(from + i, angle));
    let [best, most] = [-1, falls];
    for (let i = 0; i + FALLS < high.length; i++) if (high[i] - high[i + FALLS] > most) [best, most] = [i, high[i] - high[i + FALLS] + 0.3];
    if (best < 0) return 0;
    // where it starts to fall
    let [at, top, past] = [from + best, high[best], from + best + FALLS];
    for (let d = 1; d <= LIP.slopes; d++) {
      const r = this.radius(from + best - d, angle);
      if (r > top) [at, top] = [from + best - d, r];
    }
    while (past - at > 0.2) {
      const l = (at + past) / 2;
      if (this.radius(l, angle) > top - LIP.past) at = l;
      else past = l;
    }
    return at;
  }

  /** How far behind its first joint that edge is, so far round from the middle of its back, metres. */
  static along(edge: Edge, angle: number) {
    const f = Math.min(Math.max((Math.abs(angle) - ALONG.from) / ALONG.every, 0), POINTS - 1.001);
    const n = Math.floor(f);
    return edge[n] + (edge[n + 1] - edge[n]) * (f - n);
  }
}
