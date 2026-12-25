// One worm for two people: two games of their own, played step by step without a picture, and what they say to one another
// carried over with the delays of a network, by the rules of server/src/index.js.
//   npm run build && npx vite preview --port 4173 &   then   npm run test:worm [http://127.0.0.1:4173/]
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://127.0.0.1:4173/';
const DT = 1 / 30;
/** Steps played at once; seconds from one person to the server, or back. */
const PACK = 3;
const LATE = [0.05, 0.09];
/** The server gives the worm to someone else when whoever is on it has not spoken for so long, seconds. */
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
  const near = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
  /** The orders of a hand, for what one is up to. */
  const wish = () => {
    const { ride } = hunt;
    if (does === 'walks') return { ahead: 1 };
    if (does === 'runs') return { ahead: 1, fast: true };
    if (does === 'jumps') return { land: true };
    if (does !== 'rides') return {};
    if (journey.mode === 'walking') {
      if (ride.ahead > 0 || ride.dazed > 0) return {};
      const o = ride.outward(journey.flat.clone());
      journey.azimuth += near(journey.azimuth, Math.atan2(-o.x, o.y)) * (1 - Math.exp(-2.4 * DT));
      const bites = ride.away < 4.5 && ride.edges.some((e) => e > 0.03 - DT && e <= 0.03);
      return { ...(ride.away > 1.6 ? { ahead: 1, fast: true } : {}), ...(bites ? { act: true, hold: true } : {}) };
    }
    if (ride.grip === 'climbs') return ride.warns > 0.45 || ride.shakes > 0.15 ? { hold: true } : { ahead: 1 };
    return ride.plunges ? { hold: true } : {};
  };
  const place = (i) => company.worm.joints[i].matrixWorld.elements.slice(12, 15);
  window.pair = {
    /** `under`: it is there already, under the sand, and comes to pass beside them. */
    begin({ start, at, azimuth, under, plays }) {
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
      if (under) {
        hunt.at.set(under[0], 0, under[1]);
        hunt.met = true;
        X.run(DT - 1e-7, {}, DT, 0);
        hunt.surface(journey.prey);
      }
      [now, out, box, does] = [start, [], [], plays];
    },
    does: (what) => (does = what),
    /** The sand under them is so much higher than it is, metres: their feet touch it first. */
    dune(more) {
      const { land } = hunt.ride;
      hunt.ride.land = Object.create(land, { height: { value: (x, z) => land.height(x, z) + more } });
    },
    play(heard, steps) {
      box.push(...heard);
      const seen = [];
      for (let k = 0; k < steps; k++) {
        while (box.length && box[0][0] <= now) company.hear(box.shift()[1]);
        X.run(DT - 1e-7, wish(), DT, 0);
        if (does === 'jumps') does = 'waits';
        now += DT;
        company.step(DT);
        for (const word of [company.tell(journey), company.lore(hunt)]) if (word) out.push([now, word]);
        const other = [...company.guests.values()][0];
        const { ride } = hunt;
        seen.push({
          now, deed: hunt.deed, clock: hunt.clock, follows: hunt.follows, grip: ride.grip, passenger: ride.passenger, mode: journey.mode, dark: hunt.dark, ahead: ride.ahead,
          places: hunt.deed === 'passes' || hunt.deed === 'stands' ? [place(0), place(12)] : [[hunt.at.x, 0, hunt.at.z]], other: other?.perched ?? false,
        });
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
    await page.goto(`${url}?lang=en#play`);
    await page.waitForFunction(() => window.__ARRAKIS__?.running, null, { timeout: 120000 });
    await page.evaluate(() => window.__ARRAKIS__.stop());
    await page.waitForFunction(() => window.__ARRAKIS__.journey?.hunt?.ride.worm.skin, null, { timeout: 120000 });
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
    dune: (i, more) => pages[i].evaluate((m) => window.pair.dune(m), more),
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
const PASS = [{ at: [-1500, -2000], azimuth: 1.05, under: [838, -3350], plays: 'rides' }, { at: [-1518, -1990], azimuth: 1.05, plays: 'rides' }];

// ---- one wakes it, the other sees all of it
{
  let still = false;
  const [a, b] = await play(145, WALK, async (hand, [one]) => {
    if (!still && one.deed === 'dives') still = !!(await hand.does(0, 'waits'));
  });
  const all = 'away comes dives listens stands leaves passes';
  check(order(a) === all && order(b) === all, `one wakes it, both see the same: ${order(b)}`);
  const far = Object.fromEntries(['comes', 'stands', 'passes'].map((d) => [d, apart(a, b, d)]));
  check(far.comes < 3 && far.stands < 20 && far.passes < 4, `at the same place: ${Object.entries(far).map(([d, m]) => `${d} ${m.toFixed(1)} m`).join(', ')} apart`);
}
// ---- both climb on it; whoever leads it jumps, a moment after the sand is at the feet of the other one
{
  let [jumped, landed] = [false, Infinity];
  const [a, b] = await play(110, PASS, async (hand, [one, two], t) => {
    if (!jumped && one.grip === 'rides' && two.grip === 'rides') {
      jumped = true;
      await hand.dune(1, 1.5);
      await hand.does(0, 'jumps');
    } else if (jumped && one.mode === 'walking') landed = Math.min(landed, t);
    return t > landed + 3;
  });
  check(b.some((s) => s.other), 'the other one is seen on its hide');
  check(b.some((s) => s.grip === 'rides' && s.passenger), 'a second one climbs on it, and goes along');
  const last = b.at(-1);
  await pages[1].evaluate(() => window.pair.dune(-1.5));
  check(jumped && a.at(-1).mode === 'walking' && last.grip === 'rides' && !last.passenger && a.at(-1).follows, 'the first one jumps: the second one leads it');
  const jump = Math.max(...b.slice(1).map((s, i) => (s.deed === 'passes' && b[i].deed === 'passes' && s.now - b[0].now > 5 ? Math.hypot(...s.places[0].map((x, k) => x - b[i].places[0][k])) : 0)));
  check(jump < 12, `it never leaps: ${jump.toFixed(1)} m at most from one picture to the next`);
}
// ---- one still makes noise in the silence
{
  const [a, b] = await play(90, [WALK[0], { ...WALK[1], at: [-1450, 1500] }]);
  check(a.some((s) => s.deed === 'takes' && s.dark === 1), 'whoever walks on is taken');
  check(order(b).endsWith('takes away') && b.every((s) => s.dark === 0), 'the other one sees it, and is not');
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
