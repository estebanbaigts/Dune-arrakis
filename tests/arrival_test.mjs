// Arrival, tested in a real browser, on a computer and on a phone.
//   npm run build && npx vite preview --port 4173 &   then   npm run test:arrival [http://127.0.0.1:4173/] [desktop|phone]
// Pictures go to tests/output/. Rendering is done by SwiftShader (a processor
// imitating a graphics card): it proves what is drawn, never how fast it runs.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://127.0.0.1:4173/';
const out = join(dirname(fileURLToPath(import.meta.url)), 'output');
mkdirSync(out, { recursive: true });

const only = process.argv[3];
const VIEWS = [
  { name: 'desktop', width: 1440, height: 900, phone: false },
  { name: 'phone', width: 390, height: 844, phone: true },
].filter((v) => !only || v.name === only);
const STOPS = [0, 0.08, 0.3, 0.5, 0.62, 0.72, 0.8, 0.9, 1];
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

async function visit(browser, view) {
  const page = await browser.newPage({
    viewport: { width: view.width, height: view.height },
    deviceScaleFactor: 1,
    hasTouch: view.phone,
    isMobile: view.phone,
  });
  const errors = [];
  let bytes = 0;
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('response', async (r) => {
    if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`);
    bytes += Number(r.headers()['content-length'] ?? 0);
  });
  await page.goto(`${url}?res=max`);
  await page.waitForFunction(() => window.__ARRAKIS__?.diagnostics.ready, null, { timeout: 60000 });
  const opening = bytes;
  await page.evaluate(() => window.__ARRAKIS__.stop());
  await page.waitForFunction(() => window.__ARRAKIS__.diagnostics.complete, null, { timeout: 60000 });
  return { page, errors, opening, total: () => bytes };
}

/** Fingerprint of the drawing itself, every pixel of it, without the texts laid over it. */
const pixels = (page, progress) =>
  page.evaluate((p) => {
    const x = window.__ARRAKIS__;
    x.seek(p, 7, 1, 3);
    const c = document.createElement('canvas');
    c.width = x.canvas.width;
    c.height = x.canvas.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(x.canvas, 0, 0);
    const words = new Uint32Array(g.getImageData(0, 0, c.width, c.height).data.buffer);
    let h = 2166136261;
    for (const w of words) h = Math.imul(h ^ w, 16777619) >>> 0;
    return h;
  }, progress);

/** Letters of the header whose contrast with the picture is under 3 on more than 60 % of their surface. */
const hardToRead = () => {
  const x = window.__ARRAKIS__;
  const { canvas } = x;
  const c = document.createElement('canvas');
  [c.width, c.height] = [canvas.width, canvas.height];
  const g = c.getContext('2d', { willReadFrequently: true });
  x.state.dawn = 1; // the opening sunrise may still be running
  x.draw(7, 1);
  g.drawImage(canvas, 0, 0);
  const light = (r, v, b) => {
    const f = (n) => ((n /= 255) <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(v) + 0.0722 * f(b);
  };
  const k = canvas.width / canvas.clientWidth;
  return [...document.querySelectorAll('header [data-ink]')].filter((el) => {
    const box = el.getBoundingClientRect();
    const ink = light(...getComputedStyle(el).color.match(/[\d.]+/g).slice(0, 3).map(Number));
    // the pixels whose centre lies in the box: a letter is only a few pixels wide
    const [x0, x1, y0, y1] = [box.left, box.right, box.top + 0.17 * box.height, box.bottom - 0.17 * box.height].map((v) => Math.round(v * k));
    const d = g.getImageData(x0, y0, x1 - x0, y1 - y0).data;
    let bad = 0;
    for (let i = 0; i < d.length; i += 4) {
      const back = light(d[i], d[i + 1], d[i + 2]);
      if ((Math.max(ink, back) + 0.05) / (Math.min(ink, back) + 0.05) < 3) bad++;
    }
    return bad > 0.6 * (d.length / 4);
  }).map((el) => el.dataset.ink || 'sound wave');
};

async function run(view) {
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const { page, errors, opening, total } = await visit(browser, view);
  const seek = (p, time = 7, dawn = 1) => page.evaluate(([a, b, c]) => window.__ARRAKIS__.seek(a, b, c, 3), [p, time, dawn]);
  // the walk, stop by stop: the camera never goes under the sand nor into the stone
  const unread = [];
  for (const p of STOPS) {
    await seek(p);
    await page.waitForFunction(() => !window.__ARRAKIS__.reading, null, { timeout: 10000 });
    await page.waitForTimeout(420); // colour of the header settles
    unread.push(...(await page.evaluate(hardToRead)).map((t) => `${t} at ${p}`));
    await page.screenshot({ path: join(out, `arrival_${view.name}_${String(Math.round(p * 100)).padStart(3, '0')}.png`) });
  }
  check(unread.length === 0, `${view.name}: the header reads at every stop (${unread.join(', ') || 'contrast above 3 everywhere'})`);
  const clearance = await page.evaluate(() => {
    const x = window.__ARRAKIS__;
    let lowest = Infinity;
    for (let i = 0; i <= 200; i++) {
      x.arrival.pose(i / 200, x.camera);
      const c = x.camera.position;
      lowest = Math.min(lowest, c.y - x.relief.height(c.x, c.z));
    }
    return lowest;
  });
  check(clearance > 0.9, `${view.name}: the camera stays above the sand (lowest ${clearance.toFixed(2)} m)`);
  // nor through a fallen block, and no stone shows its underside
  const beside = await page.evaluate(() => {
    const x = window.__ARRAKIS__;
    const blocks = x.stones.fallen.filter((f) => !x.stones.fine.includes(f.mesh)).flatMap((f) => f.blocks);
    let closest = Infinity;
    for (let i = 0; i <= 400; i++) {
      x.arrival.pose(i / 400, x.camera);
      for (const b of blocks) closest = Math.min(closest, x.camera.position.distanceTo(b.position) - Math.hypot(...b.size));
    }
    let gap = Infinity; // of the lowest points of each stone under the sand
    x.stones.holders.forEach((h, k) => {
      const mesh = x.stones.fine[0]?.parent === h ? x.stones.fine[0] : x.stones.letters[k];
      const at = mesh.geometry.getAttribute('position');
      const m = mesh.matrix.clone().premultiply(h.matrixWorld);
      const v = h.position.clone();
      const base = [];
      for (let i = 0; i < at.count; i++) {
        v.fromBufferAttribute(at, i).applyMatrix4(m);
        base.push([v.x, v.y, v.z]);
      }
      const low = base.reduce((a, b) => Math.min(a, b[1]), Infinity) + 0.5;
      for (const [a, b, c] of base) if (b < low) gap = Math.min(gap, x.relief.height(a, c) - b);
    });
    return { blocks: blocks.length, closest, gap };
  });
  check(beside.closest > 1.5, `${view.name}: the camera passes beside the ${beside.blocks} fallen blocks (closest ${beside.closest.toFixed(1)} m)`);
  check(beside.gap > 0, `${view.name}: the stones are rooted in the sand (at least ${beside.gap.toFixed(1)} m deep)`);
  // same scroll, same picture, whichever way one comes from
  const first = await pixels(page, 0.4);
  const other = await pixels(page, 1);
  await pixels(page, 0.1);
  check(other !== first && (await pixels(page, 0.4)) === first, `${view.name}: going back and forth gives the same picture`);
  // each picture completes the previous ones: walking must leave no trail
  const trail = await page.evaluate(() => {
    const x = window.__ARRAKIS__;
    const c = document.createElement('canvas');
    c.width = 480;
    c.height = Math.round((480 * x.canvas.height) / x.canvas.width);
    const g = c.getContext('2d', { willReadFrequently: true });
    const grab = () => (g.drawImage(x.canvas, 0, 0, c.width, c.height), g.getImageData(0, 0, c.width, c.height).data);
    x.seek(0.3, 9, 1, 2);
    for (let i = 1; i <= 8; i++) {
      x.state.progress = 0.3 + 0.004 * i;
      x.draw(9, 1);
    }
    const walked = grab();
    x.seek(0.332, 9, 1, 8);
    const exact = grab();
    let sum = 0;
    for (let i = 0; i < exact.length; i++) if (i % 4 < 3) sum += Math.abs(exact[i] - walked[i]);
    return sum / (exact.length * 0.75);
  });
  check(trail < 4, `${view.name}: no trail behind what moves (${trail.toFixed(1)} levels out of 255 from the exact picture)`);
  // texts follow the scroll
  const shown = async () => page.evaluate(() => ['.opening', '.chapter'].map((q) => Number(getComputedStyle(document.querySelector(q)).opacity)));
  await seek(0);
  check((await shown()).join() === '1,0', `${view.name}: the signature is there at the start`);
  await seek(1);
  check((await shown()).join() === '0,1', `${view.name}: the second scene is announced at the end`);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  check(wide, `${view.name}: nothing overflows sideways`);
  check(errors.length === 0, `${view.name}: no error (${[...new Set(errors)].slice(0, 3).join(' | ') || 'none'})`);
  const d = await page.evaluate(() => ({ ...window.__ARRAKIS__.diagnostics }));
  await browser.close();
  return {
    view: view.name, opening_MB: +(opening / 1048576).toFixed(1), total_MB: +(total() / 1048576).toFixed(1),
    drawCalls: d.drawCalls, triangles: d.triangles, renderer: d.gpu,
  };
}

const report = await Promise.all(VIEWS.map(run));
writeFileSync(join(out, 'arrival_report.json'), JSON.stringify({ date: new Date().toISOString(), failures, report }, null, 1));
console.table(report.map(({ renderer, ...r }) => r));
console.log(`drawn by ${report[0].renderer}`);
process.exit(failures.length ? 1 : 0);
