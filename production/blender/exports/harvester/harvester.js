/**
 * The spice harvester in a Three.js scene: an example for whoever puts it in the site. It is not used by Blender, nor by any other file here.
 *
 *   const harvester = await loadHarvester('harvester.glb', new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), renderer);
 *   scene.add(harvester.root);              // where it passes in the arena, in the axes of the site
 *   harvester.ground = (x, z) => height;    // of the sand, so that each pair of tracks finds its own; without it the sand is flat
 *   harvester.update(seconds);              // every frame, with the time since the one before
 *   harvester.works = false;                // it stops in two seconds; true: it starts again
 *   harvester.alarm = true;                 // the beacons
 *   harvester.light({ sun, sunE, sky });    // the light of the place, before the first picture and each time it changes, or the machine turns
 *   harvester.shade                         // { map, half }: how much of the sky it hides from the sand (alpha), metres to its left and ahead of it
 *
 * Three pieces, that can be taken one by one: how it moves (lib/harvester_motion.py and lib/harvester_rig.py, in the axes of Blender: x left,
 * y back, z up, one unit is five metres), what it is made of (lib/harvester_shader.py, in GLSL), and loadHarvester, which joins them.
 * Tried with three 0.188. More in docs/MATERIALS.md, "Spice harvester".
 */
import { BackSide, Color, CustomBlending, DoubleSide, DynamicDrawUsage, HalfFloatType, InstancedBufferAttribute, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshPhysicalMaterial, OneFactor, OrthographicCamera, PlaneGeometry, RedFormat, RepeatWrapping, Scene, ShaderMaterial, SkinnedMesh, SrcColorFactor, UnsignedByteType, Vector2, Vector3, Vector4, WebGL3DRenderTarget, WebGLRenderTarget, ZeroFactor } from 'three';

const PLACE = [-1400, 0, -1890], HEADING = 232;           // the middle of the machine when it has not moved yet; degrees, on the compass of Blender
const SUNK = 0.12;                                        // metres: how deep the shoes press the sand

// ====================================================================================================== how it moves
const TAU = 2 * Math.PI, RAD = Math.PI / 180, SIDES = [['L', 1], ['R', -1]];
const wave = (t, period, phase = 0) => Math.sin(TAU * (t / period + phase));
const ease = (k) => k * k * (3 - 2 * k), clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Metres that a pair of tracks climbs and comes down, `s` metres along its way: the crust is firm in places and gives in others. */
const bump = (s, seed) => 0.125 * Math.sin(s / 2.9 + 2.1 * seed) + 0.085 * Math.sin(s / 1.37 + 4.7 * seed + 0.8) + 0.03 * Math.sin(s / 0.61 + 1.3 * seed) - 0.07;
const slope = (s, seed) => Math.atan((bump(s + 3.6, seed) - bump(s - 3.6, seed)) / 7.2) / RAD;

// matrices and points used again at every frame
const store = { m: [], v: [], i: 0, j: 0 };
const mat = () => (store.m[store.i++] ??= new Matrix4()), vec = (x = 0, y = 0, z = 0) => (store.v[store.j++] ??= new Vector3()).set(x, y, z);
const by = (a, b) => mat().multiplyMatrices(a, b), go = (m, p) => vec().copy(p).applyMatrix4(m), less = (a, b) => vec().subVectors(a, b);
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), O = new Vector3();
/** A turn (radians) about an axis that passes by a point. */
function turn(axis, angle, about = O) {
  const m = mat().makeRotationAxis(axis, angle);
  const p = go(m, about);
  return m.setPosition(about.x - p.x, about.y - p.y, about.z - p.z);
}
/** The smallest turn that brings the direction a onto b. */
function lean(a, b) {
  const c = vec().crossVectors(a, b), n = c.length();
  return n < 1e-9 ? mat().identity() : turn(c.divideScalar(n), Math.atan2(n, a.dot(b)));
}
/** m, then moved so that `from` lands on `to`. m: a turn about the origin. */
function carry(m, from, to) {
  const p = go(m, from);
  return m.setPosition(to.x - p.x, to.y - p.y, to.z - p.z);
}
/** The same movement on the other side of the machine. */
function mirrored(m) {
  const q = mat().copy(m), e = q.elements;
  for (const k of [1, 2, 4, 8, 12]) e[k] = -e[k];
  return q;
}

/** Places of all the bones: what each carries, from where it stands at rest to where it stands now. rig: extras of the root of the model. */
class Skeleton {
  constructor(rig) {
    const v = (a) => new Vector3(...a);
    this.rig = rig;
    this.legs = rig.leg_order.map((name) => {
      const l = rig.legs[name], leg = { name, at: v(l.at), lengths: l.lengths, rams: Object.entries(l.rams).map(([k, [a, b]]) => [k, v(a), v(b)]) };
      for (const k of ['king', 'out', 'pin', 'hip', 'knee', 'ankle']) leg[k] = v(l[k]);
      return leg;
    });
    const line = rig.snout.line.map(v), n = line.length - 1;
    this.rings = rig.snout.rings.map((p, i) => {
      const j = 8 * i + 4, near = [j - 1, j, j + 1];
      return { p: line[j], way: line[j + 1].clone().sub(line[j - 1]).normalize(), line: near.map((k) => line[k]), share: near.map((k) => ease(clamp(k / n / 0.97, 0, 1))) };
    });
    this.funnel = v(rig.funnel);
    this.stays = Object.entries(rig.stays).map(([k, q]) => [k, v(q)]);
    this.top = v(rig.stay_top);
    this.jaw = v(rig.jaw);
    this.ram = rig.jaw_ram.map(v);
    this.axles = Object.fromEntries(rig.bones.filter((b) => /^(wheel|turret|fan)_/.test(b.name)).map((b) => [b.name, v(b.head)]));
    this.out = {};
  }
  /** One leg, between the hull and its tracks: it is solved on the left side. */
  leg(l, body, track, put) {
    const back = mat().copy(body).invert(), a = go(back, go(track, l.ankle)), d = less(a, l.king);
    const C = turn(Z, Math.atan2(l.out.x * d.y - l.out.y * d.x, l.out.dot(d)), l.king);
    const q = go(mat().copy(C).invert(), a), v = less(q, l.hip), [l1, l2] = l.lengths, L = Math.min(v.length(), (l1 + l2) * 0.9999);
    v.normalize();
    const bend = Math.acos(clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1)), up = vec().crossVectors(l.pin, v), rest = less(l.knee, l.hip);
    if (up.dot(rest) < 0) up.negate();
    const knee = vec().copy(l.hip).addScaledVector(v, l1 * Math.cos(bend)).addScaledVector(up, l1 * Math.sin(bend));
    const angle = (x, y) => Math.atan2(l.pin.dot(vec().crossVectors(x, y)), x.dot(y));
    const M1 = turn(l.pin, angle(rest, less(knee, l.hip)), l.hip), M2 = carry(turn(l.pin, angle(less(l.ankle, l.knee), less(q, knee))), l.knee, knee), base = by(body, C);
    put('coxa', base); put('thigh', by(base, M1)); put('shin', by(base, M2));
    for (const [name, a0, b0] of l.rams) {
      const a1 = name === 'lift' ? a0 : go(M1, a0), b1 = go(name === 'lift' ? M1 : M2, b0);
      this.ramOf(name, a0, b0, a1, b1, base, put);
    }
  }
  /** Two pieces of a ram whose pins go from a, b to a1, b1. */
  ramOf(name, a, b, a1, b1, base, put, rod = `${name}rod`) {
    const r = lean(less(b, a).normalize(), less(b1, a1).normalize());
    put(name, by(base, carry(mat().copy(r), a, a1)));
    put(rod, by(base, carry(mat().copy(r), b, b1)));
  }
  /** s: see `state`. */
  posture(s) {
    store.i = store.j = 0;
    const { out } = this, c = vec(0, 0, 2.4), [x, y, z, pitch, roll, yaw] = s.body;
    const B = by(by(by(mat().makeTranslation(x, y, z), turn(Z, yaw * RAD, c)), turn(Y, roll * RAD, c)), turn(X, pitch * RAD, c));
    const F = mat().makeTranslation(...s.funnel);
    out.root = mat().identity(); out.body = B; out.funnel = F; out.crown = by(F, turn(Z, s.crown * RAD, this.funnel));
    const hull = mat().extractRotation(B), fx = vec(...s.funnel);
    this.rings.forEach((r, i) => {                                   // the snout bends between the head and the funnel
      const [a, b, d] = r.line.map((p, k) => vec().copy(p).applyMatrix4(B).multiplyScalar(1 - r.share[k]).add(vec().addVectors(p, fx).multiplyScalar(r.share[k])));
      out[`snout_${i}`] = carry(by(lean(go(hull, r.way), less(d, a).normalize()), hull), r.p, b);
    });
    for (const [side, m] of SIDES) {
      const over = (q) => (m < 0 ? mirrored(q) : q), body = over(B);
      for (const [name, q] of this.stays) {                          // two cables: they stretch a little
        const a = vec(this.top.x * m, this.top.y, this.top.z), b = vec(q.x * m, q.y, q.z), a1 = go(B, a), b1 = go(name === 'snout' ? out[`snout_${this.rig.snout.stay}`] : F, b);
        const d0 = less(b, a), d1 = less(b1, a1), f = d1.length() / d0.length() - 1, e = d0.normalize(), grow = mat().set(1 + f * e.x * e.x, f * e.x * e.y, f * e.x * e.z, 0, f * e.x * e.y, 1 + f * e.y * e.y, f * e.y * e.z, 0, f * e.x * e.z, f * e.y * e.z, 1 + f * e.z * e.z, 0, 0, 0, 0, 1);
        out[`stay_${name}_${side}`] = carry(by(lean(e, d1.normalize()), grow), a, a1);
      }
      const J = by(turn(Z, -s[`jaw_${side}`] * RAD, this.jaw), turn(X, s.jaw_down * RAD, this.jaw)), [ra, rb] = this.ram;
      const put = (name, q) => { out[`${name}_${side}`] = over(q); };
      put('jaw', by(body, J));
      this.ramOf('jawram', ra, rb, ra, go(J, rb), body, put, 'jawrod');
      this.legs.forEach((l) => {
        const [dz, tip, bank] = s[`unit_${l.name}_${side}`], track = by(by(mat().makeTranslation(0, 0, dz), turn(Y, bank * m * RAD, l.at)), turn(X, tip * RAD, l.at));
        const T = (out[`unit_${l.name}_${side}`] = over(track));
        this.leg(l, body, track, (name, q) => { out[`${name}_${l.name}_${side}`] = over(q); });
        for (const [kind, w] of Object.entries(this.rig.wheels)) for (let i = 0; i < w.axles.length; i++) {
          const name = `wheel_${l.name}_${kind}${i}_${side}`;
          out[name] = by(T, turn(X, (s.run / (w.radius * this.rig.unit)) % TAU, this.axles[name]));
        }
      });
      out[`turret_${side}`] = by(B, turn(Z, s[`turret_${side}`] * RAD, this.axles[`turret_${side}`]));
    }
    for (let i = 0; i < 3; i++) out[`fan_${i + 1}`] = by(B, turn(Y, (i === 1 ? -1 : 1) * TAU * (s.fan % 1) + 0.4 * i, this.axles[`fan_${i + 1}`]));
    return out;
  }
}

/** What the machine does: seconds at work, seconds in all, metres it has come, metres its chains have run, how hard it works. */
export class Work {
  constructor(rig) { Object.assign(this, { rig, t: 0, clock: 0, run: 0, cut: 0, fan: 0, on: 1 }); }
  step(dt, works) {
    const { pace } = this.rig;
    this.on = clamp(this.on + (works ? dt : -dt) / 2, 0, 1);
    this.clock += dt; this.t += dt * this.on; this.fan += pace.fan * dt * (0.15 + 0.85 * this.on);
    this.run += pace.run * dt * this.on; this.cut += pace.chain * dt * this.on;
  }
  /** What the skeleton reads. under(leg, side): [height, degrees nose up, degrees to the side] of the sand under a pair of tracks, in metres. */
  state(under) {
    const { t, clock, run, cut, on } = this, { rig } = this, { pace } = rig, U = rig.unit;
    const s = { run, cut, crown: (pace.crown * cut) / pace.chain, fan: this.fan, jaw_down: pace.jaw, jaw_L: 2.5 + 4.5 * wave(t, 8.5, 0.05), jaw_R: 1.5 + 4 * wave(t, 10.5, 0.4), funnel: [0.2 * wave(t, 12, 0.1), 0.05 * wave(t, 7, 0.3), -0.015 + 0.02 * wave(t, 5.3)], turret_L: 16 + 26 * wave(clock, 13, 0.05), turret_R: -34 + 30 * wave(clock, 15, 0.55) };
    let sum = 0, side = 0, along = 0, far = 0, mean = 0;
    const got = [];
    rig.leg_order.forEach((w, i) => SIDES.forEach(([q, m], j) => {
      const y = rig.legs[w].king[1] * U, seed = i + 3 * j, z = bump(run - y, seed), g = under ? under(w, m) : [0, 0, 0];
      got.push([`unit_${w}_${q}`, g, z, slope(run - y, seed)]);
      sum += z; mean += g[0]; side += m * z; along += y * z; far += y * y;
    }));
    sum /= 6; mean /= 6;
    const ys = rig.leg_order.map((w) => rig.legs[w].king[1] * U), ym = (ys[0] + ys[1] + ys[2]) / 3;
    const roll = (-side / 84 / RAD) * 0.55, pitch = ((along - 6 * ym * sum) / (far - 6 * ym * ym) / RAD) * 0.55, hum = 0.0016 * on;
    for (const [name, g, z, tip] of got) s[name] = [(g[0] - mean + z) / U, -g[1] - tip, -g[2]];
    s.body = [0.012 * wave(clock, 4.1), hum * wave(clock, 0.137), (0.45 * sum) / U + hum * wave(clock, 0.113, 0.2), pitch + 0.1 * wave(clock, 3.7), roll + 0.14 * wave(clock, 5.1, 0.3), 0.1 * wave(clock, 9)];
    s.level = mean;
    return s;
  }
}

// ====================================================================================================== what it is made of
const KIND = { brushed: 0, coat: 1, alloy: 2, plain: 3, film: 4, lamp: 5, flood: 6, glass: 7 };
const GUN = [0.128, 0.11, 0.092], SMOKED = [0.082, 0.069, 0.057], UMBER = [0.12, 0.076, 0.044], PRIMER = [0.17, 0.066, 0.034], RUST = [0.255, 0.062, 0.024], NONE = [0, 0, 0];
/** Alloys of the plates of the shell, then of the armour: the share of the sheets below which each is used. */
const TONES = [[0, GUN], [0.22, [0.15, 0.098, 0.06]], [0.4, SMOKED], [0.54, [0.17, 0.108, 0.06]], [0.68, [0.17, 0.142, 0.112]], [0.82, UMBER], [0.93, [0.27, 0.232, 0.188]], [0, SMOKED], [0.4, [0.06, 0.05, 0.041]], [0.72, UMBER]];
/** Four rows of four: kind, roughness, metal, how well sand holds; then three colours, each with a number. */
const brushed = (first, count, rough, sand, dents, share) => [KIND.brushed, rough, 1, sand, first, count, share, dents];
const coat = (color, metal, rough, bare, sand, worn, primer, dents) => [KIND.coat, rough, metal, sand, ...color, worn, ...bare, dents, ...primer, 0];
const alloy = (color, rough, patina, polish, sand, relief = 1, heat = 0) => [KIND.alloy, rough, 1, sand, ...color, polish, ...patina, relief, ...NONE, heat];
const plain = (color, rough, sand) => [KIND.plain, rough, 0, sand, ...color, 0];
const film = (color) => [KIND.film, 0.55, 0, 0.75, ...color, 0];
const lamp = (color, always, lit) => [KIND.lamp, 0.16, 0, 0, ...color, always, ...NONE, lit];
export const KIT = {
  paint: brushed(0, 7, 0.36, 0.8, 0.3, 0.66), armour: brushed(7, 3, 0.4, 0.72, 0.35, 0.45), paint_dark: coat([0.04, 0.032, 0.025], 0, 0.46, [0.42, 0.34, 0.26], 0.75, 1, PRIMER, 0.3), rust: coat(RUST, 0, 0.46, [0.6, 0.5, 0.39], 0.7, 1, PRIMER, 0.3),
  mark_rust: film(RUST), mark_dark: film([0.56, 0.475, 0.355]), frame: coat([0.07, 0.054, 0.041], 0.45, 0.42, [0.5, 0.41, 0.32], 0.75, 0.9, [0.09, 0.055, 0.035], 0.1),
  bronze: alloy([0.56, 0.335, 0.165], 0.31, [0.2, 0.11, 0.055], 1.35, 0.65), metal: alloy([0.33, 0.285, 0.235], 0.42, [0.15, 0.122, 0.095], 1.18, 0.65), steel: alloy([0.42, 0.37, 0.312], 0.3, [0.18, 0.148, 0.116], 1.18, 0.5),
  chrome: alloy([0.76, 0.715, 0.65], 0.08, [0.48, 0.41, 0.33], 1.1, 0.22, 0.25), titan: alloy([0.47, 0.4, 0.33], 0.34, [0.25, 0.2, 0.16], 1.18, 0.45, 1, 1), tread: alloy([0.3, 0.255, 0.205], 0.46, [0.11, 0.085, 0.062], 1.5, 0.62),
  rubber: plain([0.02, 0.0165, 0.014], 0.62, 0.75), inside: plain([0.03, 0.0235, 0.018], 0.85, 0.55), cloth: plain([0.115, 0.082, 0.054], 0.85, 0.6),
  glass: [KIND.glass, 0.025, 0, 0, 0.62, 0.42, 0.22, 0.8], glow: lamp([1, 0.5, 0.16], 95, 0), beacon: lamp([1, 0.085, 0.012], 2, 420), screen: lamp([1, 0.45, 0.12], 14, 0), lamp: [KIND.flood, 0.1, 0, 0, 1, 0.74, 0.4, 240],
};

/** Tiling volume: three octaves of Perlin noise, eight cells of the first one a side. The one of the ornithopter. */
const VOLUME = /* glsl */ `
precision highp float; precision highp int;
uniform float uLayer, uSize;
uint mixed(ivec3 c) { uint h = uint(c.x) * 374761393u + uint(c.y) * 668265263u + uint(c.z) * 2246822519u; h = (h ^ (h >> 13)) * 1274126177u; h = (h ^ (h >> 15)) * 2654435761u; return h ^ (h >> 16); }
float side(uint h, vec3 p) { h &= 15u; float u = h < 8u ? p.x : p.y, w = (h == 12u || h == 14u) ? p.x : p.z, v = h < 4u ? p.y : w; return ((h & 1u) != 0u ? -u : u) + ((h & 2u) != 0u ? -v : v); }
float perlin(vec3 p, int n) {
  ivec3 i = ivec3(floor(p)); vec3 f = p - vec3(i), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); float s = 0.0;
  for (int k = 0; k < 8; k++) { ivec3 c = ivec3(k & 1, (k >> 1) & 1, k >> 2); vec3 w = mix(1.0 - u, u, vec3(c)); s += w.x * w.y * w.z * side(mixed((i + c) % n + n * 131), f - vec3(c)); }
  return 0.982 * s;
}
void main() { vec3 p = vec3(gl_FragCoord.xy, uLayer + 0.5) / uSize; gl_FragColor = vec4(0.5 + 0.4 * (perlin(p * 8.0, 8) + 0.6 * perlin(p * 16.0, 16) + 0.36 * perlin(p * 32.0, 32)), 0.0, 0.0, 1.0); }`;
export function noiseVolume(renderer, size = 128) {
  const target = new WebGL3DRenderTarget(size, size, size, { type: UnsignedByteType, format: RedFormat, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, depthBuffer: false }), t = target.texture;
  t.wrapS = t.wrapT = t.wrapR = RepeatWrapping;
  const uniforms = { uLayer: { value: 0 }, uSize: { value: size } }, quad = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ uniforms, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: VOLUME, depthTest: false, depthWrite: false }));
  quad.frustumCulled = false;
  const before = renderer.getRenderTarget(), eye = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  for (let i = 0; i < size; i++) { uniforms.uLayer.value = i; t.generateMipmaps = i === size - 1; renderer.setRenderTarget(target, i); renderer.render(quad, eye); }
  renderer.setRenderTarget(before);
  quad.geometry.dispose(); quad.material.dispose();
  return target;
}

/** Blender's own noise draws a slope at each node of a lattice. For its widest octaves, those that say where the great stains lie, the slopes of all
 *  the nodes the machine goes through are kept in two volumes: the stains then lie where they lie in Blender. Each lattice: its first node, how many,
 *  where it starts on the sheets of the volume; the second one stands on its side. */
const NODES = [
  { size: [274, 174, 62], grids: [{ from: [-37, -106, -2], count: [75, 173, 61], at: [0, 0] }, { from: [-98, -35, -2], count: [197, 58, 159], at: [76, 0], aside: true }] },
  { size: [197, 466, 11], grids: [{ from: [-98, -287, -1], count: [197, 466, 11], at: [0, 0] }] },
];
const DRAWN = /* glsl */ `
uint turned(uint x, int k) { return (x << k) | (x >> (32 - k)); }
uint drawn(ivec3 c) {
  uvec3 s = uvec3(c) + 0xdeadbeefu + 25u;
  s.z ^= s.y; s.z -= turned(s.y, 14); s.x ^= s.z; s.x -= turned(s.z, 11); s.y ^= s.x; s.y -= turned(s.x, 25); s.z ^= s.y; s.z -= turned(s.y, 16);
  s.x ^= s.z; s.x -= turned(s.z, 4); s.y ^= s.x; s.y -= turned(s.x, 14); s.z ^= s.y; s.z -= turned(s.y, 24); return s.z & 15u;
}
vec3 slope(ivec3 c) {
  uint h = drawn(c); float a = (h & 1u) != 0u ? -1.0 : 1.0, b = (h & 2u) != 0u ? -1.0 : 1.0; vec3 g = vec3(0.0);
  if (h < 8u) g.x += a; else g.y += a;
  if (h < 4u) g.y += b; else if (h == 12u || h == 14u) g.x += b; else g.z += b;
  return g;
}`;
function nodeVolumes(renderer) {
  const eye = new OrthographicCamera(-1, 1, 1, -1, 0, 1), before = renderer.getRenderTarget();
  const volumes = NODES.map(({ size, grids }) => {
    const target = new WebGL3DRenderTarget(...size, { type: UnsignedByteType, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false, depthBuffer: false }), layer = { value: 0 };
    const quad = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ uniforms: { uLayer: layer }, depthTest: false, depthWrite: false, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `
precision highp float; precision highp int; uniform int uLayer;
${DRAWN}
void main() {
  ivec3 t = ivec3(ivec2(gl_FragCoord.xy), uLayer); vec3 g = vec3(0.0);
  ${grids.map((g) => `if (t.x >= ${g.at[0]}) { ivec3 c = ivec3(${g.from}) + (t - ivec3(${g.at}, 0))${g.aside ? '.xzy' : ''}; g = slope(c)${g.aside ? '.xzy' : ''}; }`).join('\n  ')}
  gl_FragColor = vec4((g * 127.0 + 128.0) / 255.0, 1.0);
}` }));
    quad.frustumCulled = false;
    for (let i = 0; i < size[2]; i++) { layer.value = i; renderer.setRenderTarget(target, i); renderer.render(quad, eye); }
    quad.geometry.dispose(); quad.material.dispose();
    return target.texture;
  });
  renderer.setRenderTarget(before);
  return volumes;
}
/** The two widest octaves of the great stains, those one sees from afar, read at once: worked out one time, every half metre of the machine. */
const STAINS = { from: [-29, -84, 0], half: 0.5, count: [116, 272, 94] };
function stainVolume(renderer) {
  const { from, half, count } = STAINS, eye = new OrthographicCamera(-1, 1, 1, -1, 0, 1), before = renderer.getRenderTarget(), layer = { value: 0 };
  const target = new WebGL3DRenderTarget(...count, { type: HalfFloatType, format: RedFormat, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false, depthBuffer: false });
  const quad = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ uniforms: { uLayer: layer }, depthTest: false, depthWrite: false, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `
precision highp float; precision highp int; uniform int uLayer;
${DRAWN}
float octave(vec3 p) {
  vec3 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); ivec3 c = ivec3(i); float s = 0.0;
  for (int k = 0; k < 8; k++) { ivec3 o = ivec3(k & 1, (k >> 1) & 1, k >> 2); vec3 w = mix(1.0 - u, u, vec3(o)); s += w.x * w.y * w.z * dot(slope(c + o), f - vec3(o)); }
  return 0.982 * s; }
void main() { vec3 p = 0.28 * (vec3(${from.map((v) => v.toFixed(1)).join(', ')}) + ${half.toFixed(2)} * vec3(gl_FragCoord.xy, float(uLayer) + 0.5)); gl_FragColor = vec4(0.24766 * octave(p) + 0.13621 * octave(2.0 * p), 0.0, 0.0, 1.0); }` }));
  quad.frustumCulled = false;
  for (let i = 0; i < count[2]; i++) { layer.value = i; renderer.setRenderTarget(target, i); renderer.render(quad, eye); }
  renderer.setRenderTarget(before); quad.geometry.dispose(); quad.material.dispose();
  return target.texture;
}
const glv = (a) => `vec3(${a.map((v) => v.toFixed(1)).join(', ')})`;
const home = ({ from: [x, y, z], at: [a, b], aside }) => `vec3(${(x - a).toFixed(1)}, ${((aside ? z : y) - b).toFixed(1)}, ${(aside ? y : z).toFixed(1)})`;

/** Written on the points, and handed to the pixels. LINK: a shoe or a cutter. */
const POINTS = /* glsl */ `
attribute vec4 _paint, _part;       // tone of the sheet, distance to its border (its root), heat, open air; material, corner, tone again, on two bytes
uniform vec4 uBox, uUv;             // middle and half size of the box in which the positions are written; the same for uv
uniform float uEdge;
#ifdef LINK
attribute vec4 home; attribute vec2 lit;   // where this link stood when the machine left; the place it goes through: how open it is, how much sun there is on the sand it sees
#else
attribute vec4 _sight;              // which side of the point is open to the world
attribute vec4 _light, _sun;        // what comes back to it from around: of the sky, off the machine, then off the sand; of its lamps; the share of the sand in the next one: of the sun, as in the film, and how that changes with where it stands
uniform vec3 uFilm, uScale;         // where the sun stands in the film; how the light of the sun, its change and the lamps are written
#endif
uniform vec3 uSunAt, uSunE, uSkyE;  // the light of the place: where the sun is on the axes of the machine, then what the sun and the sky send to what faces them
centroid varying vec3 vBack; centroid varying float vOwn;    // the light that comes back; the share of the machine in it
const vec3 DUSTY = vec3(0.190, 0.141, 0.104), SANDY = vec3(0.525, 0.319, 0.189), AMBER = vec3(1.0, 0.52, 0.18);    // how dusty metal and the sand send light back, in the film; the colour of the lamps
varying vec3 vRest; centroid varying vec3 vRestN; varying vec2 vOn; varying vec4 vPaint; centroid varying vec4 vSight; centroid varying float vNook; flat varying int vSlot;`;
const POINTS_MAIN = /* glsl */ `
vOn = uUv.xy + uv * uUv.zw; vPaint = vec4((_part.z * 256.0 + _part.w) / 65535.0, _paint.y * _paint.y * uEdge, _paint.zw); vSlot = int(_part.x + 0.5); vNook = _part.y / 255.0;
#ifdef LINK
vRest = home.xyz + position; vRestN = mat3(instanceMatrix) * normal;
{ float open = vPaint.w * lit.x, up = 0.5 + 0.5 * normalize(mat3(modelMatrix) * vRestN).y;
  vec3 own = DUSTY * 0.2 * (1.0 - open) * (uSkyE + uSunAt.y * uSunE);
  vBack = own + SANDY * open * (1.0 - up) * (0.7 * uSkyE + lit.y * uSunE);
  vOwn = dot(own, vec3(1.0)) / max(dot(vBack, vec3(1.0)), 1e-6); vSight = vec4(0.0, 0.0, 0.0, open); vPaint.w = open * up; }
#else
{ float s = 0.5 + 0.5 * _sun.x, t = max(uScale.x * s * s + uScale.y * dot(_sun.yzw, uSunAt - uFilm), 0.0);
  vec3 own = DUSTY * (_light.x * uSkyE + t * (1.0 - _light.w) / 0.141 * uSunE) + AMBER * uScale.z * _light.z * _light.z;
  vBack = own + SANDY * (_light.y * uSkyE + t * _light.w / 0.319 * uSunE);
  vOwn = dot(own, vec3(1.0)) / max(dot(vBack, vec3(1.0)), 1e-6); }
vRest = uBox.xyz + position * uBox.w; vRestN = normal; vSight = vec4(mat3(modelMatrix) * (skinMatrix * vec4(2.0 * _sight.xyz / uBox.w, 0.0)).xyz, 2.0 * _sight.w);
#endif
#ifdef MARK
{ vec4 near_ = projectionMatrix * vec4(mvPosition.xyz * (1.0 - uLift / length(mvPosition.xyz)), 1.0); gl_Position.z = near_.z / near_.w * gl_Position.w; }   // the lighter sheet under it must not cover it
#endif`;

export const SURFACES = /* glsl */ `
precision highp int; precision highp sampler3D;
uniform sampler3D uVolume;
uniform vec4 uKit[84], uTones[10];
uniform float uAlarm, uSharp;       // the beacons, 0..1; the pixels of the finished picture are that much smaller than those drawn
varying vec3 vRest; centroid varying vec3 vRestN; varying vec2 vOn; varying vec4 vPaint; centroid varying vec4 vSight; centroid varying float vNook; flat varying int vSlot; centroid varying vec3 vBack; centroid varying float vOwn;
const vec3 SAND = vec3(0.52, 0.335, 0.175), SPICE = vec3(0.375, 0.135, 0.042);
float mr(float x, float a, float b, float c, float d) { return mix(c, d, smoothstep(a, b, x)); }
// ---- Blender's noise, out of the volume. x: its value; y: how much of it is too small for this pixel, as a variance. A threshold then becomes as
// soft as what it hides: from afar the machine keeps its colour, and does not sparkle
vec3 gDx, gDy;                      // one pixel, in metres of the machine
vec3 spread(float w) { return 0.0712 * smoothstep(vec3(0.35), vec3(1.6), w * vec3(1.0, 2.0, 4.0)); }
float volume(vec3 q, float w) { float lod = log2(max(w * 16.0, 1.0)); return lod > 6.0 ? 0.0 : (textureLod(uVolume, q / 8.0, lod).r - 0.5) * 2.5; }
float wideOf(vec3 k) { return max(length(gDx * k), length(gDy * k)); }
vec2 noise1(vec3 p, vec3 k, float gain) { float w = wideOf(k); return vec2(0.5 + gain * volume(p * k, w), gain * gain * dot(spread(w), vec3(1.0, 0.36, 0.13))); }
vec2 noise2(vec3 p, vec3 k, float gain) {
  float w = wideOf(k); vec3 q = p * k;
  return vec2(0.5 + gain * (volume(q, w) + 0.216 * volume(q * 8.0 + vec3(3.1, 5.7, 1.3), w * 8.0)), gain * gain * (dot(spread(w), vec3(1.0, 0.36, 0.13)) + 0.0467 * dot(spread(w * 8.0), vec3(1.0, 0.36, 0.13))));
}
#ifdef STAINS
uniform sampler3D uStains;
#endif
#ifdef EXACT
uniform sampler3D uNodes, uNodes2;
${DRAWN}
float faded(float w) { return smoothstep(0.35, 1.6, w); }
// one octave of Blender's noise: the card blends the slopes of the eight nodes around, in four readings
float octave(sampler3D nodes, vec3 p, vec3 from) {
  vec3 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0), one = 1.0 / vec3(textureSize(nodes, 0)), a = (i - from + 0.5) * one, b = a + one, m = a + u * one;
  vec3 g = textureLod(nodes, m, 0.0).xyz, far_ = vec3(textureLod(nodes, vec3(b.x, m.yz), 0.0).x, textureLod(nodes, vec3(m.x, b.y, m.z), 0.0).y, textureLod(nodes, vec3(m.xy, b.z), 0.0).z);
  return 0.982 * (255.0 / 127.0 * (dot(g, f) - dot(u, far_)) - 128.0 / 127.0 * dot(vec3(1.0), f - u));
}
void add(inout vec2 n, sampler3D nodes, vec3 p, vec3 from, float w, float a) { float s = faded(w); if (s < 1.0) n.x += a * (1.0 - s) * octave(nodes, p, from); n.y += 0.0712 * a * a * s; }
void add(inout vec2 n, vec3 p, float w, float a) { n += vec2(a * volume(p, w), a * a * dot(spread(w), vec3(1.0, 0.36, 0.13))); }     // the finer ones: as wide, elsewhere
float drawnHere(vec3 p) {              // the same octave without a volume, for the flecks: their lattice would be too large
  vec3 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); ivec3 c = ivec3(i); float s = 0.0;
  for (int k = 0; k < 8; k++) { ivec3 o = ivec3(k & 1, (k >> 1) & 1, k >> 2); vec3 w = mix(1.0 - u, u, vec3(o)); s += w.x * w.y * w.z * dot(slope(c + o), f - vec3(o)); }
  return 0.982 * s;
}
#endif
float over(float a, float b, vec2 n) { float m = 0.5 * (a + b), h = sqrt(0.25 * (b - a) * (b - a) + 3.0 * n.y); return smoothstep(m - h, m + h, n.x); }
float mr(vec2 n, float a, float b, float c, float d) { return mix(c, d, over(a, b, n)); }
// share of the pixel that lies within r of the border of its sheet; soft: at least so wide
float band(float e, float r, float soft, float px) { float p = max(px, soft); return clamp((min(e + 0.5 * p, r) - max(e - 0.5 * p, -r)) / p, 0.0, 1.0); }

struct Weather { float edge, px, tone, heat, up, front, dust, nook; vec2 cloud, fleck, grain, streak, wind; vec3 soil; };
Weather weather(float sand) {       // lengths in metres, but for \`edge\` and \`px\`, what a pixel covers of it: units of five metres, as in Blender
  Weather W;
  vec3 at = vec3(vRest.x, -vRest.z, vRest.y);                        // axes of Blender: left, back, up
  gDx = dFdx(at) * uSharp; gDy = dFdy(at) * uSharp;
  W.edge = max(vPaint.y, 0.0) / 5.0; W.px = length(vec2(dFdx(vPaint.y), dFdy(vPaint.y))) * uSharp / 5.0; W.tone = clamp(vPaint.x, 0.0, 1.0); W.heat = clamp(vPaint.z, 0.0, 1.0); W.nook = clamp(vNook, 0.0, 1.0);
  vec3 n = normalize(vRestN) * (gl_FrontFacing ? 1.0 : -1.0);
  W.up = n.y; W.front = n.z;
#ifdef EXACT
  const vec3 A = ${home(NODES[0].grids[0])}, B = ${home(NODES[0].grids[1])}, C = ${home(NODES[1].grids[0])};
  vec2 broad = vec2(0.5, 0.0), patch_ = broad, comb = broad; W.fleck = W.streak = broad;
  { vec3 p = at * 0.28; float w = wideOf(vec3(0.28)); add(broad, uNodes, p, A, w, 0.24766); add(broad, uNodes, 2.0 * p, A, 2.0 * w, 0.13621); add(broad, uNodes, 4.0 * p, A, 4.0 * w, 0.07492); add(broad, 8.0 * p, 8.0 * w, 0.0338); }
  { vec3 p = at * 1.25; float w = wideOf(vec3(1.25)); add(patch_, uNodes, p, A, w, 0.23697); add(patch_, 2.0 * p, 2.0 * w, 0.1273); }
  { const vec3 k = vec3(1.7, 0.2, 1.7); vec3 p = at * k; float w = wideOf(k); add(comb, uNodes, p.xzy, B, w, 0.19694); add(comb, uNodes, 2.0 * p.xzy, B, 2.0 * w, 0.12210); add(comb, 4.0 * p, 4.0 * w, 0.0787); }
  { const vec3 k = vec3(3.4, 3.4, 0.16); vec3 p = at * k; float w = wideOf(k); add(W.streak, uNodes2, p, C, w, 0.21686); add(W.streak, 2.0 * p, 2.0 * w, 0.13214); }
  { vec3 p = at * 3.0; float w = wideOf(vec3(3.0)), s = faded(w); if (s < 1.0) W.fleck.x += 0.19694 * (1.0 - s) * drawnHere(p); W.fleck.y += 0.0712 * 0.03879 * s; add(W.fleck, 2.0 * p, 2.0 * w, 0.12730); }
#else
#ifdef STAINS
  float wide_ = wideOf(vec3(1.12));
  vec2 broad = vec2(0.5 + textureLod(uStains, (at - ${glv(STAINS.from)}) / ${glv(STAINS.count.map((n) => n * STAINS.half))}, 0.0).r + 0.0749 * volume(at * 1.12, wide_), 0.00561 * dot(spread(wide_), vec3(1.0, 0.36, 0.13)));     // the narrower octaves lie elsewhere than in Blender
#else
  vec2 broad = noise1(at, vec3(0.28), 0.242);
#endif
  vec2 patch_ = noise1(at, vec3(1.25), 0.2321), comb = noise2(at, vec3(1.7, 0.2, 1.7), 0.20086);
  W.fleck = noise2(at, vec3(3.0), 0.20086); W.streak = noise2(at, vec3(3.4, 3.4, 0.16), 0.21641);
#endif
  W.cloud = vec2(0.42 * broad.x + 0.34 * patch_.x + 0.12, 0.1764 * broad.y + 0.1156 * patch_.y);
  W.grain = noise1(at, vec3(32.0), 0.23332);
  float v = vOn.y / 5.0, high = at.z, nook = W.nook;
  W.streak.x += 0.17 * mr(v, 0.0, 0.46, 1.0, 0.0) - 0.07;
  W.wind = noise1(at, vec3(9.0, 0.5, 9.0), 0.23332);
  // where the sand lies
  vec2 slid_ = noise2(at, vec3(5.2, 5.2, 0.2), 0.21641);
  vec2 laid = vec2(0.55 * comb.x + 0.30 * W.fleck.x + 0.15 * W.grain.x, 0.3025 * comb.y + 0.09 * W.fleck.y + 0.0225 * W.grain.y);
  float flat_ = smoothstep(0.42, 0.97, W.up) * mr(laid, 0.42, 0.60, 0.22, 1.0);
  float seam = band(W.edge, 0.025, 0.050, W.px) * mr(W.fleck, 0.36, 0.66, 0.05, 0.60) * mr(W.up, -0.30, 0.30, 0.30, 1.0);
  float corner = nook * mr(W.up, -0.45, 0.25, 0.10, 0.95) * mr(W.fleck, 0.30, 0.60, 0.40, 1.0);
  vec2 reach = vec2(0.90 * (1.0 - clamp(high / 8.5, 0.0, 1.0)) + (W.fleck.x - 0.5) * 1.15 + (W.grain.x - 0.5) * 0.55, 1.3225 * W.fleck.y + 0.3025 * W.grain.y);
  float low = over(0.56, 1.06, reach) * mr(W.up, -0.95, 0.25, 0.45, 1.0);
  float slid = over(0.52, 0.72, slid_) * mr(v, 0.0, 0.62, 1.0, 0.10) * mr(W.up, -0.55, 0.40, 0.10, 0.62);
  W.dust = clamp(max(max(max(flat_, seam), max(corner, low)), slid) * sand, 0.0, 1.0);
  // what it is made of: spice below, round the snout, in the works and where the plume falls back; pale sand everywhere else
  float works = mr(abs(at.x), 3.4, 4.8, 1.0, 0.0) * smoothstep(-15.0, -12.0, at.y) * mr(at.y, 23.0, 27.0, 1.0, 0.0) * 0.85;
  float where_ = max(max(mr(high, 4.0, 12.5, 1.0, 0.12), mr(at.y, -60.0, -52.0, 1.0, 0.0)), max(works, mr(at.y, 18.0, 36.0, 0.0, 0.62)));
  where_ *= mr(vec2(W.cloud.x + (W.fleck.x - 0.5) * 0.6, W.cloud.y + 0.36 * W.fleck.y), 0.34, 0.62, 0.55, 1.0);
  W.soil = mix(SAND * mix(0.80, 1.14, W.fleck.x), SPICE * mix(0.72, 1.18, W.fleck.x), where_);
  return W;
}

struct Surface { vec3 color; float metal, rough, height, brushed, keep; bool across; vec3 glow, tint; };
vec3 burnt(float h, vec3 a, vec3 b, vec3 c, vec3 d, vec3 e, vec4 at) {
  vec3 t = mix(vec3(1.0), a, clamp(h / at.x, 0.0, 1.0));
  t = mix(t, b, clamp((h - at.x) / (at.y - at.x), 0.0, 1.0)); t = mix(t, c, clamp((h - at.y) / (at.z - at.y), 0.0, 1.0));
  t = mix(t, d, clamp((h - at.z) / (at.w - at.z), 0.0, 1.0)); return mix(t, e, clamp((h - at.w) / (1.0 - at.w), 0.0, 1.0));
}
vec3 ramp4(float x, vec3 a, vec3 b, vec3 c, vec3 d, vec3 at) { return x < at.x ? mix(a, b, x / at.x) : x < at.y ? mix(b, c, (x - at.x) / (at.y - at.x)) : mix(c, d, clamp((x - at.y) / (at.z - at.y), 0.0, 1.0)); }
vec3 dirty(vec3 c, vec3 by, float k) { return c * mix(vec3(1.0), by, k); }

Surface surface() {
  vec4 K0 = uKit[4 * vSlot], K1 = uKit[4 * vSlot + 1], K2 = uKit[4 * vSlot + 2], K3 = uKit[4 * vSlot + 3];
  int kind = int(K0.x + 0.5); float rough = K0.y, heat = clamp(vPaint.z, 0.0, 1.0);
  Surface S = Surface(K1.rgb, K0.z, rough, 0.0, 0.0, 1.0, false, vec3(0.0), vec3(1.0));
  if (kind == ${KIND.lamp}) { S.color = vec3(0.78, 0.56, 0.32); S.glow = K1.rgb * (K1.w + K2.w * uAlarm * mix(1.0, 0.12, heat)); return S; }
  if (kind == ${KIND.flood}) { S.color = vec3(0.42, 0.29, 0.16); S.glow = mix(K1.rgb, vec3(1.0, 0.36, 0.07), smoothstep(0.15, 0.80, heat)) * pow(mix(1.0, 0.22, heat), 3.0) * K1.w; return S; }
  Weather W = weather(K0.w);
  float front = smoothstep(0.15, 0.95, W.front);
  if (kind == ${KIND.brushed}) {    // bare sheets, each with its own alloy and grain, and what is left of their paint
    float alloy = fract(W.tone * 7.31), tilt = (fract(W.tone * 23.7) - 0.5) * 0.10, seed = W.tone * 91.0;
    S.across = fract(W.tone * 13.9) < 0.24;
    vec2 at = (S.across ? vOn.yx : vOn) / 5.0; at.y += at.x * tilt;
    vec2 ax = dFdx(at) * uSharp, ay = dFdy(at) * uSharp;
    #define WIDE(k) max(length(ax * k), length(ay * k))
    vec2 kf = vec2(3.2, 520.0), kb = vec2(0.9, 34.0), ks = vec2(2.1, 95.0);
    float fine = 0.5 + 0.18608 * volume(vec3(at * kf, seed), WIDE(kf)), wb = WIDE(kb), ws = WIDE(ks);
    vec2 broad = vec2(0.5 + 0.23332 * volume(vec3(at * kb, seed + 3.7), wb), 0.0544 * dot(spread(wb), vec3(1.0, 0.36, 0.13)));
    vec2 scratch = vec2(0.5 + 0.26816 * volume(vec3(at * ks, seed + 5.1), ws), 0.0719 * dot(spread(ws), vec3(1.0, 0.36, 0.13)));
    float deep = over(0.735, 0.765, scratch);
    int first = int(K1.x + 0.5), count = int(K1.y + 0.5);
    vec3 c = uTones[first].rgb;
    for (int i = 1; i < count; i++) if (alloy >= uTones[first + i].w) c = uTones[first + i].rgb;
    c *= mix(vec3(0.80, 0.78, 0.75), vec3(1.14, 1.12, 1.08), clamp((fine - 0.30) / 0.40, 0.0, 1.0));
    c = dirty(c, vec3(0.72, 0.68, 0.62), mr(broad, 0.38, 0.66, 0.0, 0.40));
    c = dirty(c, vec3(0.70, 0.59, 0.46), mr(W.cloud, 0.42, 0.74, 0.0, 0.52));
    // the paint: eaten from the edges of the sheet
    vec2 eaten = vec2(W.edge - (fract(W.tone * 41.7) * 0.17 + 0.012 + (W.fleck.x - 0.5) * 0.50 + (W.wind.x - 0.5) * 0.30 + (W.cloud.x - 0.5) * 0.62), 0.25 * W.fleck.y + 0.09 * W.wind.y + 0.384 * W.cloud.y + 0.083 * W.px * W.px);
    float paint = fract(W.tone * 17.13) < K1.z ? over(-0.0012, 0.0012, eaten) * mr(vec2(W.fleck.x + 0.24 * W.grain.x, W.fleck.y + 0.0576 * W.grain.y), 0.775, 0.785, 1.0, 0.0) : 0.0, any_ = fract(W.tone * 5.9);
    if (paint > 0.0) {
      vec3 p = count > 3 ? ramp4(any_, vec3(0.168, 0.098, 0.050), vec3(0.122, 0.077, 0.045), vec3(0.205, 0.138, 0.082), vec3(0.098, 0.062, 0.037), vec3(0.40, 0.70, 0.90)) : mix(vec3(0.090, 0.060, 0.038), vec3(0.128, 0.080, 0.045), min(any_ / 0.6, 1.0));
      p = mix(p, vec3(0.34, 0.245, 0.150), smoothstep(0.05, 0.95, W.up) * 0.26);
      p = dirty(p, vec3(0.72, 0.62, 0.50), mr(W.cloud, 0.36, 0.66, 0.0, 0.45));
      c = mix(c, mix(p, vec3(0.075, 0.048, 0.032), mr(eaten, 0.0040, 0.0110, 1.0, 0.0)), paint);
    }
    float run = over(0.50, 0.74, W.streak) * mr(W.edge, 0.0, 0.34, 0.62, 0.04), grime = band(W.edge, 0.015, 0.030, W.px) * mr(W.fleck, 0.32, 0.70, 0.25, 0.90);
    c = dirty(dirty(c, vec3(0.42, 0.32, 0.23), run), vec3(0.30, 0.22, 0.15), grime);
    c *= burnt(W.heat, vec3(1.0, 0.86, 0.62), vec3(0.86, 0.55, 0.30), vec3(0.52, 0.34, 0.30), vec3(0.36, 0.31, 0.31), vec3(0.22, 0.19, 0.17), vec4(0.35, 0.55, 0.72, 0.86));
    float bright = band(W.edge, 0.00425, 0.0065, W.px) * mr(W.fleck, 0.36, 0.60, 0.25, 1.0), blast = over(0.855, 0.875, vec2(W.fleck.x + 0.22 * W.grain.x + 0.04 * front, W.fleck.y + 0.0484 * W.grain.y)), shine = max(max(bright, 0.8 * deep), blast), soiled = max(run, grime);
    S.color = mix(c, vec3(0.66, 0.58, 0.48), shine);
    float r = rough + mix(-0.07, 0.10, clamp((fine - 0.25) / 0.50, 0.0, 1.0)) + mr(W.cloud, 0.3, 0.75, 0.0, 0.10) + front * over(0.45, 0.78, W.wind) * 0.18;
    r = mix(r, mr(W.cloud, 0.3, 0.7, count > 3 ? 0.45 : 0.45, 0.62), paint);
    S.rough = mix(mix(r, 0.62, soiled), 0.30, shine);
    S.metal = (1.0 - 0.45 * soiled) * (1.0 - paint * (1.0 - shine));
    S.height = W.cloud.x * 0.010 * K1.w + W.fleck.x * 0.00022 + fine * 0.000035 - deep * 0.00010 + paint * 0.00016;
    S.brushed = 0.78 * (1.0 - W.dust);
  } else if (kind == ${KIND.coat}) {                                 // paint over metal: runs, chips with their primer, scouring
    float worn = K1.w; vec3 color = K1.rgb, c = mix(0.86 * color, min(1.09 * color, 1.0), W.tone);
    c = dirty(c, vec3(0.86, 0.78, 0.66), mr(W.cloud, 0.30, 0.72, 0.0, 0.55));
    c = dirty(c, vec3(0.30, 0.21, 0.13), over(0.50, 0.74, W.streak) * mr(W.edge, 0.0, 0.32, 0.62, 0.10));
    c = dirty(c, vec3(0.36, 0.26, 0.17), band(W.edge, 0.014, 0.028, W.px) * mr(W.fleck, 0.32, 0.70, 0.25, 0.85));
    float far = (mr(W.fleck, 0.50, 0.74, 0.0, 0.0125) + front * 0.0035) * worn, edge = max(W.edge + (W.grain.x - 0.5) * 0.0030, 0.0), off = 0.03 * (1.0 - worn);
    vec2 hit = vec2(W.fleck.x + 0.22 * W.grain.x + 0.050 * front, W.fleck.y + 0.0484 * W.grain.y);
    float chip = max(band(edge, far, 0.0012, W.px), over(0.845 + off, 0.853 + off, hit)), rim = max(band(edge, 1.22 * far + 0.0004, 0.0012, W.px), over(0.828 + off, 0.836 + off, hit));
    float scour = over(0.54, 0.80, W.wind) * mr(W.front, -0.5, 0.8, 0.18, 0.75);
    c = mix(mix(c, min(1.25 * color + 0.05, 1.0), 0.55 * scour), K3.rgb, rim);
    S.color = mix(c, mix(0.72 * K2.rgb, K2.rgb, W.fleck.x), chip);
    S.metal = mix(mix(K0.z, 0.0, rim), 1.0, chip);
    S.rough = mix(mix(rough + mix(-0.06, 0.10, clamp((W.cloud.x - 0.25) / 0.5, 0.0, 1.0)) + 0.16 * scour, 0.72, rim), 0.36, chip);
    S.height = W.cloud.x * 0.010 * K2.w + W.fleck.x * 0.00030 + W.grain.x * 0.000022 - chip * 0.00022 - rim * 0.00010;
  } else if (kind == ${KIND.alloy}) {                                // cast metal: tarnish in patches, bright edges
    float p = over(0.36, 0.68, vec2(W.cloud.x + 0.8 * (W.fleck.x - 0.5), W.cloud.y + 0.64 * W.fleck.y)), bright = band(W.edge, 0.00365, 0.0057, W.px) * mr(W.fleck, 0.40, 0.62, 0.20, 1.0);
    vec3 c = dirty(mix(0.94 * K1.rgb, K2.rgb, p), vec3(0.80, 0.78, 0.76), W.tone);
    c = mix(c, min(K1.w * K1.rgb, 1.0), bright);
    if (K3.w > 0.5) c *= burnt(W.heat, vec3(0.98, 0.84, 0.60), vec3(0.80, 0.48, 0.24), vec3(0.42, 0.24, 0.21), vec3(0.34, 0.27, 0.27), vec3(0.20, 0.17, 0.15), vec4(0.30, 0.52, 0.70, 0.84));
    S.color = c; S.metal = K0.z - 0.12 * p;
    S.rough = mix(mix(rough, min(rough + 0.20, 1.0), p) + 0.08 * over(0.45, 0.75, W.wind), max(rough - 0.10, 0.05), bright);
    S.height = (W.fleck.x * 0.00035 + W.grain.x * 0.000030) * K2.w;
  } else if (kind == ${KIND.plain}) { S.color = K1.rgb * mix(0.70, 1.25, W.fleck.x); S.height = W.fleck.x * 0.0003;
  } else if (kind == ${KIND.film}) {                                 // a painted mark: worn from its edges, gone where the sheet under it lost its paint
    float edge = W.edge + (W.grain.x - 0.5) * 0.0024, far = mr(W.fleck, 0.50, 0.78, 0.0, 0.0085) + front * 0.0020;
    vec2 rub = vec2(0.62 * W.wind.x + 0.42 * W.fleck.x + 0.06 * front, 0.384 * W.wind.y + 0.176 * W.fleck.y);
    S.keep = (1.0 - band(edge, far, 0.0010, W.px)) * mr(rub, 0.655, 0.700, 1.0, 0.0) * mr(vec2(W.fleck.x + 0.22 * W.grain.x, W.fleck.y + 0.0484 * W.grain.y), 0.800, 0.812, 1.0, 0.0);
    S.color = dirty(mix(0.84 * K1.rgb, min(1.10 * K1.rgb, 1.0), W.tone), vec3(0.80, 0.70, 0.60), mr(W.cloud, 0.30, 0.72, 0.0, 0.55));
    S.rough = rough + mix(-0.05, 0.10, clamp((W.cloud.x - 0.25) / 0.5, 0.0, 1.0));
  } else {                                                           // a tinted pane: what goes through it, and the film of dust on it
    float film = clamp(K1.w * (0.30 * mr(W.edge, 0.004, 0.125, 1.0, 0.0) * mr(W.fleck, 0.30, 0.66, 0.25, 1.0) + mr(W.streak, 0.50, 0.78, 0.0, 0.07) + mr(W.cloud, 0.45, 0.75, 0.006, 0.030)), 0.0, 1.0);
    S.tint = mix(0.88 * K1.rgb, min(1.08 * K1.rgb, 1.0), W.tone) * mix(vec3(1.0), vec3(0.42, 0.33, 0.24), 0.6 * smoothstep(0.35, 1.0, W.up));
    S.color = SAND * film; S.keep = 1.0 - film; return S;
  }
  S.color = dirty(S.color, vec3(0.34, 0.25, 0.17), W.nook);
  S.color = mix(S.color, W.soil, W.dust); S.metal *= 1.0 - W.dust; S.rough = mix(S.rough, 0.94, W.dust);
  S.height *= 5.0;
  return S;
}
// the relief h (metres) bends the surface: Mikkelsen's bump, from the neighbouring pixels
vec3 bumped(vec3 n, vec3 at, float h) {
  vec3 sx = dFdx(at), sy = dFdy(at), r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  vec3 b = abs(det) * n - min(length(g), 0.6 * abs(det)) * (g / max(length(g), 1e-20)); float l = length(b);
  return l > 1e-12 ? b / l : n;
}
// ---- the light of the place. The sky in the mean, as a surface that looks towards n sees it
uniform vec3 uSky[9];
vec3 skyMean(vec3 n) {
  return max(uSky[0] + uSky[1] * n.x + uSky[2] * n.y + uSky[3] * n.z + uSky[4] * n.x * n.y + uSky[5] * n.y * n.z + uSky[6] * n.z * n.x + uSky[7] * (n.x * n.x - n.z * n.z) + uSky[8] * (3.0 * n.y * n.y - 1.0), vec3(0.0));
}
// what a surface reflects of the sand around the machine, beside what it would where all of it is in the sun. p: from the middle of the machine, r: the way of the reflection, both on its axes; wide: how blurred it is
uniform sampler2D uLand; uniform vec4 uLandAt; uniform mat4 uHome; uniform vec3 uLandDark;
vec3 land(vec3 p, vec3 r, float wide) {
  float down = clamp(0.5 - 0.5 * r.y / max(wide, 0.03), 0.0, 1.0), far = max(p.y, 0.0) / max(-r.y, 0.06);
  if (down <= 0.0) return vec3(1.0);
  vec2 at = (p.xz + r.xz * far - uLandAt.xy) * uLandAt.zw;
  return mix(vec3(1.0), mix(uLandDark, vec3(1.0), textureLod(uLand, at, log2(max(far * wide * uLandAt.z * float(textureSize(uLand, 0).x), 1.0))).r), down);
}
// share of the world open towards d
float sight(vec3 d) { return gl_FrontFacing ? clamp(vSight.w + dot(vSight.xyz, d), 0.0, 1.0) : 0.04; }      // the back of a sheet looks into the machine
float open_() { return gl_FrontFacing ? clamp(vPaint.w, 0.0, 1.0) : 0.04; }`;

/** Puts all of it in the physical material of Three.js. */
function dress(material, uniforms, also) {
  const link = 'LINK' in material.defines, mark = 'MARK' in material.defines, pane = material.defines.PANE;
  material.onBeforeCompile = (p) => {
    Object.assign(p.uniforms, uniforms);
    p.vertexShader = p.vertexShader.replace('#include <normal_pars_vertex>', 'centroid varying vec3 vNormal;').replace('#include <common>', `#include <common>\n${mark ? 'uniform float uLift;' : ''}${POINTS}`).replace('#include <fog_vertex>', `#include <fog_vertex>\n${POINTS_MAIN}`);
    p.fragmentShader = p.fragmentShader.replace('#include <normal_pars_fragment>', 'centroid varying vec3 vNormal;               // asked on the surface, never beside it: no spark along the outlines').replace('void main() {', `${SURFACES}\nvoid main() {`)
      .replace('#include <normal_fragment_maps>', `
        Surface S = surface();
        ${mark ? 'if (S.keep < 0.03) discard; diffuseColor.a = S.keep;' : ''}
        ${pane ? 'if (!gl_FrontFacing) discard;' : ''}
        diffuseColor.rgb = S.color; roughnessFactor = S.rough; metalnessFactor = S.metal; totalEmissiveRadiance += S.glow;
        normal = bumped(normal, -vViewPosition, S.height);`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef USE_ANISOTROPY
        { float a2 = pow2(material.roughness), aspect = sqrt(1.0 - 0.9 * S.brushed);     // as Blender does: rougher along the sheet, smoother across
          material.anisotropy = 0.6 * S.brushed; material.alphaT = min(a2 / aspect, 1.0); material.roughness = sqrt(a2 * aspect);
          vec3 along = tbn[0] - normal * dot(normal, tbn[0]); if (!(dot(along, along) > 1e-4)) along = cross(abs(normal.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0), normal);   // square to the surface, whatever the sheet
          along = normalize(along); if (S.across) along = cross(normal, along);
          material.anisotropyT = along; material.anisotropyB = cross(normal, along); }
        #endif`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        { // the machine hides a part of the world from itself, and light comes back to it from what is around: from its own sheets, and from the sand
          vec3 n = (vec4(geometryNormal, 0.0) * viewMatrix).xyz, r = (vec4(reflect(-geometryViewDir, geometryNormal), 0.0) * viewMatrix).xyz, back = (gl_FrontFacing ? 1.0 : 0.3) * max(vBack, 0.0);
          vec3 at = (uHome * vec4(cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz, 1.0)).xyz, own = back * clamp(vOwn, 0.0, 1.0) * RECIPROCAL_PI / max(1.0 - vSight.w - 0.667 * dot(vSight.xyz, n), 0.15);
          radiance = mix(own, radiance * land(at, mat3(uHome) * r, material.roughness * material.roughness), sight(r));
          irradiance = PI * skyMean(n) * open_() + back; }`);
    also?.(p);
    // what is behind a pane is first multiplied by its tint, then its shine is added
    if (pane) p.fragmentShader = p.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
      { float f = F_Schlick(0.056, 1.0, saturate(dot(geometryNormal, geometryViewDir)));
        gl_FragColor = vec4(${pane === 'tint' ? 'S.keep * (1.0 - f) * S.tint' : 'reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + S.keep * (reflectedLight.directSpecular + reflectedLight.indirectSpecular)'}, 1.0); }`);
  };
  material.customProgramCacheKey = () => `harvester ${link} ${mark} ${pane} ${'EXACT' in material.defines} ${'STAINS' in material.defines}`;
  return material;
}

/** The sky in the mean, as a surface that looks towards n sees it, in nine numbers for each colour (skyMean); and what it sends to flat ground. sky(d): red, green, blue. */
function skyMeans(sky) {
  const seen = [], flat = [0, 0, 0], A = Array.from({ length: 9 }, () => new Float64Array(12)), J = 24, I = 64, N = 300, d = new Vector3();
  for (let j = 0; j < J; j++) for (let i = 0; i < I; i++) {
    const a = ((j + 0.5) / J) * Math.PI / 2, b = ((i + 0.5) / I) * TAU, w = Math.cos(a) * (Math.PI / 2 / J) * (TAU / I);
    const c = sky(d.set(Math.cos(a) * Math.cos(b), Math.sin(a), Math.cos(a) * Math.sin(b)));
    seen.push([d.x, d.y, d.z, w, ...c]);
    for (let k = 0; k < 3; k++) flat[k] += c[k] * d.y * w;
  }
  for (let k = 0; k < N; k++) {
    const y = 1 - (2 * (k + 0.5)) / N, r = Math.sqrt(1 - y * y), a = k * 2.399963, x = r * Math.cos(a), z = r * Math.sin(a), sum = [0, 0, 0];
    let share = 0;
    if (y < -0.92) continue;                              // it sees no sky
    for (const q of seen) { const c = (x * q[0] + y * q[1] + z * q[2]) * q[3]; if (c > 0) { share += c; for (let e = 0; e < 3; e++) sum[e] += c * q[4 + e]; } }
    const f = [1, x, y, z, x * y, y * z, z * x, x * x - z * z, 3 * y * y - 1];
    for (let m = 0; m < 9; m++) { for (let n = 0; n < 9; n++) A[m][n] += share * f[m] * f[n]; for (let e = 0; e < 3; e++) A[m][9 + e] += f[m] * sum[e]; }
  }
  for (let m = 0; m < 9; m++) {                           // Gauss, Jordan
    const p = A.slice(m).reduce((b, row, i) => (Math.abs(row[m]) > Math.abs(A[b][m]) ? m + i : b), m);
    [A[m], A[p]] = [A[p], A[m]];
    for (let n = 0; n < 9; n++) if (n !== m) { const g = A[n][m] / A[m][m]; for (let c = m; c < 12; c++) A[n][c] -= g * A[m][c]; }
  }
  return { flat, nine: A.map((row, m) => new Vector3(row[9] / row[m], row[10] / row[m], row[11] / row[m])) };
}

/** The shadow of the machine is drawn at one picture out of `every`, and goes along with it in between: it works slowly, and its shape does not change in a wink.
 *  Before each picture: carry(); after it: carry.done(). light: a DirectionalLight that follows the machine; its shadow map is this one's alone. */
export function shadowCarrier(renderer, light, root, every = 3) {
  const drawn = new Matrix4(), then = new Vector3(), now = new Vector3(); let n = 0;
  renderer.shadowMap.autoUpdate = false;
  const carry = () => {
    if (!carry.never && (n % every === 0 || carry.again)) { renderer.shadowMap.needsUpdate = true; return; }
    now.setFromMatrixPosition(root.matrixWorld).sub(then); light.shadow.matrix.copy(drawn).multiply(new Matrix4().makeTranslation(-now.x, -now.y, -now.z)); };
  carry.never = carry.again = false;                                                                   // true: draw it at the next picture, whatever the turn
  carry.done = () => { if (!carry.never && (n % every === 0 || carry.again)) { drawn.copy(light.shadow.matrix); then.setFromMatrixPosition(root.matrixWorld); carry.again = false; } n++; };
  return carry;
}

// ====================================================================================================== both together
/** also(shader): what the scene adds to the materials, such as its haze. stains: the great stains where Blender puts them, and the small ones elsewhere; false for
 *  phones: all of them elsewhere. exact: every one where Blender puts it, to compare with its pictures: two and a half times as many readings. */
export async function loadHarvester(url, loader, renderer, { also, place = PLACE, heading = HEADING, lift = 0.06, exact = false, stains = true } = {}) {
  const { scene } = await loader.loadAsync(url);
  let root = null;
  scene.traverse((o) => { if (o.userData.rig) root = o; });
  const { rig, materials, places, uv, edge, light: told } = root.userData;
  const skeleton = new Skeleton(rig), work = new Work(rig), U = rig.unit, part = (name) => { let got; root.traverse((o) => { if (o.name === name) got = o; }); return got.isMesh ? got : got.children.find((o) => o.isMesh); };
  const body = part('Harvester_Body'), marks = part('Harvester_Marks'), shoes = part('Harvester_shoes'), cutters = part('Harvester_cutters'), glass = part('Harvester_Glass'), shine = glass.clone();

  // what it is made of
  const kit = new Float32Array(16 * 21), unpack = body.skeleton.boneInverses[body.skeleton.bones.findIndex((b) => b.name === 'root')].elements;
  materials.forEach((name, i) => kit.set(KIT[name], 16 * i));
  const uniforms = {
    uVolume: { value: noiseVolume(renderer).texture }, uKit: { value: kit }, uTones: { value: new Float32Array(TONES.flatMap(([at, c]) => [...c, at])) }, uAlarm: { value: 0 }, uSharp: { value: 1 }, uLift: { value: lift },
    uSunAt: { value: new Vector3(0, 1, 0) }, uSunE: { value: new Vector3() }, uSkyE: { value: new Vector3() }, uFilm: { value: new Vector3(...told.sun) }, uScale: { value: new Vector3(told.back, told.tilt, told.glow * Math.PI) },
    uSky: { value: Array.from({ length: 9 }, () => new Vector3()) }, uLand: { value: null }, uLandAt: { value: new Vector4() }, uLandDark: { value: new Vector3(1, 1, 1) }, uHome: { value: new Matrix4() },
    ...(exact && Object.fromEntries(nodeVolumes(renderer).map((t, i) => [['uNodes', 'uNodes2'][i], { value: t }]))),
    ...(stains && !exact && { uStains: { value: stainVolume(renderer) } }),
    uBox: { value: new Vector4(unpack[12], unpack[13], unpack[14], unpack[0]) }, uUv: { value: new Vector4(uv[0][0], uv[1][0], uv[0][1], uv[1][1]) }, uEdge: { value: edge },
  };
  const skin = dress(new MeshPhysicalMaterial({ anisotropy: 1, side: DoubleSide, shadowSide: BackSide }), uniforms, also), painted = new MeshPhysicalMaterial({ anisotropy: 1, alphaToCoverage: true }), links = new MeshPhysicalMaterial({ anisotropy: 1 });
  painted.defines.MARK = ''; links.defines.LINK = '';
  if (exact) for (const m of [skin, painted, links]) m.defines.EXACT = ''; else if (stains) for (const m of [skin, painted, links]) m.defines.STAINS = '';
  body.material = skin; marks.material = dress(painted, uniforms, also); shoes.material = cutters.material = dress(links, uniforms, also);
  const pane = (kind, blendSrc, blendDst) => { const m = new MeshPhysicalMaterial({ ior: 1.62, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc, blendDst }); m.defines.PANE = kind; return dress(m, uniforms, also); };
  glass.material = pane('tint', ZeroFactor, SrcColorFactor); shine.material = pane('shine', OneFactor, OneFactor);
  shine.name = 'Harvester_Shine'; shine.renderOrder = 1; glass.parent.add(shine);
  const sheet = part('Harvester_Shade'), box = sheet.geometry.boundingBox ?? (sheet.geometry.computeBoundingBox(), sheet.geometry.boundingBox), shade = { map: sheet.material.map, half: [box.max.x, box.max.z] };
  sheet.removeFromParent();
  for (const o of [body, marks, shoes, cutters, glass, shine]) { o.frustumCulled = false; o.receiveShadow = true; o.castShadow = ![marks, glass, shine].includes(o); }

  // what runs: each link keeps its own wear all the way round
  const lit = [shoes, cutters].map((o) => {
    const home = new Float32Array(4 * o.count);
    for (let i = 0; i < o.count; i++) home.set([o.instanceMatrix.array[16 * i + 12], o.instanceMatrix.array[16 * i + 13], o.instanceMatrix.array[16 * i + 14], i], 4 * i);
    const a = new InstancedBufferAttribute(new Float32Array(2 * o.count).fill(1), 2).setUsage(DynamicDrawUsage);
    o.geometry.setAttribute('home', new InstancedBufferAttribute(home, 4)); o.geometry.setAttribute('lit', a);
    o.instanceMatrix.setUsage(DynamicDrawUsage);
    return a;
  });
  // the sand around it, white where it is in the sun: its sheets thrown flat on the ground, along the light. What it reflects of the sand is read there
  const flat = new WebGLRenderTarget(512, 512, { format: RedFormat, type: UnsignedByteType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, depthBuffer: false });
  const thrown = new SkinnedMesh(body.geometry, new ShaderMaterial({ side: DoubleSide, depthTest: false, depthWrite: false, uniforms: { uSunAt: uniforms.uSunAt, uLandAt: uniforms.uLandAt, uHome: uniforms.uHome },
    vertexShader: `#include <common>
      #include <skinning_pars_vertex>
      uniform vec3 uSunAt; uniform vec4 uLandAt; uniform mat4 uHome;
      void main() {
        #include <skinbase_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        vec3 p = (uHome * modelMatrix * vec4(transformed, 1.0)).xyz;
        gl_Position = vec4((p.xz - uSunAt.xz * max(p.y, 0.0) / max(uSunAt.y, 0.08) - uLandAt.xy) * uLandAt.zw * 2.0 - 1.0, 0.0, 1.0); }`,
    fragmentShader: 'void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); }' }));
  thrown.bind(body.skeleton, body.bindMatrix); thrown.frustumCulled = false; thrown.matrixAutoUpdate = false; uniforms.uLand.value = flat.texture;
  const stage = new Scene().add(thrown), from = new OrthographicCamera(-1, 1, 1, -1, 0, 1), white = new Color(1, 1, 1);
  function throwShadow() {
    const s = uniforms.uSunAt.value, k = 45.4 / Math.max(s.y, 0.08), x = [-28.4, 28.4, -28.4 - s.x * k, 28.4 - s.x * k], z = [-51.8, 83.9, -51.8 - s.z * k, 83.9 - s.z * k], x0 = Math.min(...x) - 6, z0 = Math.min(...z) - 6;
    uniforms.uLandAt.value.set(x0, z0, 1 / (Math.max(...x) + 6 - x0), 1 / (Math.max(...z) + 6 - z0));
    root.updateWorldMatrix(true, true); uniforms.uHome.value.copy(root.matrixWorld).invert(); thrown.matrix.copy(body.matrixWorld);
    const was = renderer.getRenderTarget(), colour = renderer.getClearColor(new Color()), alpha = renderer.getClearAlpha(), clears = renderer.autoClear;
    renderer.autoClear = true; renderer.setClearColor(white, 1); renderer.setRenderTarget(flat); renderer.render(stage, from);
    renderer.setRenderTarget(was); renderer.setClearColor(colour, alpha); renderer.autoClear = clears;
  }
  const bones = body.skeleton.bones.map((bone, i) => { bone.matrixAutoUpdate = false; return { bone, name: rig.bones[i].name, head: new Vector3(...rig.bones[i].head) }; });
  if (bones.some((b) => b.bone.name.replace(/[^a-z0-9]/gi, '') !== b.name.replace(/[^a-z0-9]/gi, ''))) throw new Error('harvester: the bones are not in the order of the file');
  /** From the axes and units of Blender to those of the site. */
  const site = (m, to) => {
    const e = m.elements;
    return to.set(e[0], e[8], -e[4], e[12] * U, e[2], e[10], -e[6], e[14] * U, -e[1], -e[9], e[5], -e[13] * U, 0, 0, 0, 1);
  };
  const at = new Matrix4(), local = new Matrix4(), all = new Matrix4(), pitch = rig.belt.length * U / rig.belt.shoes, link = rig.chain.length * U / rig.chain.cutters;
  const along = (line, u, out) => { const n = line.length, i = Math.floor(u), f = u - i, a = line[((i % n) + n) % n], b = line[(((i + 1) % n) + n) % n]; for (let k = 0; k < a.length; k++) out[k] = a[k] * (1 - f) + b[k] * f; return out; };
  const h = [0, 0], b = [0, 0], q = [0, 0, 0], c0 = [0, 0, 0], c1 = [0, 0, 0], lights = (to, i, list, from, n, u) => {
    const a = Math.floor(u), f = u - a, p = 2 * (from + (((a % n) + n) % n)), q = 2 * (from + ((((a + 1) % n) + n) % n));
    to[2 * i] = list[p] * (1 - f) + list[q] * f; to[2 * i + 1] = list[p + 1] * (1 - f) + list[q + 1] * f;
  };
  let spots = null;                                          // the light of the places that the links go through, on each side
  function lightPlaces() {
    const d = uniforms.uSunAt.value.clone().sub(uniforms.uFilm.value);
    spots = SIDES.map(([, m], e) => Object.fromEntries(Object.entries(places).map(([kind, all]) => [kind, all.map((list) => Float32Array.from(list.flatMap((q) => [q[0], Math.min(Math.max(q[1 + e] + m * q[3] * d.x + q[4] * d.y + q[5] * d.z, 0), 1)])))])));
  }
  /** Template x, y, z of a link, on the axes of Blender, and where its middle is. */
  const stand = (x, y, z, p) => local.set(x[0], z[0], -y[0], p[0] * U, x[2], z[2], -y[2], p[2] * U, -x[1], -z[1], y[1], -p[1] * U, 0, 0, 0, 1);
  function runLinks(out, s) {
    let i = 0;
    const { belt, chain, leg_order: order, legs } = rig, n = belt.loop.length, go_ = s.run / pitch;
    order.forEach((w, k) => SIDES.forEach(([side, m], e) => {
      site(out[`unit_${w}_${side}`], all);
      for (const x of [-1, 1]) for (let j = 0; j < belt.shoes; j++, i++) {
        const u = (j + go_) % belt.shoes;
        along(belt.loop, (u * n) / belt.shoes, h); along(belt.loop, ((u + 1) * n) / belt.shoes, b);
        const l = Math.hypot(b[0] - h[0], b[1] - h[1]), d0 = (b[0] - h[0]) / l, d1 = (b[1] - h[1]) / l, o = legs[w].at;
        shoes.setMatrixAt(i, at.multiplyMatrices(all, stand([-1, 0, 0], [0, d0, d1], [0, d1, -d0], [m * (o[0] + x * belt.apart), o[1] + (h[0] + b[0]) / 2, o[2] + (h[1] + b[1]) / 2])));
        lights(lit[0].array, i, spots[e].shoe[k], x > 0 ? belt.shoes : 0, belt.shoes, u);
      }
    }));
    i = 0;
    const N = chain.path.length, turn_ = s.cut / link;
    for (const [e, [side, m]] of SIDES.entries()) {
      site(out[`jaw_${side}`], all);
      for (let j = 0; j < chain.cutters; j++, i++) {
        const u = (j + turn_) % chain.cutters, v = (u * N) / chain.cutters;
        along(chain.path, v, q); along(chain.path, v - 1, c0); along(chain.path, v + 1, c1);
        const l = Math.hypot(c1[0] - c0[0], c1[1] - c0[1], c1[2] - c0[2]), d = [(c1[0] - c0[0]) / l, (c1[1] - c0[1]) / l, (c1[2] - c0[2]) / l], g = Math.hypot(d[0], d[1]) * chain.side, y = [-d[1] / g, d[0] / g, 0], z = [d[1] * y[2] - d[2] * y[1], d[2] * y[0] - d[0] * y[2], d[0] * y[1] - d[1] * y[0]];
        cutters.setMatrixAt(i, at.multiplyMatrices(all, stand([m * d[0], d[1], d[2]], [m * y[0], y[1], y[2]], [z[0], m * z[1], m * z[2]], [m * q[0], q[1], q[2]])));
        lights(lit[1].array, i, spots[e].cutter[0], 0, chain.cutters, u);
      }
    }
    for (const o of [shoes, cutters]) o.instanceMatrix.needsUpdate = true;
    for (const a of lit) a.needsUpdate = true;
  }

  // where it goes
  const way = new Vector2(Math.cos(heading * RAD), Math.sin(heading * RAD)), left = new Vector2(-way.y, way.x);      // on the map of Blender: x, and y = -z of the site
  root.rotation.set(0, (heading + 90) * RAD, 0);
  const harvester = { root, work, uniforms, works: true, alarm: false, ground: null, start: new Vector3(...place), state: null, posture: null, shade,
    /** The light of the place. sun: the way to it; sunE: what it sends to a surface that faces it (red, green, blue); sky(d): the light of the sky towards d. */
    light({ sun, sunE, sky }) {
      const { flat: up, nine } = skyMeans(sky), u = uniforms, s = u.uSunAt.value.copy(sun).applyQuaternion(root.quaternion.clone().invert());
      u.uSunE.value.fromArray(sunE); u.uSkyE.value.fromArray(up); nine.forEach((v, i) => u.uSky.value[i].copy(v));
      u.uLandDark.value.fromArray(up.map((v, i) => v / (v + Math.max(s.y, 0) * sunE[i])));
      lightPlaces(); harvester.update(0); throwShadow();
    },
    /** seconds: since the last picture. */
    update(seconds) {
      work.step(seconds, harvester.works);
      const { start } = harvester, mx = start.x + way.x * work.run, my = -start.z + way.y * work.run;
      const under = harvester.ground && ((w, m) => {                 // a plane through nine points of the sand under a pair of tracks
        const [x, y] = rig.legs[w].at;
        let z = 0, zu = 0, zv = 0;
        for (const u of [-7, 0, 7]) for (const v of [-3.4, 0, 3.4]) {
          const k = harvester.ground(mx + way.x * (u - y * U) + left.x * (v + m * x * U), -(my + way.y * (u - y * U) + left.y * (v + m * x * U)));
          z += k / 9; zu += (k * u) / 294; zv += (k * v) / 69.36;
        }
        return [z, Math.atan(zu) / RAD, Math.atan(zv) / RAD];
      });
      const s = (harvester.state = work.state(under)), out = (harvester.posture = skeleton.posture(s));
      root.position.set(mx, (harvester.ground ? s.level : start.y) - SUNK, -my);
      for (const { bone, name, head } of bones) {
        const m = out[name], e = m.elements, { x, y, z } = head;
        at.copy(m).setPosition(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
        site(at, bone.matrix);
        bone.matrixWorldNeedsUpdate = true;
      }
      runLinks(out, s);
      root.updateMatrixWorld(); uniforms.uHome.value.copy(root.matrixWorld).invert();
      uniforms.uAlarm.value = harvester.alarm && (work.clock * 1.55) % 1 < 0.42 ? 1 : 0;
    } };
  lightPlaces(); harvester.update(0);
  return harvester;
}
