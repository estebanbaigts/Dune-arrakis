/**
 * The sand that the Gouffre raises, and the sand that runs off its shell, in a Three.js scene: an example, like gouffre.js and sand.js. Two draw calls. Nothing is simulated: each puff
 * belongs to a second of a movement, each curtain follows the edge it has left, so any moment can be shown at once.
 *
 *   const dust = makeDust(gouffre, plain, { toSun, sun, above, below });
 *   gouffre.root.add(dust.group);
 *   dust.at('Rise', second);        // every frame, after gouffre.update and plain.at: which movement, its second (from -6.5 for Rise)
 *
 * toSun: a Vector3 in the axes of `root`. sun, above, below: colours of the light: what the sun gives (its colour times its intensity), what the sky gives from above, what the sand gives back.
 * much: 0.5 for a phone. hazePars, haze, uniforms: how the air of the scene is written in GLSL, if it has some: it changes `outgoingLight`, and knows `vFar.xyz`, from the eye, metres.
 */
import { BufferAttribute, DataTexture, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, Quaternion, RepeatWrapping, RGBAFormat, ShaderMaterial, UnsignedByteType, Vector3 } from 'three';
import { onShell } from './gouffre.js';
import { PLAIN } from './sand.js';

const MOVES = { Rise: 0, Sink: 1, Strike: 2, Roar: 3 };

/** Cloudy noise that repeats without a seam: soft lumps in red, smaller ones in green. */
function lumps(n = 128) {
  const hash = (x, y, s) => { const h = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return h - Math.floor(h); };
  const value = (x, y, cells, s) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), at = (p, q) => hash(((p % cells) + cells) % cells, ((q % cells) + cells) % cells, s);
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  };
  const px = new Uint8Array(4 * n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const sum = (first, s) => { let v = 0, w = 0; for (let o = 0; o < 4; o++) { const c = first << o, a = 0.55 ** o; v += a * Math.abs(2 * value((i / n) * c, (j / n) * c, c, s + o) - 1); w += a; } return 1 - (1.7 * v) / w; };
    px.set([255 * Math.min(1, Math.max(0, sum(4, 1))), 255 * Math.min(1, Math.max(0, sum(9, 9))), 0, 255], 4 * (j * n + i));
  }
  const t = new DataTexture(px, n, n, RGBAFormat, UnsignedByteType);
  return Object.assign(t, { wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, needsUpdate: true });
}

/** What both know: the shell, as a cone round its axis, and how much of the sun is left behind it, or behind the edge of the funnel. */
const SHELL = /* glsl */ `
uniform vec3 uApex, uAxis, uToSun;      // its tip, the way its axis goes down from it
const float OPENS = 0.36;
float sunOn(vec3 p) {
  vec3 w = p - uApex;
  float b = dot(uToSun, uAxis), e = dot(uAxis, w), go = (b * e - dot(uToSun, w)) / (1.0 - b * b), at = e + go * b;
  float lit = go > 0.0 && at > 0.0 ? smoothstep(0.65, 1.15, length(w + go * uToSun - at * uAxis) / (OPENS * at)) : 1.0;
  float flat_ = length(uToSun.xz), side = dot(p.xz, uToSun.xz) / flat_, room = uFunnel.x * uFunnel.x - dot(p.xz, p.xz);
  if (room > 0.0) lit *= smoothstep(-45.0, 35.0, p.y + (sqrt(room + side * side) - side) * uToSun.y / flat_);
  return lit;
}`;

const VERTEX = /* glsl */ `
attribute vec4 aFrom, aGoes, aHow;      // where, when; how fast, how it turns round the middle (rad/s); size at birth, at the end, how long it lasts, how thick
attribute vec3 aSeed;                   // two numbers of its own; its movement
uniform float uMove, uSecond;
uniform vec3 uWind;
varying vec2 vAt, vTurn;
varying vec3 vTo;                       // towards the sun, in the axes of the camera
varying vec3 vSeed;
varying float vMuch, vSun;
varying vec4 vFar;                      // from the eye, metres, in the axes of the camera; w: how high above the sand
${PLAIN}
${SHELL}
void main() {
  float age = uSecond - aFrom.w, k = age / aHow.z;
  if (k <= 0.0 || k >= 1.0 || abs(aSeed.z - uMove) > 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float runs = (1.0 - exp(-0.55 * age)) / 0.55, a = aGoes.w * (1.0 - exp(-0.3 * age)) / 0.3;
  vec3 p = aFrom.xyz + aGoes.xyz * runs + uWind * age * k;
  p.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xz;
  float size = mix(aHow.x, aHow.y, 1.0 - exp(-2.4 * k)) * 0.5, spin = 6.2832 * aSeed.x + (aSeed.y - 0.5) * 0.12 * age;
  if (uMove < 1.5) {                                                               // the shell pushes it aside
    vec3 w = p - uApex;
    float at = dot(w, uAxis);
    vec3 off = w - at * uAxis + 0.01;
    float l = length(off), wide = OPENS * at + 0.45 * size;
    if (at > 0.0 && l < wide) p += off * (wide - l) / l;
  }
  vec2 c = position.xy * 2.0;
  vTurn = vec2(cos(spin), sin(spin));
  vec3 off = vec3(c * size, 0.0);
  vec4 q = modelViewMatrix * vec4(p, 1.0);
  vec3 on = p + off * mat3(modelViewMatrix);                                       // the corner itself, among the dunes
  vFar = vec4(q.xyz + off, (on.y - plainAt(on.xz).x) / size);
  vAt = c;
  vSeed = vec3(aSeed.xy, k);
  vMuch = aHow.w * smoothstep(0.0, 0.10, k) * pow(1.0 - k, 1.2) * smoothstep(0.3, 1.6, length(q.xyz) / size);
  vSun = sunOn(p);
  vTo = normalize(mat3(modelViewMatrix) * uToSun);
  gl_Position = projectionMatrix * vec4(q.xyz + off, 1.0);
}`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uLumps;
uniform vec3 uSun, uAbove, uBelow;
varying vec2 vAt, vTurn;
varying vec3 vTo;                       // towards the sun, in the axes of the camera
varying vec3 vSeed;
varying float vMuch, vSun;
varying vec4 vFar;
//HAZE_PARS
void main() {
  float r = length(vAt);
  vec2 at = mat2(vTurn.x, -vTurn.y, vTurn.y, vTurn.x) * vAt;
  float big = texture2D(uLumps, at * 0.30 + vSeed.xy * 7.0).r, small = texture2D(uLumps, at * 0.42 + vSeed.yx * 5.0 - 0.05 * vSeed.z).g;
  float body = 1.0 - r * r, thick = clamp(1.7 * body - 1.25 * (1.0 - (0.62 * big + 0.38 * small)) * (0.55 + 0.6 * vSeed.z), 0.0, 1.0);
  float alpha = vMuch * smoothstep(0.0, 0.85, thick) * smoothstep(-0.12, 0.5, vFar.w);
  if (alpha < 0.004) discard;
  vec3 up = normalize(viewMatrix[1].xyz), to = normalize(vTo);
  vec3 n = normalize(vec3(vAt * (0.9 + 0.6 * (big - 0.5)), 0.35 + sqrt(max(body, 0.0)) * (0.4 + 0.9 * small)));
  float lit = clamp(0.62 * dot(n, to) + 0.38, 0.0, 1.0), through = pow(max(dot(normalize(vFar.xyz), to), 0.0), 5.0) * (1.0 - 0.6 * thick);
  vec3 outgoingLight = vec3(0.60, 0.435, 0.27) / 3.14159 * (vSun * uSun * (0.92 * lit + 0.8 * through) + mix(uBelow, uAbove, 0.5 + 0.5 * dot(n, up)) * (0.75 + 0.25 * thick));
//HAZE
  gl_FragColor = vec4(outgoingLight, alpha);
}`;

/** The sand that lay on its shell: it leaves the edges of each turn as they come out, keeps for a while the speed it had, and falls from one turn onto the next. */
const PAST = 15, STEP = 0.4;
const FALLS = /* glsl */ `
attribute vec2 aFall;                   // seconds since it has left the edge; how far along the spiral this edge is, radians
attribute vec4 aEdge;                   // away from the axis; when this edge comes out of the sand
attribute float aLayer;
uniform mat4 uPast[${PAST}], uToShell, uFromShell;     // the shell now, then every ${STEP} s before; to its own axes (its tip, z up, tens of metres), and back
uniform float uShaken[${PAST}], uSecond, uRise;
varying vec4 vRuns;                     // where it is in the threads of sand, how much of it there is, how much sun
varying vec3 vTo;
varying vec4 vFar;
${PLAIN}
${SHELL}
vec3 outside(vec3 p, float room) {      // none goes through the turn below: it runs over it
  vec3 q = (uToShell * vec4(p, 1.0)).xyz;
  if (q.z > -2.0) return p;
  float r = length(q.xy), was = r, a = atan(q.y, q.x) + 1.42419, first = a + 6.2831853 * floor((log(-q.z / 136.0) / 0.0602299 - a) / 6.2831853);
  for (int i = 0; i < 2; i++) {
    float f = first + 6.2831853 * float(i), k = exp(0.0602299 * f), wide = 25.0 * k * 1.13 + room;
    if (f > 0.0) break;
    vec2 d = vec2(r - 33.0 * k, (q.z + 136.0 * k) / 1.12);
    float l = max(length(d), 1e-3);
    if (l < wide) { d *= wide / l; r = 33.0 * k + d.x; q.z = 1.12 * d.y - 136.0 * k; }
  }
  q.xy *= r / was;
  return (uFromShell * vec4(q, 1.0)).xyz;
}
void main() {
  float age = aFall.x, x = min(age / ${STEP}, ${PAST - 1}.0 - 1e-3), went = uSecond - age, out_ = mix(99.0, went - aEdge.w, uRise);
  int i = int(x);
  vec3 a = (uPast[i] * vec4(position, 1.0)).xyz, b = (uPast[i + 1] * vec4(position, 1.0)).xyz, away = mat3(uPast[i]) * aEdge.xyz, v = (a - b) / ${STEP};
  float runs = (1.0 - exp(-0.35 * age)) / 0.35;
  vec3 p = mix(a, b, x - float(i)) + (0.95 * v + away * (4.0 + 7.0 * aLayer)) * runs - vec3(0.0, 28.0 * (age - runs), 0.0);
  p = outside(p, 0.4 + 0.5 * aLayer);
  float load = out_ > 0.0 ? exp(-out_ / 2.4) + 0.24 * exp(-out_ / 6.0) : 0.0, shaken = mix(uShaken[i], uShaken[i + 1], x - float(i)) * smoothstep(0.2, 0.8, out_);
  vec4 q = modelViewMatrix * vec4(p, 1.0);
  vFar = vec4(q.xyz, p.y - plainAt(p.xz).x);
  vRuns = vec4(aFall.y * 2.2 + 0.31 * aLayer, went, (load + shaken) * smoothstep(0.0, 0.25, age) * exp(-0.30 * age) * smoothstep(${((PAST - 1) * STEP).toFixed(1)}, ${((PAST - 1) * STEP * 0.6).toFixed(1)}, age), sunOn(p));
  vTo = normalize(mat3(modelViewMatrix) * uToSun);
  gl_Position = projectionMatrix * q;
}`;

const CURTAIN = /* glsl */ `
uniform sampler2D uLumps;
uniform vec3 uSun, uAbove, uBelow;
varying vec4 vRuns, vFar;
varying vec3 vTo;
//HAZE_PARS
void main() {
  if (vRuns.z < 0.006) discard;
  float broad = texture2D(uLumps, vec2(vRuns.x, 0.055 * vRuns.y)).r, fine = texture2D(uLumps, vec2(vRuns.x * 3.7, 0.16 * vRuns.y)).g, grain = texture2D(uLumps, vec2(vRuns.x * 11.0, 0.55 * vRuns.y)).g;
  vec3 n = normalize(cross(dFdx(vFar.xyz), dFdy(vFar.xyz))), look = normalize(vFar.xyz), to = normalize(vTo);
  float thread = 0.50 * broad + 0.32 * fine + 0.18 * grain, much = clamp(1.9 * vRuns.z, 0.0, 1.0), alpha = much * smoothstep(0.62 - 0.30 * much, 0.86 - 0.24 * much, thread);
  alpha = 1.0 - pow(1.0 - min(alpha, 0.97), clamp(0.8 / max(abs(dot(n, look)), 0.16), 0.8, 4.0));      // seen along its side, there is more of it
  alpha *= smoothstep(-2.0, 22.0, vFar.w);
  if (alpha < 0.004) discard;
  float lit = 0.55 + 0.45 * abs(dot(n, to)), through = pow(max(dot(look, to), 0.0), 5.0) * (1.0 - 0.5 * alpha);
  vec3 outgoingLight = vec3(0.56, 0.395, 0.235) * (0.72 + 0.5 * grain) / 3.14159 * (vRuns.w * uSun * (0.62 * lit + 0.9 * through) + mix(uBelow, uAbove, 0.5) * 0.85);
//HAZE
  gl_FragColor = vec4(outgoingLight, alpha);
}`;

export function makeDust(gouffre, plain, { toSun, sun, above, below, wind = [5, 0, -7], much = 1, hazePars = '', haze = '', uniforms = {} }) {
  const { sand, slams, lies, strikes, falls, mouth, ahead, apex } = gouffre.root.userData, rows = [];
  let seed = 7;
  const dice = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const among = (a, b) => a + (b - a) * dice(), told = (m, name, second) => { const x = Math.min(m[name].length - 1.001, Math.max(0, (second - m.start) * m.rate)), i = Math.floor(x); return m[name][i] * (1 - x + i) + m[name][i + 1] * (x - i); };
  const puff = (move, born, [x, y, z], [u, v, w], turn, from, to, lasts, thick) => rows.push([x, y, z, born, u, v, w, turn, from, to, lasts, thick, dice(), dice(), MOVES[move]]);
  const round = (a, r) => [r * Math.sin(a), r * Math.cos(a)];
  /** Puffs born on a circle, that go away from its middle (out), up, and turn with it. */
  const ring = (move, born, r, y, out, up, turn, from, to, lasts, thick) => { const a = among(0, 2 * Math.PI), [x, z] = round(a, r); puff(move, born, [x, y, z], [out * Math.sin(a), up, out * Math.cos(a)], turn, from, to, lasts, thick); };

  // the plain starts to turn: a veil runs over it, towards the middle
  for (let i = 0; i < 170 * much; i++) {
    const t = among(-5.8, 9.5), rim = told(sand.Rise, 'rim', t), turn = (told(sand.Rise, 'phase', t + 0.5) - told(sand.Rise, 'phase', t - 0.5)) * 0.9;
    ring('Rise', t, rim * among(0.3, 1.02), 4 - (t > 0 ? 60 * dice() : 0), -among(6, 26), among(5, 18), turn, among(40, 70), among(120, 230), among(3.5, 6.5), among(0.12, 0.34));
  }
  // the point of its shell comes through the bottom, then each turn throws more of it up
  for (let i = 0; i < 130 * much; i++) { const t = 1.35 + 2.4 * dice() ** 1.5; ring('Rise', t, among(10, 90), -200 + 60 * dice(), among(10, 60), among(60, 210) * (1.2 - 0.3 * (t - 1.35)), 0.35, among(30, 60), among(150, 330), among(4.5, 9), among(0.35, 0.8)); }
  for (let i = 0; i < 380 * much; i++) {
    const t = among(2.6, 11.4), far = told(sand.Rise, 'collar', t) || 60;
    ring('Rise', t, far * among(0.92, 1.3) + 20, told(sand.Rise, 'high', t) * 0.5 - Math.max(0, told(sand.Rise, 'slope', t) * (told(sand.Rise, 'rim', t) - far)), among(8, 38), (14 + 116 * dice() ** 1.8) * (t < 8.5 ? 1 : 0.6), 0.3 - 0.02 * t, among(40, 80), among(150, 300), among(4, 8.5), among(0.28, 0.7));
  }
  // each arm that falls
  const along = (move, points, second, wave, each, thick, fast) => {
    const last = points.length - 1;
    points.forEach(([x, z], j) => {
      const [a, b] = [points[Math.max(j - 1, 0)], points[Math.min(j + 1, last)]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, side = [(b[1] - a[1]) / l, (a[0] - b[0]) / l];
      for (let k = 0; k < each * much; k++) {
        const s = dice() < 0.5 ? -1 : 1, away = among(12, 40) * fast * s;
        puff(move, second + (wave * j) / Math.max(last, 1) + 0.12 * dice(), [x + s * side[0] * among(20, 55) + among(-40, 40), 3, z + s * side[1] * among(20, 55) + among(-40, 40)], [away * side[0], among(8, 34) * fast, away * side[1]], 0, among(24, 46), among(100, 210), among(3.5, 7), among(0.4, 0.8) * thick);
      }
    });
  };
  for (const [i, points] of Object.entries(lies)) along('Rise', points, slams[i], 0.4, 4, 0.85, 0.9);
  along('Strike', strikes, falls, 0.25, 9, 1.1, 1.7);
  // it goes back: the sand follows it down
  const down = [[5.4, 590], [7, 560], [8, 495], [9, 415], [10, 320], [11, 230], [12, 145], [13, 65], [14, 20], [17, 20]], wide = (t) => { const i = Math.max(1, down.findIndex(([s]) => s >= t)), [a, b] = [down[i - 1], down[i]]; return a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]); };
  for (let i = 0; i < 250 * much; i++) { const t = among(5.4, 15), r = wide(t); ring('Sink', t, r + among(0, 90), 2 - 0.25 * Math.max(0, 560 - r) * dice(), among(-18, 26), among(8, 34), -0.2, among(40, 80), among(130, 270), among(4, 8.5), among(0.25, 0.6)); }
  for (let i = 0; i < 60 * much; i++) ring('Sink', among(4.8, 15), among(420, 640), 4, -among(6, 26), among(5, 16), -0.24, among(40, 70), among(120, 220), among(3.5, 6), among(0.15, 0.35));
  // its cry goes out of its mouth, then drives the sand before it
  for (let i = 0; i < 46 * much; i++) {
    const v = among(60, 330), a = among(0, 2 * Math.PI), q = among(0, 42);
    puff('Roar', 1.9 + 1.3 * dice() ** 1.5, [mouth[0] + q * Math.cos(a), mouth[1] + q * Math.sin(a), mouth[2] + 40], [ahead[0] * v + 0.7 * q * Math.cos(a), -0.12 * v + 0.7 * q * Math.sin(a), ahead[2] * v], 0, among(20, 40), among(130, 280), among(2.5, 5), among(0.12, 0.34));
  }
  for (let i = 0; i < 70 * much; i++) { const a = among(-0.85, 0.85), r = among(500, 1150), v = among(30, 95); puff('Roar', 2.5 + r / 620 + 0.5 * dice(), [mouth[0] + r * Math.sin(a), 3, r * Math.cos(a)], [v * Math.sin(a), among(4, 18), v * Math.cos(a)], 0, among(30, 60), among(110, 230), among(3, 5.5), among(0.15, 0.42)); }

  const geometry = new InstancedBufferGeometry();
  const column = (from, size) => new InstancedBufferAttribute(Float32Array.from({ length: rows.length * size }, (_, i) => rows[Math.floor(i / size)][from + (i % size)]), size);
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0]), 3));
  geometry.setAttribute('aFrom', column(0, 4)).setAttribute('aGoes', column(4, 4)).setAttribute('aHow', column(8, 4)).setAttribute('aSeed', column(12, 3));
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  geometry.instanceCount = rows.length;
  const known = {
    ...plain.uniforms, ...uniforms, uLumps: { value: lumps() }, uSecond: { value: 0 }, uApex: { value: new Vector3() }, uAxis: { value: new Vector3() },
    uToSun: { value: toSun }, uSun: { value: sun }, uAbove: { value: above }, uBelow: { value: below },
  };
  const matter = (own, vertexShader, fragmentShader) => new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, uniforms: { ...known, ...own }, vertexShader, fragmentShader: fragmentShader.replace('//HAZE_PARS', hazePars).replace('//HAZE', haze) });
  const puffs = Object.assign(new Mesh(geometry, matter({ uMove: { value: -1 }, uWind: { value: new Vector3(...wind) } }, VERTEX, FRAGMENT)), { name: 'Gouffre_Dust', frustumCulled: false, renderOrder: 5 });

  // the shell at any moment of a movement
  const one = new Vector3(1, 1, 1), at_ = new Vector3(), turned = new Quaternion(), tracks = {};
  for (const [name, action] of Object.entries(gouffre.clips)) tracks[name] = ['position', 'quaternion'].map((k) => action.getClip().tracks.find((t) => t.name === `Body.${k}`).createInterpolant());
  const shell = (name, second, out) => { const [a, b] = tracks[name], t = Math.max(0, second); return out.compose(at_.fromArray(a.evaluate(t)), turned.fromArray(b.evaluate(t)), one); };

  // the edge of each turn, from near its tip to its door; when it comes out of the sand
  const FIRST = -30, LAST = -0.25, columns = Math.round(150 * (much < 1 ? 0.6 : 1)), lines = much < 1 ? 12 : 20, layers = much < 1 ? 1 : 2, edge = [], way = [], fall = [], faces = [], P = new Vector3(), Q = new Vector3(), M = new Matrix4();
  const rim = Array.from({ length: columns }, (_, i) => { const f = FIRST + ((LAST - FIRST) * i) / (columns - 1); return { f, p: onShell(f, 0.2), n: onShell(f, 0.2).sub(onShell(f, Math.PI)).normalize(), out: 99 }; });
  for (let t = 0.5; t < 15; t += 0.1) {
    shell('Rise', t, M);
    plain.at('Rise', t);
    for (const r of rim) if (r.out > 90 && (P.copy(r.p).applyMatrix4(M).y > plain.height(P.x, P.z))) r.out = t;
  }
  plain.at('Watch');
  rim.forEach((r, i) => { for (let j = 0; j < lines; j++) {
    edge.push(...r.p.toArray()); way.push(...r.n.toArray(), r.out); fall.push((PAST - 1) * STEP * (j / (lines - 1)) ** 1.4, r.f);
    if (i && j) { const a = i * lines + j; faces.push(a, a - 1, a - lines, a - lines, a - 1, a - lines - 1); }
  } });
  const sheet = new InstancedBufferGeometry();
  sheet.setAttribute('position', new BufferAttribute(new Float32Array(edge), 3)).setAttribute('aEdge', new BufferAttribute(new Float32Array(way), 4)).setAttribute('aFall', new BufferAttribute(new Float32Array(fall), 2));
  sheet.setAttribute('aLayer', new InstancedBufferAttribute(new Float32Array(layers).map((_, i) => i), 1));
  sheet.setIndex(faces);
  sheet.instanceCount = layers;
  const past = Array.from({ length: PAST }, () => new Matrix4()), shaken = new Float32Array(PAST), toShell = new Matrix4(), fromShell = new Matrix4(), tip = new Vector3().fromArray(apex), lean = (-11 * Math.PI) / 180, c = 10 * Math.cos(lean), d = 10 * Math.sin(lean);
  const upright = new Matrix4().set(0, 10, 0, tip.x, -d, 0, c, tip.y, c, 0, d, tip.z, 0, 0, 0, 1);        // from the shell's own axes (x ahead, y left, z up, tens of metres) to those of the file
  const curtains = Object.assign(new Mesh(sheet, matter({ uPast: { value: past }, uShaken: { value: shaken }, uToShell: { value: toShell }, uFromShell: { value: fromShell }, uRise: { value: 0 } }, FALLS, CURTAIN)), { name: 'Gouffre_Falls', frustumCulled: false, renderOrder: 4 });
  const up = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, shocks = [[10.7, 0.34, 0.9], [12.2, 0.26, 0.8], ...Object.values(slams).map((t) => [t, 0.1, 0.8])];
  const shakes = (name, t) => (name === 'Rise' ? shocks.reduce((v, [when, k, lasts]) => v + (t > when ? k * Math.exp((when - t) / lasts) : 0), 0) : name === 'Roar' ? 0.42 * up(2.5, 3.1, t) * up(6.4, 4.6, t) : name === 'Strike' ? 0.3 * up(falls, falls + 0.2, t) * up(falls + 2.5, falls + 0.5, t) : 0);
  const group = Object.assign(new Group(), { name: 'Gouffre_Sand' });
  group.add(curtains, puffs);
  return {
    group,
    /** Nothing is drawn while no movement raises any. */
    at(move, second) {
      group.visible = move in MOVES;
      if (!group.visible) return;
      const { uMove } = puffs.material.uniforms, { uRise } = curtains.material.uniforms;
      uMove.value = MOVES[move];
      known.uSecond.value = second;
      past.forEach((m, i) => { shell(move, second - i * STEP, m); shaken[i] = shakes(move, second - i * STEP); });
      known.uApex.value.copy(tip).applyMatrix4(past[0]);
      known.uAxis.value.copy(tip).negate().normalize().transformDirection(past[0]);
      fromShell.multiplyMatrices(past[0], upright);
      toShell.copy(fromShell).invert();
      uRise.value = move === 'Rise' ? 1 : 0;
      curtains.visible = move !== 'Sink' && second > 0;
    },
  };
}
