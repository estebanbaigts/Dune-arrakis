// Loading, on a good and on a bad connection: lost requests, error pages, downloads cut halfway or
// that fall silent, a missing file, a graphics card that gives up.
//   npm run build && npx vite preview --port 4173 &   then   npm run test:loading [http://127.0.0.1:4173/] [part of a scenario's name]
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://127.0.0.1:4173/';
const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'output');
mkdirSync(out, { recursive: true });
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const COMPUTER = { viewport: { width: 1440, height: 900 } };
const WORLD = /\/assets\/(packs|light|models|textures)\//;
/** true once the desert is there, false as soon as the page gives up */
const ready = (page) => page.waitForFunction(() => (window.__ARRAKIS__?.diagnostics.ready ? 'yes' : document.querySelector('[role=alert]') && 'no'), null, { timeout: 60000 }).then(async (v) => (await v.jsonValue()) === 'yes', () => false);
const complete = (page) => page.waitForFunction(() => window.__ARRAKIS__?.diagnostics.complete, null, { timeout: 60000 }).then(() => true, () => false);
const alertOf = (page) => page.evaluate(() => document.querySelector('[role=alert]')?.innerText.replace(/\s+/g, ' ') ?? '');
const rest = (page) => page.evaluate(() => window.__ARRAKIS__.stop());

async function visit(name, scenario) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const context = await browser.newContext(name.includes('computer') ? COMPUTER : PHONE);
  const page = await context.newPage();
  page.on('pageerror', (e) => check(false, `${name}: ${e}`));
  await scenario(page, context);
  await browser.close();
}

/** Everything travels in the packs, whatever the device. */
async function together(page) {
  const asked = [];
  page.on('request', (r) => WORLD.test(r.url()) && asked.push(r.url().split('/assets/')[1]));
  await page.goto(url);
  await ready(page);
  await rest(page);
  const early = asked.filter((f) => f.startsWith('packs/opening')).length;
  const whole = await complete(page);
  const alone = asked.filter((f) => !f.startsWith('packs/'));
  const { device } = await page.evaluate(() => ({ device: innerWidth < 600 ? 'phone' : 'computer' }));
  check(whole && early > 0 && !alone.length, `${device}: ${early} downloads before the first picture, ${asked.length} in all${alone.length ? `, OUTSIDE OF THE PACKS (npm run assets:packs): ${alone.join(' ')}` : ''}`);
}

/** The built site, served badly: `way` says what becomes of the nth request for a file. */
async function badServer(way) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg' };
  const seen = new Map();
  const server = createServer((request, response) => {
    const name = request.url.split('?')[0].replace(/\/$/, '/index.html');
    const file = join(here, '../dist', name);
    if (!existsSync(file)) return response.writeHead(404).end();
    const data = readFileSync(file);
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    const w = way(name, n);
    response.writeHead(200, { 'Content-Type': types[extname(name)] ?? 'application/octet-stream', 'Content-Length': data.length });
    if (w === 'cut') return response.write(data.subarray(0, data.length * 0.6), () => setTimeout(() => response.destroy(), 200));
    if (w === 'silent') return response.write(data.subarray(0, data.length * 0.3));
    response.end(data);
  });
  await new Promise((go) => server.listen(0, '127.0.0.1', go));
  return { url: `http://127.0.0.1:${server.address().port}/`, seen, close: () => (server.closeAllConnections(), server.close()) };
}

const scenarios = {
  'a phone': together,
  'a computer': together,

  // the first request for every file goes wrong, each in its own way
  async 'every file fails once'(page) {
    const asked = new Map();
    await page.route(WORLD, (route) => {
      const u = route.request().url();
      const n = (asked.get(u) ?? 0) + 1;
      asked.set(u, n);
      if (n > 1) return route.continue();
      const way = asked.size % 4;
      if (way === 0) return route.abort('connectionreset');
      if (way === 1) return route.fulfill({ status: 404, body: '' });
      if (way === 2) return route.fulfill({ status: 429, body: 'too many requests' });
      return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Sign in</title>' });
    });
    await page.goto(url);
    check(await ready(page), `every file fails once: the desert opens all the same ${await alertOf(page)}`);
    await rest(page);
    check(await complete(page), `every file fails once: the rest arrives too (${asked.size} files asked twice)`);
  },

  async 'downloads cut halfway, then silent'(page) {
    const server = await badServer((name, n) => (!name.includes('/packs/') ? 'whole' : ['cut', name.includes('opening-phone') ? 'silent' : 'cut'][n - 1] ?? 'whole'));
    await page.goto(server.url);
    check(await ready(page), `downloads cut halfway, then silent: the desert opens all the same ${await alertOf(page)}`);
    await rest(page);
    const alone = [...server.seen.keys()].filter((n) => /\/assets\/(light|models|textures)\//.test(n)).length;
    check(await complete(page), `downloads cut halfway, then silent: the rest arrives too (${alone} files asked outside of the packs)`);
    server.close();
  },

  async 'packs that never arrive'(page) {
    await page.route(/\/packs\//, (route) => route.fulfill({ status: 503, body: '' }));
    await page.goto(url);
    check(await ready(page), `packs that never arrive: the files are read one by one ${await alertOf(page)}`);
  },

  async 'a file that never arrives'(page) {
    let gone = true;
    await page.route(/opening-phone|erg_2_2_lod\d\.glb/, (route) => (gone ? route.fulfill({ status: 503, body: '' }) : route.continue()));
    await page.goto(url);
    const said = await page.waitForSelector('[role=alert]', { timeout: 60000 }).then((el) => el.innerText(), () => '');
    check(/did not arrive/.test(said) && /erg_2_2_lod\d\.glb: error 503/.test(said), `a file that never arrives: the page says which one (${said.replaceAll('\n', ' | ')})`);
    await page.screenshot({ path: join(out, 'loading_failed.png') });
    gone = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    check(await ready(page), `a file that never arrives: "Try again" opens the desert once it is back ${await alertOf(page)}`);
    check((await page.locator('[role=alert]').count()) === 0, 'a file that never arrives: the message is gone');
  },

  async 'connection lost after the opening'(page, context) {
    await page.goto(url);
    await ready(page);
    await rest(page);
    await context.setOffline(true);
    await page.waitForTimeout(4000);
    const early = await page.evaluate(() => window.__ARRAKIS__.diagnostics.complete);
    await context.setOffline(false);
    check(!early && (await complete(page)), 'connection lost after the opening: the rest arrives when it comes back');
  },

  async 'graphics card taken back'(page) {
    await page.goto(url);
    await ready(page);
    await page.evaluate(() => {
      window.before = window.__ARRAKIS__;
      window.scrollTo(0, 0.5 * (document.documentElement.scrollHeight - innerHeight));
      document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext();
    });
    const back = await page.waitForFunction(() => window.__ARRAKIS__ !== window.before && window.__ARRAKIS__.diagnostics.ready, null, { timeout: 60000 }).then(() => true, () => false);
    await rest(page);
    const at = await page.evaluate(() => window.__ARRAKIS__.goal);
    check(back && Math.abs(at - 0.5) < 0.02, `graphics card taken back: the desert starts again at the same place (${at.toFixed(2)})`);
  },
};

// one after the other: four software renderers at once would starve one another
for (const [name, scenario] of Object.entries(scenarios)) if (!process.argv[3] || name.includes(process.argv[3])) await visit(name, scenario);
process.exit(failed ? 1 : 0);
