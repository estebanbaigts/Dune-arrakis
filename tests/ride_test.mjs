// The two machines of the sand, the Blade and the Gale. They wait beside the craft; one gets on the one one stands beside, goes,
// brakes, turns, leaps, gets off; each skate leaves its own furrow; nothing lets one through; what lives below hears the engine,
// not one who has stopped. Each recording of Blender is heard at its moment. One dies there as anywhere else. With a thumb.
// Then two people, each in a browser of their own: one rides, the other sees and hears them go by.
//   npm run build && npx vite preview --port 4173 &   then   npm run test:rides [http://127.0.0.1:4173/] [drive|walls|sound|phone|ends|two]
// `two` needs the server: npm --prefix server run dev &
// Nearly nothing is drawn: it proves what happens, never how fast it is drawn.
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
const PATIENCE = 180000;
let failed = 0;
const errors = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const COMPUTER = { viewport: { width: 900, height: 600 } };
const PHONE = { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true };

/** In the open desert, both machines there, nothing drawn unless one asks. */
async function visit(device, lang = 'fr', enter = 'Entrer') {
  const context = await browser.newContext(device);
  await still(context);
  await context.addInitScript(() => {
    // what is played, by how long it lasts, on the clock of the ride
    window.PLAYED = [];
    window.NOW = 0;
    const { start } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (when = 0, from = 0, long) {
      window.PLAYED.push({ long: this.buffer?.duration ?? 0, loop: this.loop, at: window.NOW, source: this });
      return long === undefined ? start.call(this, when, from) : start.call(this, when, from, long);
    };
    // and where it goes from there
    const { connect } = AudioNode.prototype;
    AudioNode.prototype.connect = function (to, ...a) {
      this.leads = to;
      return connect.call(this, to, ...a);
    };
    const read = BaseAudioContext.prototype.decodeAudioData;
    window.READ = [];
    BaseAudioContext.prototype.decodeAudioData = function (...a) {
      return read.apply(this, a).then((b) => (window.READ.push(b.duration), b));
    };
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => (m.type() === 'error' || /Not heard/.test(m.text())) && errors.push(m.text().slice(0, 300)));
  await page.goto(`${url}?lang=${lang}#play`);
  const button = page.getByRole('button', { name: enter, exact: true }).first();
  await button.waitFor({ timeout: PATIENCE });
  await page.waitForFunction(() => window.__ARRAKIS__?.journey, null, { timeout: PATIENCE });
  await page.evaluate(() => window.__ARRAKIS__.stop()); // what is not drawn leaves the processor to what comes
  await button[device.isMobile ? 'tap' : 'click']();
  check(await page.waitForFunction(() => window.__ARRAKIS__.garage, null, { timeout: PATIENCE }).then(() => true, () => false), 'the two machines come by themselves, once one plays');
  await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    X.stop();
    J.hurry();
    if (!J.garage) J.supply(X.garage);
    J.tremor.most = 0.3; // what lives under the sand stays there
    /** so many seconds, for everything; `look`: at each step */
    window.live = (seconds, wish = {}, look) => {
      for (let t = 0; t < seconds - 1e-6; t += 1 / 30) {
        X.run(1 / 30, wish, 1 / 30, 0);
        window.NOW += 1 / 30;
        look?.(t);
        wish = { ...wish, act: false };
      }
      X.onJourney(J, 0.1);
    };
    /** beside that one, on its left or on its right */
    window.beside = (i, side = 1, away = 1.6) => {
      const { drive, kind } = J.garage.mounts[i];
      const d = (kind === 'lame' ? 0.5 : 1.3) + away;
      J.walker.place(drive.x + side * Math.cos(drive.turn) * d, drive.z - side * Math.sin(drive.turn) * d);
      live(0.2);
    };
    /** on it, wherever it is; it looks where it goes */
    window.ride = (i, x, z, heading) => {
      const m = J.garage.mounts[i];
      if (J.garage.on) J.thrown();
      if (x !== undefined) m.drive.put(x, z, heading);
      J.walker.place(m.drive.x, m.drive.z);
      J.mount(m);
      return m;
    };
    window.wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
    window.told = async () => (X.onJourney(J, 0.1), await window.wait(0.2), document.querySelector('.cockpit')?.innerText ?? '');
    window.live(0.5);
  });
  return page;
}

async function drive() {
  const page = await visit(COMPUTER);
  const waits = await page.evaluate(async () => {
    const J = window.__ARRAKIS__.journey;
    const { x, z } = J.flight.position;
    const all = J.garage.mounts.map((m) => ({ kind: m.kind, far: Math.hypot(m.drive.x - x, m.drive.z - z), on: m.drive.y - J.land.height(m.drive.x, m.drive.z), room: J.solids.distance(m.ride.heart) }));
    const seen = [];
    for (const i of [0, 1]) for (const side of [1, -1]) {
      window.beside(i, side, 1.2);
      seen.push([J.garage.mounts[i].kind, J.report.mounts, await window.told()]);
    }
    return { all, seen };
  });
  check(waits.all.map((m) => m.kind).join() === 'lame,rafale' && waits.all.every((m) => m.far > 9 && m.far < 18 && Math.abs(m.on) < 0.15 && m.room > 1), `both wait beside the craft, on the sand (${waits.all.map((m) => `${m.far.toFixed(1)} m`)})`);
  check(waits.seen.every(([kind, mounts, says]) => mounts === kind && says.includes(kind === 'lame' ? 'Monter sur la Lame' : 'Monter sur la Rafale')), `whichever side one stands on, one is offered that one (${waits.seen.map(([, m]) => m)})`);

  for (const [i, kind, feet, best] of [[0, 'lame', 2, 100], [1, 'rafale', 4, 80]]) {
    const r = await page.evaluate(async (i) => {
      const X = window.__ARRAKIS__;
      const J = X.journey;
      const m = J.garage.mounts[i];
      const r = {};
      J.garage.home();
      window.beside(i, 1, 1.2);
      window.live(0.1, { act: true });
      window.live(1.4);
      Object.assign(r, { mode: J.mode, saddle: J.report.saddle, says: await window.told(), hush: J.tremor.noise });
      X.desert.furrows.clear();
      let [top, soon] = [0, 0];
      window.live(8, { ahead: 1 }, (t) => { top = Math.max(top, m.drive.v); if (m.drive.v < 8.3) soon = t; });
      const was = m.drive.heading;
      window.live(1.2, { ahead: 1, side: 1 });
      const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
      Object.assign(r, { top: 3.6 * top, soon, right: turn(was, m.drive.heading), loud: J.tremor.noise, furrows: X.desert.furrows.count, feet: m.drive.feet.length, off: Math.hypot(J.walker.position.x - m.drive.x, J.walker.position.z - m.drive.z) });
      // one looks elsewhere: it goes there
      const now = m.drive.heading;
      J.azimuth = now - 0.8;
      window.live(2.5, { ahead: 1 });
      r.looks = turn(now, m.drive.heading);
      let t = 0;
      window.live(1 / 30, { act: true });
      for (; t < 8 && J.mode === 'riding'; t += 1 / 30) window.live(1 / 30);
      window.live(1.4);
      const w = J.walker.position;
      Object.assign(r, { t, then: J.mode, stands: w.y - J.land.height(w.x, w.z), away: Math.hypot(w.x - m.drive.x, w.z - m.drive.z), runs: m.drive.runs, again: J.report.mounts });
      const [x, z] = [m.drive.x, m.drive.z];
      window.live(6);
      r.stays = Math.hypot(m.drive.x - x, m.drive.z - z);
      window.live(0.1, { act: true });
      window.live(1);
      window.live(2.5, { ahead: -1 });
      r.back = m.drive.v;
      window.live(1 / 30, { act: true });
      window.live(3);
      r.stops = J.mode;
      return r;
    }, i);
    check(r.mode === 'riding' && r.saddle === kind && /Descendre/.test(r.says), `${kind}: E, and one is on it; one is told how to get off`);
    check(r.top > best && r.soon < 2, `it goes: 30 km/h after ${r.soon.toFixed(1)} s, ${r.top.toFixed(0)} km/h`);
    check(r.right > 0.25 && r.looks < -0.4 && r.off < 0.01, `it turns with the keys (${r.right.toFixed(2)}), and to where one looks (${r.looks.toFixed(2)})`);
    check(r.feet === feet && r.furrows >= 3 * feet, `each of its ${feet} feet leaves its furrow (${r.furrows} pieces)`);
    check(r.hush < 0.1 && r.loud > 0.5, `what lives below hears it go, not idle (${r.hush.toFixed(2)}, then ${r.loud.toFixed(2)})`);
    check(r.then === 'walking' && r.t > 0.5 && r.t < 4 && Math.abs(r.stands) < 0.05 && r.away > 1 && r.away < 3 && !r.runs && r.again === kind, `E again: it brakes (${r.t.toFixed(1)} s), and one stands beside it (${r.away.toFixed(1)} m)`);
    check(r.stays < 0.6 && r.back < -1 && r.stops === 'walking', `it stays where one left it (${r.stays.toFixed(2)} m); it goes backwards too, and stops`);
  }

  // ---- on the great dunes it leaves the ground, and comes down on the sand
  const leaps = await page.evaluate(() => {
    const J = window.__ARRAKIS__.journey;
    return J.garage.mounts.map(({ drive }) => {
      let seed = 5;
      const chance = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
      const r = { air: 0, many: 0, under: 0, tilt: 0, fine: true };
      for (let k = 0; k < 24; k++) {
        drive.put((chance() - 0.5) * 3000, (chance() - 0.5) * 3000, chance() * 6.28);
        drive.runs = true;
        for (let i = 0; i < 16 * 60; i++) {
          drive.update(1 / 60, { gas: 1, steer: 0, brake: 0 });
          r.air = Math.max(r.air, drive.flying);
          if (drive.landed > 1.6) r.many++;
          r.under = Math.min(r.under, drive.y - J.land.height(drive.x, drive.z));
          r.tilt = Math.max(r.tilt, Math.abs(drive.roll));
          r.fine &&= Number.isFinite(drive.x + drive.y + drive.z + drive.v + drive.pitch);
        }
        drive.runs = false;
      }
      return r;
    });
  });
  check(leaps.every((r) => r.fine && r.many > 1 && r.air > 0.4 && r.under > -0.6), `they leap off the great dunes (${leaps.map((r) => `${r.many}, ${r.air.toFixed(1)} s`).join('; ')}), and never go through the sand (${leaps.map((r) => r.under.toFixed(2))})`);

  // ---- left far away, it waits again where it began
  const far = await page.evaluate(async () => {
    const J = window.__ARRAKIS__.journey;
    J.garage.home();
    const { drive, home } = J.garage.mounts[0];
    J.walker.place(home.x + 120, home.z + 120); // nobody sees it come back
    window.live(0.3);
    drive.put(home.x + 900, home.z, 0);
    window.live(4);
    return { back: Math.hypot(drive.x - home.x, drive.z - home.z) };
  });
  check(far.back < 1, `one that was left too far is back where it waited (${far.back.toFixed(1)} m)`);
  // ---- one looks at it: the picture
  await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    X.journey.garage.home();
    window.ride(0);
    window.live(4, { ahead: 1 });
    window.live(1, { ahead: 1, side: 1 });
    for (let i = 0; i < 3; i++) X.run(1e-4, {}, 1e-4, 1);
  });
  await page.screenshot({ path: join(out, 'ride_blade.png') });
  await page.close();
}

async function walls() {
  const page = await visit(COMPUTER);
  check(await page.waitForFunction(() => window.__ARRAKIS__.site, null, { timeout: PATIENCE }).then(() => true, () => false), 'the sietch is there');
  const craft = await page.evaluate(() => {
    const J = window.__ARRAKIS__.journey;
    const { x, z } = J.flight.position;
    return [0, 1].map((i) => {
      let [least, hit] = [Infinity, 0];
      for (const a of [0.2, 1.5, 2.9, 4.4]) {
        const m = window.ride(i, x + Math.sin(a) * 45, z - Math.cos(a) * 45, a + Math.PI);
        J.azimuth = a + Math.PI;
        window.live(1.2);
        window.live(5, { ahead: 1 }, () => { least = Math.min(least, Math.hypot(m.drive.x - x, m.drive.z - z)); hit = Math.max(hit, J.garage.hit); });
      }
      return { least, hit };
    });
  });
  check(craft.every((r) => r.hit > 5 && r.least > 2), `they run into the craft, not through it (${craft.map((r) => `${r.least.toFixed(1)} m`)})`);
  const rock = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    if (!X.site.on) X.site.set(true, X.renderer, X.desert.shades);
    J.thrown();
    J.wake(1.6);
    const { mouth } = J.site;
    const waits = J.garage.mounts.map((m) => ({ far: Math.hypot(m.drive.x - mouth.x, m.drive.z - mouth.z), room: J.solids.distance(m.ride.heart), on: Math.abs(m.drive.y - J.land.height(m.drive.x, m.drive.z)) }));
    const all = [0, 1].map((i) => {
      let [least, inside, hit] = [Infinity, 0, 0];
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        const m = window.ride(i, mouth.x, mouth.z, a);
        J.azimuth = a;
        window.live(1.2);
        window.live(6, { ahead: 1 }, () => { least = Math.min(least, J.solids.distance(m.ride.heart)); inside += Number(J.site.holds(m.ride.heart)); hit = Math.max(hit, J.garage.hit); });
      }
      return { least, inside, hit };
    });
    return { where: J.where, waits, all };
  });
  check(rock.where === 'hollow' && rock.waits.every((m) => m.far < 16 && m.room > 3 && m.on < 0.15), `whoever wakes up in the sietch finds both in front of its cleft (${rock.waits.map((m) => `${m.far.toFixed(0)} m`)})`);
  check(rock.all.every((r) => r.hit > 5 && r.least > 0.3 && !r.inside), `nobody rides through the rock, nor into it (${rock.all.map((r) => `${r.least.toFixed(2)} m`)})`);
  await page.close();
}

async function sound() {
  const page = await visit(COMPUTER);
  const LONG = { kick: 4, cut: 1.5, dig: 3.5, murmur: 6.1, engine: 5.5, ride: 10.45, cough: 5.6, dies: 4, brake: 1.5, carve: 5.65, idle: 9, flight: 10, glide: 5.6, skates: 8.7, wind: 13 };
  for (const [i, lasts, moments] of [[0, ['murmur', 'engine', 'ride'], ['kick', 'dig', 'cut']], [1, ['idle', 'flight', 'glide', 'skates', 'wind'], ['cough', 'carve', 'dies']]]) {
    const r = await page.evaluate(async ([i, long]) => {
      const X = window.__ARRAKIS__;
      const J = X.journey;
      window.beside(i, 1, 1.2);
      // its recordings are fetched as one stands beside them
      window.live(0.1);
      const files = () => long.filter((l) => window.READ.some((r) => Math.abs(r - l) < 0.03)).length;
      for (let t = 0; t < 200 && files() < long.length; t++) { X.onJourney(J, 0.02); await window.wait(0.1); }
      let [ear, side] = [null, null];
      const wave = new Float32Array(2048);
      // the machine alone, without the desert around it
      const listen = () => {
        const one = window.PLAYED.find((p) => p.loop && Math.abs(p.long - long[0]) < 0.03);
        if (!one || ear) return;
        side = one.source.leads.leads.leads.leads;
        ear = new AnalyserNode(side.context, { fftSize: 2048 });
        side.leads.connect(ear);
      };
      const loud = () => !ear ? 0 : (ear.getFloatTimeDomainData(wave), Math.sqrt(wave.reduce((a, v) => a + v * v, 0) / wave.length));
      window.PLAYED = [];
      window.NOW = 0;
      const told = {};
      const heard = [];
      let last = performance.now();
      const until = async (name, seconds, wish = {}) => {
        const from = window.NOW;
        const loops = {};
        while (window.NOW < from + seconds) {
          await window.wait(0.012);
          const now = performance.now();
          const dt = Math.min((now - last) / 1000, 0.1);
          last = now;
          for (let left = dt; left > 1e-3; left -= 1 / 40) X.run(Math.min(left, 1 / 40), wish, Math.min(left, 1 / 40), 0), (wish = { ...wish, act: false });
          window.NOW += dt;
          X.onJourney(J, dt);
          listen();
          heard.push([name, loud()]);
        }
        for (const p of window.PLAYED) if (p.loop) loops[long.findIndex((l) => Math.abs(l - p.long) < 0.03)] = p.source.leads.gain.value;
        told[name] = { loops, v: J.garage.mounts[i].drive.v };
      };
      await until('before', 0.4);
      await until('on', 0.3, { act: true });
      await until('idles', 5);
      await until('goes', 5, { ahead: 1 });
      await until('turns', 1.5, { ahead: 1, side: 1 });
      await until('brakes', 1, { ahead: -1 });
      await until('off', 5, { act: true });
      await until('after', 0.5);
      const level = (n) => { const all = heard.filter(([w]) => w === n).map(([, v]) => v); return all.reduce((a, v) => a + v, 0) / all.length; };
      return { told, files: files(), played: window.PLAYED.map(({ long, loop, at }) => ({ long, loop, at })), mode: J.mode, levels: Object.fromEntries(['before', 'idles', 'goes', 'off', 'after'].map((n) => [n, level(n)])) };
    }, [i, lasts.map((n) => LONG[n])]);
    const name = (p) => Object.keys(LONG).filter((n) => Math.abs(LONG[n] - p.long) < 0.03);
    const played = (n, loop) => r.played.filter((p) => p.loop === loop && name(p).includes(n));
    const say = Object.entries(r.levels).map(([n, v]) => `${n} ${(20 * Math.log10(v + 1e-6)).toFixed(0)} dB`).join(', ');
    check(r.files === lasts.length, `${i ? 'rafale' : 'lame'}: its recordings are there (${r.files})`);
    check(lasts.every((n) => played(n, true).length === 1), `what lasts turns once each (${lasts})`);
    check(moments.every((n) => played(n, false).length), `each moment is heard: ${moments.map((n) => `${n} ${played(n, false).map((p) => p.at.toFixed(1))}`).join(', ')}`);
    const [still, goes] = [r.told.idles.loops, r.told.goes.loops];
    const [slow, fast] = [0, 1];
    check(still[slow] > 0.15 && still[fast] < 0.05 && goes[slow] < 0.05 && goes[fast] > 0.2, `it murmurs as it stands, and roars as it goes (${say})`);
    check(r.levels.before < 1e-4 && r.levels.goes > 0.02 && r.levels.goes < 0.4 && r.levels.after < 1e-3 && r.mode === 'walking', 'nothing before, nothing after');
  }
  await page.close();
}

async function phone() {
  const page = await visit({ ...PHONE, reducedMotion: 'reduce' });
  const at = await page.evaluate(async () => {
    window.beside(0, 1, 1.2);
    return window.told();
  });
  check(/Monter sur la Lame/.test(at), 'on a phone the words themselves are the button');
  await page.getByText('Monter sur la Lame').tap();
  await page.evaluate(() => window.__ARRAKIS__.start?.());
  check(await page.waitForFunction(() => window.__ARRAKIS__.journey.mode === 'riding', null, { timeout: 60000 }).then(() => true, () => false), 'a touch, and one is on it');
  const buttons = await page.evaluate(() => [...document.querySelectorAll('.thumbs button')].map((b) => b.className));
  check(!buttons.some((c) => /\b(up|down|fast|fire)\b/.test(c)), `no button of the craft is left there (${buttons.length})`);
  const stick = async (dx, dy, ms) => {
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    await touch('touchStart', 90, 560);
    await touch('touchMove', 90 + dx, 560 + dy);
    await page.waitForTimeout(ms);
    const v = await page.evaluate(() => window.__ARRAKIS__.journey.garage.mounts[0].drive.v);
    await touch('touchEnd');
    return v;
  };
  const v = await stick(0, -60, 6000);
  check(v > 4, `the left thumb up, it goes (${(3.6 * v).toFixed(0)} km/h)`);
  await page.screenshot({ path: join(out, 'ride_phone.png') });
  await page.evaluate(() => window.__ARRAKIS__.stop());
  await page.close();
}

async function ends() {
  const page = await visit(COMPUTER);
  const shot = await page.evaluate(async () => {
    const J = window.__ARRAKIS__.journey;
    window.ride(1);
    window.live(3, { ahead: 1 });
    const rode = J.mode;
    for (let i = 0; i < 12 && J.harm.out === null; i++) (J.hit(0, 1, 1), window.live(0.1, { ahead: 1 }));
    const fell = { out: J.harm.out !== null, fate: J.harm.fate, mode: J.mode, on: J.garage.on };
    window.live(9);
    return { rode, fell, mode: J.mode, on: J.garage.on, runs: J.garage.mounts.map((m) => m.drive.runs) };
  });
  check(shot.rode === 'riding' && shot.fell.out && shot.fell.fate === 'foot' && shot.fell.mode === 'walking' && !shot.fell.on, `three balls, and one is thrown off (${shot.fell.fate})`);
  check(shot.mode === 'walking' && !shot.on && !shot.runs.some(Boolean), 'one opens one’s eyes on foot, the engine out');
  check(await page.waitForFunction(() => window.__ARRAKIS__.gouffre, null, { timeout: PATIENCE }).then(() => true, () => false), 'what lives below is there');
  // on the open sand, round and round: all the gas, then dawdling
  const chased = (most) =>
    page.evaluate(async (most) => {
      const J = window.__ARRAKIS__.journey;
      J.hunt.rest();
      J.tremor.most = 1;
      J.tremor.heed = 0.5;
      const before = J.hunt.catches;
      window.ride(0, -1118, 1255, 1.03);
      const { drive } = J.garage.on;
      const deeds = [];
      let nears = '';
      for (let t = 0; t < 110; t += 0.5) {
        const { deed } = J.hunt;
        if (deed !== deeds.at(-1)) deeds.push(deed);
        if (!nears && J.report.stirs === 'nears') nears = await window.told();
        if (deeds.includes('takes') && deed !== 'takes') break;
        if (J.mode === 'riding') window.live(0.5, { ahead: drive.v < most ? 1 : 0, side: 0.5 });
        else window.live(0.5);
      }
      return { deeds, nears, mode: J.mode, on: !!J.garage.on, catches: J.hunt.catches - before };
    }, most);
  const flees = await chased(99);
  check(flees.deeds.includes('comes') && /engine|moteur/.test(flees.nears), `the engine calls it: ${flees.deeds.join(' ')} (${flees.nears.slice(0, 60)})`);
  check(flees.deeds.includes('takes') && flees.mode === 'riding' && flees.catches === 0, 'whoever goes flat out is missed: it bursts out behind them');
  const taken = await chased(8);
  check(taken.deeds.includes('takes') && taken.catches > 0 && !taken.on && taken.mode !== 'riding', `whoever dawdles is taken off the machine: ${taken.deeds.join(' ')}`);
  const stops = await page.evaluate(async () => {
    const J = window.__ARRAKIS__.journey;
    J.hunt.rest();
    J.tremor.heed = 0.5;
    window.ride(0, -1118, 1255, 1.03);
    const deeds = [];
    for (let t = 0; t < 170; t += 0.5) {
      const { deed } = J.hunt;
      if (deed !== deeds.at(-1)) deeds.push(deed);
      if (deeds.includes('dives') && deed === 'away') break;
      const flees = deeds.includes('dives');
      if (J.mode === 'riding') window.live(0.5, flees ? {} : { ahead: 1, side: 0.5 });
      else window.live(0.5);
      if (flees && !deeds.halted && J.mode === 'riding') (deeds.halted = true, window.live(0.1, { ahead: -1 }), window.live(2, { ahead: -1 }));
    }
    return { deeds: [...deeds], mode: J.mode };
  });
  check(stops.deeds.includes('dives') && !stops.deeds.includes('takes'), `whoever stops in time is not, even in the saddle: ${stops.deeds.join(' ')}`);
  await page.close();
}

async function two() {
  const visitor = async (address) => {
    const context = await browser.newContext({ viewport: { width: 480, height: 300 } });
    await still(context);
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 300)));
    await page.goto(address);
    await page.getByRole('button', { name: 'Play together' }).waitFor({ timeout: PATIENCE });
    await page.waitForFunction(() => !document.querySelector('.ways button:disabled'), null, { timeout: PATIENCE });
    await page.getByRole('button', { name: 'Play together' }).click();
    return page;
  };
  const until = (page, what, arg, timeout = PATIENCE) => page.waitForFunction(what, arg, { timeout, polling: 100 }).then(() => true, () => false);
  const a = await visitor(`${url}?lang=en&rooms#play`);
  const link = await a.getByLabel('Link to this desert').inputValue();
  await a.getByLabel('Your name').fill('Nour');
  await a.getByRole('button', { name: 'Enter together' }).click();
  await until(a, () => window.__ARRAKIS__.playing);
  const b = await visitor(link.replace('?', '?lang=en&'));
  await b.getByLabel('Your name').fill('Ilan');
  await b.getByRole('button', { name: 'Enter together' }).click();
  await until(b, () => window.__ARRAKIS__.playing);
  const both = [a, b];
  // each on their own clock, nothing drawn: two pictures at once would leave nothing to what is still on its way
  for (const p of both)
    await p.evaluate(() => {
      const X = window.__ARRAKIS__;
      const J = X.journey;
      X.stop();
      J.hurry();
      J.tremor.most = 0.3;
      window.WISH = {};
      let last = performance.now();
      window.beat = setInterval(() => {
        const now = performance.now();
        for (let left = Math.min((now - last) / 1000, 0.3); left > 2e-3; left -= 1 / 30) {
          X.run(Math.min(left, 1 / 30), window.WISH, Math.min(left, 1 / 30), 0);
          X.company.step(Math.min(left, 1 / 30));
          J.aim(X.camera);
          X.company.eye.copy(X.camera.position); // what a picture would tell it
          window.WISH = { ...window.WISH, act: false };
        }
        X.onJourney(J, 0.05);
        last = now;
      }, 25);
    });
  // they are set down while one looks somewhere else: nobody looks here
  const met = () => {
    const X = window.__ARRAKIS__;
    if (X.garage && !X.journey.garage) (X.journey.supply(X.garage), (X.company.garage = X.garage));
    return X.journey.garage && X.company.guests.size === 1;
  };
  check((await Promise.all(both.map((p) => until(p, met)))).every(Boolean), 'two people in one desert, each with their machines');
  const theirs = (p) => p.evaluate(() => {
    const g = [...window.__ARRAKIS__.company.guests.values()][0];
    return { doing: g.doing, on: g.on?.kind ?? null, v: g.on?.drive.v ?? 0, at: g.on ? [g.on.drive.x, g.on.drive.z] : null, machines: g.machines.filter((m) => m.shown).map((m) => [m.kind, m.drive.x, m.drive.z]), waist: g.figure.waist.toArray() };
  });
  check(await until(b, () => [...window.__ARRAKIS__.company.guests.values()][0].machines.filter((m) => m.shown).length === 2, null, 30000), 'one sees both of theirs, where they wait');
  await a.evaluate(() => { const J = window.__ARRAKIS__.journey; J.mount(J.garage.mounts[1]); window.WISH = { ahead: 1, side: 0.25 }; });
  check(await until(b, () => { const g = [...window.__ARRAKIS__.company.guests.values()][0]; return g.doing === 'rides' && g.on?.kind === 'rafale' && g.on.drive.v > 8; }, null, 30000), 'one gets on the Gale and goes: the other sees it');
  await a.waitForTimeout(2500);
  const [real, seen] = await Promise.all([a.evaluate(() => { const { drive } = window.__ARRAKIS__.journey.garage.on; return [drive.x, drive.z, drive.v]; }), theirs(b)]);
  const off = Math.hypot(real[0] - seen.at[0], real[1] - seen.at[1]);
  check(off < Math.max(12, real[2] * 0.9), `where they are, or were a moment ago (${off.toFixed(1)} m at ${(3.6 * real[2]).toFixed(0)} km/h)`);
  check(Math.hypot(seen.waist[0] - seen.at[0], seen.waist[2] - seen.at[1]) < 1.5, 'they sit on it');
  check((await b.evaluate(() => window.__ARRAKIS__.desert.furrows.count)) >= 4, 'it leaves its furrows here too');
  await b.evaluate(() => window.__ARRAKIS__.company.roll && document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', bubbles: true })));
  await a.evaluate(() => { window.WISH = { act: true }; });
  check(await until(b, () => { const g = [...window.__ARRAKIS__.company.guests.values()][0]; return g.doing !== 'rides' && !g.on; }, null, 30000), 'then they get off');
  await a.waitForTimeout(1500);
  const [left, there] = await Promise.all([a.evaluate(() => { const { drive } = window.__ARRAKIS__.journey.garage.mounts[1]; return [drive.x, drive.z]; }), theirs(b)]);
  const gale = there.machines.find(([k]) => k === 'rafale');
  check(gale && Math.hypot(gale[1] - left[0], gale[2] - left[1]) < 0.5, 'and it stays there, for both');
  await a.close();
  check(await until(b, () => !window.__ARRAKIS__.company.guests.size, null, 60000), 'whoever leaves takes them along');
  await b.close();
}

const parts = { drive, walls, sound, phone, ends, two };
for (const [name, part] of Object.entries(parts)) if (!only || only === name) await part();
check(errors.length === 0, `no error${errors.length ? `: ${[...new Set(errors)].slice(0, 4).join(' | ')}` : ''}`);
await browser.close();
console.log(failed ? `${failed} FAILED` : 'all good');
process.exit(failed ? 1 : 0);
