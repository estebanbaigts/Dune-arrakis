import * as THREE from 'three';
import type { Wings } from './Gait';
import { MOVES, type Clip, type Kind, type Make, type Move } from './Make';

/** Where a foot must be: under its sole, and which way is up for it, axes of the craft; 0 as its move has it .. 1 there. */
export interface Step {
  at: THREE.Vector3;
  up: THREE.Vector3;
  k: number;
}

/** Everything that moves in it, at one moment. */
export interface Pose {
  wings: Wings;
  /** beats so far */
  beats: number;
  /** weights of the craft its wings carry; -1..1: which one rises, the right one, the left one */
  load: number;
  lift: number;
  /** degrees */
  tailPitch: number;
  tailYaw: number;
  /** 0 out .. 1 away: the left leg, the right one; 0 it stands .. 1 it stretches towards the sand */
  legs: readonly number[];
  reaches: number;
  /** none: as Blender has them stand */
  steps?: readonly Step[];
  /** how far its turbines have turned, radians */
  fan: number;
}

const DEG = Math.PI / 180;
/** A wing that rises, or sinks: at the shoulder, about its span at the wrist, radians. */
const LIFTS = { arm: 0.11, hand: 0.1 } as const;
/** For each weight more than its own that it carries: degrees at the shoulder; how much more its blades bend. */
const LOADS = { arm: 1.1, blades: 0.22 } as const;
/** A leg is never quite straight, nor closed: metres. */
const STRAIGHT = 0.004;
const CLOSED = 0.9;

const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);

const V = Array.from({ length: 9 }, () => new THREE.Vector3());
const Q = Array.from({ length: 8 }, () => new THREE.Quaternion());
const BASIS = new THREE.Matrix4();

/** The turn of a bone that points along `way`, bent in the plane across the craft, away from where it points at rest. */
function swing(to: THREE.Quaternion, rest: readonly [number, number, number], way: THREE.Vector3) {
  const basis = (q: THREE.Quaternion, w: THREE.Vector3) => {
    const x = w.normalize();
    const z = V[7].crossVectors(X, x).normalize();
    return q.setFromRotationMatrix(BASIS.makeBasis(x, V[8].crossVectors(z, x), z));
  };
  const from = basis(Q[6], V[6].set(...rest)).invert();
  return basis(to, way).multiply(from);
}
/** The other side of the craft is its mirror. */
const mirrored = (q: THREE.Quaternion) => q.set(q.x, -q.y, -q.z, q.w);

/** The skeleton of one martinet: its moves, mixed; its legs, each on its own sand. */
export class Joints {
  /** for the shaders: three rows of four numbers a bone, from the points as they are written to the axes of the craft */
  readonly out: Float32Array;
  /** how much the blades of the left wing and of the right one bend */
  readonly loads: [number, number] = [0, 0];
  /** how each bone is turned and where it is: from the one that carries it, then in the axes of the craft */
  private readonly turns: Float32Array;
  private readonly places: Float32Array;
  readonly turned: Float32Array;
  readonly placed: Float32Array;
  private readonly named: Record<'arm' | 'hand' | 'thigh' | 'shin' | 'foot' | 'knee' | 'ankle' | 'fan', [number, number]>;
  private readonly tail: number[];

  constructor(readonly make: Make) {
    const n = make.names.length;
    this.out = new Float32Array(12 * n);
    this.turns = new Float32Array(4 * n);
    this.places = new Float32Array(3 * n);
    this.turned = new Float32Array(4 * n);
    this.placed = new Float32Array(3 * n);
    const both = (name: string): [number, number] => [make.bone(`${name}_L`), make.bone(`${name}_R`)];
    this.named = { arm: both('arm'), hand: both('hand'), thigh: both('thigh'), shin: both('shin'), foot: both('foot'), knee: both('knee'), ankle: both('ankle'), fan: both('fan') };
    this.tail = make.names.flatMap((name, i) => (/_tail_/.test(name) && make.names[make.parents[i]] === 'body' ? [i] : []));
  }

  private get(b: number, q: THREE.Quaternion) {
    return q.fromArray(this.turns, 4 * b);
  }
  private set(b: number, q: THREE.Quaternion) {
    q.toArray(this.turns, 4 * b);
  }

  /** So much of a move, `at` seconds into it, on top of what is already there. */
  private add(kind: Kind, clip: Clip, k: number, at: number, loops: boolean) {
    const bones = this.make.moved[kind];
    const n = bones.length;
    const moment = clamp(at / clip.seconds, 0, 1) * (clip.count - 1);
    const i = Math.min(Math.floor(moment), clip.count - 2);
    const share = [k * (1 - (moment - i)), k * (moment - i)];
    const { turns, places } = this;
    for (let s = 0; s < 2; s++) {
      const w = share[s];
      if (w === 0) continue;
      const row = (loops && i + s === clip.count - 1 ? 0 : i + s) * n;
      for (let j = 0; j < n; j++) {
        const [a, b, c] = [4 * (row + j), 4 * bones[j], 3 * bones[j]];
        const from = clip.turns;
        const same = turns[b] * from[a] + turns[b + 1] * from[a + 1] + turns[b + 2] * from[a + 2] + turns[b + 3] * from[a + 3] < 0 ? -w : w;
        turns[b] += same * from[a];
        turns[b + 1] += same * from[a + 1];
        turns[b + 2] += same * from[a + 2];
        turns[b + 3] += same * from[a + 3];
        const p = 3 * (row + j);
        places[c] += w * clip.places[p];
        places[c + 1] += w * clip.places[p + 1];
        places[c + 2] += w * clip.places[p + 2];
      }
      if (kind === 'wings') for (const side of [0, 1] as const) this.loads[side] += w * clip.loads[2 * (row / n) + side];
    }
  }

  private clear(kind: Kind) {
    for (const b of this.make.moved[kind]) {
      this.turns.fill(0, 4 * b, 4 * b + 4);
      this.places.fill(0, 3 * b, 3 * b + 3);
    }
  }

  private even(kind: Kind) {
    const { turns } = this;
    for (const j of this.make.moved[kind]) {
      const b = 4 * j;
      const long = Math.hypot(turns[b], turns[b + 1], turns[b + 2], turns[b + 3]) || 1;
      for (let i = b; i < b + 4; i++) turns[i] /= long;
    }
  }

  /** Turns a bone on top of what its move does, about an axis of the one that carries it. */
  private lean(b: number, axis: 0 | 1 | 2, angle: number) {
    if (Math.abs(angle) < 1e-5) return;
    Q[0].set(0, 0, 0, Math.cos(angle / 2));
    Q[0][(['x', 'y', 'z'] as const)[axis]] = Math.sin(angle / 2);
    this.set(b, this.get(b, Q[1]).premultiply(Q[0]));
  }

  pose(p: Pose) {
    const { make, named, turns, places } = this;
    const { clips } = make;
    for (let i = 0; i < make.names.length; i++) turns.set([0, 0, 0, 1], 4 * i);
    places.set(make.pins);

    // ---- the moves
    this.clear('wings');
    this.loads[0] = this.loads[1] = 0;
    const { wings: w } = p;
    for (const move of MOVES.wings) if (w[move] > 1e-4) this.add('wings', clips[move], w[move], move === 'wake' ? w.woken : move === 'beat' ? (((p.beats % 1) + 1) % 1) * clips.beat.seconds : 0, move === 'beat');
    this.even('wings');
    this.clear('legs');
    // each leg has its own: the bones of a side carry its letter
    this.stride(p);

    // ---- on top of them: what it carries, which way it leans, its tail
    const flown = 1 - w.wake;
    const bend = (LOADS.arm * (p.load - 1) * flown + w.bend) * DEG;
    this.lean(named.arm[0], 2, LIFTS.arm * p.lift + bend);
    this.lean(named.arm[1], 2, LIFTS.arm * p.lift - bend);
    this.lean(named.hand[0], 0, -LIFTS.hand * p.lift);
    this.lean(named.hand[1], 0, LIFTS.hand * p.lift);
    for (const side of [0, 1] as const) this.loads[side] = clamp(this.loads[side] + LOADS.blades * (p.load - 1) * flown, -0.6, 1.5);
    for (const b of this.tail) {
      this.lean(b, 0, p.tailPitch * DEG);
      this.lean(b, 1, p.tailYaw * DEG);
    }
    this.lean(named.fan[0], 2, p.fan);
    this.lean(named.fan[1], 2, -p.fan);
    if (p.steps) for (const side of [0, 1] as const) this.stand(side, p.steps[side]);
    this.follow();
  }

  /** The legs: away, out, or standing. */
  private stride(p: Pose) {
    const { make } = this;
    const bones = make.moved.legs;
    const [tucked, reach, stand] = MOVES.legs.map((m) => make.clips[m as Move]);
    for (let j = 0; j < bones.length; j++) {
      const b = bones[j];
      const away = p.legs[make.names[b].endsWith('_L') ? 0 : 1];
      const shares = [away, (1 - away) * p.reaches, (1 - away) * (1 - p.reaches)];
      [tucked, reach, stand].forEach(({ turns, places }, i) => {
        const w = shares[i];
        if (w === 0) return;
        let dot = 0;
        for (let k = 0; k < 4; k++) dot += this.turns[4 * b + k] * turns[4 * j + k];
        for (let k = 0; k < 4; k++) this.turns[4 * b + k] += (dot < 0 ? -w : w) * turns[4 * j + k];
        for (let k = 0; k < 3; k++) this.places[3 * b + k] += w * places[3 * j + k];
      });
    }
    this.even('legs');
  }

  /** Hip and knee bend for the foot to be there, and it lies along its slope. Worked out as a left leg; the right one is its mirror. */
  private stand(side: 0 | 1, { at, up, k }: Step) {
    if (k <= 0) return;
    const { info: { leg } } = this.make;
    const mirror = side ? -1 : 1;
    const lies = V[0].copy(up);
    const ankle = V[1].copy(at).addScaledVector(up, leg.sole);
    ankle.x *= mirror;
    const hip = V[2].set(...leg.hip);
    const way = V[3].subVectors(ankle, hip);
    const far = clamp(way.length(), CLOSED, leg.thigh + leg.shin - STRAIGHT);
    way.normalize();
    const along = (leg.thigh ** 2 - leg.shin ** 2 + far ** 2) / (2 * far);
    const out = V[4].crossVectors(X, way).normalize();
    const knee = V[5].copy(hip).addScaledVector(way, along).addScaledVector(out, Math.sqrt(Math.max(leg.thigh ** 2 - along * along, 0)));
    ankle.copy(hip).addScaledVector(way, far).sub(knee);
    const thigh = swing(Q[1], leg.rest.thigh, knee.sub(hip));
    const shin = swing(Q[2], leg.rest.shin, ankle);
    if (side) {
      mirrored(thigh);
      mirrored(shin);
    }
    const { named } = this;
    const [T, S, F] = [named.thigh[side], named.shin[side], named.foot[side]];
    const [t, s, f] = [this.get(T, Q[3]), this.get(S, Q[4]), this.get(F, Q[5])];
    const foot = Q[0].copy(t).multiply(s).multiply(f).premultiply(Q[7].setFromUnitVectors(Y, lies));
    t.slerp(thigh, k);
    this.set(T, t);
    s.slerp(Q[7].copy(t).invert().multiply(shin), k);
    this.set(S, s);
    const back = Q[7].copy(t).multiply(s).invert();
    f.slerp(foot.premultiply(back), k);
    this.set(F, f);
    // the pins of the knee and of the ankle stay level
    this.set(named.ankle[side], back);
    this.set(named.knee[side], t.invert());
  }

  /** Each bone goes along with the one that carries it. */
  private follow() {
    const { make: { order, parents, binds, scale }, turns: q, places: p, turned: w, placed: o, out } = this;
    for (const i of order) {
      const [a, b] = [4 * i, 3 * i];
      const parent = parents[i];
      if (parent < 0) {
        for (let k = 0; k < 4; k++) w[a + k] = q[a + k];
        for (let k = 0; k < 3; k++) o[b + k] = p[b + k];
      } else {
        const c = 4 * parent;
        const d = 3 * parent;
        const [px, py, pz, pw] = [w[c], w[c + 1], w[c + 2], w[c + 3]];
        const [x, y, z, s] = [q[a], q[a + 1], q[a + 2], q[a + 3]];
        w[a] = pw * x + px * s + py * z - pz * y;
        w[a + 1] = pw * y + py * s + pz * x - px * z;
        w[a + 2] = pw * z + pz * s + px * y - py * x;
        w[a + 3] = pw * s - px * x - py * y - pz * z;
        const [vx, vy, vz] = [p[b], p[b + 1], p[b + 2]];
        const [tx, ty, tz] = [2 * (py * vz - pz * vy), 2 * (pz * vx - px * vz), 2 * (px * vy - py * vx)];
        o[b] = o[d] + vx + pw * tx + py * tz - pz * ty;
        o[b + 1] = o[d + 1] + vy + pw * ty + pz * tx - px * tz;
        o[b + 2] = o[d + 2] + vz + pw * tz + px * ty - py * tx;
      }
      const [x, y, z, s] = [w[a], w[a + 1], w[a + 2], w[a + 3]];
      const [xx, yy, zz, xy, xz, yz, xs, ys, zs] = [2 * x * x, 2 * y * y, 2 * z * z, 2 * x * y, 2 * x * z, 2 * y * z, 2 * x * s, 2 * y * s, 2 * z * s];
      const r = [1 - yy - zz, xy - zs, xz + ys, xy + zs, 1 - xx - zz, yz - xs, xz - ys, yz + xs, 1 - xx - yy];
      for (let k = 0; k < 3; k++) {
        const at = 12 * i + 4 * k;
        out[at] = scale * r[3 * k];
        out[at + 1] = scale * r[3 * k + 1];
        out[at + 2] = scale * r[3 * k + 2];
        out[at + 3] = r[3 * k] * binds[b] + r[3 * k + 1] * binds[b + 1] + r[3 * k + 2] * binds[b + 2] + o[b + k];
      }
    }
  }
}
