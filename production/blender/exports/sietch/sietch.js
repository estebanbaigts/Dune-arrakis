/**
 * The sietch in a Three.js scene: an example for whoever puts it in the site. It is not used by Blender, nor by any other file here.
 *
 *   const sietch = await loadSietch('sietch.glb', new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), renderer, { face, strata, beds, sand, air });
 *   scene.add(sietch.root);                         // it stands where it belongs, in the axes of the site
 *   sietch.light({ sun, sunE, sky });               // the light of the place, before the first picture and each time it changes: its shadows are drawn again
 *   sietch.update(seconds, camera);                 // every frame: the sizes that are drawn, the door, the cloths, the water
 *   sietch.open = 1;                                // 0..1: the great door
 *   sietch.iris(camera.position)                    // stops: how much more the eye opens in there
 *   sietch.sunMap                                   // { glsl, uniforms }: `float sietchSun(vec3 world, vec3 normal)`, for the sand and for whoever stands there
 *   const walk = await loadWalk('sietch_walk', sietch);   // where one stands in there, the walls, the light on somebody, and the sand that the rock has shaped
 *   walk.floor(x, z), walk.wall(x, z)               // in the axes of the site: height of the floor (null: not there), metres to the nearest wall (less than 0: in the rock)
 *   walk.lit(position, hemisphere, directional)     // gives a HemisphereLight and a DirectionalLight (without shadow) what comes from around to somebody who stands there; gives back the share of the sun of the court, or of the hall, that comes there; null: nothing is known there
 *   walk.sand(x, z)                                 // what is to be added to the heights of the sand of the site
 *   walk.glsl, walk.uniforms                        // for the sand: `vec4 sietchAround(vec3 world)`: the part of the sky that is left (x), and the light of the walls and lamps (yzw)
 *
 * face: { map: the relief of `textures/rock/sandstone.webp` (a Texture), tile, range (metres) }; strata, beds: the two strips of its colours (Textures).
 * air: { pars, uniforms, sky, through }: the light of the desert, in GLSL: `sky`, an expression of the light that the sky sends to a face turned towards
 * `n`; `through`, one of what is left of `light` once it has gone from `world` to the eye. Without it, a plain sky and clear air.
 * sand: { pars, uniforms, glsl }: the height of the sand above the level of the court under `at` (axes of the sietch), in GLSL: it lies against the foot of the walls. Without it, a flat floor.
 * Tried with three 0.188. More in docs/MATERIALS.md, "Sietch".
 */
import { AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, ClampToEdgeWrapping, CubeCamera, CylinderGeometry, DataTexture, DataUtils, DepthTexture, DoubleSide, FloatType, FrontSide, Group, HalfFloatType, InstancedBufferAttribute, InstancedMesh, LessEqualCompare, LinearFilter, LinearMipmapLinearFilter, Matrix3, Matrix4, Mesh, NearestFilter, OrthographicCamera, PlaneGeometry, Points, RepeatWrapping, RGBAFormat, Scene, ShaderMaterial, SphereGeometry, UnsignedByteType, UnsignedIntType, Vector2, Vector3, Vector4, WebGLCubeRenderTarget, WebGLRenderTarget } from 'three';

const LAMPS = [1, 0.68, 0.38], WELL = [165, 149, 119], WELL_SUN = new Vector3(-0.1, 1, 0.16).normalize();     // what the sun sends down the wells of the hall, and from where: always the same
const COURT_SUN = new Vector3(Math.sin(194 * Math.PI / 180) * Math.cos(70 * Math.PI / 180), Math.sin(70 * Math.PI / 180), -Math.cos(194 * Math.PI / 180) * Math.cos(70 * Math.PI / 180));
const WELLS = [[-3, 137, 6.2], [-19, 124, 2.6], [17, 153, 3.3]], POOL = [-2, 138, 15, 19], HALL = { x: [-42, 40], y: [0, 62], z: [-182, -61] };   // the hall, in its own axes: y up, z towards who comes in
const REACH = { size: [55, 120], far: 950 };              // metres from which a block is drawn with fewer triangles (hall and court, the rest); from which the whole rock is one piece
const v3 = (a) => new Vector3(...a);

// ====================================================================================================== pictures drawn once by the card
const TILE = /* glsl */ `
precision highp float;
varying vec2 vUv;
float rnd(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float cells(vec2 uv, vec2 period, float seed) {
  vec2 q = uv * period, i = floor(q), f = q - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0), j = mod(i + 1.0, period) + seed;
  i = mod(i, period) + seed;
  return mix(mix(rnd(i), rnd(vec2(j.x, i.y)), u.x), mix(rnd(vec2(i.x, j.y)), rnd(j), u.x), u.y);
}`;
/** The bites of the pick on a dressed wall, four metres of them: slope along, slope up, how high, which one. Long, leaning, none like its neighbour. */
const BITES = `${TILE}
const vec2 N = vec2(26.0, 8.0);
vec2 bite(vec2 uv) {
  uv += 0.030 * vec2(cells(uv, vec2(5.0), 3.0) - 0.5, cells(uv, vec2(5.0), 40.0) - 0.5) + 0.010 * vec2(cells(uv, vec2(21.0), 90.0) - 0.5, 0.0);
  vec2 q = vec2(uv.x * N.x - uv.y * 11.0, uv.y * N.y), i = floor(q), f = q - i;
  float best = 9.0, who = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 c = i + vec2(x, y); float up = floor(c.y / N.y); vec2 id = vec2(mod(c.x + up * 11.0, N.x), mod(c.y, N.y)) + 11.0;
    vec2 o = vec2(x, y) + vec2(rnd(id), rnd(id + 57.0)) - f; float d = dot(o, o);
    if (d < best) { best = d; who = rnd(id + 131.0); }
  }
  return vec2(pow(min(sqrt(best) / 0.75, 1.0), 1.6), who);
}
void main() {
  float e = 1.0 / 1024.0; vec2 h = bite(vUv);
  vec2 s = vec2(bite(vUv + vec2(e, 0.0)).x - bite(vUv - vec2(e, 0.0)).x, bite(vUv + vec2(0.0, e)).x - bite(vUv - vec2(0.0, e)).x) * 0.036 / (2.0 * e * 4.0);
  gl_FragColor = vec4(clamp(s, -2.0, 2.0), h);
}`;
const NOISE = `${TILE}
float field(float seed) { float a = 0.5, s = 0.0, t = 0.0, n = 8.0; for (int i = 0; i < 5; i++) { s += a * cells(vUv, vec2(n), seed + 61.0 * float(i)); t += a; a *= 0.5; n *= 2.0; } return s / t; }
void main() { gl_FragColor = vec4(field(0.0), field(1000.0), field(2000.0), field(3000.0)); }`;
/** Slopes of the grain of the stone, and its tone. */
const GRAIN = `${TILE}
float relief(vec2 uv) { float h = 0.0, n = 24.0, a = 1.0; for (int k = 0; k < 5; k++) { h += a * (cells(uv, vec2(n), 71.0 * float(k)) - 0.5) / n; n *= 2.0; a *= 1.25; } return h; }
void main() { float e = 1.0 / 1024.0; vec2 s = vec2(relief(vUv + vec2(e, 0.0)) - relief(vUv - vec2(e, 0.0)), relief(vUv + vec2(0.0, e)) - relief(vUv - vec2(0.0, e))) / (2.0 * e);
  gl_FragColor = vec4(0.5 + 0.2 * s, 0.5 + 0.35 * (rnd(floor(vUv * 1024.0)) - 0.5) + 0.5 * (cells(vUv, vec2(90.0), 9.0) - 0.5), 1.0); }`;
/** The net of light that moving water throws: two layers of it are laid one over the other. */
const NET = `${TILE}
float edge(vec2 uv, float n, float seed) {
  uv += 0.035 * vec2(cells(uv, vec2(6.0), seed + 5.0) - 0.5, cells(uv, vec2(6.0), seed + 25.0) - 0.5);
  vec2 q = uv * n, i = floor(q), f = q - i, m = vec2(0.0); float best = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 c = vec2(x, y), id = mod(i + c, n) + seed, o = c + vec2(rnd(id), rnd(id + 57.0)) - f; float d = dot(o, o); if (d < best) { best = d; m = o; } }
  float away = 9.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 c = vec2(x, y), id = mod(i + c, n) + seed, o = c + vec2(rnd(id), rnd(id + 57.0)) - f; vec2 d = o - m; if (dot(d, d) > 1e-5) away = min(away, dot(0.5 * (m + o), normalize(d))); }
  return pow(clamp(1.0 - away / 0.42, 0.0, 1.0), 2.0);
}
void main() { gl_FragColor = vec4(edge(vUv, 7.0, 3.0), edge(vUv, 11.0, 300.0), 0.0, 1.0); }`;
/** The relief of the stone tile (rows go down the bedding): slope along, slope up, share of the sky that is left, height. */
const FACE = /* glsl */ `
precision highp float;
uniform sampler2D uHeight; uniform float uTile, uRange; varying vec2 vUv;
float at(vec2 uv) { return textureLod(uHeight, uv, 0.0).r; }
void main() {
  float n = float(textureSize(uHeight, 0).x), cell = uTile / n, h = 0.0, open = 0.0; vec2 slope = vec2(0.0);
  float g[5] = float[5](0.0545, 0.2442, 0.4026, 0.2442, 0.0545), d[5] = float[5](-0.1179, -0.2642, 0.0, 0.2642, 0.1179);
  for (int j = 0; j < 5; j++) for (int i = 0; i < 5; i++) { float s = at(vUv + (vec2(i, j) - 2.0) / n); slope += s * vec2(d[i] * g[j], g[i] * d[j]); h += s * g[i] * g[j]; }
  for (int k = 0; k < 12; k++) {
    float a = 0.5235988 * float(k) + 0.26, top = 0.0, r = 1.5; vec2 to = vec2(cos(a), sin(a)) / n;
    for (int i = 0; i < 18; i++) { top = max(top, (at(vUv + to * r) - h) * uRange / (r * cell)); r = r * 1.22 + 0.4; }
    open += 1.0 / (1.0 + top * top);
  }
  gl_FragColor = vec4(vec2(slope.x, -slope.y) * uRange / cell, open / 12.0, h);
}`;
const FLAT = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
function paint(renderer, fragmentShader, size, type, anisotropy, uniforms = {}) {
  const target = new WebGLRenderTarget(size, size, { type, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping, anisotropy });
  const quad = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ uniforms, vertexShader: FLAT, fragmentShader, depthTest: false, depthWrite: false })), was = renderer.getRenderTarget();
  quad.frustumCulled = false;
  renderer.setRenderTarget(target); renderer.render(quad, new OrthographicCamera(-1, 1, 1, -1, 0, 1)); renderer.setRenderTarget(was);
  quad.geometry.dispose(); quad.material.dispose();
  return target.texture;
}
/** The thin beds that the wind wore back: how far each stands out, and how that changes, along the bedding (64 metres). */
function thinBeds() {
  const n = 4096, long = 64, h = new Float32Array(n), px = new Uint8Array(4 * n), at = (i, p, s) => { const x = Math.sin((((i % p) + p) % p) * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); };
  let t = 0;
  for (let o = 0, a = 1, p = Math.round(2.3 * long); o < 5; o++, a *= 0.62, p *= 2) { t += a; for (let i = 0; i < n; i++) { const x = i / n * p, k = Math.floor(x), f = x - k, u = f * f * (3 - 2 * f); h[i] += a * (at(k, p, o) * (1 - u) + at(k + 1, p, o) * u); } }
  for (let i = 0; i < n; i++) { const s = (h[(i + 1) % n] - h[(i + n - 1) % n]) / t * n / (2 * long); px.set([255 * h[i] / t, 127.5 + 127.5 * Math.max(-1, Math.min(1, s / 12)), 0, 255], 4 * i); }
  const x = new DataTexture(px, n, 1, RGBAFormat, UnsignedByteType);
  return Object.assign(x, { wrapS: RepeatWrapping, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, needsUpdate: true });
}

// ====================================================================================================== the light
const SHADE = /* glsl */ `
precision highp sampler2DShadow;
uniform highp sampler2DShadow uSunNear, uSunFar, uSunWell, uSunCourt; uniform mat4 uSunNearAt, uSunFarAt, uSunWellAt, uSunCourtAt; uniform vec4 uSoft[4]; uniform float uCourtly;    // the map per metre (2), least blur, distance kept from the surface
float shadeIn(highp sampler2DShadow map, mat4 seen, vec4 soft, vec3 p, vec3 n) {
  vec3 q = (seen * vec4(p + n * soft.w, 1.0)).xyz;
  if (any(lessThan(q, vec3(0.006, 0.006, 0.0))) || any(greaterThan(q, vec3(0.994, 0.994, 1.0)))) return -1.0;
  float turn = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), s = 0.0;
  for (int i = 1; i < 8; i += 2) { float a = 2.399963 * float(i) + turn, r = sqrt((float(i) + 0.5) / 8.0); s += texture(map, vec3(q.xy + soft.xy * soft.z * r * vec2(cos(a), sin(a)), q.z)); }
  if (s < 0.01 || s > 3.99) return s / 4.0;
  for (int i = 0; i < 8; i += 2) { float a = 2.399963 * float(i) + turn, r = sqrt((float(i) + 0.5) / 8.0); s += texture(map, vec3(q.xy + soft.xy * soft.z * r * vec2(cos(a), sin(a)), q.z)); }
  return s / 8.0;
}
// p, n: in the axes of the sietch
float sunOn(vec3 p, vec3 n) { float s = shadeIn(uSunNear, uSunNearAt, uSoft[0], p, n); if (s < 0.0) s = shadeIn(uSunFar, uSunFarAt, uSoft[1], p, n); return s < 0.0 ? 1.0 : s; }
float wellOn(vec3 p, vec3 n) { return max(shadeIn(uSunWell, uSunWellAt, uSoft[2], p, n), 0.0); }
// the court has a sun of its own, that of its pictures: high, from the south
const vec3 COURT_SUN_ = vec3(${COURT_SUN.toArray().map((x) => x.toFixed(5))}), COURT_ = vec3(1.25, 1.35, 1.48);                                      // what it brings, for one of the sun outside
float courtly(vec3 p) { return smoothstep(74.0, 62.0, length(vec2(p.x, p.z + 5.0))); }
float courtOn(vec3 p, vec3 n) { float s = shadeIn(uSunCourt, uSunCourtAt, uSoft[3], p, n); return s < 0.0 ? 1.0 : s; }`;

/** A picture of what the sun sees: how far each thing is. box: [from, to] in the axes of the sietch. */
class SunMap {
  constructor(box, size) {
    Object.assign(this, { box, size });
    const depthTexture = new DepthTexture(size[0], size[1], UnsignedIntType);
    depthTexture.compareFunction = LessEqualCompare; depthTexture.minFilter = depthTexture.magFilter = LinearFilter;
    this.target = new WebGLRenderTarget(size[0], size[1], { depthTexture, minFilter: NearestFilter, magFilter: NearestFilter });
    this.eye = new OrthographicCamera();
    this.at = new Matrix4();
    this.soft = new Vector4();
  }
  /** things: drawn as they stand; sun: towards it, in the axes of `root`. */
  draw(renderer, root, sun, things, blur) {
    const e = this.eye, [a, b] = this.box, c = new Vector3(), lo = v3([1e9, 1e9, 1e9]), hi = v3([-1e9, -1e9, -1e9]);
    e.up.set(0, 1, 0); if (sun.y > 0.95) e.up.set(0, 0, 1);
    e.position.set(0, 0, 0); e.lookAt(-sun.x, -sun.y, -sun.z); e.updateMatrix(); const back = e.matrix.clone().invert();
    for (let i = 0; i < 8; i++) { c.set(i & 1 ? a[0] : b[0], i & 2 ? a[1] : b[1], i & 4 ? a[2] : b[2]).applyMatrix4(back); lo.min(c); hi.max(c); }
    Object.assign(e, { left: lo.x, right: hi.x, bottom: lo.y, top: hi.y, near: -hi.z - 400, far: -lo.z + 5 });
    const was = renderer.getRenderTarget(), stage = new Scene(), inner = new Group();
    e.updateMatrixWorld(true); e.updateProjectionMatrix();
    root.updateWorldMatrix(true, true);
    const home = root.matrixWorld.clone().invert();
    const copies = things.map((o) => { const m = o.isInstancedMesh ? Object.assign(new InstancedMesh(o.geometry, DARK, o.count), { instanceMatrix: o.instanceMatrix }) : new Mesh(o.geometry, DARK); m.matrixAutoUpdate = false; m.matrix.multiplyMatrices(home, o.matrixWorld); m.frustumCulled = false; return m; });
    if (copies.length) inner.add(...copies);
    stage.add(inner);
    const auto = renderer.autoClear; renderer.autoClear = true;
    renderer.setRenderTarget(this.target); renderer.render(stage, e); renderer.setRenderTarget(was); renderer.autoClear = auto;
    this.at.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(e.projectionMatrix).multiply(e.matrixWorldInverse);
    const cell = Math.max((hi.x - lo.x) / this.size[0], (hi.y - lo.y) / this.size[1]);
    this.soft.set(1 / (hi.x - lo.x), 1 / (hi.y - lo.y), Math.max(blur, 1.3 * cell), 0.03 + 1.5 * cell);
  }
}
const DARK = new ShaderMaterial({ side: DoubleSide, vertexShader: 'void main() { vec4 p = vec4(position, 1.0);\n#ifdef USE_INSTANCING\n p = instanceMatrix * p;\n#endif\n gl_Position = projectionMatrix * modelViewMatrix * p; }', fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }', polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2 });

const PLAIN = {
  pars: 'uniform vec3 uPlainSky;', uniforms: { uPlainSky: { value: new Vector3(4.6, 5, 6) } },
  sky: 'uPlainSky * (0.6 + 0.4 * n.y)', through: 'light',
};
const COMMON = (air) => /* glsl */ `
#define PI_ 3.14159265
${air.pars}
${SHADE}
uniform vec3 uSunAt, uSunLight;                 // towards the sun, in the axes of the sietch; what it brings
uniform mat3 uTurn_;                            // from those axes to the world
uniform vec2 uMost;                             // the brightest that is written on the points: of the sun, of the lamps
uniform sampler2D uNoise_; uniform samplerCube uRoom; uniform float uTime_;
varying vec3 vAt, vN, vWorld_;
const vec3 LAMP_ = vec3(${LAMPS.map((x) => x.toFixed(3))}), WELL_ = vec3(${WELL.map((x) => x.toFixed(1))}), WELL_SUN_ = vec3(${WELL_SUN.toArray().map((x) => x.toFixed(5))});
const vec3 SENT = vec3(1.42, 0.95, 0.60);       // the colour that light takes from one wall to the next
vec3 skyOn(vec3 n_) { vec3 n = uTurn_ * n_; return ${air.sky}; }
// what the lamps bring: far from them, the light has gone from wall to wall, and has taken their colour
vec3 lampOn(float lamp) { return LAMP_ * lamp * mix(vec3(1.14, 0.88, 0.57), vec3(1.0), smoothstep(1.0, 14.0, lamp)); }
vec3 toEye_(vec3 light, vec3 world) { return ${air.through}; }
// what the hall looks like from there, towards d. The cube was drawn from its middle: it is read where the ray meets the walls
vec3 room(vec3 p, vec3 d, float lod) {
  const vec3 C = vec3(-1.0, 7.0, -132.0), LO = vec3(-39.0, -0.5, -178.0), HI = vec3(37.0, 48.0, -64.0);
  vec3 a = (LO - p) / d, b = (HI - p) / d, m = max(a, b); float t = max(min(min(m.x, m.y), m.z), 0.0);
  return textureLod(uRoom, p + d * t - C, lod).rgb;
}
float ggx(vec3 n, vec3 v, vec3 l, float rough, float f0) {
  vec3 h = normalize(v + l); float nh = max(dot(n, h), 0.0), nl = max(dot(n, l), 0.0), nv = max(dot(n, v), 0.02), a = rough * rough, a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0;
  float vis = 0.5 / max(nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2), 1e-4), f = f0 + (1.0 - f0) * pow(1.0 - max(dot(v, h), 0.0), 5.0);
  return a2 / (PI_ * d * d) * vis * f * nl;
}`;

// ====================================================================================================== the stone
const STONE_POINTS = /* glsl */ `
attribute vec4 _rock, _shade;          // height in the bedding on two bytes, cut by hand, lamps; crease, nook, open sky, sun that comes back
uniform mat4 uOwn; uniform mat3 uOwnTurn;
#ifdef USE_INSTANCING
attribute vec4 fallen;                 // of a fallen block: its size, the light on it (sky, sun, lamps)
#endif
varying vec3 vAt, vN, vWorld_; varying float vBed, vCut, vLamp; varying vec4 vShade; varying vec3 vStone;
uniform vec4 uLamps[LAMPS_];
// the shape of the light of the nearest lamps: what is written on the points is only what stands in its way
float glow(vec3 p, vec3 n) { float s = 0.3; for (int i = 0; i < LAMPS_; i++) { vec3 d = uLamps[i].xyz - p; float r2 = max(dot(d, d), 1e-3); s += uLamps[i].w * (max(dot(n, d) / sqrt(r2) + 0.25, 0.0) / 1.25 + 0.03) / (r2 + 0.12); } return s; }
#ifdef USE_INSTANCING
flat varying mat3 vAxes;
#endif
void main() {
  mat4 m = modelMatrix; vec4 shade = _shade; float lamp = _rock.w;
  vBed = (_rock.x * 65280.0 + _rock.y * 255.0) / 200.0 - 40.0;
#ifdef USE_INSTANCING
  m = modelMatrix * instanceMatrix; shade.zw = vec2(fallen.y, sqrt(fallen.z)); lamp = sqrt(fallen.w / 240.0);
  vStone = position * fallen.x + fract(instanceMatrix[3].xyz * 0.137) * 60.0; vBed = vBed * fallen.x + 20.0 * fract(instanceMatrix[3].x * 0.31);
  vAxes = uOwnTurn * mat3(normalize(m[0].xyz), normalize(m[1].xyz), normalize(m[2].xyz)); vN = vAxes * normal;
#else
  vN = uOwnTurn * mat3(m) * normal;
#endif
  vec4 w = m * vec4(position, 1.0); vWorld_ = w.xyz; vAt = (uOwn * w).xyz;
#ifndef USE_INSTANCING
  vStone = vAt;
#endif
  vCut = _rock.z; vLamp = lamp * lamp * 240.0 / glow(vAt, normalize(vN)); vShade = shade;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const STONE = (air) => /* glsl */ `
precision highp float;
${COMMON(air)}
uniform sampler2D uFace, uStrata, uBedsMap, uBites, uGrain_, uThin, uNet; uniform float uFaceTile, uFaceRange, uSharp; uniform vec2 uBeds;
varying float vBed, vCut, vLamp; varying vec4 vShade; varying vec3 vStone;
uniform vec4 uLamps[LAMPS_];
// the shape of the light of the nearest lamps: what is written on the points is only what stands in its way
float glow(vec3 p, vec3 n) { float s = 0.3; for (int i = 0; i < LAMPS_; i++) { vec3 d = uLamps[i].xyz - p; float r2 = max(dot(d, d), 1e-3); s += uLamps[i].w * (max(dot(n, d) / sqrt(r2) + 0.25, 0.0) / 1.25 + 0.03) / (r2 + 0.12); } return s; }
#ifdef USE_INSTANCING
flat varying mat3 vAxes;
#endif
const float WIDE = 4.3, WIDE_SLOPE = 0.35, STEEP = 0.42;
float mr(float x, float a, float b, float c, float d) { return mix(c, d, clamp((x - a) / (b - a), 0.0, 1.0)); }
vec3 bounced(float open, vec3 rho) { vec3 a = 2.0404 * rho - 0.3324, b = -4.7951 * rho + 0.6417, c = 2.7552 * rho + 0.6903; return max(vec3(open), ((open * a + b) * open + c) * open); }
float streaks(float along, float up, float lod) { return 0.6 * textureLod(uNoise_, vec2(along / 61.0, up / 330.0), lod).r + 0.4 * textureLod(uNoise_, vec2(along / 23.0, up / 150.0), lod + 2.5).g; }
float skyline(vec2 at, vec2 to, float h, float deep, float lod) {
  float top = -1.0, r = 0.03;
  for (int i = 0; i < 6; i++) { top = max(top, (textureLod(uFace, at + to * r, max(lod, float(i) - 0.5)).a - h) * deep / r); r *= 2.1; }
  return top;
}
void main() {
  vec3 n = normalize(vN), flat_ = n;
#ifdef USE_INSTANCING
  vec3 local = n * vAxes;
#else
  vec3 local = n;
#endif
  float cut = smoothstep(0.15, 0.75, vCut), rough_ = 1.0 - cut;
  vec3 share = pow(abs(local), vec3(5.0)); share = max(share / (share.x + share.y + share.z) - 0.04, 0.0); share /= share.x + share.y + share.z;

  // ---- its skin: the laminae of the rock, laid along the beds; on a dressed face, the bites of the pick
  vec3 q = vec3(vStone.x, -vBed, vStone.z), dx = dFdx(q) * uSharp, dy = dFdy(q) * uSharp, sx = dFdx(vStone) * uSharp, sy = dFdy(vStone) * uSharp;
  vec2 across = vec2(vStone.x, -vStone.z), ax = vec2(dx.x, -dx.z), ay = vec2(dy.x, -dy.z);
  float footprint = max(length(dx), length(dy)), k = 1.0 / uFaceTile, kw = k / WIDE, slowLod = log2(max(footprint * 27.0, 1.0)), at = (vBed - uBeds.x) / (uBeds.y - uBeds.x);
  vec3 skin = textureLod(uBedsMap, vec2(at, 0.5), 0.0).rgb;
  float depth = skin.b * 1.5 * (1.0 - 0.72 * cut), wide = WIDE_SLOPE * (1.0 - 0.6 * cut), open = 0.0, height = 0.0, broad = 0.0, runs = 0.0;
  vec3 slope = vec3(0.0), bites = vec3(0.0); float hollow = 0.0, blow = 0.0;                      // bites: a slope too
  if (share.z > 0.0) {
    vec4 a = textureGrad(uFace, q.xy * k + skin.rg, dx.xy * k, dy.xy * k), b = textureGrad(uFace, q.xy * kw + 0.37, dx.xy * kw, dy.xy * kw);
    slope.xy += share.z * (depth * a.xy + wide * b.xy); open += share.z * mix(1.0, a.b, min(depth, 1.0)) * mix(1.0, b.b, 0.35); height += share.z * a.a; broad += share.z * b.a; runs += share.z * streaks(vStone.x + skin.r * 19.0, vStone.y, slowLod);
    if (cut > 0.0) { vec4 c = textureGrad(uBites, vStone.xy / 4.0, sx.xy / 4.0, sy.xy / 4.0); bites.xy += share.z * c.xy; hollow += share.z * c.z; blow += share.z * c.w; }
  }
  if (share.x > 0.0) {
    vec4 a = textureGrad(uFace, q.zy * k + skin.rg + 0.21, dx.zy * k, dy.zy * k), b = textureGrad(uFace, q.zy * kw + 0.63, dx.zy * kw, dy.zy * kw);
    slope.zy += share.x * (depth * a.xy + wide * b.xy); open += share.x * mix(1.0, a.b, min(depth, 1.0)) * mix(1.0, b.b, 0.35); height += share.x * a.a; broad += share.x * b.a; runs += share.x * streaks(vStone.z + skin.g * 19.0, vStone.y, slowLod);
    if (cut > 0.0) { vec4 c = textureGrad(uBites, vStone.zy / 4.0 + 0.4, sx.zy / 4.0, sy.zy / 4.0); bites.zy += share.x * c.xy; hollow += share.x * c.z; blow += share.x * c.w; }
  }
  if (share.y > 0.0) {
    vec4 a = textureGrad(uFace, across * k * 0.6, ax * k * 0.6, ay * k * 0.6), b = textureGrad(uFace, across.yx * kw, ax.yx * kw, ay.yx * kw);
    slope.xz += share.y * (1.0 - 0.6 * cut) * (0.6 * a.xy - wide * b.yx); open += share.y * mix(1.0, a.b, 0.7) * mix(1.0, b.b, 0.35); height += share.y * a.a; broad += share.y * b.a; runs += share.y * 0.42;
    if (cut > 0.0) { vec4 c = textureGrad(uBites, vStone.xz / 4.0, sx.xz / 4.0, sy.xz / 4.0); bites.xz += share.y * mix(0.2, 1.0, step(local.y, 0.0)) * c.xy; hollow += share.y * c.z; blow += share.y * c.w; }
  }
  vec3 grain = vec3(0.5); float near_ = 1.0 - smoothstep(0.004, 0.022, footprint);
  if (near_ > 0.0) {
    vec2 g = share.z > share.x ? vStone.xy : vStone.zy; if (share.y > 0.5) g = vStone.xz;
    grain = mix(grain, texture(uGrain_, g / 1.1).rgb, near_);
    vec3 s = vec3(0.0); vec2 d = (grain.xy - 0.5) * 1.5; if (share.y > 0.5) s.xz = d; else if (share.z > share.x) s.xy = d; else s.zy = d; slope += s;
  }
  vec4 thin = textureGrad(uThin, vec2(vBed / 64.0, 0.5), vec2(dx.y / 64.0, 0.0), vec2(dy.y / 64.0, 0.0));                                 // soft beds stand back, even on a wall that was once flat
  slope.y -= 0.050 * (thin.g - 0.5) * 24.0 * (1.0 - share.y);
  bool up_ = local.y > 0.0;
  slope += cut * 0.85 * bites;

  // ---- sand on the ledges; where hands and feet pass
  float sand = smoothstep(0.62, 0.90, local.y + 0.25 * (0.5 - height)) * 0.85 * rough_, dust = 0.0;
#ifndef HALL_
  { float above = vAt.y - sandAt(vAt), edge = textureLod(uNoise_, (vStone.xz + vec2(0.0, vStone.y)) / 38.0, slowLod).g;
    dust = (1.0 - smoothstep(0.0, 9.0, above)) * mix(0.10, 0.50, smoothstep(0.3, 0.7, edge)) * smoothstep(-0.7, 0.2, local.y) * (1.0 - 0.6 * cut);
    sand = max(sand, 1.0 - smoothstep(-2.0, -1.0, 2.2 * above - 5.0 * edge + 0.7 * height + 1.2 * max(-local.y, 0.0)));
    float out_ = smoothstep(-58.0, -50.0, vAt.z); dust *= out_; sand *= max(out_, step(0.9, flat_.y)); }
#endif
  slope *= 1.0 - sand; open = mix(open, 1.0, max(sand, 0.55 * cut));
  float worn = 0.0, wet = 0.0;
  if (cut > 0.0) {
    float place = textureLod(uNoise_, vStone.xz / 14.0, max(slowLod - 1.0, 0.0)).b, feet = smoothstep(0.86, 0.97, flat_.y) * smoothstep(0.42, 0.60, place), hands = smoothstep(0.5, 1.0, vAt.y) * smoothstep(1.9, 1.4, vAt.y) * 0.7;
    worn = cut * max(feet, hands);
#ifdef HALL_
    float e = length(vec2((vAt.x - ${POOL[0].toFixed(1)}) / ${POOL[2].toFixed(1)}, (-vAt.z - ${POOL[1].toFixed(1)}) / ${POOL[3].toFixed(1)})), far_ = (e - 1.0) * 17.0 + 5.0 * (texture(uNoise_, vStone.xz / 11.0).g - 0.5);
    wet = smoothstep(3.6, 1.2, far_) * smoothstep(3.0, 1.0, vAt.y);
#endif
    slope *= 1.0 - 0.55 * max(worn, wet);
  }
#ifdef USE_INSTANCING
  slope = vAxes * slope;
#endif
  n = normalize(n - slope + n * dot(slope, n));

  // ---- colour
  vec3 beds = texture(uStrata, vec2(at, 0.5)).rgb, stone = beds * beds * mix(0.74, 1.12, clamp((height - 0.25) / 0.6, 0.0, 1.0)) * (0.86 + 0.28 * broad);
  float place_ = textureLod(uNoise_, vec2(vStone.x + vStone.z, vStone.y) / 160.0, max(slowLod - 3.0, 0.0)).b;
  stone = mix(stone, vec3(0.052, 0.030, 0.021), 0.42 * rough_ * smoothstep(0.46, 0.64, runs) * smoothstep(0.44, 0.62, place_) * smoothstep(0.35, 0.65, skin.g));
  stone *= (0.55 + 0.9 * grain.z) * mr(thin.r, 0.32, 0.66, 0.80, 1.10) * mix(1.0, mr(blow, 0.0, 1.0, 0.68, 1.20) * mr(hollow, 0.0, 0.8, 0.80, 1.10), cut);
  stone = mix(stone, vec3(0.40, 0.245, 0.135), 0.34 * cut);                      // freshly dressed, it is more even
  stone = mix(stone, vec3(0.36, 0.225, 0.130), 0.62 * worn);
  stone = mix(stone, stone * vec3(0.36, 0.33, 0.31), wet);
  float shade = mr(vShade.x, 0.015, 0.34, 1.0, 0.36) * mr(vShade.y, 0.22, 0.85, 1.0, 0.60);                                                       // dust and smoke stay in the hollows
  stone = mix(stone * vec3(0.30, 0.22, 0.17), stone, shade);
  vec3 rho = mix(stone, vec3(0.53, 0.33, 0.175), max(sand, dust));

  // ---- light
  vec3 v = normalize(uTurned * (cameraPosition - vWorld_)), light;
  float seen = clamp(vShade.z / max(0.5 + 0.5 * flat_.y, 0.2), 0.0, 1.0), back = vShade.w * vShade.w * uMost.x, lamp = min(vLamp * glow(vAt, flat_), 400.0), relief = mix(1.0, open, 0.8);
  vec3 lamps = lampOn(lamp) * mix(0.85, 1.15, clamp(0.5 + 2.0 * dot(n - flat_, normalize(vec3(-vAt.x, 4.0, -vAt.z - ${POOL[1].toFixed(1)}))), 0.0, 1.0));      // the relief catches the light of the lamps from the side of the room
#ifdef HALL_
  float nl = dot(n, WELL_SUN_), sun = 0.0; vec3 sunE_ = WELL_, sunAt_ = WELL_SUN_;
  if (vAt.z > -84.0) { sunE_ = uSunLight * COURT_; sunAt_ = COURT_SUN_; nl = dot(n, sunAt_); if (nl > 0.0) sun = courtOn(vAt, flat_) * uCourtly; } else if (nl > 0.0) sun = wellOn(vAt, flat_);
  light = rho / PI_ * ((skyOn(n) * bounced(seen * open, rho) + WELL_ * SENT * back + lamps) * relief + sunE_ * max(nl, 0.0) * sun);
  // what the water throws back to the vault
  float thrown = 0.0;
  if (vAt.y > 1.0 && flat_.y < 0.3) {
    vec2 g = vec2(vAt.x, -vAt.z);
    for (int i = 0; i < 2; i++) { vec3 w = i == 0 ? vec3(${WELLS[0]}) : vec3(${WELLS[1]}); vec2 from_ = w.xy + vec2(6.0, 9.6) + vec2(0.10, 0.16) * vAt.y; thrown = max(thrown, smoothstep(w.z * 3.4, w.z * 0.3, length(g - from_)) * min(1.0, w.z / 5.0)); }
    if (thrown > 0.0) { vec2 a = texture(uNet, g / 15.0 + vec2(0.011, 0.007) * uTime_).rg, b = texture(uNet, g.yx / 13.0 - vec2(0.008, 0.012) * uTime_).rg; thrown *= (a.r * b.g * 1.6 + 0.22 * (a.r + b.g)) * smoothstep(0.25, -0.6, flat_.y) * smoothstep(1.0, 6.0, vAt.y); }
  }
  light += rho * vec3(1.0, 0.93, 0.80) * 2.1 * thrown;
  // polished by feet, or wet: it shows the hall
  if (max(worn, wet) > 0.01) {
    float rough = 0.88 - 0.40 * worn - 0.62 * wet; vec3 m = normalize(mix(flat_, n, 0.5)), r = reflect(-v, m); float f = (0.04 + 0.96 * pow(1.0 - max(dot(m, v), 0.0), 5.0)) * max(0.5 * worn, wet) * (1.0 - 0.6 * rough);
    light += room(vAt, r, 1.6 + 6.0 * rough) * f * 0.7 + sunE_ * sun * ggx(m, v, sunAt_, max(rough, 0.2), 0.04);
  }
#else
  float nl = dot(n, uSunAt), sun = 0.0, court = courtly(vAt), lit_ = court * uCourtly; back *= mix(1.0, 0.3 + 1.7 * uCourtly, court * smoothstep(-60.0, -42.0, vAt.z));
  if (nl > 0.0 && lit_ < 1.0) {
    sun = sunOn(vAt + normalize(vN) * (0.8 * smoothstep(40.0, 60.0, distance(vWorld_, cameraPosition))), flat_) * sunHere(vWorld_);        // from afar there are fewer triangles than in the map: a little further from the stone
    if (sun > 0.0 && sand < 1.0) {                              // the relief shades itself: exactly up close, on average from afar
      float up = dot(flat_, uSunAt), rise = up / sqrt(max(1.0 - up * up, 1e-4)), past = rise > 0.0 ? 1.0 - exp(-1.3 * pow(rise / (STEEP * max(depth, 0.3) * (1.0 - sand)), 1.3)) : 0.0, exact = (1.0 - smoothstep(0.10, 0.45, footprint)) * rough_;
      if (exact > 0.0) {
        vec3 way = uSunAt - flat_ * up; way /= max(length(way), 1e-3);
#ifdef USE_INSTANCING
        way = way * vAxes;
#endif
        bool front = share.z > share.x; vec2 to = vec2(front ? way.x : way.z, -way.y) * k, from_ = front ? q.xy * k + skin.rg : q.zy * k + skin.rg + 0.21; float lod = log2(max(footprint * k * 1024.0, 1.0));
        past = mix(past, smoothstep(-0.05, 0.05, rise - skyline(from_, to, textureLod(uFace, from_, lod).a, uFaceRange * depth * (1.0 - sand), lod)), exact);
      }
      sun *= mix(past, 1.0, 0.75 * cut) * (1.0 - lit_);
    }
  }
  float high = lit_ > 0.0 && dot(n, COURT_SUN_) > 0.0 ? lit_ * dot(n, COURT_SUN_) * courtOn(vAt, flat_) * mix(open, 1.0, 0.5) : 0.0;
  light = rho / PI_ * ((skyOn(n) * bounced(seen * open, rho) + uSunLight * SENT * back + lamps) * relief + uSunLight * (max(nl, 0.0) * sun + COURT_ * high));
  if (worn > 0.01 && sun > 0.0) light += uSunLight * sun * worn * ggx(n, v, uSunAt, 0.5, 0.04);
#endif
  gl_FragColor = vec4(clamp(toEye_(light, vWorld_), 0.0, 6e4), 1.0);
}`;

// ====================================================================================================== metal and cloth
/** colour, how rough it is; what lies in its hollows, how well sand holds; 1 bare metal, 0 paint */
const KIT = {
  Shell: [0.150, 0.110, 0.078, 0.40, 0.085, 0.060, 0.040, 0.80, 1], Armour: [0.085, 0.070, 0.056, 0.42, 0.120, 0.076, 0.044, 0.72, 1], Dark: [0.040, 0.032, 0.025, 0.48, 0.42, 0.34, 0.26, 0.75, 0], Frame: [0.070, 0.054, 0.041, 0.44, 0.50, 0.41, 0.32, 0.75, 0.4],
  Bronze: [0.560, 0.335, 0.165, 0.33, 0.200, 0.110, 0.055, 0.65, 1], Cast: [0.330, 0.285, 0.235, 0.44, 0.150, 0.122, 0.095, 0.65, 1], Steel: [0.420, 0.370, 0.312, 0.32, 0.180, 0.148, 0.116, 0.50, 1], Chrome: [0.760, 0.715, 0.650, 0.14, 0.480, 0.410, 0.330, 0.22, 1],
  Shoes: [0.300, 0.255, 0.205, 0.48, 0.110, 0.085, 0.062, 0.62, 1], Cloth_Rust: [0.170, 0.030, 0.010, 0.9, 0.30, 0.17, 0.09, 0, 0], Cloth_Ochre: [0.460, 0.205, 0.045, 0.9, 0.30, 0.17, 0.09, 0, 0], Cloth_Night: [0.040, 0.034, 0.040, 0.9, 0.30, 0.17, 0.09, 0, 0],
};
const THING_POINTS = /* glsl */ `
attribute vec4 _thing, _shade;         // which metal, tone of the sheet, how near its border, sun; open sky, sun that comes back, lamps
uniform mat4 uOwn; uniform mat3 uOwnTurn; uniform vec4 uKit_[${3 * Object.keys(KIT).length}]; uniform float uTime_;
#ifdef USE_INSTANCING
attribute vec4 fallen;
#endif
varying vec3 vAt, vN, vWorld_, vRest; varying vec4 vThing, vLit; flat varying vec4 vKitA, vKitB; flat varying float vBare;
void main() {
  mat4 m = modelMatrix; vec4 lit = _shade;
#ifdef USE_INSTANCING
  m = modelMatrix * instanceMatrix; lit = vec4(fallen.y, sqrt(fallen.z), sqrt(fallen.w / 240.0), 0.0);
#endif
  vec4 w = m * vec4(position, 1.0); vRest = (uOwn * w).xyz; vN = normalize(uOwnTurn * mat3(m) * normal);
#ifdef CLOTH_
  { float s = _thing.z * _thing.z, t = uTime_; vec3 d = 0.30 * s * (vN * (sin(1.1 * t + 0.21 * vRest.y + 0.5 * vRest.x) + 0.5 * sin(2.3 * t + 0.5 * vRest.y)) + vec3(0.25, 0.0, 0.0) * sin(0.7 * t + vRest.x));
    vN = normalize(vN + 0.10 * s * vec3(0.0, cos(1.1 * t + 0.21 * vRest.y + 0.5 * vRest.x), 0.0)); w.xyz += transpose(uOwnTurn) * d; }
#endif
  int i = int(_thing.x * 255.0 + 0.5) * 3; vKitA = uKit_[i]; vKitB = uKit_[i + 1]; vBare = uKit_[i + 2].x;
  vThing = _thing; vLit = lit; vWorld_ = w.xyz; vAt = (uOwn * w).xyz; gl_Position = projectionMatrix * viewMatrix * w;
}`;
const THING = (air) => /* glsl */ `
precision highp float;
${COMMON(air)}
uniform sampler2D uGrain_;
varying vec3 vRest; varying vec4 vThing, vLit; flat varying vec4 vKitA, vKitB; flat varying float vBare;
void main() {
  vec3 n = normalize(vN), v = normalize(uTurned * (cameraPosition - vWorld_)); if (!gl_FrontFacing) n = -n;
  float seen = clamp(vLit.x / max(0.5 + 0.5 * n.y, 0.2), 0.0, 1.0), back = vLit.y * vLit.y * uMost.x, lamp = vLit.z * vLit.z * uMost.y; bool hall = vAt.z < -61.0;
  float court = courtly(vAt) * uCourtly; bool high = hall ? vAt.z > -84.0 : court > 0.5;
  vec3 sunE = high ? uSunLight * COURT_ * (hall ? uCourtly : 1.0) : hall ? WELL_ : uSunLight, l = high ? COURT_SUN_ : hall ? WELL_SUN_ : uSunAt; if (!hall) back *= mix(1.0, 0.3 + 1.7 * uCourtly, courtly(vAt) * smoothstep(-60.0, -42.0, vAt.z)); float nl = dot(n, l);
  vec2 g = abs(n.y) > 0.7 ? vRest.xz : abs(n.x) > abs(n.z) ? vRest.zy : vRest.xy;
  vec4 wide = texture(uNoise_, g / 9.0 + vThing.y * 7.0), fine = texture(uNoise_, g / 1.7 + vThing.y * 3.0);
#ifdef CLOTH_
  float weave = texture(uGrain_, g / 0.5).b;
  vec3 rho = mix(vKitA.rgb, vKitB.rgb, 0.30 * smoothstep(0.35, 0.7, wide.r)) * (0.75 + 0.5 * weave);
  float s = high ? courtOn(vAt, n) : sunOn(vAt, n) * sunHere(vWorld_); sunE = high ? sunE : uSunLight;
  vec3 light = rho / PI_ * (0.62 * (skyOn(n) * seen + uSunLight * SENT * back + lampOn(lamp) + sunE * max(nl, 0.0) * s) + 0.38 * (skyOn(-n) * seen + sunE * max(-nl, 0.0) * s + lampOn(lamp)));
#else
  // brushed sheets: each its own tone; the border is rubbed bare, dust lies on what faces the sky
  float worn = vThing.z * smoothstep(0.30, 0.62, fine.g + 0.25 * vThing.z), stain = smoothstep(0.42, 0.68, wide.g) * 0.5, streak = texture(uGrain_, vec2(g.x / 0.35, g.y / 6.0)).b - 0.5;
  vec3 base = vKitA.rgb * (0.72 + 0.56 * vThing.y) * (0.9 + 0.35 * streak); base = mix(base, vKitB.rgb, vBare > 0.5 ? stain * (1.0 - worn) : 0.75 * worn);
  float metal = vBare > 0.5 ? 1.0 : max(0.6 * worn, vBare), rough = clamp(vKitA.a + 0.10 * (fine.b - 0.5) + 0.18 * stain - 0.10 * worn, 0.1, 0.9);
  float dust = clamp(smoothstep(0.15, 0.95, n.y) * 0.85 + 0.20, 0.0, 1.0) * vKitB.a * smoothstep(0.30, 0.66, 0.5 * (wide.b + fine.r) + 0.22 * max(n.y, 0.0)) * (1.0 - 0.7 * vThing.z);
  if (hall) dust *= 0.4;
  base = mix(base, vec3(0.44, 0.29, 0.165), dust); metal *= 1.0 - dust; rough = mix(rough, 0.95, dust);
  n = normalize(n + 0.05 * (1.0 - dust) * vec3(streak, 0.4 * streak, -streak));
  float s = nl > 0.0 ? (high ? courtOn(vAt, n) : hall ? wellOn(vAt, n) : sunOn(vAt, n) * sunHere(vWorld_)) : 0.0, nv = max(dot(n, v), 0.02);
  vec3 around = skyOn(n) * seen + (hall ? WELL_ : uSunLight) * SENT * back + lampOn(lamp), r = reflect(-v, n), f0 = mix(vec3(0.04), base, metal), f = f0 + (max(vec3(1.0 - rough), f0) - f0) * pow(1.0 - nv, 5.0);
  vec3 mirror = hall ? room(vAt, r, 2.6 + 5.5 * rough) : (skyOn(r) * seen * (0.35 + 0.65 * smoothstep(-0.2, 0.7, r.y)) + uSunLight * SENT * back + lampOn(lamp) * 0.45) / PI_;
  vec3 light = base * (1.0 - metal) / PI_ * (around + sunE * max(nl, 0.0) * s) + mirror * f * (hall ? 1.15 : 0.62);
  if (s > 0.0) light += sunE * s * mix(vec3(1.0), base / max(max(base.r, base.g), 1e-3), metal) * ggx(n, v, l, max(rough, 0.18), mix(0.04, max(base.r, base.g), metal));
#endif
  gl_FragColor = vec4(clamp(toEye_(light, vWorld_), 0.0, 6e4), 1.0);
}`;

// ====================================================================================================== water, lamps, light in the dust
const WATER = (air) => /* glsl */ `
precision highp float;
${COMMON(air)}
uniform sampler2D uNet; uniform vec4 uDrops[7];     // place, delay
void main() {
  vec2 p = vec2(vAt.x, -vAt.z), s = vec2(0.0); float t = uTime_;
  for (int i = 0; i < 7; i++) { vec2 d = p - uDrops[i].xy; float r = max(length(d), 1e-3), age = fract(t * 0.21 + uDrops[i].z) * 4.8, front = r - age * 1.15, a = smoothstep(0.85, 0.0, abs(front)) * smoothstep(4.6, 0.6, age); s += d / r * cos(front * 17.0) * a * 0.10; }
  vec2 a = texture(uNoise_, p / 7.0 + 0.012 * t).rg - 0.5, b = texture(uNoise_, p.yx / 5.0 - 0.010 * t).gr - 0.5; s += 0.045 * (a + b);
  vec3 n = normalize(vec3(-s.x, 1.0, s.y)), v = normalize(uTurned * (cameraPosition - vWorld_)); float nv = max(dot(n, v), 0.0), f = 0.02 + 0.98 * pow(1.0 - nv, 5.0);
  vec3 r = reflect(-v, n); r.y = abs(r.y);
  float net = texture(uNet, p / 6.8 + vec2(0.021, 0.013) * t).r * texture(uNet, p.yx / 6.1 - vec2(0.017, 0.022) * t).g * 1.5, sun = wellOn(vAt, vec3(0.0, 1.0, 0.0));
  vec3 deep = mix(vec3(0.0035, 0.0062, 0.0052), vec3(0.030, 0.040, 0.026), net), light = (1.0 - f) * deep / PI_ * (WELL_ * (sun * (1.0 + 2.0 * net) + 0.03) + LAMP_ * 3.0) + room(vAt, r, 0.4) * f + WELL_ * sun * min(ggx(n, v, WELL_SUN_, 0.10, 0.02), 40.0);
  gl_FragColor = vec4(clamp(light, 0.0, 6e4), 1.0);
}`;
const PLAIN_POINTS = `uniform mat4 uOwn; varying vec3 vAt, vN, vWorld_; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld_ = w.xyz; vAt = (uOwn * w).xyz; vN = vec3(0.0, 1.0, 0.0); gl_Position = projectionMatrix * viewMatrix * w; }`;
/** The sun of a well in the dust of the hall: how much of its way a glance spends inside. */
const SHAFT = /* glsl */ `
precision highp float;
uniform mat3 uTurned; uniform vec4 uWell; uniform float uTime_; uniform sampler2D uNoise_; uniform vec3 uEyeAt; varying vec3 vAt;
const vec3 D = vec3(${WELL_SUN.toArray().map((x) => x.toFixed(5))});
void main() {
  vec3 o = uEyeAt - vec3(uWell.x, 60.0, -uWell.y), d = normalize(vAt - uEyeAt), a = d - D * dot(d, D), b = o - D * dot(o, D);
  float A = max(dot(a, a), 1e-5), B = dot(a, b), C = dot(b, b) - uWell.z * uWell.z, q = B * B - A * C; if (q <= 0.0) discard;
  float t1 = max((-B - sqrt(q)) / A, 0.0), t2 = min((-B + sqrt(q)) / A, length(vAt - uEyeAt) + 0.5);
  if (d.y < 0.0) t2 = min(t2, (0.0 - uEyeAt.y) / d.y); else if (d.y > 0.0) t2 = min(t2, (56.0 - uEyeAt.y) / d.y);
  if (t2 <= t1) discard;
  float s = 0.0, w = 0.0; for (int i = 0; i < 5; i++) { vec3 p = uEyeAt + d * mix(t1, t2, (float(i) + 0.5) / 5.0); float r = length((p - vec3(uWell.x, 60.0, -uWell.y)) - D * dot(p - vec3(uWell.x, 60.0, -uWell.y), D)) / uWell.z; float n = texture(uNoise_, vec2(p.x + p.z, p.y * 0.6) / 34.0 + vec2(0.0012, -0.0018) * uTime_).r; s += smoothstep(1.0, 0.72, r) * smoothstep(0.25, 0.75, n + 0.12) * mix(1.25, 0.65, smoothstep(0.0, 50.0, p.y)); w += 1.0; }
  float phase = 0.75 + 1.5 * pow(max(dot(d, D), 0.0), 6.0);
  gl_FragColor = vec4(vec3(1.0, 0.88, 0.68) * uWell.w * phase * (s / w) * (t2 - t1), 1.0);
}`;

const uniformsOf = (o) => Object.fromEntries(Object.entries(o).map(([k, value]) => [k, { value }]));

export async function loadSietch(url, loader, renderer, { face, strata, beds, air = PLAIN, phone = false, sand, bedsFrom = [-40, 260] }) {
  const { scene } = await loader.loadAsync(url);
  let root = null; scene.traverse((o) => { if (o.userData.doors) root = o; });
  const told = root.userData, named = new Map(), blocks = [];
  root.removeFromParent(); root.traverse((o) => named.set(o.name, o));
  root.position.set(told.place[0], told.level, -told.place[1]); root.rotation.y = told.turn; root.updateMatrixWorld(true);
  const own = root.matrixWorld.clone().invert(), turned = new Matrix3().setFromMatrix4(own);
  const anisotropy = Math.min(phone ? 2 : 6, renderer.capabilities.getMaxAnisotropy());

  // ---- its light
  const maps = { court: new SunMap([[-76, -2, -90], [76, 112, 72]], phone ? [1024, 1024] : [2048, 2048]), near: new SunMap([[-85, -2, -75], [85, 95, 215]], phone ? [2048, 1024] : [4096, 2048]), far: new SunMap([[-340, -12, -330], [340, 240, 350]], phone ? [2048, 512] : [4096, 1024]), well: new SunMap([[-42, -1.5, -182], [40, 3, -84]], phone ? [1024, 1024] : [2048, 2048]) };
  const cube = new WebGLCubeRenderTarget(phone ? 128 : 256, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
  const kit = new Float32Array(12 * told.kit.length); told.kit.forEach((n, i) => { const k = KIT[n]; kit.set([k[0], k[1], k[2], k[3], k[4], k[5], k[6], k[7], k[8]], 12 * i); });
  const level = sand ?? { pars: '', uniforms: {}, glsl: '0.0' };                                                 // height of the sand under a place of the sietch
  const U = {
    ...air.uniforms, ...level.uniforms,
    ...uniformsOf({
      uOwn: own, uOwnTurn: turned, uTurned: turned, uTurn_: turned.clone().transpose(), uSunAt: new Vector3(0, 1, 0), uSunLight: new Vector3(), uMost: new Vector2(told.most.sun, told.most.lamp), uTime_: 0, uSharp: 1, uRoom: null,
      uSunNear: maps.near.target.depthTexture, uSunFar: maps.far.target.depthTexture, uSunWell: maps.well.target.depthTexture, uSunNearAt: maps.near.at, uSunFarAt: maps.far.at, uSunWellAt: maps.well.at, uSunCourt: maps.court.target.depthTexture, uSunCourtAt: maps.court.at, uCourtly: 1, uSkyUp: new Vector3(4.6, 5, 6), uSoft: [maps.near.soft, maps.far.soft, maps.well.soft, maps.court.soft],
      uFace: paint(renderer, FACE, 1024, HalfFloatType, anisotropy, uniformsOf({ uHeight: face.map, uTile: face.tile, uRange: face.range })), uFaceTile: face.tile, uFaceRange: face.range, uStrata: strata, uBedsMap: beds, uBeds: new Vector2(...bedsFrom),
      uBites: paint(renderer, BITES, 1024, HalfFloatType, anisotropy), uGrain_: paint(renderer, GRAIN, 1024, UnsignedByteType, anisotropy), uNoise_: paint(renderer, NOISE, 512, HalfFloatType, 1), uNet: paint(renderer, NET, 512, HalfFloatType, 1), uThin: thinBeds(), uKit_: kit,
      uDrops: [[0, 0, 0], ...[2.1, 3.4, 5, 0.6, 4.3, 1.3].map((a, i) => { const d = [4, 7, 5.5, 8.6, 3.4, 6.2][i]; return [d * Math.cos(a), d * Math.sin(a), [0.13, 0.62, 0.35, 0.81, 0.47, 0.94][i]]; })].map(([x, y, z]) => new Vector4(POOL[0] + x, POOL[1] + y, z, 0)), uEyeAt: new Vector3(),
    }),
  };
  const outside = `uniform mat3 uTurned;\n${level.pars}\nfloat sandAt(vec3 at) { return ${level.glsl}; }\n${air.sunHere ?? 'float sunHere(vec3 world) { return 1.0; }'}`;
  const make = (points, pixels, more = {}) => new ShaderMaterial({ uniforms: U, vertexShader: points, fragmentShader: pixels(air).replace(/(uniform sampler2D uNoise_;)/, `${outside}\n$1`), ...more, defines: { LAMPS_: phone ? 3 : 5, ...more.defines } });
  const stone = make(STONE_POINTS, STONE), inner = make(STONE_POINTS, STONE, { defines: { HALL_: '' } }), fallen = make(STONE_POINTS, STONE), metal = make(THING_POINTS, THING, { side: DoubleSide }), cloth = make(THING_POINTS, THING, { side: DoubleSide, defines: { CLOTH_: '' } }), water = make(PLAIN_POINTS, WATER);

  // ---- the lamps nearest to each piece of stone
  const MANY = phone ? 3 : 5, lamps = told.lamps.map(([x, y, z, w]) => new Vector4(x, z, -y, w * 189)), none = Array.from({ length: MANY }, () => new Vector4(0, -1e3, 0, 0)); U.uLamps = { value: none };
  const lampsFor = (m, list) => { m.onBeforeRender = (r, s, c, g, mat) => { if (mat.uniforms?.uLamps) { mat.uniforms.uLamps.value = list; mat.uniformsNeedUpdate = true; } }; };
  const near = (box) => { const p = new Vector3(); return [...lamps.map((l) => [box.distanceToPoint(p.set(l.x, l.y, l.z)), l]).filter(([d]) => d < 14).sort((a, b) => a[0] - b[0]).slice(0, MANY).map(([, l]) => l), ...none].slice(0, MANY); };

  // ---- the rock
  for (const b of told.blocks) {
    const node = named.get(b.name), sizes = [0, 1].map((k) => named.get(`${b.name}_${k}`)).filter(Boolean);
    if (!sizes.length) continue;
    for (const m of sizes) { m.material = b.part === 'hall' ? inner : stone; m.geometry.computeBoundingBox(); }
    const box = sizes[0].geometry.boundingBox.clone().applyMatrix4(node.matrix), list = near(box); for (const m of sizes) lampsFor(m, list);
    blocks.push({ part: b.part, node, sizes, box, k: 0, reach: REACH.size[b.part === 'hall' || b.part === 'court' ? 0 : 1] });
  }
  const far = named.get('far'); named.get('far_0').material = stone; lampsFor(named.get('far_0'), none);
  const outer = [], hall = [], doors = {};
  for (const [n, m, list] of [['stairs', stone, outer], ['metal', metal, outer], ['metal_high', metal, outer], ['cloths', cloth, outer], ['metal_hall', metal, hall], ['pool', water, hall], ...Object.keys(told.doors).map((k) => [k, metal, outer])]) {
    const o = named.get(`${n}_0`); if (!o) continue;
    o.material = m; list.push(o); if (m === stone) lampsFor(o, none);
    if (told.doors[n]) { const pivot = new Group(); pivot.position.set(...told.doors[n].at); root.add(pivot); pivot.add(named.get(n)); doors[n] = { pivot, turn: told.doors[n].turn }; }
  }
  // ---- what is there many times
  const many = (mesh, list, material) => {
    const geometry = mesh.geometry.clone(), scale = new Matrix4().compose(mesh.parent.position, mesh.parent.quaternion, mesh.parent.scale), k = Math.hypot(list[0][0], list[0][4], list[0][8]), M = new Matrix4(), light = new Float32Array(4 * list.length), o = new InstancedMesh(geometry, material, list.length);
    list.forEach((q, i) => {
      const s = Math.hypot(q[0], q[4], q[8]) / k;                                                                // axes of Blender: x, y, z -> x, -z, y
      M.set(q[0] / k, q[2] / k, -q[1] / k, q[3], q[8] / k, q[10] / k, -q[9] / k, q[11], -q[4] / k, -q[6] / k, q[5] / k, -q[7], 0, 0, 0, 1);
      o.setMatrixAt(i, M.multiply(scale)); light.set([s, q[12], q[13], q[14]], 4 * i);
    });
    geometry.setAttribute('fallen', new InstancedBufferAttribute(light, 4)); mesh.parent.removeFromParent(); o.frustumCulled = false; root.add(o);
    return o;
  };
  const stones = [];
  for (const [n, list] of Object.entries(told.many)) if (n.startsWith('Boulder')) { const o = many(named.get(`${n}_0`), list, fallen); lampsFor(o, none); stones.push(o); outer.push(o); }
  const lampsOut = told.many.lamp_0.filter((q) => q[7] < 61), lampsIn = told.many.lamp_0.filter((q) => q[7] >= 61), lampMesh = named.get('lamp_0_0');
  { const twin = lampMesh.parent.clone(); root.add(twin); outer.push(many(lampMesh, lampsOut, metal)); hall.push(many(twin.children[0], lampsIn, metal)); }
  // the flames, and the light around them that the eye sees
  const flame = new ShaderMaterial({ uniforms: U, vertexShader: 'uniform mat4 uOwn; varying vec3 vN; void main() { vN = normalMatrix * normal; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec3 vN; void main() { gl_FragColor = vec4(vec3(1.0, 0.68, 0.38) * 150.0 * (0.55 + 0.45 * normalize(vN).z), 1.0); }' });
  const halo = new ShaderMaterial({ uniforms: { ...U, uTall: { value: 1000 } }, transparent: true, depthWrite: false, blending: AdditiveBlending, vertexShader: 'uniform float uTall; varying float vFar; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vFar = -p.z; p.xyz *= 1.0 - 0.45 / max(length(p.xyz), 1.0); gl_Position = projectionMatrix * p; gl_PointSize = clamp(projectionMatrix[1][1] * uTall * 1.5 / max(-p.z, 0.4), 2.0, 420.0); }',
    fragmentShader: 'varying float vFar; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; float g = (1.0 - r) * (1.0 - r); gl_FragColor = vec4(vec3(1.0, 0.62, 0.30) * (0.9 * g * g + 3.5 * exp(-r * 16.0)) * smoothstep(0.6, 3.0, vFar) * (1.0 - smoothstep(250.0, 700.0, vFar)), 1.0); }' });
  const globe = told.many.globe_0, ball = new SphereGeometry(1, 14, 10), lit = [globe.filter((q) => q[7] < 61), globe.filter((q) => q[7] >= 61)].map((list, i) => {
    const o = new InstancedMesh(ball, flame, list.length), M = new Matrix4(), p = new Float32Array(3 * list.length), r = 0.032;
    list.forEach((q, j) => { p.set([q[3], q[11], -q[7]], 3 * j); const s = r * Math.hypot(q[0], q[4], q[8]); o.setMatrixAt(j, M.makeScale(s, s, s).setPosition(q[3], q[11], -q[7])); });
    const g = new Points(new BufferGeometry().setAttribute('position', new BufferAttribute(p, 3)), halo); o.frustumCulled = g.frustumCulled = false; root.add(o, g); (i ? hall : outer).push(o, g);
    return g;
  });
  // the drops of the harp
  { const d = told.many.dew, o = new InstancedMesh(new SphereGeometry(1, 6, 5), new ShaderMaterial({ uniforms: U, vertexShader: 'varying vec3 vN; varying vec3 vE; void main() { vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.0); vN = normalize(mat3(modelViewMatrix) * normal); vE = normalize(-p.xyz); gl_Position = projectionMatrix * p; }', fragmentShader: 'varying vec3 vN; varying vec3 vE; void main() { vec3 n = normalize(vN); float e = 1.0 - max(dot(n, vE), 0.0); gl_FragColor = vec4(vec3(1.0, 0.86, 0.66) * (0.35 + 5.0 * e * e * e + 18.0 * smoothstep(0.93, 0.99, dot(n, normalize(vec3(0.2, 0.9, 0.35))))), 1.0); }' }), d.length), M = new Matrix4();
    d.forEach(([x, y, z, r], i) => o.setMatrixAt(i, M.makeScale(r, r, r).setPosition(x, y, z))); o.frustumCulled = false; root.add(o); hall.push(o); }
  // the sun of the wells in the dust
  const shafts = WELLS.map(([x, y, r]) => { const long = 62, g = new CylinderGeometry(r * 1.02, r * 1.02, long, 24, 1, false), o = new Mesh(g, new ShaderMaterial({ uniforms: { ...U, uWell: { value: new Vector4(x, y, r, 0.055) } }, vertexShader: PLAIN_POINTS, fragmentShader: SHAFT, side: BackSide, transparent: true, depthWrite: false, blending: AdditiveBlending }));
    o.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), WELL_SUN); o.position.set(x, 60, -y).addScaledVector(WELL_SUN, -long / 2 + 1); o.frustumCulled = false; o.renderOrder = 5; root.add(o); hall.push(o); return o; });
  for (const o of outer) o.frustumCulled &&= !doors[o.parent?.name];

  // ---- the rams of the door: a foot, and the pin on the leaf
  const ram = (m, a) => { const c = Math.cos(a), s = Math.sin(a), x = -0.9 + m * 5.55 + 2.5 * -m * c + 0.38 * m * s - (-0.9 + m * 5.9), y = 2.5 * s + 0.38 * c - 3.3; return [Math.atan2(y, x), Math.hypot(x, y)]; }, OPEN = { L: 74, R: 57 }, RAD = Math.PI / 180;
  const swing = (k) => { for (const [n, d] of Object.entries(doors)) { const r = /ram_(L|R)/.exec(n); if (r) { const m = r[1] === 'L' ? -1 : 1, [way, long] = ram(m, OPEN[r[1]] * RAD * k), full = ram(m, OPEN[r[1]] * RAD)[1]; d.pivot.rotation.y = way; d.pivot.scale.x = long / full; } else d.pivot.rotation.y = d.turn * RAD * k; } };

  const at = new Vector3(), look = { eye: new Vector3(), drawn: null };
  const it = {
    root, U, blocks, maps, hall, outer, open: 1, was: -1, doors, stones, shafts, told,
    /** sun: towards it, in the axes of the scene; sunE: what it brings, a Vector3; sky: what the sky sends to a face turned up, a Vector3, for `walk.lit` alone */
    light({ sun, sunE, sky }) {
      root.updateWorldMatrix(true, true); U.uOwn.value.copy(root.matrixWorld).invert(); turned.setFromMatrix4(U.uOwn.value); U.uTurn_.value.copy(turned).transpose();
      U.uSunAt.value.copy(sun).applyMatrix3(turned).normalize(); U.uSunLight.value.copy(sunE); if (sky) U.uSkyUp.value.copy(sky);
      swing(this.open);
      const rock = (parts, k) => blocks.filter((b) => parts.includes(b.part)).map((b) => b.sizes[Math.min(k, b.sizes.length - 1)]), solid = outer.filter((o) => !o.isPoints && o.material !== flame);
      const all = blocks.filter((b) => b.part !== 'hall').map((b) => b.sizes[0]);                // all of the same size: between two sizes, light would come through
      maps.near.draw(renderer, root, U.uSunAt.value, [...all, ...solid], 0.05);
      maps.far.draw(renderer, root, U.uSunAt.value, [...blocks.filter((b) => b.part !== 'hall').map((b) => b.sizes[b.sizes.length - 1]), ...solid], 0.2);
      maps.court.draw(renderer, root, COURT_SUN, [...all, ...solid], 0.06);
      maps.well.draw(renderer, root, WELL_SUN, [...rock(['hall'], 0), ...rock(['court', 'rest'], 1), ...hall.filter((o) => o.isMesh && o.material === metal && !o.isInstancedMesh)], 0.12);
      this.mirror();
    },
    /** What the water, the wet stone and the metal of the hall show: the hall itself, drawn once from its middle. */
    mirror() {
      const stage = new Scene(), back = root.parent, eye = new CubeCamera(0.3, 400, cube), hidden = hall.filter((o) => o.material === water || o.isPoints || shafts.includes(o));
      U.uRoom.value = new WebGLCubeRenderTarget(1).texture;
      const seen = blocks.map((b) => b.node.visible); this.sizes(new Vector3(-1, 7, -132), true); far.visible = false; for (const o of hidden) o.visible = false; for (const o of hall) if (!hidden.includes(o)) o.visible = true;
      stage.add(root); eye.position.copy(at.set(-1, 7, -132).applyMatrix4(root.matrixWorld)); eye.rotation.y = 0; stage.add(eye); eye.update(renderer, stage);
      U.uRoom.value = cube.texture; for (const o of hidden) o.visible = true; blocks.forEach((b, i) => { b.node.visible = seen[i]; });
      stage.remove(root); back?.add(root); look.drawn = null;
    },
    /** Which blocks, and with how many triangles. p: the eye, in the axes of the sietch. */
    sizes(p, always = false) {
      const away = Math.hypot(Math.max(Math.abs(p.x) - 200, 0), Math.max(p.y - 120, 0), Math.max(Math.abs(p.z) - 200, 0)), whole = !always && away > REACH.far, within = p.z < HALL.z[1] + 3, inside = always || within || (this.open > 0.01 && p.z < 78 && Math.abs(p.x + 1) < 75 && p.y < 70);
      far.visible = whole; look.whole = whole;
      for (const b of blocks) {
        const mine = b.part === 'hall' ? inside : !(within && p.y < 45) || b.part === 'court' || b.box.min.y > 38;                          // from the hall, one sees the court through the door, and the sky through the wells
        b.node.visible = !whole && mine; if (!b.node.visible) continue;
        const d = b.box.distanceToPoint(p); if (d > b.reach * (b.k ? 0.92 : 1.08)) b.k = 1; else if (d < b.reach * 0.92) b.k = 0;
        b.sizes.forEach((m, k) => { m.visible = k === Math.min(b.k, b.sizes.length - 1); });
      }
      for (const o of hall) o.visible = inside; for (const o of outer) o.visible = !whole || o.isPoints; for (const o of stones) o.visible = !whole && !within;
    },
    update(dt, camera, tall = 1000) {
      U.uTime_.value += dt; halo.uniforms.uTall.value = tall * 0.5;
      if (this.open !== this.was) { swing(this.open); this.was = this.open; }
      camera.getWorldPosition(look.eye); look.eye.applyMatrix4(U.uOwn.value); U.uEyeAt.value.copy(look.eye); this.sizes(look.eye);
      { const t = Math.min(1, Math.max(0, (look.eye.y - 75) / 50)); U.uCourtly.value = 1 - t * t * (3 - 2 * t); }                    // from above, the court is lit like everything else
    },
    /** Stops: how much more the eye opens than under the sky. */
    iris(position) {
      const p = at.copy(position).applyMatrix4(U.uOwn.value), ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
      const x = ease(110, 60, Math.abs(p.x)) * ease(110, 60, p.y), cleft = x * ease(185, 165, p.z), court = x * ease(60, 30, p.z), inner = ease(-52, -72, p.z) * x;
      return 1.2 * cleft * (1 - court) + 0.4 * court * (1 - inner) + 1.55 * inner;
    },
    sunMap: { glsl: `uniform mat4 uOwn; uniform mat3 uOwnTurn;\n${SHADE}\nfloat sietchSun(vec3 world, vec3 n) { vec3 p = (uOwn * vec4(world, 1.0)).xyz, m = uOwnTurn * n; float w = courtly(p) * uCourtly; return (w < 1.0 ? (1.0 - w) * sunOn(p, m) : 0.0) + (w > 0.0 ? w * courtOn(p, m) * COURT_.x * COURT_SUN_.y * 0.38 / 0.1547 : 0.0); }`, uniforms: Object.fromEntries(['uOwn', 'uOwnTurn', 'uSunCourt', 'uSunCourtAt', 'uCourtly', 'uSunNear', 'uSunFar', 'uSunWell', 'uSunNearAt', 'uSunFarAt', 'uSunWellAt', 'uSoft'].map((k) => [k, U[k]])) },
  };
  return it;
}

/** What lies in sietch_walk.bin: the floor, the walls, the light on whoever stands there, the sand around. All places are in the axes of the site. */
export async function loadWalk(url, sietch) {
  const [told, all] = await Promise.all([`${url}.json`, `${url}.bin`].map((u) => fetch(u).then((a) => { if (!a.ok) throw new Error(`${u}: ${a.status}`); return u.endsWith('json') ? a.json() : a.arrayBuffer(); })));
  return walkOf(told, all, sietch);
}
export function walkOf(told, all, sietch) {
  const KINDS = { float16: Uint16Array, int16: Int16Array, uint8: Uint8Array }, S = Object.fromEntries(Object.entries(told.sheets).map(([k, q]) => [k, { ...q, v: new KINDS[q.kind](all, q.at, q.rows * q.columns) }]));
  const [px, py] = told.place, c = Math.cos(told.turn), s = Math.sin(told.turn), half = DataUtils.fromHalfFloat, U = sietch.U;
  const own = (x, z) => { const a = x - px, b = -z - py; return [c * a + s * b, -s * a + c * b]; };                         // the axes of the sietch: x, y as in Blender
  const read = (q, x, y) => {
    const f = (x - q.from_[0]) / q.step, g = (y - q.from_[1]) / q.step; if (f < 0 || g < 0 || f > q.columns - 1.001 || g > q.rows - 1.001) return null;
    const j = Math.floor(f), i = Math.floor(g), u = f - j, v = g - i, at = (a, b) => half(q.v[a * q.columns + b]);
    return (at(i, j) * (1 - u) + at(i, j + 1) * u) * (1 - v) + (at(i + 1, j) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
  const inside = (q, x, y) => read(q, ...own(x, y)), SIX = [[1, 0, 0], [0, 0, -1], [0, 1, 0], [-1, 0, 0], [0, 0, 1], [0, -1, 0]], SENT = [1.42, 0.95, 0.60], six = new Float32Array(18), way = new Vector3();
  const sheet = (q) => Object.assign(new DataTexture(q.v, q.columns / 4, q.rows, RGBAFormat, UnsignedByteType), { minFilter: LinearFilter, magFilter: LinearFilter, needsUpdate: true });
  return {
    told, own,
    floor(x, z) { const y = inside(S.floor, x, z); return y === null ? null : y + told.level; },
    wall(x, z) {
      const [a, b] = own(x, z), d = read(S.wall, a, b); if (d === null) return 8;
      const pool = (Math.hypot((a - POOL[0]) / (POOL[2] + 0.6), (b - POOL[1]) / (POOL[3] + 0.6)) - 1) * 16;                      // the edge of the water
      return Math.min(d, pool, sietch.open < 0.7 ? Math.hypot(Math.max(Math.abs(a + 0.9) - 5.6, 0), b - 58) - 0.3 : 8);          // the great door, when it is shut
    },
    sand(x, z) { return read(S.sand, x, -z) ?? 0; },
    lit(position, dome, side) {
      const [x, y] = own(position.x, position.z), q = S.cell, f = (x - q.from_[0]) / q.step, g = (y - q.from_[1]) / q.step, i = Math.floor(g), j = Math.floor(f); let sum = 0, seen = 0; six.fill(0);
      const hall = y > 61, sun = hall ? WELL : [U.uSunLight.value.x, U.uSunLight.value.y, U.uSunLight.value.z], sky = U.uSkyUp.value, much = hall ? 1 : 2 - 1 * Math.min(1, Math.max(0, (y - 42) / 18));
      for (const [a, b] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
        if (i + a < 0 || j + b < 0 || i + a >= q.rows || j + b >= q.columns) continue;
        const n = q.v[(i + a) * q.columns + j + b], w = (1 - Math.abs(g - i - a)) * (1 - Math.abs(f - j - b)); if (n < 0 || w < 1e-4) continue;
        sum += w; seen += w * S.light.v[24 * n + 11] / 255 / (hall ? WELL_SUN.y : COURT_SUN.y * 1.55);
        for (let k = 0; k < 6; k++) { const o = 24 * n + 4 * k, v = S.light.v, back = (v[o + 1] / 255) ** 2 * much, lamp = (v[o + 2] / 255) ** 2 * 240; for (let m = 0; m < 3; m++) six[3 * k + m] += w * (v[o] / 255 * sky.getComponent(m) + back * SENT[m] * sun[m] + lamp * LAMPS[m]); }
      }
      if (sum < 1e-3) return null;
      // what comes from above and from below; what one side gets more than the other: a light that leans
      for (let m = 0; m < 3; m++) { const e = (k) => six[3 * k + m] / sum; let all = 0, a = e(0) - e(3), b = e(1) - e(4); for (const k of [0, 1, 3, 4]) all += e(k) / 4; dome.color['rgb'[m]] = (Math.max(0, all + (e(2) - e(5)) / 2)); dome.groundColor['rgb'[m]] = (Math.max(0, all - (e(2) - e(5)) / 2)); const g = Math.hypot(a, b) * 0.7; side.color['rgb'[m]] = (g); if (m === 0) way.set(a, 0.25 * Math.hypot(a, b) + 1e-3, -b).applyMatrix3(U.uTurn_.value).normalize(); }
      dome.intensity = side.intensity = 1; dome.position.set(0, 1, 0); side.position.copy(way); side.target.position.set(0, 0, 0); return Math.min(1, seen / sum);
    },
    uniforms: { uOwn: U.uOwn, uCourt_: { value: sheet(S.court) }, uAround_: { value: sheet(S.around) }, uSunLight_: U.uSunLight },
    glsl: `uniform sampler2D uCourt_, uAround_; uniform vec3 uSunLight_;
      vec4 sietchAround(vec3 world) {
        vec2 q = (uOwn * vec4(world, 1.0)).xz * vec2(1.0, -1.0), a = (q + vec2(0.0, 110.0)) / 2.5 / 89.0 + 0.5, b = q / 9.0 / 121.0 + 0.5;
        float k = smoothstep(0.42, 0.485, max(abs(a.x - 0.5), abs(a.y - 0.5))), f = smoothstep(0.40, 0.485, max(abs(b.x - 0.5), abs(b.y - 0.5)));
        vec4 v = k < 1.0 ? texture(uCourt_, a) : vec4(0.0); if (k > 0.0) v = mix(v, texture(uAround_, b), k); v = mix(v, vec4(1.0, 0.0, 0.0, 1.0), f);
        return vec4(v.x, uSunLight_ * vec3(1.42, 0.95, 0.60) * v.y * v.y * (3.2 - 2.2 * max(k, smoothstep(42.0, 60.0, q.y))) + vec3(1.0, 0.68, 0.38) * v.z * v.z * 240.0);
      }`,
  };
}
