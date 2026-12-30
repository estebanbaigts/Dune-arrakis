// One's steps in the sand, and the wind's step. The prints: one for each step, left then right, as far apart as one walks,
// deeper as one runs, none on stone, those of the others too; around them the sand is the same, and the wind closes them.
// The wind's step: C, and nothing under the sand hears one any more, neither one's feet nor the hand that takes ember, even
// when what lives there listens; whoever runs is heard again. With thumbs.
//   npm run build && npx vite preview --port 4173 &   then   npm run test:steps [http://127.0.0.1:4173/] [prints|wind|hunted|thumb]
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
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};
const errors = [];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const until = (page, what, arg, timeout = 30000) => page.waitForFunction(what, arg, { timeout, polling: 100 }).then(() => true, () => false);

/** Alone in the desert, the clock in our hands: `window.live` lets time go by. */
async function solo(who, lang, name, device, wants = 'geyser') {
  const context = await browser.newContext(device);
  await still(context);
  await context.addInitScript(() => (Element.prototype.requestPointerLock = undefined));
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${who}: ${e}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${who}: ${m.text().slice(0, 300)}`));
  await page.goto(`${url}?lang=${lang}&clock=0#play`);
  const enter = page.getByRole('button', { name, exact: true }).first();
  await enter.waitFor({ timeout: PATIENCE });
  await until(page, () => window.__ARRAKIS__?.journey, null, PATIENCE);
  await page.evaluate(() => window.__ARRAKIS__.stop()); // what is not drawn leaves the processor to what comes
  await enter[device.hasTouch ? 'tap' : 'click']();
  const came = await until(page, (what) => window.__ARRAKIS__[what] && window.__ARRAKIS__.company.own.figure.ready, wants, PATIENCE);
  await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    X.stop();
    J.hurry();
    J.tremor.most = 0.3; // what lives under the sand stays there
    const gl = X.renderer.getContext();
    /** so many seconds, for everything; what is asked for once is asked for once */
    window.live = async (seconds, wish = {}, look) => {
      for (let t = 0, k = 1; t < seconds - 1e-6; t += 1 / 30, k++) {
        X.run(1 / 30, typeof wish === 'function' ? wish(t) : wish, 1 / 30, 0);
        if (typeof wish !== 'function') wish = { ...wish, act: false, land: false };
        look?.(t);
        if (k % 30 === 0) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); // it keeps up
      }
      X.onJourney(J, 0.1);
    };
    /** the last `n` steps, the oldest first */
    window.trail = (n) => Array.from({ length: Math.min(n, X.desert.prints.count) }, (_, i) => X.desert.prints.last(i)).reverse();
    return window.live(0.3);
  });
  check(came, 'the sand keeps one’s steps, once one plays');
  return page;
}
const told = (page, what, timeout = 8000) => until(page, (what) => {
  window.__ARRAKIS__.onJourney(window.__ARRAKIS__.journey, 0.1);
  return new RegExp(what).test([...document.querySelectorAll('.say > *, .flight > *')].map((e) => e.textContent).join(' | '));
}, what, timeout);
const says = (page) => page.evaluate(() => [...document.querySelectorAll('.say > *, .flight > *')].map((e) => e.textContent).filter(Boolean).join(' | '));
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const between = (steps) => steps.slice(1).map((s, i) => Math.hypot(s.x - steps[i].x, s.z - steps[i].z));

async function prints() {
  const page = await solo('prints', 'en', 'Enter', { viewport: { width: 640, height: 620 } }, 'site');
  const walked = await page.evaluate(async () => {
    const { journey: J, desert } = window.__ARRAKIS__;
    desert.prints.clear();
    const from = J.walker.steps;
    await window.live(6, { ahead: 1 });
    return { made: J.walker.steps - from, kept: desert.prints.count, trail: window.trail(9), azimuth: J.azimuth, at: J.walker.position.toArray() };
  });
  const apart = between(walked.trail);
  check(Math.abs(walked.kept - walked.made) <= 2 && walked.kept > 12, `one print for each step: ${walked.kept} for ${walked.made}`);
  check(walked.trail.every((s, i, a) => !i || s.left !== a[i - 1].left), 'a left one, then a right one');
  check(apart.every((d) => d > 0.45 && d < 1.2), `as far apart as one walks: ${apart.map((d) => d.toFixed(2)).join(', ')} m`);
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const off = walked.trail.map((s) => wrap(s.way - walked.azimuth));
  check(off.every((a) => Math.abs(a) < 0.45), `they point where one goes, toes a little outwards (${off.slice(-2).map((a) => a.toFixed(2)).join(', ')} rad)`);
  const last = walked.trail.at(-1);
  const behind = Math.hypot(last.x - walked.at[0], last.z - walked.at[2]);
  check(behind > 0.2 && behind < 1.5, `the last one is right behind one (${behind.toFixed(2)} m)`);
  const ran = await page.evaluate(async () => {
    await window.live(4, { ahead: 1, fast: true });
    return window.trail(6);
  });
  check(mean(between(ran)) > 1.3 * mean(apart) && mean(ran.map((s) => s.deep)) > 1.15 * mean(walked.trail.map((s) => s.deep)), `whoever runs leaves deeper ones, farther apart: ${(1000 * mean(ran.map((s) => s.deep))).toFixed(0)} mm, ${mean(between(ran)).toFixed(2)} m`);

  // ---- what one sees of them
  const seen = await page.evaluate(async () => {
    const X = window.__ARRAKIS__;
    const { desert, renderer, company } = X;
    const P = desert.prints;
    await window.live(1.2);
    const s = window.trail(5)[0];
    const y = desert.land.height(s.x, s.z);
    const [sin, cos] = [Math.sin(s.way), Math.cos(s.way)];
    X.stage = { eye: [s.x - 0.8 * sin, y + 1, s.z + 0.8 * cos], at: [s.x, y, s.z], fov: 45, sun: [29.3, 8.9], exposure: X.light.exposure, time: 7 };
    const gl = renderer.getContext();
    const [w, h] = [X.canvas.width, X.canvas.height];
    const shot = () => {
      X.temporal.reset();
      X.draw(7, 6);
      renderer.setRenderTarget(null);
      const px = new Uint8Array(4 * w * h);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return px;
    };
    /** how much two pictures differ, 0..255: the middle, and the most of any small square */
    const differ = (a, b) => {
      let [sum, n, most] = [0, 0, 0];
      for (let j = 0; j + 16 <= h; j += 16)
        for (let i = 0; i + 16 <= w; i += 16) {
          let d = 0;
          for (let v = 0; v < 16; v++) for (let u = 0; u < 16; u++) d += b[4 * ((j + v) * w + i + u) + 1] - a[4 * ((j + v) * w + i + u) + 1];
          d = Math.abs(d) / 256;
          most = Math.max(most, d);
          if (Math.abs(i + 8 - w / 2) < 40 && Math.abs(j + 8 - h / 2) < 40) [sum, n] = [sum + d, n + 1];
        }
      return { middle: sum / n, most };
    };
    P.group.visible = false;
    const bare = shot();
    const again = shot();
    P.group.visible = true;
    const with_ = shot();
    const drawn = P.drawn;
    // the same pieces of sand, where no boot came down: nothing must show
    const deep = [];
    for (let k = 0; k < P.shape.length; k += 4) [deep[k], P.shape[k + 1]] = [P.shape[k + 1], 1e-5];
    P.fresh = true;
    const smooth = shot();
    for (let k = 0; k < P.shape.length; k += 4) P.shape[k + 1] = deep[k];
    P.fresh = true;
    X.stage = null;
    return { drawn, noise: differ(bare, again), boot: differ(bare, with_), smooth: differ(bare, smooth) };
  });
  check(seen.drawn > 4 && seen.boot.most > 12 && seen.boot.middle > 4 * Math.max(seen.noise.middle, 0.3), `one sees them (up to ${seen.boot.most.toFixed(0)} levels of difference, ${seen.boot.middle.toFixed(1)} around the nearest)`);
  check(seen.smooth.most < 10 && seen.smooth.middle < 0.2 * seen.boot.middle, `and next to nothing of the pieces of sand they are drawn on (${seen.smooth.most.toFixed(1)} at most, ${seen.smooth.middle.toFixed(1)} around the nearest; two pictures of the same: ${seen.noise.most.toFixed(1)})`);
  const { most } = await page.evaluate(pictures);
  check(most <= 16, `no shader reads more than sixteen pictures (${most})`);

  // ---- those of someone else
  const other = await page.evaluate(async () => {
    const X = window.__ARRAKIS__;
    const { company, desert, journey: J } = X;
    const { figure } = company.make();
    const kind = company.own.figure.kind;
    figure.dress(kind);
    desert.prints.clear();
    const { x, z } = J.walker.position;
    const go = (soft, from) => {
      for (let t = 0; t < 3; t += 1 / 30) figure.step(1 / 30, { at: [x + 6, z + from + 2 * t], speed: [0, 2], azimuth: Math.PI, pitch: 0, high: 0, kneels: false, soft }, desert.land);
      return window.trail(3);
    };
    const [plain, soft] = [go(false, 0), go(true, 6)];
    return { plain, soft };
  });
  check(other.plain.length === 3 && other.plain.every((s) => s.drag === 0) && other.soft.every((s) => s.drag > 0.05), `those of the others are there too, dragged when they go like the wind (${other.soft.map((s) => s.drag.toFixed(2)).join(', ')} m)`);

  // ---- stone keeps nothing, the sand of the court does
  const [court, hall, deck] = await page.evaluate(async () => {
    const X = window.__ARRAKIS__;
    const { site, desert, journey: J } = X;
    site.set(true, X.renderer, X.desert.shades);
    const walk = async (place, y) => {
      J.walker.place(place[0], place[1], y);
      await window.live(0.2);
      desert.prints.clear();
      const from = J.walker.steps;
      await window.live(1.6, { ahead: 1 });
      await window.live(1.6, { ahead: -1 });
      return { made: J.walker.steps - from, kept: desert.prints.count };
    };
    const up = site.deck.places[0];
    return [await walk(site.walk.world(0, 8)), await walk(site.walk.world(0, 100)), await walk([up.x, up.z], up.y + 1)];
  });
  check(court.made > 2 && court.kept > 1, `the sand of the court keeps them (${court.kept} of ${court.made})`);
  check(hall.made > 2 && hall.kept === 0 && deck.made > 2 && deck.kept === 0, `stone does not, nor the place where craft land (${hall.kept} of ${hall.made}, ${deck.kept} of ${deck.made})`);

  // ---- the wind closes them; no more than so many are kept
  const over = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const P = X.desert.prints;
    const { x, z } = X.journey.walker.position;
    const eye = X.journey.eye.clone();
    P.clear();
    for (let i = 0; i < 5000; i++) P.tread({ x: x + (i % 60) * 0.5, z: z + Math.floor((i % 3600) / 60) * 0.5, way: 0, left: i % 2 === 0, deep: 0.03, drag: 0 });
    P.draw(eye);
    const full = [P.count, P.drawn];
    P.step(500);
    P.fresh = true;
    P.draw(eye);
    return { full, later: P.drawn };
  });
  check(over.full[0] === 1600 && over.full[1] === 1600 && over.later === 0, `the oldest make room for the new ones (${over.full[0]} kept), and after a while the wind has closed them all`);
  await page.context().close();
}

async function wind() {
  const page = await solo('wind', 'en', 'Enter', { viewport: { width: 900, height: 620 } });
  /** so long, that way: the loudest one was, and how it went */
  const go = (seconds, wish) => page.evaluate(async ([seconds, wish]) => {
    const { journey: J } = window.__ARRAKIS__;
    const { walker, tremor } = J;
    const [heed, x, z] = [tremor.heed, walker.position.x, walker.position.z];
    let [loud, steps, at] = [0, walker.steps, 0];
    const waits = [];
    await window.live(seconds, wish, (t) => {
      if (t > 1) loud = Math.max(loud, tremor.noise);
      if (walker.steps === steps) return;
      waits.push(t - at);
      [steps, at] = [walker.steps, t];
    });
    const m = waits.slice(2).reduce((s, w, _, a) => s + w / a.length, 0);
    const uneven = Math.sqrt(waits.slice(2).reduce((s, w, _, a) => s + (w - m) ** 2 / a.length, 0)) / m;
    return { loud, heed: tremor.heed, was: heed, soft: J.soft, pace: Math.hypot(walker.position.x - x, walker.position.z - z) / seconds, uneven, low: J.eye.y - walker.position.y };
  }, [seconds, wish]);
  await page.evaluate(() => window.__ARRAKIS__.journey.walker.place(-1104, 1264));
  const walks = await go(9, { ahead: 1 });
  check(!walks.soft && walks.loud > 0.2 && walks.heed > walks.was + 0.03, `as one walks, the sand carries one’s steps (${walks.loud.toFixed(2)}) and what lives there grows sure (${walks.heed.toFixed(2)})`);
  // a real key
  await page.keyboard.press('KeyC');
  await page.evaluate(() => window.live(0.1, () => window.__ARRAKIS__.hands(1 / 30)));
  const soft = await go(9, { ahead: 1 });
  check(soft.soft && soft.loud < 0.06 && soft.heed < 0.02, `C, and nothing hears one any more (${soft.loud.toFixed(3)}); it forgets (${soft.heed.toFixed(2)})`);
  check(soft.pace > 0.9 && soft.pace < 0.75 * walks.pace && soft.uneven > 0.25 && walks.uneven < 0.15, `slower, ${soft.pace.toFixed(1)} m/s for ${walks.pace.toFixed(1)}, and no two steps alike (${soft.uneven.toFixed(2)} for ${walks.uneven.toFixed(2)})`);
  check(soft.low < walks.low - 0.08, `a little lower (${soft.low.toFixed(2)} m for ${walks.low.toFixed(2)})`);
  check(await told(page, 'Wind step · \\d km/h'), `one reads it: ${await says(page)}`);
  const trail = await page.evaluate(() => ({ trail: window.trail(6), said: !!window.__ARRAKIS__.company.tell(window.__ARRAKIS__.journey)?.q }));
  check(trail.trail.every((s) => s.drag > 0.05), `its trail is not that of someone who walks: each foot was dragged there (${trail.trail.map((s) => s.drag.toFixed(2)).join(', ')} m)`);
  check(trail.said, 'the others are told');
  const runs = await go(3, { ahead: 1, fast: true });
  check(!runs.soft && runs.loud > 0.2, 'whoever runs is heard again');

  // ---- ember, and nobody hears
  const takes = (wind) => page.evaluate(async (wind) => {
    const { journey: J } = window.__ARRAKIS__;
    const { gather, tremor, walker } = J;
    gather.held = 0;
    J.soft = false;
    walker.place(-1500 + (wind ? 9 : 0), -1900);
    await window.live(0.3);
    if (wind) await window.live(0.05, { land: true });
    await window.live(0.05, { act: true });
    await window.live(1.6);
    tremor.heed = 0.2;
    const digs = (t) => ({ fire: t % 1.9 < 0.9, turn: t % 1.9 < 0.3 ? 0 : t % 1.9 > 1.2 ? 0.05 * (Math.floor(t / 1.9) % 7 < 4 ? 1 : -1.3) : 0, tilt: t % 1.9 < 0.3 ? 0 : t % 1.9 < 0.9 ? -0.035 : 0.022 });
    let [loud, hand] = [0, 0];
    await window.live(13, digs, () => ([loud, hand] = [Math.max(loud, tremor.noise), Math.max(hand, gather.loud)]));
    const r = { mode: J.mode, soft: J.soft, held: gather.held, loud, hand, heed: tremor.heed };
    await window.live(0.05, { act: true });
    await window.live(1.5);
    return { ...r, after: J.mode, still: J.soft };
  }, wind);
  await page.evaluate(async () => {
    const { journey: J } = window.__ARRAKIS__;
    J.soft = false;
    J.report.softs = 0;
    J.walker.place(-1500, -1900);
    await window.live(0.3);
  });
  await page.evaluate(async () => {
    const { journey: J } = window.__ARRAKIS__;
    J.gather.times = 1; // the first time one is told something else
    await window.live(0.05, { act: true });
    await window.live(1.5);
    J.gather.taken = 1;
    await window.live(0.2);
  });
  check(await told(page, 'Wind step: the Maw hears nothing'), `on one’s knees in the ember, the second time, one is told of it: ${await says(page)}`);
  await page.evaluate(async () => {
    await window.live(0.05, { act: true });
    await window.live(1.5);
  });
  const [plain, quiet] = [await takes(false), await takes(true)];
  check(plain.mode === 'kneeling' && plain.held > 3 && plain.loud > 0.1, `a hand in the ember is heard (${plain.loud.toFixed(2)}): ${plain.held.toFixed(1)} g`);
  check(quiet.mode === 'kneeling' && quiet.soft && quiet.loud < 0.06 && quiet.heed < 0.02, `with the wind’s step it is not (${quiet.loud.toFixed(3)}), and it is forgotten meanwhile`);
  check(quiet.held > 0.25 * plain.held && quiet.held < 0.9 * plain.held, `one takes less in the same time: ${quiet.held.toFixed(1)} g`);
  check(quiet.after === 'walking' && quiet.still, 'one gets up, and goes on without a sound');
  const aboard = await page.evaluate(async () => {
    const { journey: J } = window.__ARRAKIS__;
    const { x, z } = J.flight.position;
    J.walker.place(x + 5, z + 5);
    J.soft = true;
    await window.live(0.2);
    await window.live(0.05, { act: true });
    await window.live(1);
    return { mode: J.mode, soft: J.soft };
  });
  check(aboard.mode !== 'walking' && !aboard.soft, 'aboard, there is no such thing');
  await page.context().close();
}

/** What lives under the sand has come, and listens. */
async function hunted() {
  const page = await solo('hunted', 'en', 'Enter', { viewport: { width: 640, height: 400 } });
  const met = (soft) => page.evaluate(async (soft) => {
    const { journey: J } = window.__ARRAKIS__;
    const { hunt, tremor, gather } = J;
    tremor.most = 1;
    J.soft = false;
    J.park?.();
    hunt.rest();
    J.walker.place(-1500, -1900);
    let t = 0;
    // (loud until the very moment it listens, and no longer: a whole second of steps is more than it bears)
    while (t < 200 && hunt.deed !== 'listens') {
      const s = hunt.deed === 'dives' ? 0.1 : 1;
      await window.live(s, { ahead: 1 });
      t += s;
    }
    const came = hunt.deed === 'listens';
    const caught = hunt.catches;
    if (soft) await window.live(0.05, { land: true });
    // a few steps, then down on one's heels, a hand in the sand
    const deeds = new Set();
    // (what is left of the last loud step dies away first: `rest`; then nothing may add to it)
    let rest = null;
    const noises = [];
    await window.live(2.5, { ahead: 1 }, (t) => {
      deeds.add(hunt.deed);
      if (Math.abs(t * 2 - Math.round(t * 2)) < 0.02) noises.push(+tremor.noise.toFixed(3));
      if (rest === null && t > 1) rest = hunt.told;
    });
    const heard = hunt.told - rest;
    if (soft) {
      J.walker.place(-1500, -1900);
      await window.live(0.05, { act: true }, () => deeds.add(hunt.deed));
      await window.live(9, (t) => ({ fire: t > 1 && t % 1.9 < 0.9, tilt: t % 1.9 < 0.9 ? -0.03 : 0.03 }), () => deeds.add(hunt.deed));
    }
    const r = { came, t, heard, rest, noises, deeds: [...deeds], caught: hunt.catches - caught, held: gather.held, away: hunt.away, mode: J.mode };
    if (J.mode === 'kneeling') await window.live(1.6, { act: true });
    return r;
  }, soft);
  const quiet = await met(true);
  check(quiet.came, `regular steps brought it (${quiet.t.toFixed(0)} s)`);
  check(!quiet.deeds.includes('takes') && quiet.caught === 0 && quiet.heard === 0, `it listens, and hears nothing of the wind’s step (${quiet.heard.toFixed(3)} more, after ${quiet.rest.toFixed(3)} of the last loud one; ${quiet.noises.join(', ')}): ${quiet.deeds.join(', ')}`);
  check(quiet.mode === 'kneeling' && quiet.held > 1, `while one takes ember in front of it: ${quiet.held.toFixed(1)} g`);
  const loud = await met(false);
  check(loud.came && loud.deeds.includes('takes'), `whoever walks as usual is taken: ${loud.deeds.join(', ')}`);
  await page.context().close();
}

async function thumb() {
  const page = await solo('thumb', 'fr', 'Entrer', { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const button = page.getByRole('button', { name: 'Pas du vent', exact: true });
  const beat = () => page.evaluate(() => window.live(0.2, () => window.__ARRAKIS__.hands(1 / 30)));
  await beat();
  check(await button.waitFor({ timeout: 8000 }).then(() => true, () => false), 'a button for the thumb');
  const lit = (yes) => until(page, (yes) => {
    window.__ARRAKIS__.onJourney(window.__ARRAKIS__.journey, 0.1);
    return [...document.querySelectorAll('.thumbs button')].some((b) => b.getAttribute('aria-label') === 'Pas du vent' && b.classList.contains('is-lit') === yes);
  }, yes, 5000);
  await button.tap();
  await beat();
  check((await page.evaluate(() => window.__ARRAKIS__.journey.soft)) && (await lit(true)), 'a tap, it is lit: one goes like the wind');
  const { most } = await page.evaluate(pictures);
  check(most <= 16, `no shader reads more than sixteen pictures (${most})`);
  const boxes = await page.evaluate(() => [...document.querySelectorAll('.thumbs button, .bubble, .halt, .say > *')].map((e) => ({ name: e.getAttribute('aria-label') ?? e.textContent, r: e.getBoundingClientRect() })).filter(({ r }) => r.width > 0).map(({ name, r }) => ({ name, x: r.x, y: r.y, w: r.width, h: r.height })));
  const over = boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1).map((b) => `${a.name} / ${b.name}`));
  check(over.length === 0 && boxes.every((b) => b.x >= 0 && b.y >= 0 && b.x + b.w <= 844 && b.y + b.h <= 390), `nothing lies on anything else${over.length ? `: ${over.join('; ')}` : ''}`);
  await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    X.run(1 / 60, {}, 1 / 60, 2);
    X.onJourney(X.journey, 0.1);
  });
  await page.screenshot({ path: join(out, 'steps_thumb.png') });
  await page.evaluate(async () => {
    window.__ARRAKIS__.journey.walker.place(-1500, -1900);
    await window.live(0.2);
    await window.live(0.05, { act: true });
    await window.live(1.5);
  });
  check((await lit(true)) && (await page.evaluate(() => window.__ARRAKIS__.journey.mode === 'kneeling')), 'down on one’s heels it is still there');
  await button.tap();
  await beat();
  check(!(await page.evaluate(() => window.__ARRAKIS__.journey.soft)) && (await lit(false)), 'another tap, and one is heard again');
  await page.context().close();
}

for (const [name, part] of Object.entries({ prints, wind, hunted, thumb })) {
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
