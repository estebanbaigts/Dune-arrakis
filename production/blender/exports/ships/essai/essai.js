/** Test page: fly the ray, bring it down on the sand or on the deck of the Enclume; command the Enclume. ?shot=ray|anvil draws one still picture, for checks without a graphics card. */
import { ACESFilmicToneMapping, Euler, MathUtils, PCFShadowMap, Object3D, PerspectiveCamera, PointLight, Scene, Vector3, WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Furrows } from '../../rides/furrows.js';
import { Spray } from '../../rides/spray.js';
import { Desert, SUN } from '../../rides/essai/desert.js';
import { blow, Flames, Streaks } from '../fire.js';
import { loadShip } from '../ships.js';
import { Voice } from './voice.js';

const ask = new URLSearchParams(location.search), $ = (q) => document.querySelector(q), { damp, clamp, smoothstep } = MathUtils;
const touch = matchMedia('(pointer: coarse)').matches, phone = touch && Math.min(innerWidth, innerHeight) < 820, light = ask.has('light') || phone, still = ask.has('shot');
document.body.classList.toggle('touch', touch);

const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: still });
renderer.toneMapping = ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;
let ratio = still ? 1 : Math.min(devicePixelRatio, phone ? 1.5 : 1.75);
document.body.prepend(renderer.domElement);
const scene = new Scene(), camera = new PerspectiveCamera(48, 1, 0.1, 5000);
const size = () => { renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.fov = +(ask.get('fov') ?? (camera.aspect < 1 ? 62 : 48)); camera.updateProjectionMatrix(); };
addEventListener('resize', size);
size();

let done = 0;
const step = (text) => { $('#step').textContent = text; $('#bar i').style.width = `${(100 * ++done) / 4}%`; }, here = (path) => new URL(path, import.meta.url).href;
const raw = await (await fetch(here('../../rides/essai/dunes.bin'))).arrayBuffer();
step('Le sable se pose');
await new Promise((r) => setTimeout(r, 30));
const desert = new Desert(raw), furrows = new Furrows(renderer, { size: 1024, side: 64 }), ground = desert.ground;
desert.build(scene, renderer, furrows, { fine: light ? 0.6 : 1 });
const load = async (name) => (await loadShip(here(`../${name}${light ? '_light' : ''}.glb`), new GLTFLoader().setMeshoptDecoder(MeshoptDecoder))).spawn();
const only = still ? ask.get('shot') : null, want = (n) => !only || only === n || ask.has('both');
step("L'Enclume se pose");
const anvil = want('anvil') ? await load('anvil') : null;
step('La raie se pose');
const ray = want('ray') ? await load('ray') : null;
for (const m of [ray, anvil]) if (m) { scene.add(m.root); m.root.rotation.order = 'YXZ'; }
const spray = new Spray({ much: phone ? 0.4 : 1 }), streaks = new Streaks(), flash = new PointLight(0xffffff, 0, 60, 1.6);
scene.add(spray.object, streaks.mesh, flash);
const flames = { ray: ray && new Flames(ray, 'jets'), jets: anvil && new Flames(anvil, 'jets'), lift: anvil && new Flames(anvil, 'lift') };
const cast = desert.sun.shadow;
cast.mapSize.set(light ? 1024 : 4096, light ? 1024 : 4096);
/** What the sun throws in shade: a few metres round the ray, the whole of the Enclume. */
function shade(at, wide) {
  desert.sun.target.position.copy(at);
  desert.sun.position.copy(at).addScaledVector(SUN, 220);
  desert.sun.target.updateMatrixWorld();
  if (cast.camera.right === wide) return;
  Object.assign(cast.camera, { left: -wide, right: wide, top: wide, bottom: -wide, near: 60, far: 420 });
  cast.bias = -0.0003;
  cast.normalBias = wide > 20 ? 0.05 : 0.02;
  cast.camera.updateProjectionMatrix();
}

/** A place with little slope for the four feet: the gentlest of those around. */
function flat(x0, z0) {
  let best = null;
  for (let i = 0; i < 900; i++) {
    const r = 9 * Math.sqrt(i), a = i * 2.4, x = x0 + r * Math.sin(a), z = z0 + r * Math.cos(a);
    let lo = 1e9, hi = -1e9;
    for (let k = 0; k < 16; k++) { const h = ground(x + (k % 2 ? 24 : 13) * Math.sin(k * 0.393), z + (k % 2 ? 24 : 13) * Math.cos(k * 0.393)); lo = Math.min(lo, h); hi = Math.max(hi, h); }
    const s = hi - lo + 0.006 * r;
    if (!best || s < best.s) best = { x, z, s };
  }
  return best;
}
const spot = flat(-76, 40), voice = new Voice(), body = new Object3D();

// ------------------------------------------------------------ the Enclume: heavy, it takes its time
const A = { state: 'stands', x: spot.x, z: spot.z, turn: 2.2, y: 0, v: 0, vy: 0, spin: 0, pitch: 0, roll: 0, time: 0, planted: 1, next: 0 };
if (anvil) { A.y = anvil.height(ground, A.x, A.z, A.turn); Object.assign(anvil.power, { eye: 1, embers: 1, lamps: 1, radar: 0.12 }); }
const under = (x, z, r = 18) => { let h = -1e9; for (let k = 0; k < 9; k++) h = Math.max(h, ground(x + (k ? r : 0) * Math.sin(k * 0.785), z + (k ? r : 0) * Math.cos(k * 0.785))); return h; };
const heavy = {
  start() {
    if (A.state === 'stands') { A.state = 'closing'; A.time = 0; anvil.ramp = 0; anvil.gate = 0; voice.once('anvil', 'horn'); voice.once('anvil', 'ramp', 1.2); voice.once('anvil', 'start', 3); } else if (A.state === 'flies') { A.state = 'comes'; A.time = 0; anvil.legs = 1; voice.once('anvil', 'legs'); voice.once('anvil', 'land', 0.5); }
  },
  gate() { if (A.state !== 'stands') return; const open = anvil.ramp > 0.5; anvil.gate = open ? 0 : 1; anvil.ramp = open ? 0 : 1; voice.once('anvil', open ? 'ramp' : 'door'); voice.once('anvil', open ? 'door' : 'ramp', 2.5); },
  crane() { A.lifts = !A.lifts; Object.assign(anvil.crane, A.lifts ? { turn: 1.25, boom: 0.16, jib: -0.12, line: 11 } : { turn: 0, boom: 0, jib: 0, line: 5.2 }); voice.once('anvil', 'crane'); },
  fire() { A.salvo = 6; A.next = 0.9; voice.once('anvil', 'turrets'); },
};
const aimed = new Vector3(), shotAt = new Vector3(), shotWay = new Vector3();
function hover(dt, { steer, up, down, ahead }) {
  const P = anvil.power, { now } = anvil;
  A.time += dt;
  let vy = 0, v = 0, spin = 0, lift = 0, push = 0, hold = 0;
  const over = A.y - under(A.x, A.z);
  if (A.state === 'closing') { lift = smoothstep(A.time, 4, 10); if (now.ramp === 0 && now.gate === 0 && A.time > 10) { A.state = 'rises'; A.time = 0; voice.once('anvil', 'leave'); } }
  if (A.state === 'rises') { lift = 1.25; vy = 3.4; if (over > 9) anvil.legs = 0; if (over > 9 && !A.said) { A.said = true; voice.once('anvil', 'legs'); } if (over > 26) { A.state = 'flies'; A.said = false; } }
  if (A.state === 'flies') { lift = 0.85 + 0.35 * up; push = 0.35 + 0.65 * ahead; v = 5 + 21 * ahead; spin = 0.11 * steer; vy = 5 * (up - down) + (over < 22 ? (22 - over) * 0.5 : 0); }
  if (A.state === 'comes') {
    // it looks for a place where its feet can stand
    if (!A.place) A.place = flat(A.x + Math.sin(A.turn) * 25, A.z + Math.cos(A.turn) * 25);
    const dx = A.place.x - A.x, dz = A.place.z - A.z, far = Math.hypot(dx, dz), to = anvil.height(ground, A.x, A.z, A.turn), left = A.y - to;
    lift = 1.05;
    hold = 1;
    A.x += clamp(dx * 0.35, -5, 5) * dt;
    A.z += clamp(dz * 0.35, -5, 5) * dt;
    vy = far > 6 ? clamp(to + 20 - A.y, -7, 4) : -clamp(left * 0.42, 0.28, 6.5);
    if (left < 0.02 && now.legs === 1) { A.state = 'stands'; A.y = to; A.vy = A.v = 0; A.place = null; A.shock = 1; anvil.press(furrows, A.turn); voice.once('anvil', 'touch'); thump(); anvil.gate = anvil.ramp = 1; voice.once('anvil', 'door', 2.5); voice.once('anvil', 'ramp', 4.5); }
  }
  const stands = A.state === 'stands' || A.state === 'closing';
  A.v = damp(A.v, v, 0.35, dt);
  A.vy = stands ? 0 : damp(A.vy, vy, hold ? 1.6 : 0.7, dt);
  A.spin = damp(A.spin, spin, 0.7, dt);
  A.turn += A.spin * dt;
  if (!stands) { A.x += Math.sin(A.turn) * A.v * dt; A.z += Math.cos(A.turn) * A.v * dt; A.y += A.vy * dt; if (A.state === 'comes') A.y = Math.max(A.y, anvil.height(ground, A.x, A.z, A.turn)); }
  // its weight on its feet: it sinks a little, comes back
  A.shock = damp(A.shock ?? 0, 0, 1.6, dt);
  A.pitch = damp(A.pitch, stands ? 0 : clamp((v - A.v) * 0.004, -0.05, 0.05), 0.8, dt);
  A.roll = damp(A.roll, stands ? 0 : A.spin * 0.45, 0.8, dt);
  A.planted = damp(A.planted, stands || (A.state === 'comes' && over < 12) || (A.state === 'rises' && over < 3) ? 1 : 0, 2.2, dt);
  P.lift = damp(P.lift, lift, 0.8, dt);
  P.jets = damp(P.jets, push, 0.8, dt);
  anvil.root.position.set(A.x, A.y - 0.22 * A.shock * Math.sin(Math.min(A.time, 9) * 3 + 1.6) ** 2 + (stands ? 0 : 0.12 * Math.sin(A.time * 0.7)), A.z);
  anvil.root.rotation.set(A.pitch, A.turn, -A.roll);
  // the guns look at the ray when it flies, and shoot at the dunes ahead
  A.next -= dt;
  aimed.set(A.x + Math.sin(A.turn + 0.35) * 260, 0, A.z + Math.cos(A.turn + 0.35) * 260);
  aimed.y = ground(aimed.x, aimed.z) + 4;
  for (const n of Object.keys(anvil.turrets)) anvil.aim(n, A.salvo > 0 || A.next > -3 ? aimed : null);
  if (A.salvo > 0 && A.next < 0) {
    const names = ['deck_L', 'deck_R', 'foot_F_L', 'deck_L', 'deck_R', 'foot_F_R'], n = names[6 - A.salvo--];
    A.next = 0.55;
    anvil.fire(n, shotAt, shotWay);
    streaks.shot(shotAt, shotWay, { wide: 0.16, long: 26, speed: 700 });
    light_(shotAt, 0xffa050, 1400);
    voice.once('anvil', 'cannon');
  }
  anvil.update(dt);
  if (A.planted > 0.01) A.missed = anvil.stand(ground, A.planted);
  if (P.lift > 0.15 && over < 34) blow(spray, A.x, A.z, ground, 15, P.lift * (1 - over / 34), dt);
}
function thump() { for (const f of anvil.feet) if (f.at) for (let i = 0; i < 14; i++) { const a = i * 0.45, s = Math.sin(a), c = Math.cos(a); spray._lump(f.at[0] + 3.2 * s, f.at[1] + 0.4, f.at[2] + 3.2 * c, 5 * s, 0.9, 5 * c, 0.9, 2.6, 0.5, 2.6); } }
const light_ = (at, color, power) => { flash.position.copy(at); flash.color.set(color); flash.intensity = power; };

/** What lies under the ray there: the deck of the Enclume, or the sand. */
const local = new Vector3(), deckAt = (x, z, y) => {
  if (!anvil || Math.hypot(x - A.x, z - A.z) > 24) return null;
  const { deck } = anvil.info, h = A.y + deck.high;
  if (y < h - 1.5) return null;
  local.set(x, y, z);
  anvil.root.worldToLocal(local);
  return Math.abs(local.x) < 11 && local.z > -18 && local.z < 15 ? h : null;
};

// ------------------------------------------------------------ the ray: quick, low
const f = { state: 'lies', deck: true, x: 0, z: 0, y: 0, turn: A.turn, v: 0, vy: 0, pitch: 0, roll: 0, steer: 0, time: 0, lay: 1, guns: 0 };
const flying = () => f.state === 'flight', go = (state) => { f.state = state; f.time = 0; };
const quick = {
  start() {
    if (f.state === 'lies') { go('wakes'); voice.once('ray', 'start'); } else if (flying()) { go('comes'); ray.wings('hover', 1.4); voice.once('ray', 'leave'); }
  },
  strike() { if (f.state !== 'lies') { ray.strike(); voice.once('ray', 'sting', 0.35); } },
  guns() { if (f.state !== 'lies' && f.guns <= 0) { f.guns = 0.85; f.shot = 0; voice.once('ray', 'guns'); } },
};
const tips = {}, spark = new Vector3(), hit = new Vector3();
function fly(dt, { steer, up, down, ahead }) {
  const P = ray.power, size_ = ray.info.size;
  f.time += dt;
  const near = (t) => Math.max(ground(f.x + Math.sin(f.turn) * f.v * t, f.z + Math.cos(f.turn) * f.v * t), deckAt(f.x + Math.sin(f.turn) * f.v * t, f.z + Math.cos(f.turn) * f.v * t, f.y) ?? -1e9), high = f.y - Math.max(near(0), near(0.35), near(0.8));
  let v = 0, vy = 0, turn = 0, pitch = 0, roll = 0, fan = 0, jets = 0.02;
  if (f.state === 'wakes') { fan = 14; if (f.time > 0.7) ray.wings('hover', 1.6); if (f.time > 1.9) { go('rises'); f.deck = false; voice.once('ray', 'rise'); } }
  if (f.state === 'rises') { fan = 17; vy = 4.6; jets = 0.35; if (high > 4.5) { go('flight'); ray.wings('flight', 1.2); } }
  if (flying()) {
    fan = f.v > 25 ? 5 : 13;
    v = 24 + 46 * ahead - 14 * down * (high < 6 ? 0 : 0.4);
    jets = 0.55 + 0.9 * ahead;
    turn = 1.05 * steer;
    roll = 0.92 * steer;
    // it rides the dunes: as low as one lets it, never in the sand
    const low = down ? 1.5 : 3.2;
    vy = 13 * up - 9 * down + (high < low ? (low - high) * 6 : 0);
    pitch = clamp(f.vy / Math.max(f.v, 12), -0.6, 0.6) * 0.9;
    const skims = high < 3.6 && f.v > 20;
    if (skims !== f.skims) { f.skims = skims; ray.wings(skims ? 'skim' : 'flight', 0.7); if (skims) voice.once('ray', 'skim'); }
  }
  if (f.state === 'comes') {
    fan = 16;
    // the deck, if it is close; else the sand under it
    const spots = anvil ? anvil.info.deck.spots.map((s) => anvil.root.localToWorld(new Vector3(...s))) : [], spot_ = spots.sort((a, b) => a.distanceTo(body.position) - b.distanceTo(body.position))[0], to = spot_ && spot_.distanceTo(body.position) < 90 && A.state !== 'comes' ? spot_ : null;
    let floor;
    if (to) {
      const far = Math.hypot(to.x - f.x, to.z - f.z);
      f.x += clamp((to.x - f.x) * 0.9, -14, 14) * dt;
      f.z += clamp((to.z - f.z) * 0.9, -14, 14) * dt;
      f.turn += (MathUtils.euclideanModulo(A.turn - f.turn + Math.PI, 2 * Math.PI) - Math.PI) * dt * 0.8;
      floor = to.y - size_.belly;
      vy = far > 1.2 ? clamp(floor + 5 - f.y, -7, 9) : -clamp((f.y - floor) * 1.1, 0.35, 4);
      f.deckTo = true;
    } else { floor = ray.lie(ground, f.x, f.z, f.turn, body).position.y; vy = f.time < 1.1 ? 0 : -clamp((f.y - floor) * 0.9, 0.35, 7); f.deckTo = false; }
    if (f.y - floor < 0.03 && f.v < 1.5) { go('lies'); f.deck = f.deckTo; f.vy = f.v = 0; f.y = floor; if (f.deck) { local.set(f.x, f.y, f.z); anvil.root.worldToLocal(local); f.at = local.clone(); f.way = f.turn - A.turn; } ray.wings('rest', 1.8); voice.once('ray', 'stop'); }
    f.y = Math.max(f.y, floor);
  }
  const lies = f.state === 'lies' || f.state === 'wakes';
  f.v = damp(f.v, v, f.state === 'comes' ? 1.8 : 1.0, dt);
  f.vy = lies ? 0 : damp(f.vy, vy, 4, dt);
  f.steer = damp(f.steer, turn, 3.2, dt);
  f.turn += f.steer * dt;
  f.pitch = damp(f.pitch, pitch, 4, dt);
  f.roll = damp(f.roll, roll, 3.4, dt);
  if (!lies) {
    f.x += Math.sin(f.turn) * f.v * dt;
    f.z += Math.cos(f.turn) * f.v * dt;
    f.y += f.vy * dt;
    // a wing may touch the sand, the body never does
    if (f.state !== 'comes') f.y = Math.max(f.y, ground(f.x, f.z) + 0.75 + 1.1 * Math.abs(Math.sin(f.roll)));
  }
  f.lay = damp(f.lay, lies || (f.state === 'comes' && f.v < 3 && high < 4) ? 1 : 0, 3.2, dt);
  P.eye = damp(P.eye, f.state === 'lies' && f.time > 1 ? 0 : 1, 2.5, dt);
  P.embers = damp(P.embers, f.state === 'lies' && f.time > 1 ? 0.1 : 1, 1.5, dt);
  P.jets = damp(P.jets, jets, 2.4, dt);
  P.fan = damp(P.fan, fan, 0.9, dt);
  P.lamps = P.embers;
  P.sting = damp(P.sting, ray.now.strike >= 0 && ray.now.strike < 1.3 ? 1.4 : 0.12, 6, dt);
  ray.lean = flying() ? clamp(steer, -1, 1) : 0;
  ray.climb = flying() ? up - down : 0;
  ray.update(dt);
  if (f.state === 'lies' && f.deck && anvil) { if (!f.at) { f.at = new Vector3(...anvil.info.deck.spots[0]); f.at.y -= size_.belly; f.way = 0.25; } body.position.copy(anvil.root.localToWorld(local.copy(f.at))); body.quaternion.setFromEuler(E_.set(A.pitch, A.turn + f.way, -A.roll, 'YXZ')); f.x = body.position.x; f.y = body.position.y; f.z = body.position.z; f.turn = A.turn + f.way; } else {
    if (f.lay > 0.01 && !(f.deck || f.deckTo)) ray.lie(ground, f.x, f.z, f.turn, body); else body.quaternion.setFromEuler(E_.set(0, f.turn, 0, 'YXZ'));
    if (f.state === 'lies') f.y = body.position.y;
    body.position.set(f.x, f.y, f.z);
  }
  ray.root.quaternion.setFromEuler(E_.set(-f.pitch, f.turn, -f.roll, 'YXZ')).slerp(body.quaternion, f.lay);
  ray.root.position.copy(body.position);
  if (!lies && f.state !== 'comes') { const air = ray.clear(ground); if (air < 0.3) { f.y += 0.3 - air; f.vy = Math.max(f.vy, 0); ray.root.position.y = f.y; } }
  // ---- what it leaves: the furrow of a wing tip, the sand its fans blow
  Object.assign(tips, ray.skim(ground, f.turn, f.v));
  if (flying()) {
    const low = Math.min(tips.L, tips.R);
    if (low < 0.0) { f.y -= low; ray.root.position.y -= low; Object.assign(tips, ray.skim(ground, f.turn, f.v)); }
    furrows.press(ray.furrow);
    for (const s of ['L', 'R']) if (tips[s] < 0.2) { const p = ray.feet[s]; for (let i = 0; i < 260 * dt * spray.much; i++) { const a = f.turn, b = 1.2 + Math.random() * 3; spray._grain(p.x, p.h + 0.05, p.z, Math.sin(a) * f.v * 0.45 + (Math.random() - 0.5) * 4, b, Math.cos(a) * f.v * 0.45 + (Math.random() - 0.5) * 4, 0.012); } if (Math.random() < dt * 30) spray._lump(p.x, p.h + 0.3, p.z, Math.sin(a_()) * f.v * 0.3, 0.7, Math.cos(a_()) * f.v * 0.3, 0.4, 1.8, 0.35, 1.8); }
  }
  if (P.fan > 6 && high < 7 && !f.deckTo && !(f.state !== 'flight' && deckAt(f.x, f.z, f.y))) blow(spray, f.x, f.z, ground, 2.6, clamp((P.fan / 16) * (1 - high / 7), 0, 1) * (f.v > 20 ? 0.45 : 0.8), dt);
  // ---- its guns, its sting
  if (f.guns > 0) {
    f.guns -= dt;
    f.shot -= dt;
    if (f.shot < 0) { f.shot = 0.075; f.side = !f.side; const s = f.side ? 'L' : 'R', g = ray.info.guns.way; ray.bones[`muzzle_${s}`].getWorldPosition(shotAt); shotWay.set(g[0] * (f.side ? 1 : -1), g[1], g[2]).transformDirection(ray.root.matrixWorld); streaks.shot(shotAt, shotWay, { wide: 0.045, long: 8 }); light_(shotAt, 0xff9040, 40); }
  }
  if (ray.now.spark) {
    ray.bones.sting.getWorldPosition(spark);
    hit.set(f.x + Math.sin(f.turn) * 13, 0, f.z + Math.cos(f.turn) * 13);
    hit.y = Math.max(ground(hit.x, hit.z), deckAt(hit.x, hit.z, f.y) ?? -1e9);
    streaks.arc(spark, hit);
    light_(spark, 0x90b4ff, 30 + 30 * Math.random());
    if (!deckAt(hit.x, hit.z, f.y)) for (let i = 0; i < 6; i++) spray._grain(hit.x, hit.y + 0.05, hit.z, (Math.random() - 0.5) * 7, Math.random() * 5, (Math.random() - 0.5) * 7, 0.012);
  }
}
const E_ = new Euler(), a_ = () => f.turn;

// ------------------------------------------------------------ the hands
let on = 'ray', view = 0;
const keys = new Set(), hold = { steer: 0, up: 0, down: 0 }, any = (...c) => (c.some((k) => keys.has(k)) ? 1 : 0), acts = () => (on === 'ray' ? quick : heavy);
const idle = { steer: 0, up: 0, down: 0, ahead: 0 };
function take(name) {
  on = name;
  document.body.dataset.on = name;
  document.querySelectorAll('[data-ship]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.ship === name));
  document.querySelectorAll('[data-for]').forEach((b) => { b.hidden = b.dataset.for !== name; });
}
const DO = { KeyE: 'start', KeyC: 'start', KeyF: 'strike', KeyO: 'gate', KeyG: 'crane', KeyX: 'fire' };
addEventListener('keydown', (e) => {
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Space' || e.code.startsWith('Arrow') || e.code === 'Tab') e.preventDefault();
  if (e.code === 'Tab') take(on === 'ray' ? 'anvil' : 'ray');
  if (e.key.toLowerCase() === 'v') view = (view + 1) % 4;
  acts()[DO[e.code]]?.();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
renderer.domElement.addEventListener('pointerdown', () => { if (!touch) (on === 'ray' ? quick.guns : heavy.fire)(); });
document.querySelectorAll('[data-do]').forEach((b) => b.addEventListener('click', () => { acts()[b.dataset.do]?.(); b.blur(); }));
document.querySelectorAll('[data-ship]').forEach((b) => b.addEventListener('click', () => { take(b.dataset.ship); b.blur(); }));
$('#view').addEventListener('click', (e) => { view = (view + 1) % 4; e.target.blur(); });
for (const n of ['up', 'down']) { const b = $(`#${n}`), set = (v) => (e) => { e.preventDefault(); hold[n] = v; b.classList.toggle('on', !!v); }; b.addEventListener('pointerdown', set(1)); for (const e of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(e, set(0)); }
const pad = $('#steer'), knob = $('#steer i'), lean = (e) => { const r = pad.getBoundingClientRect(), k = clamp((e.clientX - r.left - r.width / 2) / (r.width / 2 - 24), -1, 1); hold.steer = -k; knob.style.transform = `translateX(${k * 50}px)`; };
pad.addEventListener('pointerdown', (e) => { pad.setPointerCapture(e.pointerId); lean(e); });
pad.addEventListener('pointermove', (e) => { if (pad.hasPointerCapture(e.pointerId)) lean(e); });
for (const n of ['pointerup', 'pointercancel']) pad.addEventListener(n, () => { hold.steer = 0; knob.style.transform = ''; });
const hands = () => ({ steer: clamp(any('ArrowLeft', 'KeyA') - any('ArrowRight', 'KeyD') + hold.steer, -1, 1), up: Math.max(any('Space'), hold.up), down: Math.max(any('ControlLeft', 'ArrowDown', 'KeyS'), hold.down), ahead: Math.max(any('ShiftLeft', 'ArrowUp', 'KeyW'), touch ? 0.6 : 0) });

// ------------------------------------------------------------ the eye
const VIEWS = { ray: [[Math.PI, 0.24, 15], [2.2, 0.16, 13], [0.5, 0.06, 11], [1.3, 0.75, 17]], anvil: [[Math.PI + 0.55, 0.16, 118], [0.62, 0.03, 100], [1.5, 0.06, 92], [2.5, 0.62, 74]] }, eye = { a: 0, up: 0, away: 24, y: 0, at: new Vector3() }, look = new Vector3();
function watch(dt, first) {
  const [a, up, away] = VIEWS[on][view], o = on === 'ray' ? f : A, k = first ? 1 : 1 - Math.exp(-dt * (on === 'ray' ? 3.4 : 1.6));
  eye.a += (((o.turn + a - eye.a + Math.PI * 5) % (Math.PI * 2)) - Math.PI) * k;
  eye.up += (up - 0.3 * (on === 'ray' ? f.pitch : 0) - eye.up) * k;
  eye.away += (away * (1 + 0.004 * o.v) * (camera.aspect < 1 ? 1.35 : 1) - eye.away) * k;
  eye.at.lerp(look.set(o.x, o.y + (on === 'ray' ? 0.4 : 27), o.z), first ? 1 : 1 - Math.exp(-dt * 14));
  camera.position.set(Math.sin(eye.a) * Math.cos(eye.up), Math.sin(eye.up), Math.cos(eye.a) * Math.cos(eye.up)).multiplyScalar(eye.away).add(eye.at);
  camera.position.y = Math.max(camera.position.y, ground(camera.position.x, camera.position.z) + 1.1);
  if (A.shock > 0.05 && on === 'anvil') camera.position.y += 0.25 * A.shock * Math.sin(A.time * 40);
  camera.lookAt(eye.at);
}
const mid = new Vector3();
function frame(dt, how, first) {
  if (anvil) hover(dt, on === 'anvil' ? how : idle);
  if (ray) fly(dt, on === 'ray' ? how : idle);
  watch(dt, first);
  camera.updateMatrixWorld();
  const o = on === 'ray' && !(f.deck && f.state === 'lies') ? f : A, close = !ray || !anvil ? on === 'anvil' : Math.hypot(f.x - A.x, f.z - A.z) < 95;
  furrows.update(mid.set(o.x, o.y, o.z));
  desert.follow(mid, camera.position);
  if (close || on === 'anvil') shade(mid.set(A.x, A.y + 22, A.z), 62); else shade(mid.set(f.x, f.y, f.z), 9);
  settle(dt);
}
let clock = 0;
function settle(dt) {
  clock += dt;
  flash.intensity = damp(flash.intensity, 0, 16, dt);
  spray.update(dt, camera, ground);
  spray.see(camera, SUN, renderer.domElement.height);
  streaks.update(dt, camera);
  if (ray) { ray.see(camera.position.distanceTo(ray.root.position)); flames.ray.update(ray.power.jets, clock); voice.loop('ray', 'idle', ray.power.fan > 1 ? 0.45 * clamp(1 - f.v / 40, 0, 1) : 0); voice.loop('ray', 'flight', f.state === 'flight' ? 0.55 * clamp(f.v / 40, 0, 1) : 0); }
  if (anvil) { anvil.see(camera.position.distanceTo(anvil.root.position)); flames.jets.update(anvil.power.jets * 0.9, clock); flames.lift.update(anvil.power.lift * 0.9, clock); const near = on === 'anvil' ? 1 : clamp(1 - Math.hypot(f.x - A.x, f.z - A.z) / 220, 0, 1); voice.loop('anvil', 'idle', 0.35 * near); voice.loop('anvil', 'power', 0.6 * near * clamp(anvil.power.lift, 0, 1)); }
  $('#speed span').textContent = Math.round((on === 'ray' ? f.v : A.v) * 3.6);
}

if (still) {
  // ?shot=ray&wings=flight&phase=.25&lean=0&strike=.8&lay=1&a=140&up=12&away=20&high=8&lit=1&size=far : one instant, seen from there (degrees round from its nose towards its left)
  // ?shot=anvil&legs=1&gate=1&ramp=.5&crane=1&both : the same for the Enclume, with the ray on its deck
  const n = (k, d) => +(ask.get(k) ?? d), mine = only === 'ray' ? ray : anvil, o = { x: A.x, z: A.z, turn: 2.45, y: 0 };
  let missed = null;
  if (anvil) {
    Object.assign(anvil, { legs: n('legs', 1), gate: n('gate', 1), ramp: n('ramp', 1) });
    Object.assign(anvil.now, { legs: anvil.legs, gate: anvil.gate, ramp: anvil.ramp });
    if (ask.has('crane')) Object.assign(anvil.now.crane, Object.assign(anvil.crane, { turn: 1.25, boom: 0.16, jib: -0.12, line: 11 }));
    Object.assign(anvil.power, { jets: n('jets', 0), lift: n('jets', 0) });
    const high = n('high', 0);
    o.y = anvil.height(ground, o.x, o.z, o.turn) + high;
    anvil.root.position.set(o.x, o.y, o.z);
    anvil.root.rotation.set(0, o.turn, 0);
    if (ask.has('aim')) for (const k of Object.keys(anvil.turrets)) anvil.aim(k, new Vector3(o.x + 200 * Math.sin(o.turn + n('aim', 0)), o.y + 60, o.z + 200 * Math.cos(o.turn + n('aim', 0))));
    anvil.root.updateMatrixWorld();
    for (let i = 0; i < (ask.has('aim') ? 60 : 1); i++) anvil.update(ask.has('aim') ? 0.1 : 0);
    if (!high) missed = anvil.stand(ground, 1);
    flames.jets.update(anvil.power.jets, 1);
    flames.lift.update(anvil.power.lift, 1);
  }
  if (ray) {
    const lies = n('lay', 0) || only === 'anvil';
    ray.wings(ask.get('wings') ?? (lies ? 'rest' : 'flight'), 0);
    ray.lean = n('lean', 0);
    Object.assign(ray.power, n('lit', 1) && !lies ? { eye: 1, jets: n('jets', 0.8), embers: 1, sting: 0.5, lamps: 1 } : {});
    ray.now.phase = n('phase', 0) * 2 * Math.PI;
    ray.now.pace = 0;
    if (ask.has('strike')) { ray.now.strike = 0; for (let t = 0; t < n('strike', 0.8); t += 0.02) { ray.update(0.02); ray.now.phase = n('phase', 0) * 6.283; } } else for (let i = 0; i < 90; i++) { ray.update(1 / 30); ray.now.phase = n('phase', 0) * 6.283; }
    if (only === 'anvil') { const s = anvil.info.deck.spots[0]; anvil.root.updateMatrixWorld(); ray.root.position.copy(anvil.root.localToWorld(new Vector3(s[0], s[1] - ray.info.size.belly, s[2]))); ray.root.rotation.set(0, o.turn + 0.25, 0); } else if (lies) { ray.lie(ground, o.x, o.z, o.turn, ray.root); o.y = ray.root.position.y; } else { o.y = ground(o.x, o.z) + n('high', 9); ray.root.position.set(o.x, o.y, o.z); ray.root.rotation.set(-n('pitch', 0), o.turn, -n('roll', 0)); }
    ray.root.updateMatrixWorld();
    if (ray.now.spark) { ray.bones.sting.getWorldPosition(spark); hit.set(0, -2, 13).applyMatrix4(ray.root.matrixWorld); streaks.arc(spark, hit); light_(spark, 0x90b4ff, 45); }
    flames.ray.update(ray.power.jets, 1);
  }
  const a = o.turn + (n('a', 140) * Math.PI) / 180, u = (n('up', 12) * Math.PI) / 180;
  look.set(n('x', 0), n('y', only === 'ray' ? 0 : 25), n('z', 0)).applyEuler(mine.root.rotation).add(mine.root.position);
  camera.position.set(Math.sin(a) * Math.cos(u), Math.sin(u), Math.cos(a) * Math.cos(u)).multiplyScalar(n('away', only === 'ray' ? 14 : 110)).add(look);
  if (!ask.has('free')) camera.position.y = Math.max(camera.position.y, ground(camera.position.x, camera.position.z) + 0.6);
  camera.lookAt(look);
  camera.updateMatrixWorld();
  furrows.update(mid.set(o.x, o.y, o.z));
  desert.follow(mid, camera.position);
  shade(mid.set(o.x, o.y + (only === 'ray' ? 0 : 22), o.z), only === 'ray' ? 9 : 62);
  spray.update(0, camera, ground);
  streaks.update(0.001, camera);
  for (const m of [ray, anvil]) m?.see(ask.get('size') === 'far' ? 9999 : 0);
  renderer.compile(scene, camera);
  renderer.render(scene, camera);
  $('#wait').remove();
  document.querySelectorAll('#top, #said, .pad').forEach((e) => e.remove());
  window.shot = { missed, info: { ...renderer.info.render } };
  window.essai = { ray, anvil };
} else {
  take('ray');
  frame(0, idle, true);
  window.essai = { f, A, ray, anvil, frame, quick, heavy, desert, take, tips };
  await renderer.compileAsync(scene, camera);
  $('#step').textContent = 'Tout est prêt';
  $('#bar').remove();
  $('#go').hidden = false;
  $('#go').focus();
  await new Promise((r) => $('#go').addEventListener('click', r, { once: true }));
  voice.wake();
  $('#go').blur();
  $('#wait').style.opacity = 0;
  setTimeout(() => $('#wait').remove(), 600);
  let last = performance.now(), slow = 0, many = 0;
  renderer.setAnimationLoop((t) => {
    const dt = Math.min((t - last) / 1000, 0.05);
    last = t;
    frame(dt, hands());
    renderer.render(scene, camera);
    slow += dt;
    if (++many === 90) { const each = slow / many; if (each > 1 / 42 && ratio > 0.8) { ratio = Math.max(0.8, ratio * 0.85); size(); } slow = many = 0; }
  });
}
