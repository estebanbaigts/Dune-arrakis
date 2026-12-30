// Decides which files travel together. Opens the site as `npm run dev` serves it (file by
// file, without packs), once as a phone and once as a computer, notes what each one asks
// for and in which order, and writes packs.json. To run again when a file of the world comes,
// goes or changes its name; the loading test fails if it was forgotten.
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

/** What the first picture does without: the gate up close, the far country; then the ornithopter and the sounds; then what lives under the sand; then the two machines one rides; then the two ships; then what digs it; then the spice from very near; last, the rock the Fremen live in. */
const LATER = ['models/letters/gate.glb', 'models/erg/erg_horizon.glb'];
const PLAY = /^(models\/martinet|sound)/;
const DEEP = /^models\/gouffre/;
const RIDES = /^models\/rides/;
const SHIPS = /^models\/ships/;
const TOIL = /^models\/harvester/;
const GRAINS = /^models\/spice/;
const SIETCH = /^(models\/sietch|textures\/rock\/sietch)/;

const asked = {};
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const [device, options] of Object.entries(devices)) {
  const page = await browser.newPage(options);
  const files = [];
  page.on('request', (r) => {
    const name = r.url().match(/\/assets\/((?:light|models|textures|sound)\/[^?]+)/)?.[1];
    if (name && !files.includes(name)) files.push(name);
  });
  await page.goto(`${url}?lang=en`);
  await page.waitForFunction(() => window.__ARRAKIS__?.diagnostics.ready);
  await page.evaluate(() => window.__ARRAKIS__.stop());
  await page.waitForFunction(() => window.__ARRAKIS__.diagnostics.complete, null, { timeout: 120000 });
  // the ornithopter follows by itself, then the Gouffre, the machines one rides, the ships, the harvester, the spice and the sietch
  await page.waitForFunction(() => window.__ARRAKIS__.site, null, { timeout: 400000 });
  await page.waitForLoadState('networkidle');
  const when = (f) => (PLAY.test(f) ? 'play' : DEEP.test(f) ? 'deep' : RIDES.test(f) ? 'rides' : SHIPS.test(f) ? 'ships' : TOIL.test(f) ? 'toil' : GRAINS.test(f) ? 'grains' : SIETCH.test(f) ? 'sietch' : LATER.includes(f) ? 'rest' : 'opening');
  asked[device] = Object.groupBy(files, when);
  asked[device].play.sort();
  await page.close();
}
await browser.close();

const { phone, computer } = asked;
const shared = (when) => {
  const both = phone[when].filter((f) => computer[when].includes(f));
  const own = (list) => list.filter((f) => !both.includes(f));
  return { both, phone: own(phone[when]), computer: own(computer[when]) };
};
const plan = { opening: shared('opening'), rest: shared('rest'), play: shared('play'), deep: shared('deep'), rides: shared('rides'), ships: shared('ships'), toil: shared('toil'), grains: shared('grains'), sietch: shared('sietch') };
for (const [when, by] of Object.entries(plan))
  for (const [device, files] of Object.entries(by)) {
    const size = files.reduce((n, f) => n + statSync(join(here, '../../public/assets', f)).size, 0);
    console.log(`${when} ${device}: ${files.length} files, ${(size / 1e6).toFixed(2)} MB`);
  }
writeFileSync(join(here, 'packs.json'), JSON.stringify(plan, null, 1) + '\n');
