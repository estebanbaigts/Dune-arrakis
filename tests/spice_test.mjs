// The spice. Alone: down on one's heels, one's hand digs in the sand, comes out full, empties itself in the pouch; V, and one
// sees the grains and rakes them; one takes what is there, gets up; the pocket that bursts at
// the hour that everyone shares, its stain, its cloud, its sound; what one carries is safe once aboard. With a thumb; with
// less movement. Then two people in one desert, each in a browser of their own: one pocket for both, and what the one who
// is shot was carrying goes to the other.
//   npm run build && npx vite preview --port 4173 &   and   npm --prefix server run dev &
//   then   npm run test:spice [http://127.0.0.1:4173/] [mouse|thumb|calm|share]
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
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const until = (page, what, arg, timeout = 30000) => page.waitForFunction(what, arg, { timeout, polling: 100 }).then(() => true, () => false);

async function visitor(who, address, device, look = [0, 0]) {
  const context = await browser.newContext(device);
  await still(context);
  await context.addInitScript((look) => location.protocol !== 'about:' && localStorage.setItem('arrakis-look', JSON.stringify(look)), look);
  await context.addInitScript(() => {
    // a browser without a screen that holds the mouse sends itself its moves without end: here nobody holds it
    Element.prototype.requestPointerLock = undefined;
    // what is played, by how long it lasts
    window.__PLAYED__ = [];
    const { start } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...a) {
      if (this.buffer) window.__PLAYED__.push({ long: this.buffer.duration, loop: this.loop });
      return start.apply(this, a);
    };
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${who}: ${e}`));
  page.on('console', (m) => (m.type() === 'error' || /Not heard/.test(m.text())) && errors.push(`${who}: ${m.text().slice(0, 300)}`));
  await page.goto(address.includes('clock=') ? address : address.replace('?', '?clock=0&'));
  return page;
}

/** One is in the desert, everything has come, and the clock is in our hands: `window.live` lets time go by. */
async function ready(page) {
  const came = await page.waitForFunction(() => window.__ARRAKIS__.geyser, null, { timeout: PATIENCE }).then(() => true, () => false);
  await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    X.stop();
    J.hurry();
    J.tremor.most = 0.3; // what lives under the sand stays there
    let T = 480 * 20000 + 1; // a pocket is about to burst
    X.hour = () => T;
    window.hour = (h) => (T = h);
    /** so many seconds, for everything */
    window.live = (seconds, wish = {}, look) => {
      for (let t = 0; t < seconds - 1e-6; t += 0.05) {
        T += 0.05;
        X.run(0.05, typeof wish === 'function' ? wish(t) : wish, 0.05, 0);
        if (typeof wish !== 'function') wish = { ...wish, act: false, call: false };
        X.company.eye.copy(J.eye); // nothing is drawn: it is not told otherwise
        X.company.step(0.05);
        look?.(t);
      }
      X.onJourney(J, 0.1);
    };
    /** what a hand does that rakes: to and fro, quickly, and all over the picture little by little */
    /** what a hand does that digs: down, towards oneself, up; then a little farther */
    window.digs = (t) => ({ fire: t % 1.7 < 0.75, turn: t % 1.7 < 0.3 ? 0 : t % 1.7 > 0.95 ? 0.05 * (Math.floor(t / 1.7) % 7 < 4 ? 1 : -1.3) : 0, tilt: t % 1.7 < 0.3 ? 0 : t % 1.7 < 0.75 ? -0.035 : 0.022 });
    window.sweep = (t) => ({ turn: 0.14 * Math.sign(Math.sin(5 * t)), tilt: 0.018 * Math.sign(Math.sin(1.1 * t)) });
    /** so far from that place, looking at it, or a little to its left */
    window.stand = (x, z, away, aside = 0) => {
      J.walker.place(x + away, z);
      J.azimuth = Math.atan2(-away, 0) - aside;
      J.pitch = -0.3;
      window.live(0.1);
    };
    window.live(0.3);
  });
  return came;
}
const solo = async (who, lang, name, device) => {
  const page = await visitor(who, `${url}?lang=${lang}&clock=0#play`, device);
  const enter = page.getByRole('button', { name, exact: true }).first();
  await enter.waitFor({ timeout: PATIENCE });
  await until(page, () => window.__ARRAKIS__?.journey, null, PATIENCE);
  await page.evaluate(() => window.__ARRAKIS__.stop()); // what is not drawn leaves the processor to what comes
  await enter[device.hasTouch ? 'tap' : 'click']();
  check(await ready(page), 'the spice comes by itself, once one plays');
  return page;
};
const says = (page) => page.evaluate(() => [...document.querySelectorAll('.say > *')].map((e) => e.textContent).join(' | '));
/** The interface follows ten times per second, on the clock of the page. */
const told = (page, what, timeout = 8000) => until(page, (what) => {
  window.__ARRAKIS__.onJourney(window.__ARRAKIS__.journey, 0.1);
  return new RegExp(what).test([...document.querySelectorAll('.say > *, .flight > *')].map((e) => e.textContent).join(' | '));
}, what, timeout);
/** One picture, and what is written over it. */
async function photo(page, name) {
  await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    X.run(1 / 60, {}, 1 / 60, 2);
    X.onJourney(X.journey, 0.1);
  });
  await page.screenshot({ path: join(out, `${name}.png`) });
}
/** How much of one's own hand is in the picture, and with nothing of one's body before it, 0..1. */
const seen = (page) => page.evaluate(() => {
  const X = window.__ARRAKIS__;
  const { figure } = X.company.own;
  const { fremen } = figure;
  const [V, camera] = [X.journey.eye.constructor, X.camera];
  X.run(1e-4, {}, 1e-4, 2);
  const skin = [];
  figure.group.updateMatrixWorld(true);
  figure.group.traverse((m) => {
    if (!m.isSkinnedMesh) return;
    for (let o = m; o; o = o.parent) if (!o.visible) return;
    const { index, attributes: { position, skinIndex, skinWeight } } = m.geometry;
    const { uHeight: { value: up }, uNeck: { value: neck }, uHead: { value: head } } = m.material.uniforms;
    // one's own head is not drawn, nor what is higher than one's neck
    const drawn = (i) => position.getY(i) * up.x + up.y <= neck && [0, 1, 2, 3].reduce((w, k) => w + (skinIndex.getComponent(i, k) === head ? skinWeight.getComponent(i, k) : 0), 0) <= 0.4;
    const kept = Array.from({ length: position.count }, (_, i) => drawn(i));
    const at = Array.from({ length: position.count }, (_, i) => m.getVertexPosition(i, new V()).applyMatrix4(m.matrixWorld));
    skin.push({ at, index: Array.from({ length: index.count / 3 }, (_, t) => [0, 1, 2].map((k) => index.getX(3 * t + k))).filter((t) => t.some((i) => kept[i])).flat() });
  });
  const eye = new V().setFromMatrixPosition(camera.matrixWorld);
  const wrist = fremen.hand(0, new V()).applyMatrix4(figure.group.matrixWorld);
  const [b, c, d, n, o, w] = Array.from({ length: 6 }, () => new V());
  // from the eye to every piece of the hand: what is nearer than the hand itself hides it
  const covered = (to) => {
    const far = d.subVectors(to, eye).length() - 0.2;
    d.normalize();
    for (const { at, index } of skin) for (let i = 0; i < index.length; i += 3) {
      const a = at[index[i]];
      const det = b.subVectors(at[index[i + 1]], a).dot(n.crossVectors(d, c.subVectors(at[index[i + 2]], a)));
      if (Math.abs(det) < 1e-12) continue;
      const u = o.subVectors(eye, a).dot(n) / det;
      if (u < 0 || u > 1) continue;
      const v = d.dot(w.crossVectors(o, b)) / det;
      if (v < 0 || u + v > 1) continue;
      const t = c.dot(w) / det;
      if (t > 0.05 && t < far) return true;
    }
    return false;
  };
  const hand = skin.flatMap(({ at }) => at.filter((p) => p.distanceTo(wrist) < 0.12)).filter((_, i) => i % 12 === 0);
  return hand.filter((p) => { const s = p.clone().project(camera); return Math.max(Math.abs(s.x), Math.abs(s.y)) < 1 && !covered(p); }).length / hand.length;
});
const state = (page) => page.evaluate(() => {
  const { journey: J, pocket: P, geyser } = window.__ARRAKIS__;
  const { gather: g, report: r } = J;
  return { mode: J.mode, grip: g.grip, low: J.eye.y - J.walker.position.y, held: g.held, stored: g.stored, taken: g.taken, spent: g.spent, share: g.share, near: g.near, loud: g.loud, noise: J.tremor.noise, rich: r.rich, pocket: r.pocket, left: P.left, open: P.open, age: P.age, wide: P.stain.z, alive: geyser.storm.alive };
});

/** Alone, with a mouse and keys. */
async function mouse() {
  const page = await solo('mouse', 'en', 'Enter', { viewport: { width: 900, height: 620 } });
  // ---- where the harvester digs
  await page.mouse.move(450, 320);
  await page.evaluate(() => window.stand(-1500, -1900, 0));
  const found = await state(page);
  check(found.rich > 0.5 && (await told(page, 'Take some of the ember')), `on the plain of the harvester there is spice at one’s feet: ${await says(page)}`);
  await page.evaluate(() => window.live(0.05, { act: true }));
  await page.evaluate(() => window.live(2.4));
  const down = await state(page);
  check(down.mode === 'kneeling' && down.grip === 'digs' && !down.near && down.low > 0.8 && down.low < 1.2, `E, and one is down on one’s heels, the desert still there (${down.low.toFixed(2)} m)`);
  check((await told(page, 'Hold the button')) && (await told(page, 'Get up')), `one is told how: ${await says(page)}`);
  // ---- the hand in the sand: a real mouse and its button, one handful
  const digs = (n) => page.evaluate((n) => window.live(n, () => window.__ARRAKIS__.hands(0.05)), n);
  const hand = () => page.evaluate(() => {
    const { scoop, pit, held, way, middle, feet } = window.__ARRAKIS__.journey.gather;
    const own = window.__ARRAKIS__.company.own;
    const m = own.figure.palm(own.handful.group.matrix.clone());
    return { deed: scoop.deed, full: scoop.full, cup: scoop.cup, held, deep: Math.min(...pit.high), up: Math.max(...pit.high), body: own.on && own.figure.group.visible, heap: own.handful.group.children[0].visible, high: m.elements[13] - feet.y, ground: pit.mesh.visible, at: scoop.at.toArray(), way, far: Math.hypot(m.elements[12] - middle.x, m.elements[14] - middle.z) };
  });
  const [rests] = [await hand()];
  check(rests.deed === 'hovers' && rests.high > 0 && rests.high < 0.35, `one sees one’s own hand over the sand (${rests.high.toFixed(2)} m)`);
  const clear = [await seen(page)];
  await page.mouse.move(500, 300);
  await digs(0.2);
  const moved = await hand();
  check(Math.hypot(moved.at[0] - rests.at[0], moved.at[1] - rests.at[1]) > 0.01, 'it goes with the mouse');
  await page.mouse.down();
  await digs(0.45);
  for (let i = 0; i < 8; i++) (await page.mouse.move(500, 300 + 14 * i), await digs(0.05));
  const dug = await hand();
  check(dug.deed === 'digs' && dug.deep < -0.015 && dug.up > 0.002 && dug.ground && dug.full > 0.5 && dug.held === 0, `held, it digs: ${(-1000 * dug.deep).toFixed(0)} mm deep, the sand heaps up ${(1000 * dug.up).toFixed(0)} mm beside it`);
  clear.push(await seen(page));
  await page.mouse.up();
  await digs(0.35);
  const up_ = await hand();
  clear.push(await seen(page));
  check(clear.every((c) => c > 0.8), `one’s body never comes before it: over the sand, in it and full, ${clear.map((c) => `${(100 * c).toFixed(0)} %`).join(', ')} of it in sight`);
  check(up_.deed === 'lifts' && up_.heap && up_.high > dug.high + 0.08 && up_.held === 0, `let go, it comes up full (${up_.cup.toFixed(1)} g in it)`);
  await photo(page, 'spice_hand');
  check((await hand()).body, 'and it is one’s own body that is drawn there');
  await digs(1.4);
  const got = await hand();
  check(got.deed === 'hovers' && got.held > 0.8 * up_.cup && got.held > 1.5 && got.full === 0 && !got.heap, `and into the pouch: ${got.held.toFixed(1)} g`);
  check(got.deep < -0.012, 'where it was the sand stays open');
  // ---- V: closer and closer, until one sees its grains
  await page.evaluate(() => window.live(0.05, { near: true }));
  await page.evaluate(() => window.live(2.4));
  const close = await state(page);
  check(close.mode === 'kneeling' && close.near && close.share === 1, 'V, and its grains are before one’s eyes');
  check((await told(page, 'Rake the sand')) && (await told(page, 'Get up')), `one is told how: ${await says(page)}`);
  await photo(page, 'spice_grains');
  // a real mouse first
  for (let i = 0; i < 14; i++) {
    await page.mouse.move(450 + 130 * Math.sin(1.3 * i), 330 + 5 * i);
    await page.evaluate(() => window.live(0.1, () => window.__ARRAKIS__.hands(0.05)));
  }
  const real = await state(page);
  check(real.taken > 0.5, `the mouse moves the hand (${real.taken.toFixed(1)} g)`);
  const raked = await page.evaluate(() => {
    const { gather, tremor } = window.__ARRAKIS__.journey;
    const by = [];
    let [t, loud, noise] = [0, 0, 0];
    // to and fro, a little farther each time
    for (; t < 40 && !gather.spent; t += 1) {
      window.live(1, (u) => window.sweep(t + u), () => ([loud, noise] = [Math.max(loud, gather.loud), Math.max(noise, tremor.noise)]));
      by.push(gather.taken);
    }
    return { by, t, loud, noise, spent: gather.spent, held: gather.held };
  });
  check(raked.held > 3 + got.held && raked.by.every((x, i) => !i || x >= raked.by[i - 1]), `the hand to and fro, one takes it: ${raked.by.slice(0, 12).map((x) => x.toFixed(1)).join(', ')} g`);
  check(raked.spent && raked.t >= 3 && raked.t <= 25, `after ${raked.t} s nothing is left there`);
  check(raked.loud > 0.3 && raked.noise > 0.08, `it is heard under the sand (${raked.noise.toFixed(2)})`);
  check(await told(page, 'Nothing is left here'), `one is told: ${await says(page)}`);
  check(await told(page, 'g of ember'), 'and sees how much one carries');
  const played = await page.evaluate(async () => {
    const heard = () => window.__PLAYED__.some((p) => p.loop && Math.abs(p.long - 5.4) < 0.2);
    for (let i = 0; i < 40 && !heard(); i++) await new Promise((r) => (window.live(0.05), setTimeout(r, 100)));
    return { heard: heard(), all: window.__PLAYED__.map((p) => +p.long.toFixed(1)) };
  });
  check(played.heard, `one hears the hand in the sand (${played.all.slice(-6)})`);
  await page.evaluate(() => window.live(0.05, { near: true }));
  await page.evaluate(() => window.live(2));
  const back = await state(page);
  check(back.mode === 'kneeling' && back.grip === 'digs' && back.share === 0, 'V again, and there is one’s hand');
  // what was under the lens is a hand wide: there is more around it
  const emptied = await page.evaluate(() => {
    const { gather } = window.__ARRAKIS__.journey;
    const was = gather.held;
    let t = 0;
    for (; t < 60 && !gather.spent; t += 1.7) window.live(1.7, (u) => window.digs(t + u));
    window.live(1.5);
    return { got: gather.held - was, t, spent: gather.spent };
  });
  check(emptied.got > 8 && emptied.spent && emptied.t > 6 && emptied.t < 50, `handful after handful, ${emptied.got.toFixed(0)} g more in ${emptied.t.toFixed(0)} s, then there is none`);
  check(await told(page, 'Nothing is left here'), 'and one is told');
  await page.evaluate(() => window.live(0.05, { act: true }));
  await page.evaluate(() => window.live(1.6));
  const up = await state(page);
  check(up.mode === 'walking' && up.share === 0 && up.rich === 0, 'E again, and one stands; nothing is left at one’s feet');
  await page.evaluate(() => window.live(1.5, { ahead: 1 }));
  check((await state(page)).rich > 0.5, 'a few steps farther there is');

  // ---- a pocket
  await page.evaluate(() => (window.hour(480 * 20000 + 1), window.live(0.1)));
  const before = await state(page);
  const spot = await page.evaluate(() => window.__ARRAKIS__.pocket.at.toArray());
  check(!before.open && before.pocket === 0, 'nobody knows where the next pocket is');
  const burst = await page.evaluate(([x, , z]) => {
    const X = window.__ARRAKIS__;
    window.stand(x, z, 140);
    window.hour(480 * 20000 + 13.5);
    window.live(0.2);
    let most = 0;
    window.live(4, {}, () => (most = Math.max(most, X.geyser.storm.alive)));
    return { most, high: Math.max(...X.geyser.storm.order.filter((p) => p.age > 0).map((p) => p.y - X.desert.land.height(p.x, p.z))) };
  }, spot);
  const open = await state(page);
  check(open.open && open.age > 3 && open.wide > 8, `at its hour the sand bursts, and stains (${open.wide.toFixed(0)} m)`);
  check(burst.most > 60 && burst.high > 25, `a cloud goes up (${burst.most} pieces, ${burst.high.toFixed(0)} m)`);
  check(await told(page, 'Ember bursts out of the sand, 1[0-9]0 m'), `one is told where: ${await says(page)}`);
  await photo(page, 'spice_pocket');
  const sounded = await page.evaluate(async () => {
    const { pocket } = window.__ARRAKIS__;
    const heard = () => window.__PLAYED__.some((p) => !p.loop && Math.abs(p.long - 9) < 0.15);
    // its sound comes as it is about to burst: in seconds of the real world this time
    window.hour(480 * 20001 + 8);
    window.live(0.05);
    window.stand(pocket.at.x, pocket.at.z, 140);
    for (let i = 0; i < 130 && !heard(); i++) await new Promise((r) => (window.live(0.05), setTimeout(r, 50)));
    for (let i = 0; i < 30 && !heard(); i++) await new Promise((r) => (window.live(0.05), setTimeout(r, 50)));
    return heard();
  });
  check(sounded, 'and hears it');
  const other = await page.evaluate(() => window.__ARRAKIS__.pocket.at.toArray());
  check(Math.hypot(other[0] - spot[0], other[2] - spot[2]) > 400, 'the next one bursts somewhere else');
  const thread = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    window.live(45);
    return X.geyser.storm.alive;
  });
  check(thread > 15, `a thread of dust shows it for as long as it lasts (${thread} pieces)`);
  // ---- one takes from it
  const took = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const { pocket: P, journey: J } = X;
    window.stand(P.at.x, P.at.z, 3);
    const had = P.left;
    window.live(0.05, { act: true });
    window.live(2.4);
    const was = J.gather.held;
    window.live(3.4 + 1.5, (u) => (u < 3.4 ? window.digs(u) : {}));
    return { mode: J.mode, got: J.gather.held - was, gone: had - P.left };
  });
  check(took.mode === 'kneeling' && took.got > 3 && Math.abs(took.got - took.gone) < 0.01, `what one takes is no longer there (${took.got.toFixed(1)} g)`);
  check(await told(page, '\\d+ g left here, for everyone'), `one is told what is left: ${await says(page)}`);
  const last = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const { pocket: P, journey: J } = X;
    P.mine += P.left - 0.5;
    window.live(5.1 + 1.5, (u) => (u < 5.1 ? window.digs(u) : {}));
    return { left: P.left, spent: J.gather.spent, stain: P.stain.w, pocket: J.report.pocket };
  });
  check(last.left < 0.01 && last.spent && last.stain < 0.05 && last.pocket === 0, 'once it is empty nobody takes anything more, and its stain is gone');
  const late = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const at = (h) => (window.hour(480 * 20002 + h), window.live(0.1), [X.pocket.open, +X.pocket.stain.w.toFixed(2), Math.round(X.pocket.left)]);
    return [at(10), at(60), at(455), at(470)];
  });
  check(JSON.stringify(late) === JSON.stringify([[false, 0, 0], [true, 1, 600], [true, late[2][1], 600], [false, 0, 0]]) && late[2][1] < 0.9, `the wind takes back what nobody took (${late.map((l) => l.join('/')).join(', ')})`);

  // ---- aboard, it is safe
  await page.evaluate(() => {
    const J = window.__ARRAKIS__.journey;
    window.live(0.05, { act: true });
    window.live(1.6);
    const { x, z } = J.flight.position;
    J.walker.place(x - 9, z + 6);
    window.live(0.2);
    window.live(0.05, { act: true });
  });
  const safe = await state(page);
  check(safe.held === 0 && safe.stored > 6 && (await told(page, 'g of ember aboard. Only the Maw')), `aboard, what one carried is safe (${safe.stored.toFixed(1)} g): ${await says(page)}`);
  check(await told(page, '\\d+ g aboard'), 'and one sees how much there is');
  const shot = await page.evaluate(() => {
    const J = window.__ARRAKIS__.journey;
    window.live(14);
    window.live(0.05, { act: true });
    window.live(6);
    J.gather.held = 12;
    J.harm.fall();
    window.live(8); // one sees oneself fall, wakes up and gets up
    return { held: J.gather.held, stored: J.gather.stored, mode: J.mode };
  });
  check(shot.mode === 'walking' && shot.held === 0 && shot.stored > 6, 'whoever is shot on foot loses what they carried, not what is aboard');
  // ---- the Gouffre takes someone: on foot far from their craft, then at the controls
  const eaten = await page.evaluate(() => {
    const J = window.__ARRAKIS__.journey;
    const { x, z } = J.flight.position;
    const take = () => {
      J.hunt.seize(J.prey);
      let seen = false; // it first has to come out
      for (let t = 0; (!seen || J.hunt.takes) && t < 40; t += 0.5, seen ||= J.hunt.takes) window.live(0.5);
      window.live(0.5);
      return { held: J.gather.held, stored: J.gather.stored, mode: J.mode, told: J.report.eaten };
    };
    J.walker.place(x - 300, z + 60);
    window.live(0.2);
    Object.assign(J.gather, { held: 12, stored: 40 });
    const far = take();
    J.walker.place(J.flight.position.x - 9, J.flight.position.z + 6);
    window.live(0.2);
    J.gather.held = 5;
    window.live(0.05, { act: true });
    window.live(14);
    const { mode, gather } = J;
    return { far, mode, aboard: gather.stored, near: take() };
  });
  check(eaten.far.mode === 'walking' && eaten.far.held === 0 && eaten.far.stored === 40 && eaten.far.told === 12, 'taken by the Gouffre far from their craft: what they carried is lost, not what is aboard');
  check(eaten.mode === 'ready' && eaten.aboard === 45 && eaten.near.mode === 'walking' && eaten.near.stored === 0 && eaten.near.held === 0, 'taken with their craft: all there was in it is lost');
  check(await told(page, 'The Maw swallowed your 45 g'), `and one is told so: ${await says(page)}`);
  const read = await page.evaluate(pictures);
  check(read.most <= 16, `no shader reads more than the 16 pictures an Apple chip allows (at most ${read.most}, ${read.programs} shaders)`);
  await page.context().close();
}

/** Alone, with one finger. */
async function thumb() {
  const page = await solo('thumb', 'fr', 'Entrer', { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await page.evaluate(() => window.stand(-1500, -1900, 0));
  check(await told(page, 'Prendre de la braise'), `the words are the button: ${await says(page)}`);
  await page.getByRole('button', { name: 'Prendre de la braise' }).tap();
  // from now on the real hands
  const real = (seconds) => page.evaluate((s) => {
    const X = window.__ARRAKIS__;
    window.live(s, () => X.hands(0.05));
  }, seconds);
  await real(2.6);
  check((await state(page)).mode === 'kneeling', 'a tap on them, and one kneels');
  check(await told(page, 'Glissez le doigt'), `one is told how: ${await says(page)}`);
  const clear = await seen(page);
  check(clear > 0.8, `one’s hand is in sight there too: ${(100 * clear).toFixed(0)} % of it`);
  await photo(page, 'spice_thumb');
  const over = await page.evaluate(() => {
    const all = [...document.querySelectorAll('.say > *, .thumbs button, .vigour')].map((e) => [e.getAttribute('aria-label') ?? e.textContent, e.getBoundingClientRect()]);
    return all.flatMap(([a, r], i) => all.slice(i + 1).filter(([, q]) => r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top).map(([b]) => `${a} / ${b}`));
  });
  check(!over.length, `nothing lies on anything else (${over.join('; ') || 'all has its place'})`);
  await page.getByRole('button', { name: 'Voir les grains' }).tap();
  await real(1.2);
  check(await page.evaluate(() => window.__ARRAKIS__.journey.report.closer), 'a button shows the grains');
  await page.getByRole('button', { name: 'Revenir à la main' }).tap();
  await real(1.2);
  check(!(await page.evaluate(() => window.__ARRAKIS__.journey.report.closer)), 'and the hand again');
  const hand = await page.context().newCDPSession(page);
  const touch = (type, x, y) => hand.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  await touch('touchStart', 110, 420);
  for (let row = 0; row < 7; row++)
    for (let i = 0; i <= 6; i++) {
      const x = row % 2 ? 290 - 30 * i : 110 + 30 * i;
      await touch('touchMove', x, 330 + 28 * row);
      await real(0.1);
    }
  await touch('touchEnd');
  await real(1.5); // the hand comes up, and empties itself
  const got = await state(page);
  check(got.taken > 2, `a finger that slides digs in the sand (${got.taken.toFixed(1)} g)`);
  await real(1);
  check(Math.abs((await state(page)).taken - got.taken) < 0.2, 'lifted, nothing more');
  check((await told(page, 'Se relever')) && (await page.getByRole('button', { name: 'Se relever' }).count()) === 1, 'one is told how to get up');
  await page.getByRole('button', { name: 'Se relever' }).tap();
  await real(1.7);
  check((await state(page)).mode === 'walking', 'and does');
  await page.context().close();
}

/** For those who asked their machine to move less. */
async function calm() {
  const page = await solo('calm', 'en', 'Enter', { viewport: { width: 700, height: 460 }, reducedMotion: 'reduce' });
  const eye = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    window.stand(-1500, -1900, 0);
    const high = J.eye.y;
    window.live(0.05, { act: true });
    const low = J.eye.y;
    let moved = 0;
    window.live(1.2, {}, () => (moved = Math.max(moved, Math.abs(J.eye.y - low))));
    window.live(0.05, { near: true });
    let least = Infinity;
    window.live(2.4, {}, () => (least = Math.min(least, J.eye.y)));
    const c = X.camera.clone();
    J.gather.pose(c);
    const [a, b] = [c.position.clone(), (window.live(1), J.gather.pose(c), c.position.clone())];
    return { down: high - low, moved, bends: low - least, moves: a.distanceTo(b), mode: J.mode, near: J.gather.near };
  });
  check(eye.down > 0.5 && eye.moved < 0.02, `less movement: at once down on one’s heels (${eye.down.toFixed(2)} m), and the eye stays there (${eye.moved.toFixed(3)} m)`);
  check(eye.mode === 'kneeling' && eye.near && eye.bends < 0.12 && eye.moves < 1e-4, `and closer, one picture fades into the other, the eye does not travel (${eye.bends.toFixed(2)} m, ${eye.moves.toFixed(4)} m)`);
  const shakes = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    window.live(0.05, { act: true });
    window.live(3);
    window.hour(480 * 20000 + 13.5);
    window.live(0.1);
    window.stand(X.pocket.at.x, X.pocket.at.z, 60);
    let most = 0;
    window.live(3, {}, () => (most = Math.max(most, X.journey.quake)));
    return most;
  });
  check(shakes === 0, 'nor does it shake as a pocket bursts');
  await page.context().close();
}

/** Two people, one pocket. */
async function share() {
  const small = { viewport: { width: 640, height: 400 } };
  const enter = async (page, name) => {
    const open = page.getByRole('button', { name: 'Play with friends' });
    await open.waitFor({ timeout: PATIENCE });
    await until(page, () => !document.querySelector('.ways button:disabled') && window.__ARRAKIS__?.journey, null, PATIENCE);
    await open.click();
    await page.getByLabel('Your name').fill(name);
    const link = page.getByLabel('Link to this desert');
    const address = (await link.count()) ? await link.inputValue() : null;
    await page.getByRole('button', { name: 'Enter together' }).click();
    await until(page, () => window.__ARRAKIS__.playing, null, PATIENCE);
    return address;
  };
  /** time goes by there as it really does, for whatever is said between them */
  const lives = (page) => page.evaluate(() => {
    let last = performance.now();
    window.wish = () => ({});
    window.beat = setInterval(() => {
      const now = performance.now();
      const left = Math.min((now - last) / 1000, 0.6);
      last = now;
      if (left > 0.004) window.live(left, (t) => window.wish(t));
    }, 60);
  });
  const a = await visitor('Nour', `${url}?lang=en&clock=0&rooms#play`, small, [0, 3]);
  const link = await enter(a, 'Nour');
  check(await ready(a), 'the spice comes to the first one');
  await lives(a);
  const b = await visitor('Ilan', link.replace('?', '?lang=en&'), small, [1, 7]);
  await enter(b, 'Ilan');
  check(await ready(b), 'and to the second');
  await lives(b);
  const met = () => [...window.__ARRAKIS__.company.guests.values()].some((g) => g.shown);
  check((await until(a, met)) && (await until(b, met)), 'two people are in one desert');
  const both = (what, arg) => Promise.all([a.evaluate(what, arg), b.evaluate(what, arg)]);
  const at = await both(() => {
    window.hour(480 * 20000 + 60);
    const { pocket } = window.__ARRAKIS__;
    window.live(0.1);
    return pocket.at.toArray().map(Math.round).join();
  });
  check(at[0] === at[1], `the same pocket, in the same place (${at[0]})`);
  // ---- both kneel there, a few steps from each other
  await a.evaluate(() => window.stand(window.__ARRAKIS__.pocket.at.x, window.__ARRAKIS__.pocket.at.z, 3));
  await b.evaluate(() => window.stand(window.__ARRAKIS__.pocket.at.x, window.__ARRAKIS__.pocket.at.z, -4));
  await both(() => {
    window.live(0.05, { act: true });
    window.live(2.4);
    let t = 0;
    window.wish = () => window.digs((t += 0.05));
  });
  const seen = await until(a, () => [...window.__ARRAKIS__.company.guests.values()][0].doing === 'gathers', null, 8000);
  check(seen && (await a.evaluate(() => window.__ARRAKIS__.roll()[1].doing)) === 'gathers', 'each sees the other gather');
  const sifted = await until(a, () => {
    const { sifts } = window.__ARRAKIS__.company;
    return sifts.heap.visible && sifts.spill.visible;
  }, null, 20000);
  check(sifted, 'ember in their open hand, and grains of it that run through their fingers');
  await until(a, () => window.__ARRAKIS__.journey.gather.taken > 8, null, 25000);
  await both(() => (window.wish = () => ({})));
  await a.waitForTimeout(1600);
  const [one, two] = [await a.evaluate(() => [window.__ARRAKIS__.pocket.mine, window.__ARRAKIS__.pocket.left]), await b.evaluate(() => [window.__ARRAKIS__.pocket.mine, window.__ARRAKIS__.pocket.left])];
  check(one[0] > 1 && two[0] > 1 && Math.abs(one[1] - two[1]) < 0.5 && Math.abs(600 - one[0] - two[0] - one[1]) < 0.5, `they share it: ${one[0].toFixed(0)} g and ${two[0].toFixed(0)} g, ${one[1].toFixed(0)} g left for both`);
  // ---- the list says who has what
  await a.keyboard.down('Tab');
  const listed = await until(a, () => /g of ember, \d+ g in hand/.test(document.querySelector('.roll')?.textContent ?? ''), null, 5000);
  check(listed, `the list says who has what: ${await a.evaluate(() => [...document.querySelectorAll('.roll-spice')].map((e) => e.textContent).join(' | '))}`);
  await a.keyboard.up('Tab');
  // ---- a picture of the other one, down on their heels
  await a.evaluate(() => {
    clearInterval(window.beat);
    const X = window.__ARRAKIS__;
    const { journey: J, desert } = X;
    window.live(0.05, { act: true });
    window.live(1.6);
    const { x, z } = [...X.company.guests.values()][0].figure.group.position;
    J.walker.place(x + 2.6, z + 1.6);
    J.azimuth = Math.atan2(-2.6, 1.6);
    J.pitch = Math.atan2(desert.land.height(x, z) + 0.5 - J.eye.y, 3.05);
    X.run(0.1, {}, 0.05, 3);
  });
  await a.screenshot({ path: join(out, 'spice_share.png') });
  // ---- one is shot by the other: what they carried changes hands
  await lives(a);
  const carried = await b.evaluate(() => window.__ARRAKIS__.journey.gather.held);
  await b.evaluate(() => {
    const { journey: J, company } = window.__ARRAKIS__;
    J.harm.safe = 0;
    J.hit(0, 3, [...company.guests.keys()][0]);
  });
  const won = await until(a, (g) => Math.abs(window.__ARRAKIS__.journey.gather.stored - g) < 0.2, carried, 8000);
  check(won && (await b.evaluate(() => window.__ARRAKIS__.journey.gather.held)) === 0, `whoever is shot loses what they carried, ${carried.toFixed(1)} g, to the one who did it`);
  check(await until(a, () => /You shot down Ilan: \d+ g of ember for you/.test(document.querySelector('.news')?.textContent ?? ''), null, 6000), 'who is told');
  await Promise.all([a.context().close(), b.context().close()]);
}

for (const [name, part] of Object.entries({ mouse, thumb, calm, share })) {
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
