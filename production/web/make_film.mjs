// The film of the opening, shot in the desert of the site itself: the built site is opened in a browser, the camera, the
// sun and the time are taken over (film/stage.js), the shots are played a moment at a time (film/shots.js), several
// moments to a picture as in a camera whose shutter stays open, and ffmpeg cuts them together. Two frames: one for a
// screen that lies, as wide as in a cinema, one for a screen that stands. Then the way out: its teeth alone, and beside
// them what they hide, to be laid over the site. Without a graphics card, about two hours for all of it.
//   npm run build && npx vite preview --port 4173 &
//   node production/web/make_film.mjs shoot <folder> [wide|tall] [1 2 3 4 5 out] [--small]
//   node production/web/make_film.mjs cut <folder> [wide|tall]
//   python3 production/web/make_film_sound.py
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const FILM = join(here, '../../src/assets/film');
const URL_ = process.env.SITE ?? 'http://127.0.0.1:4173/';
/** Pixels of the film, and of the way out; how its two halves lie; how fine the film stays, once for each of the two codecs, the lower the finer: a phone has less to bring, and shows it smaller. */
const FRAMES = {
  wide: { film: [1920, 804], out: [1600, 900], halves: 'vstack', fine: [21, 30] },
  tall: { film: [1080, 1920], out: [900, 1600], halves: 'hstack', fine: [25, 34] },
};
/** Pictures per second. */
const RATE = { film: 24, out: 30 };
/** Moments to a picture: more of them where it goes fast. */
const MOMENTS = { 1: 4, 2: 5, 3: 4, 4: 6, 5: 6, out: 6 };
/** Which picture of the first shot stands for the film where there is none. */
const STILL = 52;
/** A little more contrast, the shadows a little colder than the light. */
const GRADE = "curves=all='0/0 0.18/0.165 0.5/0.525 0.82/0.88 1/1',colorbalance=bs=0.02:rh=0.015:bh=-0.02,eq=saturation=1.06";
/** Darker towards its edges, a little. */
const EDGES = 'vignette=PI/9';
/** The colours, written the way they are said to be. */
const YUV = 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p';
const BT709 = ['-color_range', 'tv', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709'];

const [task, folder, ...rest] = process.argv.slice(2);
const small = rest.includes('--small');
const frames = Object.keys(FRAMES).filter((f) => rest.includes(f) || !Object.keys(FRAMES).some((g) => rest.includes(g)));
const shots = Object.keys(MOMENTS).filter((s) => rest.includes(s) || !Object.keys(MOMENTS).some((t) => rest.includes(t)));

async function shoot(frame, shot) {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const to = join(folder, frame, shot);
  mkdirSync(to, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  // a small window would get what a phone gets: the lighter Gouffre, half of the relief
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => console.error(String(e)));
  await page.goto(`${URL_}?lang=en&clock=0#play`);
  // nothing is drawn meanwhile: the craft, and what lives under the sand, come sooner
  await page.waitForFunction(() => window.__ARRAKIS__?.diagnostics.complete, null, { timeout: 300000 });
  await page.evaluate(() => window.__ARRAKIS__.stop());
  await page.waitForFunction(() => window.__ARRAKIS__.journey?.hunt, null, { timeout: 300000 });
  await page.evaluate(() => {
    const x = window.__ARRAKIS__;
    x.stop();
    x.seek(1, 7, 1, 1);
    x.play();
    x.stop();
    x.journey.hurry();
    x.run(1, {}, 1 / 30, 0);
  });
  await page.evaluate(readFileSync(join(here, 'film/stage.js'), 'utf8'));
  const size = FRAMES[frame][shot === 'out' ? 'out' : 'film'].map((n) => (small ? 2 * Math.round(n / 5) : n));
  await page.evaluate(([w, h]) => window.stage.size(w, h), size);
  await page.evaluate(readFileSync(join(here, 'film/shots.js'), 'utf8'));
  const rate = (shot === 'out' ? RATE.out : RATE.film) / (small ? 3 : 1);
  for (let done = false; !done; ) {
    const roll = await page.evaluate((a) => window.roll(...a), [shot, rate, small ? 2 : MOMENTS[shot], 4]);
    for (const [i, picture, matte] of roll.pictures) {
      const name = join(to, String(i).padStart(4, '0'));
      writeFileSync(`${name}.jpg`, picture, 'base64');
      if (matte) writeFileSync(`${name}m.jpg`, matte, 'base64');
      console.log(frame, shot, i);
    }
    done = roll.done;
  }
  await browser.close();
}

const ffmpeg = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a.flat(Infinity).map(String)], { stdio: 'inherit' });
/** Twice: the one every machine has a chip for, and the one the browsers without it can read. */
function encode(inputs, filter, name, h264, vp9) {
  const video = [...inputs, '-filter_complex', filter, '-map', '[v]', ...BT709];
  ffmpeg(video, ['-c:v', 'libx264', '-preset', 'veryslow', '-tune', 'film', '-x264-params', 'aq-mode=3', '-crf', h264, '-movflags', '+faststart'], join(FILM, `${name}.mp4`));
  ffmpeg(video, ['-c:v', 'libvpx-vp9', '-crf', vp9, '-b:v', 0, '-row-mt', 1, '-cpu-used', 2], join(FILM, `${name}.webm`));
}

function cut(frame) {
  mkdirSync(FILM, { recursive: true });
  const { film, out, halves, fine } = FRAMES[frame];
  const pictures = (shot, ending, rate) => ['-framerate', rate, '-start_number', 0, '-i', join(folder, frame, shot, `%04d${ending}.jpg`)];
  const same = ([w, h]) => `scale=${w}:${h}:flags=lanczos,setsar=1`;
  const all = Object.keys(MOMENTS).filter((s) => s !== 'out');
  encode(all.map((s) => pictures(s, '', RATE.film)), `${all.map((s, i) => `[${i}:v]${same(film)}[v${i}];`).join('')}${all.map((s, i) => `[v${i}]`).join('')}concat=n=${all.length}:v=1[c];[c]${GRADE},${EDGES},${YUV}[v]`, frame, ...fine);
  if (existsSync(join(folder, frame, 'out'))) encode([pictures('out', '', RATE.out), pictures('out', 'm', RATE.out)].flat(), `[0:v]${same(out)},${GRADE},${YUV}[a];[1:v]${same(out)},${YUV}[b];[a][b]${halves}[v]`, `${frame}-out`, 22, 33);
  ffmpeg('-i', join(folder, frame, '1', `${String(STILL).padStart(4, '0')}.jpg`), '-vf', `${GRADE},${EDGES}`, '-quality', 82, join(FILM, `${frame}.webp`));
}

if (task === 'shoot' && folder) for (const frame of frames) for (const shot of shots) await shoot(frame, shot);
else if (task === 'cut' && folder) frames.forEach(cut);
else {
  console.error('node production/web/make_film.mjs shoot|cut <folder> [wide|tall] [1 2 3 4 5 out] [--small]');
  process.exit(1);
}
