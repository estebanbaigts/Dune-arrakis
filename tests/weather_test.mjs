// The weather: the same for everyone, for nothing but the hour says what it is. Clouds pass, the sky closes, the wind rises; each comes little by little.
// The clouds throw their shade where they are, one is told of what changes, a strong wind covers steps, wears them away and slows who walks against it.
//   npm run build && npx vite preview --port 4173 &   then   npm run test:weather [http://127.0.0.1:4173/] [spells|skies|shade|wind|rock|calm]
// Without a graphics card: it proves what one sees, never how fast it is drawn.
import { createRequire } from 'node:module';
import { still } from './still.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://127.0.0.1:4173/';
const only = process.argv[3];
const PATIENCE = 200000;
const errors = [];
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

/** One plays, in that weather. `needs`: what must be there, and what brings it. */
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
    X.late.share = 1; // the light of the visit is behind
    window.HOUR = 740000 * 2400 + 900; // some day of the years we live in: the clouds stay where they are
    X.hour = () => window.HOUR;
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
    /** that weather, in full */
    window.sky = (kind) => {
      X.weather.forced = kind;
      window.live(1 / 30);
      X.run(1e-4, {}, 1e-4, 1); // the clouds are where they are once they are drawn
    };
    const small = Object.assign(document.createElement('canvas'), { width: 48, height: 27 });
    const pen = small.getContext('2d', { willReadFrequently: true });
    /** the picture as it is shown, 0..1: how bright it is in a part of it (left, top, right, bottom: shares), and how much that differs from one place to the next */
    window.seen = (...parts) => {
      X.temporal.reset();
      X.run(1e-4, {}, 1e-4, 4);
      pen.drawImage(X.canvas, 0, 0, 48, 27);
      const { data } = pen.getImageData(0, 0, 48, 27);
      const at = (x, y) => (0.2126 * data[4 * (48 * y + x)] + 0.7152 * data[4 * (48 * y + x) + 1] + 0.0722 * data[4 * (48 * y + x) + 2]) / 255;
      return parts.map(([a, b, c, d]) => {
        const all = [];
        for (let y = Math.round(27 * b); y < Math.round(27 * d); y++) for (let x = Math.round(48 * a); x < Math.round(48 * c); x++) all.push(at(x, y));
        const mean = all.reduce((s, v) => s + v, 0) / all.length;
        return { mean, varies: Math.sqrt(all.reduce((s, v) => s + (v - mean) ** 2, 0) / all.length), most: Math.max(...all) };
      });
    };
  });
  return page;
}
const says = (page) => page.evaluate(() => [...document.querySelectorAll('.say > *')].map((e) => e.textContent).join(' | '));

async function spells() {
  const page = await solo('&clock=0');
  const told = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const r = { still: [X.weather.kind, X.weather.cover, X.weather.gust] };
    const Weather = X.weather.constructor;
    const [one, other] = [new Weather(), new Weather()];
    const [DAY, SPELL] = [2400, 480];
    const from = 740000 * DAY; // some day of the years we live in
    r.days = [];
    for (let d = 0; d < 60; d++) r.days.push([0, 1, 2, 3, 4].map((n) => one.at(from + d * DAY + (n + 0.5) * SPELL).kind).join(' '));
    // someone who comes later, in the middle of it, finds the same
    r.same = [0.1, 0.33, 0.77, 5.4].every((d) => {
      for (let t = -30; t < 0; t++) one.at(from + d * DAY + t);
      const [a, b] = [one.at(from + d * DAY), other.at(from + d * DAY)];
      return a.kind === b.kind && a.cover === b.cover && a.gust === b.gust;
    });
    let [cover, wind, gust] = [0, 0, 0]; // the most they change
    r.turns = {};
    r.out = 0;
    let was = null;
    for (let t = 0; t < 6 * DAY; t++) {
      one.at(from + t);
      if (was) [cover, wind] = [Math.max(cover, Math.abs(one.cover - was[0])), Math.max(wind, Math.abs(one.wind - was[1]))];
      was = [one.cover, one.wind];
      if ([one.cover, one.wind, one.gust].some((v) => !(v >= 0 && v <= 1.4))) r.out++;
      if (one.turns) r.turns[one.turns] = (r.turns[one.turns] ?? 0) + 1;
      if (one.turns && t % SPELL > 20) r.out++;
    }
    // the gusts, from one picture to the next, and from one day to the other
    gust = 0;
    for (let d = 0; d < 6; d++) {
      for (let t = -20; t < 20; t += 1 / 20) gust = Math.max(gust, Math.abs(one.at(from + d * DAY + t).gust - one.at(from + d * DAY + t - 1 / 20).gust));
    }
    one.forced = 'wind';
    for (let t = -60; t < 60; t += 1 / 20) gust = Math.max(gust, Math.abs(one.at(from + t).gust - one.at(from + t - 1 / 20).gust));
    r.leaps = { cover, wind, gust };
    return r;
  });
  check(told.still.join() === 'clear,0,0', 'where the clock is stopped the sky is clear, and nothing blows');
  check(told.days.every((d) => ['clouds', 'wind', 'overcast'].every((k) => d.split(' ').filter((x) => x === k).length === 1) && d.split(' ').filter((x) => x === 'clear').length === 2), 'in every day of forty minutes: clouds, wind, a covered sky, each once, and clear twice');
  check(new Set(told.days).size > 15, `no two days need be alike (${new Set(told.days).size} kinds of them in 60)`);
  check(told.same, 'whoever comes later finds the same weather');
  check(told.leaps.cover < 0.02 && told.leaps.wind < 0.04 && told.leaps.gust < 0.02 && !told.out, `it never leaps: in a second the clouds take at most ${(100 * told.leaps.cover).toFixed(1)} % more of the sky, the wind ${(100 * told.leaps.wind).toFixed(1)} %; from one picture to the next a gust, ${(100 * told.leaps.gust).toFixed(1)} %`);
  check(Object.keys(told.turns).length >= 4, `one is told of what changes, at the beginning of it (${Object.entries(told.turns).map(([k, n]) => `${k} ${n} s`).join(', ')})`);

  // what one reads, when it is the hour of it
  for (const [turn, words] of [['rises', 'Le vent se lève'], ['closes', 'Le ciel se couvre']]) {
    const there = await page.evaluate((turn) => {
      const X = window.__ARRAKIS__;
      const J = X.journey;
      const probe = new X.weather.constructor();
      let t = 740000 * 2400 + 8;
      while (probe.at(t).turns !== turn) t += 480;
      X.weather.forced = null;
      X.forecast = () => X.weather.at(t);
      J.walker.place(900, 700);
      for (let i = 0; i < 40; i++) {
        window.live(0.4, { ahead: 1 }); // by then one knows how to walk
        X.onJourney(J, 0.4);
      }
      return J.report.turns;
    }, turn);
    const read = await page.waitForFunction((words) => document.querySelector('.say').textContent.includes(words), words, { timeout: 10000, polling: 200 }).then(() => true, () => false);
    check(there === turn && read, `« ${words} » is said: ${await says(page)}`);
  }
  await page.context().close();
}

async function skies() {
  const page = await solo('&clock=0');
  const told = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    X.journey.walker.place(900, 700);
    const all = {};
    for (const hour of [10, 19.3, 23.5]) {
      X.daytime = hour / 24;
      for (const kind of ['clear', 'clouds', 'wind', 'overcast']) {
        window.sky(kind);
        window.look(X.heavens.at(X.share).sun.azimuth + 100, 12);
        window.live(3);
        window.look(X.heavens.at(X.share).sun.azimuth + 100, 12);
        const [sky, sand] = window.seen([0, 0.16, 1, 0.5], [0, 0.72, 1, 1]);
        (all[hour] ??= {})[kind] = { sky, sand, sun: X.clouds.uniforms.uDeckAt.value.z, found: X.spume.mesh.visible ? X.spume.found : 0 };
      }
    }
    return all;
  });
  for (const [hour, kinds] of Object.entries(told)) for (const [k, v] of Object.entries(kinds)) console.log(`     ${hour.padStart(4)} h ${k.padEnd(8)}: sky ${v.sky.mean.toFixed(2)} ±${v.sky.varies.toFixed(3)}, sand ${v.sand.mean.toFixed(2)}, sun ${v.sun.toFixed(2)}, crests ${v.found}`);
  const every = Object.values(told).flatMap((k) => Object.values(k));
  check(every.every((v) => v.sky.mean > 0.03 && v.sand.mean > 0.04 && v.sky.mean < 0.93 && v.sand.mean < 0.92), 'in no weather, at no hour, is it black or blinding');
  const noon = told[10];
  check(noon.clear.sun === 1 && noon.clouds.sun < 0.95 && noon.clouds.sun > 0.4 && noon.overcast.sun < 0.02, `the clouds take ${(100 - 100 * noon.clouds.sun).toFixed(0)} % of the sun, a covered sky all of it, a clear one nothing`);
  check(noon.clouds.sky.most > noon.clear.sky.most + 0.03, `white clouds stand in the sky (${noon.clouds.sky.most.toFixed(2)}, ${noon.clear.sky.most.toFixed(2)} without them)`);
  check(noon.overcast.sand.mean < 0.9 * noon.clear.sand.mean, `under a covered sky the sand is darker (${noon.overcast.sand.mean.toFixed(2)}, ${noon.clear.sand.mean.toFixed(2)} in the sun)`);
  check(told[23.5].overcast.sand.mean < told[23.5].clear.sand.mean, `by night, without the moon, too (${told[23.5].overcast.sand.mean.toFixed(2)}, ${told[23.5].clear.sand.mean.toFixed(2)} under the moon)`);
  check(noon.wind.found > 20 && noon.clear.found === 0, `in the wind the crests smoke (${noon.wind.found} places), and only then`);
  await page.context().close();
}

async function shade() {
  const page = await solo('&clock=0&hour=11');
  const told = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    window.sky('clouds');
    const sun = X.light.uniforms.uSunDir.value;
    // looking for places in the sun and in the shade of a cloud, as the game knows them
    const [lit, dark] = [[], []];
    for (let i = 0; i < 900 && (lit.length < 3 || dark.length < 3); i++) {
      const [x, z] = [600 + 71 * (i % 30), 400 + 67 * Math.floor(i / 30)];
      const o = [[0, 0], [0, 14], [10, -10], [-10, -10], [0, -22]].map(([a, b]) => X.clouds.over(x + a, X.desert.land.height(x + a, z + b), z + b, sun));
      if (J.hidden(x, z) || J.hidden(x, z + 8)) continue;
      if (Math.min(...o) > 0.97 && lit.length < 3) lit.push([x, z]);
      if (Math.max(...o) < 0.12 && dark.length < 3) dark.push([x, z]);
    }
    const at = ([x, z]) => {
      J.walker.place(x, z);
      window.live(2.5);
      window.look(180, -35);
      window.live(1 / 30);
      const [sand] = window.seen([0.2, 0.2, 0.8, 0.8]);
      const share = J.open;
      return { sand: sand.mean, share };
    };
    const r = { lit: lit.map(at), dark: dark.map(at) };
    // the shade goes along with the clouds
    const [x, z] = dark[0];
    const y = X.desert.land.height(x, z);
    const before = X.clouds.over(x, y, z, sun);
    const near = [30, 60, 120, 240].map((s) => (X.clouds.update(X.hour() + s, X.weather), X.clouds.over(x, y, z, sun)));
    r.moves = [before, ...near];
    return r;
  });
  const mean = (all) => all.reduce((s, v) => s + v.sand, 0) / all.length;
  check(told.lit.length === 3 && told.dark.length === 3, 'under scattered clouds some places are in the sun, others in the shade');
  check(told.lit.every((v) => v.share > 0.9) && told.dark.every((v) => v.share < 0.2) && mean(told.dark) < 0.8 * mean(told.lit), `the picture and the game agree on where it is: the sand ${mean(told.dark).toFixed(2)} in it, ${mean(told.lit).toFixed(2)} outside`);
  check(Math.max(...told.moves) - Math.min(...told.moves) > 0.3, `it goes along with the clouds (${told.moves.map((v) => v.toFixed(2)).join(', ')})`);
  await page.context().close();
}

async function wind() {
  const page = await solo('&clock=0&hour=11', ['close', 'sift']);
  const told = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    const r = {};
    const walk = (azimuth, wish) => {
      J.walker.place(900, 700);
      window.look(azimuth, 0);
      window.live(1.5, wish);
      const { x, z } = J.walker.position;
      let noise = 0;
      for (let i = 0; i < 90; i++) {
        window.live(1 / 30, wish);
        noise += J.tremor.noise / 90;
      }
      return { pace: Math.hypot(J.walker.position.x - x, J.walker.position.z - z) / 3, noise };
    };
    // gusts come and go: here it blows evenly
    const at = (kind) => {
      window.sky(kind);
      const { gust } = X.weather;
      X.forecast = (dt) => {
        X.weather.at(X.hour());
        X.weather.gust = kind === 'wind' ? 1 : 0;
        X.weather.carry(dt);
      };
      window.live(1 / 30);
      return { gust, against: walk(270, { ahead: 1, fast: true }), along: walk(90, { ahead: 1, fast: true }) };
    };
    r.calm = at('clear');
    r.wind = at('wind');
    // steps in the sand, and how old they look after a minute of each
    const { prints } = X.desert;
    const ages = (kind) => {
      window.sky(kind);
      const from = prints.now;
      for (let i = 0; i < 60; i++) X.go(1, {});
      return prints.now - from;
    };
    r.ages = [ages('clear'), ages('wind')];
    r.carried = X.weather.uniforms.uGale.value.y;
    return r;
  });
  const { calm, wind } = told;
  check(wind.against.pace < 0.88 * calm.against.pace && wind.against.pace > 0.7 * calm.against.pace, `against it one runs at ${wind.against.pace.toFixed(1)} m/s instead of ${calm.against.pace.toFixed(1)}`);
  check(wind.along.pace > 1.02 * calm.along.pace, `with it at ${wind.along.pace.toFixed(1)} instead of ${calm.along.pace.toFixed(1)}`);
  check(wind.along.noise < 0.65 * calm.along.noise && wind.along.noise > 0, `it covers half of what the steps say under the sand (${wind.along.noise.toFixed(2)}, ${calm.along.noise.toFixed(2)} without it)`);
  check(told.ages[1] > 3 * told.ages[0], `steps are gone ${(told.ages[1] / told.ages[0]).toFixed(1)} times sooner`);
  check(told.carried > 100, 'the sand that flies goes on');
  await page.context().close();
}

async function rock() {
  const page = await solo('&clock=0&hour=12.5&weather=wind', ['site', 'settle']);
  const told = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    if (!X.site.on) X.site.set(true, X.renderer, X.desert.shades);
    const at = (here) => {
      J.walker.place(...X.site.walk.world(...here));
      for (let i = 0; i < 10; i++) {
        X.run(1 / 30, {}, 1 / 30, 0);
        X.site.step(1 / 30);
      }
      window.live(2);
      return { blows: J.blows, gust: X.weather.gust };
    };
    const r = { out: at([0, -330]), hall: at([0, 95]) };
    window.look(180, 5);
    window.live(6); // one's eyes get used to it
    for (const kind of ['wind', 'clear', 'overcast']) {
      window.sky(kind);
      window.live(1);
      r[kind] = window.seen([0, 0, 1, 1])[0].mean;
    }
    return r;
  });
  check(told.out.blows > 0.4 && told.hall.gust > 0.4 && told.hall.blows < 0.1, `it blows outside (${told.out.blows.toFixed(2)}), not in the hall of the Creux (${told.hall.blows.toFixed(2)})`);
  check(Math.abs(told.wind - told.clear) < 0.03 && Math.abs(told.overcast - told.clear) < 0.05, `the hall looks the same in any weather (${told.clear.toFixed(3)}, ${told.wind.toFixed(3)} in the wind, ${told.overcast.toFixed(3)} under clouds)`);
  await page.context().close();
}

/** The visitor asked for less movement: the weather comes, nothing rushes by. */
async function calm() {
  const page = await solo('&clock=0&hour=11&weather=wind', null, { reducedMotion: 'reduce' });
  const told = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    window.live(1);
    const [a] = window.seen([0, 0, 1, 1]);
    const went = X.weather.uniforms.uGale.value.y;
    window.live(2);
    return { kind: X.weather.kind, mean: a.mean, went: X.weather.uniforms.uGale.value.y - went, still: X.still };
  });
  check(told.kind === 'wind' && told.mean > 0.1 && told.mean < 0.9, 'less movement: the weather is the same');
  check(told.still && told.went === 0, 'and nothing runs over the sand');
  await page.context().close();
}

const parts = { spells, skies, shade, wind, rock, calm };
for (const [name, part] of Object.entries(parts)) if (!only || only === name) await part();
await browser.close();
check(!errors.length, `no error${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
console.log(failed ? `\n${failed} failed` : '\nall good');
process.exit(failed ? 1 : 0);
