/**
 * The machines of the sand of Ocrane, the Lame and the Rafale, in a Three.js scene: an example for whoever puts them in the game.
 *
 *   const lame = await loadRide('lame.glb', new GLTFLoader().setMeshoptDecoder(MeshoptDecoder));
 *   const mine = lame.spawn(ground);                               // ground(x, z): height of the sand there, metres
 *   scene.add(mine.root);
 *   mine.put(x, z, turn);                                          // turn: 0 looks towards +z, a quarter turn towards +x
 *   mine.update(dt, { gas: 1, steer: 0.3, brake: 0 });             // every frame; steer: 1 to its left, -1 to its right; brake at a standstill: backwards
 *   mine.seat(someone);                                            // a nomad of exports/nomads (nomads.js), once `someone.update(dt, { does: 'ride' })` is done
 *   mine.see(metres);                                              // how far the eye is: which of its two sizes is drawn
 *
 * Nothing is a recorded movement: each skate and wheel has a spring, the Lame leans into its turns, the Rafale rolls out of them and slides, and where the dune
 * falls away faster than they go they fly. mine.now says all of it, for the camera, the sounds, the sand it throws (spray.js) and its trails (furrows.js):
 *   v (m/s), turn, pitch, roll, bend (1 / radius), flying (seconds since it left the sand, 0 on it), landed (how hard it has just come down, m/s, one frame),
 *   gas, slide, feet[name]: { x, y, z, give, over, press }.
 * Axes: x to its left, y up, z ahead. The numbers of each machine are in the extras of its file.
 */
import { Group, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';

const G = 9.81, FALL = 1.55, PRESS = 0.011, DEEP = 0.12, STEP = 1 / 240, { clamp, damp } = MathUtils;
/** FALL: in the air it weighs that much more than it should, so that a leap stays short enough to be driven. PRESS: how much the wind of its speed holds it on the
 *  sand (m/s² for one (m/s)²), fading 0.7 m above it. DEEP: how far past its springs the sand stops it, metres. */
/** How each one drives: its best speed, how quickly it gets there and stops (m/s, m/s²), the hardest and the tightest turn (m/s², m), how far it leans and slides (radians). */
const DRIVE = {
  lame: { top: 36, pull: 13, stop: 17, hold: 10.5, tight: 5.5, lean: 0.66, slide: 0.10 },
  rafale: { top: 31, pull: 9.5, stop: 11, hold: 8.5, tight: 7.0, lean: 0, slide: 0.30 },
};
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0);

export async function loadRide(url, loader) {
  const { scene } = await loader.loadAsync(url);
  const root = scene.getObjectByName('lame') ?? scene.getObjectByName('rafale') ?? scene.children[0], info = root.userData;
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = !o.material.transparent;
    if (o.material.name.endsWith('mark')) { o.material.polygonOffset = true; o.material.polygonOffsetFactor = o.material.polygonOffsetUnits = -2; }
  });
  return { info, spawn: (ground) => new Ride(root, info, ground) };
}

class Ride {
  constructor(model, info, ground) {
    this.info = info;
    this.ground = ground;
    this.root = new Group();
    this.body = model.clone(true);
    this.root.add(this.body);
    this.root.rotation.order = 'YXZ';
    // its embers are its own: they glow with its engine
    const own = new Map();
    this.parts = {};
    this.sizes = { near: [], far: [] };
    for (const part of this.body.children) {
      this.parts[part.name] = part;
      part.userData.pin = part.position.clone();
      for (const size of part.children) {
        this.sizes[size.name.endsWith('_near') ? 'near' : 'far'].push(size);
        size.traverse((o) => {
          if (!o.isMesh) return;
          if (!own.has(o.material)) own.set(o.material, o.material.clone());
          o.material = own.get(o.material);
        });
      }
    }
    this.materials = [...own.values()];
    this.shine = Math.max(...this.materials.map((m) => m.emissiveIntensity));
    this.bends = Object.entries(info.follow).map(([part, foot]) => {
      const keys = [];
      this.parts[part].traverse((o) => { if (o.morphTargetInfluences) keys.push(o.morphTargetInfluences); });
      return { foot, keys };
    });
    const { pace, damp: d, ...springs } = info.springs, w = 2 * Math.PI * pace;
    this.K = { ...springs, k: w * w, d: 2 * d * w, ...DRIVE[info.name] };
    this.feet = Object.entries(info.feet).map(([name, f]) => ({ name, ...f, h: 0, was: 0, slope: 0, vh: 0, give: 0, over: 0, press: 1, tilt: 0, x: 0, y: 0, z: 0 }));
    this.axis = new Vector3(...info.bars.axis).normalize();
    this.head = new Vector3(...info.bars.at);
    this.fanAxis = info.fan && new Vector3(...info.fan.axis).normalize();
    this.now = { v: 0, turn: 0, pitch: 0, roll: 0, bend: 0, bars: 0, flying: 0, landed: 0, gas: 0, slide: 0, hips: 0, wheel: 0, fan: 0, gale: 0, fire: 0.25, time: 0, feet: Object.fromEntries(this.feet.map((f) => [f.name, f])) };
    this.see(0);
    this.put(0, 0, 0);
  }

  see(away) {
    const far = this.sizes.near.length && away < 24 ? 'near' : 'far';
    for (const [name, list] of Object.entries(this.sizes)) for (const o of list) o.visible = name === far;
  }

  put(x, z, turn = 0) {
    Object.assign(this.now, { v: 0, turn, pitch: 0, roll: 0, bend: 0, bars: 0, flying: 0, landed: 0, slide: 0, hips: 0 });
    this.x = x;
    this.z = z;
    this.vp = this.vr = this.vy = this.vh = 0;
    for (const f of this.feet) this._feel(f, 0);
    this.y = this.feet.reduce((s, f) => s + f.h * f.share, 0);
    for (let i = 0; i < 480; i++) this._step(STEP, 0, 0);      // it settles on its springs
    this._show();
  }

  /** The sand under a foot: a skate is long, it lies on what is under all of it. */
  _feel(f, dt) {
    const a = this.now.turn, s = Math.sin(a), c = Math.cos(a), long = f.trail.kind === 'skate' ? 0.42 : 0.22;
    f.x = this.x + f.ahead * s + f.left * c;
    f.z = this.z + f.ahead * c - f.left * s;
    const h0 = this.ground(f.x, f.z), h1 = this.ground(f.x + long * s, f.z + long * c), h2 = this.ground(f.x - long * s, f.z - long * c), h = (2 * h0 + h1 + h2) / 4;
    f.vh = dt ? (h - f.h) / dt : 0;
    f.h = h;
    f.slope = Math.atan2(h1 - h2, 2 * long);
  }

  _step(dt, push, lean) {
    const { K, now, feet } = this;
    let sum = 0, pitch = 0, roll = 0;
    for (const f of feet) {
      this._feel(f, dt);
      const c = f.h - (this.y + f.ahead * now.pitch - f.left * now.roll), vc = f.vh - (this.vy + f.ahead * this.vp - f.left * this.vr);
      let F = c < -K.out ? 0 : Math.max(f.share * (G + K.k * c + K.d * vc) + f.share * K.k * 5 * Math.max(c - K.into * 0.75, 0), 0);
      F = Math.min(F, f.share * G * 9);
      f.give = clamp(c, -K.out, K.into);
      f.over = Math.max(-K.out - c, 0);
      f.press += (F / (f.share * G) - f.press) * Math.min(dt * 60, 1);
      sum += F;
      pitch += F * f.ahead;
      roll += F * f.left;
    }
    const fly = sum < 0.05 * G;
    if (fly) now.flying += dt;
    else if (now.flying) {
      if (now.flying > 0.12) { now.landed = Math.max(now.landed, -this.vy + feet.reduce((q, f) => q + f.vh * f.share, 0)); now.v *= 1 - clamp((now.landed - 5) * 0.03, 0, 0.35); }
      now.flying = 0;
    }
    const over = Math.min(...feet.map((f) => f.over));
    this.vy += (sum - G * (fly ? FALL : 1) - PRESS * now.v * now.v * Math.max(0, 1 - over / 0.7)) * dt;
    if (fly) {                                                 // in the air it is thrown towards the slope where it will come down
      const q = 0.35 * now.v, s = Math.sin(now.turn), c = Math.cos(now.turn), x = this.x + q * s, z = this.z + q * c;
      const there = Math.atan2(this.ground(x + s, z + c) - this.ground(x - s, z - c), 2);
      this.vp += (7 * (there * 0.8 - now.pitch) - 3 * this.vp) * dt;
    } else this.vp += ((pitch + push * K.high * 0.55) / K.pitch) * dt;
    if (K.roll) this.vr += ((-roll - now.v * now.v * now.bend * K.high * 0.8) / K.roll - (fly ? 0.6 * this.vr : 0)) * dt;
    else this.vr += (30 * (lean - now.roll) - 11 * this.vr) * dt;
    this.y += this.vy * dt;
    // the sand itself stops it, once its springs are at their end
    const floor = feet.reduce((q, f) => q + f.h * f.share, 0) - K.into - DEEP;
    if (this.y < floor) { this.y = floor; this.vy = Math.max(this.vy, feet.reduce((q, f) => q + f.vh * f.share, 0)); }
    now.pitch = clamp(now.pitch + this.vp * dt, -1.1, 1.1);
    now.roll = clamp(now.roll + this.vr * dt, -0.9, 0.9);
    // who rides stands up a little when the machine rises under him, and is pressed down when it lands
    const rise = clamp((sum - G) , -G, 60);
    this.vh += (-95 * now.hips - 9 * this.vh - 0.8 * rise) * dt;
    now.hips = clamp(now.hips + this.vh * dt, -0.035, 0.24);
  }

  update(dt, { gas = 0, steer = 0, brake = 0 } = {}) {
    const { K, now, info } = this;
    dt = Math.min(dt, 0.05);
    now.time += dt;
    now.landed = 0;
    now.gas = damp(now.gas, gas, 7, dt);
    this.want = damp(this.want ?? 0, steer, info.leans ? 5 : 4, dt);
    const n = Math.max(1, Math.ceil(dt / STEP)), h = dt / n;
    for (let i = 0; i < n; i++) {
      const fly = now.flying > 0, fast = Math.abs(now.v);
      let push = 0;
      if (!fly) {
        push = now.gas * K.pull * (1 - (fast / K.top) ** 2);
        push -= G * Math.sin(now.pitch) * 0.55 + Math.sign(now.v) * Math.min(0.9 + 0.035 * fast + 0.004 * fast * fast * (1 - now.gas), fast / h);
        push -= brake * (now.v > 0.3 ? K.stop : now.v > -4 ? 5 : 0);
        push -= Math.sign(now.v) * Math.abs(now.v * now.v * now.bend) * 0.12;      // a turn costs speed
        if (!gas && !brake && fast < 0.35) { now.v = 0; push = 0; }
        // the harder it goes, the wider it has to turn
        const most = Math.min(1 / K.tight, K.hold / Math.max(fast * fast, 1));
        now.bend = damp(now.bend, this.want * most * clamp(fast / 2.5, 0, 1), 9, h);
      }
      now.v += push * h;
      const turn = now.v * now.bend * h;
      now.turn += turn;
      const side = fast * fast * now.bend, way = now.turn - now.slide * 0.6;
      now.slide = damp(now.slide, fly ? now.slide : K.slide * clamp(side / K.hold, -1, 1) * (0.5 + 0.5 * now.gas + brake), 3.5, h);
      const flat = Math.cos(now.pitch) * now.v * h;
      this.x += Math.sin(way) * flat;
      this.z += Math.cos(way) * flat;
      this._step(h, push, clamp(Math.atan(side / G), -K.lean, K.lean));
    }
    now.bars = damp(now.bars, clamp(Math.atan(now.bend * info.steer[0]) * info.steer[1], -0.5, 0.5), 14, dt);
    if (info.wheel) now.wheel += ((now.v + (now.flying ? 6 : 5 * now.gas * Math.max(0, 1 - now.v / 14))) / info.wheel) * dt;
    now.gale = damp(now.gale, 0.16 + 0.84 * Math.max(now.gas, 0.5 * clamp(now.v / K.top, 0, 1)), 1.6, dt);
    if (info.fan) now.fan += info.fan.gale * now.gale * dt;
    now.fire = damp(now.fire, 0.25 + 0.75 * now.gas, 4, dt);
    this._show();
  }

  _show() {
    const { now, info, parts, root } = this, k = 0.0016 * (1 - clamp(Math.abs(now.v) / 4, 0, 1)), t = now.time;
    // at rest its engine shakes all that it carries
    root.position.set(this.x + k * Math.sin(t * 83), this.y - info.sunk + k * Math.sin(t * 71 + 1) + 1.4 * k * Math.sin(t * 29), this.z);
    root.rotation.set(-now.pitch, now.turn, -now.roll);
    for (const m of this.materials) if (m.emissiveIntensity) m.emissiveIntensity = this.shine * now.fire;
    const bars = Q[0].setFromAxisAngle(this.axis, now.bars);
    for (const { foot, keys } of this.bends) for (const w of keys) w[0] = now.feet[foot].give / info.give;
    for (const f of this.feet) {
      const node = parts[f.node], pin = node.userData.pin;
      node.position.copy(pin).setY(pin.y + f.give);
      if (f.node === 'wheel') { node.quaternion.setFromAxisAngle(X, now.wheel); continue; }
      node.quaternion.setFromAxisAngle(X, -clamp((f.over < 0.02 ? f.slope : now.pitch + 0.1) - now.pitch, -0.5, 0.5));
      if (info.leans) { node.position.sub(this.head).applyQuaternion(bars).add(this.head); node.quaternion.premultiply(bars); }
      else if (f.steers) node.quaternion.premultiply(Q[1].setFromAxisAngle(Y, now.bars));
    }
    parts.bars.quaternion.copy(bars);
    if (info.vanes) {
      const a = info.vanes.turn * now.bars;
      for (const n of ['vane_L', 'vane_M', 'vane_R']) parts[n].quaternion.setFromAxisAngle(Y, a);
      parts.vanes.position.copy(parts.vanes.userData.pin).add(V[0].set(-info.vanes.rod * Math.sin(a), 0, -info.vanes.rod * (Math.cos(a) - 1)));
      parts.fans.quaternion.setFromAxisAngle(this.fanAxis, now.fan);
    }
    for (const f of this.feet) f.y = f.h;
  }

  /** Seats a nomad: hips on the seat, both hands on the bars, which they follow, both feet on the pegs. */
  seat(someone, { glance = 0 } = {}) {
    if (someone.root.parent !== this.root) this.root.add(someone.root);
    someone.root.position.set(0, 0, 0);
    someone.root.quaternion.identity();
    const { now } = this, r = this.info.rider, up = now.hips, inside = clamp((now.bend * now.v * now.v) / G, -1, 1);
    const seat = V[1].fromArray(r.seat).add(V[0].set(0.10 * inside, up, 0.25 * up)), bars = Q[0].setFromAxisAngle(this.axis, now.bars);
    const grips = [1, -1].map((s) => new Vector3(r.grip[0] * s, r.grip[1], r.grip[2]).sub(this.head).applyQuaternion(bars).add(this.head));
    return astride(someone.figure, { seat, grips, peg: r.peg, lean: r.lean + 34 * up, look: (r.look ?? 4) - MathUtils.radToDeg(now.pitch) * 0.45, twist: 22 * inside + glance,
      tip: -MathUtils.radToDeg(now.roll) * (this.info.leans ? 0.25 : 0.8) + 6 * inside });
  }

  dispose() {
    this.materials.forEach((m) => m.dispose());
    this.root.removeFromParent();
  }
}
const Q = [0, 1, 2, 3].map(() => new Quaternion()), V = [0, 1, 2, 3, 4, 5, 6, 7].map(() => new Vector3());

// ------------------------------------------------------------------ rider ---
const BACK = [['spine1', 0.2], ['spine2', 0.2], ['chest', 0.15]];                 // how the lean goes up the back; the hips take 0.45
const HALF = [['elbow', 'forearm', 'upperarm'], ['knee', 'shin', 'thigh'], ['pauldron', 'upperarm', 'clavicle']];   // helpers go half the way
const rad = MathUtils.degToRad, about = (axis, degrees) => new Quaternion().setFromAxisAngle(axis, rad(degrees));

/** The bones of a figure, where they are and how they are turned, all in its own axes; at rest none of them is turned. */
function bones(figure) {
  if (figure.userData.astride) return figure.userData.astride;
  const list = [], by = {};
  let skin = null;
  figure.traverse((o) => { if (o.isSkinnedMesh && !skin) skin = o.skeleton; });
  const known = new Set(skin.bones), add = (bone, above) => {
    const name = bone.name.replace(/\./g, ''), b = { bone, above, below: [], p: new Vector3(), q: new Quaternion(), rest: new Vector3(), was: { q: new Quaternion(), p: new Vector3() }, set: { q: new Quaternion(9), p: new Vector3(NaN) } };
    // the points of the skin are counted in a box of their own: back to metres
    b.rest.setFromMatrixPosition(M.copy(skin.boneInverses[skin.bones.indexOf(bone)]).invert()).multiplyScalar(skin.boneInverses[0].getMaxScaleOnAxis());
    list.push(b);
    by[name] = b;
    if (above) above.below.push(b);
    for (const c of bone.children) if (known.has(c)) add(c, b);
  };
  skin.bones.filter((b) => !known.has(b.parent)).forEach((b) => add(b, null));
  return (figure.userData.astride = { list, by });
}
const M = new Matrix4();

function astride(figure, { seat, grips, peg, lean = 38, look = 4, twist = 0, tip = 0, toe = -8, wrist = -28 }) {
  const { list, by } = bones(figure);
  for (const b of list) {
    // the mixer only writes what has changed: where it has written nothing, the bone still is as we left it, and what it was before counts
    if (b.bone.quaternion.equals(b.set.q)) b.bone.quaternion.copy(b.was.q); else b.was.q.copy(b.bone.quaternion);
    if (b.bone.position.equals(b.set.p)) b.bone.position.copy(b.was.p); else b.was.p.copy(b.bone.position);
    if (b.above) { b.q.copy(b.above.q).multiply(b.bone.quaternion); b.p.copy(b.bone.position).applyQuaternion(b.above.q).add(b.above.p); }
    else { b.q.copy(b.bone.quaternion); b.p.copy(b.bone.position); }
  }
  const move = (b, r, pivot, shift) => {
    b.q.premultiply(r);
    b.p.sub(pivot).applyQuaternion(r).add(pivot);
    if (shift) b.p.add(shift);
    for (const c of b.below) move(c, r, pivot, shift);
  };
  const face = (name, q) => move(by[name], q.clone().multiply(by[name].q.clone().invert()), by[name].p.clone());
  const reach = (a, b, c, goal, hint) => {                    // two bones that reach a point, the joint between them towards the hint
    const p = by[a].p.clone(), l0 = by[b].p.distanceTo(p), l1 = by[c].p.distanceTo(by[b].p), d = goal.clone().sub(p), far = Math.min(d.length(), (l0 + l1) * 0.997);
    d.normalize();
    const x = (l0 * l0 - l1 * l1 + far * far) / (2 * far), side = hint.clone().addScaledVector(d, -hint.dot(d)).normalize();
    const joint = p.clone().addScaledVector(d, x).addScaledVector(side, Math.sqrt(Math.max(l0 * l0 - x * x, 0))), end = p.clone().addScaledVector(d, far);
    move(by[a], new Quaternion().setFromUnitVectors(by[b].p.clone().sub(p).normalize(), joint.clone().sub(p).normalize()), p);
    const j = by[b].p.clone();
    move(by[b], new Quaternion().setFromUnitVectors(by[c].p.clone().sub(j).normalize(), end.clone().sub(j).normalize()), j);
    return goal.distanceTo(end);
  };
  const back = new Vector3(0, 0, -1), hips = by.hips.p.clone(), missed = [];
  move(by.hips, about(X, lean * 0.45).multiply(by.hips.q.clone().invert()), hips, seat.clone().sub(hips));
  let part = 0.45;
  for (const [n, k] of BACK) { part += k; face(n, about(back, tip * part).multiply(about(X, lean * part))); }
  face('neck', about(X, lean * 0.6));
  face('head', about(Y, twist).multiply(about(X, look)));
  ['L', 'R'].forEach((s, i) => {
    const k = i ? -1 : 1, on = (x, y, z) => new Vector3(k * x, y, z);
    missed.push(reach(`thigh${s}`, `shin${s}`, `foot${s}`, on(peg[0], peg[1] + 0.09, peg[2] - 0.05), on(0.45, 0.55, 1)));
    face(`foot${s}`, about(Y, 9 * k).multiply(about(X, toe)));
    missed.push(reach(`upperarm${s}`, `forearm${s}`, `hand${s}`, grips[i].clone().add(new Vector3(0, 0.025, -0.085)), on(0.9, -0.35, -0.35)));
    const R = (n) => by[`${n}${s}`].rest, f0 = R('finger31').clone().sub(R('hand')), a0 = R('finger21').clone().sub(R('finger51'));      // the fingers, then across the palm
    const f1 = new Vector3(0, Math.sin(rad(wrist)), Math.cos(rad(wrist))), a1 = new Vector3(-k, 0, 0.18);
    face(`hand${s}`, frame(f1, a1).multiply(frame(f0, a0).invert()));
    for (const [n, of, up] of HALF) {
      const b = by[`${n}${s}`], u = by[`${up}${s}`], o = by[`${of}${s}`];
      if (!b || !u || !o) continue;
      const half = new Quaternion().slerp(u.q.clone().invert().multiply(o.q), 0.5);
      b.q.copy(u.q).multiply(half);
      b.p.copy(b.rest).sub(u.rest).applyQuaternion(u.q).add(u.p);
    }
  });
  for (const b of list) {
    if (b.above) {
      const back_ = Q[3].copy(b.above.q).invert();
      b.bone.quaternion.copy(back_).multiply(b.q);
      b.bone.position.copy(b.p).sub(b.above.p).applyQuaternion(back_);
    } else { b.bone.quaternion.copy(b.q); b.bone.position.copy(b.p); }
    b.set.q.copy(b.bone.quaternion);
    b.set.p.copy(b.bone.position);
  }
  return missed;                                              // by how much each foot and hand misses what it reaches for, metres
}

function frame(f, a) {
  f = f.clone().normalize();
  a = a.clone().addScaledVector(f, -a.dot(f)).normalize();
  return new Quaternion().setFromRotationMatrix(M.makeBasis(f, a, V[7].crossVectors(f, a)));
}
