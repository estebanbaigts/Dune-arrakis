// One Gouffre for two people: two games of their own, played step by step without a picture, and what they say to one another
// carried over with the delays of a network, by the rules of server/src/index.js.
//   npm run build && npx vite preview --port 4173 &   then   npm run test:hunt [http://127.0.0.1:4173/]
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://127.0.0.1:4173/';
const DT = 1 / 30;
/** Steps played at once; seconds from one person to the server, or back. */
const PACK = 3;
const LATE = [0.05, 0.09];
/** The server gives the Gouffre to someone else when whoever leads it has not spoken for so long, seconds. */
const SILENT = 3;
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};
const errors = [];

/** Runs in the page: someone who knows what to do, and what they see. */
function inside(DT) {
  const X = window.__ARRAKIS__;
  const { journey, company } = X;
  const { hunt } = journey;
  X.stop();
  X.pace.share = 0.05;
  X.resize();
  X.sizeTargets();
  let [now, seed, out, box, does] = [0, 1, [], [], 'waits'];
  const random = () => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646;
  company.clock = () => now;
  company.onSay = (what) => out.push([now, what]);
  /** The orders of a hand, for what one is up to. */
  const wish = () => {
    if (does === 'walks') return { ahead: 1 };
    return {};
  };
  const point = () => X.gouffre.point(journey.eye.clone()).toArray();
  window.pair = {
    begin({ start, at, azimuth, plays }) {
      Math.random = random;
      seed = 7;
      company.rest();
      if (!X.playing) {
        X.goal = X.state.progress = 1;
        X.play();
      }
      journey.hurry();
      X.run(0.2, {}, DT, 0);
      journey.walker.place(...at);
      journey.azimuth = azimuth;
      journey.pitch = 0;
      hunt.rest();
      [now, out, box, does] = [start, [], [], plays];
    },
    does: (what) => (does = what),
    play(heard, steps) {
      box.push(...heard);
      const seen = [];
      for (let k = 0; k < steps; k++) {
        while (box.length && box[0][0] <= now) company.hear(box.shift()[1]);
        X.run(DT - 1e-7, wish(), DT, 0);
        now += DT;
        company.step(DT);
        for (const word of [company.tell(journey), company.lore(hunt)]) if (word) out.push([now, word]);
        const stands = hunt.deed === 'stands';
        seen.push({ now, deed: hunt.deed, clock: hunt.clock, follows: hunt.follows, mode: journey.mode, dark: hunt.dark, places: [stands ? point() : [hunt.at.x, 0, hunt.at.z]] });
      }
      const said = JSON.parse(JSON.stringify(out));
      out = [];
      return { said, seen };
    },
  };
}

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const pages = await Promise.all(
  ['A', 'B'].map(async (who) => {
    const page = await (await browser.newContext({ viewport: { width: 320, height: 200 } })).newPage();
    page.on('pageerror', (e) => errors.push(`${who}: ${e}`));
    page.on('console', (m) => m.type() === 'error' && errors.push(`${who}: ${m.text().slice(0, 300)}`));
    await page.goto(`${url}?lang=en&clock=0#play`);
    await page.waitForFunction(() => window.__ARRAKIS__?.running, null, { timeout: 120000 });
    await page.evaluate(() => window.__ARRAKIS__.stop());
    await page.waitForFunction(() => window.__ARRAKIS__.gouffre, null, { timeout: 120000 });
    await page.evaluate(inside, DT);
    return page;
  }),
);

let start = 1000;
/** Plays until `each` says it is over, or for so many seconds; what both saw, step by step. */
async function play(seconds, both, each = () => false) {
  start += 1000;
  let now = start;
  await Promise.all(pages.map((page, i) => page.evaluate((one) => window.pair.begin(one), { start, ...both[i] })));
  let leads = 0;
  const people = [1, 2].map((id) => ({ id, here: true, on: false, heard: now, lines: [], last: 0 }));
  const send = (to, when, m) => {
    if (!to.here) return;
    to.last = Math.max(to.last, when + LATE[0] + (LATE[1] - LATE[0]) * Math.random());
    to.lines.push([to.last, m]);
  };
  const tell = (when, m, but) => people.forEach((p) => p !== but && send(p, when, m));
  const lead = (when, id) => {
    leads = id;
    for (const p of people) p.on = false;
    tell(when, { t: 'worm', id });
  };
  const hear = (me, when, m) => {
    if (!me.here) return;
    me.heard = when;
    if (m.t === 's') me.on = m.on === 1;
    if (m.t === 's' || (m.t === 'way' && leads === me.id)) tell(when, { ...m, id: me.id }, me);
    if (m.t !== 'worm') return;
    const other = people.find((p) => p.here && p.id === leads);
    if (m.take && (!other || other === me || !other.on || when - other.heard > SILENT)) lead(when, me.id);
    else if (!m.take && other === me) lead(when, 0);
    else if (m.take) send(me, when, { t: 'worm', id: leads });
  };
  people.forEach((p, i) => send(p, now, { t: 'hi', you: p.id, place: i, who: [[people[1 - i].id, 1 - i, 'x']], worm: 0 }));
  const saw = [[], []];
  const hand = {
    does: (i, what) => pages[i].evaluate((w) => window.pair.does(w), what),
    leaves(i) {
      people[i].here = false;
      tell(now, { t: 'out', id: people[i].id });
      if (leads === people[i].id) lead(now, 0);
    },
  };
  while (now < start + seconds) {
    const until = now + DT * PACK;
    const got = await Promise.all(pages.map((page, i) => {
      const { lines } = people[i];
      const heard = lines.filter(([when]) => when <= until);
      people[i].lines = lines.filter(([when]) => when > until);
      return page.evaluate(([h, n]) => window.pair.play(h, n), [heard, PACK]);
    }));
    now = until;
    got.flatMap(({ said }, i) => said.map(([when, m]) => [when + LATE[0], people[i], m])).sort((a, b) => a[0] - b[0]).forEach(([when, me, m]) => hear(me, when, m));
    got.forEach(({ seen }, i) => saw[i].push(...seen));
    if (await each(hand, got.map(({ seen }) => seen.at(-1)), now - start)) break;
  }
  return saw;
}

/** Whoever follows sees it a moment later than whoever leads: how far apart it is then, metres, for nine moments out of ten. */
function apart(leads, follows, deed) {
  let best = Infinity;
  for (let late = 0; late < 0.8; late += DT) {
    const all = [];
    for (const s of follows) {
      const o = leads[Math.round((s.now - late - leads[0].now) / DT)];
      if (!s.follows || s.deed !== deed || o?.deed !== deed) continue;
      all.push(Math.max(...s.places.map((p, i) => Math.hypot(...p.map((x, k) => x - o.places[i][k])))));
    }
    if (all.length > 20) best = Math.min(best, all.sort((a, b) => a - b)[Math.floor(0.9 * all.length)]);
  }
  return best;
}
const order = (saw) => saw.map((s) => s.deed).filter((d, i, all) => d !== all[i - 1]).join(' ');
const WALK = [{ at: [-1118, 1255], azimuth: 1.03, plays: 'walks' }, { at: [-1095, 1275], azimuth: 1.03, plays: 'waits' }];

// ---- one wakes it, the other sees all of it
{
  let still = false;
  const [a, b] = await play(230, WALK, async (hand, [one]) => {
    if (!still && one.deed === 'dives') still = !!(await hand.does(0, 'waits'));
  });
  const all = 'away comes dives listens stands leaves away';
  check(order(a) === all && order(b) === all, `one wakes it, both see the same: ${order(b)}`);
  const far = Object.fromEntries(['comes', 'stands'].map((d) => [d, apart(a, b, d)]));
  check(far.comes < 3 && far.stands < 20, `at the same place: ${Object.entries(far).map(([d, m]) => `${d} ${m.toFixed(1)} m`).join(', ')} apart`);
}
// ---- one still makes noise in the silence
{
  const [a, b] = await play(150, [WALK[0], { ...WALK[1], at: [-1450, 1500] }]);
  check(a.some((s) => s.deed === 'takes' && s.dark === 1), 'whoever walks on is taken');
  check(order(b).endsWith('takes leaves away') && b.every((s) => s.dark === 0), `the other one sees it, and is not: ${order(b)}`);
}
// ---- the one who leads it leaves
{
  let left = false;
  const [, b] = await play(60, WALK, (hand, [, two]) => {
    if (left || two.deed !== 'comes' || two.clock < 3) return false;
    left = true;
    hand.leaves(0);
  });
  check(order(b) === 'away comes strays away', `whoever woke it is gone, and so is it: ${order(b)}`);
}
check(errors.length === 0, `no error${errors.length ? `: ${[...new Set(errors)].slice(0, 4).join(' | ')}` : ''}`);
await browser.close();
console.log(failed ? `${failed} FAILED` : 'all good');
process.exit(failed ? 1 : 0);
