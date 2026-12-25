import * as THREE from 'three';
import { SIDES, type HarvesterRig } from './Skeleton';

/** What Blender measured of the places the links go through: how open each is, then the sun on the sand it sees, on the left, on the right, and how that changes with the sun. */
type Place = [number, number, number, number, number, number];
export type Places = Record<'shoe' | 'cutter', Place[][]>;
type Point = readonly number[];

/** From the axes and units of Blender to those of the site. */
export function site(m: THREE.Matrix4, unit: number, to: THREE.Matrix4) {
  const e = m.elements;
  return to.set(e[0], e[8], -e[4], e[12] * unit, e[2], e[10], -e[6], e[14] * unit, -e[1], -e[9], e[5], -e[13] * unit, 0, 0, 0, 1);
}

/** Between two points of a line that closes on itself. */
function along(line: readonly Point[], u: number, out: number[]) {
  const n = line.length;
  const i = Math.floor(u);
  const f = u - i;
  const a = line[((i % n) + n) % n];
  const b = line[(((i + 1) % n) + n) % n];
  for (let k = 0; k < a.length; k++) out[k] = a[k] * (1 - f) + b[k] * f;
}

/** The shoes of its tracks and the cutters of its chains: all that runs round and round. */
export class Links {
  private readonly lit: THREE.InstancedBufferAttribute[];
  private spots: Record<'shoe' | 'cutter', Float32Array[]>[] = [];
  private readonly all = new THREE.Matrix4();
  private readonly local = new THREE.Matrix4();
  private readonly at = new THREE.Matrix4();
  private readonly tmp = { h: [0, 0], b: [0, 0], q: [0, 0, 0], c0: [0, 0, 0], c1: [0, 0, 0] };

  constructor(private readonly rig: HarvesterRig, private readonly places: Places, private readonly shoes: THREE.InstancedMesh, private readonly cutters: THREE.InstancedMesh) {
    // each link keeps its own wear all the way round
    this.lit = [shoes, cutters].map((o) => {
      const home = new Float32Array(4 * o.count);
      const from = o.instanceMatrix.array;
      for (let i = 0; i < o.count; i++) home.set([from[16 * i + 12], from[16 * i + 13], from[16 * i + 14], i], 4 * i);
      const lit = new THREE.InstancedBufferAttribute(new Float32Array(2 * o.count).fill(1), 2).setUsage(THREE.DynamicDrawUsage);
      o.geometry.setAttribute('home', new THREE.InstancedBufferAttribute(home, 4));
      o.geometry.setAttribute('lit', lit);
      o.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      return lit;
    });
    this.light(new THREE.Vector3());
  }

  /** The light of the places they go through. `away`: from the sun of the film to that of the site, on the axes of the machine. */
  light(away: THREE.Vector3) {
    this.spots = SIDES.map(([, m], e) => {
      const on = (kind: 'shoe' | 'cutter') =>
        this.places[kind].map((list) => Float32Array.from(list.flatMap((q) => [q[0], THREE.MathUtils.clamp(q[1 + e] + m * q[3] * away.x + q[4] * away.y + q[5] * away.z, 0, 1)])));
      return { shoe: on('shoe'), cutter: on('cutter') };
    });
  }

  private place(to: Float32Array, i: number, list: Float32Array, from: number, n: number, u: number) {
    const a = Math.floor(u);
    const f = u - a;
    const p = 2 * (from + (((a % n) + n) % n));
    const q = 2 * (from + ((((a + 1) % n) + n) % n));
    to[2 * i] = list[p] * (1 - f) + list[q] * f;
    to[2 * i + 1] = list[p + 1] * (1 - f) + list[q + 1] * f;
  }

  /** x, y, z of a link, on the axes of Blender, and where its middle is. */
  private stand(x: Point, y: Point, z: Point, p: Point) {
    const U = this.rig.unit;
    return this.local.set(x[0], z[0], -y[0], p[0] * U, x[2], z[2], -y[2], p[2] * U, -x[1], -z[1], y[1], -p[1] * U, 0, 0, 0, 1);
  }

  /** `run`, `cut`: metres the tracks and the chains have run. */
  step(out: Record<string, THREE.Matrix4>, run: number, cut: number) {
    const { rig, all, at, shoes, cutters, lit, spots } = this;
    const { h, b, q, c0, c1 } = this.tmp;
    const { belt, chain, leg_order: order, legs, unit: U } = rig;
    let i = 0;
    let n = belt.loop.length;
    let gone = run / ((belt.length * U) / belt.shoes);
    order.forEach((w, k) =>
      SIDES.forEach(([side, m], e) => {
        site(out[`unit_${w}_${side}`], U, all);
        const o = legs[w].at;
        for (const x of [-1, 1])
          for (let j = 0; j < belt.shoes; j++, i++) {
            const u = (j + gone) % belt.shoes;
            along(belt.loop, (u * n) / belt.shoes, h);
            along(belt.loop, ((u + 1) * n) / belt.shoes, b);
            const l = Math.hypot(b[0] - h[0], b[1] - h[1]);
            const d0 = (b[0] - h[0]) / l;
            const d1 = (b[1] - h[1]) / l;
            const p = [m * (o[0] + x * belt.apart), o[1] + (h[0] + b[0]) / 2, o[2] + (h[1] + b[1]) / 2];
            shoes.setMatrixAt(i, at.multiplyMatrices(all, this.stand([-1, 0, 0], [0, d0, d1], [0, d1, -d0], p)));
            this.place(lit[0].array as Float32Array, i, spots[e].shoe[k], x > 0 ? belt.shoes : 0, belt.shoes, u);
          }
      }),
    );
    i = 0;
    n = chain.path.length;
    gone = cut / ((chain.length * U) / chain.cutters);
    SIDES.forEach(([side, m], e) => {
      site(out[`jaw_${side}`], U, all);
      for (let j = 0; j < chain.cutters; j++, i++) {
        const u = (j + gone) % chain.cutters;
        const v = (u * n) / chain.cutters;
        along(chain.path, v, q);
        along(chain.path, v - 1, c0);
        along(chain.path, v + 1, c1);
        const l = Math.hypot(c1[0] - c0[0], c1[1] - c0[1], c1[2] - c0[2]);
        const d = [(c1[0] - c0[0]) / l, (c1[1] - c0[1]) / l, (c1[2] - c0[2]) / l];
        const g = Math.hypot(d[0], d[1]) * chain.side;
        const y = [-d[1] / g, d[0] / g, 0];
        const z = [d[1] * y[2] - d[2] * y[1], d[2] * y[0] - d[0] * y[2], d[0] * y[1] - d[1] * y[0]];
        cutters.setMatrixAt(i, at.multiplyMatrices(all, this.stand([m * d[0], d[1], d[2]], [m * y[0], y[1], y[2]], [z[0], m * z[1], m * z[2]], [m * q[0], q[1], q[2]])));
        this.place(lit[1].array as Float32Array, i, spots[e].cutter[0], 0, chain.cutters, u);
      }
    });
    for (const o of [shoes, cutters]) o.instanceMatrix.needsUpdate = true;
    for (const a of lit) a.needsUpdate = true;
  }
}
