// A day lasts forty minutes, the same for everyone: the sun, then the moon in its place. The light never leaps, no hour is black nor blinding,
// the lamps are lit by night and by night only, the hall of the Creux is the same at any hour, and one comes from the light of the visit to that of the hour.
//   npm run build && npx vite preview --port 4173 &   then   npm run test:sky [http://127.0.0.1:4173/] [day|lamps|harvester|rock|enter|calm]
// Without a graphics card: it proves what one sees, never how fast it is drawn.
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

/** One plays, at that hour. `needs`: what must be there, and what brings it. */
async function solo(query, needs = null, more = {}) {
  const context = await browser.newContext({ viewport: { width: 480, height: 270 }, ...more });
  await still(context);
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 600)));
  await page.goto(`${url}?lang=fr${query}#play`);
  const enter = page.getByRole('button', { name: 'Entrer', exact: true }).first();
  await enter.waitFor({ timeout: PATIENCE });
  await page.waitForFunction(() => window.__ARRAKIS__?.journey, null, { timeout: PATIENCE });
  await enter.click();
  await page.waitForFunction(() => window.__ARRAKIS__.playing, null, { timeout: PATIENCE });
  await page.evaluate(() => window.__ARRAKIS__.stop());
  if (needs) {
    await page.evaluate((brings) => void window.__ARRAKIS__[brings](), needs[1]); // before its turn: nothing else is waited for
    await page.waitForFunction((what) => window.__ARRAKIS__[what], needs[0], { timeout: PATIENCE, polling: 100 });
  }
  await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    J.hurry();
    if (X.garage && !J.garage) J.supply(X.garage);
    J.tremor.most = 0.2; // the Gouffre stays away
    Object.assign(X.pace, { share: 1, scale: 1 });
    X.frame = '';
    X.renderer.setPixelRatio(1);
    X.renderer.setSize(480, 270, false);
    X.sizeTargets();
    for (const e of document.querySelectorAll('.opening, .chapter')) e.style.display = 'none';
    window.live = (seconds, wish = {}) => {
      for (let t = 0; t < seconds - 1e-6; t += 1 / 30) X.run(1 / 30, wish, 1 / 30, 0);
    };
    window.look = (azimuth, pitch) => {
      J.azimuth = J.walker.azimuth = (azimuth * Math.PI) / 180;
      J.pitch = (pitch * Math.PI) / 180;
    };
    const small = Object.assign(document.createElement('canvas'), { width: 48, height: 27 });
    const pen = small.getContext('2d', { willReadFrequently: true });
    /** the picture as it is shown, 0..1: how bright it is in a part of it (left, top, right, bottom: shares), and its brightest place */
    window.seen = (wish = {}, ...parts) => {
      X.temporal.reset();
      X.run(1e-4, wish, 1e-4, 4);
      pen.drawImage(X.canvas, 0, 0, 48, 27);
      const { data } = pen.getImageData(0, 0, 48, 27);
      const at = (x, y) => (0.2126 * data[4 * (48 * y + x)] + 0.7152 * data[4 * (48 * y + x) + 1] + 0.0722 * data[4 * (48 * y + x) + 2]) / 255;
      return parts.map(([a, b, c, d]) => {
        let [sum, n, most] = [0, 0, 0];
        for (let y = Math.round(27 * b); y < Math.round(27 * d); y++)
          for (let x = Math.round(48 * a); x < Math.round(48 * c); x++) [sum, n, most] = [sum + at(x, y), n + 1, Math.max(most, at(x, y))];
        return { mean: sum / n, most };
      });
    };
  });
  return page;
}

async function day() {
  const page = await solo('&clock=0');
  const told = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const { light, heavens } = X;
    const u = light.uniforms;
    const steps = [];
    for (let i = 0; i < 480; i++) {
      X.daytime = i / 480;
      const { sun, moon } = heavens.at(X.share);
      light.set(sun.elevation, sun.azimuth, moon);
      const E = u.uSunE.value.y;
      const { x, y, z } = u.uSunDir.value;
      const toward = (p) => {
        const [e, a] = [(p.elevation * Math.PI) / 180, (p.azimuth * Math.PI) / 180];
        return (Math.acos(Math.min(1, Math.cos(e) * Math.sin(a) * x + Math.sin(e) * y - Math.cos(e) * Math.cos(a) * z)) * 180) / Math.PI;
      };
      steps.push({ hour: i / 20, up: sun.elevation, moon: moon.elevation, E, sun: toward(sun), its: toward(moon), dir: [x, y, z], seen: (E * y + u.uSh.value[0].y + u.uSh.value[1].y) * 2 ** light.exposure, dark: light.dark, sees: u.uVisibility.value });
    }
    X.daytime = null;
    return steps;
  });
  const up = told.filter((s) => s.up > 0).length / told.length;
  check(Math.abs(up - 0.625) < 0.01, `the sun is up for ${(up * 40).toFixed(1)} minutes out of forty`);
  const night = told.filter((s) => s.up < -9);
  check(told.every((s) => s.E < 0.05 || (s.up > -3 ? s.sun < 1.6 : s.its < 1.6)) && night.every((s) => s.E > 0.5), 'what throws the shadows is the sun, then the moon, for the whole night');
  const leaps = told.map((s, i) => {
    const before = told.at(i - 1);
    const turns = (Math.acos(Math.min(1, s.dir[0] * before.dir[0] + s.dir[1] * before.dir[1] + s.dir[2] * before.dir[2])) * 180) / Math.PI;
    return { hour: s.hour, ratio: Math.max(s.seen / before.seen, before.seen / s.seen), leap: turns > 5 && Math.max(s.E, before.E) > 0.02 };
  });
  const worst = leaps.reduce((a, b) => (b.ratio > a.ratio ? b : a));
  check(worst.ratio < 1.14 && !leaps.some((l) => l.leap), `from one hour to the next the light glides: at most ${((worst.ratio - 1) * 100).toFixed(0)} % in five seconds, at ${worst.hour} h; from the sun to the moon there is a while without either`);
  const bright = told.map((s) => s.seen);
  const least = Math.min(...bright);
  check(Math.max(...bright) / least < 14, `the eye follows: the sand is ${(Math.max(...bright) / least).toFixed(1)} times brighter at noon than in the darkest hour (${told.find((s) => s.seen === least).hour} h)`);

  const pictures = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    return [5.2, 8, 12.5, 17, 19.7, 20.6, 21.2, 23, 0.5, 4.3].map((hour) => {
      X.daytime = hour / 24;
      window.look(X.heavens.at(X.share).sun.azimuth + 70, 6);
      window.live(3);
      window.look(X.heavens.at(X.share).sun.azimuth + 70, 6);
      const [sky, sand, all] = window.seen({}, [0, 0, 1, 0.35], [0, 0.72, 1, 1], [0, 0, 1, 1]);
      return { hour, sky: sky.mean, sand: sand.mean, most: all.most, stars: X.light.uniforms.uNight.value };
    });
  });
  for (const p of pictures) console.log(`     ${String(p.hour).padStart(4)} h: sky ${p.sky.toFixed(2)}, sand ${p.sand.toFixed(2)}`);
  check(pictures.every((p) => p.sky > 0.03 && p.sand > 0.05 && p.sky < 0.93 && p.sand < 0.9), 'no hour is black, none is blinding');
  const [noon, deep] = [pictures[2], pictures[8]];
  check(deep.sky < 0.45 * noon.sky && deep.sand < 0.6 * noon.sand, `the night is dark: its sky ${deep.sky.toFixed(2)} against ${noon.sky.toFixed(2)}, its sand ${deep.sand.toFixed(2)} against ${noon.sand.toFixed(2)}`);
  check(pictures.every((p) => (p.stars > 0.9) === (p.hour > 21 || p.hour < 3)), 'the stars come out with the night, and only then');
  await page.context().close();
}

async function lamps() {
  const page = await solo('&hour=22.5&clock=0', ['garage', 'supply']);
  const told = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    const lit = () => X.lamps.uniforms.uLampsLit.value;
    const all = [[0.3, 0.42, 0.7, 0.75], [0, 0.42, 1, 0.75]];
    const r = {};
    const at = (hour) => {
      X.daytime = hour / 24;
      window.live(1.5);
      const [ahead] = window.seen({}, ...all);
      return { lit: lit(), beams: X.lamps.mesh.visible, ahead: ahead.mean };
    };
    r.foot = at(22.5).lit;
    for (const m of J.garage.mounts) {
      J.walker.place(m.drive.x, m.drive.z);
      J.mount(m);
      window.live(1.5);
      const night = at(22.5);
      // the same place without its lamp
      const { add } = X.lamps;
      X.lamps.add = () => {};
      const without = window.seen({}, ...all)[0].mean;
      X.lamps.add = add;
      r[m.kind] = { ...night, without, day: at(12.5) };
      X.daytime = 22.5 / 24;
      X.run(1e-4, {}, 1e-4, 1);
      r[m.kind].shot = 0;
      const glow = [];
      for (let i = 0; i < 24; i++) {
        X.run(1 / 30, { fire: true }, 1 / 30, 1);
        r[m.kind].shot = Math.max(r[m.kind].shot, lit());
        const u = X.lamps.uniforms;
        // what the mouths of the cannons give, beside the machine: they shine all around
        glow.push(u.uLampOf.value.slice(0, lit()).reduce((sum, of, k) => sum + (u.uLampTo.value[k].w < -1.5 && Math.hypot(u.uLampAt.value[k].x - m.drive.x, u.uLampAt.value[k].z - m.drive.z) < 12 ? of.x : 0), 0));
      }
      const steady = glow.slice(8);
      r[m.kind].flicker = 1 - Math.min(...steady) / Math.max(...steady);
      window.live(1);
      X.run(1e-4, {}, 1e-4, 1);
      r[m.kind].after = lit();
      J.thrown();
      window.live(0.1);
      X.run(1e-4, {}, 1e-4, 1);
    }
    // aboard the craft: it wakes up
    J.walker.place(J.flight.position.x - 5.2, J.flight.position.z + 7);
    window.live(0.3);
    X.run(1e-4, {}, 1e-4, 1);
    r.asleep = lit();
    X.run(1 / 30, { act: true }, 1 / 30, 0);
    window.live(16);
    r.craft = { ...at(22.5), mode: J.mode };
    r.day = at(12.5);
    return r;
  });
  check(told.foot === 0 && told.asleep === 0, 'on foot, by night, nothing is lit but what is awake');
  for (const kind of ['lame', 'rafale']) {
    const { lit, beams, ahead, without, day, shot, after, flicker } = told[kind];
    check(lit === 1 && beams && ahead > 1.35 * without, `the ${kind} lights the sand in front of it (${ahead.toFixed(2)}, ${without.toFixed(2)} without its lamp)`);
    check(day.lit === 0 && !day.beams, `the ${kind}: by day nothing is lit, and nothing is drawn for it`);
    check(shot > 1 && after === 1, `its shots light the night (${shot} lights), for a moment only`);
    check(flicker < 0.45, `and a burst glows, it never flickers over the whole picture (${(100 * flicker).toFixed(0)} %)`);
  }
  check(told.craft.lit >= 1 && told.day.lit === 0, `the craft lights its own once it is awake (${told.craft.mode}: ${told.craft.lit}), and none by day`);
  await page.context().close();
}

async function harvester() {
  const page = await solo('&hour=22.5&clock=0', ['plume', 'toil']);
  const told = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const m = X.harvester.matrix.elements;
    X.journey.walker.place(m[12] + 130, m[14] + 60);
    window.live(0.3);
    const at = (hour) => {
      X.daytime = hour / 24;
      window.live(0.3);
      const p = X.journey.walker.position;
      const n = X.harvester.matrix.elements;
      window.look((Math.atan2(n[12] - p.x, p.z - n[14]) * 180) / Math.PI, 4);
      const [all] = window.seen({}, [0, 0, 1, 1]);
      return { lit: X.lamps.uniforms.uLampsLit.value, ...all };
    };
    return { night: at(22.5), day: at(12) };
  });
  check(told.night.lit >= 3 && told.day.lit === 0, `the harvester works on in its floods by night (${told.night.lit}), without them by day`);
  check(told.night.most > 0.5 && told.night.mean > 0.03 && told.night.mean < 0.6 * told.day.mean, `one sees it from afar, and the night stays dark around it (${told.night.mean.toFixed(2)}, ${told.day.mean.toFixed(2)} by day)`);
  await page.context().close();
}

async function rock() {
  const page = await solo('&hour=12.5&clock=0', ['site', 'settle']);
  const told = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    if (!X.site.on) X.site.set(true, X.renderer, X.desert.shades);
    const at = (here, there, hour) => {
      X.daytime = hour / 24;
      J.walker.place(...X.site.walk.world(...here));
      for (let i = 0; i < 8; i++) {
        X.run(1 / 30, {}, 1 / 30, 0);
        X.site.step(1 / 30);
      }
      const [x, z] = X.site.walk.world(...there);
      const p = J.walker.position;
      window.look((Math.atan2(x - p.x, p.z - z) * 180) / Math.PI, 5);
      window.live(3);
      window.look((Math.atan2(x - p.x, p.z - z) * 180) / Math.PI, 5);
      return window.seen({}, [0, 0, 1, 0.62])[0].mean;
    };
    const r = { hall: [12.5, 20.3, 23].map((h) => at([0, 95], [0, 200], h)), out: [12.5, 23].map((h) => at([0, -330], [0, 0], h)) };
    // the sun moves on by itself: only the shadows of the outside are drawn again, never those of the hall
    const { casts } = X.site.sietch;
    const drawn = { near: 0, far: 0, court: 0, well: 0 };
    for (const k of Object.keys(drawn)) {
      const { draw } = casts[k];
      casts[k].draw = (...a) => (drawn[k]++, draw.apply(casts[k], a));
    }
    X.daytime = 10 / 24;
    X.run(1 / 30, {}, 1 / 30, 1);
    r.leapt = { ...drawn }; // it was night
    for (let i = 0; i < 30; i++) {
      X.daytime = (10 + (5 * i) / 30 / 100) / 24; // five seconds
      X.run(1 / 6, {}, 1 / 6, 1);
    }
    r.drawn = { ...drawn };
    return r;
  });
  const [noon, dusk, night] = told.hall;
  check(Math.max(noon, dusk, night) / Math.min(noon, dusk, night) < 2.4 && Math.min(noon, dusk, night) > 0.1, `the hall has its own lamps: nearly as bright at any hour (${told.hall.map((v) => v.toFixed(2)).join(', ')})`);
  check(told.out[1] < 0.65 * told.out[0] && told.out[1] > 0.02, `outside, the rock stands in the night (${told.out[1].toFixed(2)}, ${told.out[0].toFixed(2)} by day)`);
  const more = (k) => told.drawn[k] - told.leapt[k];
  check(told.leapt.near === 1 && told.leapt.far === 1, 'another hour all at once: its shadows are drawn again at once');
  check(more('near') >= 2 && more('near') <= 6 && more('far') >= 2 && more('far') <= 6 && told.drawn.court === 0 && told.drawn.well === 0, `in five seconds they are drawn again ${more('near')} and ${more('far')} times, those of the court and of the hall never`);
  await page.context().close();
}

/** One comes in during the visit's morning, and it is night. `calm`: the visitor asked for less movement. */
async function enter(calm) {
  const page = await solo('&hour=1', null, calm ? { reducedMotion: 'reduce' } : {});
  const told = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    if (J.mode !== 'walking') J.hurry();
    const { first } = X.heavens;
    const way = [X.late.share];
    const E = [];
    const begun = X.late.share;
    X.late.share = begun === 1 ? 1 : 0;
    const from = X.share;
    for (let t = 0; t < 7; t += 1 / 30) {
      X.run(1 / 30, {}, 1 / 30, 0);
      way.push(X.share);
      E.push(X.light.elevation);
    }
    const here = X.share;
    const later = X.hour();
    X.hour = () => later + 1200;
    const half = X.share;
    X.hour = () => later + 2400;
    const whole = X.share;
    X.leave();
    X.run(1 / 30, {}, 1 / 30, 0);
    return { first, begun, from, here, half, whole, after: X.light.elevation, playing: X.playing, steps: Math.max(...way.slice(2).map((v, i) => Math.min(Math.abs(v - way[i + 1]), 1 - Math.abs(v - way[i + 1])))) };
  });
  const near = (a, b, by = 0.012) => Math.min(Math.abs(a - b), 1 - Math.abs(a - b)) < by;
  if (calm) check(told.begun === 1 && near(told.from, 1 / 24, 0.02), 'less movement: it is the hour it is at once');
  else {
    check(told.begun < 1 && near(told.from, told.first), 'one comes in with the light of the visit');
    check(near(told.here, 1 / 24, 0.02) && told.steps < 0.004, `the hours go by, without a leap, until it is that of the desert (${(told.here * 24).toFixed(2)} h)`);
  }
  check(near(told.half, told.here + 0.5) && near(told.whole, told.here), 'twenty minutes later it is the other side of the day, forty minutes later the same hour');
  check(!told.playing && told.after > 1, `back in the visit, its morning is back too (the sun at ${told.after.toFixed(1)}°)`);
  await page.context().close();
}

const parts = { day, lamps, harvester, rock, enter: () => enter(false), calm: () => enter(true) };
for (const [name, part] of Object.entries(parts)) if (!only || only === name) await part();
await browser.close();
check(!errors.length, `no error${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
console.log(failed ? `\n${failed} failed` : '\nall good');
process.exit(failed ? 1 : 0);
