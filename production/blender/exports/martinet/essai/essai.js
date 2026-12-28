/** Test page: wake the martinet, fly it over the dunes of the game, land it. ?shot=perched|wake|beat|glide|dive|brake draws one still picture, for checks without a graphics card. */
import { ACESFilmicToneMapping, MathUtils, PCFShadowMap, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Furrows } from '../../rides/furrows.js';
import { Desert } from '../../rides/essai/desert.js';
import { loadMartinet } from '../martinet.js';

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
const scene = new Scene(), camera = new PerspectiveCamera(48, 1, 0.1, 4000);
const size = () => { renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.fov = camera.aspect < 1 ? 62 : 48; camera.updateProjectionMatrix(); };
addEventListener('resize', size);
size();

let done = 0;
const step = (text) => { $('#step').textContent = text; $('#bar i').style.width = `${(100 * ++done) / 3}%`; }, here = (path) => new URL(path, import.meta.url).href;
const raw = await (await fetch(here('../../rides/essai/dunes.bin'))).arrayBuffer();
step('Le sable se pose');
await new Promise((r) => setTimeout(r, 30));
const desert = new Desert(raw), furrows = new Furrows(renderer, { size: 512, side: 32 });
desert.build(scene, renderer, furrows, { fine: light ? 0.6 : 1 });
step('Le martinet se pose');
const kind = await loadMartinet(here(`../martinet${light ? '_light' : ''}.glb`), new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)), ship = kind.spawn(), { root } = ship;
scene.add(root);
root.rotation.order = 'YXZ';
const cast = desert.sun.shadow.camera;                          // its span is that of six machines of the sand
if (cast.right < 14) { cast.left = cast.bottom = -14; cast.right = cast.top = 14; cast.updateProjectionMatrix(); desert.sun.shadow.mapSize.set(light ? 1024 : 2048, light ? 1024 : 2048); }

// ---- how it flies here: enough to see every movement; the game has its own flight
const f = { state: 'asleep', x: -76, z: 40, y: 0, turn: 2.45, v: 0, vy: 0, pitch: 0, roll: 0, time: 0, feet: 1, dive: false, jets: false, fires: 0 };
f.y = ship.height(desert.ground, f.x, f.z, f.turn);
const keys = new Set(), hold = { steer: 0, up: 0, down: 0 }, any = (...c) => (c.some((k) => keys.has(k)) ? 1 : 0);
const flying = () => f.state === 'beat' || f.state === 'glide';
const go = (state) => { f.state = state; f.time = 0; };
const acts = {
  wake() { if (f.state === 'asleep') { go('waking'); ship.wings('wake', 0.1); sound('turbine_start'); } },
  glide() { if (f.state === 'beat' && over() > 12) { go('glide'); ship.wings('glide', 0.7); f.v = Math.max(f.v, 26); sound('wing_open'); } else if (f.state === 'glide') { go('beat'); f.dive = f.jets = false; ship.wings('beat', 0.7); } },
  jets() { if (f.state === 'glide') f.jets = !f.jets; },
  land() { if (flying()) { go('landing'); f.dive = f.jets = false; ship.wings('brake', 0.9); ship.legs('reach', 1.0); sound('legs'); } },
};
const over = () => f.y - Math.max(...[0, 0.5, 1].map((t) => desert.ground(f.x + Math.sin(f.turn) * f.v * t, f.z + Math.cos(f.turn) * f.v * t)));      // it sees the dune that comes

function fly(dt, { steer, up, down }) {
  f.time += dt;
  const { info } = ship, high = over(), P = ship.power;
  let v = 0, vy = 0, turn = 0, pitch = 0, roll = 0;
  if (f.state === 'waking' && f.time > 3.4) { go('ready'); }
  if (f.state === 'ready' && up) { go('leaving'); ship.wings('beat', 0.55); sound('takeoff'); }
  if (f.state === 'leaving') { vy = f.time > 0.45 ? 7 : -0.5; v = f.time > 1 ? 9 : 0; pitch = 0.16; if (f.time > 1.1) ship.legs('tucked', 1.3); if (f.time > 2.6) go('beat'); }
  if (f.state === 'beat') { v = 22; vy = 7 * (up - down) + (high < 7 ? (7 - high) * 1.5 : 0); turn = 0.7 * steer; roll = 0.5 * steer; pitch = 0.05 * (up - down); }
  if (f.state === 'glide') {
    const nose = f.dive ? -0.75 : -0.12;
    if (down && !f.dive && high > 40) { f.dive = true; ship.wings('dive', 0.45); sound('dive'); }
    if (f.dive && (up || high < 34)) { f.dive = false; ship.wings('glide', 0.5); sound('wing_open'); }
    v = f.dive ? 92 : f.jets ? 62 : 36;
    pitch = f.dive ? nose : up ? 0.3 * (f.jets ? 1 : 0.3) : nose;
    vy = v * Math.sin(pitch) + (high < 10 ? (10 - high) * 2 : 0);
    turn = (f.dive ? 0.35 : 0.55) * steer;
    roll = (f.dive ? 0.5 : 0.95) * steer;
  }
  if (f.state === 'landing') {
    const top = ship.height(desert.ground, f.x, f.z, f.turn), left = f.y - top;
    v = f.v > 1 && f.time < 2.2 ? 0 : 0;
    vy = -clamp(left * 0.9, 0.5, 8);
    pitch = 0.18 * smoothstep(left, 0.5, 5);
    if (left < 7) ship.legs('stand', 0.7);
    if (left < 0.06) { go('ready'); f.y = top; f.v = f.vy = 0; ship.wings('wake', 0.8); ship.now.woken = 3.4; sound('talons'); }
  }
  const grounded = ['asleep', 'waking', 'ready'].includes(f.state);
  f.v = damp(f.v, v, f.state === 'landing' ? 1.7 : f.dive ? 0.9 : 1.2, dt);
  f.vy = grounded ? 0 : damp(f.vy, vy, 3, dt);
  f.steer = damp(f.steer ?? 0, turn, 2.6, dt);
  f.turn += f.steer * dt;
  f.pitch = damp(f.pitch, pitch, 2.6, dt);
  f.roll = damp(f.roll, roll, 2.6, dt);
  f.x += Math.sin(f.turn) * f.v * dt;
  f.z += Math.cos(f.turn) * f.v * dt;
  f.y += f.vy * dt;
  if (!grounded) f.y = Math.max(f.y, desert.ground(f.x, f.z) + (f.state === 'landing' || f.state === 'leaving' ? 2.6 : 4.6));
  if (grounded) f.y = damp(f.y, ship.height(desert.ground, f.x, f.z, f.turn), 4, dt);
  f.feet = damp(f.feet, grounded || (f.state === 'leaving' && f.time < 0.5) || (f.state === 'landing' && over() < info.size.stands + 0.5) ? 1 : 0, 9, dt);
  // its fires
  const awake = f.state !== 'asleep', t = f.time, flick = f.state === 'waking' && t < 0.62 ? ((t > 0.3 && t < 0.36) || (t > 0.44 && t < 0.5) ? 0.8 : 0) : 1;
  P.eye = awake ? flick : 0;
  P.jets = damp(P.jets, awake ? (f.jets ? 1.5 : f.dive ? 0.25 : f.state === 'glide' ? 0.3 : 0.55) : 0.02, 1.8, dt);
  P.embers = damp(P.embers, awake ? 1 : 0.12, 1.5, dt);
  P.fan = damp(P.fan, awake ? (f.jets ? 26 : 12) : 0, 0.9, dt);
  ship.lean = clamp(steer * (flying() ? 1 : 0), -1, 1);
  ship.pace = f.state === 'leaving' ? 1.1 : 1 + 0.25 * (up - down);
  const was = ship.now.phase;
  ship.update(dt);
  if (ship.weights.beat > 0.5 && ship.now.phase >= 0.08 && was < 0.08) sound('wing_beat', 0.55);
  root.position.set(f.x, f.y, f.z);
  root.rotation.set(-f.pitch, f.turn, -f.roll);
  if (f.feet > 0.01) f.missed = ship.plant(desert.ground, f.feet);
}

// ---- what is heard
let ear = null;
const NAMES = ['turbine_start', 'turbine_idle', 'turbine_flight', 'wing_beat', 'wing_open', 'takeoff', 'dive', 'legs', 'talons', 'guns'], loops = {};
async function hear() {
  if (ear) return;
  ear = new AudioContext();
  ear.buffers = {};
  await Promise.all(NAMES.map(async (n) => { ear.buffers[n] = await ear.decodeAudioData(await (await fetch(here(`./sons/${n}.mp3`))).arrayBuffer()); }));
  for (const n of ['turbine_idle', 'turbine_flight']) { const s = ear.createBufferSource(), g = ear.createGain(); s.buffer = ear.buffers[n]; s.loop = true; g.gain.value = 0; s.connect(g).connect(ear.destination); s.start(); loops[n] = g; }
}
function sound(name, loud = 0.8) { if (!ear?.buffers[name]) return; const s = ear.createBufferSource(), g = ear.createGain(); s.buffer = ear.buffers[name]; g.gain.value = loud; s.connect(g).connect(ear.destination); s.start(); }
const hum = () => { if (!loops.turbine_idle) return; const on = f.state !== 'asleep' ? clamp(ship.power.jets * 2, 0, 1) : 0, fast = f.state === 'glide' && f.jets ? 1 : 0; loops.turbine_idle.gain.value = 0.35 * on * (1 - fast); loops.turbine_flight.gain.value = 0.5 * fast * on; };

// ---- the hands
const DO = { KeyE: 'wake', ShiftLeft: 'glide', ShiftRight: 'glide', KeyJ: 'jets', KeyC: 'land' };
let view = 0;
const shoot = () => { if (f.state !== 'asleep') sound('guns', 0.6); };
addEventListener('keydown', (e) => { if (e.repeat) return; keys.add(e.code); if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault(); if (DO[e.code]) acts[DO[e.code]](); if (e.key.toLowerCase() === 'v') view = (view + 1) % 4; if (e.code === 'KeyF') shoot(); });
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
renderer.domElement.addEventListener('pointerdown', () => { if (!touch) shoot(); });
document.querySelectorAll('[data-do]').forEach((b) => b.addEventListener('click', () => { acts[b.dataset.do](); b.blur(); }));
$('#view').addEventListener('click', (e) => { view = (view + 1) % 4; e.target.blur(); });
for (const n of ['up', 'down']) { const b = $(`#${n}`), set = (v) => (e) => { e.preventDefault(); hold[n] = v; b.classList.toggle('on', !!v); }; b.addEventListener('pointerdown', set(1)); for (const e of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(e, set(0)); }
const pad = $('#steer'), knob = $('#steer i'), lean = (e) => { const r = pad.getBoundingClientRect(), k = clamp((e.clientX - r.left - r.width / 2) / (r.width / 2 - 24), -1, 1); hold.steer = -k; knob.style.transform = `translateX(${k * 50}px)`; };
pad.addEventListener('pointerdown', (e) => { pad.setPointerCapture(e.pointerId); lean(e); });
pad.addEventListener('pointermove', (e) => { if (pad.hasPointerCapture(e.pointerId)) lean(e); });
for (const n of ['pointerup', 'pointercancel']) pad.addEventListener(n, () => { hold.steer = 0; knob.style.transform = ''; });
const hands = () => ({ steer: clamp(any('ArrowLeft', 'KeyA') - any('ArrowRight', 'KeyD') + hold.steer, -1, 1), up: Math.max(any('Space', 'ArrowUp', 'KeyW'), hold.up), down: Math.max(any('ArrowDown', 'KeyS', 'ControlLeft'), hold.down) });

// ---- the eye: behind, beside, before, from the sand
const VIEWS = [[Math.PI, 0.20, 21], [2.2, 0.12, 17], [0.55, 0.05, 14], [1.2, -0.10, 16]], eye = { a: 0, up: 0, away: 24, at: new Vector3() }, look = new Vector3();
function watch(dt, first) {
  const [a, up, away] = VIEWS[view], k = first ? 1 : 1 - Math.exp(-dt * 3);
  eye.a += (((f.turn + a - eye.a + Math.PI * 5) % (Math.PI * 2)) - Math.PI) * k;
  eye.up += (up - 0.35 * f.pitch - eye.up) * k;
  eye.away += (away * (1 + 0.004 * f.v) - eye.away) * k;
  look.set(f.x, f.y - 0.3, f.z);
  camera.position.set(Math.sin(eye.a) * Math.cos(eye.up), Math.sin(eye.up), Math.cos(eye.a) * Math.cos(eye.up)).multiplyScalar(eye.away).add(look);
  camera.position.y = Math.max(camera.position.y, desert.ground(camera.position.x, camera.position.z) + 0.8);
  camera.lookAt(look);
}
const away = new Vector3();
function frame(dt, how, first) {
  fly(dt, how);
  watch(dt, first);
  camera.updateMatrixWorld();
  furrows.update(away.set(f.x, f.y, f.z));
  desert.follow(root.position, camera.position);
  ship.see(camera.position.distanceTo(root.position));
  hum();
  $('#speed span').textContent = Math.round(f.v * 3.6);
}

if (still) {
  // ?shot=beat&phase=.25&legs=tucked&a=140&up=12&away=20&high=8&lit=1&size=far : one pose, seen from there (degrees round from its nose towards its left)
  const n = (k, d) => +(ask.get(k) ?? d), pose = ask.get('shot'), stands = pose === 'perched' || pose === 'wake';
  f.y = stands ? f.y : desert.ground(f.x, f.z) + n('high', 9);
  ship.wings(pose, 0);
  ship.legs(ask.get('legs') ?? (stands ? 'stand' : 'tucked'), 0);
  Object.assign(ship.power, n('lit', 1) ? { eye: 1, jets: 1, embers: 1 } : { eye: 0, jets: 0.02, embers: 0.1 });
  ship.update(1);
  ship.now.phase = n('phase', 0);
  ship.now.woken = n('woken', 3.4);
  ship.update(0);
  root.position.set(f.x, f.y, f.z);
  root.rotation.set(-n('pitch', 0), f.turn, -n('roll', 0));
  const missed = stands ? ship.plant(desert.ground, 1) : [];
  const a = f.turn + (n('a', 140) * Math.PI) / 180, u = (n('up', 12) * Math.PI) / 180;
  look.set(n('x', 0), n('y', -0.3), n('z', 0)).applyEuler(root.rotation).add(root.position);
  camera.position.set(Math.sin(a) * Math.cos(u), Math.sin(u), Math.cos(a) * Math.cos(u)).multiplyScalar(n('away', 20)).add(look);
  if (stands) camera.position.y = Math.max(camera.position.y, desert.ground(camera.position.x, camera.position.z) + 0.5);
  camera.lookAt(look);
  camera.updateMatrixWorld();
  furrows.update(away.set(f.x, f.y, f.z));
  desert.follow(root.position, camera.position);
  desert.sun.userData.open = 1;
  ship.see(ask.get('size') === 'far' ? 999 : 0);
  renderer.compile(scene, camera);
  renderer.render(scene, camera);
  $('#wait').remove();
  document.querySelectorAll('#top, #said').forEach((e) => e.remove());
  window.shot = { missed, info: { ...renderer.info.render } };
} else {
  frame(0, { steer: 0, up: 0, down: 0 }, true);
  window.essai = { f, ship, frame, acts, desert, hands };
  await renderer.compileAsync(scene, camera);
  $('#step').textContent = 'Tout est prêt';
  $('#bar').remove();
  $('#go').hidden = false;
  $('#go').focus();
  await new Promise((r) => $('#go').addEventListener('click', r, { once: true }));
  hear();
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
