// Decides which files travel together. Opens the site as `npm run dev` serves it (file by
// file, without packs), once as a phone and once as a computer, notes what each one asks
// for and in which order, and writes packs.json. To run again when the camera takes another
// route or when the pieces of terrain change; the loading test fails if it was forgotten.
//   npm run dev &   then   npm run assets:packs [http://127.0.0.1:5173/]
import { createRequire } from 'node:module';
import { statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://127.0.0.1:5173/';
const here = dirname(fileURLToPath(import.meta.url));
const devices = {
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  computer: { viewport: { width: 1440, height: 900 } },
};

const asked = {};
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const [device, options] of Object.entries(devices)) {
  const page = await browser.newPage(options);
  const files = [];
  page.on('request', (r) => {
    const name = r.url().match(/\/assets\/((?:light|models|textures)\/[^?]+)/)?.[1];
    if (name && !files.includes(name)) files.push(name);
  });
  await page.goto(url);
  await page.waitForFunction(() => window.__ARRAKIS__?.diagnostics.ready);
  await page.evaluate(() => window.__ARRAKIS__.stop());
  await page.waitForFunction(() => window.__ARRAKIS__.diagnostics.complete, null, { timeout: 120000 });
  // the page knows itself what the first picture waits for
  const rest = new Set(await page.evaluate(() => window.__ARRAKIS__.erg.jobs.filter((j) => !j.first).map((j) => `models/erg/${j.file}`)));
  rest.add('models/letters/gate.glb');
  asked[device] = { opening: files.filter((f) => !rest.has(f)), rest: files.filter((f) => rest.has(f)) };
  await page.close();
}
await browser.close();

const { phone, computer } = asked;
const both = phone.opening.filter((f) => computer.opening.includes(f));
const own = (list) => list.filter((f) => !both.includes(f));
const plan = {
  opening: { both, phone: own(phone.opening), computer: own(computer.opening) },
  rest: { phone: phone.rest, computer: computer.rest },
};
for (const [when, by] of Object.entries(plan))
  for (const [device, files] of Object.entries(by)) {
    const size = files.reduce((n, f) => n + statSync(join(here, '../../public/assets', f)).size, 0);
    console.log(`${when} ${device}: ${files.length} files, ${(size / 1e6).toFixed(2)} MB`);
  }
writeFileSync(join(here, 'packs.json'), JSON.stringify(plan, null, 1) + '\n');
