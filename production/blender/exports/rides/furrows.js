/**
 * What the skates and the wheel of a machine leave in the sand of Ocrane: each one its own furrow, the front ones first, the back ones over them.
 *
 *   const furrows = new Furrows(renderer);                       // one for the whole desert, however many machines
 *   furrows.press(mine, dt);                                     // every frame, for each machine of rides.js
 *   furrows.update(eye);                                         // then once: it draws what is new, around the eye
 *   furrows.pit(x, z, radius, deep);                             // where a round has struck (guns.js): kept, and drawn when the eye comes near
 *   furrows.texture, furrows.at                                  // a picture that repeats itself: at = (x, z of its middle, 1 / its side)
 *
 * Each point of the picture holds the same four numbers as the tracks the game already draws: metres added, rise per metre to the east (+x) and to the
 * north (-z), share of the sand that was stirred. Read it at vec2(x, -z) * at.z; beyond half its side from the middle, there is nothing: see `furrowsPars`.
 */
import { AddEquation, BufferAttribute, BufferGeometry, CustomBlending, DynamicDrawUsage, HalfFloatType, LinearFilter, Mesh, NearestFilter, NoBlending, OneFactor, OneMinusSrcAlphaFactor, OrthographicCamera, PlaneGeometry, RepeatWrapping,
  RGBAFormat, Scene, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget } from 'three';

const MOST = 700;                                              // pieces of furrow in one frame
const EVERY = 0.07;                                            // metres between two of them

/** For the sand: the four numbers at a place of the world. */
export const furrowsPars = /* glsl */ `
uniform sampler2D uFurrows;
uniform vec3 uFurrowsAt;
vec4 furrow(vec2 xz) {
  vec2 off = abs(xz - uFurrowsAt.xy) * uFurrowsAt.z;
  float k = 1.0 - smoothstep(0.42, 0.48, max(off.x, off.y));
  return k > 0.0 ? texture2D(uFurrows, vec2(xz.x, -xz.y) * uFurrowsAt.z) * k : vec4(0.0);
}`;

export class Furrows {
  /** side: metres it covers around the eye; size: points along it. 2.3 cm for one point is what a skate needs. */
  constructor(renderer, { side = 48, size = 2048 } = {}) {
    Object.assign(this, { renderer, side, size });
    const target = (n) => new WebGLRenderTarget(n, n, { type: HalfFloatType, format: RGBAFormat, wrapS: RepeatWrapping, wrapT: RepeatWrapping, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
    this.high = target(size);                                  // metres added, stirred
    this.high.texture.minFilter = this.high.texture.magFilter = NearestFilter;
    this.full = target(size);
    this.texture = this.full.texture;
    this.at = new Vector3(0, 0, 1 / side);
    this.feet = new Map();
    this.pits = [];
    this.camera = new OrthographicCamera(0, 1, 1, 0, -1, 1);

    // ---- a piece of furrow: a strip across the way of a foot; `aside` goes from -2 to 2 half widths
    const g = new BufferGeometry(), v = MOST * 4;
    this.place = new BufferAttribute(new Float32Array(v * 2), 2).setUsage(DynamicDrawUsage);      // metres east, north
    this.shape = new BufferAttribute(new Float32Array(v * 4), 4).setUsage(DynamicDrawUsage);      // aside, metres along its way, depth, skate 0 or wheel 1
    this.more = new BufferAttribute(new Float32Array(v * 3), 3).setUsage(DynamicDrawUsage);       // half width, slip, load
    g.setAttribute('position', new BufferAttribute(new Float32Array(v * 3), 3));
    g.setAttribute('place', this.place).setAttribute('shape', this.shape).setAttribute('more', this.more);
    const index = new Uint16Array(MOST * 6);
    for (let i = 0; i < MOST; i++) index.set([0, 1, 2, 2, 1, 3].map((k) => 4 * i + k), 6 * i);
    g.setIndex(new BufferAttribute(index, 1));
    this.count = 0;
    // what was there gives way to what is pressed: a skate that passes over a furrow flattens it
    this.press_ = new ShaderMaterial({
      depthTest: false, depthWrite: false, side: 2, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      uniforms: { uSide: { value: side }, uTile: { value: new Vector2() } },
      vertexShader: /* glsl */ `
attribute vec2 place; attribute vec4 shape; attribute vec3 more;
uniform float uSide; uniform vec2 uTile;
varying vec4 vShape; varying vec3 vMore; varying vec2 vPlace;
void main() {
  vShape = shape; vMore = more; vPlace = place;
  gl_Position = vec4((place / uSide - uTile) * 2.0 - 1.0, 0.0, 1.0);
}`,
      fragmentShader: /* glsl */ `
varying vec4 vShape; varying vec3 vMore; varying vec2 vPlace;
float hash(vec2 p) { return fract(sin(dot(mod(p, 289.0), vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y) * 2.0 - 1.0; }
void main() {
  if (vShape.w > 1.5) {                                        // a pit: a bowl, its rim, the sand thrown round it
    float r = length(vShape.xy) * (1.0 + 0.16 * noise(vPlace * 9.0)), bowl = smoothstep(1.15, 0.75, r), rim = exp(-pow((r - 1.25) / 0.28, 2.0)) * (0.8 + 0.4 * noise(vPlace * 14.0));
    gl_FragColor = vec4(-vShape.z * (1.0 - 0.8 * min(r * r, 1.0)) * bowl + vShape.z * 0.42 * rim, max(bowl, 0.8 * rim), 0.0, bowl);
    return;
  }
  float b = vShape.x + 0.07 * noise(vPlace * 3.0), a = abs(b), deep = vShape.z, slip = vMore.y, load = clamp(0.35 + 0.65 * vMore.z, 0.0, 1.9);
  float flat_ = smoothstep(1.22, 0.92, a), floor_, crest;
  if (vShape.w < 0.5) {
    float l = b * vMore.x;
    floor_ = -deep * (1.0 - 0.25 * b * b) - 0.020 * exp(-l * l / 0.0005);
    crest = deep * 1.10;
  } else {                                                     // the steps its paddles have cut
    float w = fract((vShape.y + 0.045 * pow(a, 1.5)) / 0.19);
    floor_ = -deep * (0.55 + 0.75 * (w < 0.7 ? w / 0.7 : (1.0 - w) / 0.3));
    crest = deep * 0.95;
  }
  // it is thrown to the outside of the turn: the ridge is higher there
  float out_ = sign(b) * sign(slip), pile = exp(-pow((a - 1.45) / 0.30, 2.0)) * (1.0 + out_ * min(1.5 * abs(slip), 0.9));
  pile *= 0.85 + 0.35 * noise(vPlace * 2.4) + 0.18 * noise(vPlace * 8.0);
  float high = floor_ * min(load, 1.6) * flat_ + crest * pile * load, mark = max(flat_, clamp(pile, 0.0, 1.0)) * step(0.02, vMore.z);
  // height adds up where it is only thrown sand, replaces what was there where it is pressed
  gl_FragColor = vec4(high * step(0.02, vMore.z), mark, 0.0, flat_ * step(0.02, vMore.z));
}` });
    const strips = new Mesh(g, this.press_);
    strips.frustumCulled = false;
    this.strips = new Scene().add(strips);

    // ---- what the wind has filled, and the bands that come into the picture: nothing there yet
    this.wipe = new ShaderMaterial({
      depthTest: false, depthWrite: false, blending: NoBlending, uniforms: { uFrom: { value: this.high.texture }, uMid: { value: new Vector2() }, uOld: { value: new Vector2(1e6, 1e6) }, uSide: { value: side }, uSize: { value: size } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
uniform sampler2D uFrom; uniform vec2 uMid, uOld; uniform float uSide, uSize; varying vec2 vUv;

void main() {
  // the place of the world this point stands for, now that the middle has moved: was it in the picture before?
  vec2 at = vUv * uSide; at += uSide * floor((uMid - at) / uSide + 0.5);
  vec2 h = texelFetch(uFrom, ivec2(gl_FragCoord.xy), 0).rg;
  vec2 o = abs(at - uOld);
  if (max(o.x, o.y) > 0.5 * uSide) h = vec2(0.0);
  gl_FragColor = vec4(h, 0.0, 1.0);
}` });
    this.spare = target(size);
    this.spare.texture.minFilter = this.spare.texture.magFilter = NearestFilter;
    // ---- its slopes
    this.lean = new ShaderMaterial({
      depthTest: false, depthWrite: false, blending: NoBlending, uniforms: { uFrom: { value: null }, uStep: { value: size / (8 * side) } },
      vertexShader: 'void main() { gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
uniform sampler2D uFrom; uniform float uStep;
vec2 at(int i, int j) { ivec2 n = textureSize(uFrom, 0); return texelFetch(uFrom, (ivec2(gl_FragCoord.xy) + ivec2(i, j) + n) % n, 0).rg; }
void main() {
  float a = at(-1, 1).r, b = at(0, 1).r, c = at(1, 1).r, d = at(-1, 0).r, f = at(1, 0).r, g = at(-1, -1).r, h = at(0, -1).r, i = at(1, -1).r;
  vec2 e = at(0, 0);
  gl_FragColor = vec4(e.r, (c + 2.0 * f + i - a - 2.0 * d - g) * uStep, (a + 2.0 * b + c - g - 2.0 * h - i) * uStep, min(e.g, 1.0));
}` });
    this.sheet = new Mesh(new PlaneGeometry(1, 1), this.wipe);
    this.sheet.frustumCulled = false;
    this.flat = new Scene().add(this.sheet);
    this.old = null;
    this.stirred = true;
  }

  /** What the feet of a machine have pressed since the last time. */
  press(ride) {
    const { now, info } = ride;
    let mine = this.feet.get(ride);
    if (!mine) this.feet.set(ride, (mine = {}));
    const order = Object.values(now.feet).sort((a, b) => b.ahead - a.ahead), s = Math.sin(now.turn), c = Math.cos(now.turn), slip = Math.max(-1.2, Math.min(1.2, (now.v * now.v * now.bend) / 9.81));
    for (const f of order) {
      const t = f.trail, early = t.early * 0.5, x = f.x + early * s, z = f.z + early * c, old = mine[f.name];
      const down = f.over < 0.004 ? Math.max(f.press, 0.03) : 0;
      if (!old || Math.hypot(x - old.x, z - old.z) > 4) { mine[f.name] = { x, z, s, c, down, run: 0, wide: t.wide }; continue; }
      const dx = x - old.x, dz = z - old.z, go = Math.hypot(dx, dz), wide = t.wide * (1 + 0.55 * Math.abs(slip)) * 0.5;
      if (go < EVERY) continue;
      const next = { x, z, s, c, down, run: (old.run + go) % 190, wide };
      if (down || old.down) this._strip(old, next, t, slip);
      mine[f.name] = next;
    }
    void info;
  }

  _strip(a, b, t, slip) {
    if (this.count >= MOST) return;
    const i = this.count++, reach = 2;
    [[a, -1], [a, 1], [b, -1], [b, 1]].forEach(([e, k], j) => {
      const v = 4 * i + j, l = k * reach * (e.wide ?? t.wide / 2), x = e.x + l * e.c, z = e.z - l * e.s;
      this.place.setXY(v, x, -z);
      this.shape.setXYZW(v, k * reach, e === b && b.run < a.run ? b.run + 190 : e.run, t.deep, t.kind === 'wheel' ? 1 : 0);
      this.more.setXYZ(v, e.wide ?? t.wide / 2, slip, e.down);
    });
  }

  /** A round has struck there. radius, deep: metres. The oldest ones are forgotten. */
  pit(x, z, radius = 0.12, deep = 0.06) {
    this.pits.push({ x, z, radius, deep, drawn: false });
    if (this.pits.length > 160) this.pits.shift();
  }

  _pits(x, n) {
    const reach = this.side / 2 - 0.6;
    for (const p of this.pits) {
      if (Math.max(Math.abs(p.x - x), Math.abs(-p.z - n)) > reach) { p.drawn = false; continue; }
      if (p.drawn || this.count >= MOST) continue;
      p.drawn = true;
      const i = this.count++;
      [[-2, -2], [2, -2], [-2, 2], [2, 2]].forEach(([a, b], j) => {
        const v = 4 * i + j;
        this.place.setXY(v, p.x + a * p.radius, -p.z + b * p.radius);
        this.shape.setXYZW(v, a, b, p.deep, 2);
        this.more.setXYZ(v, p.radius, 0, 1);
      });
    }
  }

  update(eye) {
    const { renderer, side, size } = this, cell = side / size, x = Math.round(eye.x / cell / 64) * cell * 64, n = Math.round(-eye.z / cell / 64) * cell * 64;
    const was = renderer.getRenderTarget(), auto = renderer.autoClear;
    renderer.autoClear = false;
    let changed = false;
    if (!this.old || this.old.x !== x || this.old.y !== n) {
      this.wipe.uniforms.uMid.value.set(x, n);
      this.wipe.uniforms.uOld.value.copy(this.old ?? { x: 1e6, y: 1e6 });
      this.wipe.uniforms.uFrom.value = this.high.texture;
      this.sheet.material = this.wipe;
      renderer.setRenderTarget(this.spare);
      renderer.render(this.flat, this.camera);
      [this.high, this.spare] = [this.spare, this.high];
      this.old = new Vector2(x, n);
      this.at.set(x, -n, 1 / side);
      changed = true;
    }
    this._pits(x, n);
    if (this.count) {
      const g = this.strips.children[0].geometry;
      for (const a of [this.place, this.shape, this.more]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.count * 4 * a.itemSize); a.needsUpdate = true; }
      g.setDrawRange(0, this.count * 6);
      renderer.setRenderTarget(this.high);
      // the picture repeats itself: what lies across its border is drawn on both sides of it
      const i0 = Math.floor(x / side - 0.5), j0 = Math.floor(n / side - 0.5);
      for (let i = i0; i < i0 + 2; i++) for (let j = j0; j < j0 + 2; j++) {
        this.press_.uniforms.uTile.value.set(i, j);
        renderer.render(this.strips, this.camera);
      }
      this.count = 0;
      changed = true;
    }
    if (changed) {
      this.lean.uniforms.uFrom.value = this.high.texture;
      this.sheet.material = this.lean;
      renderer.setRenderTarget(this.full);
      renderer.render(this.flat, this.camera);
    }
    renderer.setRenderTarget(was);
    renderer.autoClear = auto;
  }

  /** The height of the sand it has moved cannot be read back quickly: whoever walks there does not need it, it is 5 cm deep. */
  forget(ride) { this.feet.delete(ride); }

  dispose() { for (const t of [this.high, this.spare, this.full]) t.dispose(); }
}
