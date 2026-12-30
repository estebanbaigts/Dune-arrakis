/** Test pages: ride the Lame through the Rampart of the north, or through the Twin Walls (../../gorges/essai/). ?shot=place draws one still picture, for checks without a graphics card. */
import { Color, CustomToneMapping, HalfFloatType, MathUtils, PCFShadowMap, PerspectiveCamera, Scene, ShaderChunk, TextureLoader, Vector3, WebGLRenderer, WebGLRenderTarget } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { loadNomad } from '../../nomads/nomads.js';
import { Furrows } from '../../rides/furrows.js';
import { loadRide } from '../../rides/rides.js';
import { Spray } from '../../rides/spray.js';
import { Voice } from '../../rides/essai/voice.js';
import { loadWalk } from '../rampart.js';
import { Ground, LIGHT, air } from './ground.js';

const ask = new URLSearchParams(location.search), $ = (q) => document.querySelector(q), { damp, clamp, lerp: mix } = MathUtils, here = (path) => new URL(path, import.meta.url).href;
const touch = matchMedia('(pointer: coarse)').matches, phone = touch && Math.min(innerWidth, innerHeight) < 820, light = ask.has('light') || phone, still = ask.get('shot');
document.body.classList.toggle('touch', touch);
const EXPOSED = 1.7;
const [az, el] = (ask.get('sun') ?? '209.2,8.9').split(',').map((v) => (+v * Math.PI) / 180), SUN = new Vector3(-Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));

// the tone curve of the pictures of Blender: AgX, with more contrast
ShaderChunk.tonemapping_pars_fragment = ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', ShaderChunk.tonemapping_pars_fragment.match(/vec3 AgXToneMapping\([\s\S]*?\n}/)[0]
  .replace('AgXToneMapping', 'CustomToneMapping').replace('color = agxDefaultContrastApprox( color );', 'color = clamp( ( color - 0.594 ) * 1.2 + 0.594, 0.0, 1.0 );\n\tcolor = agxDefaultContrastApprox( color );'));
/**
 * folder: where the files are, seen from here; name: what they begin with. places: from where, towards what (`site` tells where that is in the axes of the game), lens in millimetres,
 * how much more the eye opens there, in stops; first: the one it begins with. deep: between its walls less dust is seen in the air, and what light the sand gets there has this colour. load(url, loader, renderer, how): the rock.
 */
export async function trial({ folder, name, places: PLACES, first, deep = null, site, load }) {
  const renderer = new WebGLRenderer({ powerPreference: 'high-performance', preserveDrawingBuffer: !!still });
  renderer.toneMapping = CustomToneMapping;
  renderer.toneMappingExposure = EXPOSED;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  let ratio = Math.min(devicePixelRatio, phone ? 1.4 : 1.6);
  document.body.prepend(renderer.domElement);
  const scene = new Scene(), camera = new PerspectiveCamera(50, 1, 0.15, 30000);
  const composer = new EffectComposer(renderer, new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera)); composer.addPass(new OutputPass());
  const size = () => { renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false); composer.setPixelRatio(ratio); composer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.fov = camera.aspect < 1 ? 66 : 50; camera.updateProjectionMatrix(); };
  addEventListener('resize', size);
  size();

  let done = 0;
  const step = (text) => { $('#step').textContent = text; $('#bar i').style.width = `${(100 * ++done) / 5}%`; };
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), pictures = new TextureLoader(), tail = light ? '_light' : '';
  const picture = (path) => pictures.loadAsync(here(path));
  step('Les dunes arrivent');
  const [ground, open] = await Promise.all([Ground.load(here(`${folder}ground/`), light), picture(`${folder}ground/sky_view.png`)]);
  open.flipY = false;
  const furrows = new Furrows(renderer, { size: light ? 1024 : 2048, side: light ? 32 : 48 }), spray = new Spray({ much: light ? 0.5 : 1 });
  ground.build(scene, renderer, furrows, SUN, open, { fine: light ? 0.6 : 1 });
  if (deep) ground.uniforms.uBounce.value.setRGB(...deep);
  scene.add(spray.object);
  step('La roche se dresse');
  const [cliff, skin, strata, beds] = await Promise.all(['../cliff.webp', './sandstone.webp', `${folder}${name}_strata.png`, `${folder}${name}_beds.png`].map(picture));
  const rampart = await load(here(`${folder}${name}${tail}.glb`), loader, renderer, { cliff, skin: { map: skin, tile: 6, range: 0.2537 }, strata, beds, phone: light, air: air({ uShade: ground.uniforms.uShade, uEye: ground.uniforms.uEye }) });
  scene.add(rampart.root);
  ground.ready(rampart.sunMap);
  rampart.light({ sun: SUN, sunE: new Vector3(LIGHT.sun.r, LIGHT.sun.g, LIGHT.sun.b) });
  step('On cherche le passage');
  const walk = await loadWalk(here(`${folder}${name}_walk`), rampart);
  step('La Lame sort du hangar');
  const [model, nomad] = await Promise.all([loadRide(here(`../../rides/lame${tail}.glb`), loader), loadNomad(here(`../../nomads/fremen_sentinel${tail}.glb`), loader)]);
  const ride = model.spawn(ground.at), rider = nomad.spawn({ dye: [0.92, 0.80, 0.66] }), voice = new Voice();
  scene.add(ride.root);

  const W = new Vector3(), U = new Vector3(), sway = { yaw: 0, away: 7, at: new Vector3(), fresh: true };
  const DUST = new Color(1.0, 0.68, 0.42), HAZE = new Color(0.30, 0.22, 0.16);
  let free = null, view = 0, exposure = 0;
  function put(name) {
    const p = PLACES[name], a = site(p.eye, new Vector3()), b = site(p.at, new Vector3());
    document.querySelectorAll('[data-place]').forEach((q) => q.setAttribute('aria-pressed', q.dataset.place === name));
    if (p.high) { free = { at: a, yaw: Math.atan2(b.x - a.x, b.z - a.z), up: Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z)) }; return; }
    free = null;
    furrows.forget(ride); ride.put(a.x, a.z, Math.atan2(b.x - a.x, b.z - a.z)); sway.fresh = true;
  }
  document.querySelectorAll('[data-place]').forEach((b) => b.addEventListener('click', () => { put(b.dataset.place); b.blur(); }));

  // ---- the hands of who drives, or flies
  const keys = new Set(), hold = { gas: 0, brake: 0, steer: 0 }, any = (...c) => (c.some((k) => keys.has(k)) ? 1 : 0);
  function fly() { if (free) { const { x, z } = free.at; free = null; furrows.forget(ride); ride.put(x, z, sway.yaw); sway.fresh = true; } else free = { at: camera.position.clone(), yaw: sway.yaw, up: 0 }; }
  addEventListener('keydown', (e) => { voice.wake(); if (e.repeat) return; keys.add(e.code); if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault(); if (e.key.toLowerCase() === 'v') { view = (view + 1) % 2; sway.fresh = true; } if (e.key.toLowerCase() === 'f') fly(); });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  $('#fly').addEventListener('click', (e) => { fly(); e.target.blur(); });
  let turning = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { voice.wake(); turning = [e.clientX, e.clientY]; });
  addEventListener('pointermove', (e) => { if (!turning || !free) return; free.yaw -= (e.clientX - turning[0]) * 0.004; free.up = clamp(free.up - (e.clientY - turning[1]) * 0.004, -1.4, 1.4); turning = [e.clientX, e.clientY]; });
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { turning = null; });
  for (const n of ['gas', 'brake']) { const b = $(`#${n}`), set = (v) => (e) => { e.preventDefault(); hold[n] = v; b.classList.toggle('on', !!v); }; b.addEventListener('pointerdown', set(1)); for (const e of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(e, set(0)); }
  const pad = $('#steer'), knob = $('#steer i'), lean = (e) => { const r = pad.getBoundingClientRect(), k = clamp((e.clientX - r.left - r.width / 2) / (r.width / 2 - 24), -1, 1); hold.steer = -k; knob.style.transform = `translateX(${k * (r.width / 2 - 34)}px)`; };
  pad.addEventListener('pointerdown', (e) => { pad.setPointerCapture(e.pointerId); lean(e); });
  pad.addEventListener('pointermove', (e) => { if (pad.hasPointerCapture(e.pointerId)) lean(e); });
  for (const n of ['pointerup', 'pointercancel']) pad.addEventListener(n, () => { hold.steer = 0; knob.style.transform = ''; });
  let given = null;
  const hands = () => given ?? ({ gas: Math.max(any('ArrowUp', 'KeyW'), hold.gas), brake: Math.max(any('ArrowDown', 'KeyS', 'Space'), hold.brake), steer: clamp(any('ArrowLeft', 'KeyA') - any('ArrowRight', 'KeyD') + hold.steer, -1, 1) });

  /** The rock stops the machine: it slides along it. */
  function stopped() {
    const d = walk.wall(ride.x, ride.z), near = 1.6; if (d >= near) return;
    const e = 1.5, gx = walk.wall(ride.x + e, ride.z) - walk.wall(ride.x - e, ride.z), gz = walk.wall(ride.x, ride.z + e) - walk.wall(ride.x, ride.z - e), g = Math.hypot(gx, gz) || 1, on = Math.sin(ride.now.turn) * gx / g + Math.cos(ride.now.turn) * gz / g;
    ride.x += (gx / g) * (near - d); ride.z += (gz / g) * (near - d);
    if (on * ride.now.v < 0) ride.now.v *= 1 - 0.6 * Math.abs(on);
  }
  function watch(dt) {
    const { now } = ride, fast = clamp(now.v / 34, 0, 1), k = sway.fresh ? 1 : 1 - Math.exp(-dt * 3.6), far = view ? 3.6 : 7.5;
    W.set(ride.x, ride.y + 1.1, ride.z);
    sway.yaw += (((now.turn - sway.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * k;
    if (sway.fresh) sway.at.copy(W); else { sway.at.x = W.x; sway.at.z = W.z; sway.at.y = damp(sway.at.y, W.y, 7, dt); }
    sway.fresh = false;
    sway.away = far * (1 + 0.25 * fast);
    while (sway.away > 2 && walk.wall(sway.at.x - Math.sin(sway.yaw) * sway.away, sway.at.z - Math.cos(sway.yaw) * sway.away) < 0.6) sway.away -= 0.5;
    camera.position.set(sway.at.x - Math.sin(sway.yaw) * sway.away, sway.at.y + (view ? 0.7 : 1.5), sway.at.z - Math.cos(sway.yaw) * sway.away);
    camera.position.y = Math.max(camera.position.y, ground.at(camera.position.x, camera.position.z) + 0.6);
    camera.lookAt(U.set(sway.at.x + Math.sin(now.turn) * 6, sway.at.y + 1.6, sway.at.z + Math.cos(now.turn) * 6));
  }
  function soar(dt) {
    const f = free, ahead = any('ArrowUp', 'KeyW') - any('ArrowDown', 'KeyS') + hold.gas - hold.brake, side = any('ArrowRight', 'KeyD') - any('ArrowLeft', 'KeyA') - hold.steer, fast = any('ShiftLeft', 'ShiftRight') ? 420 : 130;
    U.set(Math.sin(f.yaw) * Math.cos(f.up), Math.sin(f.up), Math.cos(f.yaw) * Math.cos(f.up));
    W.copy(f.at).addScaledVector(U, ahead * fast * dt); W.x -= Math.cos(f.yaw) * side * fast * 0.7 * dt; W.z += Math.sin(f.yaw) * side * fast * 0.7 * dt; W.y += (any('Space', 'KeyE') - any('KeyC', 'KeyQ')) * fast * 0.5 * dt;
    W.y = clamp(W.y, ground.at(W.x, W.z) + 1.7, 2500);
    if (walk.solid(W.x, W.y, W.z) > 6 || walk.solid(f.at.x, f.at.y, f.at.z) < 6) f.at.copy(W);
    camera.position.copy(f.at); camera.lookAt(U.add(f.at));
  }
  /** The eye opens where little of the sky is left. */
  const { canvas: seen } = (() => { const c = Object.assign(document.createElement('canvas'), { width: 1024, height: 1024 }).getContext('2d', { willReadFrequently: true }); c.drawImage(open.image, 0, 0); return c; })(), skies = seen.getContext('2d').getImageData(0, 0, 1024, 1024).data;
  const skyOver = (p) => { const j = Math.round((p.x / 8192 + 0.5) * 1024 - 0.5), i = Math.round((p.z / 8192 + 0.5) * 1024 - 0.5); return i < 0 || j < 0 || i > 1023 || j > 1023 ? 1 : skies[4 * (i * 1024 + j)] / 255; };
  const opened = (p = camera.position) => clamp(-0.8 * Math.log2((skyOver(p) + 0.02) / 0.6), 0, 3.6) * clamp(1.4 - (p.y - ground.at(p.x, p.z)) / 200, 0, 1);
  /** The share of the sky seen from the eye: from high up, all of it. */
  const eyed = (p = camera.position) => mix(skyOver(p), 1, clamp((p.y - ground.at(p.x, p.z)) / 500 - 0.2, 0, 1));
  /** Whether the sun reaches a place: a walk towards it, by the distance to the rock. */
  function sunny(p) {
    for (let t = 4, i = 0; i < 40 && t < 2600; i++) { const d = walk.solid(p.x + SUN.x * t, p.y + SUN.y * t, p.z + SUN.z * t); if (d < 0.5) return 0; t += Math.max(d, 5); }
    return 1;
  }
  let lit = 1, clearing = 1;
  function frame(dt, quiet = false) {
    if (free) soar(dt); else {
      ride.update(dt, hands()); stopped();
      rider.update(dt, { does: 'ride' }); ride.seat(rider);
      if (!quiet) { furrows.press(ride); spray.throw(ride, dt); } watch(dt);
    }
    if (quiet) return;
    camera.updateMatrixWorld();
    furrows.update(U.set(ride.x, ride.y, ride.z));
    ground.follow(ride.root.position, camera.position);
    lit = damp(lit, sunny(U.set(ride.x, ride.y + 2, ride.z)), 6, dt); const over = skyOver(ride.root.position);
    ground.on(lit, over); spray.light(DUST.clone().multiplyScalar(0.05 + 0.95 * lit), HAZE.clone().multiplyScalar(0.12 + 0.88 * over));
    const far = camera.position.distanceTo(ride.root.position); ride.see(far); rider.see(far * 0.8);
    spray.update(dt, camera, ground.at); spray.see(camera, SUN, renderer.domElement.height);
    rampart.update(camera, dt);
    exposure = damp(exposure, opened(), 1.6, dt);
    if (deep) ground.clears(clearing = damp(clearing, eyed(), 1.6, dt));
    renderer.toneMappingExposure = EXPOSED * 2 ** exposure;
    voice.hear(ride, dt);
    $('#speed span').textContent = free ? Math.round(camera.position.y - ground.at(camera.position.x, camera.position.z)) : Math.round(Math.abs(ride.now.v) * 3.6);
    $('#speed small').textContent = free ? 'm au-dessus du sable' : 'km/h';
  }
  voice.take?.('lame');
  if (still) {
    // ?shot=place&after=seconds&gas=1&steer=.1 : the ride as it is after that long; without `after`, the picture that Blender took from there
    const p = PLACES[still], after = +(ask.get('after') ?? 0); put(p.high ? first : still);
    let near = 99, sunk = 0; given = { gas: +(ask.get('gas') ?? 1), steer: +(ask.get('steer') ?? 0), brake: 0 };
    for (let i = 0; i < 1 + 60 * after; i++) { frame(1 / 60, i < 60 * after - 50); near = Math.min(near, walk.wall(ride.x, ride.z)); sunk = Math.min(sunk, ride.y - ground.at(ride.x, ride.z)); }
    if (!after) { free = null;
    site(p.eye, camera.position); if (!p.high) camera.position.y = ground.at(camera.position.x, camera.position.z) + p.eye[2];
    camera.fov = (2 * Math.atan((36 / camera.aspect / 2) / p.lens) * 180) / Math.PI; camera.updateProjectionMatrix(); camera.lookAt(site(p.at, U)); camera.updateMatrixWorld(); }
    ride.root.visible = rider.figure.visible = !!after || ask.has('ride');
    ground.follow(ride.root.position, camera.position); rampart.update(camera, 40); if (deep) ground.clears(eyed());
    renderer.toneMappingExposure = +(ask.get('e') ?? EXPOSED) * 2 ** (after ? opened() : p.open ?? 0);
    composer.render();
    $('#wait').remove(); for (const q of ['#top', '#said']) $(q).remove();
    window.shot = { near, sunk, at: [ride.x, ride.y, ride.z].map(Math.round), speed: ride.now.v, triangles: rampart.triangles, wall: walk.wall(camera.position.x, camera.position.z), top: walk.top(camera.position.x, camera.position.z), solid: walk.solid(...camera.position.toArray()), ground: ground.at(camera.position.x, camera.position.z) };
  } else {
    put(first);
    frame(1 / 60);
    await renderer.compileAsync(scene, camera);
    $('#step').textContent = 'Tout est prêt'; $('#bar').remove(); $('#go').hidden = false; $('#go').focus();
    await new Promise((r) => $('#go').addEventListener('click', r, { once: true }));
    voice.wake(); $('#go').blur(); $('#wait').style.opacity = 0; setTimeout(() => $('#wait').remove(), 600);
    let last = performance.now(), slow = 0, many = 0;
    renderer.setAnimationLoop((t) => {
      const dt = Math.min((t - last) / 1000, 0.05); last = t;
      frame(dt); composer.render();
      // a machine that cannot follow gets fewer points, not fewer pictures
      slow += dt; if (++many === 90) { const each = slow / many; if (each > 1 / 42 && ratio > 0.75) { ratio = Math.max(0.75, ratio * 0.85); size(); } $('#fps').textContent = `${Math.round(1 / each)} images par seconde`; slow = many = 0; }
    });
  }
}
