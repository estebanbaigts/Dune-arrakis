// Fewer triangles, piece by piece, for export_nomads.py:
//   node production/blender/scripts/thin_nomads.mjs <in.json> <in.bin> <out.bin>
// in.json: { pieces: [{ points, from, triangles, at, error, keep }] }, in.bin: positions (float32) then triangles (uint32), one piece after the other.
// Each piece loses triangles as long as its shape does not move by more than `error`, metres. No point moves: those that stay keep their place and their bones.
// out.bin: for each piece, how many triangles it has left (uint32), then these triangles.
import { MeshoptSimplifier as M } from 'meshoptimizer';
import { readFileSync, writeFileSync } from 'node:fs';

const [meta, bin, out] = process.argv.slice(2);
await M.ready;
M.useExperimentalFeatures = true;
const { pieces } = JSON.parse(readFileSync(meta)), raw = readFileSync(bin), all = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length);
const parts = [];
for (const q of pieces) {
  const p = new Float32Array(all, q.from, 3 * q.points), t = new Uint32Array(all, q.at, 3 * q.triangles);
  const flags = ['ErrorAbsolute', 'Prune', ...(q.locked ? ['LockBorder'] : [])];
  const [left] = q.normals === undefined ? M.simplify(t, p, 3, 0, q.error, flags)
    : M.simplifyWithAttributes(t, p, 3, new Float32Array(all, q.normals, q.width * q.points), q.width, q.weights, null, 0, q.error, flags);
  parts.push(Uint32Array.of(left.length / 3), left);
}
const whole = new Uint32Array(parts.reduce((n, a) => n + a.length, 0));
let at = 0;
for (const a of parts) { whole.set(a, at); at += a.length; }
writeFileSync(out, Buffer.from(whole.buffer));
