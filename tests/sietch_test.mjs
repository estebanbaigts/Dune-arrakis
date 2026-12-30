// The sietch, and what the spice is for. The rock comes last of all, stands where nobody watches it appear, and is as solid as it
// looks: one walks through its cleft, its court, its great door and its hall, never through a wall; a craft never flies into it, and
// stands down beside it or in its court. In there nothing under the sand hears one. Each side brings its spice home, and one wins.
//   npm run build && npx vite preview --port 4173 &   then   npm run test:sietch [http://127.0.0.1:4173/] [walk|craft|deck|camps|phone]
// Nearly nothing is drawn: it proves what happens, never how fast it is drawn.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pictures } from './pictures.mjs';
import { still } from './still.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://127.0.0.1:4173/';
const only = process.argv[3];
const out = join(dirname(fileURLToPath(import.meta.url)), 'output');
mkdirSync(out, { recursive: true });
const PATIENCE = 240000;
let failed = 0;
const errors = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });

/** In the open desert, the rock there, nothing drawn. `cloak`: by its number, it says which side one is on. */
async function visit(device, lang, enter, cloak = 1) {
  const context = await browser.newContext(device);
  await still(context);
  await context.addInitScript((cloak) => {
    localStorage.setItem('arrakis-look', JSON.stringify([0, cloak]));
    Element.prototype.requestPointerLock = undefined;
    // what is played: how long it lasts
    window.__PLAYED__ = [];
    const { start } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...a) {
      window.__PLAYED__.push(this.buffer.duration);
      return start.apply(this, a);
    };
    window.wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
  }, cloak);
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => (m.type() === 'error' || /Not heard|sietch/i.test(m.text())) && errors.push(m.text().slice(0, 300)));
  await page.goto(`${url}?lang=${lang}&clock=0#play`);
  const button = page.getByRole('button', { name: enter, exact: true }).first();
  await button.waitFor({ timeout: PATIENCE });
  await page.waitForFunction(() => window.__ARRAKIS__?.journey, null, { timeout: PATIENCE });
  await page.evaluate(() => window.__ARRAKIS__.stop()); // what is not drawn leaves the processor to what comes
  await button[device.isMobile ? 'tap' : 'click']();
  check(await page.waitForFunction(() => window.__ARRAKIS__.site, null, { timeout: PATIENCE }).then(() => true, () => false), 'the sietch comes by itself, once one plays');
  await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    X.stop();
    J.hurry();
    J.tremor.most = 0.3; // what lives under the sand stays there
    /** across and into the rock, metres: a place in the world, and back */
    window.put = (a, d) => J.walker.place(...X.site.walk.world(a, d));
    window.own = ({ x, z } = J.walker.position) => X.site.walk.own(x, z);
    window.level = (y = J.walker.position.y) => y - X.site.sietch.told.level;
    /** so many seconds, for everything, and what one is told then */
    window.live = (seconds, wish = {}, look) => {
      for (let t = 0; t < seconds - 1e-6; t += 1 / 30) {
        X.run(1 / 30, wish, 1 / 30, 0);
        X.site.step(1 / 30);
        look?.(t);
        wish = { ...wish, act: false, land: false };
      }
      X.onJourney(J, 0.1);
    };
    window.go = (a, d, most = 60, look) => {
      const [x, z] = X.site.walk.world(a, d);
      let t = 0;
      for (; t < most; t += 1 / 30) {
        const p = J.walker.position;
        if (Math.hypot(x - p.x, z - p.z) < 1.5) break;
        J.azimuth = Math.atan2(x - p.x, p.z - z);
        window.live(1 / 30, { ahead: 1, fast: true }, look);
      }
      return t < most;
    };
    window.told = async () => (await window.wait(0.15), document.querySelector('.cockpit')?.innerText ?? document.body.innerText);
  });
  return page;
}
/** It stands there now, wherever one looks. */
const stand = (page) => page.evaluate(() => {
  const X = window.__ARRAKIS__;
  if (!X.site.on) X.site.set(true, X.renderer, X.desert.shades);
  window.live(0.1);
});

async function walk() {
  const page = await visit({ viewport: { width: 900, height: 620 } }, 'fr', 'Entrer');
  // ---- it never appears under one's eyes
  const comes = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    const { x, z } = X.site.mouth;
    const look = (away) => (J.azimuth = Math.atan2(x - J.walker.position.x, J.walker.position.z - z) + away);
    // as it is asked at each picture of a page that plays
    const comes = (away) => {
      look(away);
      X.run(0.1, {}, 0.05, 1);
      X.site.set(false, X.renderer, X.desert.shades);
      X.running = true;
      X.stand();
      X.running = false;
      return X.site.on;
    };
    return { watched: comes(0), then: comes(Math.PI) };
  });
  check(!comes.watched && comes.then, `it never appears under one’s eyes (${comes.watched}, then ${comes.then})`);
  await stand(page);
  const read = await page.evaluate(pictures);
  check(read.most <= 16, `no shader reads more than the 16 pictures an Apple chip allows (at most ${read.most}, ${read.programs} shaders)`);

  // ---- through the cleft, into the court
  const way = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    X.site.sietch.wide = X.site.sietch.open = 0;
    window.put(-40, -196);
    let [least, off, sinks] = [Infinity, 0, 0];
    const look = () => {
      const { x, y, z } = J.walker.position;
      least = Math.min(least, X.site.walk.wall(x, z) ?? 9);
      off = Math.max(off, Math.abs(y - J.land.height(x, z)));
      // the sand one sees is the sand one stands on; behind the door it is stone
      if (window.own()[1] < 45) sinks = Math.max(sinks, Math.abs(J.land.still(x, z) - J.land.height(x, z)));
    };
    const there = [[-44, -172], [-33, -140], [-10, -106], [-18, -72], [-3, -36], [-1, 20], [-1, 52]].map(([a, d]) => window.go(a, d, 60, look));
    const r = { there, least, off, sinks, home: J.report.home, door: J.report.door };
    window.go(-1, 70, 5);
    return { ...r, stops: window.own()[1] };
  });
  check(way.there.every(Boolean), `one walks through its cleft into its court (${way.there})`);
  check(way.least > 0.35, `never into a wall (${way.least.toFixed(2)} m at the closest)`);
  check(way.off < 0.6 && way.sinks < 0.12, `on its sand (${way.off.toFixed(2)} m), which is where one sees it (${way.sinks.toFixed(2)} m)`);
  check(way.home && way.door === 'opens' && way.stops < 58.2, `its great door is shut (stopped at ${way.stops.toFixed(1)} m)`);
  const says = await page.evaluate(() => window.told());
  check(/Ouvrir la grande porte/.test(says), 'one is told how to open it');

  // ---- the door
  const door = await page.evaluate(async () => {
    const J = window.__ARRAKIS__.journey;
    const before = window.__PLAYED__.length;
    window.live(0.2);
    for (let i = 0; i < 20; i++) await window.wait(0.1); // its sound comes
    window.live(0.1, { act: true });
    for (let i = 0; i < 10; i++) { window.live(0.1); await window.wait(0.1); }
    const heard = window.__PLAYED__.slice(before).filter((s) => Math.abs(s - 8.4) < 0.3).length;
    window.live(8);
    const says = await window.told();
    const inside = [window.go(-1, 66, 20), window.go(-1, 98, 20), window.go(-14, 118, 20)];
    window.go(-1, 140, 8);
    const { x, z } = J.walker.position;
    return { heard, says, inside, pool: window.__ARRAKIS__.site.walk.pool(x, z), level: window.level(), noise: J.tremor.noise, home: J.report.home };
  });
  check(door.heard === 1, `it is heard as it opens (${door.heard})`);
  check(/Fermer la grande porte/.test(door.says), 'and may be shut again');
  check(door.inside.every(Boolean) && Math.abs(door.level) < 1.5, `one walks into its hall (${door.inside}, ${door.level.toFixed(2)} m)`);
  check(door.pool > 0 && door.pool < 3.2, `the basin stops one (${door.pool.toFixed(2)} m from the water)`);
  check(door.home && door.noise < 0.02, `nothing under the sand hears one in there (${door.noise.toFixed(3)})`);
  const calls = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    window.live(0.1, { call: true });
    const { x, z } = X.site.mouth;
    const to = X.journey.pilot;
    return { coming: X.journey.report.coming, x, z, seen: JSON.stringify([to.goal ?? to.to ?? null]) };
  });
  check(calls.coming, 'called from there, the ornithopter comes to its mouth');
  await page.close();
}

async function craft() {
  const page = await visit({ viewport: { width: 900, height: 620 } }, 'en', 'Enter');
  await stand(page);
  const flown = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    const f = J.flight;
    const { walk } = X.site;
    const c = f.position;
    J.walker.place(c.x + 5, c.z + 3);
    window.live(0.2);
    window.live(0.1, { act: true });
    J.hurry();
    window.live(12);
    J.hurry();
    window.live(5, { rise: 1 });
    const mode = J.mode;
    const put = (a, d, y, ta, td) => {
      const [x, z] = walk.world(a, d);
      const [tx, tz] = walk.world(ta, td);
      c.set(x, X.site.sietch.told.level + y, z);
      f.heading = J.azimuth = Math.atan2(tx - x, z - tz);
      f.up = f.side = J.pitch = 0;
    };
    // straight at it, from its four sides
    const hits = [[60, -330, 60, 60, 300], [-60, 420, 90, -60, -300], [360, 60, 100, -300, 60], [-360, 120, 40, 300, 120]].map(([a, d, y, ta, td]) => {
      put(a, d, y, ta, td);
      f.ahead = 40;
      let least = Infinity;
      window.live(12, { ahead: 1 }, () => (least = Math.min(least, J.solids.distance(c))));
      return least;
    });
    // down: over the rock, over its cleft, over its court
    const down = [[60, 60, 260], [-14, -80, 230], [0, 0, 230]].map(([a, d, y]) => {
      put(a, d, y, a, d + 10);
      f.ahead = 0;
      window.live(0.1, { land: true });
      let [t, least] = [0, Infinity];
      for (; t < 60 && !f.grounded; t += 0.1) window.live(0.1, {}, () => (least = Math.min(least, J.solids.distance(c))));
      const r = { t, least, over: c.y - J.land.height(c.x, c.z), feet: f.stance.standing };
      window.live(3);
      window.live(3, { rise: 1 });
      return r;
    });
    return { mode, hits, down };
  });
  check(flown.mode === 'flying' && flown.hits.every((m) => m > 4), `it never flies into the rock (${flown.hits.map((m) => m.toFixed(1))} m at the closest)`);
  check(flown.down.every((d) => d.t < 45 && d.least > 4 && Math.abs(d.over) < 5), `from over the rock it finds sand to stand on (${flown.down.map((d) => `${d.t.toFixed(0)} s, ${d.least.toFixed(1)} m`)})`);
  await page.close();
}

/** The place high in its rock where craft land: one stands down on it, goes down into its court by the lift, and up again. */
async function deck() {
  const page = await visit({ viewport: { width: 900, height: 620 } }, 'fr', 'Entrer');
  await stand(page);
  const landed = await page.evaluate(async () => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    const f = J.flight;
    const { walk } = X.site;
    const c = f.position;
    J.walker.place(c.x + 5, c.z + 3);
    window.live(0.2);
    window.live(0.1, { act: true });
    J.hurry();
    window.live(12);
    J.hurry();
    window.live(5, { rise: 1 });
    // from the open, as one flies: towards it, then the key that lands, a little before it
    const [x, z] = walk.world(130, -430);
    const [tx, tz] = walk.world(112, -152);
    c.set(x, X.site.sietch.told.level + 78, z);
    f.heading = J.azimuth = Math.atan2(tx - x, z - tz);
    f.up = f.side = J.pitch = 0;
    f.ahead = 30;
    window.live(1, { ahead: 1 });
    J.report.flown = 200;
    J.report.told = 1e3; // the hour may have opened a pocket of spice: one has been told
    window.live(0.1);
    const says = await window.told();
    let least = Infinity;
    const look = () => (least = Math.min(least, J.solids.distance(c)));
    for (let t = 0; t < 40 && Math.hypot(tx - c.x, tz - c.z) > f.halt + 2; t += 0.1) {
      J.azimuth = Math.atan2(tx - c.x, c.z - tz);
      window.live(0.1, { ahead: 0.8, rise: X.site.sietch.told.level + 66 > c.y ? 0.5 : 0 }, look);
    }
    window.live(0.1, { land: true }, look);
    let t = 0;
    for (; t < 40 && !f.grounded; t += 0.1) window.live(0.1, {}, look);
    window.live(2);
    const [a, d] = walk.own(c.x, c.z);
    return { says, t, least, a, d, high: c.y - X.site.sietch.told.level, feet: f.stance.standing, height: f.height, noise: J.tremor.noise, heed: J.tremor.heed, mode: J.mode };
  });
  check(/Une plateforme dans la roche, à \d+ m/.test(landed.says), `in front of it one is told that there is a place to land (${landed.says.split('\n').find((l) => /plateforme/.test(l)) ?? landed.says})`);
  check(landed.mode === 'ready' && Math.abs(landed.high - 45 - 3.5) < 0.5 && landed.feet === 2, `one lands on it, on both feet (${landed.t.toFixed(0)} s, ${landed.high.toFixed(1)} m up, ${landed.feet} feet, at ${landed.a.toFixed(0)}, ${landed.d.toFixed(0)})`);
  check(landed.least > 4, `without touching the rock (${landed.least.toFixed(1)} m at the closest)`);
  check(landed.noise < 0.02 && landed.heed < 0.05, `nothing under the sand hears it up there (${landed.noise.toFixed(3)})`);

  const cave = await page.evaluate(async () => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    window.live(0.1, { act: true });
    J.hurry();
    for (let i = 0; i < 60 && J.mode !== 'walking'; i++) window.live(0.2);
    const out = window.level();
    const says = await window.told();
    let [low, high] = [Infinity, -Infinity];
    const look = () => ([low, high] = [Math.min(low, window.level()), Math.max(high, window.level())]);
    // over its edge, on three sides: one stays on it
    for (const [a, d] of [[86, -165], [112, -200], [145, -150]]) window.go(a, d, 9, look);
    const edge = window.own();
    const way = [window.go(124, -146, 20, look), window.go(122, -118, 20, look), window.go(112, -106, 20, look)];
    window.live(0.2);
    return { out, says, low, high, edge, way, door: J.report.door, deck: J.report.deck, tells: await window.told(), below: J.land.height(...X.site.walk.world(112, -170)) - X.site.sietch.told.level };
  });
  check(Math.abs(cave.out - 45) < 0.3 && /Au fond de la grotte/.test(cave.says), `one steps out up there, and is told where the way in is (${cave.out.toFixed(2)} m)`);
  check(cave.low > 44.7 && cave.high < 45.3, `nobody falls off it (${cave.low.toFixed(2)} to ${cave.high.toFixed(2)} m)`);
  check(cave.below < 20, `under it the sand is where it was (${cave.below.toFixed(1)} m)`);
  check(cave.way.every(Boolean) && cave.door === 'descends' && /monte-charge/.test(cave.tells), `one walks to the door at the back of its cave (${cave.way}, ${cave.door})`);

  // ---- through that door, and down
  const down = await page.evaluate(async () => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    const { hoist } = X.site;
    window.live(0.1, { act: true });
    let [dark, t, fast, off, last] = [0, 0, 0, 0, null];
    const seen = [];
    for (; t < 40; t += 1 / 30) {
      window.live(1 / 30, { ahead: 1, side: 0.5 });
      dark = Math.max(dark, 1 - J.light);
      if (!hoist.rides) { if (seen.length) break; continue; }
      const y = window.level();
      if (last !== null) fast = Math.max(fast, Math.abs(y - last) * 30);
      last = y;
      seen.push(y);
      off = Math.max(off, Math.abs(y - hoist.high));
    }
    window.live(1);
    const [a, d] = window.own();
    return { dark, t, fast, off, from: seen[0], to: window.level(), a, d, light: J.light, home: J.report.home, noise: J.tremor.noise, on: J.land.height(J.walker.position.x, J.walker.position.z) - X.site.sietch.told.level };
  });
  check(down.dark > 0.98 && down.light > 0.99, `it is dark behind it for a moment (${down.dark.toFixed(2)}, then ${(1 - down.light).toFixed(2)})`);
  check(down.from > 38 && down.to < 0.6 && down.off < 0.02 && down.fast < 5, `the lift takes one down along the court (from ${down.from?.toFixed(1)} to ${down.to.toFixed(1)} m in ${down.t.toFixed(0)} s, ${down.fast.toFixed(1)} m/s at most)`);
  check(down.home && Math.hypot(down.a, down.d) < 42 && down.noise < 0.02, `one is in the court (${down.a.toFixed(0)}, ${down.d.toFixed(0)})`);

  // ---- and back up
  const up = await page.evaluate(async () => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    const { hoist } = X.site;
    const out = window.go(0, 10, 20);
    // someone else has taken it up: one calls it
    hoist.high = hoist.goal = 38.5;
    const back = window.go(21, 30, 20);
    window.live(0.2);
    const calls = { door: J.report.door, says: await window.told() };
    window.live(0.1, { act: true });
    window.live(8);
    const there = { high: hoist.high, door: J.report.door, says: await window.told() };
    window.live(0.1, { act: true });
    const steps = [];
    let t = 0;
    for (; t < 40 && (hoist.rides || t < 0.5); t += 0.1) { window.live(0.1); steps.push(window.level()); }
    window.live(2);
    return { out, back, calls, there, t, level: window.level(), own: window.own(), light: J.light, deck: J.report.deck, stops: hoist.stops };
  });
  check(up.out && up.back && up.calls.door === 'calls' && /Appeler le monte-charge/.test(up.calls.says), `when it is up there one calls it (${up.calls.door})`);
  check(up.there.high < 0.2 && up.there.door === 'rises' && /jusqu’à la plateforme/.test(up.there.says), `it comes (${up.there.high.toFixed(2)} m, ${up.there.door})`);
  check(Math.abs(up.level - 45) < 0.1 && up.deck && up.light > 0.99 && Math.abs(up.own[0] - 112) < 1, `and takes one back to the cave (${up.level.toFixed(1)} m, ${up.own.map((v) => v.toFixed(0))}, ${up.t.toFixed(0)} s)`);

  // ---- the craft left in front of its cleft: called from up there, it comes up there
  const calls = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    const f = J.flight;
    const { x, z } = X.site.mouth;
    f.position.set(x, X.site.sietch.told.level + 3, z);
    f.park(x, z, 1);
    window.go(120, -118, 20);
    window.live(0.1, { call: true });
    let [t, least] = [0, Infinity];
    for (; t < 150 && (J.report.coming || t < 1); t += 0.1) window.live(0.1, {}, () => !f.grounded && (least = Math.min(least, J.solids.distance(f.position))));
    window.live(1);
    const [a, d] = X.site.walk.own(f.position.x, f.position.z);
    return { t, least, a, d, high: f.position.y - X.site.sietch.told.level, grounded: f.grounded, feet: f.stance.standing };
  });
  check(calls.grounded && Math.abs(calls.high - 48.5) < 0.6 && calls.feet === 2 && calls.least > 3.5, `called from up there, it lands up there (${calls.t.toFixed(0)} s, ${calls.high.toFixed(1)} m, at ${calls.a.toFixed(0)}, ${calls.d.toFixed(0)}, ${calls.least.toFixed(1)} m from the rock at the closest)`);
  await page.close();
}

async function camps() {
  const page = await visit({ viewport: { width: 900, height: 620 } }, 'fr', 'Entrer');
  await stand(page);
  const rock = await page.evaluate(async () => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    const { gather: g, tally, report: r } = J;
    const camp = tally.camp;
    g.held = 1500;
    window.put(-1, 100);
    window.live(0.2);
    const far = { gives: r.gives, says: await window.told() };
    let d = 100;
    for (; d < 140 && !r.gives; d += 0.5) {
      window.put(-1, d);
      window.live(0.05);
    }
    const near = await window.told();
    window.live(0.1, { act: true });
    const given = { held: g.held, scores: [...r.scores], says: await window.told() };
    window.live(8);
    g.held = 600;
    window.live(0.1);
    window.live(0.1, { act: true });
    return { camp, far, near, given, won: r.won, round: tally.round, then: [...r.scores], says: await window.told() };
  });
  check(rock.camp === 'rock' && !rock.far.gives && /1500 g à porter au bassin/.test(rock.far.says), 'a warm cloak: one is told to bring the spice to the basin of the sietch');
  check(/Laisser la braise au bord du bassin/.test(rock.near), 'beside the water one may leave it');
  check(rock.given.held === 0 && rock.given.scores.join() === '1500,0' && /1500 g livrés/.test(rock.given.says), `it counts for one’s side (${rock.given.scores})`);
  check(rock.won === 'rock' && rock.round === 1 && rock.then.join() === '0,0' && /gagnent la manche/.test(rock.says), `the first with 2000 g wins, and it all begins again (${rock.won}, ${rock.then})`);

  // ---- the craft it came with: near home, one steps out with all of it
  const home = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    const { flight: f, gather: g } = J;
    const out = {};
    for (const [name, a, d] of [['far', 0, -900], ['near', 0, 0]]) {
      const [x, z] = X.site.walk.world(a, d);
      f.settle(x, z);
      f.position.copy(f.restAt);
      f.stance.plant(f.position, f.turn);
      J.walker.place(x + 5, z + 3);
      window.live(0.3);
      g.held = 0;
      g.stored = 250;
      window.live(0.1, { act: true });
      J.hurry();
      window.live(14);
      J.hurry();
      const aboard = J.mode;
      window.live(0.1, { act: true });
      for (let i = 0; i < 60 && J.mode !== 'walking'; i++) window.live(0.2);
      out[name] = { aboard, mode: J.mode, held: g.held, stored: g.stored };
    }
    return out;
  });
  check(home.far.aboard === 'ready' && home.far.stored === 250 && home.far.held === 0, `far from home the spice stays aboard (${JSON.stringify(home.far)})`);
  check(home.near.mode === 'walking' && home.near.held === 250 && home.near.stored === 0, `close to it one steps out with all of it on one’s back (${JSON.stringify(home.near)})`);

  // ---- the other side
  const machine = await page.evaluate(async () => {
    const J = window.__ARRAKIS__.journey;
    J.tally.camp = 'machine';
    J.gather.held = 90;
    const { x, z } = J.machine.heart;
    // from each side of it: before it, behind it, along its flanks; and under it
    const { x: wx, y: wz } = J.machine.post.way;
    const sides = [];
    for (let k = 0; k < 8; k++) {
      const [c, s] = [Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4)];
      let d = 60;
      for (J.walker.place(x + 200, z), window.live(0.05); d > 0 && !J.report.gives; d -= 1) {
        J.walker.place(x + d * (c * wx - s * wz), z + d * (c * wz + s * wx));
        window.live(0.02);
      }
      sides.push(d);
    }
    J.walker.place(x, z);
    window.live(0.02);
    const under = J.report.gives;
    J.walker.place(x + 200, z);
    window.live(0.05);
    let far = 60;
    for (; far > 8 && !J.report.gives; far -= 0.5) {
      J.walker.place(x + far, z);
      window.live(0.05);
    }
    const says = await window.told();
    window.live(0.1, { act: true });
    // what the others say of it: the highest number is right for each of them, and nonsense is not believed
    J.tally.hear([1, 0, 71, 0, 400]);
    J.tally.hear([1, 0, 71, 0, 300, 72, 30, 0]);
    J.tally.hear([1, 0, 73, -5, 1e9]);
    J.tally.hear([1, 0, 74, 60]);
    J.tally.hear([0, 0, 75, 900, 0]);
    return { far, sides, under, says, scores: [...J.tally.totals], told: J.tally.told };
  });
  check(machine.far > 8 && /Jeter la braise dans la machine/.test(machine.says), `a cold cloak: the harvester takes it (${machine.far} m from its middle)`);
  check(machine.sides.every((d) => d > 12) && machine.under, `from whichever side one comes, and under it too (${machine.sides.join(', ')} m)`);
  check(machine.scores.join() === '30,490' && machine.told.length === 2 + 3 * 3, `what the others brought counts too, and one passes it on (${machine.scores}; ${machine.told.length} numbers)`);

  // ---- several of them, each on their own machine, with nobody who keeps the score
  const all = await page.evaluate(() => {
    const Tally = window.__ARRAKIS__.journey.tally.constructor;
    const make = (camp) => {
      const t = Object.assign(new Tally(), { camp, wins: [] });
      t.onWin = (c) => t.wins.push(c);
      return t;
    };
    const talk = (...some) => {
      for (let k = 0; k < 3; k++) {
        const said = some.map((t) => t.told);
        some.forEach((t, i) => said.forEach((b, j) => i !== j && b && t.hear(b)));
      }
    };
    const [a, b, c] = [make('rock'), make('rock'), make('rock')];
    a.bring(100);
    b.bring(100);
    talk(a, b);
    const both = b.totals;
    // the first one is gone, a third one comes; two bring some at the same moment; the first one is back
    talk(b, c);
    b.bring(100);
    c.bring(100);
    talk(b, c);
    const gone = c.totals;
    talk(a, b, c);
    const back = a.totals;
    const [d, e] = [make('rock'), make('machine')];
    d.bring(1950);
    e.bring(1950);
    talk(d, e);
    d.bring(100);
    e.bring(100);
    talk(d, e);
    return { both, gone, back, tie: [d.last, e.last, d.round, e.round, ...d.totals] };
  });
  check(all.both.join() === '200,0' && all.gone.join() === '400,0' && all.back.join() === '400,0', `two who bring some at the same moment both count, also once somebody has left, and nobody counts twice (${JSON.stringify(all)})`);
  check(all.tie.join() === 'rock,rock,1,1,0,0', `both sides win at the same moment: everyone names the same one (${all.tie})`);
  await page.close();
}

async function phone() {
  const page = await visit({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true }, 'fr', 'Entrer');
  await stand(page);
  await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    X.site.sietch.wide = X.site.sietch.open = 0;
    window.put(-1, 52);
    window.live(0.3);
  });
  const button = page.getByRole('button', { name: 'Ouvrir la grande porte' });
  check(await button.waitFor({ timeout: 5000 }).then(() => true, () => false), 'on a phone the words themselves open the door');
  await button.tap();
  const wide = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    X.run(0.1, X.hands?.(0.05) ?? {}, 0.05, 0);
    window.live(8);
    return [X.site.wide, X.site.sietch.open];
  });
  check(Number(wide[0]) === 1 && wide[1] > 0.98, `and it opens (${wide})`);
  const read = await page.evaluate(pictures);
  check(read.most <= 16, `no shader reads more than the 16 pictures a phone allows (at most ${read.most})`);
  await page.close();
}

const parts = { walk, craft, deck, camps, phone };
for (const [name, part] of Object.entries(parts)) {
  if (only && only !== name) continue;
  console.log(`---- ${name}`);
  await part().catch((e) => check(false, `${name}: ${String(e).slice(0, 600)}`));
}
check(errors.length === 0, `no error${errors.length ? `: ${errors.slice(0, 5).join(' | ')}` : ''}`);
await browser.close();
console.log(failed ? `${failed} failed` : 'all good');
process.exit(failed ? 1 : 0);
