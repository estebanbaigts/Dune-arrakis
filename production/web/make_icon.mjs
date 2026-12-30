// The sign of the site: the sun of Ocrane, and what one sees of the Gouffre from in front, which is the same drawing: nine
// arms for rays, a crown of long fangs, and the ember at the bottom of its throat.
//   node production/web/make_icon.mjs      writes public/icon.svg and the pictures made from it (needs Playwright)
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), '../../public');
const NIGHT = '#120a05';
const n = (x) => +x.toFixed(2);
const at = (r, a) => `${n(32 + r * Math.sin(a))} ${n(32 - r * Math.cos(a))}`;

/** A ring of the sun whose inner edge is teeth: so many, from the gum to the tip, each as wide as that share of its place, the ring turned by a share of a tooth. */
function ring(outer, gum, tip, teeth, { turn = 0, wide = 0.86, belly = 0 } = {}) {
  const step = (2 * Math.PI) / teeth;
  let d = `M${at(outer, 0)}A${outer} ${outer} 0 1 1 ${at(outer, Math.PI)}A${outer} ${outer} 0 1 1 ${at(outer, 0)}Z`;
  for (let i = 0; i < teeth; i++) {
    const a = (i + turn + 0.5) * step;
    const half = (step * wide) / 2;
    const middle = half * (0.5 + belly);
    d += `${i ? `A${gum} ${gum} 0 0 1 ` : 'M'}${at(gum, a - half)}Q${at((gum + tip) / 2, a - middle)} ${at(tip, a)}Q${at((gum + tip) / 2, a + middle)} ${at(gum, a + half)}`;
  }
  return `${d}Z`;
}
const row = (fill, ...of) => `<path d="${ring(...of)}" fill="${fill}" fill-rule="evenodd"/>`;
/** Its arms: so many, from the sun to the tip, bent all the same way, as it turns; each as wide as that share of its place. */
function arms(from, to, many, { wide = 0.62, bend = 0.34 } = {}) {
  const step = (2 * Math.PI) / many;
  let d = '';
  for (let i = 0; i < many; i++) {
    const a = i * step;
    const half = (step * wide) / 2;
    const middle = from + (to - from) * 0.5;
    d += `M${at(from, a - half)}Q${at(middle, a - 0.3 * half + 0.1 * bend)} ${at(to, a + bend)}Q${at(middle, a + 0.75 * half + 0.35 * bend)} ${at(from, a + half)}Z`;
  }
  return d;
}
const rays = (...of) => `<path d="${arms(...of)}" fill="url(#s)"/>`;
/** The ember: a small star that burns. */
const ember = (small, large, points) => {
  let d = '';
  for (let i = 0; i < 2 * points; i++) d += `${i ? 'L' : 'M'}${at(i % 2 ? small : large, (i * Math.PI) / points)}`;
  return `<path d="${d}Z" fill="#ff6a1c"/><circle cx="32" cy="32" r="${n(small * 0.72)}" fill="#ffd890"/>`;
};
/** Few fangs, for a picture a few pixels wide; two rows of them where there is room. */
const FEW = rays(21, 31.5, 9) + row('url(#s)', 23, 19, 8, 11, { wide: 0.86, belly: -0.04 }) + ember(2.2, 4.4, 7);
const MANY =
  rays(21, 31.5, 9) + row('#a5491a', 22, 19, 6.4, 16, { turn: 0.5, wide: 0.84, belly: -0.06 }) + row('url(#s)', 23, 19.6, 9, 16, { wide: 0.9, belly: -0.05 }) + ember(2.1, 4.3, 9);

/** `room`: how much of the picture the sun takes. */
const sign = ({ teeth, room = 1, ground = '' }) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<defs><radialGradient id="s" gradientUnits="userSpaceOnUse" cx="32" cy="32" r="31"><stop offset=".35" stop-color="#ffe9c0"/><stop offset=".7" stop-color="#ffb45c"/><stop offset="1" stop-color="#e06a22"/></radialGradient></defs>
${ground}<g transform="translate(32 32) scale(${room}) translate(-32 -32)"><circle cx="32" cy="32" r="22" fill="${NIGHT}"/>${teeth}</g>
</svg>
`;
const whole = `<rect width="64" height="64" fill="${NIGHT}"/>`;

writeFileSync(join(out, 'icon.svg'), sign({ teeth: FEW }));
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch();
for (const [name, size, svg] of [
  ['icon-48.png', 48, sign({ teeth: FEW })],
  ['icon-180.png', 180, sign({ teeth: MANY, room: 0.8, ground: whole })],
  ['icon-192.png', 192, sign({ teeth: MANY, room: 0.76, ground: whole })],
  ['icon-512.png', 512, sign({ teeth: MANY, room: 0.76, ground: whole })],
]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  await page.screenshot({ path: join(out, name), omitBackground: true });
  await page.close();
}
await browser.close();
