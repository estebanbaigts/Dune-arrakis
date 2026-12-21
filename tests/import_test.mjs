// GLB import + look-match test (Playwright, headless Chromium).
//   npm run dev -- --port 5173 &   then   node tests/import_test.mjs [baseUrl]
// For each shot / light pair: load the lookdev viewer, wait until the erg has
// streamed and rendered, screenshot it, then place it next to the Cycles
// reference render of the same camera and light.
// NOTE: in this container WebGL runs on SwiftShader (a CPU rasteriser). The
// timings it records are NOT GPU performance and are labelled as such.
import { createRequire } from 'node:module';
// Playwright is preinstalled globally in CI images; resolve it via require()
const { chromium } = createRequire(import.meta.url)('playwright');
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'tests/output');
mkdirSync(out, { recursive: true });
const base = process.argv[2] ?? 'http://localhost:5173/';
const cases = [
  { shot: 'aerial', light: 'arrakis', ref: 'erg_aerial_arrakis.png' },
  { shot: 'aerial', light: 'warm', ref: 'erg_aerial_warm.png' },
  { shot: 'arrival', light: 'backlight', ref: 'erg_arrival_backlight.png' },
];
const viewports = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile', width: 390, height: 844 },
];

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const report = { renderer_note: 'SwiftShader software WebGL: timings are not GPU measurements', runs: [] };
for (const vp of viewports) {
  const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  for (const c of vp.name === 'mobile' ? cases.slice(0, 1) : cases) {
    const url = `${base}?shot=${c.shot}&light=${c.light}`;
    const t0 = Date.now();
    await page.goto(url);
    await page.waitForFunction(() => window.__ARRAKIS__?.ready === true, null, { timeout: 600000 });
    const loadMs = Date.now() - t0;
    await page.waitForTimeout(1500);
    const s = await page.evaluate(() => {
      const st = window.__ARRAKIS__;
      const gl = document.querySelector('canvas').getContext('webgl2');
      const dbg = gl && gl.getExtension('WEBGL_debug_renderer_info');
      return {
        bytes: st.bytes, drawCalls: st.drawCalls, triangles: st.triangles, frames: st.frames,
        meanFrameMs: st.ms.slice(-30).reduce((a, b) => a + b, 0) / Math.max(1, st.ms.slice(-30).length),
        glRenderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'unknown',
      };
    });
    const shotPath = join(out, `three_${c.shot}_${c.light}_${vp.name}.png`);
    await page.screenshot({ path: shotPath });
    const refPath = join(root, 'production/blender/renders/lookdev', c.ref);
    if (vp.name === 'desktop' && existsSync(refPath)) {
      // side by side: Cycles reference (left) vs browser (right)
      execFileSync('convert', [
        refPath, '-resize', '1440x810^', '-gravity', 'center', '-extent', '1440x810',
        '(', shotPath, '-resize', '1440x810^', '-gravity', 'center', '-extent', '1440x810', ')',
        '+append', '-resize', '2400x', join(out, `compare_${c.shot}_${c.light}.jpg`),
      ]);
    }
    report.runs.push({ viewport: vp.name, ...c, loadMs, errors: [...errors], ...s });
    console.log(vp.name, c.shot, c.light, `load ${loadMs} ms`, `${(s.bytes / 1048576).toFixed(1)} MB`,
      `${s.drawCalls} calls`, `${(s.triangles / 1e6).toFixed(2)} M tris`, `${s.meanFrameMs.toFixed(0)} ms/frame (software)`, s.glRenderer);
    errors.length = 0;
  }
  await page.close();
}
await browser.close();
writeFileSync(join(out, 'import_report.json'), JSON.stringify(report, null, 1));
