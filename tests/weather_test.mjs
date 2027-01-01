// The weather: the same for everyone, for nothing but the hour says what it is. Clouds pass, the sky closes, the wind rises; each comes little by little.
// The clouds throw their shade where they are, one is told of what changes, a strong wind covers steps, wears them away and slows who walks against it.
// A sandstorm stands up in the west, comes over the desert and goes: one sees it from afar, nothing in it, and it stays out of the rock and of the Enclume.
//   npm run build && npx vite preview --port 4173 &   then   npm run test:weather [http://127.0.0.1:4173/] [spells|skies|shade|wind|rock|calm|storm|inside]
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
    r.storms = [];
    for (let t = 0; t < 6 * DAY; t++) {
      one.at(from + t);
      // a sandstorm is a place: how it blows is told elsewhere
      if (one.tempest.on) {
        r.storms.push(t);
        was = null;
        if (!(one.gust >= 0 && one.gust < 2.2)) r.out++;
        continue;
      }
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
  check(told.days.every((d) => ['clear', 'clouds', 'wind', 'overcast', 'storm'].every((k) => d.split(' ').filter((x) => x === k).length === 1)), 'in every day of forty minutes: a clear sky, clouds, wind, a covered sky, a sandstorm, each once');
  const gaps = told.storms.filter((t, i) => i && t - told.storms[i - 1] > 1).length;
  check(told.days.every((d) => !d.startsWith('storm')) && gaps >= 4, 'never a sandstorm right after another: there is only one wall');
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

/** The storm is so old, or its front is so many metres to the west of whoever stands there. */
const brings = (page) =>
  page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    const { tempest } = X.weather;
    window.aged = (age) => {
      X.weather.forced = 'storm';
      tempest.begun = X.hour() + X.ahead - age;
      window.live(1 / 30);
    };
    window.ahead = (metres) => {
      window.aged(300);
      window.aged(300 - (tempest.behind(J.eye.x, J.eye.z) + metres) / 28);
    };
    /** 0..1: how much of what stands there is hidden, in parts of the picture (x and y from the left and the bottom, shares) */
    window.hides = (...places) => {
      window.seen([0, 0, 1, 1]);
      const { veils } = X.post;
      const one = new Uint16Array(4);
      const half = (h) => ((h >> 10) & 31 ? 2 ** (((h >> 10) & 31) - 15) * (1 + (h & 1023) / 1024) : 0);
      return places.map(([x, y]) => {
        X.renderer.readRenderTargetPixels(veils, Math.floor(x * veils.width), Math.floor(y * veils.height), 1, 1, one);
        return Math.min(half(one[3]), 1);
      });
    };
  });

/** A wall one sees from afar: where it is, when, what it hides, what is said of it. */
async function storm() {
  const page = await solo('&clock=0&hour=10&weather=storm', ['close', 'sift']);
  await brings(page);
  const told = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    const { tempest } = X.weather;
    const r = { asked: tempest.uniforms.uWall.value.z };
    J.walker.place(900, 700);
    window.live(0.3);
    // ---- its life, seen from there
    const at = { x: 900, y: 3, z: 700 };
    const high = () => tempest.uniforms.uWall.value.y;
    r.life = [0, 60, 120, 290, 700, 950].map((age) => (window.aged(age), { high: high(), behind: tempest.behind(at.x, at.z), within: tempest.within(at) }));
    // how long one is in it, and how soon it takes one
    let [from, to, leap, was] = [null, null, 0, null];
    for (let age = 0; age < 960; age++) {
      tempest.at(age);
      const k = tempest.within(at);
      if (k > 0.5) [from, to] = [from ?? age, age];
      if (was !== null) leap = Math.max(leap, Math.abs(k - was));
      was = k;
    }
    Object.assign(r, { from, to, leap });
    // ---- the picture: nothing of it in clear weather, then it stands in the west, and nowhere else
    window.look(270, 9);
    window.sky('clear');
    r.none = { hides: window.hides([0.5, 0.6])[0], drawn: X.front.mesh.visible };
    window.aged(0);
    window.hides([0.5, 0.6]);
    r.born = X.front.mesh.visible;
    window.ahead(3000);
    window.look(270, 9);
    r.far = { low: window.hides([0.5, 0.56], [0.15, 0.56], [0.5, 0.97]), drawn: X.front.mesh.visible };
    window.look(90, 9);
    r.east = window.hides([0.5, 0.6])[0];
    window.ahead(700);
    window.look(270, 9);
    r.near = window.hides([0.5, 0.56], [0.5, 0.97]);
    // ---- it takes the sun from who stands at its foot in the evening, not from who is far away
    const sun = J.sun.clone().set(-0.9, 0.3, 0.1).normalize();
    window.ahead(300);
    r.shade = [tempest.open(J.eye, sun), tempest.open({ x: J.eye.x + 6000, y: 3, z: 700 }, sun)];
    // ---- where it is, on the map
    const { storm } = X.around();
    r.map = { front: storm.front(700), here: J.eye.x, risen: storm.risen };
    window.sky('clear');
    r.gone = X.around().storm;
    return r;
  });
  const [born, rising, risen, here, leaving, gone] = told.life;
  check(told.asked > 100 && told.asked < 300, 'whoever asks for it has it before their eyes at once');
  check(born.high === 0 && rising.high > 100 && rising.high < risen.high && risen.high > 900 && risen.behind < -4000, `it stands up in the west, ${Math.round(-risen.behind)} m away, ${Math.round(risen.high)} m high`);
  check(here.within === 0 && here.behind < 0 && here.behind > -1500 && leaving.within === 0 && leaving.behind > 5000 && gone.high === 0, 'it comes, goes away to the east, and falls there');
  check(told.to - told.from > 120 && told.to - told.from < 240 && told.leap < 0.2, `it goes over whoever stands there for ${told.to - told.from} seconds, and takes some to close on them`);
  check(!told.none.drawn && told.none.hides < 0.2 && !told.born, 'in clear weather nothing of it is drawn, nor before it stands up');
  check(told.far.drawn && told.far.low[0] > 0.9 && told.far.low[1] > 0.9 && told.far.low[2] < 0.2, `from three kilometres away one sees a wall, and the sky over it (${told.far.low.map((v) => v.toFixed(2)).join(', ')})`);
  check(told.east < 0.25, 'and nothing of it on the other side');
  check(told.near[0] > 0.9 && told.near[1] > 0.9, 'from 700 m it fills the picture');
  check(told.shade[0] < 0.1 && told.shade[1] > 0.9, 'in the evening it takes the sun from whoever stands at its foot, not from who is far away');
  check(Math.abs(told.map.here - told.map.front - 300) < 30 && told.map.risen === 1 && told.gone === null, 'the map shows its front where it is, and only then');

  // ---- what one reads
  for (const [turn, how, words] of [['looms', 76, 'Une tempête de sable arrive'], ['strikes', null, 'La tempête est sur vous'], ['leaves', -5000, 'La tempête s’éloigne']]) {
    const there = await page.evaluate(
      ([turn, how]) => {
        const X = window.__ARRAKIS__;
        const J = X.journey;
        J.walker.place(900, 700);
        for (let i = 0; i < 30; i++) {
          if (turn === 'looms') window.aged(how);
          else window.ahead(how ?? 250);
          window.live(0.4, { ahead: 1 }); // by then one knows how to walk
          X.onJourney(J, 0.4);
        }
        return J.report.turns;
      },
      [turn, how],
    );
    const read = await page.waitForFunction((words) => document.querySelector('.say').textContent.includes(words), words, { timeout: 10000, polling: 200 }).then(() => true, () => false);
    check(there === turn && read, `« ${words} » is said: ${await says(page)}`);
  }
  await page.context().close();
}

/** In it: one sees nothing, hears nothing else, nothing hears one; and it stays out of the rock. */
async function inside() {
  const page = await solo('&clock=0&hour=12.5&weather=storm', ['site', 'settle']);
  await brings(page);
  const told = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    const { tempest } = X.weather;
    const r = {};
    const runs = (azimuth) => {
      J.walker.place(900, 700);
      window.look(azimuth, 0);
      window.live(1.5, { ahead: 1, fast: true });
      const { x, z } = J.walker.position;
      let noise = 0;
      for (let i = 0; i < 90; i++) {
        window.live(1 / 30, { ahead: 1, fast: true });
        noise += J.tremor.noise / 90;
      }
      return { pace: Math.hypot(J.walker.position.x - x, J.walker.position.z - z) / 3, noise };
    };
    window.sky('clear');
    window.live(3);
    window.look(0, 20);
    r.clear = { ...runs(270), sky: window.seen([0, 0, 1, 0.4])[0].mean, stops: X.light.exposure };
    J.walker.place(900, 700);
    window.live(0.2);
    window.ahead(-1500);
    window.live(4);
    window.look(0, 2);
    r.in = { within: tempest.within(J.eye), blows: J.blows, looms: J.looms };
    r.in.hides = window.hides([0.5, 0.62], [0.2, 0.9], ...[0.1, 0.3, 0.5, 0.7, 0.9].map((x) => [x, 0.04]));
    r.in.hides.push(Math.min(...r.in.hides.splice(2)));
    r.in.sky = window.seen([0, 0, 1, 0.4])[0].mean;
    Object.assign(r.in, { stops: X.light.exposure, glare: J.glare });
    Object.assign(r.in, runs(270));
    // what one sees of someone: close by, farther, too far
    const { eye } = J;
    const eyeAt = (d) => eye.clone().set(eye.x, eye.y, eye.z - d);
    r.sees = [12, 60, 220].map((d) => tempest.between(eye, eyeAt(d)));
    // ---- between walls
    if (!X.site.on) X.site.set(true, X.renderer, X.desert.shades);
    J.walker.place(...X.site.walk.world(0, 95));
    for (let i = 0; i < 10; i++) {
      X.run(1 / 30, {}, 1 / 30, 0);
      X.site.step(1 / 30);
    }
    window.look(180, 5);
    window.ahead(-1500);
    window.live(6); // one's eyes get used to it
    r.hall = { within: tempest.within(J.eye), blows: J.blows, hides: window.hides([0.5, 0.6], [0.2, 0.3]), storm: window.seen([0, 0, 1, 1])[0].mean };
    window.sky('clear');
    window.live(6);
    r.hall.clear = window.seen([0, 0, 1, 1])[0].mean;
    return r;
  });
  const { clear, hall, sees } = told;
  const inn = told.in;
  check(inn.within > 0.95 && inn.blows > 1.15 && inn.looms.heard > 0.95, `in it the wind blows ${inn.blows.toFixed(2)} times as hard as a strong one, and one hears nothing else`);
  check(inn.hides[0] > 0.95 && inn.hides[1] > 0.95 && inn.hides[2] < 0.5, `one sees neither the dunes nor the sky, only the sand at one's feet (hidden: ${inn.hides.map((v) => v.toFixed(2)).join(', ')})`);
  check(inn.glare < 0.05 && inn.stops > clear.stops + 1 && inn.sky > 0.15 && inn.sky < 0.8, `there is no sun any more (${inn.glare}); the eye opens (${clear.stops.toFixed(1)}, then ${inn.stops.toFixed(1)} stops), and one still sees (${inn.sky.toFixed(2)})`);
  check(inn.pace < 0.85 * clear.pace && inn.pace > 0.55 * clear.pace, `against it one runs at ${inn.pace.toFixed(1)} m/s instead of ${clear.pace.toFixed(1)}`);
  check(inn.noise < 0.15 * clear.noise, `hardly anything of it is heard under the sand (${inn.noise.toFixed(2)}, ${clear.noise.toFixed(2)} in clear weather)`);
  check(sees[0] > 0.8 && sees[1] > 0.3 && sees[1] < 0.6 && sees[2] < 0.06, `one sees who is at 12 m, guesses who is at 60, nobody at 220; nor do those the game plays (${sees.map((v) => v.toFixed(2)).join(', ')})`);
  check(hall.within > 0.95 && hall.blows < 0.1 && Math.max(...hall.hides) < 0.35, 'it goes over the Creux, and nothing of it enters the hall');
  check(Math.abs(hall.storm - hall.clear) < 0.05, `the hall looks the same as ever (${hall.clear.toFixed(3)}, ${hall.storm.toFixed(3)} in the storm)`);
  await page.context().close();
}

const parts = { spells, skies, shade, wind, rock, calm, storm, inside };
for (const [name, part] of Object.entries(parts)) if (!only || only === name) await part();
await browser.close();
check(!errors.length, `no error${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
console.log(failed ? `\n${failed} failed` : '\nall good');
process.exit(failed ? 1 : 0);
