// The three arms as the game builds them (src/experience/arms), written out for Blender: every piece, how it is loaded, where the hands go.
//   node production/blender/scripts/pull_arms.mjs <a checkout of main, after npm ci>     → production/blender/cache/arms/
// and, for the test page, how the game holds and loads them, as plain scripts                → production/blender/exports/arms/essai/jeu/
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const main = resolve(process.argv[2] ?? '.');
const out = join(dirname(fileURLToPath(import.meta.url)), '../cache/arms');
const tmp = mkdtempSync(join(tmpdir(), 'arms-'));
symlinkSync(join(main, 'node_modules'), join(tmp, 'node_modules'));
const source = (p) => readFileSync(join(main, 'src/experience', p), 'utf8');
const emit = (name, code) =>
  writeFileSync(join(tmp, `${name}.mjs`), stripTypeScriptTypes(code, { mode: 'transform' }).replace(/from '\.\/(\w+)'/g, "from './$1.mjs'"));

for (const n of ['Forge', 'Shapes', 'kinds']) emit(n, source(`arms/${n}.ts`));
// Loading only wants the hand holds from the company of others; Bearing, two tables of its own
emit('Hands', `export const HOLDS = ${source('company/Hands.ts').match(/HOLDS = (\{[\s\S]*?\n\}) as const/)[1]};`);
emit('Loading', source('arms/Loading.ts').replace("'../company/Hands'", "'./Hands'"));
const bearing = source('arms/Bearing.ts');
const table = (name) => bearing.match(new RegExp(`(?:export )?const ${name}\\b[^=]*= (\\{[\\s\\S]*?\\n?\\});`))[1].replace(/ as const/g, '');
emit('held', `import { HOLDS } from './Hands';\nexport const RIGHT = ${table('RIGHT')};\nexport const HELD = ${table('HELD')};`);

const load = (n) => import(pathToFileURL(join(tmp, `${n}.mjs`)));
const [S, K, L, H, B] = await Promise.all(['Shapes', 'kinds', 'Loading', 'Hands', 'held'].map(load));
mkdirSync(out, { recursive: true });
for (const kind of K.KINDS) {
  const chunks = [];
  const parts = [];
  for (const [part, g] of S.forge(kind, true)) {
    const n = g.attributes.position.count;
    parts.push({ part, corners: n });
    for (const a of ['position', 'normal', 'made']) chunks.push(Buffer.from(g.attributes[a].array.buffer));
  }
  writeFileSync(join(out, `${kind}.bin`), Buffer.concat(chunks));
  writeFileSync(join(out, `${kind}.json`), JSON.stringify({ parts, rules: K.RULES[kind], score: L.LOADING[kind], held: B.HELD[kind], right: B.RIGHT, cycle: kind === 'needle' ? L.CYCLE : null }));
  console.log(kind, parts.map((p) => `${p.part}:${p.corners / 3}`).join(' '));
}
writeFileSync(join(out, 'common.json'), JSON.stringify({ holds: H.HOLDS, wheel: S.WHEEL, bore: S.BORE, hinge: S.HINGE, rings: S.RINGS }));

// ---- the same files, as they are, without their types: the test page moves the arms as the game does
const page = join(out, '../../exports/arms/essai/jeu');
mkdirSync(page, { recursive: true });
for (const [name, path] of [['kinds', 'arms/kinds'], ['Loading', 'arms/Loading'], ['Bearing', 'arms/Bearing'], ['Hands', 'company/Hands']])
  writeFileSync(join(page, `${name}.js`), `// from src/experience/${path}.ts on main, by scripts/pull_arms.mjs: do not change it here\n${stripTypeScriptTypes(source(`${path}.ts`), { mode: 'transform' }).replace(/from '\.{1,2}\/(?:\w+\/)?(\w+)'/g, "from './$1.js'")}`);
