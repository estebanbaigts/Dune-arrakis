/**
 * The martinet of Ocrane in a Three.js scene: an example for whoever puts it in the game.
 *
 *   const kind = await loadMartinet('martinet.glb', new GLTFLoader().setMeshoptDecoder(MeshoptDecoder));      // martinet_light.glb for phones
 *   const mine = kind.spawn();
 *   scene.add(mine.root);                                          // its heart is at the origin: place and turn mine.root as the flight says
 *   mine.wings('perched' | 'wake' | 'beat' | 'glide' | 'dive' | 'brake', seconds);                            // how long it takes to go from one to the other
 *   mine.legs('tucked' | 'reach' | 'stand', seconds);
 *   mine.power = { eye, jets, embers, fan };                       // 0 asleep, 1 lit; jets up to 1.5 when they push; fan: turns per second
 *   mine.pace = 1;                                                 // strokes: 1 is info.beat.per_second
 *   mine.lean = 0;                                                 // 1 to its left, -1 to its right: one wing rises, the other sinks
 *   mine.update(dt);                                               // every frame
 *   mine.plant(ground, k);                                         // after update and once root is placed: each foot on its own sand. ground(x, z): its height; k: 0..1
 *   mine.see(metres);                                              // how far the eye is: which of its two sizes is drawn
 *
 * Bones, in the axes of the craft (x to its left, y up, z ahead); at rest, wings open and legs in, none of them is turned:
 *   body > arm_L > fore_L > hand_L, elbow_L, wrist_L, blade_... and cover_... (one for each blade and each group of scales), ram_... (they push the shoulder)
 *   body > thigh_L > shin_L > foot_L > toe0_0_L ... toe0_5_L > claw0_L (0 ahead, 1 outside, 2 inside, 3 behind), knee_L and ankle_L (their pins)
 *   body > fan_L (turns about z), blade_tail_..., and the marks: muzzle_L, jet_L (where the fire leaves), sole_L, seat, eye, centre. The same with _R.
 * Everything measured on it is in mine.info, the extras of its file.
 */
import { AnimationMixer, Group, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

const { clamp, damp } = MathUtils, FAR = 45;
const LIT = { eye: 'eye', jets: 'jets', throat: 'jets', embers: 'embers', inside: 'embers' };      // each matter that glows, and the power that lights it

export async function loadMartinet(url, loader) {
  const { scene, animations } = await loader.loadAsync(url);
  const model = scene.getObjectByName('martinet'), info = model.userData;
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.frustumCulled = false;                                   // its box is that of its open wings, at rest
    o.castShadow = o.receiveShadow = !o.material.transparent;
    if (o.material.transparent) { o.material.depthWrite = false; o.renderOrder = o.material.name.endsWith('glass') ? 2 : 1; }
    if (o.material.name.endsWith('mark')) { o.material.polygonOffset = true; o.material.polygonOffsetFactor = o.material.polygonOffsetUnits = -1; }
  });
  return { info, clips: animations, spawn: () => new Martinet(model, animations, info) };
}

export class Martinet {
  constructor(model, clips, info) {
    this.info = info;
    this.root = new Group();
    this.model = clone(model);
    this.root.add(this.model);
    this.bones = {};
    this.sizes = { near: [], far: [] };
    // its fires are its own
    const own = new Map();
    this.fires = {};
    this.model.traverse((o) => {
      if (o.name) this.bones[o.name] = o;
      if (!o.isMesh) return;
      const kind = Object.keys(LIT).find((k) => o.material.name.endsWith(k));
      if (!kind) return;
      if (!own.has(kind)) { own.set(kind, o.material.clone()); this.fires[kind] = { m: own.get(kind), full: o.material.emissiveIntensity }; }
      o.material = own.get(kind);
    });
    for (const o of this.model.children) if (/_(near|far|light)$/.test(o.name)) this.sizes[o.name.endsWith('_near') ? 'near' : 'far'].push(o);
    this.mixer = new AnimationMixer(this.model);
    this.acts = Object.fromEntries(clips.map((c) => { const a = this.mixer.clipAction(c).play(); a.paused = true; a.setEffectiveWeight(0); return [c.name, a]; }));
    this.sets = { wings: { all: info.clips.wings, on: 'perched', quick: 1 }, legs: { all: info.clips.legs, on: 'legs_stand', quick: 1 } };
    this.power = { eye: 0, jets: 0, embers: 0.1, fan: 0 };
    this.pace = 1;
    this.lean = 0;
    this.now = { phase: 0, woken: 0, turn: 0, lean: 0, load: 0 };
    this.weights = Object.fromEntries([...info.clips.wings, ...info.clips.legs].map((n) => [n, n === 'perched' || n === 'legs_stand' ? 1 : 0]));
    this.see(0);
    this.update(0);
  }

  wings(name, seconds = 0.6) { if (name === 'wake' && this.sets.wings.on !== 'wake') this.now.woken = 0; this._go('wings', name, seconds); }

  legs(name, seconds = 0.8) { this._go('legs', `legs_${name}`, seconds); }

  _go(set, name, seconds) {
    const s = this.sets[set];
    if (s.on === name) return;
    s.on = name;
    s.from = Object.fromEntries(s.all.map((n) => [n, this.weights[n]]));
    s.k = seconds > 0 ? 0 : 1;
    s.long = Math.max(seconds, 1e-3);
  }

  see(away) {
    const far = this.sizes.near.length && away < FAR ? 'near' : 'far';
    for (const [n, list] of Object.entries(this.sizes)) for (const o of list) o.visible = n === far;
  }

  update(dt) {
    const { now, acts, info, bones } = this;
    for (const s of Object.values(this.sets)) {
      if (!s.from) continue;
      s.k = Math.min(s.k + dt / s.long, 1);
      const e = s.k * s.k * (3 - 2 * s.k);
      for (const n of s.all) this.weights[n] = s.from[n] * (1 - e) + (n === s.on ? e : 0);
      if (s.k === 1) s.from = null;
    }
    // the stroke starts from its top when the wings have just unlocked
    if (this.weights.beat > 0) now.phase = (now.phase + dt * info.beat.per_second * this.pace) % 1; else now.phase = 0;
    now.woken = Math.min(now.woken + dt, acts.wake.getClip().duration);
    for (const [n, a] of Object.entries(acts)) {
      a.setEffectiveWeight(this.weights[n]);
      a.time = n === 'beat' ? now.phase * a.getClip().duration : n === 'wake' ? now.woken : 0;
    }
    this.mixer.update(0);
    now.lean = damp(now.lean, this.lean, 6, dt);
    if (Math.abs(now.lean) > 1e-4) for (const [s, k] of [['L', 1], ['R', -1]]) {      // the side it leans to sinks
      bones[`arm_${s}`].quaternion.premultiply(Q[0].setFromAxisAngle(Z, -0.11 * now.lean));
      bones[`hand_${s}`].quaternion.premultiply(Q[0].setFromAxisAngle(X, 0.10 * now.lean * k));
    }
    now.turn = (now.turn + this.power.fan * dt * Math.PI * 2) % (Math.PI * 2);
    bones.fan_L.quaternion.setFromAxisAngle(Z, now.turn);
    bones.fan_R.quaternion.setFromAxisAngle(Z, -now.turn);
    for (const [k, f] of Object.entries(this.fires)) f.m.emissiveIntensity = f.full * this.power[LIT[k]];
  }

  /** Each foot on its own sand: hip and knee bend to reach it, the foot lies along the slope. */
  plant(ground, k = 1) {
    if (k <= 0) return;
    const { info: { leg }, bones, root } = this;
    root.updateMatrixWorld();
    M.copy(root.matrixWorld).invert();
    const missed = [];
    for (const [s, side] of [['L', 1], ['R', -1]]) {
      const at = V[0].set(leg.ankle[0] * side, leg.ankle[1] - leg.sole, leg.ankle[2]).applyMatrix4(root.matrixWorld), e = 0.45;
      const { x, z } = at, h = (a, b) => ground(x + a, z + b), high = Math.max(h(0, 0), (h(e, 0) + h(-e, 0) + h(0, e) + h(0, -e)) / 4);
      const up = V[1].set(h(-e, 0) - h(e, 0), 2 * e, h(0, -e) - h(0, e)).normalize();
      const C = V[2].set(x, high, z).addScaledVector(up, leg.sole).applyMatrix4(M);
      up.transformDirection(M);
      // worked out for the left leg; the right one is its mirror
      C.x *= side;
      up.x *= side;
      const A = V[3].fromArray(leg.hip), D = V[4].subVectors(C, A), want = D.length(), far = clamp(want, 0.9, leg.thigh + leg.shin - 0.004);
      D.normalize();
      const q = (leg.thigh ** 2 - leg.shin ** 2 + far ** 2) / (2 * far), out = V[5].crossVectors(X, D).normalize();
      const B = V[6].copy(A).addScaledVector(D, q).addScaledVector(out, Math.sqrt(Math.max(leg.thigh ** 2 - q * q, 0)));
      C.copy(A).addScaledVector(D, far);
      const thigh = swing(Q[1], leg.rest.thigh, V[7].subVectors(B, A)), shin = swing(Q[2], leg.rest.shin, V[7].subVectors(C, B));
      const T = bones[`thigh_${s}`], S = bones[`shin_${s}`], F = bones[`foot_${s}`];
      const foot = Q[3].copy(T.quaternion).multiply(S.quaternion).multiply(F.quaternion);
      if (side < 0) { mirror(thigh); mirror(shin); up.x *= -1; }
      foot.premultiply(Q[4].setFromUnitVectors(Y, up));
      T.quaternion.slerp(thigh, k);
      S.quaternion.slerp(Q[5].copy(T.quaternion).invert().multiply(shin), k);
      Q[5].copy(T.quaternion).multiply(S.quaternion).invert();
      F.quaternion.slerp(Q[4].copy(Q[5]).multiply(foot), k);
      bones[`knee_${s}`].quaternion.copy(T.quaternion).invert();
      bones[`ankle_${s}`].quaternion.copy(Q[5]);
      missed.push(want - far);
    }
    return missed;                                             // how far each foot stays from its sand, metres
  }

  /** How high its heart stands over the sand, so that both legs reach. */
  height(ground, x, z, turn) {
    const { leg } = this.info, c = Math.cos(turn), s = Math.sin(turn), [a, , b] = leg.ankle;
    return Math.min(ground(x + a * c + b * s, z - a * s + b * c), ground(x - a * c + b * s, z + a * s + b * c)) + this.info.size.stands;
  }

  dispose() {
    Object.values(this.fires).forEach((f) => f.m.dispose());
    this.mixer.stopAllAction();
    this.root.removeFromParent();
  }
}

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), M = new Matrix4(), V = Array.from({ length: 10 }, () => new Vector3()), Q = Array.from({ length: 6 }, () => new Quaternion());
const mirror = (q) => q.set(q.x, -q.y, -q.z, q.w);
const F0 = new Quaternion(), BASIS = new Matrix4();
/** The turn of a bone that points along `way`, bent in the plane across the craft, away from where it points at rest. */
function swing(q, rest, way) {
  const basis = (to, w) => { const x = V[8].copy(w).normalize(), z = V[9].crossVectors(X, x).normalize(); return to.setFromRotationMatrix(BASIS.makeBasis(x, new Vector3().crossVectors(z, x), z)); };
  basis(F0, new Vector3().fromArray(rest));
  return basis(q, way).multiply(F0.invert());
}
