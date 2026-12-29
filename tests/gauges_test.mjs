// What one can still take, and what each side has brought. A notch goes with each bolt, fourteen for the craft, three for oneself; it mends;
// the last ones are amber. The round is always written, one's own side first, and follows who brings what. Nothing lies on anything else,
// on a computer and on a phone, held both ways, on foot, armed, in flight and on a machine: one message and one action at most, in the middle; all of it goes for the map and the pause.
//   npm run build && npx vite preview --port 4173 &   then   npm run test:gauges [http://127.0.0.1:4173/] [mouse|ride|small|upright|thumb]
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

async function solo(who, device) {
  const context = await browser.newContext(device);
  await still(context);
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${who}: ${e}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${who}: ${m.text().slice(0, 300)}`));
  await page.goto(`${url}?lang=fr&clock=0#play`);
  const enter = page.getByRole('button', { name: 'Entrer', exact: true }).first();
  await enter.waitFor({ timeout: PATIENCE });
  await page.waitForFunction(() => window.__ARRAKIS__?.journey, null, { timeout: PATIENCE });
  await page.evaluate(() => window.__ARRAKIS__.stop());
  await enter[device.hasTouch ? 'tap' : 'click']();
  await page.waitForFunction(() => { const X = window.__ARRAKIS__; return X.playing && X.garage && X.journey.arms?.ready; }, null, { timeout: PATIENCE, polling: 100 });
  await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    X.stop();
    J.hurry();
    if (!J.garage) J.supply(X.garage);
    J.tremor.most = 0.3; // the Gouffre stays away
    /** so many seconds, a picture every thirtieth; then what is written follows */
    window.live = (seconds, wish = {}) => {
      for (let t = 0; t < seconds; t += 1 / 30) if (!X.paused) X.run(1 / 30, wish, 1 / 30, 0);
      X.onJourney(J, 0.1);
    };
    live(1);
    // the words of the visit fade with the pictures, which are stopped here
    for (const e of document.querySelectorAll('.opening, .chapter')) e.style.display = 'none';
  });
  return { page, context };
}

/** The notches: whose, how many, how many of them are full, their colour; the round, line by line. */
const read = (page) =>
  page.evaluate(() => {
    const v = document.querySelector('.vigour');
    const share = (b) => new DOMMatrix(getComputedStyle(b).transform).a;
    const full = v ? [...v.querySelectorAll('b')].map((b) => new DOMMatrix(b.style.transform).a) : [];
    return {
      of: v?.classList.contains('is-craft') ? 'craft' : v ? 'body' : null,
      all: full.length,
      left: full.reduce((s, x) => s + x, 0),
      low: v?.classList.contains('is-low') ?? false,
      said: v?.getAttribute('aria-label'),
      score: [...document.querySelectorAll('.score p')].map((p) => [...p.querySelectorAll('span')].map((s) => s.textContent).join(' ')),
      bars: [...document.querySelectorAll('.score b')].map(share),
    };
  });

/** What is written on the screen, two by two; what leaves the window. */
const tidy = (page) =>
  page.evaluate(() => {
    const names = ['.score', '.vigour', '.compass', '.sand-line', '.say', '.flight', '.rounds', '.news', '.plan-key', '.plan-button', '.people', '.halt', '.thumbs button', '.talk'];
    const seen = names.flatMap((s) => [...document.querySelectorAll(s)].map((e) => [s, e])).filter(([, e]) => e && getComputedStyle(e).visibility !== 'hidden').map(([s, e]) => [s, e.getBoundingClientRect()]).filter(([, r]) => r.width > 1 && r.height > 1);
    const wrong = [];
    for (const mine of ['.score', '.vigour', '.say']) {
      const r = seen.find(([s]) => s === mine)?.[1];
      if (!r && mine === '.say') continue; // nothing to say
      if (!r) { wrong.push(`${mine} is not there`); continue; }
      if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) wrong.push(`${mine} leaves`);
      for (const [s, q] of seen) if (s !== mine && r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top) wrong.push(`${mine} on ${s}`);
    }
    const say = [...document.querySelectorAll('.say > *')];
    const does = say.filter((e) => e.classList.contains('say-do')).length;
    if (does > 1 || say.length - does > 1) wrong.push(`${say.length - does} messages, ${does} actions`);
    const box = document.querySelector('.say').getBoundingClientRect();
    if (say.length && Math.abs(box.left + box.right - innerWidth) > 2) wrong.push('.say is not in the middle');
    for (const p of document.querySelectorAll('.score p')) if (p.scrollWidth > p.clientWidth || p.querySelectorAll('span')[0].offsetTop !== p.querySelectorAll('span')[1].offsetTop) wrong.push('a line of the score does not fit');
    return wrong;
  });

async function goes(who, device, whole) {
  const { page, context } = await solo(who, device);
  const run = (seconds, wish) => page.evaluate(([s, w]) => live(s, w), [seconds, wish]);
  const shot = (name) => page.screenshot({ path: join(out, `gauges_${who}_${name}.png`) });
  const neat = async (when) => {
    const wrong = await tidy(page);
    check(!wrong.length, `${who}, ${when}: nothing on anything else (${wrong.join('; ') || 'all has its place'})`);
  };
  await page.waitForTimeout(3200); // what is written comes up slowly
  let now = await read(page);
  check(now.of === 'body' && now.all === 3 && now.left === 3 && !now.low, `${who}: on foot, three notches, all full`);
  check(now.score.length === 2 && now.score.every((l) => / 0 g$/.test(l)), `${who}: the round is written from the start (${now.score.join(', ')})`);
  await page.evaluate(() => { const { journey: J } = window.__ARRAKIS__; J.tally.bring(1250, 'machine', 7); J.tally.bring(1640, 'rock', 8); J.hit(0, 2, 1); });
  await run(0.2);
  await page.waitForTimeout(1500);
  await page.waitForFunction(() => Math.abs(new DOMMatrix(getComputedStyle(document.querySelector('.score b')).transform).a - new DOMMatrix(document.querySelector('.score b').style.transform).a) < 0.002 && document.querySelector('.score b').style.transform !== 'scaleX(0)', null, { timeout: 20000 });
  now = await read(page);
  const ours = await page.evaluate(() => window.__ARRAKIS__.journey.tally.camp);
  check(now.score[0] === (ours === 'rock' ? 'Veilleurs 1640 g' : 'Moissonneurs 1250 g') && now.score[1] === (ours === 'rock' ? 'Moissonneurs 1250 g' : 'Veilleurs 1640 g'), `${who}: it follows what is brought, one's own side first (${now.score.join(', ')})`);
  check(Math.abs(Math.max(...now.bars) - 0.82) < 0.01 && Math.abs(Math.min(...now.bars) - 0.625) < 0.01, `${who}: its lines are as long as what is brought`);
  check(now.left === 1 && now.low && /encore 1 balle sur 3/.test(now.said), `${who}: two bolts, one notch left, in amber (« ${now.said} »)`);
  await neat('on foot');
  await shot('foot');
  // an arm in one's hands: more buttons, and what is left in it
  await page.evaluate(() => { const J = window.__ARRAKIS__.journey; J.walker.place(J.flight.position.x + 90, J.flight.position.z + 60); live(0.3); live(0.02, { arm: true }); live(1.5); });
  check(await page.evaluate(() => window.__ARRAKIS__.journey.report.armed !== null), `${who}: an arm in one's hands`);
  await neat('armed');
  await shot('armed');
  if (whole) {
    await run(11);
    check((await read(page)).left === 3, `${who}: ten seconds without a hit, and all three are back`);
  }
  // in the craft
  await page.evaluate(() => { const J = window.__ARRAKIS__.journey; J.hurry('ready'); live(0.3); });
  if ((await read(page)).of !== 'craft') {
    await page.evaluate(() => {
      const J = window.__ARRAKIS__.journey;
      const { x, z } = J.flight.position;
      for (let i = 0; i < 40 && J.mode !== 'ready'; i++) {
        if (J.mode === 'walking') { J.walker.place(x + 4, z + 4); live(0.2); live(0.05, { act: true }); }
        live(1);
      }
    });
  }
  now = await read(page);
  check(now.of === 'craft' && now.all === 14 && now.left === 14, `${who}: aboard, fourteen notches, all full`);
  await neat('at the controls');
  await run(12, { rise: 1 });
  await page.evaluate(() => window.__ARRAKIS__.journey.hit(5, 0, 1));
  await run(0.1);
  now = await read(page);
  check(Math.abs(now.left - 9) < 0.05 && !now.low, `${who}: five bolts, nine left`);
  await page.evaluate(() => { const J = window.__ARRAKIS__.journey; J.gather.stored = 240; J.gather.held = 80; });
  await run(0.2);
  await neat('in flight');
  await shot('flight');
  await run(11);
  now = await read(page);
  check(now.left > 9.5 && now.left < 13, `${who}: left alone, it mends little by little (${now.left.toFixed(1)})`);
  await page.evaluate(() => { const J = window.__ARRAKIS__.journey; J.hit(Math.floor(14 * (1 - J.harm.hurt)) - 3, 0, 1); });
  await run(0.1);
  now = await read(page);
  check(now.low && now.left > 2.9 && now.left < 4.1, `${who}: the last ones are amber (${now.left.toFixed(1)})`);
  await shot('low');
  await page.evaluate(() => window.__ARRAKIS__.journey.hit(5, 0, 1));
  await run(0.1);
  check((await read(page)).left === 0, `${who}: too many, and none is left`);

  const gone = () => page.evaluate(() => ['.score', '.vigour'].every((s) => getComputedStyle(document.querySelector(s)).visibility === 'hidden'));
  if (whole) {
    await page.keyboard.press('Escape');
    await page.locator('.pause').waitFor({ timeout: 10000 });
    check(await gone(), `${who}: the pause takes their place`);
  }
  await context.close();
}

/** On a machine one is as bare as on foot. */
async function ride() {
  const { page, context } = await solo('ride', { viewport: { width: 1280, height: 720 } });
  await page.evaluate(() => {
    const J = window.__ARRAKIS__.journey;
    const m = J.garage.mounts.find((m) => m.kind === 'lame');
    const { x, z } = J.flight.position;
    m.drive.put(x + 300, z, 0); // away from the craft, which one would board
    m.ride.pose(m.drive);
    J.walker.place(m.drive.x, m.drive.z);
    J.mount(m);
    live(2);
    J.hit(0, 1, 1);
    live(0.1);
  });
  const now = await read(page);
  const mode = await page.evaluate(() => window.__ARRAKIS__.journey.mode);
  check(mode === 'riding' && now.of === 'body' && now.all === 3 && now.left === 2, `ride: on a machine, one's own three, and a bolt takes one (${mode}, ${now.left} of ${now.all})`);
  const wrong = await tidy(page);
  check(!wrong.length, `ride: nothing on anything else (${wrong.join('; ') || 'all has its place'})`);
  await page.screenshot({ path: join(out, 'gauges_ride.png') });
  await context.close();
}

const PHONE = { deviceScaleFactor: 2, hasTouch: true, isMobile: true };
const parts = {
  mouse: () => goes('mouse', { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 }, true),
  ride,
  small: () => goes('small', { viewport: { width: 1024, height: 600 } }, false),
  upright: () => goes('upright', { viewport: { width: 390, height: 780 }, ...PHONE }, false),
  thumb: () => goes('thumb', { viewport: { width: 780, height: 360 }, ...PHONE }, false),
};
for (const [name, part] of Object.entries(parts)) {
  if (only && only !== name) continue;
  const since = Date.now();
  await part().catch((e) => check(false, `${name}: ${e.message}`));
  console.log(`     ${name}: ${((Date.now() - since) / 1000).toFixed(0)} s`);
}
check(errors.length === 0, `no error ${errors.join('\n')}`);
console.log(failed ? `${failed} failed` : 'all good');
await browser.close();
process.exit(failed ? 1 : 0);
