import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import type { Link } from '../gouffre/Gouffre';

const vertex = /* glsl */ `varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** Bright values are folded below 1 before any average: an edge against the sun stays smooth. */
export const foldPars = /* glsl */ `
vec3 fold(vec3 c) { c *= uExposure; return c / (1.0 + max(c.r, max(c.g, c.b))); }
vec3 unfold(vec3 c) { return c / max(1.0 - max(c.r, max(c.g, c.b)), 1.2e-4) / uExposure; }`;

/** The craft is never larger than this around its heart; so far away, it is too small to be looked after. Metres. */
const SPAN = 17;
const AWAY = 500;
/** Joints of the Gouffre that are looked after: its axis, then four on each of its arms. */
const CHAIN = 38;
/** Those who share the desert, their craft and themselves: the nearest ones. */
export const GUESTS = 10;

/** Something that moves as one: its heart, how far it reaches around it, metres, and where it was in the last picture. */
export interface Body {
  readonly matrix: THREE.Matrix4;
  readonly before: THREE.Matrix4;
  readonly reach: number;
}

const fragment = /* glsl */ `
precision highp float;
uniform sampler2D uFresh;      // this picture: coarse, shifted by a fraction of a pixel
uniform sampler2D uPast;       // what is known so far, at the definition of the screen
uniform vec2 uFreshSize;
uniform vec2 uPastSize;
uniform vec2 uShift;           // coarse pixels
uniform float uSpread;         // screen pixels in a coarse pixel
uniform vec3 uEye;
uniform vec3 uAhead;
uniform vec3 uRight;           // half-width of the picture one metre ahead
uniform vec3 uUp;
uniform vec3 uEyeBefore;
uniform mat4 uBefore;          // world -> previous picture
uniform mat4 uBody;            // where a point of the craft was in the previous picture; its distances are kept below zero
uniform float uStirs;          // 0..1: how much the parts of the craft move on their own, seen from here
uniform vec4 uCraft;           // its heart, seen from the eye, and how far from it the craft reaches; nothing there: 0
uniform vec4 uChain[${CHAIN}];      // the joints of the Gouffre, whose distances are below zero too, 1: not tied to the one before; from there to where each was, and how it was turned
uniform vec3 uMoves[${CHAIN}];
uniform vec3 uTurns[${CHAIN}];
uniform int uLinks;            // how many of them; it is not there: 0
uniform vec4 uGuests[${GUESTS}];     // what others move, seen from the eye, and how far it reaches; from there to where it was
uniform mat4 uGuestsWere[${GUESTS}];
uniform int uAround;           // how many
uniform float uRate;           // share of this picture in the new average
uniform float uSteady;         // 1 when the camera has not moved
uniform float uExposure;
varying vec2 vUv;
${foldPars}
float metres(float a) { return -1500.0 * log(max(1.0 - abs(a), 1e-5)); }
float packed(float m) { return 1.0 - exp(-m / 1500.0); }
// A part of the craft that slipped between the pixels is written that much farther each time, metres: more than the craft
// is long. After so many times in a row, it is no longer there.
const float SLIP = 40.0, SLIPS = 6.0;

// Catmull-Rom in five reads: moving the past does not blur it
vec4 past(vec2 uv) {
  vec2 p = uv * uPastSize, c = floor(p - 0.5) + 0.5, f = p - c, f2 = f * f, f3 = f2 * f;
  vec2 w0 = -0.5 * f3 + f2 - 0.5 * f, w1 = 1.5 * f3 - 2.5 * f2 + 1.0, w2 = -1.5 * f3 + 2.0 * f2 + 0.5 * f, w3 = 0.5 * f3 - 0.5 * f2;
  vec2 w12 = w1 + w2, t0 = (c - 1.0) / uPastSize, t3 = (c + 2.0) / uPastSize, t12 = (c + w2 / w12) / uPastSize;
  vec4 a = texture2D(uPast, vec2(t12.x, t0.y)), b = texture2D(uPast, vec2(t0.x, t12.y)), m = texture2D(uPast, t12);
  vec4 d = texture2D(uPast, vec2(t3.x, t12.y)), e = texture2D(uPast, vec2(t12.x, t3.y));
  float ka = w12.x * w0.y, kb = w0.x * w12.y, km = w12.x * w12.y, kd = w3.x * w12.y, ke = w12.x * w3.y;
  vec3 fa = fold(a.rgb), fb = fold(b.rgb), fm = fold(m.rgb), fd = fold(d.rgb), fe = fold(e.rgb);
  vec3 s = (fa * ka + fb * kb + fm * km + fd * kd + fe * ke) / (ka + kb + km + kd + ke);
  // sharp, never brighter or darker than what is there: no fringe against the sun
  return vec4(clamp(s, min(fm, min(min(fa, fb), min(fd, fe))), max(fm, max(max(fa, fb), max(fd, fe)))), texelFetch(uPast, ivec2(p), 0).a);
}

// how many times in a row it has slipped, from how far it is written
float slips(float dist) { return max(floor((dist - length(uCraft.xyz)) / SLIP + 0.5), 0.0); }

// a point of the Gouffre goes along with the nearest place of its axis or of its arms, and turns about it
vec3 dragged(vec3 p) {
  float least = 1e12, share = 0.0;
  int near = 0;
  for (int i = 0; i < uLinks - 1; i++) {
    if (uChain[i + 1].w > 0.5) continue;
    vec3 a = uChain[i].xyz, ab = uChain[i + 1].xyz - a;
    float t = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0);
    vec3 off = p - a - ab * t;
    float d = dot(off, off);
    if (d < least) { least = d; share = t; near = i; }
  }
  return mix(uMoves[near] + cross(uTurns[near], p - uChain[near].xyz), uMoves[near + 1] + cross(uTurns[near + 1], p - uChain[near + 1].xyz), share);
}

// whose it is, when it belongs to someone else
int guestAt(vec3 p) {
  float least = uCraft.w > 0.0 ? distance(p, uCraft.xyz) / uCraft.w : 1e9;
  int who = -1;
  for (int i = 0; i < uAround; i++) {
    float far = distance(p, uGuests[i].xyz) / uGuests[i].w;
    if (far < 1.0 && far < least) { least = far; who = i; }
  }
  return who;
}

// where a point seen in this pixel, so far from the eye, was in the previous picture
vec2 before(vec3 ray, float dist, bool craft, out vec3 there, out bool seen) {
  there = uEye + ray * dist;
  int guest = craft ? guestAt(ray * dist) : -1;
  if (guest >= 0) there = (uGuestsWere[guest] * vec4(there, 1.0)).xyz;
  else if (craft) there = uLinks > 0 && distance(ray * dist, uCraft.xyz) > ${SPAN + 8}.0 ? there + dragged(there) : (uBody * vec4(there, 1.0)).xyz;
  vec4 q = uBefore * vec4(there, 1.0);
  vec2 was = q.xy / max(q.w, 1e-4) * 0.5 + 0.5;
  seen = q.w > 0.0 && all(greaterThanEqual(was, vec2(0.0))) && all(lessThanEqual(was, vec2(1.0)));
  return was;
}

bool craftAt(vec2 p) { return texelFetch(uPast, clamp(ivec2(p), ivec2(0), ivec2(uPastSize) - 1), 0).a < 0.0; }

// The blades of the wings, a spike: thinner than the pixels drawn, they fall between them in one picture and not in the
// next. Taken for gone each time, they would break into dots. If the last picture had something thin there, where the craft
// as a whole comes from, it is still there. How far it is, metres, and how many times it has slipped; 0: nothing thin here
float thin(vec3 ray, out vec2 was, out float times) {
  times = 0.0;
  if (uCraft.w <= 0.0 || length(cross(ray, uCraft.xyz)) > uCraft.w || dot(ray, uCraft.xyz) <= 0.0) return 0.0;
  float dist = length(uCraft.xyz);
  vec3 there;
  bool seen;
  for (int i = 0; i < 2; i++) {     // about as far as its heart; then as far as it was
    was = before(ray, dist, true, there, seen);
    if (!seen) return 0.0;
    float a = texelFetch(uPast, ivec2(was * uPastSize), 0).a;
    if (a >= 0.0) return 0.0;
    dist = metres(a);
    times = slips(dist);
    dist -= SLIP * times;
  }
  if (times >= SLIPS) return 0.0;
  // thin: the desert on both sides, some way across. The edge of the hull has it on one side only
  vec2 p = was * uPastSize, r = vec2(3.0 * uSpread + 0.5, 0.0), q = 0.7071 * r.xx;
  bool alone = !craftAt(p + r.xy) && !craftAt(p - r.xy) || !craftAt(p + r.yx) && !craftAt(p - r.yx)
    || !craftAt(p + q) && !craftAt(p - q) || !craftAt(p + vec2(q.x, -q.y)) && !craftAt(p - vec2(q.x, -q.y));
  return alone ? dist : 0.0;
}

void main() {
  vec2 at = vUv * uFreshSize;
  ivec2 k0 = ivec2(floor(at - uShift)), top = ivec2(uFreshSize) - 1;
  vec3 sum = vec3(0.0), lo = vec3(1.0), hi = vec3(0.0);
  float w = 0.0, near_ = 1.0, far_ = 0.0, here = 1.0, trust = 0.0, ours = 0.0;
  bool craft = false;
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      ivec2 k = k0 + ivec2(i, j);
      vec4 s = texelFetch(uFresh, clamp(k, ivec2(0), top), 0);
      vec2 d = (vec2(k) + 0.5 + uShift - at) * uSpread;
      float g = exp(-2.2 * dot(d, d));
      vec3 c = fold(s.rgb);
      sum += c * g;
      w += g;
      lo = min(lo, c);
      hi = max(hi, c);
      float a = abs(s.a);
      if (a < near_) { near_ = a; craft = s.a < 0.0; }
      far_ = max(far_, a);
      if (s.a < 0.0) ours += 1.0;
      if (i == 0 && j == 0) { here = s.a; trust = g; }
    }
  vec3 now = sum / max(w, 1e-6);
  if (uRate >= 1.0) { gl_FragColor = vec4(unfold(now), here); return; }
  float rate = clamp(uRate * (0.2 + 1.5 * trust), 0.0, 1.0);
  vec4 old;
  if (uSteady > 0.5) {
    old = texture2D(uPast, vUv);
    old.rgb = fold(old.rgb);
    if (old.a < 0.0 && ours == 0.0) here = old.a;
  } else {
    vec3 ray = normalize(uAhead + uRight * (2.0 * vUv.x - 1.0) + uUp * (2.0 * vUv.y - 1.0)), there;
    vec2 was;
    if (here >= 0.0) {
      float times, dist = thin(ray, was, times);
      if (dist > 0.0) {
        rate = max(rate, 0.3 * uStirs);
        times = ours > 0.0 ? 0.0 : times + 1.0;
        gl_FragColor = vec4(unfold(clamp(mix(past(was).rgb, now, rate), 0.0, 0.99988)), -packed(dist + SLIP * times));
        return;
      }
    }
    // where was this point of the desert in the previous picture?
    float dist = min(metres(near_), 60000.0);
    bool seen;
    was = before(ray, dist, craft, there, seen);
    if (!seen) { gl_FragColor = vec4(unfold(now), here); return; }
    old = past(was);
    // it may have been hidden behind something nearer
    float moved = distance(there, uEyeBefore) - dist;
    float stored = metres(old.a);
    if (old.a < 0.0 && uCraft.w > 0.0 && length(cross(ray, uCraft.xyz)) < uCraft.w) stored -= SLIP * slips(stored);
    float a = metres(near_) + moved, b = metres(far_) + moved;
    float lost = max(a * 0.93 - 0.3 - stored, stored - b * 1.07 - 0.3) / max(dist * 0.05, 0.3);
    vec3 margin = (hi - lo) * 0.2 + 0.004;
    old.rgb = clamp(old.rgb, lo - margin, hi + min(margin, 0.5 * (1.0 - hi)));
    // what was the craft is now desert, or the other way round. A wing that sweeps by is full of small holes: they must not
    // keep the sky that was there
    if (old.a < 0.0 ? ours == 0.0 : ours >= (uStirs > 0.9 ? 7.0 : 9.0)) lost = 1.0;
    rate = max(rate, clamp(lost, 0.0, 1.0));
    if (craft) rate = max(rate, 0.3 * (guestAt(ray * dist) < 0 ? uStirs : 1.0));
  }
  float a = mix(abs(old.a), abs(here), max(rate, 1.0 - uSteady));
  gl_FragColor = vec4(unfold(clamp(mix(old.rgb, now, rate), 0.0, 0.99988)), here < 0.0 ? -a : a);
}`;

/** Parts of the craft that move by themselves less than this are not seen to, from one picture to the next; more than that, their past is soon forgotten. Pixels. */
const STRAY = { none: 0.1, much: 1.2 };

/** Low-discrepancy sequence: where to look inside a pixel, picture after picture. */
function halton(i: number, base: number) {
  let f = 1;
  let r = 0;
  for (let n = i; n > 0; n = Math.floor(n / base)) {
    f /= base;
    r += f * (n % base);
  }
  return r;
}

/** From one picture to the next the light only creeps: the sun turns less than that, radians; the eye opens or closes less, share. */
const CREEPS = { sun: 0.0004, eye: 0.0006 };

/**
 * The desert does not move, only the eye does. So nothing already seen is
 * thrown away: each picture is drawn coarse, shifted by a fraction of a pixel,
 * and completes the previous ones. At rest a phone ends up with a picture finer
 * than its own screen for the price of a coarse one; on the move the past
 * follows the camera.
 */
export class Temporal {
  /** where this picture looks inside its pixels */
  readonly shift = new THREE.Vector2();
  steady = false;
  /** changes with every picture: 0..1 */
  readonly turn = { value: 0 };
  /** pictures gathered since the last change */
  count = 0;
  private index = 0;
  private from: THREE.WebGLRenderTarget;
  private to: THREE.WebGLRenderTarget;
  private readonly before = new THREE.Matrix4();
  private readonly now = new THREE.Matrix4();
  private readonly eyeBefore = new THREE.Vector3();
  private readonly lightBefore = new THREE.Vector4(9, 9, 9, 9);
  private readonly bodyBefore = new THREE.Matrix4();
  private readonly heart = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();
  private readonly quad: FullScreenQuad;
  private readonly material: THREE.ShaderMaterial;
  private readonly uniforms = {
    uFresh: { value: null as THREE.Texture | null },
    uPast: { value: null as THREE.Texture | null },
    uFreshSize: { value: new THREE.Vector2(1, 1) },
    uPastSize: { value: new THREE.Vector2(1, 1) },
    uShift: { value: this.shift },
    uSpread: { value: 1 },
    uEye: { value: new THREE.Vector3() },
    uAhead: { value: new THREE.Vector3() },
    uRight: { value: new THREE.Vector3() },
    uUp: { value: new THREE.Vector3() },
    uEyeBefore: { value: this.eyeBefore },
    uBefore: { value: this.before },
    uBody: { value: new THREE.Matrix4() },
    uStirs: { value: 0 },
    uCraft: { value: new THREE.Vector4() },
    uChain: { value: Array.from({ length: CHAIN }, () => new THREE.Vector4()) },
    uMoves: { value: Array.from({ length: CHAIN }, () => new THREE.Vector3()) },
    uTurns: { value: Array.from({ length: CHAIN }, () => new THREE.Vector3()) },
    uLinks: { value: 0 },
    uGuests: { value: Array.from({ length: GUESTS }, () => new THREE.Vector4()) },
    uGuestsWere: { value: Array.from({ length: GUESTS }, () => new THREE.Matrix4()) },
    uAround: { value: 0 },
    uRate: { value: 1 },
    uSteady: { value: 0 },
    uExposure: { value: 1 },
  };
  private lightMoves = false;
  /** it does, but as slowly as the hours go by: more pictures may be averaged */
  private creeps = false;
  /** how each joint of the Gouffre was turned */
  private readonly turns = Array.from({ length: CHAIN }, () => new THREE.Quaternion());
  private readonly q = new THREE.Quaternion();
  private readonly m = new THREE.Matrix4();

  constructor() {
    const make = () =>
      new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    this.from = make();
    this.to = make();
    this.material = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: vertex, fragmentShader: fragment, depthTest: false, depthWrite: false });
    this.quad = new FullScreenQuad(this.material);
  }

  /** The finished picture: scene-linear radiance, packed distance in alpha. */
  get texture() {
    return this.from.texture;
  }

  get target() {
    return this.from;
  }

  resize(width: number, height: number) {
    if (this.from.width === width && this.from.height === height) return;
    this.from.setSize(width, height);
    this.to.setSize(width, height);
    this.uniforms.uPastSize.value.set(width, height);
    this.count = 0;
  }

  /** Forget everything: the next picture stands alone. */
  reset() {
    this.count = 0;
    this.index = 0;
  }

  /** Something new appeared in the scene. */
  touch() {
    this.count = Math.min(this.count, 5);
  }

  /**
   * To call once the camera, the light and the craft are set. False: nothing left to learn.
   * `settled`: the shadows are where the sun wants them; `body`: where the craft is;
   * `stirs`: something of it has changed, a joint or a lamp; `strays`: how far its joints took
   * its parts from where the craft as a whole takes them, pixels of the finished picture;
   * `chain`: the joints of the Gouffre; `guests`: what others move.
   */
  begin(camera: THREE.PerspectiveCamera, sun: THREE.Vector3, exposure: number, settled: 'still' | 'close' | 'far', body: THREE.Matrix4 | null, stirs: boolean, strays: number, chain: readonly Link[], guests: readonly Body[] = []): boolean {
    this.follow(chain);
    this.meet(guests, camera);
    this.now.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const close = (a: THREE.Matrix4, b: THREE.Matrix4) => a.elements.every((v, i) => Math.abs(v - b.elements[i]) <= 1e-7 * Math.max(1, Math.abs(v)));
    this.uniforms.uStirs.value = THREE.MathUtils.smoothstep(strays, STRAY.none, STRAY.much);
    this.steady = this.count > 0 && !stirs && close(this.now, this.before) && (!body || close(body, this.bodyBefore));
    if (body) {
      this.uniforms.uBody.value.copy(body).invert().premultiply(this.bodyBefore);
      this.bodyBefore.copy(body);
      const heart = this.heart.setFromMatrixPosition(body).sub(this.eye.setFromMatrixPosition(camera.matrixWorld));
      this.uniforms.uCraft.value.set(heart.x, heart.y, heart.z, heart.length() < AWAY ? SPAN : 0);
    } else this.uniforms.uCraft.value.w = 0;
    const l = this.lightBefore;
    const turned = Math.abs(l.x - sun.x) + Math.abs(l.y - sun.y) + Math.abs(l.z - sun.z);
    const opened = Math.abs(l.w - exposure) / exposure;
    this.lightMoves = settled === 'far' || turned > CREEPS.sun || opened > CREEPS.eye;
    this.creeps = settled !== 'still' || turned > 1e-6 || opened > 1e-6;
    l.set(sun.x, sun.y, sun.z, exposure);
    if (this.steady && !this.lightMoves && !this.creeps && this.count >= 72) return false;
    this.index = (this.index % 128) + 1;
    this.shift.set(halton(this.index, 2) - 0.5, halton(this.index, 3) - 0.5);
    this.turn.value = (this.index * 0.618034) % 1;
    return true;
  }

  /** Where the others are, and where they were. */
  private meet(guests: readonly Body[], camera: THREE.Camera) {
    const { uGuests, uGuestsWere, uAround } = this.uniforms;
    uAround.value = Math.min(guests.length, GUESTS);
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    for (let i = 0; i < uAround.value; i++) {
      const { matrix, before, reach } = guests[i];
      const p = this.heart.setFromMatrixPosition(matrix).sub(this.eye);
      uGuests.value[i].set(p.x, p.y, p.z, reach);
      uGuestsWere.value[i].copy(matrix).invert().premultiply(before);
    }
  }

  /** How far each joint moved, and turned, since the last picture. */
  private follow(chain: readonly Link[]) {
    const { uChain, uMoves, uTurns, uLinks } = this.uniforms;
    const known = uLinks.value > 0;
    uLinks.value = Math.min(chain.length, CHAIN);
    for (let i = 0; i < uLinks.value; i++) {
      const { matrixWorld, starts } = chain[i];
      const { elements: e } = matrixWorld;
      const { x: wasX, y: wasY, z: wasZ } = uChain.value[i];
      const [at, move, turn] = [uChain.value[i].set(e[12], e[13], e[14], starts ? 1 : 0), uMoves.value[i], uTurns.value[i].set(0, 0, 0)];
      const now = this.q.setFromRotationMatrix(this.m.extractRotation(matrixWorld));
      const before = this.turns[i];
      if (known) {
        // from one picture to the next it is so small an angle that it is its own sine
        const { x, y, z, w } = before.multiply(this.q.invert());
        move.set(wasX - at.x, wasY - at.y, wasZ - at.z);
        turn.set(x, y, z).multiplyScalar(w < 0 ? -2 : 2);
        now.invert();
      } else move.set(0, 0, 0);
      before.copy(now);
    }
  }

  resolve(renderer: THREE.WebGLRenderer, fresh: THREE.WebGLRenderTarget, camera: THREE.PerspectiveCamera, exposure: number) {
    const u = this.uniforms;
    u.uFresh.value = fresh.texture;
    u.uPast.value = this.from.texture;
    u.uFreshSize.value.set(fresh.width, fresh.height);
    u.uSpread.value = Math.max(1, this.from.width / fresh.width);
    u.uExposure.value = exposure;
    const e = camera.matrixWorld.elements;
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    u.uEye.value.setFromMatrixPosition(camera.matrixWorld);
    u.uAhead.value.set(-e[8], -e[9], -e[10]);
    u.uRight.value.set(e[0], e[1], e[2]).multiplyScalar(tan * camera.aspect);
    u.uUp.value.set(e[4], e[5], e[6]).multiplyScalar(tan);
    u.uSteady.value = this.steady ? 1 : 0;
    // a true average at rest; a short memory as soon as something moves
    if (!this.steady) this.count = Math.min(this.count, 7);
    else if (this.lightMoves) this.count = Math.min(this.count, 11);
    else if (this.creeps) this.count = Math.min(this.count, 30);
    u.uRate.value = this.count === 0 ? 1 : 1 / (this.count + 1);
    this.count++;
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(this.to);
    this.quad.render(renderer);
    renderer.setRenderTarget(previous);
    [this.from, this.to] = [this.to, this.from];
    this.before.copy(this.now);
    this.eyeBefore.copy(u.uEye.value);
  }

  dispose() {
    this.from.dispose();
    this.to.dispose();
    this.material.dispose();
    this.quad.dispose();
  }
}
