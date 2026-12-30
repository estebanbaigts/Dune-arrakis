// The map. M opens it, on a French keyboard as on an English one, and closes it; Escape closes it too; a button does it for thumbs. Alone, the
// journey waits meanwhile. Everything is on it where it really is; a click chooses where one goes, and the compass has it; one
// forgets it, or gets there. It slides, it comes closer, and what is under the pointer stays there. Nothing lies on anything else.
//   npm run build && npx vite preview --port 4173 &   then   npm run test:map [http://127.0.0.1:4173/] [mouse|rides|thumb|upright]
// Nearly nothing is drawn of the desert: it proves what happens, never how fast it is drawn.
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
const PATIENCE = 200000;
const errors = [];
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

/** Alone in the desert, everything there, time in our hands. */
async function solo(who, lang, name, device) {
  const context = await browser.newContext(device);
  await still(context);
  await context.addInitScript(() => (Element.prototype.requestPointerLock = undefined));
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${who}: ${e}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${who}: ${m.text().slice(0, 300)}`));
  await page.goto(`${url}?lang=${lang}&clock=0#play`);
  const enter = page.getByRole('button', { name, exact: true }).first();
  await enter.waitFor({ timeout: PATIENCE });
  await page.waitForFunction(() => window.__ARRAKIS__?.journey, null, { timeout: PATIENCE });
  await page.evaluate(() => window.__ARRAKIS__.stop());
  await enter[device.hasTouch ? 'tap' : 'click']();
  await page.waitForFunction(() => { const X = window.__ARRAKIS__; return X.playing && X.garage && X.harvester && X.site && X.pocket && X.company?.own.figure.ready; }, null, { timeout: PATIENCE, polling: 100 });
  await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    X.stop();
    J.hurry();
    if (!J.garage) J.supply(X.garage);
    J.tremor.most = 0.3;
    X.hour = () => 480 * 3700000 + 40; // a pocket is open
    /** as each picture does, whether the game waits or not */
    window.live = (seconds, wish = {}) => {
      for (let t = 0; t < seconds; t += 1 / 30) if (!X.paused) X.run(1 / 30, wish, 1 / 30, 0);
      X.onJourney(J, 0.1);
    };
    live(1);
    if (!X.site.on) X.site.set(true, X.renderer, X.desert.shades);
    live(0.5);
  });
  return { page, context };
}

/** Where a place of the desert is in the window, as the map was opened; and where the map is. */
const spots = (page) =>
  page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const r = document.querySelector('.plan canvas').getBoundingClientRect();
    const { me, all, goal } = X.around();
    const home = Math.max(Math.abs(me.x + 900), Math.abs(me.z - 300)) < 3550;
    const [cx, cz] = home ? [-900, 300] : [me.x, me.z];
    const at = (p) => [r.x + ((p.x - cx + 3900) / 7800) * r.width, r.y + ((p.z - cz + 3900) / 7800) * r.width];
    return { me: at(me), goal, toward: X.toward, all: Object.fromEntries(all.map((p) => [p.id, { at: at(p), x: p.x, z: p.z, away: p.away }])), box: [r.x, r.y, r.width, r.height], metres: 7800 / r.width, cx, cz };
  });
const opened = (page) => page.locator('.plan').count().then((n) => n === 1);
/** nothing of it leaves the window nor lies on something else */
const tidy = (page) =>
  page.evaluate(() => {
    const seen = ['.plan canvas', '.plan h2', '.plan ul', '.plan-round', '.plan-goal', '.plan dl', '.plan-close'].map((s) => [s, document.querySelector(s)?.getBoundingClientRect()]).filter(([, r]) => r);
    const wrong = [];
    seen.forEach(([a, r], i) => {
      if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) wrong.push(`${a} leaves (${[r.left, r.top, r.right, r.bottom].map(Math.round)})`);
      for (const [b, q] of seen.slice(i + 1)) if (r.left < q.right - 1 && r.right > q.left + 1 && r.top < q.bottom - 1 && r.bottom > q.top + 1) wrong.push(`${a} on ${b}`);
    });
    return wrong;
  });

async function mouse() {
  const { page, context } = await solo('mouse', 'fr', 'Entrer', { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
  check(await page.getByRole('button', { name: 'Ouvrir la carte' }).isVisible(), 'its key is written on the screen');
  const said = await page.evaluate(() => {
    const [a, ...all] = ['.plan-key', '.compass', '.sand-line', '.say', '.flight'].map((s) => document.querySelector(s).getBoundingClientRect());
    return all.every((b) => a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom);
  });
  check(said, 'and lies on nothing else');
  await page.keyboard.press('KeyM');
  check(await opened(page), 'M opens the map');
  const held = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const [a, t] = [X.journey.walker.position.clone(), X.paused];
    live(1, { ahead: 1 });
    return t && a.distanceTo(X.journey.walker.position) === 0;
  });
  check(held, 'alone, the journey waits');
  await page.waitForTimeout(400);
  const s = await spots(page);
  check(['spice', 'harvester', 'sietch', 'craft'].every((id) => s.all[id]), `the pocket, the harvester, the rock and one’s craft are on it (${Object.keys(s.all).join(', ')})`);
  const wrong = await tidy(page);
  check(!wrong.length, `everything has its place, 1280 × 720 (${wrong.join('; ') || 'nothing on anything else'})`);
  await page.screenshot({ path: join(out, 'map_mouse.png') });
  // the picture is the desert itself: hollows are redder than crests, whatever the light, and turned over they would not be
  const [right, ...turned] = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const c = document.querySelector('.plan canvas');
    const g = c.getContext('2d');
    const like = (east, south) => {
      const at = [];
      for (let i = 1; i < 48; i++) for (let j = 1; j < 48; j++) {
        if (Math.hypot(i / 48 - 0.5, j / 48 - 0.5) > 0.42) continue;
        const [r, , b] = g.getImageData(Math.round((c.width * j) / 48), Math.round((c.height * i) / 48), 1, 1).data;
        at.push([X.desert.land.still(-900 + east * 7800 * (j / 48 - 0.5), 300 + south * 7800 * (i / 48 - 0.5)), r / Math.max(b, 1)]);
      }
      const [mh, mr] = [0, 1].map((k) => at.reduce((s, p) => s + p[k], 0) / at.length);
      const sum = (f) => at.reduce((s, p) => s + f(p[0] - mh, p[1] - mr), 0);
      return -sum((h, r) => h * r) / Math.sqrt(sum((h) => h * h) * sum((h, r) => r * r));
    };
    return [like(1, 1), like(-1, 1), like(1, -1), like(-1, -1)];
  });
  check(right > 0.4 && turned.every((t) => t < right - 0.2), `its hollows are where those of the sand are (${right.toFixed(2)}; turned over ${turned.map((t) => t.toFixed(2)).join(', ')})`);

  await page.mouse.click(...s.all.harvester.at);
  let now = await spots(page);
  check(now.goal === 'harvester', 'a click on the harvester: one goes there');
  const strip = await page.evaluate(() => window.__ARRAKIS__.bearings().points.filter((p) => p.goal).map((p) => p.kind).join());
  check(strip === 'harvester', 'and the compass has it');
  check(await page.locator('.plan li button[aria-pressed="true"]').innerText().then((t) => t.includes('moissonneuse')), 'and the list');
  await page.mouse.click(...s.all.harvester.at);
  now = await spots(page);
  check(now.toward === null, 'another click there: no more');
  await page.getByRole('button', { name: /Le Creux/ }).click();
  check((await spots(page)).goal === 'sietch', 'the list chooses too');
  const spot = [s.box[0] + 0.25 * s.box[2], s.box[1] + 0.8 * s.box[3]];
  await page.mouse.click(...spot);
  now = await spots(page);
  const [x, z] = [s.cx - 3900 + 0.25 * 7800, s.cz - 3900 + 0.8 * 7800];
  check(now.goal === 'spot' && Math.hypot(now.toward.x - x, now.toward.z - z) < 2 * s.metres, `a click in the sand: that very place (${Math.hypot(now.toward.x - x, now.toward.z - z).toFixed(1)} m away)`);

  // it slides, it comes closer, and what is under the pointer stays there
  await page.mouse.move(...s.all.sietch.at);
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -100);
  await page.waitForTimeout(200);
  await page.screenshot({ path: join(out, 'map_close.png') });
  await page.mouse.click(...s.all.sietch.at);
  check((await spots(page)).goal === 'sietch', 'the wheel brings it closer, and the rock is still under the pointer');
  await page.mouse.down();
  await page.mouse.move(s.all.sietch.at[0] - 90, s.all.sietch.at[1] + 60, { steps: 4 });
  await page.mouse.up();
  check((await spots(page)).goal === 'sietch', 'it slides, and that chooses nothing');
  await page.mouse.click(s.all.sietch.at[0] - 90, s.all.sietch.at[1] + 60);
  check((await spots(page)).toward === null, 'and the rock went along');

  await page.keyboard.press('Escape');
  check(!(await opened(page)), 'Escape closes it');
  check(await page.evaluate(() => !window.__ARRAKIS__.paused) && !(await page.getByRole('dialog').count()), 'the journey goes on, without a pause');
  // the letter, wherever it is: on a French keyboard, elsewhere
  await page.evaluate(() => { for (const type of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(type, { code: 'KeyM', key: ',', bubbles: true })); });
  check(!(await opened(page)), 'on a French keyboard, the comma opens nothing');
  await page.evaluate(() => { for (const type of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(type, { code: 'Semicolon', key: 'm', bubbles: true })); });
  check(await opened(page), 'and its M opens the map');
  await page.keyboard.press('KeyM');
  check(!(await opened(page)), 'M closes it');
  await page.getByRole('button', { name: 'Ouvrir la carte' }).click();
  check(await opened(page), 'a click on its name opens it');
  await page.getByRole('button', { name: 'Fermer la carte' }).click();
  check(!(await opened(page)), 'the cross closes it');
  const walks = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const a = X.journey.walker.position.clone();
    live(1, { ahead: 1 });
    return a.distanceTo(X.journey.walker.position);
  });
  check(walks > 0.5, `one walks again (${walks.toFixed(1)} m)`);

  // one gets there
  const there = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const { walker } = X.journey;
    X.toward = { x: walker.position.x + 60, z: walker.position.z };
    const before = X.bearings().points.filter((p) => p.goal).length;
    walker.position.x += 30;
    const after = X.bearings().points.filter((p) => p.goal).length;
    walker.position.x -= 30;
    X.toward = { id: 'spice' };
    const { at } = X.pocket;
    return [before, after, X.toward !== null, X.bearings().points.find((p) => p.goal)?.kind, at.x !== 0];
  });
  check(there[0] === 1 && there[1] === 0 && there[3] === 'spice', 'one is there: the mark goes');
  // the wheel, alone: one shows oneself a place
  await page.mouse.move(640, 360);
  await page.keyboard.down('KeyN');
  await page.locator('.wheel').waitFor();
  await page.mouse.move(640, 280);
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(out, 'wheel.png') });
  await page.keyboard.up('KeyN');
  const shown = await page.evaluate(() => (live(0.1), document.querySelector('.names .is-there')?.textContent ?? ''));
  check(/Là-bas/.test(shown) && !(await page.locator('.wheel').count()), `alone too, the wheel shows a place (${shown})`);
  await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    X.journey.walker.position.set(0, X.desert.land.height(0, 900), 900);
  });
  await page.keyboard.press('KeyM');
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, 'map_goal.png') });
  await page.setViewportSize({ width: 1024, height: 600 });
  await page.waitForTimeout(300);
  const less = await tidy(page);
  check(!less.length, `nor in a small window (${less.join('; ') || 'nothing on anything else'})`);
  await context.close();
}

/** The Blade and the Gale: by the craft, away from it, chosen, ridden. */
async function rides() {
  const { page, context } = await solo('rides', 'fr', 'Entrer', { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
  const goal = () => page.evaluate(() => window.__ARRAKIS__.bearings().points.filter((p) => p.goal).map((p) => p.kind).join());
  // far from both, on foot, and the craft beside them
  await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const { x, z } = X.journey.flight.position;
    X.journey.walker.place(x + 300, z);
    live(0.2);
  });
  const strip = await page.evaluate(() => window.__ARRAKIS__.bearings().points.filter((p) => p.kind === 'ride').length);
  check(strip === 1, `the compass has the nearest one only (${strip})`);
  await page.keyboard.press('KeyM');
  await page.waitForTimeout(400);
  let s = await spots(page);
  check(s.all['ride lame'] && s.all['ride rafale'], `both are on the map (${Object.keys(s.all).join(', ')})`);
  const names = await page.locator('.plan li').allInnerTexts();
  check(['La Lame', 'La Rafale'].every((n) => names.some((t) => t.includes(n))), 'and in the list, by their names');
  const wrong = await tidy(page);
  check(!wrong.length, `everything has its place with them (${wrong.join('; ') || 'nothing on anything else'})`);
  await page.screenshot({ path: join(out, 'map_rides_home.png') });
  await page.mouse.click(...s.all['ride lame'].at);
  check((await spots(page)).goal === 'craft', 'by the craft, a click there means the craft');
  await page.getByRole('button', { name: /La Rafale/ }).click();
  check((await spots(page)).goal === 'ride rafale' && (await goal()) === 'ride', 'the list chooses the Gale, and the compass has it');
  // one of them was left out there
  await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const m = X.journey.garage.mounts.find((m) => m.kind === 'lame');
    const { x, z } = X.journey.walker.position;
    m.drive.put(x - 100, z + 900, 0);
    m.ride.pose(m.drive);
  });
  await page.waitForTimeout(300);
  s = await spots(page);
  await page.screenshot({ path: join(out, 'map_rides_away.png') });
  await page.mouse.click(...s.all['ride lame'].at);
  check((await spots(page)).goal === 'ride lame', 'away from the craft, the Blade has a mark, and a click on it: one goes there');
  await page.keyboard.press('KeyM');
  // one gets on it: it is where one is
  const on = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    const m = J.garage.mounts.find((m) => m.kind === 'lame');
    X.toward = { id: 'ride lame' };
    J.walker.place(m.drive.x, m.drive.z);
    J.mount(m);
    live(1.5);
    X.bearings();
    return { mode: J.mode, toward: X.toward, all: X.around().all.map((p) => p.id) };
  });
  check(on.mode === 'riding' && on.toward === null && !on.all.includes('ride lame') && on.all.includes('ride rafale') && on.all.includes('craft'), `on the Blade: one is there, the Gale and the craft are still marked (${on.all.join(', ')})`);
  await page.keyboard.press('KeyM');
  check((await opened(page)) && (await page.evaluate(() => window.__ARRAKIS__.paused)), 'the map opens on a machine too, and the journey waits');
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(out, 'map_riding.png') });
  await page.keyboard.press('KeyM');
  const goes = await page.evaluate(() => {
    const J = window.__ARRAKIS__.journey;
    const a = J.walker.position.clone();
    live(3, { ahead: 1 });
    return [J.mode, a.distanceTo(J.walker.position)];
  });
  check(goes[0] === 'riding' && goes[1] > 5, `and one rides on (${goes[1].toFixed(0)} m)`);
  await context.close();
}

async function thumbs(who, viewport) {
  const { page, context } = await solo(who, 'fr', 'Entrer', { viewport, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const button = page.getByRole('button', { name: 'Ouvrir la carte' });
  await page.waitForTimeout(300);
  const on = await page.evaluate(() => {
    const a = document.querySelector('.plan-button').getBoundingClientRect();
    return ['.halt', '.people', '.compass', '.sand-line', '.say', '.thumbs', '.flight'].filter((s) => {
      const b = document.querySelector(s)?.getBoundingClientRect();
      return b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    });
  });
  check(!on.length, `${who}: the button of the map lies on nothing (${on.join() || 'nothing'})`);
  await page.screenshot({ path: join(out, `map_${who}_button.png`) });
  await button.tap();
  check(await opened(page), `${who}: a tap on it opens the map`);
  await page.waitForTimeout(400);
  const wrong = await tidy(page);
  check(!wrong.length, `${who}: everything has its place (${wrong.join('; ') || 'nothing on anything else'})`);
  await page.screenshot({ path: join(out, `map_${who}.png`) });
  const s = await spots(page);
  await page.touchscreen.tap(...s.all.sietch.at);
  check((await spots(page)).goal === 'sietch', `${who}: a tap on the rock: one goes there`);
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, `map_${who}_goal.png`) });
  // two fingers bring it closer and choose nothing
  const [cx, cy] = s.all.sietch.at;
  const cdp = await context.newCDPSession(page);
  const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  await touch('touchStart', [[cx, cy], [cx - 30, cy + 20]]);
  for (let i = 1; i <= 5; i++) await touch('touchMove', [[cx, cy], [cx - 30 - 8 * i, cy + 20 + 6 * i]]);
  await touch('touchEnd', []);
  check((await spots(page)).goal === 'sietch', `${who}: two fingers choose nothing`);
  await page.touchscreen.tap(cx, cy);
  check((await spots(page)).toward === null, `${who}: and what is under the one that stays has not moved`);
  await page.getByRole('button', { name: 'Fermer la carte' }).tap();
  check(!(await opened(page)) && (await page.evaluate(() => !window.__ARRAKIS__.paused)), `${who}: the cross closes it, and the journey goes on`);
  await context.close();
}

const parts = { mouse, rides, thumb: () => thumbs('thumb', { width: 844, height: 390 }), upright: () => thumbs('upright', { width: 390, height: 844 }) };
for (const [name, part] of Object.entries(parts)) {
  if (only && only !== name) continue;
  const begun = performance.now();
  await part().catch((e) => check(false, `${name}: ${e}`));
  console.log(`     ${name}: ${((performance.now() - begun) / 1000).toFixed(0)} s`);
}
check(!errors.length, `no error ${errors.join(' | ')}`);
await browser.close();
console.log(failed ? `${failed} failed` : 'all good');
process.exit(failed ? 1 : 0);
