/**
 * The ray and the Enclume of Ocrane in a Three.js scene: an example for whoever puts them in the game.
 *
 *   const kind = await loadShip('ray.glb', new GLTFLoader().setMeshoptDecoder(MeshoptDecoder));            // ray_light.glb for phones; anvil.glb, anvil_light.glb
 *   const mine = kind.spawn();
 *   scene.add(mine.root);                                          // place and turn mine.root as the flight says
 *   mine.update(dt);                                               // every frame
 *   mine.see(metres);                                              // how far the eye is: which of its two sizes is drawn
 *
 * The ray. Its origin is the middle of its body.
 *   mine.wings('rest' | 'hover' | 'flight' | 'skim', seconds);     // how high its wings are held, how strong the ripple that runs along them
 *   mine.lean = 0;                                                 // 1 to its left, -1 to its right: the wing it leans to sinks, the tail swings out
 *   mine.climb = 0;                                                // 1 up, -1 down: the tail answers
 *   mine.strike();                                                 // the tail rises over its back and strikes; mine.now.spark is 1 when the sting lets go
 *   mine.power = { eye, jets, embers, sting, lamps, fan };         // 0 asleep, 1 lit; jets up to 1.5; fan: turns per second
 *   mine.lie(ground, x, z, turn, to);                              // writes in `to` (an Object3D) how it lies on the sand there, on its belly
 *   mine.skim(ground, turn, speed);                                // which wing tip touches the sand: { L, R }, metres over it, and mine.furrow for Furrows.press
 *   mine.clear(ground);                                            // the air under its belly, metres
 *   marks: muzzle_L, jet_L, tip_L, down_L (and _R), sting, seat, eye
 *
 * The Enclume. Its origin is on the sand, between its feet, when it stands.
 *   mine.legs = 1; mine.gate = 0; mine.ramp = 0;                    // wanted: 1 out, open, down. It takes its time: mine.now.legs, .gate, .ramp say where it is
 *   mine.stand(ground, k);                                         // after root is placed: each foot at its own height, along the slope; the gangway down to the sand. k: 0..1
 *   mine.height(ground, x, z, turn);                               // how high its origin stands, so that all four feet reach
 *   mine.crane = { turn, boom, jib, line };                        // wanted, radians; line: metres of rope
 *   mine.aim(turret, point | null);                                // a place of the world, or back to rest. Its names are in mine.turrets
 *   mine.fire(turret);                                             // one gun, then the other: gives back { at, way } of the shot
 *   mine.power = { eye, jets, lift, embers, lamps, hold, radar };   // jets push it ahead, lift holds it up; hold: the lamps of its hold; radar: turns per second
 *   marks: sole_F_L ..., <turret>_muzzle_a ..., eye, hold (its floor, where people come in). Two places to land on its deck: mine.info.deck.spots, metres from its origin
 *
 * Everything measured on them is in mine.info, the extras of their file: x to the left, y up, z ahead.
 */
import { Group, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

const { clamp, damp, lerp, smoothstep } = MathUtils, { sin, cos, atan, atan2, hypot, PI } = Math;
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const LIT = { eye: 'eye', jets: 'jets', lift: 'lift', throat: 'jets', embers: 'embers', inside: 'embers', lintel: 'embers', sting: 'sting', lamps: 'lamps', hold: 'hold' };       // each matter that glows, and the power that lights it

export async function loadShip(url, loader) {
  const { scene } = await loader.loadAsync(url);
  const model = scene.getObjectByName('ray') ?? scene.getObjectByName('anvil'), info = model.userData;
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.frustumCulled = false;
    o.castShadow = o.receiveShadow = !o.material.transparent;
    if (o.material.transparent) { o.material.depthWrite = false; o.renderOrder = o.material.name.endsWith('glass') ? 2 : 1; }
    if (o.material.name.endsWith('mark')) { o.material.polygonOffset = true; o.material.polygonOffsetFactor = o.material.polygonOffsetUnits = -1; }
  });
  const Kind = info.name === 'ray' ? Ray : Anvil;
  return { info, spawn: () => new Kind(model, info) };
}

class Ship {
  constructor(model, info, far) {
    this.info = info;
    this.root = new Group();
    this.model = clone(model);
    this.root.add(this.model);
    this.bones = {};
    this.rest = {};
    this.fires = {};
    this.far = far;
    this.sizes = { near: [], far: [] };
    const own = new Map();                                     // its fires are its own
    this.model.traverse((o) => {
      if (o.name) { this.bones[o.name] = o; this.rest[o.name] = o.position.clone(); }
      if (!o.isMesh) return;
      const kind = Object.keys(LIT).find((k) => o.material.name.endsWith(`_${k}`));
      if (!kind) return;
      if (!own.has(kind)) { own.set(kind, o.material.clone()); this.fires[kind] = { m: own.get(kind), full: o.material.emissiveIntensity }; }
      o.material = own.get(kind);
    });
    for (const o of this.model.children) if (/_(near|far|light)$/.test(o.name)) this.sizes[o.name.endsWith('_near') ? 'near' : 'far'].push(o);
    this.see(0);
  }

  see(away) {
    const size = this.sizes.near.length && away < this.far ? 'near' : 'far';
    for (const [n, list] of Object.entries(this.sizes)) for (const o of list) o.visible = n === size;
  }

  glow() { for (const [k, f] of Object.entries(this.fires)) f.m.emissiveIntensity = f.full * (this.power[LIT[k]] ?? 1); }

  dispose() { Object.values(this.fires).forEach((f) => f.m.dispose()); this.root.removeFromParent(); }
}

// ------------------------------------------------------------------------------------------------ the ray
const HOLD = {                                                 // lift of the wings, ripple (metres at the tip, about twice that), ripples per second, how the tail is held
  still: { lift: 1, wave: 0, pace: 0, tail: [0, 0, 0] },             // as its file comes
  rest: { lift: 0.34, wave: 0, pace: 0, tail: [0, 0.02, 0] },
  hover: { lift: 0.80, wave: 0.050, pace: 0.55, tail: [0, 0.16, 0] },
  flight: { lift: 1.00, wave: 0.085, pace: 0.85, tail: [0, 0.10, 0] },
  skim: { lift: 1.30, wave: 0.060, pace: 1.10, tail: [0, 0.22, 0] },
};
const STRIKE = { up: 0.50, wait: 0.62, whip: 0.76, spark: 0.42, back: 1.9 };                                          // seconds

export class Ray extends Ship {
  constructor(model, info) {
    super(model, info, 45);
    this.power = { eye: 0, jets: 0.02, embers: 0.1, sting: 0.05, lamps: 0.2, fan: 0 };
    this.lean = this.climb = 0;
    this.now = { ...HOLD.rest, tail: [...HOLD.rest.tail], lean: 0, phase: 0, turn: 0, sway: 0, rush: 0, strike: -1, spark: 0 };
    this.hold = { name: 'rest', from: null, k: 1, long: 1 };
    this.feet = { L: { name: 'tip_L', ahead: 0, trail: { wide: 0.30, deep: 0.07, kind: 'skate', early: 0.2 } }, R: { name: 'tip_R', ahead: 0, trail: { wide: 0.30, deep: 0.07, kind: 'skate', early: 0.2 } } };
    this.furrow = { info, now: { feet: this.feet, turn: 0, v: 0, bend: 0 } };
    this.update(0);
  }

  wings(name, seconds = 0.9) {
    const h = this.hold, { lift, wave, pace, tail } = this.now;
    if (h.name === name) return;
    Object.assign(h, { name, from: { lift, wave, pace, tail: [...tail] }, k: seconds > 0 ? 0 : 1, long: Math.max(seconds, 1e-3) });
  }

  strike() { if (this.now.strike < 0) this.now.strike = 0; }

  update(dt) {
    const { now, info, bones, hold } = this;
    // ---- from one way to hold its wings to the next
    const to = HOLD[hold.name];
    hold.k = Math.min(hold.k + dt / hold.long, 1);
    const e = smoothstep(hold.k, 0, 1), was = hold.from ?? to;
    for (const n of ['lift', 'wave', 'pace']) now[n] = lerp(was[n], to[n], e);
    now.tail = to.tail.map((v, i) => lerp(was.tail[i], v, e));
    now.lean = damp(now.lean, this.lean, 4.5, dt);
    now.phase = (now.phase + dt * now.pace * 2 * PI) % (2 * PI);
    this._wing('L', 1);
    this._wing('R', -1);
    now.turn = (now.turn + this.power.fan * dt * 2 * PI) % (2 * PI);
    for (const [s, k] of [['L', 1], ['R', -1]]) {
      const a = info.fan.axis;
      bones[`fan_${s}`].quaternion.setFromAxisAngle(V[0].set(a[0] * k, a[1], a[2]), now.turn * k);
      bones[`inlet_${s}`].quaternion.setFromAxisAngle(Z, now.turn * 0.7 * k);
    }
    this._tail(dt);
    this.glow();
  }

  /** Each rib where the ripple takes it: outwards and to the back; the wing keeps its length. */
  _wing(s, side) {
    const { now, info, bones } = this, lift = now.lift - side * now.lean * 0.42 + Math.abs(now.lean) * 0.10, wave = now.wave * (1 + 0.8 * Math.abs(now.lean));
    let x = info.root, y = 0, x0 = info.root, y0 = 0;
    info.ribs.forEach((r, i) => {
      const [rx, ry, rz] = r.at, a = now.phase - 1.2 * rx + info.ripple.back * rz + (side < 0 ? 0.35 : 0), h = lift * r.rise + wave * r.wave * sin(a), dy = h - y, flat = rx - x0, long = hypot(flat, ry - y0);
      x += i ? Math.sqrt(Math.max(long * long - dy * dy, 0)) : flat;
      y = h;
      x0 = rx;
      y0 = ry;
      const slope = lift * r.slope + wave * (r.swell * sin(a) - 1.2 * r.wave * cos(a)), back = wave * r.wave * info.ripple.back * cos(a), b = bones[`rib${i}_${s}`];
      b.position.set(side * x, y, rz);
      b.quaternion.setFromAxisAngle(Z, side * (atan(slope) - atan(info.lift * r.slope))).premultiply(Q[0].setFromAxisAngle(X, -atan(back)));
    });
  }

  /** The tail trails behind what the body does, a little late; when it strikes it comes over the back. */
  _tail(dt) {
    const { now, info: { tail }, bones } = this;
    now.rush += ((0.55 * now.lean - now.sway) * 26 - now.rush * 5.2) * dt;
    now.sway += now.rush * dt;
    let [, rise] = now.tail;
    rise += -0.16 * this.climb;
    let curl = -now.lean * 0.5 + now.sway * 0.4, arch = 0;
    now.spark = 0;
    if (now.strike >= 0) {
      const t = (now.strike += dt), S = STRIKE;
      const up = smoothstep(t, 0, S.up), whip = smoothstep(t, S.wait, S.whip) * (1 - smoothstep(t, S.whip + 0.35, S.back)), back = smoothstep(t, S.whip + 0.35, S.back);
      arch = up * (1 - back) * (1 + 0.42 * whip);
      if (t > S.whip - 0.02 && t < S.whip + S.spark) now.spark = 1;
      if (t > S.back) now.strike = -1;
    }
    let up = Q[1].identity();
    const wag = 0.05 * now.wave / 0.085;
    tail.joints.forEach((q0, i) => {
      const q = q0 + 0.5 / tail.joints.length, yaw = 0.9 * now.sway * q + 0.8 * curl * q * q + wag * sin(now.phase * 1 - 3.4 * q) * q;
      // the ripple of the wings goes on in it; when it arches, its middle bends most and its end points ahead
      const pitch = tail.base + rise * (1.2 * q - 0.5 * sin(PI * q)) + wag * 0.8 * sin(now.phase - 2.6 * q) * q + arch * 2.35 * smoothstep(q, 0.0, 0.92);
      const world = Q[2 + (i % 2)].setFromAxisAngle(Y, -yaw).multiply(Q[5].setFromAxisAngle(X, pitch - tail.base));
      bones[`tail${i}`].quaternion.copy(up.invert().multiply(world));
      up = Q[1].copy(world);
    });
  }

  /** On its belly, along the slope. */
  lie(ground, x, z, turn, to) {
    const e = 1.6, up = V[1].set(ground(x - e, z) - ground(x + e, z), 2 * e, ground(x, z - e) - ground(x, z + e)).normalize();
    to.quaternion.setFromUnitVectors(Y, up).multiply(Q[4].setFromAxisAngle(Y, turn));
    let high = -1e9;                                            // no part of the belly under the sand
    for (const [a, b] of [[0, 0], [0.7, 1.2], [-0.7, 1.2], [0.7, -1.4], [-0.7, -1.4], [0, 2.2], [0, -2.4]]) { V[2].set(a, 0, b).applyQuaternion(to.quaternion); high = Math.max(high, ground(x + V[2].x, z + V[2].z) - V[2].y); }
    to.position.set(x, high - (this.info.size.belly + 0.05) * up.y, z);
    return to;
  }

  /** How much air there is between its belly and the sand, metres. Call it once root is placed. */
  clear(ground) {
    let least = 1e9;
    this.root.updateMatrixWorld();
    for (const [x, z] of [[0, 2.5], [0, 1], [0, -1], [0, -2.6], [0.8, 0], [-0.8, 0], [1, 3.9], [-1, 3.9]]) { const p = V[0].set(x, this.info.size.belly, z).applyMatrix4(this.root.matrixWorld); least = Math.min(least, p.y - ground(p.x, p.z)); }
    return least;
  }

  /** How far each wing tip is from the sand, and what it leaves there. Call it once root is placed. */
  skim(ground, turn, v, bend = 0) {
    const out = {};
    this.root.updateMatrixWorld();
    for (const s of ['L', 'R']) {
      const p = this.bones[`tip_${s}`].getWorldPosition(V[3]), h = ground(p.x, p.z), f = this.feet[s];
      out[s] = p.y - h;
      Object.assign(f, { x: p.x, z: p.z, h, over: Math.max(out[s] - 0.10, 0), press: clamp((0.16 - out[s]) * 8, 0, 1.4) });
    }
    Object.assign(this.furrow.now, { turn, v, bend });
    return out;
  }
}

// ------------------------------------------------------------------------------------------------ the Enclume
const TAKES = { legs: 6.5, gate: 5, ramp: 9 }, OUT = new Vector3(), HOME = { turn: 0, boom: 0, jib: 0, line: 5.2 };

export class Anvil extends Ship {
  constructor(model, info) {
    super(model, info, 190);
    this.power = { eye: 0, jets: 0, lift: 0, embers: 0.15, lamps: 0.4, hold: 1, radar: 0 };
    this.legs = this.gate = this.ramp = 1;
    this.crane = { ...HOME };
    this.now = { legs: 1, gate: 1, ramp: 1, radar: 0, crane: { ...HOME, speed: 0 }, swing: [0, 0, 0, 0], drop: { F_L: 0, F_R: 0, B_L: 0, B_R: 0 }, planted: 0, sill: 0 };
    this.feet = ['F', 'B'].flatMap((n, i) => ['L', 'R'].map((s) => ({ name: `${n}_${s}`, x: info.feet.at[i][0] * (s === 'L' ? 1 : -1), z: info.feet.at[i][2] })));
    this.turrets = {};
    for (const [n, t] of Object.entries(info.turrets)) for (const s of t.twin ? ['_L', '_R'] : ['']) {
      const yaw = s === '_R' ? -t.yaw : t.yaw;
      this.turrets[n + s] = { name: n, side: s, home: yaw, size: t.size, reach: n[0] === 'f' ? 1.25 : 1.9, yaw: 0, rise: 0, wantYaw: 0, wantRise: 0, point: null, kick: { a: 0, b: 0 }, gun: 'a', moving: 0 };
    }
    this.up = new Quaternion();
    this.update(0);
  }

  aim(name, point) { this.turrets[name].point = point; }

  /** One gun, then the other. */
  fire(name, at = new Vector3(), way = new Vector3()) {
    const t = this.turrets[name], g = t.gun;
    t.kick[g] = 1;
    t.gun = g === 'a' ? 'b' : 'a';
    const m = this.bones[`${name.replace(t.side, '')}_muzzle_${g}${t.side}`], b = this.bones[`${t.name}_${g}${t.side}`];
    m.getWorldPosition(at);
    way.copy(at).sub(b.getWorldPosition(OUT)).normalize();
    return { at, way };
  }

  update(dt) {
    const { now, info, bones, rest, power } = this;
    for (const [k, long] of Object.entries(TAKES)) now[k] += clamp(this[k] - now[k], -dt / long, dt / long);
    // ---- the gate: the blade goes up first, then the leaves slide into the wall
    const blade = smoothstep(now.gate, 0, 0.55), leaf = smoothstep(now.gate, 0.35, 1);
    bones.door_L.position.x = rest.door_L.x + info.gate.leaf * leaf;
    bones.door_R.position.x = rest.door_R.x - info.gate.leaf * leaf;
    bones.drop.position.y = rest.drop.y + info.gate.drop * blade;
    this._feet();
    this._gangway();
    this._hoist(dt);
    for (const t of Object.values(this.turrets)) this._turret(t, dt);
    now.radar = (now.radar + power.radar * dt * 2 * PI) % (2 * PI);
    bones.radar.quaternion.setFromAxisAngle(Y, now.radar);
    this.glow();
  }

  _feet() {
    const { now, info, bones, rest } = this, k = smoothstep(now.legs, 0, 1);
    for (const f of this.feet) {
      bones[`leg_${f.name}`].position.y = rest[`leg_${f.name}`].y + info.feet.up * (1 - k) + clamp(now.drop[f.name], -info.feet.out, info.feet.up) * k;
      bones[`pad_${f.name}`].quaternion.identity().slerp(f.lean ?? Q[0].identity(), k * now.planted);
    }
  }

  /** The gangway: it comes down folded, opens, then lies on the sand. sill: how much higher the sand is there than under its feet. */
  _gangway() {
    const { now, info: { ramp: r }, bones, rest } = this, k = now.ramp;
    const rise0 = atan2(r.top[1] - r.sill[1], r.sill[2] - r.top[2]), long = hypot(r.top[1] - r.sill[1], r.sill[2] - r.top[2]);
    const low = Math.asin(clamp((now.sill * now.planted - r.top[1]) / long, -0.8, 0.4)), high = r.up - rise0, half = 0.30;           // elevations: down, up, and where it waits for its second half
    const at = lerp(lerp(high, half, smoothstep(k, 0, 0.45)), low, smoothstep(k, 0.62, 1)), a = at + rise0;                              // from where it is drawn
    bones.ramp_a.quaternion.setFromAxisAngle(X, -a);
    bones.ramp_b.quaternion.setFromAxisAngle(X, r.fold * (1 - smoothstep(k, 0.28, 0.80)));
    for (const s of ['L', 'R']) {
      const pin = V[0].copy(rest[`rod_${s}`]).sub(rest.ramp_a).applyQuaternion(bones.ramp_a.quaternion).add(rest.ramp_a);
      this._push(bones[`jack_${s}`], bones[`rod_${s}`], rest[`jack_${s}`], rest[`rod_${s}`], rest[`jack_${s}`], pin);
    }
  }

  /** A ram from a to b, drawn from a0 to b0: its body looks at b, its rod hangs by b and slides out of it. */
  _push(body, rod, a0, b0, a, b) {
    body.position.copy(a);
    rod.position.copy(b);
    body.quaternion.setFromUnitVectors(V[1].subVectors(b0, a0).normalize(), V[2].subVectors(b, a).normalize());
    rod.quaternion.copy(body.quaternion);
  }

  _hoist(dt) {
    const { now, info: { crane: c }, bones } = this, n = now.crane, want = this.crane;
    // ---- slow to start, slow to stop
    const speed = clamp((want.turn - n.turn) * 0.9, -0.22, 0.22);
    n.speed = damp(n.speed, speed, 1.2, dt);
    n.turn += n.speed * dt;
    n.boom += clamp((want.boom - n.boom) * 0.9, -0.12, 0.12) * dt;
    n.jib += clamp((want.jib - n.jib) * 0.9, -0.15, 0.15) * dt;
    n.line += clamp((want.line - n.line) * 1.2, -1.4, 1.4) * dt;
    const a = V[3].fromArray(c.boom), b = V[4].fromArray(c.jib), e = V[5].fromArray(c.end), across = V[6].subVectors(b, a).cross(Y).normalize();
    bones.crane.quaternion.setFromAxisAngle(Y, n.turn);
    const qa = Q[1].setFromAxisAngle(across, n.boom), qb = Q[2].setFromAxisAngle(across, n.jib);
    bones.boom.quaternion.copy(qa);
    bones.jib.quaternion.copy(qb);
    // where its end is, in the frame that turns with it; the hook hangs from there and swings
    const end = V[7].subVectors(e, b).applyQuaternion(qb).add(b).sub(a).applyQuaternion(qa), s = now.swing, w = 9.81 / Math.max(n.line, 2);
    for (let i = 0; i < 2; i++) { s[i + 2] += (-w * s[i] - 0.35 * s[i + 2] + (i ? 0 : -(speed - n.speed) * 0.35)) * dt; s[i] += s[i + 2] * dt; }
    const swing = V[8].copy(end).setY(0).normalize().cross(Y).multiplyScalar(s[0] * n.line).addScaledVector(Y, -n.line);
    bones.hook.position.copy(end).add(swing);
    bones.hook.quaternion.setFromUnitVectors(V[9].set(0, -1, 0), V[2].copy(swing).normalize());
    bones.line.quaternion.copy(Q[3].copy(qa).multiply(qb).invert()).multiply(bones.hook.quaternion);
    // the ram that holds the boom
    const foot = V[10].fromArray(c.foot).sub(a), eye = V[11].fromArray(c.eye).sub(a);
    this._push(bones.lift_a, bones.lift_b, foot, eye, foot, V[12].copy(eye).applyQuaternion(qa));
  }

  _turret(t, dt) {
    const { bones, rest, info } = this, id = t.name + t.side, b = bones[id];
    if (t.point) {
      const p = this.model.worldToLocal(V[0].copy(t.point)).sub(rest[id]);
      t.wantYaw = clamp(MathUtils.euclideanModulo(atan2(p.x, p.z) - t.home + PI, 2 * PI) - PI, -t.reach, t.reach);
      t.wantRise = clamp(atan2(p.y - 1.05 * t.size, hypot(p.x, p.z)) - atan(info.guns.rise), -0.30, 0.95);
    } else t.wantYaw = t.wantRise = 0;
    const step = 0.55 * dt, turn = clamp(t.wantYaw - t.yaw, -step, step), rise = clamp(t.wantRise - t.rise, -0.35 * dt, 0.35 * dt);
    t.yaw += turn;
    t.rise += rise;
    t.moving = dt ? damp(t.moving, Math.abs(turn) > 1e-5 ? 1 : 0, 8, dt) : 0;
    b.quaternion.setFromAxisAngle(Y, t.yaw);
    const ahead = V[1].set(sin(t.home), 0, cos(t.home)), across = V[2].set(cos(t.home), 0, -sin(t.home));
    for (const g of ['a', 'b']) {
      const n = `${t.name}_${g}${t.side}`, gun = bones[n];
      t.kick[g] = Math.max(t.kick[g] - dt * 1.6, 0);
      const q = t.kick[g], back = (q > 0.88 ? (1 - q) / 0.12 : smoothstep(q, 0, 0.88)) * 0.9 * t.size;                                      // out in an instant, back slowly
      gun.quaternion.setFromAxisAngle(across, -t.rise);
      gun.position.copy(rest[n]).addScaledVector(V[3].copy(ahead).addScaledVector(Y, info.guns.rise).normalize().applyQuaternion(gun.quaternion), -back);
    }
  }

  /** Each foot at the height of its own sand and along its slope, the gangway down to where it ends. Call it once root is placed. */
  stand(ground, k = 1) {
    const { root, now, info } = this, missed = [];
    now.planted = k;
    root.updateMatrixWorld();
    M.copy(root.matrixWorld).invert();
    for (const f of this.feet) {
      const p = V[0].set(f.x, 0, f.z).applyMatrix4(root.matrixWorld), e = 2.2, h = (a, b) => ground(p.x + a, p.z + b);
      const up = V[1].set(h(-e, 0) - h(e, 0), 2 * e, h(0, -e) - h(0, e)).normalize(), high = (h(0, 0) + h(e, 0) + h(-e, 0) + h(0, e) + h(0, -e)) / 5 - 0.10;               // it weighs: a hand deep
      const want = V[2].set(p.x, high, p.z).applyMatrix4(M).y;
      f.lean = (f.lean ?? new Quaternion()).setFromUnitVectors(Y, up.transformDirection(M));
      now.drop[f.name] = want * k;
      Object.assign(f, { at: [p.x, h(0, 0), p.z] });
      missed.push(want - clamp(want, -info.feet.out, info.feet.up));
    }
    const s = V[3].fromArray(info.ramp.sill).applyMatrix4(root.matrixWorld);
    now.sill = V[4].set(s.x, ground(s.x, s.z) + 0.12, s.z).applyMatrix4(M).y;
    this._feet();
    this._gangway();
    return missed;                                             // how far each foot stays from its sand, metres
  }

  height(ground, x, z, turn) {
    const c = cos(turn), s = sin(turn), h = this.feet.map((f) => ground(x + f.x * c + f.z * s, z - f.x * s + f.z * c)), low = Math.min(...h), high = Math.max(...h);
    return Math.max(high - this.info.feet.up + 0.4, Math.min((low + high) / 2 + 0.2, low + this.info.feet.out));
  }

  /** What its four feet and its gangway leave in the sand, for furrows.js: once, when they have come down. */
  press(furrows, turn) {
    const s = sin(turn), c = cos(turn), print = (x, z, half, long, deep) => {
      const e = (k) => ({ x: x + k * long * s, z: z + k * long * c, s, c, down: 1, run: 4 + k, wide: half });
      furrows._strip(e(-1), e(1), { wide: 2 * half, deep, kind: 'skate' }, 0);
    };
    for (const f of this.feet) if (f.at) print(f.at[0], f.at[2], 3.4, 3.4, 0.16);
  }
}

const M = new Matrix4(), V = Array.from({ length: 14 }, () => new Vector3()), Q = Array.from({ length: 6 }, () => new Quaternion());
