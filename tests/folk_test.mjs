// The people of the rock: nobody plays them, nothing but the hour says where they are. They go their rounds and never walk into a
// wall, into one another or into whoever plays; they open the great door, look at who comes by, say hello, talk among themselves.
// They are only brought as one comes near, and cost nothing where nobody sees them.
//   npm run build && npx vite preview --port 4173 &   then   npm run test:folk [http://127.0.0.1:4173/] [life|meets|phone|calm]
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

/** In the open desert, the rock there, nothing drawn, the hour in our hands. */
async function visit(device) {
  const context = await browser.newContext(device);
  await still(context);
  await context.addInitScript(() => {
    Element.prototype.requestPointerLock = undefined;
    window.__VOICES__ = 0;
    const { start } = OscillatorNode.prototype;
    OscillatorNode.prototype.start = function (...a) {
      if (this.type === 'sawtooth') window.__VOICES__++;
      return start.apply(this, a);
    };
  });
  const page = await context.newPage();
  page.brought = [];
  page.on('request', (r) => /fremen_/.test(r.url()) && page.brought.push(r.url().match(/fremen_(\w+)\.glb/)[1]));
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 300)));
  await page.goto(`${url}?lang=fr&clock=0#play`);
  const button = page.getByRole('button', { name: 'Entrer', exact: true }).first();
  await button.waitFor({ timeout: PATIENCE });
  await page.waitForFunction(() => window.__ARRAKIS__?.journey, null, { timeout: PATIENCE });
  await page.evaluate(() => window.__ARRAKIS__.stop());
  await button[device.isMobile ? 'tap' : 'click']();
  await page.waitForFunction(() => window.__ARRAKIS__.site, null, { timeout: PATIENCE });
  await page.waitForTimeout(500);
  const before = new Set(page.brought).size - 1;
  await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    X.stop();
    J.hurry();
    J.tremor.most = 0.3;
    window.HOUR = 1.8e9;
    X.hour = () => window.HOUR;
    if (!X.site.on) X.site.set(true, X.renderer, X.desert.shades);
    window.folk = X.company.folk;
    window.own = (d) => X.site.walk.own(d.at.x, d.at.y);
    window.put = (a, d, ta = a, td = d + 10) => {
      J.walker.place(...X.site.walk.world(a, d));
      const [x, z] = X.site.walk.world(ta, td);
      const p = J.walker.position;
      J.azimuth = Math.atan2(x - p.x, p.z - z);
      J.pitch = -0.05;
    };
    /** so many seconds, for everything */
    window.live = (seconds, look, wish = {}, dt = 1 / 30) => {
      for (let t = 0; t < seconds - 1e-6; t += dt) {
        X.run(dt, wish, dt, 0);
        X.site.step(dt);
        window.HOUR += dt;
        X.mingle(dt);
        look?.(t);
      }
    };
    /** the people alone: much quicker */
    window.pass = (seconds, look, dt = 1 / 20) => {
      for (let t = 0; t < seconds - 1e-6; t += dt) {
        window.HOUR += dt;
        X.site.step(dt);
        X.company.live(dt, window.HOUR, J);
        look?.(t);
      }
    };
    window.picture = (passes = 1) => {
      X.run(1 / 30, {}, 1 / 30, 0);
      X.mingle(1 / 30);
      X.temporal.reset();
      X.draw(X.clock, passes);
      return folk.all.filter((d) => d.seen).map((d) => d.told.name);
    };
  });
  check(before === 0, `nobody is brought as long as one is far from the rock, but one’s own body (${page.brought})`);
  await page.evaluate(() => (window.put(-40, -186), window.live(0.1)));
  const many = device.isMobile ? 6 : 15;
  check(await page.waitForFunction((n) => window.folk.all.length === n, many, { timeout: PATIENCE }).then(() => true, () => false), `${many} people live there`);
  return page;
}

async function life() {
  const page = await visit({ viewport: { width: 900, height: 620 } });
  const day = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const { walk, sietch } = X.site;
    X.site.sietch.wide = X.site.sietch.open = 0;
    let [wall, wallOf, near, nearOf, fast, opened, through] = [9, '', 9, '', 0, 0, 0];
    const far = {};
    window.pass(0.1);
    const first = folk.all.map((d) => [d.at.x, d.at.y]);
    let was = 0;
    const deep = folk.all.map(() => 0);
    const latest = folk.all.map(() => 0);
    window.pass(620, (t) => {
      if (t < 0.2) return;
      if (sietch.wide > was) opened++;
      was = sietch.wide;
      folk.all.forEach((d, i) => {
        const [a, b] = window.own(d);
        const w = walk.wall(d.at.x, d.at.y);
        if (Math.abs(b - 58) > 2 && w < wall) [wall, wallOf] = [w, `${d.told.name} ${a.toFixed(1)}, ${b.toFixed(1)}`];
        if (deep[i] && (deep[i] - 58) * (b - 58) < 0 && sietch.open < 0.6) through++;
        deep[i] = b;
        latest[i] = Math.max(latest[i], d.late);
        fast = Math.max(fast, d.going.length());
        far[d.told.name] = Math.max(far[d.told.name] ?? 0, Math.hypot(d.at.x - first[i][0], d.at.y - first[i][1]));
        for (const e of folk.all.slice(i + 1)) {
          const m = d.at.distanceTo(e.at);
          if (m < near) [near, nearOf] = [m, `${d.told.name} and ${e.told.name}`];
        }
      });
    });
    return { late: Math.max(...latest), latest: latest.map((l, i) => `${folk.all[i].told.name} ${l.toFixed(0)}`).join(), wall, wallOf, near, nearOf, fast, opened, through, walked: Object.values(far).filter((m) => m > 20).length };
  });
  check(day.wall > 0.5, `ten minutes: nobody walks into a wall (${day.wall.toFixed(2)} m, ${day.wallOf})`);
  check(day.near > 0.5, `nor into anybody (${day.near.toFixed(2)} m, ${day.nearOf})`);
  check(day.walked >= 4 && day.fast < 2.4, `${day.walked} of them go far, none hurries (${day.fast.toFixed(2)} m/s)`);
  check(day.opened >= 1 && day.through === 0, `they open the great door themselves (${day.opened}), and never go through it shut`);

  check(day.late < 14, `and nobody waits for long (${day.latest}, seconds)`);

  // ---- the same for everyone: another machine, that came just now
  const same = await page.evaluate(() => {
    // as soon as nobody has just waited for the door
    for (let t = 0; t < 200 && folk.all.some((d) => d.late > 0); t++) window.pass(0.5);
    const here = folk.all.map((d) => d.at.clone());
    for (const d of folk.all) d.appear();
    window.pass(0.05);
    return Math.max(...folk.all.map((d, i) => d.at.distanceTo(here[i])));
  });
  check(same < 1.7, `whoever comes now sees them at the same place (${same.toFixed(2)} m at most)`);

  // ---- one sees those who are there, and pays for nobody else
  const seen = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const at = (...v) => (window.put(...v), window.live(0.5), window.picture());
    X.site.sietch.wide = X.site.sietch.open = 0;
    const court = at(13, 2, 13, -6);
    X.site.sietch.wide = X.site.sietch.open = 0;
    const back = at(13, 2, 13, 12);
    X.site.sietch.wide = X.site.sietch.open = 0;
    const hall = at(-1, 97, -4, 120);
    return { court, back, hall, circle: folk.all.filter((d) => d.told.circle === 1).map((d) => d.told.name) };
  });
  check(seen.circle.every((n) => seen.court.includes(n)), `in the court one sees them (${seen.court})`);
  check(!seen.back.some((n) => seen.circle.includes(n)), `behind one’s back they are not drawn (${seen.back})`);
  check(seen.hall.length >= 2 && !seen.hall.some((n) => seen.circle.includes(n)), `nor is anybody behind the shut door (${seen.hall})`);
  const read = await page.evaluate(pictures);
  check(read.most <= 16, `no shader reads more than the 16 pictures an Apple chip allows (at most ${read.most})`);
  const gone = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    X.journey.walker.place(-1114, 1193);
    window.live(0.1);
    const seen = window.picture();
    return { seen: seen.length, near: [...folk.speakers(0, 0, 1e9)].length };
  });
  check(gone.seen === 0 && gone.near === 0, 'far away nobody is left to draw or to hear');
  await page.close();
}

async function meets() {
  const page = await visit({ viewport: { width: 900, height: 620 } });
  const met = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    X.site.sietch.wide = X.site.sietch.open = 1;
    const one = folk.all.find((d) => d.told.name === 'Adrar');
    // on their way through the court, straight ahead of them
    let t = 0;
    for (; t < 400; t++) {
      window.pass(1);
      const [a, b] = window.own(one);
      if (one.going.length() > 1.2 && b > 0 && b < 30 && Math.abs(a) < 30) break;
    }
    const go = one.going.clone().normalize();
    J.walker.place(one.at.x + go.x * 5, one.at.y + go.y * 5);
    const start = one.at.clone();
    let [least, looks] = [9, false];
    window.live(9, () => {
      const p = J.walker.position;
      least = Math.min(least, Math.hypot(one.at.x - p.x, one.at.y - p.z));
      looks ||= Math.abs(Math.atan2(Math.sin(one.gaze - Math.atan2(p.x - one.at.x, one.at.y - p.z)), Math.cos(one.gaze - Math.atan2(p.x - one.at.x, one.at.y - p.z)))) < 0.3;
    });
    const past = one.at.distanceTo(start);

    // one walks straight into somebody who guards
    const guard = folk.all[0];
    window.put(-6.4, 40, -6.4, 46);
    const [x, z] = [guard.at.x, guard.at.y];
    const d = J.walker.position;
    J.walker.place(x + (d.x - x) * 0.6, z + (d.z - z) * 0.6);
    J.azimuth = Math.atan2(x - J.walker.position.x, J.walker.position.z - z);
    window.picture();
    let into = 9;
    window.live(4, () => {
      J.azimuth = Math.atan2(guard.at.x - J.walker.position.x, J.walker.position.z - guard.at.y);
      into = Math.min(into, Math.hypot(guard.at.x - J.walker.position.x, guard.at.y - J.walker.position.z));
      if (Math.random() < 0.05) window.picture();
    }, { ahead: 1 });
    const stood = Math.hypot(guard.at.x - x, guard.at.y - z);

    // hello
    let hellos = 0;
    const { onGreet } = folk;
    folk.onGreet = (...a) => (hellos++, onGreet?.(...a));
    window.put(9.5, -6, 13, -6);
    window.live(6);
    const talks = folk.speakers(J.eye.x, J.eye.z, 30).length;
    let said = talks;
    window.pass(40, () => (said = Math.max(said, folk.speakers(J.eye.x, J.eye.z, 30).length)));

    // a craft comes down among them
    const [cx, cz] = X.site.walk.world(13, -6);
    J.walker.place(...X.site.walk.world(-5, 10));
    const { flight } = J;
    flight.position.set(cx, X.site.sietch.told.level + 3, cz);
    window.pass(6);
    const clear = Math.min(...folk.all.map((e) => {
      const [dx, dz] = [e.at.x - cx, e.at.y - cz];
      const [sin, cos] = [Math.sin(flight.heading), Math.cos(flight.heading)];
      return Math.hypot((dx * sin - dz * cos) / 7.4, (dx * cos + dz * sin) / 2.3);
    }));
    return { t, least, looks, past, into, stood, hellos, said, clear };
  });
  check(met.least > 0.55 && met.past > 7, `someone on their way walks around one (${met.least.toFixed(2)} m, then ${met.past.toFixed(1)} m on)`);
  check(met.looks, 'and looks at one');
  check(met.into > 0.3 && met.into < 1.2 && met.stood < 0.05, `one does not walk through who guards (${met.into.toFixed(2)} m), who does not move`);
  check(met.hellos >= 1 && met.hellos <= 3, `somebody says hello, not all of them at once (${met.hellos})`);
  check(met.said === 1, 'of those who talk, one at a time speaks');
  check(met.clear > 1, `they get out of the way of a craft (${met.clear.toFixed(2)} hulls)`);
  // ---- what one hears
  const heard = await page.evaluate(async () => {
    const X = window.__ARRAKIS__;
    window.put(10.5, -4, 13, -6);
    const before = window.__VOICES__;
    for (let i = 0; i < 40; i++) {
      window.live(0.2);
      X.onJourney?.(X.journey, 0.2);
      await new Promise((r) => setTimeout(r, 60));
    }
    return window.__VOICES__ - before;
  });
  check(heard > 5, `one hears them talk (${heard} syllables)`);
  await page.evaluate(() => (window.put(9.6, -2.6, 13, -6.4), window.live(1), window.picture(8)));
  await page.screenshot({ path: join(out, 'folk_court.png') });
  await page.close();
}

async function phone() {
  const page = await visit({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  check(page.brought.every((n) => n.endsWith('_light')), `a phone brings the light ones only (${[...new Set(page.brought)]})`);
  const read = await page.evaluate(() => (window.put(12, 2, 13, -6), window.live(0.5), window.picture())).then((seen) => (check(seen.length >= 2, `and sees them (${seen})`), page.evaluate(pictures)));
  check(read.most <= 16, `no shader reads more than the 16 pictures a phone allows (at most ${read.most})`);
  await page.close();
}

async function calm() {
  const page = await visit({ viewport: { width: 900, height: 620 }, reducedMotion: 'reduce' });
  const moved = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    window.pass(0.1);
    const here = folk.all.map((d) => d.at.clone());
    const door = X.site.told.join();
    window.pass(400);
    return { far: Math.max(...folk.all.map((d, i) => d.at.distanceTo(here[i]))), door: door === X.site.told.join() };
  });
  check(moved.far < 0.01 && moved.door, 'less movement: everyone stays where they are, and so does the door');
  await page.close();
}

const parts = { life, meets, phone, calm };
for (const [name, part] of Object.entries(parts)) {
  if (only && only !== name) continue;
  console.log(`---- ${name}`);
  await part().catch((e) => check(false, `${name}: ${String(e).slice(0, 600)}`));
}
check(errors.length === 0, `no error${errors.length ? `: ${errors.slice(0, 5).join(' | ')}` : ''}`);
await browser.close();
console.log(failed ? `${failed} failed` : 'all good');
process.exit(failed ? 1 : 0);
