// An open game: whoever wants comes in without a link, ten against ten, the pilots of the game in the places nobody has.
// One real page, a computer (`game`) or a phone (`thumb`), among people who are only a line to the server, who walk and fly in circles.
//   npm run build && npx vite preview --port 4173 &   npm --prefix server run dev &
//   then   npm run test:open [http://127.0.0.1:4173/] [game|thumb]      one part at a time: they come to the same open game
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { still } from './still.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const { WebSocket } = createRequire(new URL('../server/package.json', import.meta.url))('ws');
const url = process.argv[2] ?? 'http://127.0.0.1:4173/';
const only = process.argv[3];
const out = join(dirname(fileURLToPath(import.meta.url)), 'output');
mkdirSync(out, { recursive: true });
const PATIENCE = 180000;
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};
const errors = [];
const wait = (ms) => new Promise((go) => setTimeout(go, ms));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const until = (page, what, arg, timeout = 60000) => page.waitForFunction(what, arg, { timeout, polling: 100 }).then(() => true, () => false);

/** What a craft on the sand says of itself: where, how fast, its nose, its wings, its legs (`tell`, in said.ts). Told by the page itself, below. */
let like = null;
const START = [[-1100, 1235], [-606, 985]];

/** Somebody who is only a line: `flies` or walks, in circles around where their side begins. */
async function fake(i, wants) {
  const socket = new WebSocket(`ws://127.0.0.1:8787/open?camp=${wants}`, { origin: 'http://127.0.0.1:4173' });
  const me = { hi: null, camp: '', socket };
  socket.on('message', (m) => {
    const said = JSON.parse(String(m));
    if (said.t === 'hi') [me.hi, me.camp] = [said, said.camp];
  });
  for (let k = 0; k < 100 && !me.hi; k++) await wait(30);
  socket.send(JSON.stringify({ t: 'name', name: `Joueur ${i}` }));
  const flies = i % 2 === 0;
  const beat = setInterval(() => {
    if (!like || socket.readyState !== WebSocket.OPEN) return;
    const t = performance.now() / 1000;
    const [x0, z0] = START[me.camp === 'rock' ? 0 : 1];
    const [r, w] = flies ? [120 + 12 * i, 0.2] : [20 + 4 * i, 0.06];
    const [s, c] = [Math.sin(w * t + i), Math.cos(w * t + i)];
    const [x, z, vx, vz] = [x0 + r * s, z0 + r * c, r * w * c, -r * w * s];
    const craft = [...like.c];
    if (flies) {
      craft.splice(0, 7, x, 90 + 3 * i, z, craft[3], vx, 0, vz);
      craft[craft.length - 1] = 0;
    }
    socket.send(JSON.stringify({ t: 's', T: Math.round(1000 * t), c: craft, l: [i % 3, i % 10, me.camp === 'rock' ? 0 : 1], ...(!flies && { f: [x, z, vx, vz, Math.atan2(vx, -vz), 0, 0] }) }));
  }, 100);
  me.leave = () => (clearInterval(beat), socket.terminate());
  return me;
}

async function visitor(device, lang, title) {
  const context = await browser.newContext(device);
  await still(context);
  await context.addInitScript(() => localStorage.setItem('arrakis-look', '[0,0,0]')); // they want the side of the rock
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 300)));
  page.on('websocket', (ws) => ws.on('framesent', ({ payload }) => {
    if (like || !String(payload).includes('"t":"s"')) return;
    const said = JSON.parse(String(payload));
    if (said.c) like = said;
  }));
  page.lines = [];
  page.on('websocket', (ws) => page.lines.push(ws.url()));
  await page.goto(`${url}?lang=${lang}&clock=0&rooms#play`);
  const door = page.getByRole('button', { name: title }).first();
  await door.waitFor({ timeout: PATIENCE });
  await page.waitForFunction(() => !document.querySelector('.ways button:disabled') && window.__ARRAKIS__?.journey, null, { timeout: PATIENCE });
  await page.evaluate(() => {
    window.heard = [];
    new MutationObserver(() => {
      const text = document.querySelector('.news')?.textContent;
      if (text && window.heard.at(-1) !== text) window.heard.push(text);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  return [page, door];
}

/** In, everything there; from then on its time goes by without a picture. */
async function lives(page) {
  await page.waitForFunction(() => {
    const X = window.__ARRAKIS__;
    return X.playing && X.harvester && X.pocket && X.journey.hunt && X.journey.gather.soil;
  }, null, { timeout: PATIENCE });
  await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    X.stop();
    X.journey.hurry();
    X.journey.tremor.most = 0.2;
    let last = performance.now();
    setInterval(() => {
      const now = performance.now();
      for (let left = Math.min((now - last) / 1000, 0.5); left > 0.004; left -= 0.05) {
        const dt = Math.min(left, 0.05);
        X.run(dt, {}, dt, 0);
        X.mingle(dt);
        X.onJourney(X.journey, dt);
      }
      last = now;
    }, 16);
  });
}
/** How many of each side, oneself first counted: those who play, those the game plays. */
const sides = (page) => page.evaluate(() => {
  const { company, journey } = window.__ARRAKIS__;
  const r = { rock: [0, 0], machine: [0, 0] };
  r[journey.tally.camp][0]++;
  for (const g of company.guests.values()) if (g.look) r[g.look.camp][0]++;
  for (const f of company.crew.minds.values()) r[f.camp][1]++;
  return r;
});

async function game() {
  const all = [];
  // six on the side of the rock, four on the other one: somebody who wants the first is put on the second
  for (const [i, camp] of ['rock', 'rock', 'machine', 'rock', 'machine', 'rock', 'machine', 'rock', 'machine', 'rock'].entries()) all.push(await fake(i + 1, camp));
  const [page, door] = await visitor({ viewport: { width: 1280, height: 720 } }, 'fr', 'Rejoindre une partie');
  await door.click();
  check(await until(page, () => document.querySelector('.together-says')?.textContent === '10 personnes jouent en ce moment'), 'before one goes in, one is told how many people play');
  check((await page.getByLabel('Lien vers ce désert').count()) === 0, 'there is no link to send');
  await wait(1500);
  await page.screenshot({ path: join(out, 'open_door.png') });
  const over = await page.locator('.together form').evaluate((p) => p.scrollHeight - p.clientHeight);
  check(over <= 1, `all of it fits (${over} px too many)`);
  await page.evaluate(() => window.__ARRAKIS__.stop());
  await page.getByRole('button', { name: 'Rejoindre', exact: true }).click();
  await lives(page);
  check(page.lines.at(-1).includes('/open?camp=rock'), 'one asks for an open game, on one\'s own side');
  check(await until(page, () => window.__ARRAKIS__.company.guests.size === 10 && [...window.__ARRAKIS__.company.guests.values()].every((g) => g.look && g.shown)), 'ten others are there');
  const mine = await page.evaluate(() => {
    const { journey: J, company } = window.__ARRAKIS__;
    return { camp: J.tally.camp, look: company.look.camp, at: [J.place.x, J.place.z], friends: [...company.guests.values()].filter((g) => company.friend(g)).length, flat: Math.abs(J.land.normal(J.place.x, J.place.z, J.eye.clone(), 6).y), room: J.solids.distance(J.eye.clone().set(J.place.x, J.land.height(J.place.x, J.place.z) + 3, J.place.z)), heard: window.heard, kept: localStorage.getItem('arrakis-look') };
  });
  check(mine.camp === 'machine' && mine.look === 'machine', `six against four: one is put with the four (${mine.camp})`);
  check(mine.heard.includes('Pour garder les camps égaux, vous jouez avec les Moissonneurs'), `and told so (${mine.heard.join(' | ')})`);
  check(mine.kept === '[0,0,0]', 'the side one likes better is remembered all the same');
  check(mine.at[0] > -700 && mine.flat > 0.99 && mine.room > 20, `one begins among them, on flat sand (${mine.at}, ${mine.room.toFixed(0)} m from any stone)`);
  check(mine.friends === 4, `four of them are on one's own side (${mine.friends})`);
  await until(page, () => window.__ARRAKIS__.company.crew.minds.size >= 9, null, 60000);
  await wait(6000);
  let told = await sides(page);
  check(told.rock.join() === '6,4' && told.machine.join() === '5,5', `the pilots of the game fill both sides up to ten: ${told.rock.join(' + ')}, ${told.machine.join(' + ')}`);

  // twenty
  while (all.length < 19) all.push(await fake(all.length + 1, 'machine'));
  check(await until(page, () => window.__ARRAKIS__.company.guests.size === 19 && [...window.__ARRAKIS__.company.guests.values()].every((g) => g.look && g.shown)), 'nineteen others are there');
  check(await until(page, () => window.__ARRAKIS__.company.crew.minds.size === 0, null, 90000), 'the pilots of the game have left their places');
  told = await sides(page);
  check(told.rock[0] === 10 && told.machine[0] === 10, `ten against ten: ${told.rock[0]}, ${told.machine[0]}`);
  const costs = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const from = performance.now();
    for (let i = 0; i < 60; i++) (X.run(1 / 60, {}, 1 / 60, 0), X.mingle(1 / 60));
    return (performance.now() - from) / 60;
  });
  console.log(`     a moment of the game with nineteen others costs ${costs.toFixed(1)} ms here, nothing drawn`);
  await page.keyboard.down('Tab');
  await page.locator('.roll li').first().waitFor({ timeout: 10000 });
  await wait(500);
  const roll = await page.locator('.roll').evaluate((p) => ({ title: p.querySelector('h2').textContent, rows: p.querySelectorAll('li').length, over: Math.max(p.scrollHeight - p.clientHeight, p.getBoundingClientRect().bottom - innerHeight) }));
  await page.screenshot({ path: join(out, 'open_roll.png') });
  await page.keyboard.up('Tab');
  check(roll.title === 'Dans ce désert : 20 sur 20' && roll.rows === 20 && roll.over <= 1, `the list holds all of them (${JSON.stringify(roll)})`);

  // no voices among strangers; one still calls and writes
  await page.keyboard.press('KeyB');
  await wait(300);
  const quiet = await page.evaluate(() => ({ mic: window.__VOICES__.speech.mic, shown: document.querySelectorAll('.speak').length, joined: window.__ARRAKIS__.company.joined }));
  check(quiet.mic !== 'open' && quiet.mic !== 'asks' && quiet.shown === 0 && !quiet.joined, `nobody speaks among strangers (${JSON.stringify(quiet)})`);

  // over to the other side: full, then not any more
  await page.keyboard.press('Escape');
  await page.locator('.pause').waitFor({ timeout: 10000 });
  check((await page.locator('.pause .invitation').count()) === 0, 'no link in the pause either');
  await page.locator('.pause .sides label').first().click();
  check(await until(page, () => /L’autre camp a assez de monde/.test(document.querySelector('.pause .sides p')?.textContent ?? ''), null, 8000) && (await sides(page)).machine[0] === 10, 'one may not go over to a side that is full, and reads why');
  await page.screenshot({ path: join(out, 'open_pause.png') });
  all.splice(all.findIndex((x) => x.camp === 'rock'), 1)[0].leave();
  await until(page, () => window.__ARRAKIS__.company.guests.size === 18);
  await page.locator('.pause .sides label').first().click();
  check(await until(page, () => window.__ARRAKIS__.journey.tally.camp === 'rock' && window.__ARRAKIS__.company.look.camp === 'rock', null, 8000), 'once somebody of it has left, one may');

  // the line breaks
  const lines = page.lines.length;
  await page.evaluate(() => window.__ROOM__.socket.close());
  for (let i = 0; i < 100 && page.lines.length === lines; i++) await wait(100);
  await until(page, () => window.__ROOM__.tie === 'open' && window.__ARRAKIS__.company.guests.size === 18, null, 20000);
  check(page.lines.length > lines && /camp=rock&at=1$/.test(page.lines.at(-1)) && (await page.evaluate(() => window.__ARRAKIS__.journey.tally.camp)) === 'rock', `the line breaks: one comes back to the same game, on the same side (${page.lines.at(-1)})`);
  for (const x of all) x.leave();
  await page.context().close();
}

async function thumb() {
  like = null;
  await wait(1500);
  const [page, door] = await visitor({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true }, 'en', 'Join a game');
  await door.scrollIntoViewIfNeeded();
  await wait(500);
  await page.screenshot({ path: join(out, 'open_ways.png') });
  await door.tap();
  check(await until(page, () => document.querySelector('.together-says')?.textContent === 'Nobody is there yet: you open the game'), 'on a phone, nobody there: one is told');
  await wait(1500);
  await page.screenshot({ path: join(out, 'open_thumb.png') });
  await page.evaluate(() => window.__ARRAKIS__.stop());
  await page.getByRole('button', { name: 'Join', exact: true }).tap();
  await lives(page);
  const alone = await page.evaluate(() => ({ camp: window.__ARRAKIS__.journey.tally.camp, at: window.__ARRAKIS__.journey.place.x, mic: document.querySelectorAll('.speak').length }));
  check(alone.camp === 'rock' && alone.at < -1000 && alone.mic === 0, `the first one has the side they want, and begins there (${JSON.stringify(alone)})`);
  await page.context().close();
}

const parts = { game, thumb };
for (const [name, go] of Object.entries(parts)) if (!only || only === name) await go();
check(errors.length === 0, `no error${errors.length ? `: ${[...new Set(errors)].slice(0, 4).join(' | ')}` : ''}`);
await browser.close();
console.log(failed ? `${failed} FAILED` : 'all good');
process.exit(failed ? 1 : 0);
