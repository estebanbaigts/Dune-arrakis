// Two people who speak to each other, each with a microphone that is a file: a computer and a phone, in one desert.
// The microphone stays closed until one asks for it; the voices go straight from one to the other, well heard close by, not at
// all far away; one sees who speaks; what lives under the sand hears it too. Then a browser that asks first, and one that refuses.
//   npm run build && npx vite preview --port 4173 &   and   npm --prefix server run dev &
//   then   npm run test:voice [http://127.0.0.1:4173/] [speak|asks|refuses]
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { still } from './still.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://127.0.0.1:4173/';
const only = process.argv[3];
const out = join(dirname(fileURLToPath(import.meta.url)), 'output');
mkdirSync(out, { recursive: true });
const PATIENCE = 180000;
/** What is there within a picture or two: a machine without a graphics card may take ten seconds for one of them. */
const SLOW = 60000;
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};
const errors = [];
const start = Date.now();
const lap = () => `${((Date.now() - start) / 1000).toFixed(0)} s`;

/** Something like a voice: a throat, two moving vowels, syllables. Six seconds, over and over. */
function voice() {
  const [rate, seconds] = [48000, 6];
  const n = rate * seconds;
  const wav = Buffer.alloc(44 + 2 * n);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + 2 * n, 4);
  wav.write('WAVEfmt ', 8);
  [[16, 16], [24, rate], [28, 2 * rate], [40, 2 * n]].forEach(([at, v]) => wav.writeUInt32LE(v, at));
  [[20, 1], [22, 1], [32, 2], [34, 16]].forEach(([at, v]) => wav.writeUInt16LE(v, at));
  wav.write('data', 36);
  let turns = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const wave = (hz, at = 0) => Math.sin(2 * Math.PI * hz * t + at);
    const f = 118 * (1 + 0.12 * wave(0.7) + 0.02 * wave(5));
    turns += f / rate;
    let v = 0;
    for (let h = 1; h < 28; h++) {
      const near = [[500 + 250 * wave(1.3), 90, 1], [1500 + 500 * wave(0.9, 1), 130, 0.5], [2500, 200, 0.33]].reduce((s, [c, w, k]) => s + k / (1 + ((h * f - c) / w) ** 2), 0);
      v += (near * Math.sin(2 * Math.PI * h * turns)) / Math.sqrt(h);
    }
    wav.writeInt16LE(Math.max(-32000, Math.min(32000, 9000 * v * Math.max(0, wave(2.1)) ** 0.6)), 44 + 2 * i);
  }
  const path = join(out, 'voice.wav');
  writeFileSync(path, wav);
  return path;
}

const GPU = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const MIC = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${voice()}`];
const until = (page, what, arg, timeout = PATIENCE) => page.waitForFunction(what, arg, { timeout, polling: 100 }).then(() => true, () => false);

/** Someone in that desert, on their feet. */
async function come(browser, code, name, device) {
  const context = await browser.newContext(device);
  await still(context);
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${name}: ${m.text().slice(0, 300)}`));
  await page.addInitScript(() => {
    window.asked = 0;
    // the hint does not stay: a slow machine may look too late
    new MutationObserver(() => (window.told ||= document.querySelector('.speak')?.textContent ?? '')).observe(document, { subtree: true, childList: true });
    const media = navigator.mediaDevices;
    if (!media) return;
    const get = media.getUserMedia.bind(media);
    media.getUserMedia = (what) => (window.asked++, get(what));
  });
  await page.goto(`${url}?lang=en&clock=0&salon=${code}&rooms#play`);
  await until(page, () => document.querySelector('.ways button') && !document.querySelector('.ways button:disabled'));
  await page.getByRole('button', { name: 'Play with friends' }).click();
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Enter together' }).click();
  await until(page, () => window.__ARRAKIS__.playing);
  await page.evaluate(() => {
    const { journey } = window.__ARRAKIS__;
    journey.hurry();
    // a voice from a file never stops: it would bring the Gouffre in the middle of all this
    Object.defineProperty(journey.tremor, 'most', { get: () => 0.3, set() {} });
  });
  await until(page, () => window.__ARRAKIS__.journey.mode === 'walking');
  return page;
}
const code = () => `voice${Math.random().toString(36).slice(2, 7).replace(/[^a-z0-9]/g, 'x').padEnd(5, 'x')}`;
/** One's own microphone, and what one hears. */
const mine = (page) => page.evaluate(() => {
  const { lines, speech } = window.__VOICES__;
  const [other] = speech.others.values();
  return { mic: speech.mic, asked: window.asked, live: speech.stream?.getAudioTracks()[0]?.readyState ?? 'none', lines: lines.lines.size, open: lines.open, gain: other?.loud.gain.value ?? 0, sends: [...lines.lines.values()].some((l) => l.carries) };
});
const hears = (page, yes = true, timeout = SLOW) => until(page, (yes) => [...window.__ARRAKIS__.company.guests.keys()].some((id) => window.__VOICES__.speech.speaks(id)) === yes, yes, timeout);
/** A short touch of a key: down and up are sent together, however slowly this machine draws. */
const touch = (page, key) => Promise.all([page.keyboard.down(key), page.keyboard.up(key)]);
const mic = (page, state) => until(page, (state) => window.__VOICES__.speech.mic === state, state, SLOW);

/** They speak. */
async function speak() {
  const browser = await chromium.launch({ args: [...GPU, ...MIC] });
  const salon = code();
  const [computer, phone] = await Promise.all([
    come(browser, salon, 'Nour', { viewport: { width: 640, height: 400 }, permissions: ['microphone'] }),
    come(browser, salon, 'Ilan', { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true, permissions: ['microphone'] }),
  ]);
  const some = () => [...window.__ARRAKIS__.company.guests.values()].some((g) => g.shown);
  check((await until(computer, some)) && (await until(phone, some)), `two are there (${lap()})`);
  /** The phone stands that many metres from the computer, which looks at it. */
  const apart = async (metres) => {
    const [x, z] = await computer.evaluate(() => window.__ARRAKIS__.journey.walker.position.toArray().filter((_, i) => i !== 1));
    await phone.evaluate(([x, z]) => window.__ARRAKIS__.journey.walker.place(x, z), [x + metres, z]);
    await until(computer, (m) => { const { journey, company } = window.__ARRAKIS__; const [v] = company.voiced(journey); return v && Math.abs(v.away - m) < 0.1 * m + 2; }, metres);
    await computer.evaluate(() => Object.assign(window.__ARRAKIS__.journey, { azimuth: Math.PI / 2, pitch: 0 }));
  };
  await apart(8);
  let [a, b] = [await mine(computer), await mine(phone)];
  check(a.asked + b.asked === 0 && a.lines + b.lines === 0, 'nobody’s microphone is asked for, and no line is open, before one wants to speak');
  check(await computer.evaluate(() => window.told?.includes('Speak into the microphone')), 'one is told the key');

  // ---- a short touch: it stays open
  await touch(computer, 'KeyB');
  await mic(computer, 'open');
  await computer.waitForTimeout(3000);
  [a, b] = [await mine(computer), await mine(phone)];
  check(a.lines + b.lines === 0 && b.asked === 0, 'no line with whoever has not opened their own microphone: neither learns the other’s address');
  // the other opens theirs once, and closes it: from then on they hear
  const bubble = () => phone.getByRole('button', { name: /(Speak into|Close) the microphone/ });
  await bubble().tap();
  await mic(phone, 'open');
  await bubble().tap();
  await mic(phone, 'off');
  check(await hears(phone), `one speaks, and the other hears it (${lap()})`);
  [a, b] = [await mine(computer), await mine(phone)];
  check(a.open === 1 && b.open === 1 && b.mic === 'off', 'on one line, and whoever listens has their microphone closed');
  check(b.gain > 1.3, `well heard, 8 m away (${b.gain.toFixed(2)})`);
  await phone.evaluate(() => {
    const { journey, company } = window.__ARRAKIS__;
    const { above } = [...company.guests.values()][0];
    journey.azimuth = Math.atan2(above.x - journey.walker.position.x, journey.walker.position.z - above.z);
    journey.pitch = 0;
  });
  check(await until(phone, () => document.querySelector('.names p.is-heard:not(.is-out)')?.textContent.includes('Nour'), null, SLOW), 'one sees who speaks');
  await phone.screenshot({ path: join(out, 'voice_heard.png') });
  check(await until(computer, () => window.__ARRAKIS__.journey.tremor.voice > 0.2 && document.querySelector('.speak.is-open')?.textContent.includes('Microphone open'), null, SLOW), 'one sees that one’s own microphone is open');
  await computer.keyboard.down('Tab');
  check(await until(computer, () => document.querySelector('.roll li:first-child :is(.waves, .mouth)') && !document.querySelector('.roll li:nth-child(2) :is(.waves, .mouth)'), null, SLOW), 'and the list says whose is');
  await computer.screenshot({ path: join(out, 'voice_list.png') });
  await computer.keyboard.up('Tab');
  await phone.evaluate(() => (window.__ARRAKIS__.journey.azimuth += Math.PI));
  check(await until(phone, () => document.querySelector('.names p.is-heard.is-out'), null, SLOW), 'who speaks behind one is shown at the border');

  // ---- the ear under the sand
  const heed = () => computer.evaluate(() => window.__ARRAKIS__.journey.tremor.heed);
  const before = await heed();
  check(await until(computer, (h) => window.__ARRAKIS__.journey.tremor.heed > h + 0.04, before, 60000), 'whoever speaks without end is heard under the sand, even standing still');

  // ---- far away
  await apart(150);
  await phone.waitForTimeout(1500);
  const faint = (await mine(phone)).gain;
  await apart(330);
  await until(phone, () => [...window.__VOICES__.speech.others.values()][0].loud.gain.value < 0.005, null, SLOW);
  const { gain: gone } = await mine(phone);
  check(faint > 0.05 && faint < 0.6 && gone < 0.005, `faint at 150 m (${faint.toFixed(2)}), nothing at 330 m`);
  // counted in pictures: without a graphics card one of them may take ten seconds
  const after = await computer.evaluate(() => new Promise((done) => {
    let pictures = 0;
    const look = () => {
      if (![...window.__VOICES__.lines.lines.values()].some((l) => l.carries)) done(pictures);
      else if (++pictures > 4) done(Infinity);
      else requestAnimationFrame(look);
    };
    look();
  }));
  check(after < 3, `where nobody hears it, a voice is not even sent (${after} pictures later)`);
  await apart(8);
  check(await hears(phone), 'closer again, one hears them again');

  // ---- closed
  await touch(computer, 'KeyB');
  check((await mic(computer, 'off')) && (await hears(phone, false)), 'the same key closes it');
  await computer.keyboard.down('KeyB');
  await mic(computer, 'open');
  await computer.waitForTimeout(900);
  const held = (await mine(computer)).mic;
  await computer.keyboard.up('KeyB');
  check(held === 'open' && (await mic(computer, 'off')), 'held, it is open as long as it is held');
  check(await until(computer, () => window.__VOICES__.speech.stream === null, null, SLOW), 'then it goes back to the machine');

  // ---- the other way
  await phone.getByRole('button', { name: 'Speak into the microphone' }).tap();
  check((await mic(phone, 'open')) && (await hears(computer)), 'a thumb opens it too, and the first one hears');
  await phone.screenshot({ path: join(out, 'voice_phone.png') });
  await phone.getByRole('button', { name: 'Pause' }).tap();
  check((await until(phone, () => window.__VOICES__.speech.stream === null, null, 10000)) && (await mine(phone)).mic === 'off', 'a pause closes it at once');
  await phone.getByRole('button', { name: 'Back to the journey' }).click();
  check(await until(computer, () => window.__VOICES__.lines.lines.size === 0, null, 30000), `who leaves is no longer on the line (${lap()})`);
  await browser.close();
}

/** The browser has never been asked; then it says yes, or no. */
async function first(refuses) {
  const browser = await chromium.launch({ args: refuses ? GPU : [...GPU, ...MIC] });
  const page = await come(browser, code(), 'Nour', { viewport: { width: 480, height: 320 } });
  await page.evaluate((refuses) => {
    const media = navigator.mediaDevices;
    const get = media.getUserMedia;
    window.asks = null;
    media.getUserMedia = async (what) => {
      await new Promise((go) => (window.asks = go)); // someone thinks it over
      if (refuses) throw new DOMException('no', 'NotAllowedError');
      return get(what);
    };
    window.__VOICES__.speech.allowed = false;
  }, refuses);
  await touch(page, 'KeyB');
  const waits = await until(page, () => window.asks && window.__ARRAKIS__.paused && !document.pointerLockElement && !document.querySelector('.pause'), null, SLOW);
  check(waits && (refuses || (await page.locator('.speak').textContent()).includes('Your browser asks')), `the first time the browser asks: the mouse is free, the desert waits (${lap()})`);
  await page.evaluate(() => window.asks());
  if (refuses) check(await until(page, () => document.querySelector('.news')?.textContent.startsWith('The browser refuses the microphone'), null, SLOW), 'it refuses: one is told why nobody hears');
  else check(await mic(page, 'open'), 'it agrees: the microphone is open');
  check(await until(page, () => !window.__ARRAKIS__.paused && window.__ARRAKIS__.playing, null, SLOW), 'and one goes on');
  await page.keyboard.down('KeyW');
  check(await until(page, () => window.__ARRAKIS__.journey.report.speed > 1, null, 30000), 'with one’s hands on the keys');
  await page.keyboard.up('KeyW');
  await browser.close();
}

const parts = { speak, asks: () => first(false), refuses: () => first(true) };
for (const [name, go] of Object.entries(parts)) if (!only || only === name) await go();
check(errors.length === 0, `no error${errors.length ? `: ${[...new Set(errors)].slice(0, 4).join(' | ')}` : ''}`);
console.log(failed ? `${failed} FAILED` : `all good, ${lap()}`);
process.exit(failed ? 1 : 0);
