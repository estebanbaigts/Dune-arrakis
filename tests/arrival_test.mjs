// The guided visit, from the arrival to the ornithopter, tested in a real browser, on a computer and on a phone.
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
/** The window of a computer is drawn at half its definition: the page is the same, and a processor draws it four times faster. */
const VIEWS = [
  { name: 'desktop', width: 1440, height: 900, scale: 0.5, phone: false },
  { name: 'phone', width: 390, height: 844, scale: 1, phone: true },
].filter((v) => !only || v.name === only);
/** Places along the journey, in scenes: 0 the arrival, 1 the pass, 2 the ornithopter. */
const STOPS = [0, 0.08, 0.3, 0.5, 0.62, 0.72, 0.8, 0.9, 1, 1.35, 1.6, 1.8, 2];
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

async function visit(browser, view) {
  const page = await browser.newPage({
    viewport: { width: view.width, height: view.height },
    deviceScaleFactor: view.scale,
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
  await page.goto(`${url}?res=max&lang=en`); // the language is known: no door to open
  await page.waitForFunction(() => window.__ARRAKIS__?.diagnostics.ready, null, { timeout: 60000 });
  const opening = bytes;
  await page.evaluate(() => window.__ARRAKIS__.stop());
  await page.waitForFunction(() => window.__ARRAKIS__.craft, null, { timeout: 60000 });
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
  }).map((el) => el.dataset.ink);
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
    await page.waitForFunction(() => !window.__ARRAKIS__.reading, null, { timeout: 50000 }); // a picture takes seconds without a graphics card
    // the colour of the header settles, however long this machine takes for it
    await page.waitForFunction(() => document.querySelector('header').getAnimations({ subtree: true }).every((a) => a.playState !== 'running'), null, { timeout: 50000, polling: 60 });
    unread.push(...(await page.evaluate(hardToRead)).map((t) => `${t} at ${p}`));
    await page.screenshot({ path: join(out, `arrival_${view.name}_${String(Math.round(p * 100)).padStart(3, '0')}.png`) });
  }
  check(unread.length === 0, `${view.name}: the header reads at every stop (${unread.join(', ') || 'contrast above 3 everywhere'})`);
  const clearance = await page.evaluate(() => {
    const x = window.__ARRAKIS__;
    let lowest = Infinity;
    let before = null;
    let jump = 0;
    let turn = 0;
    for (let i = 0; i <= 2000; i++) {
      const p = i / 1000;
      if (p > 1) x.second.pose(p - 1, x.camera);
      else x.arrival.pose(p, x.camera);
      const c = x.camera.position.clone();
      lowest = Math.min(lowest, c.y - x.desert.land.height(c.x, c.z));
      if (before) {
        jump = Math.max(jump, c.distanceTo(before.c));
        turn = Math.max(turn, 2 * Math.acos(Math.min(1, Math.abs(x.camera.quaternion.dot(before.q)))) * 57.3);
      }
      before = { c, q: x.camera.quaternion.clone() };
    }
    // where the first scene hands the camera over to the second
    x.arrival.pose(1, x.camera);
    const [c, q, f] = [x.camera.position.clone(), x.camera.quaternion.clone(), x.camera.fov];
    x.second.pose(0, x.camera);
    const seam = [c.distanceTo(x.camera.position), 2 * Math.acos(Math.min(1, Math.abs(q.dot(x.camera.quaternion)))) * 57.3, Math.abs(f - x.camera.fov)];
    return { lowest, jump, turn, seam };
  });
  check(clearance.lowest > 0.9, `${view.name}: the camera stays above the sand (lowest ${clearance.lowest.toFixed(2)} m)`);
  check(clearance.jump < 2 && clearance.turn < 0.8, `${view.name}: it never jumps (for a thousandth of a scene, at most ${clearance.jump.toFixed(2)} m and ${clearance.turn.toFixed(2)}°)`);
  check(Math.max(...clearance.seam) < 0.03, `${view.name}: the second scene starts where the first one ends (${clearance.seam.map((v) => v.toFixed(3)).join(', ')})`);
  // the ornithopter is brought in where nobody can see it: with it or without it, the same picture
  const hidden = await page.evaluate(() => {
    const x = window.__ARRAKIS__;
    const c = document.createElement('canvas');
    [c.width, c.height] = [x.canvas.width, x.canvas.height];
    const g = c.getContext('2d', { willReadFrequently: true });
    const grab = (p, there) => {
      x.seek(p, 7, 1, 1);
      if (!there) {
        const { craft } = x;
        x.craft = null;
        x.solid.remove(craft.group);
        x.seek(p, 7, 1, 1);
        x.solid.add(craft.group);
        x.craft = craft;
      }
      g.drawImage(x.canvas, 0, 0);
      return g.getImageData(0, 0, c.width, c.height).data;
    };
    const apart = (p) => {
      const [a, b] = [grab(p, true), grab(p, false)];
      let n = 0;
      for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 6) n++;
      return n;
    };
    return { gate: apart(0.562), pass: apart(1) };
  });
  check(hidden.gate === 0 && hidden.pass > 200, `${view.name}: the ornithopter is never seen to appear (${hidden.gate} pixels of it when it is set down, ${hidden.pass} from the pass)`);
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
    // the ripples at one's feet go by at almost five metres per picture, and melt as they do for an eye: they are counted apart
    const feet = Math.round((2 / 3) * c.height) * c.width * 4;
    const [stray, count] = [[0, 0], [0, 0]];
    for (let i = 0; i < exact.length; i++) if (i % 4 < 3) {
      stray[i < feet ? 0 : 1] += Math.abs(exact[i] - walked[i]);
      count[i < feet ? 0 : 1]++;
    }
    return stray.map((v, k) => v / count[k]);
  });
  check(trail[0] < 2.5 && trail[1] < 25, `${view.name}: no trail behind what moves (${trail[0].toFixed(1)} levels out of 255 from the exact picture; ${trail[1].toFixed(1)} for the ripples at one’s feet)`);
  // texts follow the scroll
  const shown = async () => page.evaluate(() => [...document.querySelectorAll('.signature, .chapter')].map((el) => Number(getComputedStyle(el.closest('.veiled')).opacity)));
  await seek(0);
  check((await shown()).join() === '1,0,0', `${view.name}: the signature is there at the start`);
  await seek(1);
  check((await shown()).join() === '0,1,0', `${view.name}: the endless dunes are announced on the pass`);
  await seek(1.5);
  check((await shown()).join() === '0,0,0', `${view.name}: nothing is written on the way down`);
  await seek(2);
  check((await shown()).join() === '0,0,1', `${view.name}: the ornithopter is announced at its feet`);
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
