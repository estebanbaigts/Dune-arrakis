// Offline video of the real-time erg (Playwright + ffmpeg).
//   npm run dev -- --port 5173 &   then   node tests/capture_video.mjs [out.mp4] [--preview]
// Every frame is rendered on demand at an exact time and camera pose through
// window.__ARRAKIS_FRAME__ (viewer with ?capture=1), so the clip plays at its
// true speed whatever the machine. In this container WebGL runs on SwiftShader
// (a CPU rasteriser): capture time says nothing about GPU frame rates.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const preview = args.includes('--preview');
const out = args.find((a) => a.endsWith('.mp4')) ?? join(root, 'tests/output/erg_wind.mp4');
const frames = join(root, 'tests/output/frames');
const extra = (args.find((a) => a.startsWith('--query=')) ?? '--query=').slice(8);
const FPS = 24;
const W = 1280;
const H = 720;

// Shots in three.js metres (x east, y up, z south). Wind blows towards +x,
// the arrakis sun stands low in the east-south-east.
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);
const shots = [
  {
    // eye level, walking into the wind-blown sand, facing the low sun
    name: 'ground',
    seconds: 6,
    pose: (t, h) => {
      const x = lerp(-1720, -1690, t);
      const z = lerp(2300, 2296, t);
      const y = h(x, z) + 1.6;
      // looking north, across the wind: the drift streams from left to right
      return { pos: [x, y, z], target: [x + 60, y - 14, z - 300], fov: 38 };
    },
  },
  {
    // low aerial, sliding across the crests that smoke in the wind
    name: 'aerial',
    seconds: 6,
    pose: (t) => {
      const e = ease(t);
      const x = lerp(-3300, -3180, e);
      const z = lerp(3500, 3420, e);
      return { pos: [x, 268, z], target: [x + 330, 252, z - 370], fov: 28.4 };
    },
  },
];

rmSync(frames, { recursive: true, force: true });
mkdirSync(frames, { recursive: true });
const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.error('pageerror', String(e)));
let index = 0;
const t0 = Date.now();
for (const shot of shots) {
  await page.goto(`http://127.0.0.1:5173/?capture=1&light=arrakis&shot=${shot.name === 'ground' ? 'arrival' : 'aerial'}${extra ? '&' + extra : ''}`);
  await page.waitForFunction(() => window.__ARRAKIS__?.ready === true, null, { timeout: 600000 });
  const n = preview ? 1 : Math.round(shot.seconds * FPS);
  for (let f = 0; f < n; f++) {
    const t = n > 1 ? f / (n - 1) : 0;
    const height = async (x, z) => page.evaluate(([a, b]) => window.__ARRAKIS_HEIGHT__(a, b), [x, z]);
    const hRef = await height(...[lerp(-1720, -1690, t), lerp(2300, 2296, t)]);
    const pose = shot.pose(t, () => hRef);
    const time = 3.0 + f / FPS;
    const url = await page.evaluate(([tm, p]) => window.__ARRAKIS_FRAME__(tm, p.pos, p.target, p.fov), [time, pose]);
    writeFileSync(join(frames, `${String(index++).padStart(4, '0')}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
  }
  console.log(`${shot.name}: ${n} frames, ${((Date.now() - t0) / 1000).toFixed(0)} s elapsed (SwiftShader, CPU)`);
}
await browser.close();
if (!preview) {
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(frames, '%04d.jpg'),
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out]);
  console.log('wrote', out);
}
