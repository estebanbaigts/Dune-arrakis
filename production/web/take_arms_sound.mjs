// What the arms one carries are heard by: the real recordings of Blender (production/blender/exports/arms/sounds, on the
// blender branch), as they are, only packed smaller. To run again when they change, after `git fetch origin blender`.
//   node production/web/take_arms_sound.mjs [branch]
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const branch = process.argv[2] ?? 'origin/blender';
const from = 'production/blender/exports/arms/sounds';
const to = join(root, 'src/audio/arms');
const git = (...a) => execFileSync('git', a, { cwd: root, maxBuffer: 1 << 26 });
/** kbit/s, in one ear as in the other: where each comes from is worked out as one hears it */
const RATE = { shot: 128, rest: 96 };

mkdirSync(to, { recursive: true });
const names = git('ls-tree', '--name-only', branch, `${from}/`).toString().trim().split('\n').map((f) => basename(f));
for (const old of readdirSync(to)) if (old.endsWith('.mp3') && !names.includes(old.replace('.mp3', '.wav'))) rmSync(join(to, old));
for (const name of names) {
  const file = git('show', `${branch}:${from}/${name}`);
  if (name === 'SOURCES.md') writeFileSync(join(to, name), file);
  if (!name.endsWith('.wav')) continue;
  const out = join(to, name.replace('.wav', '.mp3'));
  const rate = name.startsWith('shot_') ? RATE.shot : RATE.rest;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'wav', '-i', '-', '-map_metadata', '-1', '-ac', '1', '-c:a', 'libmp3lame', '-b:a', `${rate}k`, out], { input: file });
  console.log(`${name}: ${(statSync(out).size / 1024).toFixed(0)} KB`);
}
