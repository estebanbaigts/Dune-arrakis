// Two people in one desert, each in a browser of their own: a computer that opens it, a phone that comes by the link.
// They see one another wait, walk, step aboard and fly; a line that breaks mends itself; who leaves is gone.
// Then a server that does not answer, and a desert that is full.
//   npm run build && npx vite preview --port 4173 &   and   npm --prefix server run dev &
//   then   npm run test:together [http://127.0.0.1:4173/] [meet|line] [online]
// `online`: they meet through the real server, the one the site uses (ONLINE in src/content/rooms.ts), not this machine's.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://127.0.0.1:4173/';
const online = process.argv.includes('online');
const only = process.argv.slice(3).find((a) => a !== 'online');
/** What the address says to meet on this machine. */
const here = online ? '' : '&rooms';
const out = join(dirname(fileURLToPath(import.meta.url)), 'output');
mkdirSync(out, { recursive: true });
const PATIENCE = 90000;
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};
const errors = [];
const proxy = online && process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
const browser = await chromium.launch({ proxy, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

async function visitor(who, address, device) {
  const context = await browser.newContext(device);
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${who}: ${e}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${who}: ${m.text().slice(0, 300)}`));
  await page.goto(address);
  return page;
}
const until = (page, what, arg) => page.waitForFunction(what, arg, { timeout: PATIENCE, polling: 100 }).then(() => true, () => false);
/** What the other one is, seen from here; and what one is oneself. */
const other = (page) => page.evaluate(() => {
  const g = [...window.__ARRAKIS__.company.guests.values()][0];
  return g ? { name: g.name, place: g.place, shown: g.shown, onFoot: g.onFoot, craft: g.craft.group.position.toArray(), feet: g.figure.waist.toArray(), beating: g.craft.beat.rate } : null;
});
const me = (page) => page.evaluate(() => {
  const { journey } = window.__ARRAKIS__;
  return { mode: journey.mode, craft: journey.flight.position.toArray(), feet: journey.walker.position.toArray(), height: journey.report.height };
});
const apart = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

const start = Date.now();
const lap = () => `${((Date.now() - start) / 1000).toFixed(0)} s`;
const open = (page) => page.getByRole('button', { name: 'Play together' });

/** Two people meet. */
async function meet() {
  const computer = await visitor('computer', `${url}?lang=en${here}#play`, { viewport: { width: 800, height: 600 } });
  await open(computer).waitFor({ timeout: PATIENCE });
  await until(computer, () => !document.querySelector('.ways button:disabled'));
  await open(computer).click();
  const link = await computer.getByLabel('Link to this desert').inputValue();
  check((online ? /\?salon=[a-z0-9]{10}#play$/ : /\?salon=[a-z0-9]{10}&rooms=#play$/).test(link), `there is a link to send: ${link}`);
  await computer.getByLabel('Your name').fill('Liet');
  await computer.screenshot({ path: join(out, 'together_dialog.png') });
  await computer.getByRole('button', { name: 'Enter together' }).click();
  check(await until(computer, () => window.__ARRAKIS__.playing), `the first one is in the desert (${lap()})`);
  check((await other(computer)) === null, 'and alone there');

  const phone = await visitor('phone', link.replace('?', '?lang=en&'), { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true });
  await open(phone).waitFor({ timeout: PATIENCE });
  await until(phone, () => !document.querySelector('.ways button:disabled'));
  check((await phone.locator('.chapter:visible .ways button').first().textContent()) === 'Play together', 'who comes by the link is first shown the way to the others');
  await open(phone).tap();
  await phone.getByLabel('Your name').fill('Chani');
  await phone.screenshot({ path: join(out, 'together_phone.png') });
  await phone.getByRole('button', { name: 'Enter together' }).tap();
  check(await until(phone, () => window.__ARRAKIS__.playing), `the second one too (${lap()})`);
  check(await until(computer, () => document.querySelector('.news')?.textContent === 'Chani is here'), 'the first one is told');
  const seen = () => [...window.__ARRAKIS__.company.guests.values()].some((g) => g.shown && g.onFoot);
  check((await until(computer, seen)) && (await until(phone, seen)), `they see one another (${lap()})`);

  const [a, b, fromPhone, fromComputer] = [await me(computer), await me(phone), await other(phone), await other(computer)];
  check(fromPhone.name === 'Liet' && fromComputer.name === 'Chani', 'each knows the name of the other');
  check(apart(a.craft, b.craft) > 35 && apart(fromPhone.craft, a.craft) < 0.5 && apart(fromComputer.craft, b.craft) < 0.5, 'their crafts wait apart, each where its owner has it');

  // ---- one turns to the other and walks
  await until(computer, () => window.__ARRAKIS__.journey.mode === 'walking');
  await computer.evaluate(() => {
    const { journey, company } = window.__ARRAKIS__;
    const { x, z } = [...company.guests.values()][0].craft.group.position;
    journey.azimuth = Math.atan2(x - journey.walker.position.x, journey.walker.position.z - z);
  });
  check(await until(computer, () => /^Chani/.test(document.querySelector('.names p')?.textContent ?? '')), 'a name is written over the other one');
  await computer.keyboard.down('KeyW');
  await computer.waitForTimeout(6000);
  const mid = await other(phone);
  await computer.keyboard.up('KeyW');
  await computer.waitForTimeout(2500);
  const [walked, shown] = [await me(computer), await other(phone)];
  check(apart(walked.feet, a.feet) > 3 && apart(mid.feet, a.feet) > 1, `one walks ${apart(walked.feet, a.feet).toFixed(1)} m, and the other sees it`);
  check(apart(walked.feet, shown.feet) < 0.3, `to the same place (${apart(walked.feet, shown.feet).toFixed(2)} m apart)`);
  await computer.screenshot({ path: join(out, 'together_computer.png') });

  // ---- the line breaks
  await phone.evaluate(() => window.__ROOM__.socket.close());
  check(await until(computer, () => window.__ARRAKIS__.company.guests.size === 0), 'a line that breaks: the other one goes');
  check(await until(computer, () => window.__ARRAKIS__.company.guests.size === 1), 'and comes back by themselves');

  // ---- one flies
  await computer.evaluate(() => {
    const { journey } = window.__ARRAKIS__;
    const { x, z } = journey.flight.position;
    journey.walker.place(x + 9, z + 9);
  });
  await until(computer, () => window.__ARRAKIS__.journey.report.near);
  await computer.keyboard.press('KeyE');
  check(await until(phone, () => [...window.__ARRAKIS__.company.guests.values()].every((g) => g.shown && !g.onFoot)), `one steps aboard: nobody is left on the sand (${lap()})`);
  check(await until(computer, () => window.__ARRAKIS__.journey.mode === 'ready'), 'it wakes up');
  check(await until(phone, () => [...window.__ARRAKIS__.company.guests.values()][0]?.craft.blur.on), 'the other sees its wings beat');
  await computer.keyboard.down('Space');
  await until(computer, () => window.__ARRAKIS__.journey.report.height > 12);
  await computer.keyboard.down('KeyW');
  await computer.waitForTimeout(2500);
  await computer.keyboard.up('KeyW');
  await computer.keyboard.up('Space');
  await computer.waitForTimeout(6000);
  const [flies, isSeen] = [await me(computer), await other(phone)];
  check(flies.height > 10 && Math.hypot(...flies.craft.map((v, i) => v - isSeen.craft[i])) < 4, `it flies ${flies.height.toFixed(0)} m high, and is seen there (${Math.hypot(...flies.craft.map((v, i) => v - isSeen.craft[i])).toFixed(1)} m apart)`);
  await phone.screenshot({ path: join(out, 'together_seen.png') });

  // ---- a pause; one leaves
  await computer.keyboard.press('Escape');
  await computer.evaluate(() => document.exitPointerLock?.());
  check(await until(computer, () => document.querySelector('.with')?.textContent.includes('With you: Chani')), 'a pause tells who is there, and has the link');
  await computer.screenshot({ path: join(out, 'together_pause.png') });
  await computer.getByRole('button', { name: 'Back to the journey' }).click();
  check(await until(phone, () => window.__ARRAKIS__.company.guests.size === 0), `who leaves is gone (${lap()})`);
  check(await until(computer, () => !window.__ARRAKIS__.playing && window.__ARRAKIS__.company.guests.size === 0), 'and is alone again');
}

/** The server does not answer, then does; or the desert is full. */
async function line() {
  const page = await visitor('line', 'about:blank', { viewport: { width: 480, height: 320 } });
  let answers = 'nothing';
  await page.routeWebSocket(/\/room\//, (ws) => {
    if (answers === 'nothing') ws.close({ code: 1011 });
    else if (answers === 'full') ws.close({ code: 4001 });
    else ws.send(JSON.stringify({ t: 'hi', you: 1, place: 0, who: [], worm: 0 }));
  });
  await page.goto(`${url}?lang=en#play`);
  await until(page, () => document.querySelector('.ways button') && !document.querySelector('.ways button:disabled'));
  check(await open(page).waitFor({ timeout: PATIENCE }).then(() => true, () => false), 'the site knows where the others meet, without being asked');
  await page.goto(`${url}?lang=en&rooms#play`);
  await page.reload();
  await until(page, () => document.querySelector('.ways button') && !document.querySelector('.ways button:disabled'));
  await page.evaluate(() => {
    window.heard = [];
    new MutationObserver(() => {
      const text = document.querySelector('.news')?.textContent;
      if (text && window.heard.at(-1) !== text) window.heard.push(text);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  answers = 'full';
  await open(page).click();
  const enter = page.getByRole('button', { name: 'Enter together' });
  await enter.click();
  check(await until(page, () => document.querySelector('.together-says')?.textContent === 'This desert is full: eight people at most'), 'a full desert says so');
  check(!(await page.evaluate(() => window.__ARRAKIS__.playing || !!document.pointerLockElement)), 'and nobody goes in');
  answers = 'nothing';
  await enter.click();
  check(await until(page, () => window.__ARRAKIS__.playing), `without a server one goes in all the same (${lap()})`);
  check(await until(page, () => window.heard.some((t) => t.startsWith('The others cannot be reached'))), 'and is told');
  await page.waitForTimeout(8000);
  check((await page.evaluate(() => window.heard.length)) === 1, 'once, however many times it is tried again');
  answers = 'hi';
  check(await until(page, () => window.heard.at(-1) === 'Back with the others'), `it answers again: one is told too (${lap()})`);
}

const parts = { meet, line };
await Promise.all(Object.entries(parts).map(([name, go]) => (!only || only === name ? go() : null)));
check(errors.length === 0, `no error${errors.length ? `: ${[...new Set(errors)].slice(0, 4).join(' | ')}` : ''}`);
await browser.close();
console.log(failed ? `${failed} FAILED` : `all good, ${lap()}`);
process.exit(failed ? 1 : 0);
