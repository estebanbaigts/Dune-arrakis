/** Test page: drive the Lame and the Rafale over the dunes of the game. ?shot=... draws one still picture, for checks without a graphics card. */
import { ACESFilmicToneMapping, MathUtils, PCFShadowMap, PerspectiveCamera, Scene, Vector3, WebGLRenderer, Color } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { loadNomad } from '../../nomads/nomads.js';
import { Furrows } from '../furrows.js';
import { Guns } from '../guns.js';
import { loadRide } from '../rides.js';
import { Spray } from '../spray.js';
import { Desert, SUN } from './desert.js';
import { Voice } from './voice.js';

const ask = new URLSearchParams(location.search), $ = (q) => document.querySelector(q), { damp, clamp } = MathUtils;
const touch = matchMedia('(pointer: coarse)').matches, phone = touch && Math.min(innerWidth, innerHeight) < 820, light = ask.has('light') || phone;
document.body.classList.toggle('touch', touch);
const START = { x: -76, z: 40, turn: 2.45 };

const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: ask.has('shot') });
renderer.toneMapping = ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;
let ratio = Math.min(devicePixelRatio, phone ? 1.5 : 1.75);
document.body.prepend(renderer.domElement);
const scene = new Scene(), camera = new PerspectiveCamera(48, 1, 0.08, 4000);
const size = () => { renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.fov = camera.aspect < 1 ? 62 : 48; camera.updateProjectionMatrix(); };
addEventListener('resize', size);
size();

// ---- what it needs
let done = 0;
const step = (text) => { $('#step').textContent = text; $('#bar i').style.width = `${(100 * ++done) / 6}%`; };
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), tail = light ? '_light' : '';
const here = (path) => new URL(path, import.meta.url).href;
const raw = await (await fetch(here('./dunes.bin'))).arrayBuffer();
step('Le sable se pose');
await new Promise((r) => setTimeout(r, 30));
const desert = new Desert(raw), furrows = new Furrows(renderer, { size: light ? 1024 : 2048, side: light ? 32 : 48 }), spray = new Spray({ much: light ? 0.5 : 1 });
desert.build(scene, renderer, furrows, { fine: light ? 0.6 : 1 });
scene.add(spray.object);
const rides = {}, riders = {}, guns = {}, who = { lame: 'fremen_sentinel', rafale: 'fremen_bearer' };
for (const [name, said] of [['lame', 'La Lame sort du hangar'], ['rafale', 'La Rafale sort du hangar']]) {
  step(said);
  const [model, nomad] = await Promise.all([loadRide(here(`../${name}${tail}.glb`), loader), loadNomad(here(`../../nomads/${who[name]}${tail}.glb`), loader)]);
  rides[name] = model.spawn(desert.ground);
  riders[name] = nomad.spawn({ dye: name === 'lame' ? [0.92, 0.80, 0.66] : [1, 1, 1] });
  guns[name] = new Guns(rides[name], { spray, furrows });
  guns[name].onStart = () => voice.fire(name);
  guns[name].onEnd = (echo) => voice.cease(name, echo);
  scene.add(rides[name].root, guns[name].object);
}
step('Les nomades se mettent en selle');
const voice = new Voice();
let mine = null, view = 0;
const sway = { yaw: 0, up: 0, away: 6, look: new Vector3(), at: new Vector3(), fresh: true };

function take(name, where = null) {
  const old = mine && rides[mine], from = where ?? (old ? { x: old.x, z: old.z, turn: old.now.turn } : START);
  for (const [n, r] of Object.entries(rides)) r.root.visible = guns[n].object.visible = n === name;
  mine = name;
  furrows.forget(rides[name]);
  rides[name].put(from.x, from.z, from.turn);
  sway.fresh = true;
  voice.take(name);
  document.querySelectorAll('[data-ride]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.ride === name));
}
document.querySelectorAll('[data-ride]').forEach((b) => b.addEventListener('click', () => { take(b.dataset.ride); b.blur(); }));
$('#view').addEventListener('click', (e) => { view = (view + 1) % 4; sway.fresh = true; e.target.blur(); });
$('#back').addEventListener('click', (e) => { take(mine, START); e.target.blur(); });

// ---- the hands of who drives
const keys = new Set(), hold = { gas: 0, brake: 0, steer: 0, fire: 0 };
addEventListener('keydown', (e) => {
  voice.wake();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  if (e.key === 'v' || e.key === 'V') { view = (view + 1) % 4; sway.fresh = true; }
  if (e.key === 'r' || e.key === 'R') take(mine, START);
  if (e.code === 'Digit1') take('lame');
  if (e.code === 'Digit2') take('rafale');
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); hold.fire = 0; });
addEventListener('pointerdown', () => voice.wake());
if (!touch) { renderer.domElement.addEventListener('pointerdown', () => { hold.fire = 1; }); addEventListener('pointerup', () => { hold.fire = 0; }); }
for (const n of ['gas', 'brake', 'fire']) {
  const b = $(`#${n}`), set = (v) => (e) => { e.preventDefault(); hold[n] = v; b.classList.toggle('on', !!v); };
  b.addEventListener('pointerdown', set(1));
  for (const e of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(e, set(0));
}
const pad = $('#steer'), knob = $('#steer i'), lean = (e) => { const r = pad.getBoundingClientRect(), k = clamp((e.clientX - r.left - r.width / 2) / (r.width / 2 - 24), -1, 1); hold.steer = -k; knob.style.transform = `translateX(${k * 50}px)`; };
pad.addEventListener('pointerdown', (e) => { pad.setPointerCapture(e.pointerId); lean(e); });
pad.addEventListener('pointermove', (e) => { if (pad.hasPointerCapture(e.pointerId)) lean(e); });
for (const n of ['pointerup', 'pointercancel']) pad.addEventListener(n, () => { hold.steer = 0; knob.style.transform = ''; });
const any = (...c) => (c.some((k) => keys.has(k)) ? 1 : 0);
const hands = () => ({ gas: Math.max(any('ArrowUp', 'KeyW'), hold.gas), brake: Math.max(any('ArrowDown', 'KeyS', 'Space'), hold.brake), steer: clamp(any('ArrowLeft', 'KeyA') - any('ArrowRight', 'KeyD') + hold.steer, -1, 1), fire: !!Math.max(any('KeyF', 'Enter'), hold.fire) });

// ---- the eye
const W = new Vector3(), U = new Vector3(), VIEWS = [{ away: 6.4, up: 1.9, turn: 0 }, { away: 4.6, up: 0.75, turn: 0.5 }, { away: 5.6, up: 1.0, turn: 1.6 }, null];
function watch(r, dt) {
  const { now } = r, v = VIEWS[view], fast = clamp(now.v / 34, 0, 1);
  W.set(r.x, r.y + 0.95, r.z);
  if (!v) {                                                    // by its own eyes
    camera.position.set(0, r.info.leans ? 1.66 : 1.72, 0.1).applyQuaternion(r.root.quaternion).add(r.root.position);
    U.set(Math.sin(now.turn) * 14, -1.6 + 14 * Math.tan(now.pitch * 0.6), Math.cos(now.turn) * 14).add(camera.position);
    camera.up.set(0, 1, 0).applyAxisAngle(W.set(Math.sin(now.turn), 0, Math.cos(now.turn)), now.roll * 0.45);
    camera.lookAt(U);
    return;
  }
  const yaw = now.turn + v.turn, k = sway.fresh ? 1 : 1 - Math.exp(-dt * 4.2);
  sway.yaw += (((yaw - sway.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * k;
  sway.away += (v.away * (1 + 0.22 * fast) - sway.away) * (sway.fresh ? 1 : 1 - Math.exp(-dt * 2));
  if (sway.fresh) sway.at.copy(W); else { sway.at.x = W.x; sway.at.z = W.z; sway.at.y = damp(sway.at.y, W.y, 7, dt); }
  sway.fresh = false;
  camera.position.set(sway.at.x - Math.sin(sway.yaw) * sway.away, sway.at.y + v.up, sway.at.z - Math.cos(sway.yaw) * sway.away);
  camera.position.y = Math.max(camera.position.y, desert.ground(camera.position.x, camera.position.z) + 0.45);
  const shake = 0.007 * guns[mine].kick + 0.012 * fast + 0.05 * Math.min(now.landed / 6, 1);
  camera.position.y += shake * Math.sin(now.time * 47);
  camera.up.set(0, 1, 0).applyAxisAngle(U.set(Math.sin(now.turn), 0, Math.cos(now.turn)), now.roll * 0.10);
  camera.lookAt(U.set(sway.at.x + Math.sin(now.turn) * 1.6, sway.at.y + 0.15, sway.at.z + Math.cos(now.turn) * 1.6));
}

const away = new Vector3(), sight = new Vector3(), dot = $('#dot');
/** Where the next round would strike, drawn on the picture; it reddens with the barrels. */
function aimed(g) {
  g.sight(sight).project(camera);
  dot.style.transform = `translate(${((sight.x + 1) / 2) * innerWidth}px, ${((1 - sight.y) / 2) * innerHeight}px)`;
  dot.style.opacity = sight.z < 1 ? 1 : 0;
  dot.classList.toggle('hot', g.hot);
}

function frame(dt, how) {
  const r = rides[mine], someone = riders[mine];
  r.update(dt, how);
  const g = guns[mine];
  someone.update(dt, { does: 'ride' });
  frame.missed = r.seat(someone);
  g.update(dt, camera, { fire: how.fire, aim: how.aim, heard: how.heard ?? dt });
  furrows.press(r);
  spray.throw(r, dt);
  watch(r, dt);
  camera.updateMatrixWorld();
  aimed(g);
  furrows.update(away.set(r.x, r.y, r.z));
  desert.follow(r.root.position, camera.position);
  const open = desert.open(r.x, r.z);
  desert.sun.userData.open = damp(desert.sun.userData.open ?? open, open, 5, dt);
  spray.light(LIT.clone().multiplyScalar(0.35 + 0.65 * open), SHADE);
  spray.update(dt, camera, desert.ground);
  spray.see(camera, SUN, renderer.domElement.height);
  const far = camera.position.distanceTo(r.root.position);
  r.see(far);
  someone.see(far * 0.8);
  const own = view === 3 && !ask.has('eye');                   // through their own eyes: no head, no cloak
  for (const part of someone.parts) part[2].visible &&= !own;
  (someone.figure.getObjectByName('neck')).scale.setScalar(own ? 1e-4 : 1);
  voice.hear(r, dt);
  $('#speed span').textContent = Math.round(Math.abs(r.now.v) * 3.6);
}
const LIT = new Color(1.0, 0.64, 0.36), SHADE = new Color(0.50, 0.31, 0.20);

take(ask.get('ride') ?? 'lame');
if (ask.has('shot')) {
  // ?shot=seconds&gas=1&steer=.3&view=0 : the ride as it is after that long
  view = +(ask.get('view') ?? 0);
  const n = Math.round(+ask.get('shot') * 60), turn = +(ask.get('steer') ?? 0), late = +(ask.get('late') ?? 0) * 60;
  const said = [];
  for (let i = 0; i < n; i++) {
    frame(1 / 60, { gas: +(ask.get('gas') ?? 1), steer: i > late ? turn : 0, brake: +(ask.get('brake') ?? 0), fire: ask.has('fire') && i >= +ask.get('fire') * 60 && i < +(ask.get('cease') ?? 1e6) * 60, aim: ask.has('aim') ? rides[mine].root.localToWorld(new Vector3(...ask.get('aim').split(',').map(Number))) : null });
    if (i % 30 === 29) { const { v, pitch, roll, flying, hips } = rides[mine].now; said.push([(i + 1) / 60, v, pitch, roll, flying, hips].map((x) => +x.toFixed(2))); }
  }
  if (ask.has('eye')) {                                        // &eye=left,up,ahead&look=left,up,ahead (&far: from where it aims): from there, metres from the machine
    const r = rides[mine], from = ask.has('far') && guns[mine].sight(), put = (q, v) => { v.fromArray(ask.get(q).split(',').map(Number)); return from ? v.applyAxisAngle(U.set(0, 1, 0), r.now.turn).add(from) : r.root.localToWorld(v); };
    put('eye', camera.position); camera.up.set(0, 1, 0); camera.lookAt(put('look', new Vector3())); camera.updateMatrixWorld();
  }
  renderer.compile(scene, camera);
  renderer.render(scene, camera);
  $('#wait').remove();
  if (ask.has('bare')) for (const q of ['#top', '#said', '#dot']) $(q).remove();
  window.shot = { heat: guns[mine].heat, hot: guns[mine].hot, said: said.slice(-2), missed: frame.missed.map((x) => +x.toFixed(4)), info: { ...renderer.info.render } };
} else {
  await renderer.compileAsync(scene, camera);
  // a touch gives the page its sound and its keys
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
    const heard = Math.min((t - last) / 1000, 0.4), dt = Math.min(heard, 0.05);
    last = t;
    frame(dt, { ...hands(), heard });
    renderer.render(scene, camera);
    // a machine that cannot follow gets fewer points, not fewer pictures
    slow += dt;
    if (++many === 90) { const each = slow / many; if (each > 1 / 42 && ratio > 0.8) { ratio = Math.max(0.8, ratio * 0.85); size(); } slow = many = 0; }
  });
}
