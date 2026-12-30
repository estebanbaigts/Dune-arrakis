// The two ships of Blender, the Ray and the Anvil. The Anvil stands in the desert with two rays on its deck; one walks up its
// gangway, takes its lift, gets into a ray, takes off, flies, shoots, strikes, lands on the sand or on the deck, even while it
// flies; one takes the helm of the Anvil, it shuts its gate, rises, sails, shoots, comes down. Whoever stands on it goes with it.
// Nothing below hears one there. A ray that had enough falls. Each recording of Blender is heard at its moment. With a thumb.
// Then two people, each in a browser of their own: they see the same ships, one goes along on what the other flies.
//   npm run build && npx vite preview --port 4173 &   then   npm run test:ships [http://127.0.0.1:4173/] [walk|ray|anvil|ends|sound|phone|two]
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

const until = (page, what, arg, timeout = PATIENCE) => page.waitForFunction(what, arg, { timeout, polling: 100 }).then(() => true, () => false);

const COMPUTER = { viewport: { width: 900, height: 600 } };
const PHONE = { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true };

/** In the open desert, both ships there, nothing drawn unless one asks. */
async function visit(device, lang = 'fr', enter = 'Entrer') {
  const context = await browser.newContext(device);
  await still(context);
  await context.addInitScript(() => {
    // what is played
    window.PLAYED = [];
    window.NOW = 0;
    const { start } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (when = 0, from = 0, long) {
      window.PLAYED.push({ buffer: this.buffer, loop: this.loop, from, at: window.NOW, source: this });
      return long === undefined ? start.call(this, when, from) : start.call(this, when, from, long);
    };
    // where it goes from there
    const { connect } = AudioNode.prototype;
    AudioNode.prototype.connect = function (to, ...a) {
      this.leads ??= to;
      return connect.call(this, to, ...a);
    };
    // and what it is called
    window.READ = new Set();
    const { set } = Map.prototype;
    Map.prototype.set = function (k, v) {
      if (typeof k === 'string' && v instanceof AudioBuffer) (window.READ.add(k), (v.NAME = k));
      return set.call(this, k, v);
    };
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => (m.type() === 'error' || /Not heard/.test(m.text())) && errors.push(m.text().slice(0, 300)));
  await page.goto(`${url}?lang=${lang}&clock=0#play`);
  const button = page.getByRole('button', { name: enter, exact: true }).first();
  await button.waitFor({ timeout: PATIENCE });
  await page.waitForFunction(() => window.__ARRAKIS__?.journey, null, { timeout: PATIENCE });
  await page.evaluate(() => window.__ARRAKIS__.stop()); // what is not drawn leaves the processor to what comes
  await button[device.isMobile ? 'tap' : 'click']();
  check(await until(page, () => window.__ARRAKIS__.fleet), 'the ships come by themselves, once one plays');
  await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    X.stop();
    J.hurry();
    if (!J.fleet) J.command(X.fleet);
    J.tremor.most = 0.3; // what lives under the sand stays there
    window.F = X.fleet;
    window.J = J;
    /** so many seconds, for everything; `look`: at each step */
    window.live = (seconds, wish = {}, look) => {
      for (let t = 0; t < seconds - 1e-6; t += 1 / 30) {
        X.run(1 / 30, wish, 1 / 30, 0);
        window.NOW += 1 / 30;
        look?.(t);
        wish = { ...wish, act: false, land: false, swap: false };
      }
      X.onJourney(J, 0.1);
    };
    /** there on the Enclume, on its own axes; which way one looks from its own */
    window.stand = (x, y, z, looks = 0) => {
      const p = F.haul.anvil.out(J.eye.clone().set(x, y, z));
      J.walker.place(p.x, p.z, p.y + 0.4);
      J.azimuth = F.haul.heading + looks;
      live(0.3);
    };
    window.within = () => F.haul.anvil.in(J.walker.position.clone()).toArray();
    /** in that ray, or at the helm of the Enclume, all of them where they wait */
    window.takes = async (what) => {
      if (F.at) J.alight();
      F.home();
      J.harm.rest();
      J.go('walking');
      if (what === 'anvil') stand(1.5, F.haul.anvil.told.deck.high, -5);
      else (F.beside(F.skimmers[0], J.v), J.walker.place(J.v.x, J.v.z, J.v.y), live(0.3));
      const says = await told();
      live(1 / 30, { act: true });
      live(1);
      return says;
    };
    window.wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
    window.told = async () => (X.onJourney(J, 0.1), await window.wait(0.2), document.querySelector('.cockpit')?.innerText ?? '');
    window.live(0.5);
  });
  return page;
}

/** One walks up to it, into it, onto its deck. */
async function walk() {
  const page = await visit(COMPUTER);
  const it = await page.evaluate(async () => {
    const { haul, skimmers } = F;
    const f = J.flight.position;
    const r = { far: Math.hypot(haul.at.x - f.x, haul.at.z - f.z), room: Infinity, on: haul.over, state: haul.state, open: haul.down, rays: skimmers.map((s) => s.on !== null && haul.holds(s.at)) };
    J.walker.place(haul.at.x + 105 * Math.sin(haul.turn), haul.at.z + 105 * Math.cos(haul.turn));
    J.azimuth = haul.heading + Math.PI;
    live(0.4);
    // ---- up its gangway, on foot, from the sand
    let [seen, high] = [new Set(), 0];
    let t = 0;
    for (; t < 60 && !seen.has('hold'); t += 0.5) live(0.5, { ahead: 1, fast: true }, () => { seen.add(haul.holds(J.walker.position)); high = J.walker.position.y; });
    live(12, { ahead: 1 });
    Object.assign(r, { t, seen: [...seen], hold: within(), covers: J.prey.high, says: await told(), boards: J.report.boards });
    // ---- not through its walls
    stand(0, haul.anvil.told.deck.high * 0.24, -1, Math.PI / 2);
    const side = [];
    for (const a of [0.5, 1, 1.5]) { J.azimuth = haul.heading + a * Math.PI; live(3, { ahead: 1 }); side.push(within()); }
    r.side = side;
    // ---- its lift
    stand(0, 8.6, -2.4);
    live(1 / 30, { act: true });
    live(2.4);
    Object.assign(r, { up: haul.holds(J.walker.position), deck: within()[1] });
    // ---- round its deck: the rail holds one
    r.edge = 0;
    for (let k = 0; k < 8; k++) { stand(0, haul.anvil.told.deck.high, 0, (k * Math.PI) / 4); live(6, { ahead: 1, fast: true }, () => { const [x, y, z] = within(); r.edge = Math.max(r.edge, Math.abs(x) - 10, z - 14.4, -18.8 - z, Math.abs(y - haul.anvil.told.deck.high)); }); }
    stand(1.5, haul.anvil.told.deck.high, -7.2);
    r.down = await told();
    live(1 / 30, { act: true });
    live(2.4);
    r.back = haul.holds(J.walker.position);
    return r;
  });
  check(it.state === 'stands' && it.open && it.far > 150 && it.far < 700 && Math.abs(it.on) < 3, `the Anvil stands in the desert, ${it.far.toFixed(0)} m from the craft, its gate open`);
  check(it.rays.every((r) => r === 'deck'), 'two rays lie on its deck');
  check(it.seen.includes('way') && it.seen.includes('hold') && it.hold[2] < 1, `one walks up its gangway into its hold, to the back of it (${it.t.toFixed(0)} s)`);
  check(it.covers > 100, 'nothing below hears one there');
  check(it.boards === 'up' && /Monter sur le pont/.test(it.says), 'one is offered its lift');
  check(it.side.every(([x, y]) => Math.abs(x) < 5.6 && Math.abs(y - 8.6) < 0.4), `one does not go through its walls (${it.side.map(([x]) => x.toFixed(1))})`);
  check(it.up === 'deck' && Math.abs(it.deck - 37.2) < 0.6, `E, and one is on its deck (${it.deck.toFixed(1)} m)`);
  check(it.edge < 0.4, `its rail holds one (${it.edge.toFixed(2)} m)`);
  check(/Redescendre dans la cale|cale/.test(it.down) && it.back === 'hold', 'and down again');
  await page.close();
}

/** All the way as a visitor goes it, never put anywhere: from the sand to the helm of the Anvil, then into a ray, by the keys of the keyboard and by looking around. */
async function way() {
  const page = await visit(COMPUTER);
  await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const { haul } = F;
    J.walker.place(haul.at.x + 74 * Math.sin(haul.turn + 0.5), haul.at.z + 74 * Math.cos(haul.turn + 0.5));
    J.go('walking');
    window.on = { get place() { return haul.holds(J.walker.position); }, get offers() { return J.report.boards; }, get helm() { return J.report.helm; } };
    /** so many seconds at most with the keys that are down, until that is so; looks there meanwhile, on the axes of the Enclume */
    window.plays = (seconds, so, there) => {
      const { v } = J;
      for (let t = 0; t < seconds; t += 1 / 30) {
        if (so && new Function(`return ${so}`)()) return t || 1e-3;
        if (there) {
          haul.anvil.out(v.set(there[0], 9, there[1]));
          J.azimuth = Math.atan2(v.x - J.walker.position.x, -(v.z - J.walker.position.z));
        }
        X.run(1 / 30, X.hands(1 / 30), 1 / 30, 0);
      }
      X.onJourney(J, 0.1);
      return so ? 0 : seconds;
    };
    plays(0.4);
  });
  const says = () => page.evaluate(() => told());
  const plays = (seconds, so, there) => page.evaluate(([s, so, there]) => plays(s, so, there), [seconds, so, there]);
  /** walks there with its key down, until that is so: seconds, 0 if it never was */
  const walks = async (x, z, so) => {
    await page.keyboard.down('KeyW');
    const took = await plays(75, so, [x, z]);
    await page.keyboard.up('KeyW');
    await plays(0.3);
    return took;
  };
  const press = async (key, seconds, so) => {
    await page.keyboard.press(key);
    return plays(seconds, so);
  };
  check(/montez par la rampe/.test(await says()), 'near it, one is told to walk up its ramp');
  const [foot, gate] = [await walks(0, 40, 'Math.abs(within()[0]) < 1.5 && Math.abs(within()[2] - 40) < 3'), await walks(0, 10, 'within()[2] < 13 && on.place === "hold"')];
  check(foot && gate, `one walks to its foot, then up into it (${(foot + gate).toFixed(0)} s)`);
  check(/monte-charge est au fond/.test(await says()), 'there, one is told where its lift is');
  check((await walks(0, -5, 'on.offers === "up"')) && /Monter sur le pont/.test(await says()), 'a few steps further, one is offered it');
  check(await press('KeyE', 4, 'on.place === "deck"'), 'E, and one is on the deck');
  await plays(1);
  const there = await says();
  check(/La barre, sous la lampe/.test(there) && /Les Raies volent aussi/.test(there) && /Prendre la barre/.test(there), 'the wheel right in front: one is told what flies, and offered its helm');
  check(await press('KeyE', 2, 'on.helm === "anvil"'), 'E, and one holds the helm of the Anvil');
  await page.keyboard.down('Space');
  const [shuts, leaves] = [await plays(3, 'F.haul.state !== "stands"'), await plays(40, 'F.haul.state === "flies"')];
  await page.keyboard.up('Space');
  check(shuts && leaves, `the bar, and it shuts its gate, then leaves the sand (${leaves.toFixed(0)} s)`);
  check(await press('KeyE', 3, 'J.mode === "walking" && on.place === "deck"'), 'E again, and one is on its deck, in the air');
  const spot = await page.evaluate(() => F.haul.anvil.in(F.skimmers[0].at.clone()).toArray());
  check((await walks(spot[0], spot[2], 'on.offers === "ray"')) && /Monter dans la Raie/.test(await says()), 'one walks to a ray');
  check(await press('KeyE', 2, 'on.helm === "ray"'), 'E, and one is in it');
  await page.keyboard.down('KeyW');
  await page.keyboard.down('Space');
  check(await plays(20, 'J.fleet.at?.state === "flies" && Math.hypot(J.fleet.at.at.x - F.haul.at.x, J.fleet.at.at.z - F.haul.at.z) > 60'), 'and it flies away');
  // ---- the way back down: from beside the wheel to the hatch behind one, then out of the gate
  await page.keyboard.up('KeyW');
  await page.keyboard.up('Space');
  await page.evaluate(() => { J.alight(); F.home(); J.go('walking'); stand(1.5, F.haul.anvil.told.deck.high, -4.8, Math.PI); });
  check((await walks(1.5, -9, 'on.offers === "down"')) && (await press('KeyE', 4, 'on.place === "hold"')) && (await walks(0, 40, 'on.place === null')), 'and from the wheel one goes down its hatch, and out by the ramp');
  await page.close();
}

/** One gets into a ray. */
async function ray() {
  const page = await visit(COMPUTER);
  const r = await page.evaluate(async () => {
    const [s] = F.skimmers;
    const r = { says: await takes('ray') };
    Object.assign(r, { mode: J.mode, sails: J.report.sails });
    let [up, soon] = [0, 0];
    live(8, { rise: 0.4, ahead: 1 }, (t) => { if (s.state !== 'flies') up = t; if (3.6 * s.v < 150) soon = t; });
    Object.assign(r, { up, soon, v: 3.6 * s.v, told: await told() });
    const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
    const was = s.heading;
    live(1.2, { ahead: 1, side: 1 });
    r.right = turn(was, s.heading);
    const now = s.heading;
    J.azimuth = now - 0.8;
    live(2.5, { ahead: 1 });
    r.looks = turn(now, s.heading);
    // ---- it rides the dunes, never through them
    s.at.set(-1118, J.land.height(-1118, 1255) + 12, 1255);
    J.pitch = -0.2;
    let [low, skims] = [Infinity, 0];
    live(20, { ahead: 1 }, () => { low = Math.min(low, s.ray.clear((x, z) => J.land.height(x, z))); skims += s.high < 8 ? 1 / 30 : 0; });
    Object.assign(r, { low, skims });
    J.pitch = -0.08;
    // ---- down on the sand, then out of it
    let t = 0;
    live(1 / 30, { act: true });
    for (; t < 30 && J.mode === 'sailing'; t += 1 / 30) live(1 / 30);
    live(1.5);
    const w = J.walker.position;
    Object.assign(r, { t, then: J.mode, stands: w.y - J.land.height(w.x, w.z), away: Math.hypot(w.x - s.at.x, w.z - s.at.z), again: J.report.boards });
    // ---- one lands on the deck of the Enclume
    await takes('ray');
    live(4, { rise: 1 });
    live(3, { ahead: 0.5 });
    F.haul.anvil.out(s.at.set(-3, 52, -30));
    s.turn = F.haul.turn;
    J.azimuth = s.heading;
    live(0.3, { ahead: -1 });
    r.berth = await told();
    live(1 / 30, { land: true });
    t = 0;
    for (; t < 40 && s.state !== 'lies'; t += 1 / 30) live(1 / 30);
    Object.assign(r, { berthed: s.on !== null, long: t });
    // ---- its guns
    await takes('ray');
    live(5, { rise: 1 });
    const n = [s.rounds, J.guns.shots];
    live(1, { rise: 0.3, fire: true });
    Object.assign(r, { rounds: s.rounds - n[0], shots: J.guns.shots - n[1] });
    live(4, { rise: 0.3, fire: true });
    r.hot = s.heat > 0.3;
    let stung = 0;
    const sting = s.onSting;
    s.onSting = (...p) => (stung++, sting(...p));
    live(3, { rise: 0.2, swap: true });
    s.onSting = sting;
    r.stung = stung;
    return r;
  });
  check(/Monter dans la Raie/.test(r.says) && r.mode === 'sailing', 'E beside a ray, and one is in it; it wakes up');
  check(r.up < 6 && r.v > 200 && r.soon < 8, `it is in the air after ${r.up.toFixed(1)} s, and goes at ${r.v.toFixed(0)} km/h`);
  check(/au-dessus du sable/.test(r.told) && /km\/h/.test(r.told), 'one reads how high, how fast');
  check(r.right > 0.4 && r.looks < -0.4, `it turns with the keys (${r.right.toFixed(2)}), and to where one looks (${r.looks.toFixed(2)})`);
  check(r.low > -0.2 && r.skims > 6, `it rides the dunes and never goes through them (${r.low.toFixed(2)} m at the lowest, ${r.skims.toFixed(0)} s close to the sand)`);
  check(r.then === 'walking' && r.t < 20 && Math.abs(r.stands) < 0.1 && r.away < 5 && r.again === 'ray', `E: it lies down on the sand (${r.t.toFixed(1)} s) and one stands beside it`);
  check(/Se poser sur l’Enclume/.test(r.berth) && r.berthed && r.long < 25, `close to the Anvil it lands on its deck (${r.long.toFixed(1)} s)`);
  check(r.rounds > 9 && r.rounds < 14 && r.rounds === r.shots && r.hot, `its guns shoot ${r.rounds} times a second, and get hot`);
  check(r.stung === 1, 'its sting strikes once');
  await page.close();
}

/** One takes the helm of the Enclume. */
async function anvil() {
  const page = await visit(COMPUTER);
  const r = await page.evaluate(async () => {
    const { haul, skimmers } = F;
    const r = { says: await takes('anvil') };
    Object.assign(r, { mode: J.mode, still: haul.state, lets: await told() });
    let [shut, up] = [0, 0];
    for (let t = 0; t < 60 && haul.state !== 'flies'; t += 0.1) (live(0.1, { rise: 1 }), haul.state === 'closing' ? (shut = t) : (up = t));
    Object.assign(r, { shut, up, gate: haul.open, over: haul.over });
    live(12, { ahead: 1 });
    r.v = 3.6 * haul.v;
    const was = haul.heading;
    live(6, { ahead: 1, side: 1 });
    r.right = Math.atan2(Math.sin(haul.heading - was), Math.cos(haul.heading - was));
    // ---- its salvo
    const n = haul.rounds;
    live(1, { fire: true });
    live(3);
    r.rounds = haul.rounds - n;
    // ---- one lets go of the helm up there: it waits, one walks on its deck, it carries one
    live(1 / 30, { act: true });
    live(1.5);
    Object.assign(r, { then: J.mode, on: haul.holds(J.walker.position), aloft: haul.state });
    const at = within();
    live(4);
    r.slips = Math.hypot(...within().map((v, i) => v - at[i]));
    r.rays = skimmers.every((s) => haul.holds(s.at) === 'deck');
    r.goes = Math.hypot(haul.at.x + 768, haul.at.z - 1272);
    // ---- a ray leaves it up there, and comes back to it
    const [s] = skimmers;
    J.helm(s);
    live(4, { rise: 1 });
    live(3, { ahead: 0.3 });
    r.left = s.on === null && haul.holds(s.at) === null;
    haul.anvil.out(s.at.set(-3, 50, -26));
    live(1 / 30, { land: true });
    for (let t = 0; t < 40 && s.state !== 'lies'; t += 0.1) live(0.1);
    r.back = s.on !== null;
    J.alight();
    live(1.5);
    // ---- it comes down again, on flat sand
    J.helm(haul);
    live(1 / 30, { land: true });
    let down = 0;
    for (; down < 90 && haul.state !== 'stands'; down += 0.1) live(0.1);
    let opens = 0;
    for (; opens < 30 && !haul.down; opens += 0.1) live(0.1);
    Object.assign(r, { down, feet: haul.over, open: haul.down, opens });
    // ---- the craft is not left behind for ever
    J.alight();
    live(1);
    J.walker.place(haul.at.x + 4000, haul.at.z);
    live(3);
    r.home = Math.hypot(haul.at.x + 768, haul.at.z - 1272);
    return r;
  });
  check(/Prendre la barre de l’Enclume/.test(r.says) && r.mode === 'sailing' && r.still === 'stands' && /Décoller|Lâcher la barre/.test(r.lets), 'E at the foot of its tower, and one has its helm; it waits');
  check(r.shut > 5 && r.shut < 14 && r.up < 40 && !r.gate && r.over > 15, `it shuts its gate (${r.shut.toFixed(0)} s), then rises (${r.up.toFixed(0)} s)`);
  check(r.v > 60 && r.right > 0.3, `it sails at ${r.v.toFixed(0)} km/h, and turns (${r.right.toFixed(2)})`);
  check(r.rounds === 6, `one salvo, six guns (${r.rounds})`);
  check(r.then === 'walking' && r.on === 'deck' && r.aloft === 'flies' && r.slips < 0.3 && r.rays, `one lets go of its helm up there and stands on its deck, which carries one (${r.slips.toFixed(2)} m), and the rays`);
  check(r.goes > 100 && r.left && r.back, 'a ray leaves it in the air, and comes back to its deck');
  check(r.down < 80 && Math.abs(r.feet) < 4 && r.open && r.opens < 16, `it finds flat sand and comes down (${r.down.toFixed(0)} s); its gate opens again (${r.opens.toFixed(0)} s)`);
  check(r.home < 1, 'left far away, it is found where it began');
  // ---- one looks at it: the picture
  await page.evaluate(async () => {
    await takes('anvil');
    live(20, { rise: 1 });
    for (let i = 0; i < 3; i++) window.__ARRAKIS__.run(1e-4, {}, 1e-4, 1);
  });
  await page.screenshot({ path: join(out, 'ship_anvil.png') });
  await page.close();
}

/** How it ends. */
async function ends() {
  const page = await visit(COMPUTER);
  check(await until(page, () => window.__ARRAKIS__.site && window.__ARRAKIS__.gouffre), 'the sietch is there, and what lives below');
  const r = await page.evaluate(async () => {
    const [s] = F.skimmers;
    const r = {};
    const X = window.__ARRAKIS__;
    if (!X.site.on) X.site.set(true, X.renderer, X.desert.shades); // it waits until one looks elsewhere
    // ---- fourteen balls
    await takes('ray');
    live(7, { rise: 1, ahead: 0.5 });
    let n = 0;
    for (; n < 20 && s.state === 'flies'; n++) (J.hit(1, 0, 1), live(0.05, { rise: 0.2 }));
    Object.assign(r, { n, falls: s.state });
    live(12);
    Object.assign(r, { out: s.state, wakes: J.mode, where: J.where, at: F.at });
    J.walker.place(s.at.x + 600, s.at.z);
    live(4);
    r.again = s.state === 'lies' && s.on !== null;
    // ---- into a stone at full speed
    await takes('ray');
    live(6, { rise: 1 });
    s.onBreak();
    live(12);
    r.stone = J.mode;
    // ---- at the helm of the Enclume nothing hurts
    await takes('anvil');
    for (let i = 0; i < 8; i++) (J.hit(0, 1, 1), live(0.1));
    r.iron = J.mode === 'sailing' && J.harm.out === null;
    // ---- what lives below hears nothing of whoever stands on it
    J.alight();
    live(1);
    J.tremor.most = 1;
    J.tremor.heed = 0;
    r.before = J.hunt.deed;
    let loud = 0;
    live(12, { ahead: 1, fast: true }, () => (loud = Math.max(loud, J.tremor.noise)));
    Object.assign(r, { loud, deed: J.hunt.deed });
    // ---- a ray low over the sand is heard, a high one is not
    J.tremor.heed = 0;
    await takes('ray');
    live(5, { rise: 0.2 });
    s.at.set(-1118, J.land.height(-1118, 1255) + 5, 1255);
    let low = 0;
    live(4, { ahead: 1 }, () => (low = Math.max(low, J.tremor.noise)));
    s.at.y += 260;
    live(3, { ahead: 1 });
    Object.assign(r, { low, high: J.tremor.noise });
    // ---- back to the guided visit, and in again: all where it was
    J.home();
    r.home = [F.haul.state, F.at, ...F.skimmers.map((x) => x.on !== null)];
    return r;
  });
  check(r.n === 14 && r.falls === 'falls', `${r.n} balls, and a ray falls`);
  check((r.out === 'broken' || r.out === 'lies') && r.wakes !== 'sailing' && r.where === 'hollow' && !r.at, `one wakes up in the sietch (${r.out}, ${r.wakes}, ${r.where})`);
  check(r.again, 'the ray is whole again on the deck, once nobody is near');
  check(r.stone !== 'sailing', 'into a stone at full speed, it breaks too');
  check(r.iron, 'at the helm of the Anvil, nothing hurts');
  check(r.loud < 0.05 && r.deed === r.before, `what lives below hears nothing of whoever runs on its deck (${r.loud.toFixed(2)}, ${r.before}, ${r.deed})`);
  check(r.low > 0.3 && r.high < 0.1, `it hears a ray close to the sand (${r.low.toFixed(2)}), not high up (${r.high.toFixed(2)})`);
  check(r.home.join() === 'stands,,true,true', 'after the guided visit they wait where they always did');
  await page.close();
}

/** Each recording of Blender at its moment. */
async function sound() {
  const page = await visit(COMPUTER);
  await page.mouse.click(450, 300); // a browser only plays for whoever touched it
  const r = await page.evaluate(async () => {
    const X = window.__ARRAKIS__;
    // what is not drawn goes faster than what is heard: each moment at once, then a while for one to hear it
    const heard = (seconds, wish) => live(seconds, wish, () => X.onJourney(J, 1 / 30));
    const names = (from = 0) => window.PLAYED.slice(from).filter((p) => p.buffer?.NAME && !p.loop).map((p) => p.buffer.NAME + (p.from ? '~' : ''));
    const ears = new Map();
    const wave = new Float32Array(4096);
    /** how loud that ship is, alone, and how loud each of what lasts of it */
    const level = async (name) => {
      for (let i = 0; i < 12; i++) (await wait(0.1), X.onJourney(J, 0.1));
      const lasts = window.PLAYED.filter((p) => p.loop && p.buffer?.NAME?.startsWith(name));
      const loops = {};
      let one = lasts[0];
      for (const p of lasts) {
        const [what, much] = [p.buffer.NAME.slice(name.length + 1), p.source.leads.gain.value];
        if (much > (loops[what] ?? 0) && much > one.source.leads.gain.value) one = p; // of two rays, the one that one hears
        loops[what] = Math.max(loops[what] ?? 0, much);
      }
      const side = one.source.leads.leads.leads.leads;
      if (!ears.has(side)) {
        ears.set(side, new AnalyserNode(side.context, { fftSize: 4096 }));
        side.connect(ears.get(side));
      }
      let most = 0;
      for (let i = 0; i < 8; i++) (await wait(0.09), ears.get(side).getFloatTimeDomainData(wave), (most = Math.max(most, Math.sqrt(wave.reduce((a, v) => a + v * v, 0) / wave.length))));
      return { loops, most };
    };
    stand(0, F.haul.anvil.told.deck.high, 0);
    const all = ['ray_idle', 'ray_flight', 'ray_start', 'ray_rise', 'ray_skim', 'ray_leave', 'ray_stop', 'ray_sting', 'ray_guns', 'ray_clang', 'anvil_murmur', 'anvil_power', 'anvil_hold', 'anvil_horn', 'anvil_ramp', 'anvil_door', 'anvil_start', 'anvil_leave', 'anvil_legs', 'anvil_land', 'anvil_touch', 'anvil_crane', 'anvil_turrets', 'anvil_cannon'];
    for (let t = 0; t < 600 && !all.every((n) => window.READ.has(n)); t++) (X.onJourney(J, 0.02), await wait(0.1));
    const r = { read: all.filter((n) => window.READ.has(n)).length, of: all.length, moments: {}, levels: {} };
    r.levels.deck = await level('anvil');
    const during = async (name, seconds, wish) => { const n = window.PLAYED.length; heard(seconds, wish); r.moments[name] = names(n); };
    // ---- the ray
    await takes('ray');
    r.moments.wakes = names().filter((n) => n.startsWith('ray'));
    await during('rises', 5, { rise: 0.5, ahead: 1 });
    r.levels.flies = await level('ray');
    // as long for one's ears as for the ray
    const really = async (name, seconds, wish) => { const n = window.PLAYED.length; for (let t = 0; t < seconds; t += 0.05) (heard(0.05, wish), await wait(0.05)); r.moments[name] = names(n); };
    await really('shoots', 1, { rise: 0.2, ahead: 1, fire: true });
    await really('lets go', 0.6, { rise: 0.2 });
    await during('strikes', 2, { rise: 0.2, swap: true });
    J.halts = true;
    await during('lies down', 14);
    // ---- the Enclume
    await takes('anvil');
    await during('leaves', 24, { rise: 1 });
    r.levels.sails = await level('anvil');
    await during('salvo', 1, { fire: true });
    await during('goes on', 3);
    r.moments.salvo.push(...r.moments['goes on']);
    await during('comes down', 45, { land: true });
    J.alight();
    J.home();
    X.onJourney(J, 0.1);
    return r;
  });
  const has = (when, ...what) => what.every((w) => r.moments[when].includes(w));
  const db = ({ most }) => `${(20 * Math.log10(most + 1e-6)).toFixed(0)} dB`;
  check(r.read === r.of, `their ${r.of} recordings are there (${r.read})`);
  check(has('wakes', 'ray_start') && has('rises', 'ray_rise') && has('strikes', 'ray_sting') && has('lies down', 'ray_leave', 'ray_stop'), `a ray is heard at each moment (${Object.entries(r.moments).slice(0, 6).map(([n, w]) => `${n}: ${w.map((x) => x.replace('ray_', '')).join(' ') || '-'}`).join('; ')})`);
  check(r.moments.shoots.filter((n) => n === 'ray_guns').length === 1 && has('lets go', 'ray_guns~'), 'a burst is one recording; cut short, it gives way to its own echo');
  check(r.levels.flies.loops.flight > 0.3 && r.levels.flies.loops.idle < 0.1 && r.levels.flies.most > 0.01 && r.levels.flies.most < 0.5, `it roars as it goes (${db(r.levels.flies)})`);
  check(has('leaves', 'anvil_horn', 'anvil_ramp', 'anvil_start', 'anvil_leave', 'anvil_legs'), `the Anvil sounds its horn, shuts its gate, wakes and leaves (${r.moments.leaves.map((x) => x.replace('anvil_', '')).join(' ')})`);
  check(r.moments.salvo.filter((n) => n === 'anvil_cannon').length === 6 && has('salvo', 'anvil_turrets'), 'six cannons, six blows');
  check(has('comes down', 'anvil_legs', 'anvil_land', 'anvil_touch', 'anvil_door', 'anvil_ramp'), `then it comes down (${r.moments['comes down'].map((x) => x.replace('anvil_', '')).join(' ')})`);
  check(r.levels.deck.loops.murmur > 0.05 && r.levels.deck.loops.power < 0.02 && r.levels.sails.loops.power > 0.3 && r.levels.sails.most > r.levels.deck.most && r.levels.sails.most < 0.5, `it murmurs as it stands (${db(r.levels.deck)}), and roars as it sails (${db(r.levels.sails)})`);
  await page.close();
}

/** With a thumb. */
async function phone() {
  const page = await visit({ ...PHONE, reducedMotion: 'reduce' });
  await page.evaluate(async () => { F.home(); F.beside(F.skimmers[0], J.v); J.walker.place(J.v.x, J.v.z, J.v.y); live(0.3); await told(); });
  await page.getByText('Monter dans la Raie').tap({ timeout: 20000 });
  await page.evaluate(() => window.__ARRAKIS__.start?.());
  check(await until(page, () => J.mode === 'sailing', null, 60000), 'on a phone the words themselves are the button: a touch, and one is in it');
  const names = await page.evaluate(() => [...document.querySelectorAll('.thumbs button')].map((b) => b.className));
  check(names.some((c) => /high/.test(c)) && names.some((c) => /middle/.test(c)) && names.some((c) => /fire/.test(c)), `it goes up and down with two buttons, and shoots with one (${names.join(', ')})`);
  const { x, y, width, height } = await page.locator('.thumbs button.high').boundingBox();
  const hand = await page.context().newCDPSession(page);
  await hand.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x + width / 2, y: y + height / 2 }] });
  const rises = await until(page, () => F.skimmers[0].flying, null, 60000);
  await hand.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  check(rises, 'held, it takes off');
  await page.screenshot({ path: join(out, 'ship_phone.png') });
  await page.evaluate(() => window.__ARRAKIS__.stop());
  await page.close();
}

async function two() {
  const visitor = async (address, look) => {
    const context = await browser.newContext({ viewport: { width: 480, height: 300 } });
    await still(context);
    await context.addInitScript((look) => location.protocol !== 'about:' && localStorage.setItem('arrakis-look', JSON.stringify(look)), look);
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 300)));
    await page.goto(address.includes('clock=') ? address : address.replace('?', '?clock=0&'));
    await page.getByRole('button', { name: 'Play with friends' }).waitFor({ timeout: PATIENCE });
    await page.waitForFunction(() => !document.querySelector('.ways button:disabled'), null, { timeout: PATIENCE });
    await page.getByRole('button', { name: 'Play with friends' }).click();
    return page;
  };
  const a = await visitor(`${url}?lang=en&clock=0&rooms#play`, [0, 0, 0]);
  const link = await a.getByLabel('Link to this desert').inputValue();
  await a.getByLabel('Your name').fill('Nour');
  await a.getByRole('button', { name: 'Enter together' }).click();
  await until(a, () => window.__ARRAKIS__.playing);
  const b = await visitor(link.replace('?', '?lang=en&'), [1, 4, 1]); // of the other side
  await b.getByLabel('Your name').fill('Ilan');
  await b.getByRole('button', { name: 'Enter together' }).click();
  await until(b, () => window.__ARRAKIS__.playing);
  const both = [a, b];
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
          window.AIM?.();
          X.run(Math.min(left, 1 / 30), window.WISH, Math.min(left, 1 / 30), 0);
          X.company.step(Math.min(left, 1 / 30));
          J.aim(X.camera);
          X.company.eye.copy(X.camera.position); // what a picture would tell it
          window.WISH = { ...window.WISH, act: false, land: false, swap: false };
        }
        X.onJourney(J, 0.05);
        last = now;
        window.STEPPED = Date.now();
      }, 25);
      window.guest = () => [...X.company.guests.values()][0];
      window.wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
    });
  // they are set down while one looks somewhere else: nobody looks here
  const met = () => {
    const X = window.__ARRAKIS__;
    if (X.fleet && !X.journey.fleet) X.journey.command(X.fleet);
    return X.journey.fleet && X.company.guests.size === 1;
  };
  check((await Promise.all(both.map((p) => until(p, met)))).every(Boolean), 'two people in one desert, with the same ships');
  /** both at one moment: a page that is still getting its pictures ready stands still for seconds, and shows what it showed before */
  const together = async (what) => {
    let [x, y] = [];
    for (let k = 0; k < 100; k++) {
      [x, y] = await Promise.all(both.map((p) => p.evaluate(what)));
      if (Math.abs(x.when - y.when) < 50) break;
      await a.waitForTimeout(50);
    }
    return [x, y];
  };
  const ships = () => {
    const X = window.__ARRAKIS__;
    const of = (s) => ({ state: s.state, at: s.at.toArray(), v: s.v, heading: s.heading, by: X.fleet.convoy.leader(s), taken: X.fleet.convoy.taken(s) });
    return { when: window.STEPPED, haul: of(X.fleet.haul), rays: X.fleet.skimmers.map(of), me: X.company.self, mode: X.journey.mode, one: X.journey.walker.position.toArray(), sails: window.guest()?.sails?.kind ?? null, doing: window.guest()?.doing, waist: window.guest()?.figure.waist.toArray() };
  };
  const off = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

  // ---- one gets into a ray and flies away with it
  await a.evaluate(() => { const { journey: J, fleet: F } = window.__ARRAKIS__; J.walker.place(F.skimmers[0].at.x, F.skimmers[0].at.z, F.skimmers[0].at.y); J.helm(F.skimmers[0]); window.WISH = { ahead: 1, rise: 0.3 }; });
  check(await until(b, () => window.__ARRAKIS__.fleet.skimmers[0].state === 'flies' && window.guest().sails?.kind === 'ray' && window.guest().doing === 'sails', null, 40000), 'one gets into a ray and takes off: the other sees it');
  check(await b.evaluate(() => { const { journey: J, fleet: F } = window.__ARRAKIS__; const [s] = F.skimmers; J.walker.place(s.at.x, s.at.z, s.at.y); return F.near(s.at) !== s; }), 'nobody else gets into it');
  await a.waitForTimeout(2500);
  let [x, y] = await together(ships);
  check(x.rays[0].v > 40 && off(x.rays[0].at, y.rays[0].at) < Math.max(12, x.rays[0].v * 0.5), `it is where they are, or were a moment ago (${off(x.rays[0].at, y.rays[0].at).toFixed(1)} m at ${(3.6 * x.rays[0].v).toFixed(0)} km/h)`);
  check(await b.evaluate(() => { const t = window.__ARRAKIS__.company.targets()[0]; const s = window.__ARRAKIS__.fleet.skimmers[0]; return t.craft === s.ray.group && t.waist === null; }), 'it is what one may hit');
  // its guns, its sting
  const before = await b.evaluate(() => { const s = window.__ARRAKIS__.fleet.skimmers[0]; window.STUNG = 0; const sting = s.onSting; s.onSting = (...p) => (window.STUNG++, sting(...p)); return s.rounds; });
  await a.evaluate(() => { window.WISH = { ahead: 0.5, rise: 0.2, fire: true }; });
  check(await until(b, (n) => window.__ARRAKIS__.fleet.skimmers[0].rounds > n + 3, before, 20000), 'one sees its guns shoot');
  await a.evaluate(() => { window.WISH = { ahead: 0.5, rise: 0.2, swap: true }; });
  check(await until(b, () => window.STUNG === 1, null, 20000), 'and its sting strike');

  // ---- the other one brings it down, from the other ray
  await b.evaluate(() => { const { journey: J, fleet: F } = window.__ARRAKIS__; J.helm(F.skimmers[1]); window.WISH = { rise: 0.5, ahead: 0.6 }; });
  check(await until(a, () => window.guest().sails === window.__ARRAKIS__.fleet.skimmers[1] && window.__ARRAKIS__.fleet.skimmers[1].state === 'flies', null, 30000), 'the other takes the second one');
  await b.evaluate(() => { window.AIM = () => { const { skimmers: [s, mine] } = window.__ARRAKIS__.fleet; if (window.__ARRAKIS__.journey.mode === 'sailing' && mine.at.distanceTo(s.at) > 250) mine.at.copy(s.at).setX(s.at.x + 60); }; });
  const strike = () => { const { company: C } = window.__ARRAKIS__; const [id] = C.guests.keys(); for (let i = 0; i < 5; i++) C.strike(id, 'craft'); };
  await a.waitForTimeout(600);
  await b.evaluate(strike);
  check(await until(a, () => window.__ARRAKIS__.journey.harm.ship > 0.3, null, 15000), 'bolts of the other hurt it');
  check(await until(b, () => window.__ARRAKIS__.fleet.skimmers[0].hurt > 0.3, null, 15000), 'which both see');
  for (let k = 0; k < 6 && !(await a.evaluate(() => ['falls', 'broken'].includes(window.__ARRAKIS__.fleet.skimmers[0].state))); k++) {
    await b.evaluate(strike);
    await a.waitForTimeout(900);
  }
  check(await until(b, () => ['falls', 'broken'].includes(window.__ARRAKIS__.fleet.skimmers[0].state), null, 20000), 'fourteen of them bring it down, for both');
  check(await until(a, () => window.__ARRAKIS__.journey.mode === 'walking' || window.__ARRAKIS__.journey.mode === 'ready', null, 40000), 'and whoever sat in it wakes up');

  // ---- one goes along on the Anvil the other flies
  await b.evaluate(() => { const { journey: J, fleet: F } = window.__ARRAKIS__; window.WISH = {}; window.AIM = null; J.alight(); J.go('walking'); F.haul.stand('helm', J.eye); const p = F.haul.anvil.out(J.eye.clone().set(-2, F.haul.anvil.told.deck.high, 4)); J.walker.place(p.x, p.z, p.y + 0.4); });
  await a.evaluate(() => { const { journey: J, fleet: F } = window.__ARRAKIS__; J.helm(F.haul); window.WISH = { rise: 1 }; });
  check(await until(b, () => window.__ARRAKIS__.fleet.haul.state === 'closing' && window.__ARRAKIS__.fleet.convoy.taken(window.__ARRAKIS__.fleet.haul), null, 20000), 'one takes the helm of the Anvil: it closes for both');
  check(await b.evaluate(() => { const { journey: J, fleet: F } = window.__ARRAKIS__; const p = J.walker.position.clone(); F.haul.stand('helm', J.walker.position); const offers = J.boards; J.walker.position.copy(p); return offers; }) === null, 'there is one helm: nobody else takes it');
  await until(a, () => window.__ARRAKIS__.fleet.haul.state === 'flies', null, 60000);
  await a.evaluate(() => { window.WISH = { ahead: 1, side: 0.6 }; });
  await a.waitForTimeout(7000);
  [x, y] = await together(ships);
  const local = await b.evaluate(() => { const { journey: J, fleet: F } = window.__ARRAKIS__; return { on: F.haul.holds(J.walker.position), at: F.haul.anvil.in(J.walker.position.clone()).toArray(), deck: F.haul.anvil.told.deck.high }; });
  check(x.haul.v > 6 && off(x.haul.at, y.haul.at) < 12, `it flies for both (${off(x.haul.at, y.haul.at).toFixed(1)} m apart at ${(3.6 * x.haul.v).toFixed(0)} km/h)`);
  check(local.on === 'deck' && Math.hypot(local.at[0] + 2, local.at[2] - 4) < 1.2 && Math.abs(local.at[1] - local.deck) < 0.5, `whoever stands on its deck goes along, where they stood (${local.at.map((n) => n.toFixed(1))})`);
  const seen = await a.evaluate(() => { const { fleet: F } = window.__ARRAKIS__; const g = window.guest(); return { on: g.onFoot, at: F.haul.anvil.in(g.figure.waist.clone()).toArray() }; });
  check(seen.on && Math.hypot(seen.at[0] + 2, seen.at[2] - 4) < 1.6 && seen.at[1] > local.deck && seen.at[1] < local.deck + 1.6, `the one who steers sees them there (${seen.at.map((n) => n.toFixed(1))})`);
  check(await b.evaluate(() => { const { fleet: F } = window.__ARRAKIS__; const g = window.guest(); const p = F.haul.anvil.in(g.figure.waist.clone()); const h = F.haul.anvil.in(F.haul.stand('helm', g.p) && g.p.clone()); return g.onFoot && p.distanceTo(h) < 2; }), 'and is seen at the helm');
  // ---- its six guns
  const rounds = await b.evaluate(() => window.__ARRAKIS__.fleet.haul.rounds);
  await a.evaluate(() => { window.WISH = { fire: true }; });
  await a.waitForTimeout(600);
  await a.evaluate(() => { window.WISH = {}; });
  check(await until(b, (n) => window.__ARRAKIS__.fleet.haul.rounds >= n + 5, rounds, 20000), 'its guns are seen to shoot');

  // ---- whoever leads it goes away: the other looks after it
  await a.close();
  check(await until(b, () => !window.__ARRAKIS__.company.guests.size && window.__ARRAKIS__.fleet.convoy.leader(window.__ARRAKIS__.fleet.haul) === 0, null, 60000), 'whoever led it goes away: the other has it now');
  check(await until(b, () => ['comes', 'stands', 'flies'].includes(window.__ARRAKIS__.fleet.haul.state) && window.__ARRAKIS__.fleet.haul.holds(window.__ARRAKIS__.journey.walker.position) === 'deck', null, 5000), 'and still stands on it');
  // ---- somebody who comes later finds it there
  const c = await visitor(link.replace('?', '?lang=en&'), [2, 3, 0]);
  await c.getByLabel('Your name').fill('Sana');
  await c.getByRole('button', { name: 'Enter together' }).click();
  await until(c, () => window.__ARRAKIS__.playing);
  await c.evaluate(() => { const X = window.__ARRAKIS__; X.stop(); X.journey.hurry(); setInterval(() => { X.run(1 / 30, {}, 1 / 30, 0); X.company.step(1 / 30); }, 33); });
  check(await until(c, met, null), 'somebody comes later');
  const where = await b.evaluate(() => window.__ARRAKIS__.fleet.haul.at.toArray());
  const home = [-768, where[1], 1272];
  check(await until(c, ([wx, , wz]) => { const { at } = window.__ARRAKIS__.fleet.haul; return Math.hypot(at.x - wx, at.z - wz) < 12; }, where, 20000), `and finds it where it is, ${off(where, home).toFixed(0)} m from where it began`);
  await b.close();
  await c.close();
}

const parts = { walk, way, ray, anvil, ends, sound, phone, two };
for (const [name, part] of Object.entries(parts)) if (!only || only === name) await part();
check(errors.length === 0, `no error${errors.length ? `: ${[...new Set(errors)].slice(0, 4).join(' | ')}` : ''}`);
await browser.close();
console.log(failed ? `${failed} FAILED` : 'all good');
process.exit(failed ? 1 : 0);
