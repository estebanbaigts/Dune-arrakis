import * as THREE from 'three';
import { gently } from '../core/gently';
import type { Land } from '../world/Land';
import { Hold } from './Hold';
import type { Under } from './Ray';
import { Vessel, type Make, type Mouth, type Scale } from './Vessel';

const { clamp, damp, lerp, smoothstep, euclideanModulo } = THREE.MathUtils;
type Three = readonly [number, number, number];

/** What Blender measured on it: metres and radians, x to its left, y up, z ahead, from the sand between its feet. */
export interface AnvilTold {
  size: { wide: number; long: number; low: number; top: number };
  feet: { at: Three[]; up: number; out: number };
  gate: { leaf: number; drop: number; wide: number; floor: number };
  ramp: { up: number; fold: number; pin: Three; jack: Three; top: Three; sill: Three; wide: number };
  crane: { foot: Three; eye: Three; boom: Three; jib: Three; end: Three; line: number };
  turrets: Record<string, { at: Three; yaw: number; size: number; twin?: boolean }>;
  guns: { rise: number };
  jets: { at: Three; way: Three; radius: number; lift?: boolean }[];
  deck: { high: number; spots: Three[]; radius: number[] };
}

const SCALE: Scale = {
  heart: [0, 27.4, 9.8], reach: 39.6, near: 190, far: 300, low: 9, map: [2048, 1024], keep: 0.12,
  hulls: [[0, 15, 0, 11.5], [0, 17, 9, 9], [0, 16, -10, 9.5], [0, 33, 0, 12], [0, 34, 24, 9], [0, 34, 38, 6], [11, 5, 11, 4], [-11, 5, 11, 4], [11, 5, -12, 4], [-11, 5, -12, 4]],
};
/** Seconds for its legs to come out, its gate to open, its gangway to come down. */
export const TAKES = { legs: 6.5, gate: 5, ramp: 9 };
/** How its crane is held when it does nothing; radians, and metres of rope. */
const HOME = { turn: 0, boom: 0, jib: 0, line: 5.2 };
/** Its hold is seen through the open gate from no farther than this, what stands on its deck neither: metres. And the room itself, a little larger. */
const SEEN = { hold: 1400, deck: 420, room: [6.2, 8, 20.2, -8, 18] } as const;
/** Its fire, against the mouths of its engines: those that push it, those that hold it up; how bright. */
const FIRE = { wide: 0.72, long: 3.4, down: 3.8, shines: 26 };

export type TurretName = 'foot_F_L' | 'foot_F_R' | 'foot_M_L' | 'foot_M_R' | 'deck_L' | 'deck_R';
interface Turret {
  /** as Blender calls it, and its side when there are two of them */
  readonly name: string;
  readonly side: string;
  readonly home: number;
  readonly size: number;
  /** how far to each side it turns */
  readonly reach: number;
  yaw: number;
  rise: number;
  point: THREE.Vector3 | null;
  readonly kick: { a: number; b: number };
  gun: 'a' | 'b';
}
interface Foot {
  readonly name: 'F_L' | 'F_R' | 'B_L' | 'B_R';
  readonly x: number;
  readonly z: number;
  readonly lean: THREE.Quaternion;
  drop: number;
  /** where it stands, in the world */
  readonly at: THREE.Vector3;
}

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const V = Array.from({ length: 13 }, () => new THREE.Vector3());
const Q = Array.from({ length: 4 }, () => new THREE.Quaternion());
const M = new THREE.Matrix4();

/** The Enclume: a carrier sixty metres high on four feet, a gate and a gangway, a deck where craft land, a crane, six turrets. */
export class Anvil extends Vessel {
  readonly told: AnvilTold;
  /** wanted: 1 out, open, down; where they are is in `now` */
  legs = 1;
  gate = 1;
  ramp = 1;
  /** turns of its radar per second */
  radar = 0;
  readonly crane = { ...HOME };
  readonly now = { legs: 1, gate: 1, ramp: 1, radar: 0, planted: 0, sill: 0, crane: { ...HOME, speed: 0 }, swing: [0, 0, 0, 0] };
  readonly feet: Foot[];
  readonly turrets: Record<TurretName, Turret>;

  constructor(make: Make<AnvilTold>, uniforms: Record<string, THREE.IUniform>, land: Land, box: THREE.BoxGeometry) {
    super(make, SCALE, uniforms, null, land, box);
    const told = (this.told = make.told);
    this.feet = (['F', 'B'] as const).flatMap((n, i) =>
      (['L', 'R'] as const).map((s): Foot => ({ name: `${n}_${s}`, x: told.feet.at[i][0] * (s === 'L' ? 1 : -1), z: told.feet.at[i][2], lean: new THREE.Quaternion(), drop: 0, at: new THREE.Vector3() })),
    );
    this.turrets = {} as Record<TurretName, Turret>;
    for (const [name, t] of Object.entries(told.turrets))
      for (const side of t.twin ? ['_L', '_R'] : [''])
        this.turrets[(name + side) as TurretName] = { name, side, home: side === '_R' ? -t.yaw : t.yaw, size: t.size, reach: name[0] === 'f' ? 1.25 : 1.9, yaw: 0, rise: 0, point: null, kick: { a: 0, b: 0 }, gun: 'a' };
    const mouths = told.jets.map(({ at, way, radius, lift }): Mouth => {
      const down = lift ?? way[1] < -0.5;
      return { at: new THREE.Vector3(...at), way: new THREE.Vector3(...way), wide: radius * FIRE.wide, high: radius * FIRE.wide, long: radius * (down ? FIRE.down : FIRE.long), power: down ? 'lift' : 'jets' };
    });
    this.light(mouths, uniforms, FIRE.shines);
    this.power.embers = 0.15;
    this.power.lamps = 0.4;
    this.pose(0, 0);
  }

  private hold: Hold | null = null;
  /** Its hold, and what one uses on its deck: built here, a little at a time. */
  async furnish() {
    const hold = (this.hold = await gently(Hold.build(this.lighting, this.make.phone)));
    this.group.add(hold.room, hold.deck);
    hold.cast.matrixWorld = this.group.matrixWorld;
    this.props.push(hold.cast);
    this.reshade();
  }
  draw(renderer: THREE.WebGLRenderer, eye: Readonly<THREE.Vector3>, sun: THREE.Vector3, lies = false) {
    super.draw(renderer, eye, sun, lies);
    if (!this.hold) return;
    const { room, deck, gate, leaf } = this.hold;
    const away = this.heart.distanceTo(eye);
    const [wide, low, high, back, ahead] = SEEN.room;
    const p = this.in(V[0].copy(eye));
    gate.value = smoothstep(this.now.gate, 0, 0.55);
    leaf.value = Math.abs(this.bones.door_L.position.x - this.rest.door_L.x);
    room.visible = (this.now.gate > 0 && away < SEEN.hold) || (Math.abs(p.x) < wide && p.y > low && p.y < high && p.z > back && p.z < ahead);
    deck.visible = away < SEEN.deck;
  }
  get meshes() {
    return this.hold ? [...super.meshes, this.hold.room, this.hold.deck] : super.meshes;
  }
  dispose() {
    this.hold?.dispose();
    super.dispose();
  }

  /** Its bones, `dt` seconds later, once `group` is placed. `ground`: how high the sand is under it. */
  pose(dt: number, ground: number) {
    const { now, told, bones, rest } = this;
    let moves = false;
    for (const k of ['legs', 'gate', 'ramp'] as const) {
      const by = clamp(this[k] - now[k], -dt / TAKES[k], dt / TAKES[k]);
      moves ||= by !== 0;
      now[k] += by;
    }
    // ---- the gate: the blade goes up first, then the leaves slide into the wall
    const blade = smoothstep(now.gate, 0, 0.55);
    const leaf = smoothstep(now.gate, 0.35, 1);
    bones.door_L.position.x = rest.door_L.x + told.gate.leaf * leaf;
    bones.door_R.position.x = rest.door_R.x - told.gate.leaf * leaf;
    bones.drop.position.y = rest.drop.y + told.gate.drop * blade;
    this.legsOut();
    this.gangway();
    moves = this.hoist(dt) || moves;
    for (const t of Object.values(this.turrets)) moves = this.turret(t, dt) || moves;
    now.radar = (now.radar + this.radar * dt * 2 * Math.PI) % (2 * Math.PI);
    bones.radar.quaternion.setFromAxisAngle(Y, now.radar);
    // the shadow of its radar alone is not worth drawing all of it again
    this.stand(ground, moves);
    this.stirs ||= this.radar > 0;
    this.blow(dt);
  }

  private legsOut() {
    const { now, told, bones, rest } = this;
    const k = smoothstep(now.legs, 0, 1);
    for (const f of this.feet) {
      bones[`leg_${f.name}`].position.y = rest[`leg_${f.name}`].y + told.feet.up * (1 - k) + clamp(f.drop, -told.feet.out, told.feet.up) * k;
      bones[`pad_${f.name}`].quaternion.identity().slerp(f.lean, k * now.planted);
    }
  }

  /** The gangway: it comes down folded, opens, then lies on the sand. `sill`: how much higher the sand is there than under its feet. */
  private gangway() {
    const { now, told: { ramp: r }, bones, rest } = this;
    const k = now.ramp;
    const rise = Math.atan2(r.top[1] - r.sill[1], r.sill[2] - r.top[2]);
    // down, up, and where it waits for its second half
    const [low, high, half] = [this.slope, r.up - rise, 0.3];
    const at = lerp(lerp(high, half, smoothstep(k, 0, 0.45)), low, smoothstep(k, 0.62, 1));
    bones.ramp_a.quaternion.setFromAxisAngle(X, -(at + rise));
    bones.ramp_b.quaternion.setFromAxisAngle(X, r.fold * (1 - smoothstep(k, 0.28, 0.8)));
    for (const s of ['L', 'R'] as const) {
      const pin = V[0].copy(rest[`rod_${s}`]).sub(rest.ramp_a).applyQuaternion(bones.ramp_a.quaternion).add(rest.ramp_a);
      this.push(bones[`jack_${s}`], bones[`rod_${s}`], rest[`jack_${s}`], rest[`rod_${s}`], rest[`jack_${s}`], pin);
    }
  }
  /** How much it goes up from its sill, radians, below 0: once down, it lies on the sand there. */
  get slope() {
    const { now, told: { ramp: r } } = this;
    const long = Math.hypot(r.top[1] - r.sill[1], r.sill[2] - r.top[2]);
    return Math.asin(clamp((now.sill * now.planted - r.top[1]) / long, -0.8, 0.4));
  }

  /** A ram from a to b, drawn from a0 to b0: its body looks at b, its rod hangs by b and slides out of it. */
  private push(body: THREE.Object3D, rod: THREE.Object3D, a0: THREE.Vector3, b0: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3) {
    body.position.copy(a);
    rod.position.copy(b);
    body.quaternion.setFromUnitVectors(V[1].subVectors(b0, a0).normalize(), V[2].subVectors(b, a).normalize());
    rod.quaternion.copy(body.quaternion);
  }

  /** Its crane: slow to start, slow to stop, and its hook swings. */
  private hoist(dt: number) {
    const { now, told: { crane: c }, bones, crane: want } = this;
    const n = now.crane;
    const speed = clamp((want.turn - n.turn) * 0.9, -0.22, 0.22);
    const was = n.turn + n.boom + n.jib + n.line;
    n.speed = damp(n.speed, speed, 1.2, dt);
    n.turn += n.speed * dt;
    n.boom += clamp((want.boom - n.boom) * 0.9, -0.12, 0.12) * dt;
    n.jib += clamp((want.jib - n.jib) * 0.9, -0.15, 0.15) * dt;
    n.line += clamp((want.line - n.line) * 1.2, -1.4, 1.4) * dt;
    const [a, b, e] = [V[3].fromArray(c.boom), V[4].fromArray(c.jib), V[5].fromArray(c.end)];
    const across = V[6].subVectors(b, a).cross(Y).normalize();
    bones.crane.quaternion.setFromAxisAngle(Y, n.turn);
    const qa = Q[1].setFromAxisAngle(across, n.boom);
    const qb = Q[2].setFromAxisAngle(across, n.jib);
    bones.boom.quaternion.copy(qa);
    bones.jib.quaternion.copy(qb);
    // where its end is, in the frame that turns with it; the hook hangs from there and swings
    const end = V[7].subVectors(e, b).applyQuaternion(qb).add(b).sub(a).applyQuaternion(qa);
    const s = now.swing;
    const w = 9.81 / Math.max(n.line, 2);
    for (let i = 0; i < 2; i++) {
      s[i + 2] += (-w * s[i] - 0.35 * s[i + 2] + (i ? 0 : -(speed - n.speed) * 0.35)) * dt;
      s[i] += s[i + 2] * dt;
    }
    const swing = V[8].copy(end).setY(0).normalize().cross(Y).multiplyScalar(s[0] * n.line).addScaledVector(Y, -n.line);
    bones.hook.position.copy(end).add(swing);
    bones.hook.quaternion.setFromUnitVectors(V[9].set(0, -1, 0), V[2].copy(swing).normalize());
    bones.line.quaternion.copy(Q[3].copy(qa).multiply(qb).invert()).multiply(bones.hook.quaternion);
    // the ram that holds the boom
    const foot = V[10].fromArray(c.foot).sub(a);
    const eye = V[11].fromArray(c.eye).sub(a);
    this.push(bones.lift_a, bones.lift_b, foot, eye, foot, V[12].copy(eye).applyQuaternion(qa));
    return dt > 0 && (Math.abs(n.turn + n.boom + n.jib + n.line - was) > 1e-4 * dt * 60 || Math.abs(s[2]) > 2e-3);
  }

  private turret(t: Turret, dt: number) {
    const { bones, rest, told } = this;
    const id = t.name + t.side;
    let [yaw, up] = [0, 0];
    if (t.point) {
      const p = V[0].copy(t.point).applyMatrix4(this.home).sub(rest[id]);
      yaw = clamp(euclideanModulo(Math.atan2(p.x, p.z) - t.home + Math.PI, 2 * Math.PI) - Math.PI, -t.reach, t.reach);
      up = clamp(Math.atan2(p.y - 1.05 * t.size, Math.hypot(p.x, p.z)) - Math.atan(told.guns.rise), -0.3, 0.95);
    }
    const turn = clamp(yaw - t.yaw, -0.9 * dt, 0.9 * dt);
    const rise = clamp(up - t.rise, -0.6 * dt, 0.6 * dt);
    t.yaw += turn;
    t.rise += rise;
    bones[id].quaternion.setFromAxisAngle(Y, t.yaw);
    const ahead = V[1].set(Math.sin(t.home), 0, Math.cos(t.home));
    const across = V[2].set(Math.cos(t.home), 0, -Math.sin(t.home));
    let moves = Math.abs(turn) + Math.abs(rise) > 1e-5;
    for (const g of ['a', 'b'] as const) {
      const n = `${t.name}_${g}${t.side}`;
      const gun = bones[n];
      moves ||= t.kick[g] > 0;
      const q = (t.kick[g] = Math.max(t.kick[g] - dt * 1.6, 0));
      // out in an instant, back slowly
      const back = (q > 0.88 ? (1 - q) / 0.12 : smoothstep(q, 0, 0.88)) * 0.9 * t.size;
      gun.quaternion.setFromAxisAngle(across, -t.rise);
      gun.position.copy(rest[n]).addScaledVector(V[3].copy(ahead).addScaledVector(Y, told.guns.rise).normalize().applyQuaternion(gun.quaternion), -back);
    }
    return moves;
  }

  /** One of its guns fires, then the other: from where, which way. */
  fire(name: TurretName, at: THREE.Vector3, way: THREE.Vector3) {
    const t = this.turrets[name];
    const g = t.gun;
    t.kick[g] = 1;
    t.gun = g === 'a' ? 'b' : 'a';
    this.mark(`${t.name}_muzzle_${g}${t.side}`, at);
    way.copy(at).sub(this.mark(`${t.name}_${g}${t.side}`, V[0])).normalize();
  }

  /** Each foot on its own sand and along its slope, the gangway down to where it ends: once `group` is placed. `k`: 0 in the air .. 1 down. */
  plant(ground: Under, k = 1) {
    const { group, now, told } = this;
    now.planted = k;
    group.updateMatrixWorld();
    M.copy(group.matrixWorld).invert();
    for (const f of this.feet) {
      const p = V[0].set(f.x, 0, f.z).applyMatrix4(group.matrixWorld);
      const e = 2.2;
      const h = (a: number, b: number) => ground(p.x + a, p.z + b);
      const [mid, l, r, n, s] = [h(0, 0), h(-e, 0), h(e, 0), h(0, -e), h(0, e)];
      const up = V[1].set(l - r, 2 * e, n - s).normalize();
      // it weighs: a hand deep
      f.drop = V[2].set(p.x, (mid + l + r + n + s) / 5 - 0.1, p.z).applyMatrix4(M).y * k;
      f.lean.setFromUnitVectors(Y, up.transformDirection(M));
      f.at.set(p.x, mid, p.z);
    }
    const s = V[3].fromArray(told.ramp.sill).applyMatrix4(group.matrixWorld);
    now.sill = V[4].set(s.x, ground(s.x, s.z) + 0.12, s.z).applyMatrix4(M).y;
  }

  /** How high its origin stands there, so that all four feet reach. */
  height(ground: Under, x: number, z: number, turn: number) {
    const { up, out } = this.told.feet;
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const h = this.feet.map((f) => ground(x + f.x * c + f.z * s, z - f.x * s + f.z * c));
    const [low, high] = [Math.min(...h), Math.max(...h)];
    return Math.max(high - up + 0.4, Math.min((low + high) / 2 + 0.2, low + out));
  }

  /** At once where it is wanted. */
  settle() {
    Object.assign(this.now, { legs: this.legs, gate: this.gate, ramp: this.ramp, swing: [0, 0, 0, 0] });
    Object.assign(this.now.crane, this.crane, { speed: 0 });
    this.reshade();
  }
}
