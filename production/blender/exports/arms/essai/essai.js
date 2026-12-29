/** Test page: the three arms in the hands of a nomad, on the dunes of the game. ?shot=... draws one still picture, for checks without a graphics card. */
import { ACESFilmicToneMapping, AdditiveBlending, Color, CylinderGeometry, Euler, IcosahedronGeometry, MathUtils, Matrix4, Mesh, MeshBasicMaterial, PCFShadowMap, PerspectiveCamera, PointLight, Quaternion, Scene, Vector3, WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { loadNomad } from '../../nomads/nomads.js';
import { Desert } from '../../rides/essai/desert.js';
import { Furrows } from '../../rides/furrows.js';
import { loadArm } from '../arms.js';
import { Holder } from './hold.js';
import { Bearing } from './jeu/Bearing.js';
import { KINDS, RULES } from './jeu/kinds.js';
import { along, CYCLE, LOADING } from './jeu/Loading.js';
import { Voice } from './voice.js';

const ask = new URLSearchParams(location.search), $ = (q) => document.querySelector(q), { clamp, smoothstep, lerp } = MathUtils;
const touch = matchMedia('(pointer: coarse)').matches, phone = touch && Math.min(innerWidth, innerHeight) < 820, light = ask.has('light') || phone, still = ask.has('shot');
document.body.classList.toggle('touch', touch);

const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: still });
renderer.toneMapping = ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;
let ratio = Math.min(devicePixelRatio, phone ? 1.5 : 1.75);
document.body.prepend(renderer.domElement);
const scene = new Scene(), camera = new PerspectiveCamera(62, 1, 0.03, 4000);
const size = () => { renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
addEventListener('resize', size);
size();

// ---- what it needs
let done = 0;
const step = (text) => { $('#step').textContent = text; $('#bar i').style.width = `${(100 * ++done) / 4}%`; };
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), tail = light ? '_light' : '', here = (path) => new URL(path, import.meta.url).href;
const raw = await (await fetch(here('../../rides/essai/dunes.bin'))).arrayBuffer();
step('Le sable se pose');
await new Promise((r) => setTimeout(r, 30));
const desert = new Desert(raw), furrows = new Furrows(renderer, { size: 256, side: 32 });
desert.build(scene, renderer, furrows, { fine: light ? 0.6 : 1 });
Object.assign(desert.sun.shadow.camera, { left: -1.6, right: 1.6, top: 1.6, bottom: -1.6 });
desert.sun.shadow.normalBias = 0.004;
step('On sort les armes');
const arms = Object.fromEntries(await Promise.all(KINDS.map(async (k) => [k, (await loadArm(here(`../${k}${tail}.glb`), loader)).spawn()])));
step('Un nomade les prend');
const someone = (await loadNomad(here(`../../nomads/${ask.get('who') ?? 'fremen_sentinel'}${tail}.glb`), loader)).spawn({ dye: [0.92, 0.8, 0.66] }), holder = new Holder(someone), bearing = new Bearing();
scene.add(someone.root, ...Object.values(arms).map((a) => a.root));

// ---- what leaves the muzzle
const flame = new Mesh(new IcosahedronGeometry(0.05, 1), new MeshBasicMaterial({ color: new Color(1.5, 0.42, 0.07), transparent: true, blending: AdditiveBlending, depthWrite: false }));
const glow = new PointLight(new Color(1, 0.5, 0.2), 0, 6), bolts = [];
scene.add(flame, glow);
const rod = new CylinderGeometry(0.012, 0.012, 1, 6).rotateX(Math.PI / 2), fire = new MeshBasicMaterial({ color: new Color(8, 2.6, 0.6), transparent: true, blending: AdditiveBlending, depthWrite: false });

// ---- whoever holds them
const STAND = { x: -76, z: 40 }, look = { turn: 2.45, pitch: 0 }, voice = new Voice();
const rounds = Object.fromEntries(KINDS.map((k) => [k, RULES[k].holds])), pressed = { fire: false, aim: false };
const c = { kind: 'breaker', out: 0, aim: 0, low: 0, loading: null, since: 99, shots: 0, charge: 1 };
let next = null, held = false, left = 0, wait = 0, heat = 0, around = false, was = 0, jumps = 0, heard = 0;
const SOUNDS = ['draw', 'away', 'empty', 'cloth', 'free', 'slide', 'home', 'back', 'snap', 'wakes', 'whirl', 'latch', 'rack', ...KINDS.map((k) => `shot_${k}`)];

const take = (kind) => { if (kind !== c.kind || next) { next = kind; voice.play('away'); } };
const load = () => { if (c.loading === null && c.out === 1 && rounds[c.kind] < RULES[c.kind].holds) { c.loading = was = 0; left = 0; } };
const eye = new Vector3(), gaze = new Quaternion(), e = new Euler(0, 0, 0, 'YXZ'), v = new Vector3(), w = new Vector3(), M = new Matrix4(), UP = new Vector3(0, 1, 0);

function frame(dt) {
  const rules = RULES[c.kind];
  // ---- drawn, put away for another
  c.out = clamp(c.out + (dt / rules.draws) * (next ? -1.6 : 1), 0, 1);
  if (next && c.out === 0) {
    c.kind = next, next = null, c.loading = null, c.since = 99, heat = 0, left = 0, c.shots = 0;
    voice.play('draw');
    document.querySelectorAll('[data-arm]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.arm === c.kind));
  }
  const mine = arms[c.kind], score = LOADING[c.kind];
  c.aim = clamp(c.aim + (dt / rules.raises) * (pressed.aim && c.loading === null && c.out === 1 ? 1 : -1), 0, 1);
  // ---- loaded
  if (c.loading !== null) {
    c.loading += dt / rules.loads;
    for (const [when, what] of score.heard) if (was < when && c.loading >= when) voice.play(what);
    was = c.loading;
    if (c.loading > score.store.home) rounds[c.kind] = rules.holds;
    if (c.loading >= 1) c.loading = null;
  }
  // ---- shot
  c.since += dt;
  wait -= dt;
  heat *= Math.exp(-0.45 * dt);
  const free = c.out === 1 && c.loading === null && !next;
  if (pressed.fire && !held && free && !rounds[c.kind]) load();
  if (pressed.fire && (!held || !rules.once) && free && !left && wait <= 0 && rounds[c.kind]) left = Math.min(rules.burst, rounds[c.kind]);
  held = pressed.fire;
  if (left && wait <= 0 && free) {
    rounds[c.kind]--, left--, c.shots++, c.since = 0;
    wait = left ? 1 / rules.rate : Math.max(rules.rests, 1 / rules.rate);
    heat = Math.min(heat + rules.heats, 1);
    voice.play(`shot_${c.kind}`);
    if (c.kind === 'needle') for (const [at, what] of [[0.27, 'latch'], [0.42, 'rack'], [0.7, 'wakes'], [0.8, 'home']]) voice.play(what, at * rules.rests);
    jumps += rules.kick.up;
    const b = new Mesh(rod, fire);
    b.scale.z = rules.bolt.long * 0.4;
    b.userData = { fast: rules.fast * 0.5, far: 0, way: new Vector3(0, 0, -1).applyQuaternion(gaze) };
    b.position.copy(mine.muzzle(v)), b.lookAt(w.copy(b.position).add(b.userData.way));
    bolts.push(b), scene.add(b);
  }
  if (!rounds[c.kind] && c.since > Math.max(rules.rests, 0.35) && c.loading === null && !still) load();
  c.charge = rounds[c.kind] / rules.holds;
  for (let i = bolts.length; i--;) {
    const b = bolts[i], { way, fast } = b.userData;
    b.position.addScaledVector(way, fast * dt);
    if ((b.userData.far += fast * dt) > 500 || b.position.y < desert.ground(b.position.x, b.position.z)) { scene.remove(b); bolts.splice(i, 1); }
  }

  // ---- the eye, the arm, the hands
  const goes = jumps * (1 - Math.exp(-dt * 40));
  look.pitch = clamp(look.pitch + goes, -1.2, 1.2), jumps -= goes;
  const y = desert.ground(STAND.x, STAND.z);
  eye.set(STAND.x, y + 1.62, STAND.z);
  gaze.setFromEuler(e.set(look.pitch, look.turn + Math.PI, 0));
  bearing.step(dt, c, eye, gaze, 0, 0, !around, still);
  for (const a of Object.values(arms)) a.root.visible = a === mine && c.out > 0;
  const cycles = c.kind === 'needle' && c.loading === null && c.since < RULES.needle.rests ? c.since / RULES.needle.rests : null, t = c.loading;
  mine.put(bearing.matrix);
  mine.see(light ? 99 : 0);
  mine.move(dt, { since: c.since, shots: c.shots, charge: c.charge, heat, pressed: pressed.fire, loading: t, store: bearing.store, gone: bearing.gone,
    bolt: t !== null ? along(score.bolt, t) : cycles !== null ? along(CYCLE.bolt, cycles) : 0, lid: t !== null ? along(score.lid, t) : 0, spin: t !== null ? along(score.spin, t) : 0 });
  someone.root.position.set(STAND.x, y, STAND.z);
  holder.undo();
  someone.update(dt, {});
  someone.see(light ? 12 : 0);
  heard = holder.step(eye, look.turn, look.pitch, bearing, !around);
  const burst = c.since < 0.045;
  flame.visible = burst;
  mine.muzzle(flame.position);
  flame.quaternion.copy(gaze);
  flame.scale.set(0.45, 0.45, 1 + 5 * rules.bolt.flame);
  glow.position.copy(flame.position);
  glow.intensity = burst ? 1.6 : 0;
  const zoom = lerp(1, rules.zoom, smoothstep(c.aim, 0, 1));
  someone.root.visible = !ask.has('alone');
  if (around) $('#glass').hidden = true;
  if (ask.has('alone')) {                                     // by itself, to be laid beside the same view of Blender: from, up (degrees), away, fov
    const a = MathUtils.degToRad(+(ask.get('from') ?? 60)), up = MathUtils.degToRad(+(ask.get('up') ?? 15)), far = +(ask.get('away') ?? 2);
    mine.put(M.makeRotationY(look.turn).setPosition(STAND.x, y + 1.6, STAND.z));
    v.set(0, 0.06, +(ask.get('mid') ?? 0.1)).applyMatrix4(M);
    camera.position.set(Math.sin(a) * Math.cos(up), Math.sin(up), Math.cos(a) * Math.cos(up)).multiplyScalar(far).applyAxisAngle(UP, look.turn).add(v);
    camera.lookAt(v);
    camera.fov = +(ask.get('fov') ?? 25);
  } else if (around) {
    const a = look.turn + (+(ask.get('from') ?? 1.2)), far = +(ask.get('away') ?? 1.9);
    v.setFromMatrixPosition(bearing.matrix);
    camera.position.set(v.x + Math.sin(a) * far, v.y + 0.25 + 0.6 * look.pitch, v.z + Math.cos(a) * far);
    camera.position.y = Math.max(camera.position.y, desert.ground(camera.position.x, camera.position.z) + 0.3);
    camera.lookAt(v);
    camera.fov = 40;
  } else {
    // through the glass of the needle one sees neither it nor oneself, as in the game
    const glass = rules.glass && c.aim > 0.9;
    $('#glass').hidden = !glass;
    someone.root.visible = !glass;
    if (glass) mine.root.visible = false;
    camera.position.copy(eye), camera.quaternion.copy(gaze);
    camera.fov = MathUtils.radToDeg(2 * Math.atan(Math.tan(MathUtils.degToRad(31)) / zoom));
  }
  camera.updateProjectionMatrix(), camera.updateMatrixWorld();
  furrows.update(eye);
  desert.follow(eye, camera.position);
  $('#speed span').textContent = rounds[c.kind];
  $('#dot').hidden = around || c.aim > 0.5;
}

if (still) {
  // ?shot=seconds&arm=needle&fire=seconds from which&loading=0.3&aim=1&charge=0.4&around&from=1.2&away=2&pitch=0 : what one sees then
  c.kind = ask.get('arm') ?? 'breaker';
  around = ask.has('around');
  look.pitch = +(ask.get('pitch') ?? 0), look.turn += +(ask.get('turn') ?? 0);
  if (ask.has('charge')) rounds[c.kind] = Math.round(ask.get('charge') * RULES[c.kind].holds);
  pressed.aim = ask.has('aim');
  const n = Math.round(+ask.get('shot') * 60), from = ask.has('fire') ? +ask.get('fire') * 60 : 1e9, at = ask.has('loading') ? +ask.get('loading') : null;
  let worst = [0, 0];
  for (let i = 0; i < n; i++) { pressed.fire = i >= from; frame(1 / 60); if (c.out === 1) worst = worst.map((x, k) => Math.max(x, heard[k])); }
  pressed.fire = false;
  if (at !== null) { rounds[c.kind] = 0; load(); while (c.loading !== null && c.loading < at) { frame(1 / 60); worst = worst.map((x, k) => Math.max(x, heard[k])); } }
  renderer.render(scene, camera);
  renderer.render(scene, camera);
  $('#wait').remove();
  if (ask.has('bare')) for (const q of ['#top', '#said', '#dot']) $(q).remove();
  window.shot = { worst: worst.map((x) => +x.toFixed(4)), aim: c.aim, loading: c.loading, info: { ...renderer.info.render } };
} else {
  // ---- mouse, keys, thumbs
  document.querySelectorAll('[data-arm]').forEach((b) => b.addEventListener('click', () => { take(b.dataset.arm); b.blur(); }));
  const turnAround = () => { around = !around; $('#view').textContent = around ? 'Par ses yeux' : 'Tourner autour'; };
  $('#view').addEventListener('click', (ev) => { turnAround(); ev.target.blur(); });
  addEventListener('keydown', (ev) => {
    const n = ['Digit1', 'Digit2', 'Digit3'].indexOf(ev.code);
    if (n >= 0) take(KINDS[n]);
    if (ev.key === 'r' || ev.key === 'R') load();
    if ((ev.key === 'v' || ev.key === 'V') && !ev.repeat) turnAround();
  });
  const stage = renderer.domElement, turn = (dx, dy, k) => { const z = RULES[c.kind].zoom ** c.aim; look.turn -= (dx * k) / z; look.pitch = clamp(look.pitch - (dy * k) / z, -1.2, 1.2); };
  let finger = null;
  stage.addEventListener('contextmenu', (ev) => ev.preventDefault());
  stage.addEventListener('pointerdown', (ev) => {
    if (ev.pointerType === 'mouse') { if (document.pointerLockElement !== stage) stage.requestPointerLock?.()?.catch?.(() => {}); pressed[ev.button === 2 ? 'aim' : 'fire'] = true; }
    else finger = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
  });
  addEventListener('mouseup', (ev) => { pressed[ev.button === 2 ? 'aim' : 'fire'] = false; });
  addEventListener('blur', () => { pressed.aim = pressed.fire = false; });
  addEventListener('pointermove', (ev) => {
    if (ev.pointerType === 'mouse') { if (document.pointerLockElement === stage || ev.buttons) turn(ev.movementX, ev.movementY, 0.0022); }
    else if (finger?.id === ev.pointerId) { turn(ev.clientX - finger.x, ev.clientY - finger.y, 0.005); finger.x = ev.clientX; finger.y = ev.clientY; }
  });
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, (ev) => { if (finger?.id === ev.pointerId) finger = null; });
  $('#load').addEventListener('click', load);
  $('#aim').addEventListener('click', () => { pressed.aim = !pressed.aim; $('#aim').classList.toggle('on', pressed.aim); });
  $('#fire').addEventListener('pointerdown', (ev) => { ev.preventDefault(); pressed.fire = true; });
  for (const n of ['pointerup', 'pointercancel', 'pointerleave']) $('#fire').addEventListener(n, () => { pressed.fire = false; });

  frame(1 / 60);
  await renderer.compileAsync(scene, camera);
  $('#step').textContent = 'Tout est prêt';
  $('#bar').remove();
  $('#go').hidden = false;
  $('#go').focus();
  await new Promise((r) => $('#go').addEventListener('click', r, { once: true }));
  voice.wake(SOUNDS).then(() => voice.play('draw'));
  $('#go').blur();
  c.out = 0;
  $('#wait').style.opacity = 0;
  setTimeout(() => $('#wait').remove(), 600);
  let last = performance.now(), slow = 0, many = 0;
  renderer.setAnimationLoop((t) => {
    const dt = Math.min((t - last) / 1000, 0.05);
    last = t;
    frame(dt);
    renderer.render(scene, camera);
    // a machine that cannot follow gets fewer points, not fewer pictures
    slow += dt;
    if (++many === 90) { const each = slow / many; if (each > 1 / 42 && ratio > 0.8) { ratio = Math.max(0.8, ratio * 0.85); size(); } slow = many = 0; }
  });
}
