// The three arms one carries on foot. Alone, with the real mouse and the real keys: drawn, shot, aimed, loaded, changed, put away; what
// each is like; the noise, the sounds; the spice, the craft one calls and the sietch, which go before. With thumbs. Then two people,
// each in a browser of their own: what one sees of the other's, what a hit is worth, on them, on their craft, on one's own side.
//   npm run build && npx vite preview --port 4173 &   and   npm --prefix server run dev &
//   then   npm run test:arms [http://127.0.0.1:4173/] [mouse|each|places|thumb|duel|sides]
// Nearly nothing is drawn: the journey runs on its own clock, as fast as it really does; it proves what happens, never how fast it is drawn.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { still } from './still.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://127.0.0.1:4173/';
const only = process.argv[3];
const out = join(dirname(fileURLToPath(import.meta.url)), 'output');
mkdirSync(out, { recursive: true });
const PATIENCE = 90000;
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};
const errors = [];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const until = (page, what, arg, timeout = 60000) => page.waitForFunction(what, arg, { timeout, polling: 60 }).then(() => true, () => false);

async function visitor(who, address, device, look = [0, 0]) {
  const context = await browser.newContext(device);
  await still(context);
  await context.addInitScript((look) => location.protocol !== 'about:' && localStorage.setItem('arrakis-look', JSON.stringify(look)), look);
  await context.addInitScript(() => {
    // what is played, by how long it lasts
    window.__PLAYED__ = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...a) {
      if (this.buffer && !this.loop) window.__PLAYED__.push(this.buffer.duration);
      return start.apply(this, a);
    };
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${who}: ${e}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${who}: ${m.text().slice(0, 300)}`));
  await page.goto(address.includes('clock=') ? address : address.replace('?', '?clock=0&'));
  return page;
}

/** The journey goes on, sixty times per second, with the real hands, or with `window.wish`; nothing is drawn. */
const blind = (page) => page.evaluate(() => {
  const X = window.__ARRAKIS__;
  const J = X.journey;
  X.stop();
  J.hurry();
  J.tremor.most = 0.3; // what lives under the sand stays there
  let last = performance.now();
  window.step = (dt) => {
    X.run(dt, window.wish ? window.wish(dt) : X.hands(dt), dt, 0);
    X.company.eye.copy(J.eye); // nothing is drawn: it is not told otherwise
    X.company.step(dt);
    J.aim(X.camera);
    X.onJourney(J, dt);
  };
  window.beat = setInterval(() => {
    const now = performance.now();
    for (let left = Math.min((now - last) / 1000, 0.5); left > 0.004; left -= 0.05) window.step(Math.min(left, 0.05));
    last = now;
  }, 16);
});
const state = (page) => page.evaluate(() => {
  const { arms: A, guns, harm, tremor, report, fov, azimuth, pitch } = window.__ARRAKIS__.journey;
  return { kind: A.kind, drawn: A.drawn, out: A.out, aim: A.aim, shots: A.shots, rounds: A.rounds[A.kind], loading: A.loading, on: A.sight.on, friend: A.sight.friend, peace: A.peace, bolts: guns.bolts.bolts.length, blocked: guns.blocked, noise: tremor.noise, falls: harm.falls, felled: harm.out !== null, hurt: harm.hurt, mode: report.mode, speed: report.speed, fov, azimuth, pitch };
});
const says = (page) => page.evaluate(() => [...document.querySelectorAll('.say > *')].map((e) => e.textContent).join(' | '));
/** One picture, and what is written over it. */
async function photo(page, name) {
  await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    clearInterval(window.beat);
    X.run(1 / 60, {}, 1 / 60, 2);
  });
  await page.screenshot({ path: join(out, `${name}.png`) });
}

/** Everything is there: what still comes stops the page for a moment now and then, and a short press on a key would become a long one. */
const SETTLED = () => window.__ARRAKIS__.journey.arms?.ready && window.__ARRAKIS__.site && window.__ARRAKIS__.company.folk;

/** Without a graphics card the last pictures are still being prepared long after they came, and every key waits for them: nothing is asked before a key that does nothing goes through at once, three times. */
async function answers(page) {
  const from = Date.now();
  for (let quick = 0; quick < 3 && Date.now() - from < PATIENCE; ) {
    const t = Date.now();
    await page.keyboard.press('F9');
    quick = Date.now() - t < 200 ? quick + 1 : 0;
    await page.waitForTimeout(150);
  }
}

/** Alone, on the sand, far enough from the craft, an arm at hand. */
async function alone(who, lang, device, word) {
  const page = await visitor(who, `${url}?lang=${lang}&clock=0#play`, device);
  const enter = page.getByRole('button', { name: word, exact: true }).first();
  await enter.waitFor({ timeout: PATIENCE });
  await until(page, () => window.__ARRAKIS__?.journey, null, PATIENCE);
  await (device.hasTouch ? enter.tap() : enter.click());
  await until(page, () => window.__ARRAKIS__.playing, null, PATIENCE);
  await page.evaluate(() => window.__ARRAKIS__.stop()); // without a graphics card, a large picture takes a second: what is still to come would wait for it
  check(await until(page, () => window.__ARRAKIS__.journey.arms?.ready && window.__ARRAKIS__.company.own.figure.ready, null, PATIENCE), 'the three arms come by themselves');
  await until(page, SETTLED, null, 2 * PATIENCE);
  await answers(page);
  await blind(page);
  await page.evaluate(() => {
    const J = window.__ARRAKIS__.journey;
    const { x, z } = J.flight.position;
    J.walker.place(x + 160, z);
    J.pitch = -0.12;
  });
  await page.waitForTimeout(300);
  return page;
}
const drawn = (page) => until(page, () => window.__ARRAKIS__.journey.arms.drawn && window.__ARRAKIS__.journey.arms.out === 1, null, 5000);
/** The sounds of the arms, by how long they last, seconds: no two alike. */
const SOUNDS = { shot: 0.856, cloth: 0.556, free: 0.108, slide: 0.22, home: 0.339, back: 0.234, snap: 0.461, wakes: 1.069, shell: 0.311, thud: 0.659 };
const heard = (page, since, what) => page.evaluate(([n, long]) => window.__PLAYED__.slice(n).filter((d) => Math.abs(d - long) < 0.006).length, [since, SOUNDS[what]]);

/** Alone, with a mouse and keys. */
async function mouse() {
  const page = await alone('mouse', 'en', { viewport: { width: 900, height: 620 } }, 'Enter');
  await until(page, () => document.pointerLockElement);
  await until(page, () => /Take your weapon/.test(document.querySelector('.say').textContent), null, 60000); // a pocket of spice that has just burst open is told of first
  const how = await says(page);
  check(/1 2 3Take your weapon in hand/.test(how) && !/RCall/.test(how), `one is told how, one thing at a time: ${how}`);
  check(await until(page, () => /RCall/.test(document.querySelector('.say').textContent), null, 60000), `and, when its turn comes, that the craft can be called: ${await says(page)}`);
  check((await state(page)).drawn === false, 'until then it is on one\u2019s back');
  await page.mouse.move(450, 300);
  await page.mouse.down();
  await page.waitForTimeout(300);
  check((await state(page)).shots === 0, 'and nobody shoots');
  await page.mouse.up();
  const played = await page.evaluate(() => window.__PLAYED__.length);
  await page.keyboard.press('Digit1');
  check((await drawn(page)) && (await page.evaluate(() => window.__ARRAKIS__.journey.arms.kind)) === 'breaker', '1, and the first one is in one\u2019s hands');
  await page.waitForTimeout(150);
  check((await page.locator('.reticle.is-out').count()) === 1 && /The Breaker\s*30/.test(await page.locator('.rounds').textContent()), `where it shoots, and what is in it: ${await page.locator('.rounds').textContent()}`);
  const fire = await until(page, () => /Fire/.test(document.querySelector('.say').textContent), null, 60000);
  check(fire && (await until(page, () => /Hold to aim/.test(document.querySelector('.say').textContent), null, 60000)), `one is told what to do with it, one thing after the other: ${await says(page)}`);
  const seen = await page.evaluate(() => {
    const { figure: f, armed } = window.__ARRAKIS__.company.own;
    // the hollow of each hand, where it is and where it should be
    const far = [0, 1].map((side) => {
      const v = f.waist.clone();
      return f.fremen.fingers.hollow(side, v).distanceTo(f.hands[side].at.clone().applyMatrix4(f.m));
    });
    return { armed, far };
  });
  check(seen.armed && seen.far.every((d) => d < 0.03), `one\u2019s own hands hold it (${seen.far.map((d) => d.toFixed(2)).join(', ')} m)`);

  // held, it goes on: the button is let go with the very first shot, however slow this machine is
  await page.evaluate(() => {
    addEventListener('pointerdown', (e) => {
      const { arms } = window.__ARRAKIS__.journey;
      const shoot = arms.onShot;
      arms.onShot = (...told) => {
        arms.onShot = shoot;
        shoot?.(...told);
        dispatchEvent(new PointerEvent('pointerup', { pointerId: e.pointerId, pointerType: 'mouse', button: 0, clientX: e.clientX, clientY: e.clientY }));
      };
    }, { once: true, capture: true });
  });
  await page.mouse.down();
  await until(page, () => window.__ARRAKIS__.journey.arms.shots >= 3, null, 4000);
  await page.mouse.up();
  await page.waitForTimeout(700);
  const burst = await state(page);
  check(burst.shots === 3 && burst.rounds === 27, `one press, three shots (${burst.shots})`);
  check((await heard(page, played, 'shot')) >= 3, 'three blows');
  await page.waitForTimeout(500);
  check((await heard(page, played, 'shell')) >= 1, 'and what is left of the rounds falls in the sand');
  check(await until(page, () => window.__ARRAKIS__.journey.guns.smoke.puffs.length > 0, null, 3000), 'the sand jumps where they end');
  await page.keyboard.down('KeyF');
  check(await until(page, () => window.__ARRAKIS__.journey.arms.shots >= 9, null, 4000), 'the F key does the same, again and again as long as it is held');
  await page.keyboard.up('KeyF');
  await page.waitForTimeout(300);

  // in a browser that plays no sound, nobody listens to the arms
  await page.evaluate(() => {
    const { arms, guns } = window.__ARRAKIS__.journey;
    guns.bolts.clear();
    window.listens = arms.onShot;
    arms.onShot = null;
  });
  await page.keyboard.down('KeyF');
  check(await until(page, () => window.__ARRAKIS__.journey.guns.bolts.bolts.length > 0, null, 3000), 'without any sound, what one shoots still leaves');
  await page.keyboard.up('KeyF');
  await page.evaluate(() => void (window.__ARRAKIS__.journey.arms.onShot = window.listens));
  await page.waitForTimeout(300);

  const wide = (await state(page)).fov;
  await page.mouse.down({ button: 'right' });
  check(await until(page, () => window.__ARRAKIS__.journey.arms.aim === 1, null, 3000), 'the right button brings it to one\u2019s eye');
  await page.waitForTimeout(150);
  const near = (await state(page)).fov;
  check(near < 0.85 * wide, `nearer: ${wide.toFixed(0)} degrees, then ${near.toFixed(0)}`);
  check((await page.locator('.reticle.is-aimed').count()) === 1, 'one looks along it: no marks any more');
  await page.mouse.up({ button: 'right' });
  check(await until(page, () => window.__ARRAKIS__.journey.arms.aim === 0, null, 3000), 'let go, it comes down');

  const some = (await state(page)).rounds;
  const before = await page.evaluate(() => window.__PLAYED__.length);
  await page.keyboard.press('KeyQ');
  check(await until(page, () => window.__ARRAKIS__.journey.arms.loading !== null, null, 2000), `Q loads it again, before it is empty (${some} left)`);
  await page.mouse.down();
  await page.waitForTimeout(300);
  check((await state(page)).rounds === some, 'nothing leaves it meanwhile');
  await page.mouse.up();
  check(await until(page, () => window.__ARRAKIS__.journey.arms.rounds.breaker === 30 && window.__ARRAKIS__.journey.arms.loading === null, null, 6000), 'thirty again');
  const missed = [];
  for (const what of Object.keys(SOUNDS)) if (what !== 'shot' && what !== 'shell' && !(await heard(page, before, what))) missed.push(what);
  check(!missed.length, `each thing one does to it is heard, and what one throws away as it falls${missed.length ? `: not ${missed.join(', ')}` : ''}`);

  await page.keyboard.press('Digit2');
  check(await until(page, () => window.__ARRAKIS__.journey.arms.kind === 'needle' && window.__ARRAKIS__.journey.arms.out === 1, null, 6000), '2, and one holds the second one');
  await page.mouse.wheel(0, 120);
  check(await until(page, () => window.__ARRAKIS__.journey.arms.kind === 'rattle' && window.__ARRAKIS__.journey.arms.out === 1, null, 6000), 'the wheel does it too');
  await page.waitForTimeout(500);
  await page.mouse.wheel(0, -120);
  check(await until(page, () => window.__ARRAKIS__.journey.arms.kind === 'needle' && window.__ARRAKIS__.journey.arms.out === 1, null, 6000), 'and back');
  const holds = (kind) => until(page, (k) => window.__ARRAKIS__.journey.arms.kind === k && window.__ARRAKIS__.journey.arms.out === 1, kind, 6000);
  await page.keyboard.press('Digit3');
  check(await holds('rattle'), '3, and one holds the third one');
  await page.keyboard.press('Digit3');
  check(await until(page, () => !window.__ARRAKIS__.journey.arms.drawn && window.__ARRAKIS__.journey.arms.out === 0, null, 6000), '3 again, and it is on one\u2019s back');
  await page.keyboard.press('Digit2');
  check(await holds('needle'), '2, and from there one takes the second one at once');
  await page.keyboard.press('KeyX');
  await page.keyboard.press('KeyG');
  await page.waitForTimeout(600);
  check(await holds('needle'), 'the keys of before do nothing any more');
  await page.keyboard.press('KeyV');
  check(await until(page, () => window.__ARRAKIS__.journey.arms.glass > 0.9, null, 3000), 'V, once: one looks through the glass, without holding anything');
  await page.waitForTimeout(150);
  check((await page.evaluate(() => +document.querySelector('.glass').style.opacity)) > 0.9 && (await state(page)).fov < 12, `far away comes near (${(await state(page)).fov.toFixed(1)} degrees)`);
  await photo(page, 'arms_glass');
  await page.context().close();
}

/** What each of them is like, step by step. */
async function each() {
  const page = await alone('each', 'en', { viewport: { width: 640, height: 400 } }, 'Enter');
  const found = await page.evaluate(() => {
    clearInterval(window.beat);
    const X = window.__ARRAKIS__;
    const J = X.journey;
    const A = J.arms;
    const DT = 1 / 60;
    const run = (s, w = {}) => {
      for (let t = 0; t < s; t += DT) {
        X.run(DT, typeof w === 'function' ? w() : w, DT, 0);
        X.company.step(DT);
        if (typeof w !== 'function') w = { ...w, arm: false, next: false, load: false };
      }
    };
    run(2, { arm: true });
    const all = {};
    for (const kind of ['breaker', 'needle', 'rattle']) {
      for (let i = 0; i < 4 && A.kind !== kind; i++) run(3, { next: true });
      run(3);
      const r = { hip: A.stray };
      J.pitch = -0.1;
      let [n, noise, pitch, top] = [A.shots, 0, J.pitch, J.pitch];
      run(1, () => ((noise = Math.max(noise, J.tremor.noise)), (top = Math.max(top, J.pitch)), { fire: true }));
      Object.assign(r, { second: A.shots - n, noise, up: top - pitch, more: A.stray });
      run(3);
      J.pitch = -0.1;
      run(2, { look: true });
      r.aimed = A.stray;
      r.nearer = A.zoom;
      const sway = [];
      run(3, () => (sway.push(Math.hypot(A.sway.turn, A.sway.tilt)), { look: true }));
      r.sways = Math.max(...sway);
      run(1, { look: true, fast: true });
      sway.length = 0;
      run(2, () => (sway.push(Math.hypot(A.sway.turn, A.sway.tilt)), { look: true, fast: true }));
      r.held = Math.max(...sway);
      const [x, z] = [J.walker.position.x, J.walker.position.z];
      run(2, { look: true, fast: true, ahead: 1 });
      r.walks = Math.hypot(J.walker.position.x - x, J.walker.position.z - z) / 2;
      run(1);
      // until nothing is left, and one more moment
      n = A.shots;
      A.rounds[kind] = 2;
      let i = 0;
      run(4, () => ({ fire: !A.loading && A.rounds[kind] <= 2 && ++i % 4 < 2 }));
      r.empty = A.loading !== null || A.rounds[kind] === A.rules.holds;
      run(5);
      r.full = A.rounds[kind] === A.rules.holds;
      // loaded by hand, picture by picture: what falls, what each hand holds, and that the ember goes down and comes back
      const { figure: f, bearing } = X.company.own;
      const { shells, stores } = X.litter;
      const v = f.waist.clone();
      X.litter.clear();
      const before = shells.length + stores.filter((s) => s.there).length;
      run(0.2);
      n = A.shots;
      while (A.shots < n + 2 && i++ < 900) run(DT, { fire: i % 90 < 45 });
      run(3);
      r.shells = [before, shells.length, A.shots - n];
      r.lies = shells.filter((s) => s.lies && Math.abs(s.at.y - X.desert.land.height(s.at.x, s.at.z)) < 0.05).length;
      r.thrown = -stores.filter((s) => s.there).length;
      A.rounds[kind] = 1;
      run(0.1);
      r.low = A.charge;
      Object.assign(r, { gone: 0, off: 0, stages: 0 });
      run(DT, { load: true });
      for (let k = 0; A.loading !== null && k < 600; k++) {
        run(DT);
        r.stages++;
        if (bearing.gone) r.gone++;
        for (const side of [0, 1]) r.off = Math.max(r.off, f.fremen.fingers.hollow(side, v).distanceTo(f.hands[side].at.clone().applyMatrix4(f.m)));
      }
      run(0.5);
      r.thrown += stores.filter((s) => s.there).length;
      r.high = A.charge;
      all[kind] = r;
    }
    const [x, z] = [J.walker.position.x, J.walker.position.z];
    run(2, { fast: true, ahead: 1 });
    all.runs = Math.hypot(J.walker.position.x - x, J.walker.position.z - z) / 2;
    all.low = A.low;
    return all;
  });
  const { breaker: b, needle: n, rattle: r } = found;
  check(b.second >= 8 && b.second <= 11 && n.second === 1 && r.second >= 14 && r.second <= 18, `in a second, the button held: ${b.second}, ${n.second}, ${r.second} shots`);
  check(n.up > (2 * b.up) / b.second && b.up > 0.005 && r.up > 0.005, `they throw the gaze up: ${[b, n, r].map((k) => k.up.toFixed(3)).join(', ')}`);
  check(n.aimed < b.aimed && b.aimed < r.aimed && [b, n, r].every((k) => k.aimed < k.hip) && r.more > r.hip, `aimed, they stray less: ${[b, n, r].map((k) => `${(1000 * k.hip).toFixed(1)} then ${(1000 * k.aimed).toFixed(1)}`).join(', ')} thousandths`);
  check(n.nearer > 6 && b.nearer < 2 && r.nearer < b.nearer, 'one of them only has a glass');
  check(n.sways > 0.001 && n.held < 0.45 * n.sways, `it wanders, less while one holds one\u2019s breath (${(1000 * n.sways).toFixed(2)}, ${(1000 * n.held).toFixed(2)})`);
  check(b.walks < found.runs / 1.8 && n.walks < b.walks && found.low > 0.8, `whoever aims walks slowly, whoever runs lowers it (${b.walks.toFixed(1)}, ${n.walks.toFixed(1)}, then ${found.runs.toFixed(1)} m/s)`);
  check([b, n, r].every((k) => k.empty && k.full), 'empty, each is loaded again by itself');
  check([b, n, r].every((k) => k.noise > 0.12) && r.noise < b.noise, `it is heard under the sand (${[b, n, r].map((k) => k.noise.toFixed(2)).join(', ')})`);
  const three = [b, n, r];
  check(three.every((k) => k.shells[0] === 0 && k.shells[1] === k.shells[2] && k.lies === k.shells[2]), `each round leaves something, that lies on the sand (${three.map((k) => `${k.lies} lie there of ${k.shells[1]}, for ${k.shells[2]} shots`).join(', ')})`);
  check(three.every((k) => k.thrown === 1 && k.gone > 5 && k.gone < k.stages), `loaded, what is empty is thrown away, and another put in (${three.map((k) => `${k.gone} of ${k.stages} pictures without`).join(', ')})`);
  check(three.every((k) => k.off < 0.06), `both hands do it, never further than ${(100 * Math.max(...three.map((k) => k.off))).toFixed(1)} cm from what they hold`);
  check(three.every((k) => k.low < 0.3 && k.high === 1), 'the ember in it goes down with the rounds, and comes back');
  await page.context().close();
}

/** What goes before it: the spice, the craft, the sietch. */
async function places() {
  const page = await alone('places', 'fr', { viewport: { width: 640, height: 400 } }, 'Entrer');
  await until(page, () => window.__ARRAKIS__.site, null, PATIENCE);
  await page.keyboard.press('Digit1');
  await drawn(page);
  await page.keyboard.press('KeyR');
  check(await until(page, () => window.__ARRAKIS__.journey.report.coming, null, 4000), 'R still calls the craft, the arm in one\u2019s hands');
  check(await until(page, () => window.__ARRAKIS__.journey.report.near || !window.__ARRAKIS__.journey.report.coming, null, 60000), 'it comes');
  await page.evaluate(() => {
    const J = window.__ARRAKIS__.journey;
    const { x, z } = J.flight.position;
    J.walker.place(x + 9, z + 6);
  });
  await until(page, () => /Monter à bord/.test(document.querySelector('.say').textContent), null, 5000);
  check(/Monter à bord/.test(await says(page)), `beside it one is told how to step aboard: ${await says(page)}`);
  await page.keyboard.press('KeyE');
  check(await until(page, () => window.__ARRAKIS__.journey.mode === 'boarding' && !window.__ARRAKIS__.journey.arms.drawn, null, 5000), 'aboard, it is on one\u2019s back again');
  const there = await page.evaluate(() => {
    clearInterval(window.beat);
    const X = window.__ARRAKIS__;
    const J = X.journey;
    const run = (s, w = {}) => {
      for (let t = 0; t < s; t += 0.05) {
        X.run(0.05, w, 0.05, 0);
        X.company.step(0.05);
        X.onJourney(J, 0.1);
        w = { ...w, arm: false, act: false };
      }
    };
    run(12);
    run(0.05, { act: true });
    run(6);
    const r = { back: J.mode };
    // the spice at one's feet
    J.walker.place(-1500, -1900);
    run(1, { arm: true });
    r.taken = J.arms.drawn;
    run(1.5, { act: true });
    r.kneels = J.mode;
    r.laid = !J.arms.drawn;
    const shots = J.arms.shots;
    run(1, { fire: true });
    r.rakes = J.arms.shots === shots;
    run(1.5, { act: true });
    // between the walls
    run(1.2, { arm: true });
    r.again = J.arms.drawn;
    if (!X.site.on) X.site.set(true, X.renderer, X.desert.shades); // it waits until one looks elsewhere
    J.walker.place(...X.site.walk.world(-1, 100));
    run(1.5);
    r.home = J.report.home;
    r.peace = !J.arms.drawn;
    r.says = document.querySelector('.say').textContent;
    run(0.2, { arm: true });
    r.stays = !J.arms.drawn;
    run(0.5, { fire: true });
    r.silent = J.arms.shots === shots;
    return r;
  });
  check(there.taken && there.kneels === 'kneeling' && there.laid && there.rakes, `down on one\u2019s heels the hand is free, and the button is for the spice (${there.kneels})`);
  check(there.again && there.home && there.peace && there.stays && there.silent, `in the sietch it stays on one\u2019s back (${JSON.stringify(there)})`);
  await page.waitForTimeout(100);
  check(/en paix/.test(there.says) || (await until(page, () => /en paix/.test(document.querySelector('.say').textContent), null, 5000)), 'and one is told why');
  await page.context().close();
}

/** Alone, with two thumbs. */
async function thumb() {
  const page = await alone('thumb', 'fr', { viewport: { width: 740, height: 360 }, isMobile: true, hasTouch: true }, 'Entrer');
  const draw = page.getByRole('button', { name: 'Prendre son arme en main', exact: true });
  await draw.waitFor({ timeout: 8000 });
  await draw.tap();
  check(await drawn(page), 'a button takes it');
  await page.waitForTimeout(200);
  const all = await page.locator('.thumbs button, .rounds').evaluateAll((all) => all.map((b) => [b.getAttribute('aria-label'), b.getBoundingClientRect().toJSON()]));
  check(all.length === 7 && all.every(([, r]) => r.top >= 0 && r.right <= 740 && r.bottom <= 360), `seven buttons, all on the screen: ${all.map(([n]) => n).join(', ')}`);
  check(all.every(([, r], i) => all.every(([, q], j) => i === j || r.right <= q.left || q.right <= r.left || r.bottom <= q.top || q.bottom <= r.top)), 'none over another');
  const hand = await page.context().newCDPSession(page);
  const touch = (type, x, y) => hand.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  const box = await page.getByRole('button', { name: 'Tirer' }).boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const before = (await state(page)).azimuth;
  await touch('touchStart', x, y);
  await page.waitForTimeout(500);
  const held = await state(page);
  for (let i = 1; i <= 8; i++) await touch('touchMove', x - 9 * i, y - i);
  await page.waitForTimeout(500);
  const slid = await state(page);
  await touch('touchEnd');
  check(held.shots >= 3 && slid.shots > held.shots && slid.azimuth - before < -0.1, `a thumb shoots (${held.shots}), goes on as it slides (${slid.shots}), and aims (${(slid.azimuth - before).toFixed(2)})`);
  await page.getByRole('button', { name: 'Maintenir pour viser' }).tap();
  check(await until(page, () => window.__ARRAKIS__.journey.arms.aim === 1, null, 3000), 'a tap on the eye aims');
  await page.getByRole('button', { name: 'Maintenir pour viser' }).tap();
  check(await until(page, () => window.__ARRAKIS__.journey.arms.aim === 0, null, 3000), 'another one, and it comes down');
  await page.locator('.rounds').tap();
  check(await until(page, () => window.__ARRAKIS__.journey.arms.loading !== null, null, 2000), 'a tap on what is left loads it');
  await page.locator('.thumbs .middle').tap();
  check(await until(page, () => window.__ARRAKIS__.journey.arms.kind === 'needle' && window.__ARRAKIS__.journey.arms.out === 1, null, 6000), 'the two arrows change it');
  await photo(page, 'arms_thumb');
  await page.context().close();
}

/** Two people in one desert, on foot, so many metres from one another, nothing between them. */
async function pair(cloaks, far) {
  const small = { viewport: { width: 640, height: 400 } };
  const enter = async (page, name) => {
    const open = page.getByRole('button', { name: 'Play with friends' });
    await open.waitFor({ timeout: PATIENCE });
    await until(page, () => !document.querySelector('.ways button:disabled') && window.__ARRAKIS__?.journey, null, PATIENCE);
    await open.click();
    await page.getByLabel('Your name').fill(name);
    const link = page.getByLabel('Link to this desert');
    const address = (await link.count()) ? await link.inputValue() : null;
    await page.getByRole('button', { name: 'Enter together' }).click();
    await until(page, () => window.__ARRAKIS__.playing, null, PATIENCE);
    await page.evaluate(() => window.__ARRAKIS__.stop());
    await until(page, SETTLED, null, 2 * PATIENCE);
    await answers(page);
    await blind(page);
    return address;
  };
  const a = await visitor('Liet', `${url}?lang=en&clock=0&rooms#play`, small, [0, cloaks[0]].flat());
  const link = await enter(a, 'Liet');
  const b = await visitor('Chani', link.replace('?', '?lang=en&'), small, [1, cloaks[1]].flat());
  await enter(b, 'Chani');
  const met = () => [...window.__ARRAKIS__.company.guests.values()].some((g) => g.shown);
  check((await until(a, met)) && (await until(b, met)), 'two people are in one desert');
  const spot = await a.evaluate((far) => {
    const J = window.__ARRAKIS__.journey;
    const { x, z } = J.flight.position;
    J.walker.place(x + 400, z);
    window.step(0.05);
    const way = J.eye.clone();
    for (let i = 0; i < 72; i++) {
      const t = (i * Math.PI) / 36;
      const [bx, bz] = [x + 400 + far * Math.sin(t), z - far * Math.cos(t)];
      way.set(bx, window.__ARRAKIS__.desert.land.height(bx, bz) + 1.1, bz).sub(J.eye);
      const long = way.length();
      if (J.guns.sees(J.eye, way.normalize(), long) >= long - 0.1) return [bx, bz];
    }
    return [x + 400 + far, z];
  }, far);
  await b.evaluate(([x, z]) => window.__ARRAKIS__.journey.walker.place(x, z), spot);
  await a.waitForTimeout(1200);
  return [a, b];
}
/** They keep the other one in their sight, so high over their waist, or their craft, and shoot or not. */
const hunts = (page, fires, high = 0, craft = false) => page.evaluate(([fires, high, craft]) => {
  const X = window.__ARRAKIS__;
  const J = X.journey;
  window.fires = fires;
  window.wish = () => {
    const g = [...X.company.guests.values()][0];
    if (!g) return {};
    const [e, t] = [J.eye, craft ? g.craft.group.position : g.figure.waist];
    const off = Math.atan2(t.x - e.x, e.z - t.z) - J.azimuth;
    const turn = Math.atan2(Math.sin(off), Math.cos(off));
    const tilt = Math.atan2(t.y + high - e.y, Math.hypot(t.x - e.x, t.z - e.z)) - J.pitch;
    const z = J.arms.zoom;
    return { turn: 0.5 * z * turn, tilt: 0.5 * z * tilt, look: true, fast: true, fire: window.fires && J.arms.aim === 1 && Math.abs(turn) < 0.0015 && Math.abs(tilt) < 0.0015 && Math.floor(performance.now() / 120) % 2 === 0 };
  };
}, [fires, high, craft]);
const take = (page, kind) => page.evaluate((kind) => {
  const { arms } = window.__ARRAKIS__.journey;
  const was = window.wish;
  let once = true;
  window.wish = () => {
    const w = !arms.drawn ? { arm: once } : arms.kind !== kind && arms.out === 1 ? { next: true } : {};
    once = false;
    return w;
  };
  return new Promise((done) => {
    const id = setInterval(() => {
      if (arms.kind !== kind || arms.out < 1 || !arms.drawn) return;
      clearInterval(id);
      window.wish = was ?? (() => ({}));
      done(true);
    }, 30);
  });
}, kind);
const news = (page, what) => until(page, (what) => document.querySelector('.news')?.textContent === what, what, 20000);

/** One hits the other, with each of the three; and their craft. */
async function duel() {
  const [a, b] = await pair([[3, 0], [1, 1]], 60); // red and white, each on their own side
  const guest = () => {
    const [g] = window.__ARRAKIS__.company.guests.values();
    return { armed: g.armed, out: g.carried.out, shown: g.figure.arm.group.visible, shots: g.carried.shots };
  };
  await take(b, 'rattle');
  check(await until(a, () => { const [g] = window.__ARRAKIS__.company.guests.values(); return g.armed?.kind === 'rattle' && g.armed.drawn && g.carried.out > 0.9; }, null, 8000), `one sees which arm the other takes (${JSON.stringify(await a.evaluate(guest))})`);
  await b.evaluate(() => (window.wish = () => ({ arm: window.__ARRAKIS__.journey.arms.drawn })));
  check(await until(a, () => { const [g] = window.__ARRAKIS__.company.guests.values(); return g.armed && !g.armed.drawn && g.carried.out === 0 && g.figure.arm.group.visible; }, null, 8000), 'put away, it is on their back');
  await take(a, 'needle');
  await hunts(a, true);
  check(await until(a, () => document.querySelector('.reticle').classList.contains('is-foe'), null, 15000), 'the sight says that someone is in it');
  check(await until(b, () => { const [g] = window.__ARRAKIS__.company.guests.values(); return g.armed?.kind === 'needle' && g.carried.shots >= 1; }, null, 15000), 'the other one sees them shoot');
  check(await until(b, () => window.__ARRAKIS__.journey.harm.falls === 1, null, 20000), 'two rounds of the needle, and it gets dark');
  const shot = await state(a);
  await a.evaluate(() => (window.fires = false));
  check(shot.shots === 2, `after ${shot.shots} shots, sixty metres away`);
  const told = await Promise.all([news(a, 'You shot down Chani'), news(b, 'Liet shot you down')]);
  check(told.every(Boolean), `both are told (${told.join(', ')})`);
  check(await until(b, () => window.__ARRAKIS__.journey.harm.out === null && window.__ARRAKIS__.journey.report.away < 40, null, 12000), 'they open their eyes, their craft beside them');
  // out in the open, wherever they woke
  const [x, z] = await b.evaluate(() => { const J = window.__ARRAKIS__.journey; J.flight.park(J.place.x, J.place.z, J.place.heading); return [J.place.x, J.place.z]; });
  // their craft, now, which one of the others would bring down in fourteen
  await a.evaluate(([x, z]) => {
    const J = window.__ARRAKIS__.journey;
    J.walker.place(x + 45, z);
  }, [x, z]);
  await b.evaluate(() => {
    const J = window.__ARRAKIS__.journey;
    J.harm.safe = 0;
    J.walker.place(J.flight.position.x - 60, J.flight.position.z - 40);
  });
  await take(a, 'breaker');
  await hunts(a, true, 0.4, true);
  check(await until(b, () => window.__ARRAKIS__.journey.harm.hurt > 0.05, null, 20000), 'a craft feels it too');
  const [sent, hurt] = [(await state(a)).shots - 2, (await state(b)).hurt];
  check(hurt < 0.4 && hurt <= (sent * 0.25) / 14 + 0.05, `but little: ${sent} shots, ${(100 * hurt).toFixed(0)} % of what it bears`);
  await a.evaluate(() => (window.fires = false));
  await Promise.all([photo(a, 'arms_duel_a'), photo(b, 'arms_duel_b')]);
  await Promise.all([a.context().close(), b.context().close()]);
}

/** Two of the same side. */
async function sides() {
  const [a, b] = await pair([4, 1], 25);
  await take(a, 'rattle');
  await hunts(a, true);
  check(await until(a, () => document.querySelector('.reticle').classList.contains('is-friend'), null, 15000), 'a cloak of the same side: the sight says so');
  check(await until(a, () => window.__ARRAKIS__.journey.guns.blocked > 0, null, 20000), 'four hits, and one\u2019s arms are blocked');
  await a.waitForTimeout(300);
  const { shots, blocked } = await state(a);
  await a.waitForTimeout(900);
  check((await state(a)).shots === shots && blocked > 10, `they do not shoot any more, for ${blocked.toFixed(0)} s`);
  check(await until(a, () => /Guns blocked, \d+ s/.test(document.querySelector('.say').textContent), null, 5000), 'one is told for how long');
  check(await news(a, 'You shoot at your own side: everyone knows'), 'and that everyone knows');
  check(await until(b, () => document.querySelector('.names p')?.classList.contains('is-traitor'), null, 8000), 'the one who was hit sees who did it');
  await Promise.all([a.context().close(), b.context().close()]);
}

const parts = { mouse, each, places, thumb, duel, sides };
for (const [name, part] of Object.entries(parts)) {
  if (only && only !== name) continue;
  const since = Date.now();
  await part().catch((e) => check(false, `${name}: ${e.message}`));
  console.log(`     ${name}: ${((Date.now() - since) / 1000).toFixed(0)} s`);
}
check(errors.length === 0, `nothing went wrong on the pages${errors.length ? `:\n${errors.join('\n')}` : ''}`);
await browser.close();
process.exit(failed ? 1 : 0);
