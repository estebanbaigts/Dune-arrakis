// The spice harvester. It is where the hour says, for everyone; it comes by itself, last of all; it stands on the sand,
// stops whoever walks into it, sends a craft aside that stands in its way, throws sparks when it is shot at; its beacons turn
// and its horn calls when the Gouffre comes, which keeps away from it; one hears it, and is told where it is.
//   npm run build && npx vite preview --port 4173 &   then   npm run test:harvester [http://127.0.0.1:4173/] [computer|phone]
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
const PATIENCE = 200000;
let failed = 0;
const errors = [];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });

/** Once around, metres, and its pace: src/experience/harvester/Rows.ts. */
const [LAP, PACE] = [2 * (900 + Math.PI * 70), 1.6];
/** The hour at which it is so many metres along its way. */
const hourAt = (u) => (LAP * 800000 + u) / PACE;

async function visit(device, lang, enter) {
  const check = (ok, what) => {
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${device.isMobile ? 'phone' : 'computer'}: ${what}`);
    if (!ok) failed++;
  };
  const context = await browser.newContext(device);
  await still(context);
  await context.addInitScript(() => {
    // what is played: how long it lasts, and through which gain
    window.__PLAYED__ = [];
    const { start } = AudioBufferSourceNode.prototype;
    const { connect } = AudioNode.prototype;
    AudioNode.prototype.connect = function (to, ...rest) {
      this.__to = to;
      return connect.call(this, to, ...rest);
    };
    AudioBufferSourceNode.prototype.start = function (...a) {
      window.__PLAYED__.push({ source: this, long: this.buffer.duration, loop: this.loop });
      return start.apply(this, a);
    };
    window.wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => (m.type() === 'error' || /Not heard|harvester/i.test(m.text())) && errors.push(m.text().slice(0, 300)));
  await page.goto(`${url}?lang=${lang}&clock=0#play`);
  const button = page.getByRole('button', { name: enter, exact: true }).first();
  await button.waitFor({ timeout: PATIENCE });
  await page.waitForFunction(() => window.__ARRAKIS__?.journey, null, { timeout: PATIENCE });
  await page.evaluate(() => window.__ARRAKIS__.stop()); // what is not drawn leaves the processor to what comes
  await button[device.isMobile ? 'tap' : 'click']();
  check(await page.waitForFunction(() => window.__ARRAKIS__.plume, null, { timeout: PATIENCE }).then(() => true, () => false), 'it comes by itself, once one plays, and its dust with it');
  await page.evaluate((hour) => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    const H = X.harvester;
    X.stop();
    J.hurry();
    J.tremor.most = 0.3; // what lives under the sand stays there
    let T = hour;
    X.hour = () => T;
    window.at = (h) => H.step((T = h), X.camera.position);
    window.at(hour);
    /** a place on its own axes: to its left, up, ahead; and back */
    window.beside = (x, y, z) => H.heart.clone().set(x, y, z).applyMatrix4(H.group.matrixWorld);
    window.seen = (v) => v.clone().applyMatrix4(H.home).toArray();
    /** so many seconds, for everything */
    window.live = (seconds, wish = {}, look) => {
      for (let t = 0; t < seconds; t += 0.05) {
        T += 0.05;
        H.step(T, X.camera.position);
        X.run(0.05, typeof wish === 'function' ? wish() : wish, 0.05, 0);
        look?.(t);
      }
      X.onJourney(J, 0.05);
    };
  }, hourAt(450));
  return { page, check };
}

/** Where it is, how it stands, how much of the graphics card it takes. */
async function stands(page, check) {
  const s = await page.evaluate(([a, b]) => {
    const X = window.__ARRAKIS__;
    const H = X.harvester;
    const { land } = X.desert;
    window.at(b);
    const there = H.group.position.clone();
    window.at(a);
    const here = H.group.position.clone();
    // the shoes that carry it: how far over the sand their lowest point is
    const under = [];
    for (const x of [-18, 18]) for (const z of [-20, 0, 14]) {
      const v = window.beside(x, 0, z);
      under.push(v.y - land.height(v.x, v.z));
    }
    return { here: here.toArray(), moved: here.distanceTo(there), under, stones: X.journey.solids.letters.map((l) => Math.round(Math.hypot(l.x - here.x, l.z - here.z))) };
  }, [hourAt(450), hourAt(466)]);
  check(Math.hypot(s.here[0] + 1470, s.here[2] + 2050) < 0.5, `the hour alone says where it is (${s.here.map((x) => x.toFixed(1))})`);
  check(Math.abs(s.moved - 16) < 0.6, `it goes 1.6 metres per second (${(s.moved / 10).toFixed(2)})`);
  check(s.under.every((d) => Math.abs(d) < 2.5), `it stands on the sand (${s.under.map((d) => d.toFixed(1))} m)`);
  check(Math.min(...s.stones) > 600, `far from the stones (${Math.min(...s.stones)} m)`);
  const read = await page.evaluate(pictures);
  check(read.most <= 16, `no shader reads more than the 16 pictures an Apple chip allows (at most ${read.most}, ${read.programs} shaders)`);
}

async function computer() {
  const { page, check } = await visit({ viewport: { width: 900, height: 620 } }, 'fr', 'Entrer');
  await stands(page, check);

  // ---- on foot
  const foot = await page.evaluate(() => {
    const J = window.__ARRAKIS__.journey;
    const { solids, walker } = J;
    const waist = () => solids.iron(walker.position.clone().setY(walker.position.y + 1.1));
    const put = (x, z) => {
      const v = window.beside(x, 0, z);
      walker.place(v.x, v.z);
    };
    window.live(0.4);
    // straight at its flank
    put(60, 0);
    let least = Infinity;
    const to = () => {
      const p = window.beside(0, 0, 0);
      J.azimuth = Math.atan2(p.x - walker.position.x, walker.position.z - p.z);
      return { ahead: 1 };
    };
    window.live(20, to, () => (least = Math.min(least, waist())));
    const flank = { least, x: window.seen(walker.position)[0] };
    // standing still in front of it
    put(4, 105);
    least = Infinity;
    window.live(75, {}, () => (least = Math.min(least, waist())));
    return { flank, front: { least, at: window.seen(walker.position) }, mode: J.mode };
  });
  check(foot.mode === 'walking' && foot.flank.least > 0.4 && Math.abs(foot.flank.x) > 10, `one walks into its flank, and no further (${foot.flank.least.toFixed(2)} m from the iron, ${Math.abs(foot.flank.x).toFixed(0)} m from its middle)`);
  check(foot.front.least > 0.4, `standing in its way, one is pushed aside (${foot.front.least.toFixed(2)} m at the closest, then ${foot.front.at.map((x) => x.toFixed(0))})`);

  // ---- a craft that stands in its way
  const craft = await page.evaluate(() => {
    const J = window.__ARRAKIS__.journey;
    const { flight: f, solids, walker } = J;
    const away = window.beside(200, 0, 200);
    walker.place(away.x, away.z);
    const c = window.beside(3, 0, 95);
    f.settle(c.x, c.z);
    f.position.copy(f.restAt);
    f.stance.plant(f.position, f.turn);
    let [least, fast] = [Infinity, 0];
    const was = f.position.clone();
    window.live(75, {}, () => {
      least = Math.min(least, solids.iron(f.position));
      fast = Math.max(fast, f.position.distanceTo(was) / 0.05);
      was.copy(f.position);
    });
    return { least, fast, feet: f.stance.standing, grounded: f.grounded };
  });
  check(craft.least > 6 && craft.grounded && craft.feet === 2, `an ornithopter that stands in its way steps aside (${craft.least.toFixed(1)} m from the iron, at most ${craft.fast.toFixed(1)} m/s, ${craft.feet} feet on the sand)`);

  // ---- bolts
  const struck = await page.evaluate(() => {
    const { guns } = window.__ARRAKIS__.journey;
    const met = [];
    guns.onStrike = ((was) => (what, heard) => (met.push(what), was?.(what, heard)))(guns.onStrike);
    for (const [a, b] of [[[80, 25, 0], [0, 20, 0]], [[0, 60, -150], [0, 25, 0]], [[60, 10, 120], [60, -6, 40]]]) {
      const from = window.beside(...a);
      guns.bolts.shoot(from, window.beside(...b).sub(from).normalize(), 300, 3, 0);
      for (let i = 0; i < 90 && guns.bolts.bolts.length; i++) guns.advance(1 / 60);
    }
    return met;
  });
  check(struck.join() === 'iron,iron,sand', `bolts strike sparks out of it, and the sand beside it (${struck})`);

  // ---- what one hears
  const heard = await page.evaluate(async () => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    const loops = () => Math.max(0, ...window.__PLAYED__.filter((p) => p.loop && Math.abs(p.long - 12.4) < 0.2).map((p) => p.source.__to.gain.value));
    const stay = async (x, z) => {
      const v = window.beside(x, 0, z);
      J.walker.place(v.x, v.z);
      for (let i = 0; i < 30; i++) {
        window.live(0.05);
        await window.wait(0.06);
      }
      return loops();
    };
    await stay(45, 0);
    await window.wait(1.5);
    return { near: await stay(45, 0), far: await stay(1500, 0) };
  });
  check(heard.near > 0.25 && heard.far < 0.03, `one hears it from close by, and hardly from afar (${heard.near.toFixed(2)}, then ${heard.far.toFixed(3)})`);

  // ---- the Gouffre
  const worm = await page.evaluate(async () => {
    const J = window.__ARRAKIS__.journey;
    const { hunt, solids, walker } = J;
    const { land } = window.__ARRAKIS__.desert;
    window.__PLAYED__.length = 0; // minutes go by in seconds: what was played is let go
    J.tremor.most = 1;
    const v = window.beside(70, 0, 60);
    walker.place(v.x, v.z);
    const deeds = new Set();
    let [least, turned, alone] = [Infinity, false, true];
    alone = !window.__ARRAKIS__.harvester.alarm;
    for (let i = 0; i < 1000 && !(turned && deeds.has('dives')) ; i++) {
      window.live(0.25, { ahead: 1, fast: true, turn: 0.004 }, () => {
        deeds.add(hunt.deed);
        if (hunt.deed === 'away') return;
        const p = hunt.at.clone();
        p.y = Math.max(p.y, land.height(p.x, p.z) + 5);
        least = Math.min(least, solids.iron(p));
      });
      turned ||= window.__ARRAKIS__.harvester.alarm;
    }
    for (let i = 0; i < 12; i++) {
      window.live(0.05);
      await window.wait(0.05);
    }
    const horn = window.__PLAYED__.some((p) => !p.loop && Math.abs(p.long - 4.6) < 0.1);
    window.__PLAYED__.length = 0;
    J.tremor.most = 0;
    window.live(160, {}, () => hunt.deed !== 'away' && deeds.add(hunt.deed));
    return { alone, turned, horn, least, deeds: [...deeds], after: window.__ARRAKIS__.harvester.alarm, deed: hunt.deed };
  });
  check(worm.alone && worm.turned, `its beacons turn once the Gouffre comes (${worm.deeds})`);
  check(worm.horn, 'and its horn calls');
  check(worm.least > 100, `the Gouffre keeps away from it (${worm.least.toFixed(0)} m)`);
  check(worm.deed !== 'away' || !worm.after, 'once it is gone the beacons stop');

  // ---- one is told
  await page.evaluate(() => {
    const J = window.__ARRAKIS__.journey;
    J.report.found = false;
    J.report.flown = 0;
    J.tremor.most = 0;
    const { x, z } = J.first ? { x: 0, z: 200 } : J.flight.position;
    J.flight.settle(0, 300);
    J.flight.position.copy(J.flight.restAt);
    J.flight.stance.plant(J.flight.position, J.flight.turn);
    J.walker.place(-9, 306);
    window.live(0.2);
    window.live(0.05, { act: true });
    window.live(16);
    window.live(12, { rise: 1 });
    return x + z;
  });
  const words = () => page.evaluate(() => document.querySelector('.say')?.textContent ?? '');
  const told = await page.waitForFunction(() => {
    window.__ARRAKIS__.onJourney(window.__ARRAKIS__.journey, 0.05);
    return /moissonneuse de braise, à \d,\d km/.test(document.querySelector('.say')?.textContent ?? '');
  }, null, { timeout: 8000 }).then(() => true, () => false);
  check(told, `in the air, one is told where it is: “${await words()}”`);
  await page.evaluate(() => window.__ARRAKIS__.run(1 / 60, {}, 1 / 60, 2));
  await page.screenshot({ path: join(out, 'harvester_told.png') });
  await page.evaluate(() => window.live(45, { rise: 0.2 }));
  check(await page.waitForFunction(() => {
    window.__ARRAKIS__.onJourney(window.__ARRAKIS__.journey, 0.05);
    return !/moissonneuse/.test(document.querySelector('.say')?.textContent ?? '');
  }, null, { timeout: 8000 }).then(() => true, () => false), 'then no longer');
  await page.context().close();
}

async function phone() {
  const { page, check } = await visit({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, 'en', 'Enter');
  await stands(page, check);
  // a picture of it at work, with its dust
  const seen = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const v = window.beside(120, 30, 90);
    const to = window.beside(0, 20, -10);
    X.still_({ eye: v.toArray(), at: to.toArray(), fov: 55, sun: [X.light.azimuth, X.light.elevation], time: 7 }, 3);
    return { machine: X.harvester.group.visible, dust: X.plume.mesh.visible, triangles: X.harvester.meshes.reduce((n, m) => n + (m.geometry.index?.count ?? 0) / 3, 0) };
  });
  check(seen.machine && seen.dust && seen.triangles < 250000, `it and its dust are in the picture (${Math.round(seen.triangles / 1000)} thousand triangles)`);
  await page.screenshot({ path: join(out, 'harvester_phone.png') });
  await page.context().close();
}

for (const [name, part] of Object.entries({ computer, phone })) {
  if (only && only !== name) continue;
  const since = Date.now();
  await part().catch((e) => {
    failed++;
    console.log(`FAIL ${name}: ${e.message}`);
  });
  console.log(`     ${name}: ${((Date.now() - since) / 1000).toFixed(0)} s`);
}
if (errors.length) failed++;
console.log(`${errors.length ? 'FAIL' : 'ok  '} nothing went wrong on the pages${errors.length ? `:\n${errors.join('\n')}` : ''}`);
await browser.close();
process.exit(failed ? 1 : 0);
