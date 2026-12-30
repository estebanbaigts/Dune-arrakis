// The whole visit in one's own hands, with real clicks, keys and fingers, once the film of the opening is over: the two languages, the
// sound, the ornithopter one sees from the pass, on with the visit or into the desert: the way down to the craft,
// walk, step aboard, take off, fly, land, step out, come back. Then the door of those who asked for less movement.
//   npm run build && npx vite preview --port 4173 &   then   npm run test:play [http://127.0.0.1:4173/] [desktop|phone|calm]
// The software renderer draws a few pictures per second: it proves what happens, never how fast it runs.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pictures } from './pictures.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://127.0.0.1:4173/';
const only = process.argv[3];
const out = join(dirname(fileURLToPath(import.meta.url)), 'output');
mkdirSync(out, { recursive: true });
/** Milliseconds given to something that takes a few seconds of the journey: a step never counts for more than a tenth of a second, so a busy machine that draws one picture a second needs ten times as long. */
const PATIENCE = 60000;
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};

/** Before the page: what reaches the loudspeakers can be measured. */
function listen() {
  const Real = window.AudioContext;
  const connect = AudioNode.prototype.connect;
  window.AudioContext = class extends Real {
    constructor(...a) {
      super(...a);
      window.__SOUND__ = this;
      [this.tap, this.under] = [this.createAnalyser(), this.createAnalyser()];
      this.tap.fftSize = this.under.fftSize = 32768;
    }
    // what is heard from one side, without the wind nor the steps: the craft, and what lives under the sand while the craft sleeps
    createStereoPanner() {
      const side = super.createStereoPanner();
      connect.call(side, this.under);
      return side;
    }
    // the sounds of what lives under the sand: how many are ready
    async decodeAudioData(...a) {
      const sound = await super.decodeAudioData(...a);
      window.__READY__++;
      return sound;
    }
  };
  window.__READY__ = 0;
  AudioNode.prototype.connect = function (to, ...rest) {
    if (to instanceof AudioDestinationNode && this.context.tap) connect.call(this, this.context.tap);
    return connect.call(this, to, ...rest);
  };
  window.__LEVEL__ = (tap = 'tap') => {
    const c = window.__SOUND__;
    if (!c || c.state !== 'running') return -120;
    const d = new Float32Array(c[tap].fftSize);
    c[tap].getFloatTimeDomainData(d);
    return Math.round(10 * Math.log10(d.reduce((s, v) => s + v * v, 0) / d.length + 1e-12));
  };
}

/**
 * In the page: the sand alone, drawn white from many places. From above it covers everything under its own horizon,
 * so an empty pixel below a full one is a hole through which one sees the sky.
 */
function holes(places) {
  const { desert, renderer, camera } = window.__ARRAKIS__;
  const { ground, land } = desert;
  const { mesh } = ground;
  const gl = renderer.getContext();
  const [phone, sand] = [camera.aspect < 1, mesh.material];
  const [width, height] = phone ? [195, 422] : [600, 338];
  const eye = camera.clone();
  Object.assign(eye, { fov: phone ? 62 : 47, aspect: width / height, near: 0.3, far: 40000 });
  eye.updateProjectionMatrix();
  mesh.material = new sand.constructor({ uniforms: sand.uniforms, defines: sand.defines, vertexShader: sand.vertexShader, fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }', side: 2 });
  renderer.setRenderTarget(null);
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.setClearColor(0, 0);
  let seed = 7919;
  const any = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const seen = new Uint8Array(width * height * 4);
  let worst = 0;
  for (let i = 0; i < places; i++) {
    // two out of three around the craft, one anywhere; on foot, and in flight now and then
    const [x, z] = i % 3 ? [-1128 + (any() - 0.5) * 300, 1232 + (any() - 0.5) * 300] : [(any() - 0.5) * 7000, (any() - 0.5) * 7000];
    eye.position.set(x, land.height(x, z) + (i % 5 ? 1.7 : 5 + any() * 160), z);
    eye.rotation.set((any() * 70 - 50) * (Math.PI / 180), any() * 2 * Math.PI, 0, 'YXZ');
    eye.updateMatrixWorld(true);
    ground.update(eye);
    renderer.clear();
    renderer.render(mesh, eye);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, seen);
    let empty = 0;
    for (let c = 0; c < width; c++)
      for (let r = height - 1, sandy = false; r >= 0; r--) {
        if (seen[(r * width + c) * 4]) sandy = true;
        else if (sandy) empty++;
      }
    worst = Math.max(worst, empty);
  }
  mesh.material = sand;
  return worst;
}

/**
 * In the page: a browser without a screen puts a captured mouse back in the middle again and again, and tells the page each
 * time, thousands of moves nobody made, until it draws one picture in ten seconds. Once the click is seen to have captured
 * it, that browser lets go of the mouse, and the page is not told before it gives the mouse back itself.
 */
function letGo() {
  const surface = document.pointerLockElement;
  if (!surface) return false;
  window.addEventListener('pointerlockchange', (e) => e.stopImmediatePropagation(), { capture: true, once: true });
  document.exitPointerLock();
  Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => surface });
  document.exitPointerLock = () => {
    delete document.pointerLockElement;
    delete document.exitPointerLock;
    document.dispatchEvent(new Event('pointerlockchange'));
  };
  return surface.classList.contains('hands');
}

/**
 * In the page: the sand it moved, as the graphics card has it and as the walker feels it: how many points differ, how many
 * were moved, by how much they differ at most, metres. `anew`: all is flat again, and before the next picture another one
 * moves the sand a little farther, out of what was kept until then.
 */
function felt(anew) {
  const x = window.__ARRAKIS__;
  const { heave } = x.desert.land;
  if (anew) {
    const { x: east, y: south } = heave.middle;
    heave.end();
    heave.begin(east + 700, south);
    Object.assign(heave.swelling, { x: east + 2300, z: south, way: 0 });
    heave.drag(60, 1);
  }
  x.draw(x.clock, 1);
  const gl = x.renderer.getContext();
  const n = heave.size;
  const [was, buffer, got] = [gl.getParameter(gl.FRAMEBUFFER_BINDING), gl.createFramebuffer(), new Float32Array(4 * n * n)];
  gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, x.renderer.properties.get(heave.texture).__webglTexture, 0);
  gl.readPixels(0, 0, n, n, gl.RGBA, gl.FLOAT, got);
  const error = gl.getError();
  gl.bindFramebuffer(gl.FRAMEBUFFER, was);
  gl.deleteFramebuffer(buffer);
  let [wrong, most, moved] = [0, 0, 0];
  for (let k = 0; k < n * n; k++) {
    const off = Math.abs(got[4 * k] - heave.lift[k]);
    if (Math.abs(heave.lift[k]) > 1) moved++;
    if (off > 0.02 + 0.002 * Math.abs(heave.lift[k])) wrong++;
    most = Math.max(most, off);
  }
  return { wrong, most, moved, error };
}

async function visit(phone) {
  const name = phone ? 'phone' : 'desktop';
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage(phone ? { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true } : { viewport: { width: 640, height: 360 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.addInitScript(listen);
  const say = (ok, what) => check(ok, `${name}: ${what}`);
  const level = () => page.evaluate(() => window.__LEVEL__());
  const button = (label) => page.getByRole('button', { name: label, exact: true });
  const push = (label) => (phone ? button(label).tap({ timeout: 60000 }) : button(label).click({ timeout: 60000 }));
  const mode = (wanted, ms = PATIENCE) => page.waitForFunction((m) => window.__ARRAKIS__.journey?.mode === m, wanted, { timeout: ms }).then(() => true, () => false);
  const read = () => page.evaluate(() => {
    const { journey, desert } = window.__ARRAKIS__;
    const [w, f] = [journey.walker.position, journey.flight.position];
    return { ...journey.report, walker: [w.x, w.z], craft: [f.x, f.y, f.z], over: f.y - desert.land.height(f.x, f.z), engines: journey.flight.engines };
  });
  const shot = (n) => page.screenshot({ path: join(out, `play_${name}_${n}.png`) });

  // ---- the arrival, without the film (film_test.mjs)
  await page.goto(`${url}?lang=fr&clock=0#play`);
  await page.waitForFunction(() => window.__ARRAKIS__?.diagnostics.ready, null, { timeout: 60000 });
  await page.waitForTimeout(400);
  say(!(await page.evaluate(() => !!window.__SOUND__)), 'not a sound before one has touched the page');
  await (phone ? page.touchscreen.tap(200, 300) : page.mouse.click(300, 160));
  await page.waitForFunction(() => window.__LEVEL__() > -60, null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(1200);
  const wind = await level();
  say(wind > -45 && wind < -12, `the wind rises with the first touch (${wind} dB)`);
  say((await page.evaluate(() => document.documentElement.lang)) === 'fr', 'the page speaks French');
  await button('Entrer').waitFor({ timeout: 60000 });
  const buttons = await page.locator('header button .only-read').allTextContents();
  say((await page.locator('header button').count()) === 1 && buttons[0] === 'English', `nothing to cut the sound: the header only offers the other language (${buttons})`);
  await push('English');
  const english = await button('Enter').waitFor({ timeout: 5000 }).then(() => true, () => false);
  await push('Français');
  say(english && (await button('Entrer').isVisible()), 'the language changes at any time');

  // ---- the pass: the craft is there, one goes on or goes in
  const place = () => page.evaluate(() => {
    const { state, craft, camera } = window.__ARRAKIS__;
    const at = craft.group.position.clone().project(camera);
    return { progress: state.progress, seen: craft.group.visible && Math.abs(at.x) < 0.8 && Math.abs(at.y) < 0.8 && at.z < 1, craft: craft.group.position.toArray() };
  });
  await page.waitForFunction(() => window.__ARRAKIS__.state.progress > 0.985, null, { timeout: 20000 }).catch(() => {});
  const pass = await place();
  say(pass.seen && (await button('Continuer la visite').isVisible()), `the ornithopter stands below the pass (${pass.progress.toFixed(2)}), one may enter or go on`);
  await shot('pass');
  if (!phone) {
    await push('Continuer la visite');
    const there = await page.waitForFunction(() => window.__ARRAKIS__.state.progress > 1.97, null, { timeout: 40000 }).then(() => true, () => false);
    const title = await page.getByRole('heading', { name: 'Le martinet' }).isVisible();
    say(there && title && (await place()).seen, 'the visit goes on by itself, down to the ornithopter');
    await shot('craft');
  }

  // ---- the way to the craft, then on foot
  const left = await page.evaluate(() => window.__ARRAKIS__.camera.position.toArray());
  await push('Entrer');
  await page.waitForFunction(() => window.__ARRAKIS__.playing, null, { timeout: 8000 }).catch(() => {});
  if (!phone) {
    await page.waitForFunction(() => document.pointerLockElement, null, { timeout: 8000 }).catch(() => {});
    say(await page.evaluate(letGo), 'the same click hands the mouse over to the game');
  }
  const way = await page.evaluate(() => new Promise((done) => {
    // picture after picture: how far the eye and the gaze go at once, and whether the craft leaves the frame
    const x = window.__ARRAKIS__;
    const most = { step: 0, turn: 0, side: 0, pictures: 0 };
    let before = null;
    const look = x.onJourney;
    x.onJourney = (journey, dt) => {
      look(journey, dt);
      if (journey.mode !== 'arriving') {
        x.onJourney = look;
        return done(most);
      }
      const [p, q] = [journey.eye.clone(), journey.turn.clone()];
      if (before) {
        most.step = Math.max(most.step, p.distanceTo(before.p) / dt);
        most.turn = Math.max(most.turn, (2 * Math.acos(Math.min(1, Math.abs(q.dot(before.q)))) * 57.3) / dt);
      }
      before = { p, q };
      const at = x.craft.group.position.clone().project(x.camera);
      if (most.pictures++) most.side = Math.max(most.side, Math.abs(at.x));
    };
  }));
  say(await mode('walking'), `down to the craft in one movement (${way.pictures} pictures, at most ${way.step.toFixed(0)} m/s and ${way.turn.toFixed(0)}° per second)`);
  say(way.step < 75 && way.turn < 75 && way.side < 0.6, `it stays in the picture all the way (at most ${way.side.toFixed(2)} from the middle)`);
  const from = await read();
  say(from.near && from.away < 22, `on one's feet in front of it, ${from.away.toFixed(1)} m from its heart, close enough to step aboard`);
  await shot('there');
  const cdp = phone && (await page.context().newCDPSession(page));
  const touch = (type, points = []) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y, id]) => ({ x, y, id })) });
  if (phone) {
    await touch('touchStart', [[90, 600, 1]]);
    await touch('touchMove', [[90, 540, 1]]);
  } else await page.keyboard.down('KeyW');
  await page.waitForFunction(([x, z]) => Math.hypot(window.__ARRAKIS__.journey.walker.position.x - x, window.__ARRAKIS__.journey.walker.position.z - z) > 3, from.walker, { timeout: PATIENCE }).catch(() => {});
  if (phone) await touch('touchEnd');
  else await page.keyboard.up('KeyW');
  const walked = await read();
  say(from.away - walked.away > 2.5, `walks towards the craft (${from.away.toFixed(1)} m, then ${walked.away.toFixed(1)} m)`);
  // the steepest sand around: one stands on it without sliding, and climbs it
  const face = await page.evaluate(() => {
    const { journey: { walker }, desert: { land } } = window.__ARRAKIS__;
    const [p, n] = [walker.position, walker.position.clone()];
    let best = { up: 1 };
    for (let i = 0; i < 4000; i++) {
      const [x, z] = [p.x - 800 + 25 * (i % 64), p.z - 800 + 25 * Math.floor(i / 64)];
      const { y } = land.normal(x, z, n, 5);
      if (y < best.up) best = { up: y, x, z };
    }
    const go = (wish) => {
      walker.place(best.x, best.z);
      const from = p.y;
      for (let i = 0; i < 300; i++) {
        land.normal(p.x, p.z, n, 4);
        walker.step(1 / 60, { side: 0, ahead: 0, fast: false, ...wish }, Math.atan2(-n.x, n.z));
      }
      return { up: (p.y - from) / 5, off: Math.hypot(p.x - best.x, p.z - best.z) };
    };
    return { slope: Math.acos(best.up) * 57.3, slid: go({}).off, walks: go({ ahead: 1 }).up, runs: go({ ahead: 1, fast: true }).up };
  });
  say(face.slope > 28 && face.slid < 0.01 && face.walks > 0.5 && face.runs > 1, `on a slope of ${face.slope.toFixed(0)}° one stands without sliding and climbs ${face.walks.toFixed(1)} m a second, ${face.runs.toFixed(1)} running`);
  // ---- what lives under the sand, and comes last of all
  {
    const lives = await page.waitForFunction(() => window.__ARRAKIS__.journey.hunt, null, { timeout: 240000 }).then(() => true, () => false);
    /** The next moments without waiting for them: so many seconds of these gestures, or until it does that. Then it holds still, for as long as one looks and listens; `free`: it goes on. */
    const hunted = (acts, free = false) => page.evaluate(([acts, free]) => {
      const x = window.__ARRAKIS__;
      const { hunt, walker, tremor } = x.journey;
      delete hunt.step;
      const said = [];
      for (const { ahead = 0, broken = false, seconds = 200, until, forget } of acts) {
        if (forget) hunt.rest();
        let t = 0;
        for (; t < seconds && hunt.deed !== until; t += 1 / 30) x.run(1 / 30 - 1e-7, { ahead: broken && t % 1.7 > 1.1 ? 0 : ahead }, 1 / 30, 0);
        const { gouffre } = x;
        const point = gouffre.point(walker.position.clone());
        const near = gouffre.group.visible ? gouffre.distance(walker.position.clone()) : Infinity;
        said.push({ t, deed: hunt.deed, away: hunt.away, near, out: gouffre.group.visible, act: gouffre.act, head: point.y - x.desert.land.still(point.x, point.z), heed: tremor.heed, shows: hunt.shows, catches: hunt.catches, kept: x.desert.land.heave.kept, dark: hunt.dark, at: [walker.position.x, walker.position.z] });
      }
      if (!free) hunt.step = () => false;
      x.start();
      return said;
    }, [acts, free]);
    /** How loud it gets, or how quiet, decibels: `tap`, all of it, or `under`, only what comes from under the sand: the craft sleeps. */
    const sounds = async (tap, sign, limit) => {
      const reached = await page.waitForFunction(([tap, sign, limit]) => sign * (window.__LEVEL__(tap) - limit) > 0, [tap, sign, limit], { timeout: 30000, polling: 100 }).then(() => true, () => false);
      return { reached, level: await page.evaluate((tap) => window.__LEVEL__(tap), tap) };
    };
    const reads = (text) => page.getByText(text).first().waitFor({ timeout: PATIENCE }).then(() => true, () => false);
    // it never hears those who break the rhythm of their steps; steps as regular as a heart beat bring it from far away; one who stops in time is lost for it
    const [broken, comes, near, lost, over] = await hunted([{ forget: true, ahead: 1, broken: true, seconds: 60 }, { ahead: 1, until: 'comes' }, { ahead: 1, seconds: 8 }, { until: 'strays' }, { until: 'away' }]);
    say(lives && broken.deed === 'away' && comes.deed === 'comes' && comes.t > 20 && comes.away > 4000 && near.away < comes.away - 300 && lost.deed === 'strays' && over.deed === 'away', `what lives under the sand: broken steps never bring it, regular ones do after ${comes.t.toFixed(0)} s (from ${comes.away.toFixed(0)} m away), and it loses the trail of who stands still`);
    // it comes again: one is told so, sees the line of sand, and hears it
    await hunted([{ forget: true, ahead: 1, until: 'comes' }, { ahead: 1, seconds: 12 }]);
    const told = await reads('Quelque chose vient sous le sable');
    const line = await page.waitForFunction(() => +document.querySelector('.sand-line').style.opacity > 0.5, null, { timeout: PATIENCE }).then(() => true, () => false);
    await shot('comes');
    // eleven sounds, read once it is there; here the time is made to run, and the processor draws the pictures too
    await page.waitForFunction(() => window.__READY__ >= 11, null, { timeout: 120000 }).catch(() => {});
    const [dives] = await hunted([{ ahead: 1, until: 'dives' }]);
    const rumble = await sounds('under', 1, -30);
    // it goes under: not a sound; whoever keeps still sees it burst out
    const [listens] = await hunted([{ until: 'listens' }, { seconds: 1.5 }]);
    const still = await reads('Plus un bruit');
    const hush = await sounds('tap', -1, -50);
    const [stands] = await hunted([{ until: 'stands' }, { seconds: 1.6 }]);
    const burst = await sounds('under', 1, -20);
    const [rises] = await hunted([{ seconds: 24 }]);
    const bare = await page.waitForFunction(() => !document.querySelector('.say-line'), null, { timeout: PATIENCE }).then(() => true, () => false);
    await page.waitForTimeout(2500);
    await shot('maw');
    say(told && line && dives.away < 1600 && rumble.reached, `one is told that it comes, sees it on the line of sand and hears it (${rumble.level} dB), until it goes under ${dives.away.toFixed(0)} m away`);
    say(listens.deed === 'listens' && still && hush.reached && stands.deed === 'stands' && burst.reached, `then everything falls silent (${hush.level} dB), and the desert bursts (${burst.level} dB)`);
    say(rises.out && rises.head > 1000 && rises.away > 1700 && rises.shows === 1 && !rises.catches && bare, `it rises ${rises.head.toFixed(0)} m over the sand, ${rises.away.toFixed(0)} m away from who kept still, and nothing is written over it`);
    const [back] = await hunted([{ until: 'away' }]);
    say(back.deed === 'away' && !back.out && back.kept === 1, 'it goes back under the sand, which keeps the trace of it');
    const [sand, next] = [await page.evaluate(felt), await page.evaluate(felt, true)];
    say(next.moved > 100 && sand.moved > 10 * next.moved && !sand.wrong && !next.wrong && !sand.error && !next.error, `one sees the sand it moved exactly where one feels it (${sand.wrong} of ${sand.moved} points off), and none of it is left when another one comes at once (${next.wrong} off)`);
    // whoever makes noise while it stands there: an arm comes down in front of them, and it goes back
    const [, , strikes, goes] = await hunted([{ forget: true, ahead: 1, until: 'listens' }, { until: 'stands' }, { ahead: 1, seconds: 33 }, { until: 'leaves' }]);
    say(strikes.out && strikes.act === 'Strike' && !strikes.catches && goes.deed === 'leaves', `whoever walks on while it stands there makes it strike (${strikes.act}), then it goes back`);
    // whoever goes on walking in the silence is taken: it comes out before their eyes, its arm takes them, and they wake up close to the craft
    const [, step, rose, taken] = await hunted([{ forget: true, ahead: 1, until: 'listens' }, { ahead: 1, until: 'takes' }, { ahead: 1, seconds: 8.6 }, { ahead: 1, seconds: 3.4 }]);
    const knows = await reads('Il vous a entendu');
    await shot('taken');
    // what to remember is told in the dark, once nothing helps any more
    await hunted([{ seconds: 3.8 }]);
    const why = await reads('Il vient aux pas réguliers');
    await shot('dark');
    const [wakes] = await hunted([{ until: 'away' }]);
    const home = await read();
    say(step.t < 3 && rose.out && rose.near > 100 && taken.near < 40 && taken.catches === 1 && knows && why && wakes.deed === 'away' && !wakes.out && home.mode === 'walking' && home.away < 40, `whoever makes one more noise is taken ${step.t.toFixed(1)} s later: it is ${rose.near.toFixed(0)} m away, then ${taken.near.toFixed(0)}; one wakes up ${home.away.toFixed(0)} m from the craft`);
    // twice in a row: it had not gone back by itself in between
    const [, , again] = await hunted([{ forget: true, ahead: 1, until: 'listens' }, { ahead: 1, until: 'takes' }, { ahead: 1, seconds: 8.6 }]);
    const [gone] = await hunted([{ until: 'away' }], true);
    say(again.out && again.near > 100 && gone.catches === 2 && !gone.out, `the second time one sees it as well as the first (${again.near.toFixed(0)} m away)`);
  }
  // the rest of the way is the same: straight to the hull
  await page.evaluate(() => { const { walker, flight } = window.__ARRAKIS__.journey; walker.place(flight.position.x - 5.2, flight.position.z + 7); });

  // ---- aboard
  if (phone) await push('Monter à bord');
  else {
    await page.getByText('Monter à bord').waitFor({ timeout: 8000 });
    await page.keyboard.press('KeyE');
  }
  await page.waitForFunction(() => window.__ARRAKIS__.journey.flight.clock > 2, null, { timeout: PATIENCE });
  await page.waitForTimeout(600);
  const waking = await level();
  say(['boarding', 'waking'].includes((await read()).mode) && waking > wind + 3, `the craft wakes up, and one hears it (${waking} dB)`);
  await shot('waking');
  await page.evaluate(() => { window.__ARRAKIS__.journey.flight.clock = 8.6; }); // the rest of the score is the business of the ears
  say(await mode('ready'), 'the wings beat, ready to leave');
  await page.waitForTimeout(1200);

  // ---- in the air
  if (phone) {
    const up = await button('Monter').boundingBox();
    await touch('touchStart', [[up.x + up.width / 2, up.y + up.height / 2, 3]]);
  } else await page.keyboard.down('Space');
  say(await mode('flying'), 'takes off');
  await page.waitForFunction(() => window.__ARRAKIS__.journey.report.height > 7, null, { timeout: PATIENCE }).catch(() => {});
  if (phone) await touch('touchEnd');
  else await page.keyboard.up('Space');
  const high = await read();
  // its wings beat slowly: ten decibels less between two strokes than during one, so one listens until the next
  const loud = await page.evaluate((least) => new Promise((said) => {
    let [most, left] = [-120, 50];
    const ear = setInterval(() => {
      most = Math.max(most, window.__LEVEL__());
      if (most <= least && --left) return;
      clearInterval(ear);
      said(most);
    }, 80);
  }), waking - 3);
  say(high.height > 7 && loud > waking - 3, `${high.height.toFixed(0)} m up, engines at full voice (${loud} dB)`);
  await shot('flying');
  if (phone) {
    await touch('touchStart', [[90, 600, 1]]);
    await touch('touchMove', [[90, 540, 1]]);
  } else await page.keyboard.down('KeyW');
  await page.waitForFunction(([x, , z]) => Math.hypot(window.__ARRAKIS__.journey.flight.position.x - x, window.__ARRAKIS__.journey.flight.position.z - z) > 25, high.craft, { timeout: PATIENCE }).catch(() => {});
  // ---- meanwhile one looks around: the craft keeps to its way, and the eye comes back behind it once let go
  const gaze = () => page.evaluate(() => {
    const { journey: { azimuth, aside, flight, report }, camera } = window.__ARRAKIS__;
    const d = camera.getWorldDirection(flight.position.clone());
    const off = Math.atan2(d.x, -d.z) - azimuth;
    return { lead: azimuth, heading: flight.heading, aside: aside.azimuth * 57.3, seen: Math.atan2(Math.sin(off), Math.cos(off)) * 57.3, speed: report.speed, looking: report.looking };
  });
  const steady = () => page.waitForFunction(() => { const { azimuth, flight } = window.__ARRAKIS__.journey; return Math.abs(Math.sin((flight.heading - azimuth) / 2)) < 0.004; }, null, { timeout: PATIENCE }).catch(() => {});
  const turned = (way) => page.waitForFunction((w) => { const { journey } = window.__ARRAKIS__; return journey.report.looking && journey.aside.azimuth * w > 1; }, way, { timeout: PATIENCE }).catch(() => {});
  const faces = () => page.waitForFunction(() => { const { report, aside } = window.__ARRAKIS__.journey; return !report.looking && aside.azimuth === 0; }, null, { timeout: PATIENCE }).then(() => true, () => false);
  const loose = (a, b) => b.looking && Math.abs(b.aside) > 57 && Math.abs(b.seen - b.aside) < 3 && b.lead === a.lead && Math.abs(b.heading - a.heading) < 0.02 && b.speed > 20;
  const tell = (a, b) => `the eye turns by ${b.seen.toFixed(0)}°, the craft by ${Math.abs((b.heading - a.heading) * 57.3).toFixed(1)}°, at ${b.speed.toFixed(0)} km/h`;
  const middle = async (what) => { const b = await what.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  /** One finger more, for a short touch, while the left thumb steers. */
  const second = async (what) => {
    const at = [...(await middle(what)), 8];
    await Promise.all([touch('touchStart', [[90, 540, 1], at]), touch('touchEnd', [at])]); // one after the other, a busy machine would make it a long one
  };
  if (phone) {
    const [x, y] = await middle(button('Regarder autour'));
    await steady();
    const ahead = await gaze();
    await touch('touchStart', [[90, 540, 1], [x, y, 7]]);
    for (let i = 1; i <= 6; i++) await touch('touchMove', [[90, 540, 1], [x - 20 * i, y, 7]]);
    await turned(-1);
    const aside = await gaze();
    await shot('around');
    say(loose(ahead, aside), `a thumb slides from the eye: ${tell(ahead, aside)}`);
    await touch('touchEnd', [[x - 120, y, 7]]); // this finger leaves, the other one stays
    say(await faces(), 'let go, the eye comes back behind the craft');
  } else {
    await page.mouse.move(20, 180);
    await page.waitForTimeout(400);
    await steady();
    const ahead = await gaze();
    await page.keyboard.down('KeyV');
    await page.mouse.move(620, 180, { steps: 6 });
    await turned(1);
    const aside = await gaze();
    await shot('around');
    say(loose(ahead, aside), `V held, the mouse looks around: ${tell(ahead, aside)}`);
    await page.keyboard.up('KeyV');
    say(await faces(), 'let go, the eye comes back behind the craft');
    const before = await gaze();
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(20, 180, { steps: 6 });
    await turned(-1);
    const right = await gaze();
    say(loose(before, right), `so does its right button: ${tell(before, right)}`);
    await page.mouse.up({ button: 'right' });
    await faces();
  }
  // a short touch goes on without holding anything, and the page says how to come back
  if (phone) await second(button('Regarder autour'));
  else await page.keyboard.press('KeyV');
  const back_ = page.locator('.say').getByText('Revenir derrière le martinet');
  const kept = await back_.waitFor({ timeout: PATIENCE }).then(() => true, () => false);
  if (phone) await second(back_);
  else await page.keyboard.press('KeyV');
  say(kept && (await faces()), 'a short touch goes on looking around, until the next one');
  if (phone) await touch('touchEnd');
  else await page.keyboard.up('KeyW');
  const gone = await read();
  const far = Math.hypot(gone.craft[0] - high.craft[0], gone.craft[2] - high.craft[2]);
  say(far > 25 && gone.over > 2, `flies (${far.toFixed(0)} m away, ${gone.speed.toFixed(0)} km/h, ${gone.over.toFixed(0)} m over the sand)`);

  // ---- the two ways of flying: on its wings, then with the wings locked: it falls, one lights the jets and puts them out; and back
  const power = () => page.evaluate(() => { const { flight, report } = window.__ARRAKIS__.journey; return { lit: Math.max(...flight.power.flame), beats: flight.beating, gliding: report.gliding, jets: report.jets, speed: report.speed, up: flight.up }; });
  const until = (test) => page.waitForFunction(test, null, { timeout: PATIENCE }).then(() => true, () => false);
  const wings = await power();
  say(wings.lit === 0 && wings.beats > 0.7 && wings.beats < 1.3 && !wings.gliding && !wings.jets, `on its wings, no flame (${wings.beats.toFixed(2)} beats a second)`);
  const thumb = (label) => page.locator('.thumbs').getByLabel(label).tap();   // a tip may say the same words
  // high enough for all that follows, however long this machine takes between two pictures
  await page.evaluate(() => { window.__ARRAKIS__.journey.flight.position.y += 420; });
  // the wings locked in the middle of a climb, straight up: it must fall into its dive all the same, not take its wings back
  const leap = await page.evaluate(() => {
    const { journey, desert: { land } } = window.__ARRAKIS__;
    const { flight } = journey;
    const from = flight.position.clone();
    const none = { side: 0, ahead: 0, rise: 0, fast: false, swap: false, jets: false, land: false, turn: 0, tilt: 0, zoom: 0, act: false };
    const go = (seconds, wish, pitch) => {
      let glided = true;
      for (let t = 0; t < seconds; t += 1 / 60) {
        flight.step(1 / 60, { ...none, ...wish }, { azimuth: flight.heading, pitch });
        glided &&= flight.gliding;
        wish = { ...wish, swap: false };
      }
      return glided;
    };
    go(4, {}, 0);
    go(3, { rise: 1 }, 0);
    const up = flight.up;
    const { dives } = flight;
    const glided = go(1, { rise: 1, swap: true }, 0) && go(5, {}, -0.9);
    const seen = { up, glided, dives: flight.dives - dives, down: Math.atan2(flight.up, flight.ahead) * 57.3, speed: flight.speed * 3.6 };
    go(3, { swap: true }, 0);
    go(4, {}, 0);
    flight.position.set(from.x, land.height(from.x, from.z) + 430, from.z);
    return { ...seen, wings: !flight.gliding };
  });
  say(leap.up > 8 && leap.glided && leap.dives === 1 && leap.down < -34 && leap.wings, `wings locked while it climbs at ${leap.up.toFixed(0)} m/s: it dives all the same (${leap.down.toFixed(0)}°, ${leap.speed.toFixed(0)} km/h)`);
  if (phone) await thumb('Bloquer les ailes et planer');
  else await page.keyboard.press('ShiftLeft');
  await until(() => { const { flight } = window.__ARRAKIS__.journey; return flight.gliding && flight.beating === 0 && flight.power.since > 1.5 && flight.up < -4; });
  const glide = await power();
  await shot('glide');
  say(glide.gliding && !glide.jets && glide.beats === 0 && glide.lit === 0 && glide.up < -4, `glides and falls: wings locked, not a flame (${glide.beats.toFixed(0)} beats, ${glide.up.toFixed(1)} m/s)`);
  const wingsAre = () => page.evaluate(() => { const { journey, camera, rush } = window.__ARRAKIS__; const { flight, report } = journey; return { spread: flight.power.spread, steep: Math.atan2(flight.up, flight.ahead) * 57.3, speed: report.speed, gliding: report.gliding, rush: journey.rush, open: camera.fov, air: rush.group.visible }; });
  const before = await wingsAre();
  // sentences come and go one above the other: each is written once, and none stays behind
  const around = () => (phone ? thumb('Regarder autour') : page.keyboard.press('KeyV'));
  const coming = () => page.locator('.say').getByText('Quelque chose vient sous le sable').count();
  await page.evaluate(() => Object.defineProperty(window.__ARRAKIS__.journey.hunt, 'sign', { value: 'comes', configurable: true }));
  const warned = await page.locator('.say').getByText('Quelque chose vient sous le sable').first().waitFor({ timeout: PATIENCE }).then(() => true, () => false);
  await around();
  await back_.waitFor({ timeout: PATIENCE }).catch(() => {});
  const times = await coming();
  await page.evaluate(() => { delete window.__ARRAKIS__.journey.hunt.sign; });
  await until(() => !document.querySelector('.say').textContent.includes('vient sous le sable'));
  const behind = await coming();
  await around();
  say(warned && times === 1 && behind === 0 && (await faces()), `a sentence is written once among the others, and goes away with what it tells (${times}, then ${behind})`);
  // one looks down: the wings lie back along the hull; one looks up: they open, and it glides
  await page.evaluate(() => { window.__ARRAKIS__.journey.pitch = -0.9; });
  await until(() => { const { flight } = window.__ARRAKIS__.journey; return flight.power.spread === 0 && Math.atan2(flight.up, flight.ahead) < -0.6; });
  const dive = await wingsAre();
  await shot('dive');
  say(dive.gliding && dive.spread === 0 && dive.steep < -34, `looks down: it dives, wings against the hull (${dive.steep.toFixed(0)}°, ${dive.speed.toFixed(0)} km/h)`);
  // and one feels it: the sand of the air streams past, the eye opens
  await until(() => window.__ARRAKIS__.journey.rush > 0.75);
  const rushing = await wingsAre();
  say(rushing.air && rushing.rush > 0.75 && rushing.open > before.open + 5, `one feels the speed: the air streams past, the eye opens from ${before.open.toFixed(0)} to ${rushing.open.toFixed(0)}° (${rushing.speed.toFixed(0)} km/h)`);
  await page.evaluate(() => { window.__ARRAKIS__.journey.pitch = 0.2; });
  await until(() => { const { flight } = window.__ARRAKIS__.journey; return flight.power.spread === 1 && Math.atan2(flight.up, flight.ahead) > -0.1; });
  const rise = await wingsAre();
  say(rise.gliding && rise.spread === 1 && rise.steep > -6, `looks up: the wings open and it glides again (${rise.steep.toFixed(0)}°, ${rise.speed.toFixed(0)} km/h)`);
  await page.evaluate(() => { window.__ARRAKIS__.journey.pitch = 0; });
  if (phone) await thumb('Allumer les réacteurs');
  else await page.keyboard.press('Space');
  await until(() => Math.min(...window.__ARRAKIS__.journey.flight.power.flame) > 0.3);
  const lit = await power();
  await until(() => window.__ARRAKIS__.journey.report.speed > 220);
  const fast = await power();
  await shot('jets');
  say(lit.gliding && lit.jets && lit.lit > 0.3 && fast.speed > 220, `both jets light when asked, and push (flame ${lit.lit.toFixed(2)}, ${fast.speed.toFixed(0)} km/h)`);
  if (phone) await thumb('Éteindre les réacteurs');
  else await page.keyboard.press('Space');
  await until(() => Math.max(...window.__ARRAKIS__.journey.flight.power.flame) < 0.02);
  const out_ = await power();
  say(out_.gliding && !out_.jets && out_.beats === 0 && out_.lit < 0.02, `asked again, they go out, and it still glides (flame ${out_.lit.toFixed(2)})`);
  if (phone) await thumb('Reprendre les ailes');
  else await page.keyboard.press('ShiftLeft');
  await until(() => { const { flight } = window.__ARRAKIS__.journey; return flight.beating > 5 && Math.max(...flight.power.flame) < 0.02; });
  const again = await power();
  say(!again.gliding && !again.jets && again.beats > 0.7 && again.beats < 1.3 && again.lit < 0.02, `back on its wings, the jets cold (${again.beats.toFixed(2)} beats, flame ${again.lit.toFixed(2)})`);

  // above the steepest sand around, away from the stones: it lands where one asks, not where it is flat
  const slope = await page.evaluate(([x, , z]) => {
    const { desert: { land }, journey: { flight, solids } } = window.__ARRAKIS__;
    const [p, n] = [flight.position.clone(), flight.position.clone()];
    let best = { up: 1 };
    for (let i = 0; i < 4000; i++) {
      const [px, pz] = [x - 400 + 13 * (i % 63), z - 400 + 13 * Math.floor(i / 63)];
      const up = land.normal(px, pz, n, 5).y;
      if (up < best.up && solids.distance(p.set(px, land.height(px, pz) + 20, pz)) > 60) best = { up, x: px, z: pz };
    }
    flight.position.set(best.x, land.height(best.x, best.z) + 40, best.z);
    flight.ahead = flight.side = 0;
    return Math.acos(best.up) * 57.3;
  }, pass.craft);

  // every shader of the visit has been used by now. The chips of Apple read sixteen pictures at most in one stage; this machine reads more, and would say nothing
  const read_ = await page.evaluate(pictures);
  say(read_.most <= 16, `no shader reads more than the 16 pictures an Apple chip allows (at most ${read_.most}, ${read_.programs} shaders)`);

  // ---- and down again: one touch, and it does the rest
  const above = await read();
  const clock = () => page.evaluate(() => window.__ARRAKIS__.journey.flight.clock);
  const asked = await clock();
  /** This machine draws one picture for four steps of the flight, or it would take minutes. */
  const quicken = (during) => page.evaluate((during) => {
    const { journey } = window.__ARRAKIS__;
    delete journey.step;
    const { step } = journey;
    if (during) journey.step = function (dt, wish, ...rest) {
      for (let i = 0; i < 4 && (i === 0 || this.mode === during); i++) step.call(this, dt, i ? { ...wish, turn: 0, tilt: 0, act: false, call: false, swap: false, jets: false, land: false } : wish, ...rest);
    };
  }, during);
  await quicken('flying');
  if (phone) await thumb('Se poser');
  else await page.keyboard.press('KeyC');
  const landed = await mode('ready', 120000);
  await quicken(null);
  const [at, took] = [await read(), (await clock()) - asked];
  const aside = Math.hypot(at.craft[0] - above.craft[0], at.craft[2] - above.craft[2]);
  say(landed && slope > 20 && at.over > 2.7 && at.over < 4.3 && aside < 15 && took < 12, `one touch and it lands where it is, on a slope of ${slope.toFixed(0)}° (${took.toFixed(1)} s from ${above.over.toFixed(0)} m, ${aside.toFixed(0)} m aside, ${at.over.toFixed(2)} m from its heart to the sand)`);
  // the legs, from the very numbers the graphics card reads: the sole of each foot against the sand under it, once the hull has settled
  await until(() => window.__ARRAKIS__.journey.flight.stance.standing === 2);
  await page.waitForTimeout(500);
  const calmed = await wingsAre();
  say(calmed.rush === 0 && !calmed.air, 'on the sand nothing streams past any more');
  const soles = await page.evaluate(() => {
    const { craft, desert: { land }, journey: { flight } } = window.__ARRAKIS__;
    const [data, make, v] = [craft.bones.image.data, craft.make, flight.position.clone()];
    return ['foot_L', 'foot_R'].map((name) => {
      const b = make.bone(name);
      // how Blender has that foot turned when it stands; right under its ankle, in the numbers its points are written in
      const stands = craft.group.quaternion.clone().identity();
      for (let i = b; i >= 0; i = make.parents[i]) {
        const k = make.moved.legs.indexOf(i);
        if (k >= 0) stands.premultiply(craft.group.quaternion.clone().fromArray(make.clips.legs_stand.turns, 4 * k));
      }
      const [x, y, z] = v.set(0, -make.info.leg.sole, 0).applyQuaternion(stands.invert()).toArray().map((far, k) => (far - make.binds[3 * b + k]) / make.scale);
      v.fromArray([0, 4, 8].map((k) => data[12 * b + k] * x + data[12 * b + k + 1] * y + data[12 * b + k + 2] * z + data[12 * b + k + 3]));
      v.applyQuaternion(craft.group.quaternion).add(craft.group.position);
      return v.y - land.height(v.x, v.z);
    });
  });
  say(soles.every((h) => h > -0.12 && h < 0.03), `each of its two feet stands on its own ground (soles ${soles.map((h) => Math.round(100 * h)).join(', ')} cm from the sand)`);
  await page.waitForTimeout(500);
  if (phone) await push('Sortir');
  else await page.keyboard.press('KeyE');
  say(await mode('walking'), 'steps out');
  await page.waitForTimeout(400);
  await shot('out');

  // ---- a walk away from it, and one calls it: it comes over the dunes by itself and lands in front of its visitor
  const afar = await page.evaluate(() => {
    const { journey: { walker, flight, solids }, desert: { land } } = window.__ARRAKIS__;
    const p = flight.position.clone();
    for (let r = 140; ; r += 20)
      for (let a = 0; a < 6.2; a += 0.4) {
        p.set(flight.position.x + r * Math.sin(a), 0, flight.position.z - r * Math.cos(a));
        p.y = land.height(p.x, p.z) + 1;
        if (solids.distance(p) < 40) continue;
        walker.place(p.x, p.z);
        return r;
      }
  });
  const call = page.locator('.say').getByText('Rappeler le martinet');
  await call.waitFor({ timeout: PATIENCE });
  await quicken('walking');
  if (phone) await call.tap();
  else await page.keyboard.press('KeyR');
  const told = await page.locator('.say').getByText('Le martinet arrive').waitFor({ timeout: PATIENCE }).then(() => true, () => false);
  const flew = await until(() => window.__ARRAKIS__.journey.flight.height > 15);
  const came = await page.waitForFunction(() => { const { coming, landed } = window.__ARRAKIS__.journey.report; return landed && !coming; }, null, { timeout: 120000 }).then(() => true, () => false);
  await quicken(null);
  const since = Date.now();
  await page.evaluate(() => { const { journey } = window.__ARRAKIS__; journey.azimuth += journey.report.bearing; });
  const beside = await read();
  say(told && flew && came && beside.away > 11 && beside.near, `called from ${afar} m away, it comes by itself and lands in front of its visitor, ${beside.away.toFixed(0)} m from them${told && flew && came && beside.near ? '' : ` (told ${told}, flew ${flew}, came ${came}, near ${beside.near}, boards ${beside.boards}, saddle ${beside.saddle}, landed ${beside.landed}, coming ${beside.coming})`}`);
  await page.waitForTimeout(800);
  await shot('called');

  // ---- a pause, then back to the guided visit
  if (phone) await push('Pause');
  else await page.keyboard.press('Escape');
  await button('Reprendre').waitFor({ timeout: 8000 });
  await page.waitForTimeout(1500);
  const still = await level();
  // a landing leaves fourteen seconds of calm; a machine that needed longer to come this far may already be in the next gust
  const calm = Date.now() - since < 11000;
  say((await page.evaluate(() => window.__ARRAKIS__.paused)) && still > -72 && (!calm || still < wind - 10), `a pause stops the journey, not the wind, which ${calm ? 'has calmed down since the landing' : 'may be rising again'} (${still} dB)`);
  const under = await page.locator('.say').isVisible();
  const over = await page.locator('.pause').evaluate((p) => Math.max(p.scrollHeight - p.clientHeight, p.scrollWidth - p.clientWidth));
  say(!under && over <= 0, 'the words of the pause take the place of the others, and all of them fit');
  await push('Revenir à la visite');
  await page.waitForFunction(() => !window.__ARRAKIS__.playing, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const back = await page.evaluate(() => ({ playing: window.__ARRAKIS__.playing, free: document.documentElement.classList.contains('playing') }));
  const home = await place();
  const apart = Math.hypot(...home.craft.map((v, i) => v - pass.craft[i]));
  say(!back.playing && !back.free, 'back to the guided visit');
  say(home.seen && apart < 0.01 && Math.abs(home.progress - (phone ? 1 : 2)) < 0.03, `at the same place of it (${home.progress.toFixed(2)}), and the ornithopter is back at its own (${apart.toFixed(3)} m away)`);
  await shot('back');
  const empty = await page.evaluate(`window.__ARRAKIS__.stop(); (${holes})(45)`);
  say(empty <= 2, `the sand has no hole (45 places, ${empty} empty pixels in the worst picture)`);
  say(!errors.length, `no error in the console ${errors.join(' | ').slice(0, 400)}`);
  await browser.close();
}

/** For those who asked their machine to move less: no way to travel, one opens one's eyes in front of the craft. */
async function calm() {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 480, height: 270 }, reducedMotion: 'reduce' });
  await page.goto(`${url}?lang=fr&clock=0#play`);
  await page.getByRole('button', { name: 'Entrer', exact: true }).waitFor({ timeout: PATIENCE });
  await page.evaluate(() => {
    const { journey } = window.__ARRAKIS__;
    const seen = (window.__SEEN__ = { pictures: 0, apart: 0, aside: 0 });
    const step = journey.step;
    journey.step = function (...a) {
      step.apply(this, a);
      const { eye, walker, turn, flight } = this;
      seen.pictures++;
      seen.apart = Math.max(seen.apart, eye.distanceTo(walker.position));
      const ahead = eye.clone().set(0, 0, -1).applyQuaternion(turn);
      seen.aside = Math.max(seen.aside, ahead.angleTo(flight.position.clone().sub(eye)) * 57.3);
    };
  });
  await page.getByRole('button', { name: 'Entrer', exact: true }).click();
  await page.waitForFunction(() => window.__SEEN__.pictures > 8, null, { timeout: PATIENCE }).catch(() => {});
  const { pictures, apart, aside } = await page.evaluate(() => window.__SEEN__);
  check(pictures > 8 && apart < 2 && aside < 12, `less movement: one opens one's eyes in front of the craft, and nothing moves (${pictures} pictures, eyes at most ${apart.toFixed(1)} m from one's feet, gaze at most ${aside.toFixed(0)}° from the craft)`);
  // it comes: they are told so, and nothing trembles; when it takes them it is simply dark, and not for long
  await page.waitForFunction(() => window.__ARRAKIS__.journey.hunt, null, { timeout: 240000 }).catch(() => {});
  const under = await page.evaluate(() => {
    const x = window.__ARRAKIS__;
    const { journey } = x;
    const { hunt, report } = journey;
    x.stop();
    const walk = (until) => {
      let t = 0;
      for (; t < 200 && hunt.deed !== until; t += 1 / 30) x.run(1 / 30 - 1e-7, { ahead: 1 }, 1 / 30, 0);
      return t;
    };
    walk('dives');
    x.run(1 / 60, { ahead: 1 }, 1 / 60, 1);
    const seen = { felt: hunt.quake, shown: journey.quake, grains: x.shiver.mesh.visible, told: report.stirs };
    walk('takes');
    let out = false;
    const night = (() => {
      let t = 0;
      for (; t < 20 && hunt.deed === 'takes'; t += 1 / 30) {
        x.run(1 / 30 - 1e-7, {}, 1 / 30, 0);
        out ||= x.gouffre.group.visible;
      }
      return t;
    })();
    return { ...seen, out, night, mode: journey.mode };
  });
  check(under.felt > 0.1 && under.shown === 0 && !under.grains && under.told === 'listens', `less movement: it comes: one is told so, and neither the sand nor the picture trembles (${under.felt.toFixed(2)} for the others)`);
  check(!under.out && under.night < 5 && under.mode === 'walking', `less movement: whoever it takes sees nothing of it, and opens their eyes ${under.night.toFixed(1)} s later`);
  // whoever leaves as it takes them finds everything as new when they come back
  const anew = await page.evaluate(() => {
    const x = window.__ARRAKIS__;
    const { journey } = x;
    const { hunt, walker, flight } = journey;
    hunt.rest();
    for (let t = 0; t < 200 && hunt.deed !== 'takes'; t += 1 / 30) x.run(1 / 30 - 1e-7, { ahead: 1 }, 1 / 30, 0);
    const taken = hunt.deed === 'takes';
    x.leave();
    x.play();
    x.run(0.2, {}, 1 / 30, 0);
    const left = hunt.deed !== 'away' || hunt.dark > 0 || x.gouffre.group.visible || journey.solids.beast !== null;
    walker.place(flight.position.x - 5.2, flight.position.z + 7);
    return { taken, left, mode: journey.mode };
  });
  check(anew.taken && !anew.left && anew.mode === 'walking', 'less movement: whoever leaves as it takes them finds everything as new when they come back');
  // a dive neither shakes nor stretches the picture for them, and nothing streams past: the same picture as a craft no faster than its wings
  const dive = await page.evaluate(() => {
    const x = window.__ARRAKIS__;
    const { journey } = x;
    const { flight } = journey;
    x.stop();
    x.run(0.1, { act: true }, 1 / 60, 0);
    x.run(16, {}, 1 / 60, 0);
    x.run(3, { rise: 1 }, 1 / 60, 0);
    flight.position.y += 300;
    x.run(1 / 60, { swap: true }, 1 / 60, 0);
    x.run(1, {}, 1 / 60, 0);
    journey.pitch = -0.9;
    x.run(4.5, {}, 1 / 60, 0);
    x.run(1 / 60, {}, 1 / 60, 1);
    const seen = { speed: journey.report.speed, folded: flight.power.spread === 0, felt: flight.rush, shown: journey.rush, open: x.camera.fov, air: x.rush.group.visible, trace: x.post.uniforms.uFlow.value.w };
    x.run(0.5, { look: true, turn: 0.05 }, 1 / 60, 0);
    const around = journey.aside.azimuth * 57.3;
    x.run(1 / 60, {}, 1 / 60, 0);
    return { ...seen, around, left: journey.aside.azimuth };
  });
  check(dive.folded && dive.felt > 0.75 && dive.shown === 0 && !dive.air && dive.trace === 0 && dive.open < 56, `less movement: a dive at ${dive.speed.toFixed(0)} km/h, and the picture stays still (${dive.open.toFixed(0)}° wide, nothing streams past)`);
  check(dive.around > 57 && dive.left === 0, `less movement: one looks ${dive.around.toFixed(0)}° aside, and is back behind the craft at once, without a sweep`);
  await browser.close();
}

for (const phone of [false, true]) if (!only || only === (phone ? 'phone' : 'desktop')) await visit(phone);
if (!only || only === 'calm') await calm();
process.exit(failed ? 1 : 0);
