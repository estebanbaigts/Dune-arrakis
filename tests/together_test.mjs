// Two people in one desert, each in a browser of their own: a computer that opens it, a phone that comes by the link.
// Each chooses who they are and the colour of their cloak, and that is what the other sees; they wait, walk, step aboard
// and fly; Tab shows who is here; they talk; a line that breaks mends itself; who leaves is gone.
// Nobody walks through anybody: neither their body, bone by bone, nor their craft.
// Then a server that does not answer, and a desert that is full.
//   npm run build && npx vite preview --port 4173 &   and   npm --prefix server run dev &
//   then   npm run test:together [http://127.0.0.1:4173/] [meet|bodies|line|talk] [online]
// `online`: they meet through the real server, the one the site uses (ONLINE in src/content/rooms.ts), not this machine's.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { still } from './still.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://127.0.0.1:4173/';
const online = process.argv.includes('online');
const only = process.argv.slice(3).find((a) => a !== 'online');
/** What the address says to meet on this machine. */
const here = online ? '' : '&rooms';
const out = join(dirname(fileURLToPath(import.meta.url)), 'output');
mkdirSync(out, { recursive: true });
const PATIENCE = 180000;
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};
const errors = [];
const proxy = online && process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
const browser = await chromium.launch({ proxy, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

/** `look`: what they chose the last time, by its numbers (src/content/looks.ts). */
async function visitor(who, address, device, look = [0, 0]) {
  const context = await browser.newContext(device);
  await still(context);
  await context.addInitScript((look) => location.protocol !== 'about:' && localStorage.setItem('arrakis-look', localStorage.getItem('arrakis-look') ?? JSON.stringify(look)), look);
  const page = await context.newPage();
  page.fremen = [];
  page.on('request', (r) => /fremen_/.test(r.url()) && page.fremen.push(r.url().match(/fremen_(\w+)\.glb/)[1]));
  page.on('pageerror', (e) => errors.push(`${who}: ${e}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${who}: ${m.text().slice(0, 300)}`));
  await page.goto(address.includes('clock=') ? address : address.replace('?', '?clock=0&'));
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
const open = (page) => page.getByRole('button', { name: 'Play with friends' });

/** Two people meet. */
async function meet() {
  const computer = await visitor('computer', `${url}?lang=en${here}#play`, { viewport: { width: 640, height: 400 } });
  await open(computer).waitFor({ timeout: PATIENCE });
  await until(computer, () => !document.querySelector('.ways button:disabled'));
  await open(computer).click();
  const link = await computer.getByLabel('Link to this desert').inputValue();
  check((online ? /\?salon=[a-z0-9]{10}#play$/ : /\?salon=[a-z0-9]{10}&rooms=#play$/).test(link), `there is a link to send: ${link}`);
  await computer.getByLabel('Your name').fill('Nour');
  // ---- one stands there oneself, and chooses
  const wears = ([who, cloak]) => {
    const { mirror } = window.__ARRAKIS__.company;
    const { fremen, group } = mirror.figure;
    return mirror.on && group.visible && fremen?.kind.root.userData.who === who && mirror.figure.cloak === cloak;
  };
  check(await until(computer, wears, ['sentinel', 'natural']), `one sees oneself before one goes (${lap()})`);
  await computer.getByRole('radio', { name: 'Teal' }).check({ force: true });
  check(await until(computer, wears, ['sentinel', 'teal']), 'the cloak changes at once');
  await computer.getByRole('radio', { name: 'The Silent' }).check({ force: true });
  check(await until(computer, wears, ['elder', 'teal']), `then whoever wears it (${lap()})`);
  // which side one is on has nothing to do with the colour
  const side = () => computer.evaluate(() => document.querySelector('.sides :checked + span').textContent);
  const before = await side();
  await computer.getByRole('radio', { name: 'Reapers' }).check({ force: true });
  check(before === 'Watchers' && (await side()) === 'Reapers' && (await computer.evaluate(() => window.__ARRAKIS__.company.look.cloak)) === 'teal', 'one takes a side, whatever the colour');
  const turned = () => computer.evaluate(() => window.__ARRAKIS__.company.mirror.asked);
  await computer.mouse.move(520, 200);
  await computer.mouse.down();
  await computer.mouse.move(400, 200, { steps: 4 });
  await computer.mouse.up();
  check(Math.abs((await turned()) + (5 * 120) / 640) < 0.02, 'a hand on the picture turns them');
  check((await computer.evaluate(() => localStorage.getItem('arrakis-look'))) === '[0,0]', 'nothing is kept before one goes');
  await computer.screenshot({ path: join(out, 'together_dialog.png') });
  await computer.getByRole('button', { name: 'Enter together' }).click();
  check(await until(computer, () => window.__ARRAKIS__.playing), `the first one is in the desert (${lap()})`);
  check((await other(computer)) === null, 'and alone there');
  check(await computer.evaluate(() => !window.__ARRAKIS__.company.mirror.on && localStorage.getItem('arrakis-look') === '[2,7,1]'), 'one no longer sees oneself, and one’s choice is kept');

  const phone = await visitor('phone', link.replace('?', '?lang=en&'), { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true }, [1, 3]);
  await open(phone).waitFor({ timeout: PATIENCE });
  await until(phone, () => !document.querySelector('.ways button:disabled'));
  check((await phone.locator('.chapter:visible .ways button').first().textContent()) === 'Play with friends', 'who comes by the link is first shown the way to the others');
  await open(phone).tap();
  await phone.getByLabel('Your name').fill('Ilan');
  check(await until(phone, wears, ['bearer', 'rust']), `they look like the last time (${lap()})`);
  await phone.screenshot({ path: join(out, 'together_phone.png') });
  await phone.getByRole('button', { name: 'Enter together' }).tap();
  check(await until(phone, () => window.__ARRAKIS__.playing), `the second one too (${lap()})`);
  check(await until(computer, () => document.querySelector('.news')?.textContent === 'Ilan is here, on the other side'), 'the first one is told, and on which side they are');
  const seen = () => [...window.__ARRAKIS__.company.guests.values()].some((g) => g.shown && g.onFoot);
  check((await until(computer, seen)) && (await until(phone, seen)), `they see one another (${lap()})`);

  // each looks like what they chose, standing on the sand
  const looks = ([who, cloak]) => {
    const g = [...window.__ARRAKIS__.company.guests.values()][0];
    const { fremen, group } = g?.figure ?? {};
    const seen = fremen?.meshes.filter((m) => m.visible && m.name.startsWith('Body_')).length;
    return g?.onFoot && group.visible && seen === 1 && fremen.kind.root.userData.who === who && g.figure.cloak === cloak && g.shades.figure.mesh.visible;
  };
  check((await until(computer, looks, ['bearer', 'rust'])) && (await until(phone, looks, ['elder', 'teal'])), `each sees what the other chose, with a shadow (${lap()})`);
  // two small windows: the light ones
  check(computer.fremen.join() === 'sentinel_light,elder_light,bearer_light' && phone.fremen.join() === 'bearer_light,elder_light', `each brings those it has seen, no other: ${computer.fremen} and ${phone.fremen}`);

  const [a, b, fromPhone, fromComputer] = [await me(computer), await me(phone), await other(phone), await other(computer)];
  check(fromPhone.name === 'Nour' && fromComputer.name === 'Ilan', 'each knows the name of the other');
  check(apart(a.craft, b.craft) > 35 && apart(fromPhone.craft, a.craft) < 0.5 && apart(fromComputer.craft, b.craft) < 0.5, 'their crafts wait apart, each where its owner has it');

  // ---- one turns to the other and walks
  await until(computer, () => window.__ARRAKIS__.journey.mode === 'walking');
  await computer.evaluate(() => {
    const { journey, company } = window.__ARRAKIS__;
    const { x, z } = [...company.guests.values()][0].craft.group.position;
    journey.azimuth = Math.atan2(x - journey.walker.position.x, journey.walker.position.z - z);
  });
  check(await until(computer, () => /^Ilan/.test(document.querySelector('.names p')?.textContent ?? '')), 'a name is written over the other one');
  await computer.keyboard.down('KeyW');
  await until(computer, ([x, , z]) => { const { position: p } = window.__ARRAKIS__.journey.walker; return Math.hypot(p.x - x, p.z - z) > 3.5; }, a.feet);
  await until(phone, ([x, , z]) => { const { waist: p } = [...window.__ARRAKIS__.company.guests.values()][0].figure; return Math.hypot(p.x - x, p.z - z) > 1; }, a.feet);
  const mid = await other(phone);
  await computer.keyboard.up('KeyW');
  await computer.waitForTimeout(2500);
  const [walked, shown] = [await me(computer), await other(phone)];
  check(apart(walked.feet, a.feet) > 3 && apart(mid.feet, a.feet) > 1, `one walks ${apart(walked.feet, a.feet).toFixed(1)} m, and the other sees it`);
  check(apart(walked.feet, shown.feet) < 0.3, `to the same place (${apart(walked.feet, shown.feet).toFixed(2)} m apart)`);
  await computer.screenshot({ path: join(out, 'together_computer.png') });

  // ---- who is here
  // those the game plays are in it too, and say so (tests/pilots_test.mjs)
  const rows = (page) => page.evaluate(() => [...document.querySelectorAll('.roll li')].filter((l) => !l.querySelector('.roll-bot')).map((l) => l.innerText.replace(/\s+/g, ' ').trim()));
  await computer.keyboard.down('Tab');
  await until(computer, () => /\d m$/.test(document.querySelectorAll('.roll li')[1]?.innerText.trim() ?? ''));
  const [listed, focus] = [await rows(computer), await computer.evaluate(() => document.activeElement?.tagName)];
  await computer.screenshot({ path: join(out, 'together_list.png') });
  await computer.keyboard.up('Tab');
  check(listed.length === 2 && listed[0] === 'Nour (you) The Silent, Reapers on foot' && /^Ilan The Sails, Watchers ?the other side on foot \d+ m$/.test(listed[1]), `Tab shows who is here: ${listed.join(' | ')}`);
  check(focus === 'BODY' && (await until(computer, () => !document.querySelector('.roll'))), 'as long as it is held');
  await phone.getByRole('button', { name: 'Who is here' }).tap();
  await until(phone, () => [...document.querySelectorAll('.roll li')].filter((l) => !l.querySelector('.roll-bot')).length === 2);
  await phone.screenshot({ path: join(out, 'together_list_phone.png') });
  check((await rows(phone))[1]?.match(/^Nour The Silent, Reapers ?the other side on foot/) != null, 'a thumb has a button for it');
  await phone.getByRole('button', { name: 'Who is here' }).tap();
  check(await until(phone, () => !document.querySelector('.roll')), 'which closes it too');

  // ---- the line breaks
  await computer.evaluate(() => {
    const { guests } = window.__ARRAKIS__.company;
    guests.delete = (id) => ((window.went = true), Map.prototype.delete.call(guests, id)); // they may be back before anyone looks
  });
  await phone.evaluate(() => window.__ROOM__.socket.close());
  check(await until(computer, () => window.went && window.__ARRAKIS__.company.guests.size < 2), 'a line that breaks: the other one goes');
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
  check(await until(phone, () => [...window.__ARRAKIS__.company.guests.values()][0]?.craft.beat.rate > 0), 'the other sees its wings beat');
  await computer.keyboard.down('Space');
  await until(computer, () => window.__ARRAKIS__.journey.report.height > 12);
  await computer.keyboard.down('KeyW');
  await computer.waitForTimeout(2500);
  await computer.keyboard.up('KeyW');
  await computer.keyboard.up('Space');
  // it goes on for a while, and what the other sees comes a little later: they agree once it hangs still
  let [flies, isSeen] = [];
  for (let t = 0; t < 40; t += 2) {
    await computer.waitForTimeout(2000);
    [flies, isSeen] = [await me(computer), await other(phone)];
    if (t >= 4 && apart(flies.craft, isSeen.craft) < 4) break;
  }
  check(flies.height > 10 && Math.hypot(...flies.craft.map((v, i) => v - isSeen.craft[i])) < 4, `it flies ${flies.height.toFixed(0)} m high, and is seen there (${Math.hypot(...flies.craft.map((v, i) => v - isSeen.craft[i])).toFixed(1)} m apart)`);
  await phone.screenshot({ path: join(out, 'together_seen.png') });

  // ---- a pause; one leaves
  await computer.keyboard.press('Escape');
  await computer.evaluate(() => document.exitPointerLock?.());
  check(await until(computer, () => document.querySelector('.with')?.textContent.includes('With you: Ilan')), 'a pause tells who is there, and has the link');
  await computer.screenshot({ path: join(out, 'together_pause.png') });
  check(await phone.evaluate(() => [...window.__ARRAKIS__.company.guests.values()][0].camp === 'machine' && !document.querySelector('.names .is-friend')), 'until then they are on two sides');
  await computer.getByRole('radio', { name: 'Watchers' }).check({ force: true });
  check(await until(phone, () => document.querySelector('.news')?.textContent === 'Nour goes over to your side', null, 8000), 'one goes over to the other side in the pause, and they are told');
  check(await until(phone, () => [...window.__ARRAKIS__.company.marks(window.__ARRAKIS__.camera)].every((m) => m.friend && !m.foe) && [...window.__ARRAKIS__.company.guests.values()][0].figure.cloak === 'teal', null, 5000), 'now they spare one another, and nobody changed cloaks');
  await computer.getByRole('button', { name: 'Back to the journey' }).click();
  check(await until(phone, () => window.__ARRAKIS__.company.guests.size === 0), `who leaves is gone (${lap()})`);
  check(await until(computer, () => !window.__ARRAKIS__.playing && window.__ARRAKIS__.company.guests.size === 0), 'and is alone again');
}

/** They talk: calls, words of their own, a place one shows. */
async function talk() {
  const code = `talk${Math.random().toString(36).slice(2, 8).replace(/[^a-z0-9]/g, 'x').padEnd(6, 'x')}`;
  const come = async (who, name, device) => {
    const page = await visitor(who, `${url}?lang=en&salon=${code}${here}#play`, device);
    await until(page, () => document.querySelector('.ways button') && !document.querySelector('.ways button:disabled'));
    await open(page).click();
    await page.getByLabel('Your name').fill(name);
    await page.getByRole('button', { name: 'Enter together' }).click();
    await until(page, () => window.__ARRAKIS__.playing);
    await page.evaluate(() => window.__ARRAKIS__.journey.hurry()); // the way down to the desert is seen elsewhere
    await until(page, () => window.__ARRAKIS__.journey.mode === 'walking');
    return page;
  };
  const [computer, phone] = await Promise.all([
    come('talks', 'Nour', { viewport: { width: 640, height: 400 } }),
    come('answers', 'Ilan', { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true }),
  ]);
  const some = () => [...window.__ARRAKIS__.company.guests.values()].some((g) => g.shown);
  check((await until(computer, some)) && (await until(phone, some)), `talk: two are there (${lap()})`);
  const reads = (page, text) => until(page, (t) => [...document.querySelectorAll('.talk-lines li')].at(-1)?.textContent === t, text);
  const turn = (page, by) => page.evaluate((by) => {
    const { journey, company } = window.__ARRAKIS__;
    const { above } = [...company.guests.values()][0];
    journey.azimuth = Math.atan2(above.x - journey.walker.position.x, journey.walker.position.z - above.z) + by;
    journey.pitch = 0;
  }, by);
  const mark = (page, what) => until(page, (w) => [...document.querySelectorAll('.names p')].some((p) => w.has.every((c) => p.matches(c)) && w.not.every((c) => !p.matches(c)) && p.textContent.includes(w.text)), what);

  // the wheel: its key is held, the mouse points, the key is let go
  const ROUND = ['there', 'foe', 'worm', 'still', 'wait', 'yes', 'board', 'follow', 'come', 'spice'];
  const point = async (page, call) => {
    const { width, height } = page.viewportSize();
    const a = (ROUND.indexOf(call) * 2 * Math.PI) / ROUND.length;
    await page.mouse.move(width / 2, height / 2);
    return () => page.mouse.move(width / 2 + 80 * Math.sin(a), height / 2 - 80 * Math.cos(a));
  };
  const pick = async (page, call, shot) => {
    const go = await point(page, call);
    await page.keyboard.down('KeyN');
    await page.locator('.wheel').waitFor();
    await go();
    if (shot) await page.waitForTimeout(300), await page.screenshot({ path: join(out, shot) });
    await page.keyboard.up('KeyN');
  };

  await turn(phone, 0);
  await pick(computer, 'come', 'talk_wheel.png');
  check((await reads(phone, 'Nour Come here!')) && (await reads(computer, 'You Come here!')), 'the wheel calls, and both read it');
  check(await mark(phone, { has: [], not: ['.is-out'], text: 'Come here!Nour' }), 'it is written over who calls');
  await phone.screenshot({ path: join(out, 'talk_called.png') });
  await turn(phone, Math.PI);
  check(await mark(phone, { has: ['.is-out'], not: [], text: 'Nour' }), 'out of sight, one is shown the way to them');
  await phone.screenshot({ path: join(out, 'talk_behind.png') });

  // one thumb walks, the other one calls: browsers make no click of a second finger
  const cdp = await phone.context().newCDPSession(phone);
  const fingers = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y, id]) => ({ x, y, id })) });
  const second = async (name) => {
    const { x, y, width, height } = await phone.getByRole('button', { name }).boundingBox();
    const at = [x + width / 2, y + height / 2, 2];
    await fingers('touchStart', [[80, 380, 1], at]);
    await phone.waitForTimeout(60);
    await fingers('touchEnd', [at]); // this finger leaves, the other one stays
  };
  await fingers('touchStart', [[80, 420, 1]]);
  await fingers('touchMove', [[80, 380, 1]]);
  await second('Talk to the others');
  const opened = await phone.getByRole('button', { name: 'Follow me' }).waitFor({ timeout: 10000 }).then(() => true, () => false);
  await phone.waitForTimeout(400);
  await phone.screenshot({ path: join(out, 'talk_calls.png') });
  await second('Follow me');
  const walks = await phone.evaluate(() => window.__ARRAKIS__.journey.report.speed);
  await fingers('touchEnd', []);
  check(opened && (await reads(computer, 'Ilan Follow me')) && walks > 1, `a thumb calls too, while the other one walks (${walks.toFixed(1)} km/h)`);
  check((await phone.locator('.wheel').count()) === 0, 'and the wheel is out of the way again');
  // touched, its key leaves it open: a click chooses, and shoots at nobody; the gaze stays where it is meanwhile
  const gaze = () => computer.evaluate(() => window.__ARRAKIS__.journey.azimuth);
  await computer.waitForTimeout(700);
  const go = await point(computer, 'yes');
  const looked = await gaze();
  // both at once: without a graphics card a short press becomes a long one
  const touchN = () => computer.evaluate(() => { for (const type of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(type, { code: 'KeyN', key: 'n', bubbles: true })); });
  await touchN();
  await computer.waitForTimeout(400);
  const stays = (await computer.locator('.wheel').count()) === 1;
  await go();
  await computer.mouse.down();
  await computer.mouse.up();
  check(stays && (await reads(phone, 'Nour OK')) && (await computer.locator('.wheel').count()) === 0, `a touch of its key leaves it open (${stays}), and a click chooses`);
  const moved = Math.abs((await gaze()) - looked);
  check(moved < 1e-6, `one still looks the same way (${moved.toFixed(4)})`);
  await computer.waitForTimeout(700);
  await point(computer, 'yes');
  const lines = await phone.locator('.talk-lines li').count();
  await touchN();
  await computer.waitForTimeout(350);
  await touchN();
  await computer.keyboard.press('Digit1');
  await computer.waitForTimeout(700);
  check((await computer.locator('.wheel').count()) === 0 && (await phone.locator('.talk-lines li').count()) === lines, 'nothing chosen, nothing said; and the figures are for the weapons');

  // ---- words of one's own: the hands that write do not walk
  const feet = (await me(computer)).feet;
  // without waiting for the line to be seen: not one letter is lost, nor taken by the game (E: aboard)
  await computer.keyboard.press('KeyT');
  await computer.keyboard.type('we ride <b>at</b> dawn 1');
  await computer.screenshot({ path: join(out, 'talk_writes.png') });
  await computer.keyboard.press('Enter');
  check(await reads(phone, 'Nour we ride <b>at</b> dawn 1'), 'one writes, and the other reads just that');
  await computer.waitForTimeout(700);
  check(apart((await me(computer)).feet, feet) < 0.05, 'whoever writes does not walk');
  await computer.keyboard.press('KeyT');
  await computer.locator('.talk input').waitFor();
  await computer.keyboard.type('7');
  await computer.keyboard.press('Enter');
  check(await reads(phone, 'Nour 7'), 'a figure is written like the rest');

  // ---- a place
  await computer.waitForTimeout(700);
  await computer.evaluate(() => (window.__ARRAKIS__.journey.pitch = -0.12));
  await computer.waitForTimeout(1200);
  await pick(computer, 'there');
  await reads(phone, 'Nour Go over there');
  const place = (page) => page.evaluate(() => [...window.__ARRAKIS__.company.places.values()][0]?.at.toArray());
  const [meant, understood] = [await place(computer), await place(phone)];
  check(meant && understood && apart(meant, understood) < 1.5 && apart(meant, [feet[0], 0, feet[2]]) > 3, `one shows a place, ${meant ? apart(meant, feet).toFixed(0) : '?'} m away, and the other sees the same one`);
  check((await mark(computer, { has: ['.is-there'], not: [], text: 'Over there' })) && (await mark(phone, { has: ['.is-there'], not: [], text: 'Over there, says Nour' })), 'it is marked for both');
  await computer.screenshot({ path: join(out, 'talk_there.png') });
  await computer.waitForTimeout(700);
  await pick(computer, 'foe');
  check((await reads(phone, 'Nour Enemy there')) && (await mark(phone, { has: ['.is-there'], not: [], text: 'Enemy, says Nour' })) && (await mark(computer, { has: ['.is-there'], not: [], text: 'Enemy' })), 'an enemy too, by its own name');

  // ---- someone who shouts without end, or says what makes no sense
  const before = await phone.evaluate(() => {
    window.count = 0;
    const { company } = window.__ARRAKIS__;
    const { onHeard } = company;
    company.onHeard = (h) => (window.count++, onHeard(h));
    return company.guests.size;
  });
  await computer.evaluate(() => {
    const room = window.__ROOM__;
    for (const w of [[99], [''], [{}], 'x', [null], [' \u200b ']]) room.say({ t: 's', w });
    for (let i = 0; i < 25; i++) room.say({ t: 's', w: [`${i} `.repeat(200), 'a', 1] });
  });
  await phone.waitForTimeout(1500);
  const [count, longest] = await phone.evaluate(() => [window.count, Math.max(...[...document.querySelectorAll('.talk-lines li')].map((l) => l.textContent.length))]);
  check(before === 1 && count > 0 && count <= 6 && longest < 140, `nobody shouts without end: ${count} of 25, ${longest} letters at most`);
}

/** The server does not answer, then does; or the desert is full. */
/** Nobody goes through anybody. The clock of each page is in our hands, but for what is said between them. */
async function bodies() {
  const small = { viewport: { width: 640, height: 400 } };
  const enter = async (page, name) => {
    await open(page).waitFor({ timeout: PATIENCE });
    await until(page, () => !document.querySelector('.ways button:disabled') && window.__ARRAKIS__?.journey);
    await open(page).click();
    await page.getByLabel('Your name').fill(name);
    const link = page.getByLabel('Link to this desert');
    const address = (await link.count()) ? await link.inputValue() : null;
    await page.getByRole('button', { name: 'Enter together' }).click();
    await until(page, () => window.__ARRAKIS__.playing);
    await until(page, () => window.__ARRAKIS__.company.own.figure.fremen);
    // time goes by there as it really does, and nothing is drawn
    await page.evaluate(() => {
      const X = window.__ARRAKIS__;
      X.stop();
      X.journey.hurry();
      window.wish = () => ({});
      window.look = () => {};
      window.live = (s, wish) => {
        for (let t = 0; t < s - 1e-6; t += 1 / 30) {
          X.journey.tremor.most = 0.3; // what lives under the sand stays there, even once it is loaded
          X.run(1 / 30, wish ?? window.wish(), 1 / 30, 0);
          X.mingle(1 / 30);
          X.onJourney?.(X.journey, 1 / 30); // the others are told
          window.look();
        }
      };
      let last = performance.now();
      setInterval(() => {
        const now = performance.now();
        window.live(Math.min((now - last) / 1000, 0.4));
        last = now;
      }, 60);
    });
    return address;
  };
  const a = await visitor('Nour', `${url}?lang=en${here}#play`, small);
  const link = await enter(a, 'Nour');
  const b = await visitor('Ilan', link.replace('?', '?lang=en&'), small, [1, 3]);
  await enter(b, 'Ilan');
  const body = () => { const g = [...window.__ARRAKIS__.company.guests.values()][0]; return g?.onFoot && !!g.figure.fremen; };
  check((await until(a, body)) && (await until(b, body)), `two people, each with a body for the other (${lap()})`);
  // the second one stands on a dune, and looks away
  const spot = await b.evaluate(() => {
    const J = window.__ARRAKIS__.journey;
    J.walker.place(J.flight.position.x + 60, J.flight.position.z + 40);
    return J.walker.position.toArray();
  });
  await until(a, ([x, , z]) => { const { waist: w } = [...window.__ARRAKIS__.company.guests.values()][0].figure; return Math.hypot(w.x - x, w.z - z) < 0.5; }, spot);
  await a.waitForTimeout(1200);
  const bones = await a.evaluate(() => {
    const all = [...window.__ARRAKIS__.company.guests.values()][0].figure.limbs();
    const y = window.__ARRAKIS__.desert.land.height(all[0].a.x, all[0].a.z);
    return { count: all.length, low: Math.min(...all.map((l) => Math.min(l.a.y, l.b.y) - l.r)) - y, high: Math.max(...all.map((l) => Math.max(l.a.y, l.b.y) + l.r)) - y };
  });
  check(bones.count === 16 && Math.abs(bones.low) < 0.12 && bones.high > 1.5 && bones.high < 2.1, `they are solid from the sole to the crown: ${bones.count} limbs, from ${bones.low.toFixed(2)} to ${bones.high.toFixed(2)} m`);
  /** One walks for so long from there, towards the other one, and so far aside; what came of it. */
  const walks = (from, aside, seconds, wish) => a.evaluate(([from, aside, seconds, wish]) => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    const { figure } = [...X.company.guests.values()][0];
    const { waist: w } = figure;
    const [x, z] = [w.x, w.z];
    J.walker.place(x + from[0] * 3, z + from[1] * 3);
    J.walker.speed.set(0, 0);
    J.azimuth = Math.atan2(-from[0], from[1]) + aside;
    const gap = (one, two) => { // between two rods, by looking all along them
      let least = Infinity;
      const at = (l, k) => [l.a.x + (l.b.x - l.a.x) * k, l.a.y + (l.b.y - l.a.y) * k, l.a.z + (l.b.z - l.a.z) * k];
      for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) { const [p, q] = [at(one, i / 12), at(two, j / 12)]; least = Math.min(least, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])); }
      return least - one.r - two.r;
    };
    let [least, touched, near] = [Infinity, 0, Infinity];
    window.look = () => {
      const { x, z } = J.walker.position;
      const flat = Math.hypot(x - w.x, z - w.z);
      near = Math.min(near, flat);
      touched += X.company.touched;
      if (flat < 1.2) for (const m of X.company.own.limbs(J.walker.position)) for (const t of figure.limbs()) least = Math.min(least, gap(m, t));
    };
    window.live(seconds, wish);
    window.look = () => {};
    const p = J.walker.position;
    return { least, near, touched, past: -((p.x - x) * from[0] + (p.z - z) * from[1]), stays: Math.hypot(w.x - x, w.z - z), calm: Math.hypot(J.walker.speed.x, J.walker.speed.y) };
  }, [from, aside, seconds, wish]);
  const straight = await walks([1, 0], 0, 3, { ahead: 1 });
  check((straight.touched > 5 || straight.past > 1) && straight.near > 0.2 && straight.least > -0.05, `one walks straight into the other: ${straight.near.toFixed(2)} m from heart to heart, never inside them (${(100 * straight.least).toFixed(1)} cm)`);
  check(straight.stays < 0.1, 'who stands there is not carried away');
  const runs = await walks([-0.6, 0.8], 0, 2.5, { ahead: 1, fast: true });
  check((runs.touched > 5 || runs.past > 1) && runs.near > 0.2 && runs.least > -0.08, `running too (${runs.near.toFixed(2)} m, ${(100 * runs.least).toFixed(1)} cm)`);
  const held = [];
  let deep = 0;
  for (const from of [[0, 1], [1, 0], [0, -1], [-1, 0], [-0.7, 0.7], [0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]])
    for (const aside of [-0.16, -0.09, -0.04, 0.04, 0.09, 0.16]) {
      const brush = await walks(from, aside, 3, { ahead: 1 });
      deep = Math.min(deep, brush.least);
      if (brush.past < 1) held.push(`${from} ${aside}: ${brush.past.toFixed(1)} m`);
    }
  check(!held.length && deep > -0.05, `a little aside, one goes round them and on, their arms too, each of forty-eight ways (${held.join(', ') || 'never held'}, ${(100 * deep).toFixed(1)} cm)`);
  // ---- their craft
  const hull = await a.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    const { position: c } = [...X.company.guests.values()][0].craft.group;
    let least = Infinity;
    J.walker.place(c.x + 10, c.z + 7);
    J.azimuth = Math.atan2(-10, 7);
    window.look = () => (least = Math.min(least, Math.hypot(J.walker.position.x - c.x, J.walker.position.z - c.z)));
    window.live(6, { ahead: 1 });
    window.look = () => {};
    return least;
  });
  check(hull > 1.8, `nor through their craft (${hull.toFixed(1)} m from its heart)`);
  // ---- the place high in the rock of the sietch, and the lift of its court
  for (const page of [a, b]) {
    await until(page, () => window.__ARRAKIS__.site);
    await page.evaluate(() => { const X = window.__ARRAKIS__; X.site.set(true, X.renderer, X.desert.shades); });
  }
  await b.evaluate(() => {
    const X = window.__ARRAKIS__;
    const [x, z] = X.site.walk.world(112, -106);
    X.journey.walker.place(x, z, X.site.deck.at.y + 1);
    X.journey.walker.speed.set(0, 0);
  });
  await a.evaluate(() => { const X = window.__ARRAKIS__; const [x, z] = X.site.walk.world(0, 0); X.journey.walker.place(x, z); });
  /** How high over the floor of its court the other one is seen; the lift. */
  const seen = () => { const X = window.__ARRAKIS__; const { figure } = [...X.company.guests.values()][0]; return [figure.group.position.y - X.site.sietch.told.level, X.site.hoist.high, X.site.hoist.rides]; };
  const up = await until(a, () => { const X = window.__ARRAKIS__; const { figure: f } = [...X.company.guests.values()][0]; return Math.abs(f.group.position.y - X.site.deck.at.y) < 0.1; });
  check(up, `one stands on the landing, and is seen up there (${(await a.evaluate(seen))[0].toFixed(1)} m)`);
  await b.evaluate(() => window.live(0.1, { act: true }));
  const rides = [];
  for (let i = 0; i < 240; i++) {
    const [high, cage] = await a.evaluate(seen);
    if (high > 2 && high < 38) rides.push(Math.abs(high - cage));
    else if (rides.length && high < 0.3 && cage < 0.3) break;
    await a.waitForTimeout(150);
  }
  const [foot, cage] = await a.evaluate(seen);
  check(rides.length > 4 && Math.max(...rides) < 0.4, `they come down with the lift, for the other one too (${rides.length} times seen, never more than ${(100 * Math.max(...rides)).toFixed(0)} cm from its floor)`);
  check(Math.abs(foot) < 0.6 && cage < 0.6, `and stand in the court (${foot.toFixed(2)} m, the lift at ${cage.toFixed(2)} m)`);
  await Promise.all([a.context().close(), b.context().close()]);
}

async function line() {
  const page = await visitor('line', 'about:blank', { viewport: { width: 480, height: 320 } });
  let answers = 'nothing';
  await page.routeWebSocket(/\/room\//, (ws) => {
    if (answers === 'nothing') ws.close({ code: 1011 });
    else if (answers === 'full') ws.close({ code: 4001 });
    else ws.send(JSON.stringify({ t: 'hi', you: 1, place: 0, who: [], worm: 0 }));
  });
  await page.goto(`${url}?lang=en&clock=0#play`);
  await until(page, () => document.querySelector('.ways button') && !document.querySelector('.ways button:disabled'));
  check(await open(page).waitFor({ timeout: PATIENCE }).then(() => true, () => false), 'the site knows where the others meet, without being asked');
  await page.goto(`${url}?lang=en&clock=0&rooms#play`);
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
  check(await until(page, () => document.querySelector('.together-says')?.textContent === 'This desert is full: twenty people at most'), 'a full desert says so');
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

const parts = { meet, bodies, line, talk };
await Promise.all(Object.entries(parts).map(([name, go]) => (!only || only === name ? go() : null)));
check(errors.length === 0, `no error${errors.length ? `: ${[...new Set(errors)].slice(0, 4).join(' | ')}` : ''}`);
await browser.close();
console.log(failed ? `${failed} FAILED` : `all good, ${lap()}`);
process.exit(failed ? 1 : 0);
