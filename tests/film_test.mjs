// The opening: nothing is asked, a film starts by itself, the worm swallows us while the desert loads, all is dark, then
// its mouth opens again and throws us out under the rising sun. On a computer, on a phone; with a slow line, with a browser that does not want to play it, without the
// film at all; for those who asked for less movement; and when the desert itself is missing. Then what a browser shows of
// the site in its tabs, and what a phone puts among its other icons.
//   npm run build && npx vite preview --port 4173 &   then   npm run test:film [http://127.0.0.1:4173/] [computer|phone|slow|refused|gone|stuck|calm|missing|icon ...]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://127.0.0.1:4173/';
const only = process.argv.slice(3);
const out = join(dirname(fileURLToPath(import.meta.url)), 'output');
mkdirSync(out, { recursive: true });
const PATIENCE = 60000;
const DESERT = /\/packs\/.*\.bin$/;
const FILM = /\/(wide|tall)-[^/]*\.(mp4|webm)$/;
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const until = (page, what, arg) => page.waitForFunction(what, arg, { timeout: PATIENCE, polling: 50 }).then(() => true, () => false);

/** In the page, before anything else: what the opening does, moment by moment; and no sound before a hand has touched the page, as in the browsers people have. */
function watch() {
  window.seen = { shapes: [], words: [], first: null, on: 0, over: 0, waits: 0, numbers: [], opens: 0, clears: 0, teeth: 0, thrown: false, exit: 0, running: 0, out: 0, heard: [], video: null };
  const Context = window.AudioContext;
  window.AudioContext = class extends Context {
    constructor(...a) {
      super(...a);
      if (!navigator.userActivation.hasBeenActive) void super.suspend();
    }
    resume() {
      return navigator.userActivation.hasBeenActive ? super.resume() : new Promise(() => {});
    }
  };
  const { start } = AudioBufferSourceNode.prototype;
  AudioBufferSourceNode.prototype.start = function (when, at) {
    const video = document.querySelector('.film video');
    if (video && this.buffer.duration > 8 && !this.loop) window.seen.heard.push([at, video.currentTime]);
    if (Math.abs(this.buffer.duration - 3.4) < 0.1 && !this.loop) window.seen.exit ||= performance.now();
    return start.call(this, when ?? 0, at ?? 0);
  };
  const look = () => {
    const { seen } = window;
    const film = document.querySelector('.film');
    const now = performance.now();
    if (film) {
      const is = (name) => film.classList.contains(`is-${name}`);
      seen.first ??= document.body.innerText.trim();
      seen.shape = is('tall') ? 'tall' : 'wide';
      const video = film.querySelector('video');
      if (video) seen.video = { at: video.currentTime, long: video.duration, muted: video.muted, wide: video.videoWidth, high: video.videoHeight };
      if (is('on') && video?.currentTime > 0) seen.on ||= now;
      if (is('over')) seen.over ||= now;
      if (is('opens')) {
        seen.thrown ||= document.documentElement.classList.contains('thrown');
        seen.teeth = film.querySelector('.film-teeth').width;
      }
      if (is('clears')) seen.clears ||= now;
      if (is('waits')) {
        seen.waits ||= now;
        const n = Number.parseInt(film.querySelector('.film-number').textContent, 10);
        if (seen.numbers.at(-1) !== n) seen.numbers.push(n);
      }
      for (const b of film.querySelectorAll('.film-word')) if (!seen.words.includes(b.textContent)) seen.words.push(b.textContent);
      seen.scrolls ??= getComputedStyle(document.documentElement).overflowY;
    }
    if (window.__ARRAKIS__?.running) seen.running ||= now;
    if (seen.running && !film) seen.out ||= now;
    if (!seen.out) setTimeout(look, 30);
  };
  // to the moment, however busy the page is afterwards
  new MutationObserver(() => {
    for (const state of ['over', 'opens']) if (document.querySelector(`.film.is-${state}`)) window.seen[state] ||= performance.now();
  }).observe(document, { subtree: true, attributeFilter: ['class'] });
  addEventListener('DOMContentLoaded', look);
}

async function visit(who, device, does = async () => {}) {
  const context = await browser.newContext({ locale: 'fr-FR', ...device });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 200)));
  await page.addInitScript(watch);
  await does(page);
  await page.goto(url);
  return { page, errors, say: (ok, what) => check(ok, `${who}: ${what}`) };
}
const seen = (page) => page.evaluate(() => window.seen);
/** A machine without a graphics card takes longer to get the desert ready than the film lasts, and hears no hand meanwhile. */
const slowly = (page) => page.addInitScript(() => addEventListener('play', (e) => (e.target.playbackRate = 0.3), true));
const again = (page) => page.evaluate(() => (document.querySelector('.film video').playbackRate = 1));
const SMALL = { viewport: { width: 640, height: 400 } };

/** One stands on Arrakis, the sun rises, and nothing is left of the opening. */
async function arrives(who, { page, errors, say }) {
  say(await until(page, () => window.seen.out), 'one arrives in the desert');
  say((await seen(page)).scrolls === 'hidden' && (await page.evaluate(() => getComputedStyle(document.documentElement).overflowY !== 'hidden')), 'nothing scrolls before that; one may walk on afterwards');
  say(await until(page, () => window.__ARRAKIS__.state.dawn > 0.8), 'the sun rises over Arrakis');
  await page.screenshot({ path: join(out, `film_${who}_out.png`) });
  say(await page.evaluate(() => !document.querySelector('.film, .journey') && document.documentElement.scrollWidth <= innerWidth), 'nothing is left of the opening');
  say(!errors.length, `no error${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
  await page.close();
}

async function computer() {
  const here = await visit('computer', { viewport: { width: 960, height: 540 } }, slowly);
  const { page, say } = here;
  await until(page, () => window.seen.on);
  let s = await seen(page);
  say(s.on && s.shape === 'wide' && s.video.muted && s.video.wide / s.video.high > 2.3, `the film starts by itself, as wide as in a cinema (${s.video.wide} × ${s.video.high})`);
  say(!/Fran|English/.test(s.first) && (await page.evaluate(() => document.documentElement.lang)) === 'fr', 'no language is asked: it is the one of the browser');
  await until(page, () => window.seen.video.at > 2);
  s = await seen(page);
  say(!s.heard.length && s.words.includes('Cliquer pour le son'), 'no browser lets the sound out before a click: one is told');
  await page.screenshot({ path: join(out, 'film_computer.png') });
  await page.mouse.click(480, 270);
  await until(page, () => window.seen.heard.length);
  s = await seen(page);
  say(s.heard.length && s.heard.every(([a, b]) => Math.abs(a - b) < 0.2), `one click, and the sound is where the picture is (${s.heard.map(([a, b]) => `${a.toFixed(2)} for ${b.toFixed(2)}`)})`);
  say(await until(page, () => !document.querySelector('.film-word:not(.film-skip)')), 'and nobody is told any more');
  await again(page);
  await until(page, () => window.seen.over);
  s = await seen(page);
  say(s.video.long > 9 && s.video.at > s.video.long - 0.3, `it is seen to its end, ${s.video.long.toFixed(1)} s, even with the whole desert there already`);
  await until(page, () => (window.seen.opens && window.seen.teeth) || window.seen.out);
  s = await seen(page);
  say(s.opens && s.running && s.running < s.opens && s.opens - s.over > 700, `nothing but the dark, for ${((s.opens - s.over) / 1000).toFixed(1)} s, while the desert is drawn behind it`);
  say(s.teeth > 0 && s.thrown && !s.clears, `its mouth opens at once on the desert (${s.teeth} pixels wide), and we are thrown out`);
  say(s.exit && Math.abs(s.exit - s.opens) < 400, `and that is heard (${s.exit ? `${Math.round(s.exit - s.opens)} ms after it is seen` : 'never'})`);
  await arrives('computer', here);
}

async function phone() {
  const here = await visit('phone', { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, locale: 'en-GB' }, slowly);
  const { page, say } = here;
  await until(page, () => window.seen.on);
  let s = await seen(page);
  say(s.on && s.shape === 'tall' && s.video.high > s.video.wide, `a film made for a screen that stands (${s.video.wide} × ${s.video.high})`);
  const box = await page.locator('.film video').boundingBox();
  say(box.width === 390 && box.height >= 780, 'it fills it');
  await until(page, () => window.seen.video.at > 1.2);
  await page.screenshot({ path: join(out, 'film_phone.png') });
  const skip = page.getByRole('button', { name: 'Skip' });
  await skip.waitFor({ timeout: PATIENCE });
  await skip.tap();
  await until(page, () => window.seen.over);
  s = await seen(page);
  say(s.words.includes('Tap for the sound') && s.video.at < s.video.long - 1, `once the desert is there one may skip the rest (at ${s.video.at.toFixed(1)} of ${s.video.long.toFixed(1)} s)`);
  say(await until(page, () => window.seen.opens), 'its mouth opens for them too');
  await arrives('phone', here);
}

/** Only the first file of the desert arrives, until `go` is called. */
function hold() {
  let go;
  const held = new Promise((r) => (go = r));
  let n = 0;
  return { go: () => go(), on: (p) => p.route(DESERT, async (route) => (n++ ? held.then(() => route.continue()) : route.continue())) };
}

/** The desert takes longer than the film. */
async function slow() {
  const desert = hold();
  const here = await visit('slow', SMALL, desert.on);
  const { page, say } = here;
  await until(page, () => window.seen.over && window.seen.waits);
  await page.waitForTimeout(1500);
  const s = await seen(page);
  const light = await page.evaluate(() => Number(getComputedStyle(document.querySelector('.film-light')).opacity));
  say(!s.running && light > 0.3 && s.numbers.length && s.numbers.at(-1) < 100, `the film is over, the desert is not there: a light waits in the dark (${s.numbers.at(-1)} %)`);
  say(!s.words.includes('Passer'), 'there is nothing to skip to');
  await page.screenshot({ path: join(out, 'film_slow.png') });
  // turned meanwhile, and back
  await page.setViewportSize({ width: SMALL.viewport.height, height: SMALL.viewport.width });
  await page.waitForTimeout(400);
  await page.setViewportSize(SMALL.viewport);
  await page.waitForTimeout(400);
  say(!here.errors.length, 'one may turn the screen meanwhile');
  desert.go();
  say(await until(page, () => window.seen.opens), 'its mouth opens as soon as the desert is there');
  await arrives('slow', here);
}

/** No film: the browser does not want to play it, or it never arrives. */
async function refused() {
  const here = await visit('refused', SMALL, (p) => p.addInitScript(() => (HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException('no', 'NotAllowedError')))));
  await until(here.page, () => document.querySelector('.film-still')?.naturalWidth > 0);
  here.say((await here.page.evaluate(() => !!document.querySelector('.film.is-refused .film-still'))) || (await seen(here.page)).running, 'a phone that saves its battery shows one picture of it');
  here.say(await until(here.page, () => window.seen.clears), 'the dark clears');
  await arrives('refused', here);
}
async function gone() {
  const here = await visit('gone', SMALL, (p) => p.route(FILM, (route) => route.fulfill({ status: 404, body: '' })));
  here.errors.splice(0, Infinity, ...here.errors.filter((e) => !/404/.test(e))); // the browser says itself that a file is not there
  here.say(await until(here.page, () => window.seen.clears), 'the dark clears');
  await arrives('gone', here);
}
async function stuck() {
  const desert = hold();
  const here = await visit('stuck', SMALL, async (p) => {
    await p.route(FILM, () => {});
    await desert.on(p);
  });
  here.say(await until(here.page, () => window.seen.waits), 'the film does not come: one is told how much of the desert is there');
  desert.go();
  here.say(await until(here.page, () => window.seen.clears), 'the dark clears');
  await arrives('stuck', here);
}

async function calm() {
  const here = await visit('calm', { ...SMALL, reducedMotion: 'reduce' });
  await until(here.page, () => document.querySelector('.film-still')?.naturalWidth > 0);
  await here.page.screenshot({ path: join(out, 'film_calm.png') });
  here.say(await here.page.evaluate(() => !document.querySelector('.film video')), 'less movement: one picture, and no film');
  here.say(await until(here.page, () => window.seen.clears), 'the dark clears');
  await arrives('calm', here);
}

/** The desert does not come: one is told, and not left in the dark; once the line is back, it is asked for again. */
async function missing() {
  let lost = true;
  const { page, say } = await visit('missing', SMALL, (p) => p.route(/\/(packs|assets)\/.*\.(bin|hdr|exr|webp|json|ktx2|glb)$/, (route) => (lost && !/(wide|tall)-/.test(route.request().url()) ? route.abort() : route.continue())));
  await page.clock.install();
  let told = false;
  for (let i = 0; i < 60 && !told; i++) {
    await page.clock.runFor(2000);
    told = await page.evaluate(() => !document.querySelector('.film') && !!document.querySelector('.still button'));
  }
  await page.screenshot({ path: join(out, 'film_missing.png') });
  say(told, 'the desert is missing: the film goes, and one is told');
  lost = false;
  await page.clock.resume();
  await page.locator('.still button').first().click();
  say(await until(page, () => document.querySelector('.film.is-over') && !document.querySelector('.film video')), 'one tries again: the light in the dark, and not the film a second time');
  say(await until(page, () => window.seen.out && window.__ARRAKIS__.running), 'and one arrives');
  await page.close();
}

/** Tabs, bookmarks, the first page of a phone. */
async function icon() {
  const { page, say } = await visit('icon', { viewport: { width: 320, height: 200 } });
  const links = await page.evaluate(async () => {
    const size = (src) => new Promise((done) => {
      const im = new Image();
      im.onload = () => done(im.naturalWidth);
      im.onerror = () => done(0);
      im.src = src;
    });
    const all = [...document.querySelectorAll('link[rel="icon"], link[rel="apple-touch-icon"]')];
    const manifest = await (await fetch(document.querySelector('link[rel="manifest"]').href)).json();
    return { icons: await Promise.all(all.map((l) => size(l.href))), said: await Promise.all(manifest.icons.map(async (i) => [i.sizes, await size(new URL(i.src, document.querySelector('link[rel="manifest"]').href))])), name: manifest.name };
  });
  say(links.icons.length === 3 && links.icons.every((w) => w > 0) && links.icons.includes(48) && links.icons.includes(180), `the site has an icon in the tabs and on a phone (${links.icons.join(', ')} pixels)`);
  say(links.said.every(([sizes, w]) => (sizes === 'any' ? w > 0 : Number.parseInt(sizes, 10) === w)) && links.name === 'Dune: Arrakis', 'and a name, with icons as large as they say');
  await page.close();
}

const parts = { computer, phone, slow, refused, gone, stuck, calm, missing, icon };
const start = Date.now();
for (const [name, go] of Object.entries(parts)) if (!only.length || only.includes(name)) await go();
await browser.close();
console.log(failed ? `${failed} FAILED` : `all good, ${((Date.now() - start) / 1000).toFixed(0)} s`);
process.exit(failed ? 1 : 0);
