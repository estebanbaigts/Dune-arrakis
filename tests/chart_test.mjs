// The planet from space. It only comes when one asks for it; one turns it, points at a region, goes to see it from above, comes back up,
// or goes down there and stands beside the craft, in front of what that region is known for. The visit is then where one left it.
//   npm run build && npx vite preview --port 4173 &   then   npm run test:chart [http://127.0.0.1:4173/] [computer|phone|calm|lost]
// Drawn small, without a graphics card: it proves what happens, never how fast it is drawn.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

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
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const NAMES = {
  en: ['The Long Swell', 'The Maw’s Plain', 'The Ember Fields', 'The Hollow Cliffs', 'The North Rampart', 'The Twin Walls', 'The White Cap'],
  fr: ['La Longue Houle', 'La Plaine du Gouffre', 'Les Champs de braise', 'Les Falaises du Creux', 'Le Rempart du nord', 'Les Murs jumeaux', 'La Calotte blanche'],
};
const IDS = ['erg', 'arena', 'spice', 'mesa', 'wall', 'gorges', 'pole'];

/** At the foot of the craft, the desert still; the planet lives by hand, a tenth of a second at a time. */
async function visit(device, lang) {
  const context = await browser.newContext(device);
  await context.addInitScript(() => {
    Element.prototype.requestPointerLock = undefined;
    window.wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
  });
  const page = await context.newPage();
  const errors = [];
  const asked = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => (m.type() === 'error' || /THREE\.WebGL(Program|Renderer: Shader)|INVALID_/i.test(m.text())) && errors.push(m.text().slice(0, 300)));
  page.on('request', (r) => r.url().includes('/planet/') && asked.push(r.url().split('/').pop()));
  await page.goto(`${url}?lang=${lang}`);
  await page.waitForFunction(() => window.__ARRAKIS__?.diagnostics.ready, null, { timeout: PATIENCE });
  await page.evaluate(() => {
    window.__ARRAKIS__.stop();
    scrollTo(0, document.documentElement.scrollHeight);
  });
  await page.waitForFunction(() => window.__ARRAKIS__.journey, null, { timeout: PATIENCE });
  await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    setInterval(() => X.charted && X.orbit(0.1), 60);
    /** one picture of the visit, where the scroll says: its words come with it */
    window.show = () => {
      X.state.free = 0; // nobody plays
      X.seek(X.goal, 7, 1, 1);
    };
    show();
  });
  return { page, errors, asked, press: (l) => l[device.isMobile ? 'tap' : 'click']() };
}
/** The planet has turned to where one wanted it. */
const settled = (page) =>
  page.waitForFunction(() => {
    const { lat, lon, far, want } = window.__ARRAKIS__.atlas.trip;
    return Math.abs(want.lat - lat) + Math.abs(want.lon - lon) < 0.3 && Math.abs(want.far - far) < 0.02;
  }, null, { timeout: 30000 });
const button = (page, name) => page.getByRole('button', { name, exact: true }).last();
const open = async ({ page, press }, name) => {
  await press(button(page, name));
  await page.locator('.chart').waitFor({ timeout: 60000 });
};
/** Over a region: its words are lit. */
const over = (page) => page.locator('.chart-one:not(.far)').waitFor({ timeout: 60000 });
/** Where the craft and the walker are, and what stands around. */
const ground = (page) =>
  page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    const [f, w] = [J.flight.position, J.walker.position];
    const away = (o) => (o ? Math.hypot(o.x - f.x, o.z - f.z) : null);
    return { playing: X.playing, charted: X.charted, x: f.x, z: f.z, near: Math.hypot(w.x - f.x, w.z - f.z), upright: J.flight.craft.group.matrixWorld.elements[5], machine: away(X.harvester?.group.position), rock: away(X.site?.sietch.root.position), rockOn: X.site?.on ?? null, mode: J.mode };
  });

const parts = {
  async computer() {
    const v = await visit({ viewport: { width: 1000, height: 640 } }, 'en');
    const { page, asked, press } = v;
    check(asked.length === 0, 'nothing of the planet is downloaded before one asks for it');
    const was = await page.evaluate(() => scrollY);
    await open(v, 'The planet');
    check(asked.length >= 9 && !asked.some((f) => IDS.some((n) => f.startsWith(n))), `then the planet comes, without its regions: ${asked.length} files`);
    const names = await page.locator('.chart li button').evaluateAll((all) => all.map((b) => b.firstChild.textContent));
    check(names.join() === NAMES.en.join(), 'seven regions, by our own names');
    const lens = await page.evaluate(() => {
      const { camera } = window.__ARRAKIS__.atlas.trip;
      const e = camera.projectionMatrix.elements;
      return e[5] / e[0] / (innerWidth / innerHeight);
    });
    check(Math.abs(lens - 1) < 0.01, 'the planet is round, whatever the window');
    await page.waitForTimeout(800);
    check(await page.evaluate(() => document.querySelector('.chart-pin').style.opacity === '0' && document.activeElement.matches('.chart')), 'no region is shown before one points at it');
    await page.screenshot({ path: join(out, 'chart_planet.png') });

    await page.hover('[data-region=gorges]');
    await settled(page);
    const at = await page.evaluate(() => {
      const X = window.__ARRAKIS__;
      const m = X.atlas.marks().find((m) => m.name === 'gorges');
      const { aside } = X.atlas.trip;
      return { seen: m.seen, x: m.x - aside.x - 0.5, y: m.y - aside.y - 0.5, pin: document.querySelector('.chart-pin').textContent, words: aside.x, under: X.atlas.under(m.x, m.y) };
    });
    check(at.seen === 1 && at.words > 0.1 && Math.abs(at.x) < 0.04 && Math.abs(at.y) < 0.08 && at.pin === 'The Twin Walls' && at.under === 'gorges', 'one points at a name: the planet turns to show the place, and says it there');
    const lon = await page.evaluate(() => window.__ARRAKIS__.atlas.trip.lon);
    await page.mouse.move(700, 300);
    await page.mouse.down();
    await page.mouse.move(560, 300, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(1200);
    const turned = (await page.evaluate(() => window.__ARRAKIS__.atlas.trip.lon)) - lon;
    check(turned > 15 && (await page.locator('.chart-all').count()) === 1, `one drags: it turns by ${turned.toFixed(0)} degrees, and one goes nowhere`);
    const far = () => page.evaluate(() => window.__ARRAKIS__.atlas.trip.far);
    const before = await far();
    await page.mouse.wheel(0, -500);
    await page.waitForTimeout(1200);
    check((await far()) < before - 0.5 && (await page.evaluate(() => scrollY)) === was, 'the wheel brings it closer, and does not scroll the page behind');

    // one clicks on the planet itself, where a region is
    await page.evaluate(() => window.__ARRAKIS__.atlas.trip.face('wall'));
    await settled(page);
    const wall = await page.evaluate(() => window.__ARRAKIS__.atlas.marks().find((m) => m.name === 'wall'));
    await page.mouse.click(wall.x * 1000, wall.y * 640);
    await over(page);
    check((await page.locator('.chart-one h2').textContent()) === 'The North Rampart' && asked.filter((f) => f.startsWith('wall')).length === 2, 'one clicks on the planet: down to the region under the hand, whose files come then');
    check((await page.getByRole('button', { name: 'Go down here' }).count()) === 0, 'nobody lands where there is nothing yet');
    await page.screenshot({ path: join(out, 'chart_region.png') });
    await page.keyboard.press('Escape');
    await page.locator('.chart-all').waitFor({ timeout: 60000 });
    check(true, 'Escape: back up to the planet');
    await press(page.locator('.chart .credit'));
    check((await page.locator('dialog.credits[open]').textContent()).includes('Copernicus WorldDEM-90'), 'who measured the relief is told, in their own words');
    await press(page.locator('dialog.credits[open] .again'));
    await page.keyboard.press('Escape');
    await page.locator('.chart').waitFor({ state: 'detached', timeout: 20000 });
    check((await page.evaluate(() => !window.__ARRAKIS__.charted && !window.__ARRAKIS__.playing && scrollY)) === was, 'Escape again: the visit, where one left it');

    // down to the ground, once what stands there has come
    await page.waitForFunction(() => window.__ARRAKIS__.site, null, { timeout: PATIENCE });
    for (const [name, title] of [['mesa', 'The Hollow Cliffs'], ['spice', 'The Ember Fields'], ['arena', 'The Maw’s Plain'], ['erg', 'The Long Swell']]) {
      await open(v, 'The planet');
      await press(page.locator(`[data-region=${name}]`));
      await over(page);
      await press(page.getByRole('button', { name: 'Go down here' }));
      await page.waitForFunction(() => window.__ARRAKIS__.playing, null, { timeout: 20000 });
      await page.evaluate(() => window.__ARRAKIS__.run(0.3, {}, 1 / 30, 0));
      const g = await ground(page);
      const there = { mesa: g.rock > 300 && g.rock < 700 && g.rockOn, spice: g.machine > 80 && g.machine < 700, arena: g.machine > 2500 && g.rock > 2500, erg: Math.hypot(g.x + 1128, g.z - 1232) < 2 }[name];
      check(there && !g.charted && g.mode === 'walking' && g.near < 25 && g.upright > 0.96, `${title}: one stands beside the craft, ${Math.round(g.rock)} m from the rock, ${Math.round(g.machine)} m from the machine`);
      if (name === 'mesa') {
        const again = await page.evaluate(() => {
          const X = window.__ARRAKIS__;
          const J = X.journey;
          X.site.set(false, X.renderer, X.desert.shades);
          J.wake(1.6);
          const start = Math.hypot(J.flight.position.x - 225, J.flight.position.z + 1475);
          X.site.set(true, X.renderer, X.desert.shades);
          J.wake(1.6);
          return [start, J.flight.position.distanceTo(J.site.haven.craft), J.raised, J.report.away];
        });
        check(again[0] < 1 && again[1] < 4 && again[2] > 30, `whoever dies wakes up in the sietch, up there, or there if it is not to be seen (${again.map((n) => n.toFixed(1)).join(', ')})`);
      }
      await page.keyboard.press('Escape');
      await press(page.getByRole('button', { name: 'Back to the journey' }));
      await page.locator('.cockpit').waitFor({ state: 'detached', timeout: 20000 });
      await page.evaluate(() => show());
    }
    const home = await ground(page);
    check(Math.hypot(home.x + 1128, home.z - 1232) < 2, 'back in the visit, the craft waits where it always did');
    return v;
  },

  async phone() {
    const v = await visit({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }, 'fr');
    const { page, asked, press } = v;
    await open(v, 'La planète');
    check(asked.some((f) => f === 'relief_light.bin') && !asked.some((f) => f === 'relief.bin'), 'a phone downloads the light planet');
    const names = await page.locator('.chart li button').evaluateAll((all) => all.map((b) => b.firstChild.textContent));
    check(names.join() === NAMES.fr.join(), 'seven regions, in French');
    await page.waitForTimeout(1500);
    await page.screenshot({ path: join(out, 'chart_phone.png') });
    const boxes = await page.locator('.chart :is(button, h2, .chart-key, .chart-says)').evaluateAll((all) => all.map((e) => e.getBoundingClientRect()).filter((r) => r.width).map((r) => [r.left, r.top, r.right, r.bottom]));
    check(boxes.every(([l, t, r, b]) => l >= 0 && t >= 0 && r <= 390 && b <= 780), 'every word is within the screen');
    const planet = await page.evaluate(() => {
      const { camera, planet } = window.__ARRAKIS__.atlas.trip;
      const p = camera.position.clone().set(0, 0, 0).project(camera);
      return { x: 0.5 + p.x / 2, y: 0.5 - p.y / 2, r: Math.tan(Math.asin(1 / camera.position.length())) * camera.projectionMatrix.elements[0] * 0.5, planet: !!planet };
    });
    const list = Math.min(...boxes.map((b) => b[1]));
    check(planet.r * 390 > 120 && planet.y * 780 + planet.r * 390 < list + 60, `the planet stands above the names: ${Math.round(2 * planet.r * 390)} pixels wide, the first word at ${Math.round(list)}`);
    // the phone lies on its side, then stands again
    await page.setViewportSize({ width: 780, height: 360 });
    await page.waitForTimeout(1500);
    const lying = await page.locator('.chart :is(li button, h2, .chart-key, .again)').evaluateAll((all) => all.map((e) => e.getBoundingClientRect()).filter((r) => r.width).map((r) => [r.left, r.top, r.right, r.bottom]));
    await page.screenshot({ path: join(out, 'chart_phone_side.png') });
    check(lying.length >= 9 && lying.every(([l, t, r, b]) => l >= 0 && t >= 0 && r <= 780 && b <= 360), 'every word is within a phone that lies on its side');
    await page.setViewportSize({ width: 390, height: 780 });
    await press(page.locator('[data-region=spice]'));
    await over(page);
    await page.screenshot({ path: join(out, 'chart_phone_region.png') });
    // two fingers bring it closer
    const near = await page.evaluate(() => {
      const d = document.querySelector('.chart');
      d.setPointerCapture = () => {};
      const say = (type, id, x) => d.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: 200, bubbles: true }));
      say('pointerdown', 11, 170);
      say('pointerdown', 12, 220);
      for (let i = 1; i < 6; i++) {
        say('pointermove', 11, 170 - 14 * i);
        say('pointermove', 12, 220 + 14 * i);
      }
      say('pointerup', 11, 100);
      say('pointerup', 12, 290);
      return window.__ARRAKIS__.atlas.trip.wish.near;
    });
    check(near > 0.4, 'two fingers apart: one comes closer to the ground');
    await press(page.getByRole('button', { name: 'Descendre ici' }));
    await page.waitForFunction(() => window.__ARRAKIS__.playing, null, { timeout: 30000 });
    check((await ground(page)).near < 25, 'down there, beside the craft');
    return v;
  },

  /** For those who asked their machine to move less: no flight. */
  async calm() {
    const v = await visit({ viewport: { width: 1000, height: 640 }, reducedMotion: 'reduce' }, 'en');
    const { page, press } = v;
    await open(v, 'The planet');
    const lon = () => page.evaluate(() => window.__ARRAKIS__.atlas.trip.lon);
    const before = await lon();
    await page.waitForTimeout(6000);
    check((await lon()) === before, 'left alone, the planet stays still');
    await press(page.locator('[data-region=pole]'));
    await over(page);
    const steps = await page.evaluate(() => window.__ARRAKIS__.atlas.trip.along);
    check(steps === 1, 'one is over the region at once, without a flight');
    await press(page.getByRole('button', { name: 'Back to the planet' }));
    await page.locator('.chart-all').waitFor({ timeout: 10000 });
    check((await page.evaluate(() => window.__ARRAKIS__.atlas.trip.name)) === null, 'and back up at once');
    return v;
  },

  /** The files do not arrive. */
  async lost() {
    const v = await visit({ viewport: { width: 1000, height: 640 } }, 'en');
    const { page, press, errors } = v;
    await page.route('**/planet/**', (r) => r.fulfill({ status: 404, body: '' }));
    await page.evaluate(() => (window.setTimeout = ((s) => (f, ms, ...a) => s(f, Math.min(ms, 50), ...a))(window.setTimeout)));
    await press(button(page, 'The planet'));
    await button(page, 'The planet did not arrive. Try again').waitFor({ timeout: 60000 });
    check(!(await page.evaluate(() => window.__ARRAKIS__.charted)), 'the planet did not arrive: one is told, and stays in the visit');
    await page.unroute('**/planet/**');
    await page.route('**/planet/pole*', (r) => r.fulfill({ status: 404, body: '' }));
    await open(v, 'The planet did not arrive. Try again');
    check(true, 'asked for again, it comes');
    await press(page.locator('[data-region=pole]'));
    await page.getByText('This region did not arrive. Try again.').waitFor({ timeout: 60000 });
    check((await page.locator('.chart-all').count()) === 1, 'a region did not arrive: one is told, and stays above the planet');
    await page.unroute('**/planet/pole*');
    await press(page.locator('[data-region=pole]'));
    await over(page);
    check(true, 'asked for again, it comes too');
    errors.splice(0, errors.length, ...errors.filter((e) => !/404/.test(e)));
    return v;
  },
};

await Promise.all(
  Object.entries(parts)
    .filter(([name]) => !only || name === only)
    .map(async ([name, part]) => {
      try {
        const { errors, page } = await part();
        check(errors.length === 0, `${name}: nothing went wrong on the page${errors.length ? `:\n${errors.join('\n')}` : ''}`);
        await page.close();
      } catch (e) {
        check(false, `${name}: ${e.message}`);
      }
    }),
);
await browser.close();
console.log(failed ? `${failed} failed` : 'all good');
process.exit(failed ? 1 : 0);
