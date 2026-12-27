// The real recordings of Blender (production/blender/exports/<whose>/sounds, on the blender branch): what the arms one
// carries, and the martinet, are heard by. As they are, only packed smaller. To run again when they change, after
// `git fetch origin blender`.
//   node production/web/take_sounds.mjs arms|martinet [branch]
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RATE = 48000;
/** Seconds of itself that what is played over and over has before it and after it: wherever a player starts, it can jump back by one turn. */
const MARGIN = 0.25;
/** The wings of the craft beat much faster than those of the film: its one stroke, that many times faster, that often a second, for one turn of so many seconds; what makes no two of them the same: were they, one would hear a note, not wings. */
const WINGS = { from: 0.22, to: 0.62, quick: 3, every: 15, turn: 4, loud: 0.16, late: 0.004, high: 0.25 };
/** kbit/s, in one ear as in the other: where each comes from is worked out as one hears it. */
const WHOSE = {
  arms: { fine: /^shot_/ },
  martinet: { fine: /^(turbine|gun|blow|wing)/, turns: /^turbine_(idle|flight)$/, make: { wings: ({ wing_beat }) => around(flutter(wing_beat)) } },
};

const [whose, branch = 'origin/blender'] = process.argv.slice(2);
const rule = WHOSE[whose];
if (!rule) throw new Error(`whose sounds? ${Object.keys(WHOSE).join(' or ')}`);
const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const from = `production/blender/exports/${whose}/sounds`;
const to = join(root, 'src/audio', whose);
const git = (...a) => execFileSync('git', a, { cwd: root, maxBuffer: 1 << 26 });

const read = (wav) => {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-f', 'wav', '-i', '-', '-ac', '1', '-ar', `${RATE}`, '-f', 'f32le', '-'], { input: wav, maxBuffer: 1 << 28 });
  return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
};

/** One turn of what repeats itself, with a little of itself before and after. */
function around(turn) {
  const n = Math.round(MARGIN * RATE);
  const out = new Float32Array(turn.length + 2 * n);
  for (let i = 0; i < out.length; i++) out[i] = turn[(i - n + turn.length) % turn.length];
  return out;
}

/** One stroke of a wing of ten metres, made into the beat of the small ones. The same every time it is made. */
function flutter(stroke) {
  const { quick, every, turn, loud, late, high } = WINGS;
  const out = new Float32Array(turn * RATE);
  let seed = 7;
  const chance = () => ((seed = (seed * 48271) % 2147483647) / 2147483647) * 2 - 1;
  for (let k = 0; k < turn * every; k++) {
    const speed = quick * Math.exp(high * chance());
    const much = 1 + loud * chance();
    const at = Math.round((k / every + late * chance()) * RATE);
    const n = Math.floor(((WINGS.to - WINGS.from) * RATE) / speed);
    for (let i = 0; i < n; i++) {
      const x = WINGS.from * RATE + i * speed;
      const j = Math.floor(x);
      const edge = Math.min(1, i / 96, (n - i) / (0.3 * n));
      out[(at + i + out.length) % out.length] += much * edge * (stroke[j] + (stroke[j + 1] - stroke[j]) * (x - j));
    }
  }
  const top = out.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
  return out.map((v) => (0.9 * v) / top);
}

function pack(name, samples) {
  const out = join(to, `${name}.mp3`);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', `${RATE}`, '-ac', '1', '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', `${rule.fine.test(name) ? 128 : 96}k`, out], { input: Buffer.from(samples.buffer) });
  console.log(`${name}: ${(statSync(out).size / 1024).toFixed(0)} KB, ${(samples.length / RATE).toFixed(3)} s`);
}

mkdirSync(to, { recursive: true });
const files = git('ls-tree', '--name-only', branch, `${from}/`).toString().trim().split('\n').map((f) => basename(f));
const names = files.filter((f) => f.endsWith('.wav')).map((f) => f.replace('.wav', ''));
const made = Object.entries(rule.make ?? {});
for (const old of readdirSync(to)) if (old.endsWith('.mp3') && ![...names, ...made.map(([n]) => n)].includes(old.replace('.mp3', ''))) rmSync(join(to, old));
writeFileSync(join(to, 'SOURCES.md'), git('show', `${branch}:${from}/SOURCES.md`));
const all = Object.fromEntries(names.map((name) => [name, read(git('show', `${branch}:${from}/${name}.wav`))]));
for (const [name, samples] of Object.entries(all)) pack(name, rule.turns?.test(name) ? around(samples) : samples);
for (const [name, make] of made) pack(name, make(all));
