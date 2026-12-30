// The guns of the ornithopter. Alone: the mouse, a key, a thumb; the sight, the heat, the sand that jumps, the noise under it,
// the sound. Then two people in one desert, each in a browser of their own: one shoots the other down, who smokes, lands
// by themselves, mends and leaves again; on foot; on the same side, where it costs the guns.
//   npm run build && npx vite preview --port 4173 &   and   npm --prefix server run dev &
//   then   npm run test:guns [http://127.0.0.1:4173/] [mouse|thumb|fight|foot|sides]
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
    // what one was told: each sentence stays for a few seconds only, and a busy machine looks too late
    window.__TOLD__ = [];
    new MutationObserver(() => {
      const now = document.querySelector('.news')?.textContent;
      if (now && now !== window.__TOLD__.at(-1)) window.__TOLD__.push(now);
    }).observe(document, { subtree: true, childList: true, characterData: true });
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
/** Aboard, in the air, that high; quicker than it really goes. */
const fly = (page, up = 6) => page.evaluate((up) => {
  const X = window.__ARRAKIS__;
  const J = X.journey;
  const go = (s, w = {}) => X.run(s, w, 0.05, 0);
  go(0.4);
  if (J.mode === 'walking') {
    const { x, z } = J.flight.position;
    J.walker.place(x - 9, z + 6);
    go(0.1);
    go(0.05, { act: true });
  }
  go(14);
  go(up, { rise: 1 });
  return J.report.mode;
}, up);
const state = (page) => page.evaluate(() => {
  const { guns, harm, tremor, report, flight } = window.__ARRAKIS__.journey;
  return { shots: guns.shots, heat: guns.heat, hot: guns.hot, blocked: guns.blocked, on: guns.sight.on, friend: guns.sight.friend, noise: tremor.noise, hurt: harm.hurt, down: harm.down, falls: harm.falls, shame: harm.shame, mode: report.mode, grounded: flight.grounded };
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

/** Alone, with a mouse and keys. */
async function mouse() {
  const page = await visitor('mouse', `${url}?lang=en&clock=0#play`, { viewport: { width: 900, height: 620 } });
  const enter = page.getByRole('button', { name: 'Enter', exact: true }).first();
  await enter.waitFor({ timeout: PATIENCE });
  await until(page, () => window.__ARRAKIS__?.journey, null, PATIENCE);
  await enter.click();
  await until(page, () => window.__ARRAKIS__.playing && document.pointerLockElement);
  await blind(page);
  await page.mouse.move(450, 300);
  await page.mouse.down();
  await page.waitForTimeout(400);
  check((await state(page)).shots === 0, 'on foot nobody shoots');
  await page.mouse.up();
  check((await fly(page, 11)) === 'flying', 'one is in the air');
  await page.waitForTimeout(400);
  check(/Fire/.test(await says(page)), `one is told how: ${await says(page)}`);
  check((await page.evaluate(() => +document.querySelector('.sight').style.opacity)) < 0.05, 'alone, no sight as long as one does not shoot');
  await page.evaluate(() => (window.__ARRAKIS__.journey.pitch = -0.5));
  const played = await page.evaluate(() => window.__PLAYED__.length);
  await page.mouse.down();
  await page.waitForTimeout(1500);
  const held = await state(page);
  check(held.shots >= 8 && held.shots <= 16, `the button held, it shoots: ${held.shots} times in a second and a half`);
  check((await page.evaluate(() => +document.querySelector('.sight').style.opacity)) > 0.8, 'the sight shows where');
  check(await until(page, () => window.__ARRAKIS__.journey.guns.smoke.puffs.some((p) => p.age < 1)), 'the sand jumps where the bolts end');
  check(held.noise > 0.25, `it is heard under the sand (${held.noise.toFixed(2)})`);
  check((await page.evaluate((n) => window.__PLAYED__.slice(n).filter((d) => Math.abs(d - 1.1) < 0.09).length, played)) >= 8, 'and in the air: a blow for each');
  check(await until(page, () => window.__ARRAKIS__.journey.guns.hot, null, 8000), 'too long, and the guns are too hot');
  await page.waitForTimeout(150);
  const hot = await state(page);
  check(/too hot/.test(await says(page)), 'one is told');
  await page.waitForTimeout(700);
  check((await state(page)).shots === hot.shots, 'they wait, the button held or not');
  check(await until(page, (n) => window.__ARRAKIS__.journey.guns.shots > n, hot.shots, 6000), 'then shoot again');
  await page.mouse.up();
  await page.waitForTimeout(200);
  const rest = (await state(page)).shots;
  await page.waitForTimeout(500);
  check((await state(page)).shots === rest, 'let go, they are silent');
  const wakes = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    const now = (what) => {
      J.tremor.rest();
      J.tremor.most = 1;
      let [t, away] = [0, 0];
      for (; t < 60 && J.tremor.heed < 0.34; t += 0.05) {
        X.run(0.05, { ...what(), rise: J.flight.height < 60 ? 1 : 0 }, 0.05, 0);
        away = Math.hypot(J.tremor.source.x - J.flight.position.x, J.tremor.source.z - J.flight.position.z);
      }
      J.tremor.rest();
      J.tremor.most = 0.3;
      return [t, away];
    };
    clearInterval(window.beat);
    const found = [now(() => ({ fire: true, tilt: (-0.35 - J.pitch) * 0.5 })), now(() => ({}))];
    let last = performance.now();
    window.beat = setInterval(() => {
      const at = performance.now();
      for (let left = Math.min((at - last) / 1000, 0.5); left > 0.004; left -= 0.05) window.step(Math.min(left, 0.05));
      last = at;
    }, 16);
    return found;
  });
  check(wakes[0][0] > 8 && wakes[0][0] < 40 && wakes[0][1] > 60 && wakes[1][0] >= 60, `whoever shoots at the sand wakes what is under it, after ${wakes[0][0].toFixed(0)} s, and calls it ${wakes[0][1].toFixed(0)} m away from the craft; up there, silent, nobody does`);
  await page.keyboard.down('KeyF');
  check(await until(page, (n) => window.__ARRAKIS__.journey.guns.shots > n, rest, 6000), 'the F key does the same');
  await page.keyboard.up('KeyF');
  await page.mouse.down({ button: 'right' });
  await page.waitForTimeout(200);
  const right = (await state(page)).shots;
  await page.waitForTimeout(400);
  check((await state(page)).shots === right, 'the right button looks around, it does not shoot');
  await page.mouse.up({ button: 'right' });
  // the first press after a pause only gives the mouse back
  await page.keyboard.press('Escape');
  const paused = await until(page, () => window.__ARRAKIS__.paused || !document.pointerLockElement, null, 4000);
  if (paused && (await page.evaluate(() => window.__ARRAKIS__.paused))) await page.getByRole('button', { name: 'Carry on' }).click();
  await page.waitForTimeout(500);
  check((await state(page)).shots === right, 'coming back from a pause does not shoot');
  await page.keyboard.down('KeyF');
  await page.waitForTimeout(500);
  await photo(page, 'guns_mouse');
  await page.context().close();
}

/** Alone, with two thumbs. */
async function thumb() {
  const page = await visitor('thumb', `${url}?lang=fr&clock=0#play`, { viewport: { width: 740, height: 360 }, isMobile: true, hasTouch: true });
  const enter = page.getByRole('button', { name: 'Entrer', exact: true }).first();
  await enter.waitFor({ timeout: PATIENCE });
  await until(page, () => window.__ARRAKIS__?.journey, null, PATIENCE);
  await enter.tap();
  await until(page, () => window.__ARRAKIS__.playing);
  await blind(page);
  check((await page.locator('.thumbs .fire').count()) === 0, 'no button to shoot with on foot');
  await fly(page, 8);
  const button = page.getByRole('button', { name: 'Tirer' });
  await button.waitFor({ timeout: 8000 });
  check(await until(page, () => /Maintenir le viseur/.test(document.querySelector('.say').textContent), null, 90000), 'in the air there is one, and one is told of it once one knows how to fly');
  const box = await button.boundingBox();
  const others = await page.locator('.thumbs button').evaluateAll((all) => all.map((b) => [b.getAttribute('aria-label'), b.getBoundingClientRect().toJSON()]));
  check(others.length === 5 && others.every(([, r]) => r.top >= 0 && r.right <= 740 && r.bottom <= 360), `five buttons, all on the screen: ${others.map(([n]) => n).join(', ')}`);
  check(others.every(([a, r], i) => others.every(([b, q], j) => i === j || r.right <= q.left || q.right <= r.left || r.bottom <= q.top || q.bottom <= r.top)), 'none over another');
  const hand = await page.context().newCDPSession(page);
  const touch = (type, x, y) => hand.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const before = await page.evaluate(() => window.__ARRAKIS__.journey.azimuth);
  await touch('touchStart', x, y);
  await page.waitForTimeout(700);
  const held = await state(page);
  for (let i = 1; i <= 8; i++) await touch('touchMove', x - 9 * i, y - i);
  await page.waitForTimeout(300);
  const turned = (await page.evaluate(() => window.__ARRAKIS__.journey.azimuth)) - before;
  const slid = await state(page);
  check(held.shots >= 3 && slid.shots > held.shots, `a thumb on it shoots (${held.shots}), and goes on as it slides (${slid.shots})`);
  check(turned < -0.1, `the same thumb aims (${turned.toFixed(2)})`);
  await touch('touchEnd');
  await page.waitForTimeout(200);
  const over = (await state(page)).shots;
  await page.waitForTimeout(400);
  check((await state(page)).shots === over, 'the thumb gone, silence');
  await photo(page, 'guns_thumb');
  await page.context().close();
}

/** Two people in one desert, both in the air, one behind the other. */
async function pair(cloaks) {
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
    await blind(page);
    return address;
  };
  const a = await visitor('Nour', `${url}?lang=en&clock=0&rooms#play`, small, [0, cloaks[0]].flat());
  const link = await enter(a, 'Nour');
  const b = await visitor('Ilan', link.replace('?', '?lang=en&'), small, [1, cloaks[1]].flat());
  await enter(b, 'Ilan');
  const met = () => [...window.__ARRAKIS__.company.guests.values()].some((g) => g.shown);
  check((await until(a, met)) && (await until(b, met)), 'two people are in one desert');
  await Promise.all([fly(a, 7), fly(b, 7)]);
  return [a, b];
}
/** From now on they keep the other one in their sight, and shoot or not. */
const hunts = (page, fires) => page.evaluate((fires) => {
  const X = window.__ARRAKIS__;
  const J = X.journey;
  window.fires = fires;
  window.wish = () => {
    const g = [...X.company.guests.values()][0];
    if (!g || J.mode !== 'flying') return {};
    const e = J.eye;
    const t = g.onFoot ? g.figure.waist : g.craft.group.position;
    const turn = Math.atan2(Math.sin(Math.atan2(t.x - e.x, e.z - t.z) - J.azimuth), Math.cos(Math.atan2(t.x - e.x, e.z - t.z) - J.azimuth));
    const tilt = Math.atan2(t.y - e.y, Math.hypot(t.x - e.x, t.z - e.z)) - J.pitch - 0.06;
    return { turn: 0.3 * turn, tilt: 0.3 * tilt, fire: window.fires && Math.abs(turn) < 0.03 && Math.abs(tilt) < 0.03 };
  };
}, fires);
const news = (page, what) => until(page, (what) => window.__TOLD__.includes(what), what, 20000);

/** One shoots the other down. */
async function fight() {
  // red and white, each on their own side: the colour says nothing of it
  const [a, b] = await pair([[3, 0], [1, 1]]);
  await b.evaluate(() => (window.wish = () => ({})));
  await hunts(a, true);
  check(await until(a, () => window.__ARRAKIS__.journey.guns.sight.on && document.querySelector('.sight').classList.contains('is-foe'), null, 20000), 'the sight says that someone is in it');
  check(await until(b, () => window.__ARRAKIS__.journey.harm.hurt > 0, null, 20000), 'a bolt hits them: they know');
  check(await until(b, () => document.querySelector('.names p.is-traitor')?.textContent.includes('Nour'), null, 6000), 'and see who it was, wherever they look');
  check(await until(b, () => window.__ARRAKIS__.journey.harm.down, null, 20000), 'enough of them, and the craft is brought down');
  await a.evaluate(() => (window.fires = false));
  const [shot, hit] = [await state(a), await state(b)];
  check(hit.falls === 1 && shot.falls === 0 && !shot.down, `after ${shot.shots} shots`);
  const both = await Promise.all([news(a, 'You shot down Ilan'), news(b, 'Nour shot you down')]);
  check(both[0] && both[1], `both are told${both[0] && both[1] ? '' : ` (${JSON.stringify(await Promise.all([a, b].map((p) => p.evaluate(() => window.__TOLD__))))})`}`);
  check(await until(b, () => /it goes down/.test(document.querySelector('.say').textContent), null, 6000), 'whoever is hit is told what happens');
  await b.evaluate(() => (window.wish = () => ({ rise: 1, ahead: 1 })));
  const from = await b.evaluate(() => window.__ARRAKIS__.journey.flight.position.toArray());
  check(await until(b, () => window.__ARRAKIS__.journey.harm.out !== null, null, 40000), 'it falls, whatever one asks, and hits the sand');
  check(await until(a, () => [...window.__ARRAKIS__.company.guests.values()][0].hurt > 0.3, null, 5000), 'the other one sees it smoke');
  const down = await b.evaluate(() => {
    const { harm, flight } = window.__ARRAKIS__.journey;
    return { fate: harm.fate, lies: flight.height, stands: flight.grounded, up: window.__ARRAKIS__.craft.group.matrixWorld.elements[5] };
  });
  down.lies = (await until(b, () => window.__ARRAKIS__.journey.flight.height < 1.6, null, 3000)) ? await b.evaluate(() => window.__ARRAKIS__.journey.flight.height) : down.lies;
  check(down.fate === 'craft' && down.stands && down.lies < 1.6 && down.up < 0.95, `it lies there as it fell, on its side (its heart ${down.lies.toFixed(1)} m over the sand)`);
  check(await until(b, () => /Your swift has crashed/.test(document.querySelector('.say').textContent), null, 4000), 'and they know');
  const woke = (await until(b, () => window.__ARRAKIS__.journey.report.woke, null, 12000)) && (await b.evaluate((from) => {
    const { report, walker, flight, harm, place, site } = window.__ARRAKIS__.journey;
    const due = report.woke === 'hollow' ? site.haven.craft : place;
    return { mode: report.mode, where: report.woke, off: Math.hypot(flight.position.x - due.x, flight.position.z - due.z), far: Math.hypot(walker.position.x - from[0], walker.position.z - from[2]), craft: flight.position.distanceTo(walker.position), up: window.__ARRAKIS__.craft.group.matrixWorld.elements[5], whole: harm.hurt === 0 && !harm.down };
  }, from));
  check(woke && woke.mode === 'walking' && woke.off < 1.5 && woke.craft < 40 && woke.whole, `they open their eyes in the sietch or where it all began, a craft that nothing hurt beside them (${JSON.stringify(woke)})`);
  check(await until(b, () => /You open your eyes/.test(document.querySelector('.say').textContent), null, 6000), 'and are told where');
  await Promise.all([a.context().close(), b.context().close()]);
}

/** The same, on foot. */
async function foot() {
  const [a, b] = await pair([3, 7]);
  await b.evaluate(() => {
    const X = window.__ARRAKIS__;
    window.wish = () => ({});
    X.run(0.05, { land: true }, 0.05, 0);
    for (let t = 0; t < 30 && !X.journey.flight.grounded; t += 0.5) X.run(0.5, {}, 0.05, 0);
    X.run(3, {}, 0.05, 0);
    X.run(0.05, { act: true }, 0.05, 0);
    X.run(6, {}, 0.05, 0);
    // not under the other one: their guns do not look straight down
    const { x, z } = [...X.company.guests.values()][0].craft.group.position;
    X.journey.walker.place(x + 150, z);
  });
  check((await state(b)).mode === 'walking', 'one of them lands, steps out, and walks away');
  await hunts(a, true);
  check(await until(b, () => window.__ARRAKIS__.journey.harm.out !== null, null, 40000), 'three bolts, and they fall');
  const [fell, parts] = await b.evaluate(() => { const J = window.__ARRAKIS__.journey; return [J.walker.position.toArray(), J.parts]; });
  await a.evaluate(() => (window.fires = false));
  check(parts && (await until(b, () => { const X = window.__ARRAKIS__; return X.company.own.parted && X.journey.eye.distanceTo(X.journey.walker.position) > 3; }, null, 6000)), 'their eye leaves their body, and sees it fall');
  check(await until(a, () => { const [g] = window.__ARRAKIS__.company.guests.values(); return g.dying > 0.98 && Math.abs(g.figure.group.matrixWorld.elements[5]) < 0.5; }, null, 6000), 'the other one sees them lie on the sand');
  check((await until(b, () => window.__ARRAKIS__.journey.harm.out === null && window.__ARRAKIS__.journey.harm.safe > 0, null, 9000)) && (await b.evaluate((fell) => {
    const { report, walker: { position: p } } = window.__ARRAKIS__.journey;
    return report.away < 40 && Math.hypot(p.x - fell[0], p.z - fell[2]) > 60;
  }, fell)), 'they open their eyes elsewhere, their craft beside them, and nothing hurts for a while');
  check(await until(a, () => { const [g] = window.__ARRAKIS__.company.guests.values(); return g.dying === null; }, null, 6000), 'the other one sees them on their feet again');
  check((await state(a)).blocked === 0, 'to shoot at the other side costs nothing');
  await Promise.all([photo(a, 'guns_foot_a'), photo(b, 'guns_foot_b')]);
  await Promise.all([a.context().close(), b.context().close()]);
}

/** Two of the same side, each with a colour of it. */
async function sides() {
  const [a, b] = await pair([4, 1]);
  await hunts(b, false);
  await hunts(a, true);
  check(await until(a, () => document.querySelector('.sight').classList.contains('is-friend'), null, 20000), 'a cloak of the same side: the sight says so');
  check(await until(a, () => document.querySelector('.names p')?.classList.contains('is-friend')), 'and the name of the other one');
  check(await until(a, () => window.__ARRAKIS__.journey.guns.blocked > 0, null, 30000), 'four hits, and the guns are blocked');
  const n = (await state(a)).shots;
  await a.waitForTimeout(700);
  const after = await state(a);
  check(after.shots === n && after.shame > 50, `they do not shoot any more, for ${after.blocked.toFixed(0)} s`);
  check((await news(a, 'You shoot at your own side: everyone knows')) && (await news(b, 'Nour shoots at their own side')), 'everyone is told');
  check(await until(a, () => /Guns blocked, \d+ s/.test(document.querySelector('.say').textContent), null, 5000), 'one is told for how long');
  check(await until(b, () => document.querySelector('.names p')?.classList.contains('is-traitor')), 'the one who was hit sees who did it');
  await b.keyboard.down('Tab');
  check(await until(b, () => /shoots their own/.test(document.querySelector('.roll')?.textContent ?? '')), 'the list says it too');
  await b.screenshot({ path: join(out, 'guns_sides.png') });
  await b.keyboard.up('Tab');
  await a.evaluate(() => (window.fires = false));
  await hunts(b, true);
  check(await until(b, () => document.querySelector('.sight').classList.contains('is-foe'), null, 20000), 'to shoot back is allowed');
  check(await until(a, () => window.__ARRAKIS__.journey.harm.hurt > 0.3, null, 20000), 'and hurts');
  check((await state(b)).blocked === 0, 'and costs nothing');
  await Promise.all([a.context().close(), b.context().close()]);
}

const parts = { mouse, thumb, fight, foot, sides };
for (const [name, part] of Object.entries(parts)) {
  if (only && only !== name) continue;
  const since = Date.now();
  await part().catch((e) => check(false, `${name}: ${e.message}`));
  console.log(`     ${name}: ${((Date.now() - since) / 1000).toFixed(0)} s`);
}
check(errors.length === 0, `nothing went wrong on the pages${errors.length ? `:\n${errors.join('\n')}` : ''}`);
await browser.close();
process.exit(failed ? 1 : 0);
