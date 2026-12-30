// What the craft is heard by: one whole flight, from the engines that wake to those that go back to sleep, and each recording
// of Blender at its moment, no sooner, no later; on sand and not on stone; its guns, its end; then the craft of someone else
// that goes by, close, farther away, too far, and one that stands.
//   npm run build && npx vite preview --port 4173 &   then   npm run test:craft [http://127.0.0.1:4173/]
// Nothing is drawn: the journey runs on its own clock, as fast as it really does.
import { createRequire } from 'node:module';
import { still } from './still.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://127.0.0.1:4173/';
const PATIENCE = 90000;
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};
const errors = [];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const context = await browser.newContext({ viewport: { width: 640, height: 400 } });
await still(context);
await context.addInitScript(() => {
  // what is played, by how long it lasts, and when, on the clock of the journey
  const LONG = { blow: 5.353, dive: 2.2, close: 7.394, far: 7.174, gun: 1.125, guns: 4.11, legs: 2.076, drag: 2.4, takeoff: 4.49, talons: 1.606, flight: 4.5, start: 5, stroke: 1.553, open: 3.188 };
  window.PLAYED = [];
  window.NOW = 0;
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (when = 0, ...a) {
    const long = this.buffer?.duration ?? 0;
    const name = Object.keys(LONG).find((n) => Math.abs(LONG[n] - long) < 0.0012 + (n === 'flight' ? 0.002 : 0));
    if (name) window.PLAYED.push({ name, loop: this.loop, at: window.NOW + Math.max(when - this.context.currentTime, 0) });
    return start.call(this, when, ...a);
  };
});
const page = await context.newPage();
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => (m.type() === 'error' || /Not heard/.test(m.text())) && errors.push(m.text().slice(0, 300)));
await page.goto(`${url}?lang=en&clock=0#play`);
const enter = page.getByRole('button', { name: 'Enter', exact: true }).first();
await enter.waitFor({ timeout: PATIENCE });
await page.waitForFunction(() => window.__ARRAKIS__?.journey, null, { timeout: PATIENCE });
await enter.click();
await page.waitForFunction(() => window.__ARRAKIS__.playing, null, { timeout: 60000 });
await page.waitForTimeout(1500);

/** Runs `script`, a function of the seconds and of the journey, until it says 'done'; tells when each thing happened. */
const flown = (script, others = null) => page.evaluate(async ([script, others]) => {
  const X = window.__ARRAKIS__;
  const J = X.journey;
  const f = J.flight;
  const say = new Function('t', 'J', 'once', `return (${script})(t, J, once)`);
  X.stop();
  J.hurry();
  J.tremor.most = 0.2; // what lives under the sand stays there
  window.PLAYED = [];
  const done = new Set();
  const told = {};
  const note = (name) => (told[name] ??= []).push(window.NOW);
  const hooks = [[f, 'onGear', (x) => note(x ? 'folds' : 'unfolds')], [f, 'onTouch', () => note('touches')], [f.power, 'onLock', (x) => note(x ? 'locks' : 'frees')], [f.power, 'onSweep', (x) => note(x ? 'dives' : 'spreads')], [f.power, 'onIgnite', () => note('sparks')]];
  const kept = hooks.map(([who, what, more]) => {
    const was = who[what];
    who[what] = (...a) => (more(...a), was?.(...a));
    return () => (who[what] = was);
  });
  const { company } = X;
  const V = f.position.constructor;
  // one of those the game plays, but where we want it
  if (others) for (let i = 0; i < 400 && !company.crew.all.size; i++) X.mingle(1 / 30);
  const [someone] = company.crew.all.values();
  const ghosts = (others ?? []).map(([side, up, at, speed]) => {
    const it = { shown: true, stood: !speed, onFoot: false, going: new V(0, 0, -speed), at, side, up, speed, craft: Object.create(someone.craft, { group: { value: someone.craft.group.clone(false) } }) };
    return Object.create(someone, Object.fromEntries(Object.entries(it).map(([k, value]) => [k, { value }])));
  });
  if (others) company.everyone = function* () { yield* ghosts.entries(); };
  window.NOW = 0;
  let [engines, grounded, last] = [f.engines, f.grounded, performance.now()];
  await new Promise((over) => {
    const beat = setInterval(() => {
      const now = performance.now();
      for (let left = Math.min((now - last) / 1000, 0.4); left > 0.004; left -= 1 / 40) {
        const dt = Math.min(left, 1 / 40);
        window.NOW += dt;
        const wish = say(window.NOW, J, (name, at) => window.NOW >= at && !done.has(name) && !!done.add(name));
        if (wish === 'done') return clearInterval(beat), over();
        X.run(dt, wish, dt, 0);
        J.aim(X.camera);
        for (const { craft: { group }, side, up, speed, at } of ghosts) {
          group.position.set(J.eye.x + side, J.eye.y + up, J.eye.z - speed * (window.NOW - at));
          group.updateMatrixWorld();
        }
        X.onJourney(J, dt);
        if (f.engines !== engines) note((engines = f.engines));
        if (grounded && !f.grounded) note('leaves');
        grounded = f.grounded;
      }
      last = now;
    }, 12);
  });
  kept.forEach((back) => back());
  if (others) delete company.everyone;
  return { told, played: window.PLAYED, mode: J.mode };
}, [String(script), others]);

const { told, played, mode } = await flown((t, J, once) => {
  const w = {};
  const f = J.flight;
  if (once('near', 0)) J.walker.place(f.position.x - 9, f.position.z + 6);
  if (once('aboard', 0.3)) w.act = true;
  if (t > 11 && t < 15) w.rise = 1;
  if (t > 13 && t < 34) Object.assign(w, { ahead: 1, fast: true });
  if (once('glides', 18)) w.swap = true;
  if (once('burns', 19.5)) w.jets = true;
  if (t > 19.5 && t < 24) w.tilt = J.pitch < 0.35 ? 0.01 : 0;
  if (once('out', 24.5)) w.jets = true;
  if (t > 25 && t < 28) w.tilt = J.pitch > -0.75 ? -0.05 : 0;
  if (t > 28 && t < 31) w.tilt = J.pitch < 0.12 ? 0.04 : 0;
  if (once('beats', 31)) w.swap = true;
  if (t > 33 && t < 34.5) w.fire = true;
  if (once('lands', 37)) w.land = true;
  if (f.grounded && t > 38 && once('still', 38)) J.since = t;
  if (J.since && t > J.since + 2.5 && once('out of it', 0)) w.act = true;
  return J.since && t > J.since + 9 ? 'done' : w;
});
const heard = (name, from = -Infinity, to = Infinity) => played.filter((p) => p.name === name && !p.loop && p.at >= from && p.at <= to);
const at = (what, i = 0) => told[what]?.[i] ?? NaN;
/** A sound that begins so many seconds after something, a tenth of a second or two on either side. */
const follows = (name, what, after = 0, slack = 0.2) => heard(name, at(what) + after - slack, at(what) + after + slack).length > 0;
const [wakes, runs, leaves] = [at('waking'), at('running'), at('leaves')];
console.log(`     ${Object.entries(told).map(([k, v]) => `${k} ${v.map((x) => x.toFixed(1)).join(' ')}`).join(', ')}`);
check(follows('start', 'waking', 1.2), 'the engines catch as they do in the picture');
check(follows('open', 'waking', 3.9), 'the wings are let out when one sees them go');
check(heard('stroke', wakes + 5.6, runs).length === 2, `one hears their first strokes one by one (${heard('stroke', wakes + 5.6, runs).length})`);
check(heard('stroke', wakes, wakes + 5.5).length === 0, 'and none before they beat');
check(follows('takeoff', 'leaves', 0.06) && follows('stroke', 'leaves'), 'it leaves the sand: a stroke, and all that it throws up');
check(heard('takeoff').length === 1, 'once');
check(follows('legs', 'folds') && follows('legs', 'folds', 1.84), 'its legs fold, and lock');
check([0.47, 0.56, 0.65].every((s) => follows('open', 'locks', s, 0.12)), 'its wings lock, joint after joint');
check(heard('start', at('sparks') + 0.2, at('sparks') + 0.9).length >= 2, 'one jet, then the other');
check(follows('dive', 'dives', 0.1), 'it howls in a dive');
check(heard('dive').length === 1 && follows('open', 'spreads', 0.47, 0.12), 'its wings slam open at the end of it');
check(follows('open', 'frees'), 'they are let go');
const [guns, echo] = [heard('gun').length, heard('guns')];
check(guns >= 9 && guns <= 15, `its guns: ${guns} in a second and a half`);
check(echo.length === guns, 'and what the desert would answer to each, if it were the last');
check(follows('talons', 'touches') && follows('drag', 'touches'), 'it lands: its feet take hold, the sand slides');
check(follows('open', 'dozing', (8.9 - 5.6) / 1.45, 0.35), 'it goes back to sleep: its wings are drawn in');
check(heard('start').every((p) => p.at < runs || (p.at > at('sparks') && p.at < at('sparks') + 1)), 'nothing wakes it again');
check(mode === 'walking', 'one stands beside it');

const passes = async (...others) => (await flown((t) => (t > 7 ? 'done' : {}), others)).played.filter((p) => p.name === 'close' || p.name === 'far');
const near = await passes([20, 25, 4, 70]);
check(near.length >= 1 && near.at(-1).name === 'close' && Math.abs(near.at(-1).at - (4 - 1.6)) < 0.3, `someone goes by, close: heard before they are there (${near.map((p) => `${p.name} at ${p.at.toFixed(1)} s`)})`);
const wide = await passes([-180, 90, 5, 80]);
check(wide.length === 1 && wide[0].name === 'far', `farther away: another sound, once (${wide.map((p) => p.name)})`);
check((await passes([900, 300, 4, 80])).length === 0, 'too far: nothing');
check((await passes([15, 0, 4, 0])).length === 0, 'one that stands on the sand: nothing');

const end = await page.evaluate(() => {
  const X = window.__ARRAKIS__;
  window.PLAYED = [];
  X.journey.guns.crashes(X.craft.group);
  return window.PLAYED.map((p) => p.name);
});
check(end.filter((n) => n === 'blow').length === 1, 'the end of a craft');
check(errors.length === 0, `no error (${errors.slice(0, 3).join(' | ')})`);
await browser.close();
console.log(failed ? `${failed} failed` : 'all good');
process.exit(failed ? 1 : 0);
