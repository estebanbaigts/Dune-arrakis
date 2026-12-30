/**
 * The Rampart of the north in a Three.js scene: an example for whoever puts it in the game. It is not used by Blender, nor by any other file here.
 *
 *   const rampart = await loadRampart('rampart.glb', new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), renderer, { cliff, skin, strata, beds, air, phone });
 *   scene.add(rampart.root);                         // it stands where it belongs in the desert of ground.json, in the axes of the game
 *   rampart.light({ sun, sunE, sky });               // the light of the place, before the first picture and each time it changes: its shadows are drawn again
 *   rampart.update(camera);                          // every frame: the sizes that are drawn
 *   rampart.sunMap                                   // { glsl, uniforms }: `float rampartSun(vec3 world, vec3 normal)`, for the sand and for whoever stands there
 *   const walk = await loadWalk('rampart_walk', rampart);     // where the rock is
 *   walk.wall(x, z)                                  // whoever stands on the sand: metres to the nearest rock or fallen block (less than 0: inside)
 *   walk.top(x, z)                                   // the highest rock there (the sand where there is none), metres: one can land on the heights
 *   walk.solid(x, y, z)                              // whatever flies: metres to the nearest rock (less than 0: inside), 250 at most
 *
 * cliff: `cliff.webp` (a Texture): slopes of the great cracks and columns, and their height. skin: { map, tile, range }: the relief of `textures/rock/sandstone.webp`,
 * as for the Hollow. strata, beds: `rampart_strata.png`, `rampart_beds.png` (Textures). None of them is a colour for Three.js: leave their colorSpace alone.
 * air: { pars, uniforms, sky, through, sun }: the light of the desert, in GLSL: `sky`, the light that the sky sends to a face turned towards `n`; `through`, what is
 * left of `light` once it has gone from `world` to the eye; `sun`, the part of the sun that the dunes let through at `world`. Without it, a plain sky and clear air.
 * The same loader serves the Twin Walls: see ../gorges/gorges.js. What it needs to know of a place (sizes, distances, what the sun sees) can be given in `place`.
 * The colours that come out are light, not yet a picture: the tone curve is for whoever calls. Tried with three 0.188. More in docs/ETAT_3D.md, "Le Rempart du nord, pour le code".
 */
import { BufferAttribute, ClampToEdgeWrapping, DepthTexture, DoubleSide, Group, HalfFloatType, InstancedBufferAttribute, InstancedMesh, LessEqualCompare, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, NearestFilter, NoColorSpace, OrthographicCamera, PlaneGeometry, Quaternion, RepeatWrapping, Scene, ShaderMaterial, Sphere, UnsignedIntType, Vector2, Vector3, Vector4, WebGLRenderTarget } from 'three';

/** Metres from which a block is drawn with fewer triangles; from which the whole barrier is one piece. For a computer, for a phone. */
const REACH = { computer: { pass: 480, front: 800, wings: 1600, whole: 4600 }, phone: { pass: 130, front: 260, wings: 700, whole: 2600 } };
/** How far what is drawn from afar may be from the true rock, metres: pack_rampart.mjs (SIZES) */
const STRAY = { computer: { pass: 5, front: 4.2, wings: 21 }, phone: { pass: 14, front: 12, wings: 60 } };
/** The fallen blocks: how many times their size away they lose triangles, then are not drawn */
const STONES = { computer: [30, 420], phone: [16, 220] };
const uniformsOf = (o) => Object.fromEntries(Object.entries(o).map(([k, value]) => [k, { value }]));

// ====================================================================================================== pictures drawn once by the card
const FLAT = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const NOISE = /* glsl */ `
precision highp float; varying vec2 vUv;
float rnd(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float cells(vec2 uv, vec2 period, float seed) {
  vec2 q = uv * period, i = floor(q), f = q - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0), j = mod(i + 1.0, period) + seed;
  i = mod(i, period) + seed;
  return mix(mix(rnd(i), rnd(vec2(j.x, i.y)), u.x), mix(rnd(vec2(i.x, j.y)), rnd(j), u.x), u.y);
}
float field(float seed) { float a = 0.5, s = 0.0, t = 0.0, n = 8.0; for (int i = 0; i < 5; i++) { s += a * cells(vUv, vec2(n), seed + 61.0 * float(i)); t += a; a *= 0.5; n *= 2.0; } return s / t; }
void main() { gl_FragColor = vec4(field(0.0), field(1000.0), field(2000.0), field(3000.0)); }`;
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
function paint(renderer, fragmentShader, size, anisotropy, uniforms = {}) {
  const target = new WebGLRenderTarget(size, size, { type: HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping, anisotropy });
  const quad = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ uniforms, vertexShader: FLAT, fragmentShader, depthTest: false, depthWrite: false })), was = renderer.getRenderTarget();
  quad.frustumCulled = false;
  renderer.setRenderTarget(target); renderer.render(quad, new OrthographicCamera(-1, 1, 1, -1, 0, 1)); renderer.setRenderTarget(was);
  quad.geometry.dispose(); quad.material.dispose();
  return target.texture;
}

// ====================================================================================================== the sun
const SHADE = /* glsl */ `
precision highp sampler2DShadow;
uniform highp sampler2DShadow uSunNear, uSunFar; uniform mat4 uSunNearAt, uSunFarAt; uniform vec4 uSoft[2];      // the map per metre (2), least blur, distance kept from the surface
float shadeIn(highp sampler2DShadow map, mat4 seen, vec4 soft, vec3 p, vec3 n) {
  vec3 q = (seen * vec4(p + n * soft.w, 1.0)).xyz;
  if (any(lessThan(q, vec3(0.004, 0.004, 0.0))) || any(greaterThan(q, vec3(0.996, 0.996, 1.0)))) return -1.0;
  float turn = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), s = 0.0;
  for (int i = 0; i < 8; i++) { float a = 2.399963 * float(i) + turn, r = sqrt((float(i) + 0.5) / 8.0); s += texture(map, vec3(q.xy + soft.xy * soft.z * r * vec2(cos(a), sin(a)), q.z)); }
  return s / 8.0;
}
float rampartSun(vec3 world, vec3 n) { float s = shadeIn(uSunNear, uSunNearAt, uSoft[0], world, n); if (s < 0.0) s = shadeIn(uSunFar, uSunFarAt, uSoft[1], world, n); return s < 0.0 ? 1.0 : s; }`;
const DARK = new ShaderMaterial({ side: DoubleSide, vertexShader: 'void main() { vec4 p = vec4(position, 1.0);\n#ifdef USE_INSTANCING\n p = instanceMatrix * p;\n#endif\n gl_Position = projectionMatrix * modelViewMatrix * p; }', fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }', polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2 });
/** A picture of what the sun sees: how far each thing is. box: its eight corners, in the axes of the game. */
class SunMap {
  constructor(box, size) {
    Object.assign(this, { box, size, eye: new OrthographicCamera(), at: new Matrix4(), soft: new Vector4() });
    const depthTexture = new DepthTexture(size[0], size[1], UnsignedIntType);
    depthTexture.compareFunction = LessEqualCompare; depthTexture.minFilter = depthTexture.magFilter = LinearFilter;
    this.target = new WebGLRenderTarget(size[0], size[1], { depthTexture, minFilter: NearestFilter, magFilter: NearestFilter });
  }
  draw(renderer, sun, meshes) {
    const e = this.eye, c = new Vector3(), lo = new Vector3(1e9, 1e9, 1e9), hi = new Vector3(-1e9, -1e9, -1e9), stage = new Scene();
    e.up.set(0, sun.y > 0.95 ? 0 : 1, sun.y > 0.95 ? 1 : 0); e.position.set(0, 0, 0); e.lookAt(-sun.x, -sun.y, -sun.z); e.updateMatrix(); const back = e.matrix.clone().invert();
    for (const at of this.box) { c.set(...at).applyMatrix4(back); lo.min(c); hi.max(c); }
    Object.assign(e, { left: lo.x, right: hi.x, bottom: lo.y, top: hi.y, near: -hi.z - 6000, far: -lo.z + 5 });
    e.updateMatrixWorld(true); e.updateProjectionMatrix();
    for (const o of meshes) { const m = o.isInstancedMesh ? new InstancedMesh(o.geometry, DARK, o.count) : new Mesh(o.geometry, DARK); if (o.isInstancedMesh) m.instanceMatrix = o.instanceMatrix; m.frustumCulled = false; m.matrixAutoUpdate = false; m.matrix.copy(o.matrixWorld); stage.add(m); }
    const was = renderer.getRenderTarget(), auto = renderer.autoClear; renderer.autoClear = true;
    renderer.setRenderTarget(this.target); renderer.render(stage, e); renderer.setRenderTarget(was); renderer.autoClear = auto;
    this.at.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(e.projectionMatrix).multiply(e.matrixWorldInverse);
    const cell = Math.max((hi.x - lo.x) / this.size[0], (hi.y - lo.y) / this.size[1]);
    this.soft.set(1 / (hi.x - lo.x), 1 / (hi.y - lo.y), 1.6 * cell, 0.1 + 1.1 * cell);
  }
}

// ====================================================================================================== the stone
const PLAIN = { pars: 'uniform vec3 uPlainSky;', uniforms: { uPlainSky: { value: new Vector3(4.6, 5, 6) } }, sky: 'uPlainSky * (0.6 + 0.4 * n.y)', through: 'light', sun: '1.0' };
const POINTS = (told) => /* glsl */ `
${told.bent ? 'attribute float _bend;                // how far the beds are from level' : ''}
attribute vec4 _rock;                  // wave of the beds, share of the light that comes from the sky, from the sand, metres above the sand
#ifdef USE_INSTANCING
attribute vec4 fallen; attribute float foot;       // of a fallen block: its size, its height in the bedding, sky, sand; where the sand is
flat varying mat3 vAxes;
#endif
varying vec3 vStone, vN, vWorld_, vSeen; varying float vBed;
void main() {
#ifdef USE_INSTANCING
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vAxes = mat3(normalize(instanceMatrix[0].xyz), normalize(instanceMatrix[1].xyz), normalize(instanceMatrix[2].xyz)); vN = vAxes * normal;
  vStone = position * fallen.x; vBed = vStone.y + ${told.lean.toFixed(4)} * vStone.x + ${told.wave.toFixed(2)} * (_rock.x * 2.0 - 1.0) + fallen.y; vStone += fract(instanceMatrix[3].xyz * 0.137) * 60.0;
  vSeen = vec3(fallen.zw, w.y - foot);
#else
  vec4 w = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal); vStone = vec3(-w.x, w.y - ${told.level.toFixed(1)}, -w.z);                      // the rock was carved the other way round
  vBed = vStone.y + ${told.bent ? `${told.bent[0].toFixed(1)} + ${told.bent[1].toFixed(1)} * _bend` : `${told.lean.toFixed(4)} * vStone.x + ${told.wave.toFixed(2)} * (_rock.x * 2.0 - 1.0)`};
  vSeen = vec3(_rock.yz * 1.0119, _rock.w * 31.875 - 5.0);
#endif
  vWorld_ = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
}`;
const STONE = (air) => /* glsl */ `
precision highp float;
#define PI_ 3.14159265
${air.pars}
${SHADE}
uniform vec3 uSunAt, uSunLight, uDrawn;                       // uDrawn: how far this size of the rock may be from the one that throws the shadows, near, then far; share of its true faces in the shading
uniform sampler2D uFace, uCliff, uStrata, uBedsMap, uNoise_; uniform float uFaceTile, uFaceRange, uSharp; uniform vec2 uBeds;
varying vec3 vStone, vN, vWorld_, vSeen; varying float vBed;
#ifdef USE_INSTANCING
flat varying mat3 vAxes;
#endif
const float CLIFF = 44.0, ONE = 1.9, TWO = 0.8017;                       // metres of the great face; the skin of the stone, twice, at sizes that never fall together
float mr(float x, float a, float b, float c, float d) { return mix(c, d, clamp((x - a) / (b - a), 0.0, 1.0)); }
vec3 bounced(float open, vec3 rho) { vec3 a = 2.0404 * rho - 0.3324, b = -4.7951 * rho + 0.6417, c = 2.7552 * rho + 0.6903; return max(vec3(open), ((open * a + b) * open + c) * open); }
vec3 skyOn(vec3 n) { return ${air.sky}; }
vec3 toEye_(vec3 light, vec3 world) { return ${air.through}; }
float dunesSun(vec3 world) { return ${air.sun ?? '1.0'}; }
// one side of the stone: slopes, how open its relief is, height of the skin, height of the face
void side(vec2 q, vec2 dx, vec2 dy, vec2 shift, float depth, out vec2 slope, out vec3 told) {
  float k = 1.0 / uFaceTile;
  vec4 a = textureGrad(uFace, q * k / ONE + shift, dx * k / ONE, dy * k / ONE), b = textureGrad(uFace, q * k / TWO + shift * 2.37, dx * k / TWO, dy * k / TWO);
  vec3 c = textureGrad(uCliff, q / CLIFF, dx / CLIFF, dy / CLIFF).rgb;
  slope = depth * (0.6 / ONE * a.xy + 0.4 / TWO * b.xy) + (c.xy - 0.5019) * vec2(6.0, 6.0);
  told = vec3(mix(1.0, a.b * 0.5 + b.b * 0.5, min(depth, 1.0)), 0.6 * a.a + 0.4 * b.a, c.b);
}
void main() {
  vec3 face = normalize(cross(dFdx(vWorld_), dFdy(vWorld_))), n = normalize(normalize(vN) + uDrawn.z * face), flat_ = n;
#ifdef USE_INSTANCING
  vec3 local = n * vAxes;
#else
  vec3 local = vec3(-n.x, n.y, -n.z);
#endif
  vec3 share = pow(abs(local), vec3(5.0)); share = max(share / (share.x + share.y + share.z) - 0.04, 0.0); share /= share.x + share.y + share.z;

  // ---- its skin, laid along the beds, each with a piece of its own; its great face: columns, cracks, what has come off
  vec3 q = vec3(vStone.x, -vBed, vStone.z), dx = dFdx(q) * uSharp, dy = dFdy(q) * uSharp;
  float footprint = max(length(dx), length(dy)), at = (vBed - uBeds.x) / (uBeds.y - uBeds.x), lod = log2(max(footprint * 8.0, 1.0));
  vec3 skin = textureLod(uBedsMap, vec2(at, 0.5), 0.0).rgb;
  float depth = skin.b * 1.5; vec3 slope = vec3(0.0), told = vec3(0.0), t; vec2 s;
  if (share.z > 0.0) { side(q.xy, dx.xy, dy.xy, skin.rg, depth, s, t); slope.xy += share.z * s; told += share.z * t; }
  if (share.x > 0.0) { side(q.zy, dx.zy, dy.zy, skin.rg + 0.21, depth, s, t); slope.zy += share.x * s; told += share.x * t; }
  if (share.y > 0.0) { side(vec2(q.x, -q.z), vec2(dx.x, -dx.z), vec2(dy.x, -dy.z), skin.rg, depth, s, t); slope.xz += share.y * s; told += share.y * t; }

  // ---- sand on the ledges, dust at the foot
  float above = vSeen.z, edge = textureLod(uNoise_, (vStone.xz + vec2(0.0, vStone.y)) / 42.0, max(lod - 1.0, 0.0)).g;
  // sand lies on what is flat, not on what only leans on a flat point
  float ledge = smoothstep(0.55, 0.95, flat_.y) * smoothstep(0.35, 0.95, abs(face.y)) * 0.9, dust = (1.0 - smoothstep(0.0, DUST_, above)) * mix(0.10, 0.50, smoothstep(0.3, 0.7, edge));
#ifdef USE_INSTANCING
  dust *= 0.35; float sand = max(0.35 * ledge, 1.0 - smoothstep(-0.06, 0.08, above - 0.14 * edge + 0.1 * told.y)), sunk = smoothstep(-0.1, 0.9, above);
#else
  float sand = max(ledge, 1.0 - smoothstep(-2.1, -1.1, above - 5.0 * edge + 0.7 * told.y)), sunk = 1.0;
#endif
  slope *= 1.0 - 0.85 * sand;
#ifdef USE_INSTANCING
  slope = vAxes * slope;
#else
  slope = vec3(-slope.x, slope.y, -slope.z);
#endif
  n = normalize(n - slope + n * dot(slope, n));

  // ---- colour: the beds, the hollows, the cracks, the varnish that runs down
  vec3 beds = texture(uStrata, vec2(at, 0.5)).rgb, stone = beds * beds * mr(told.y, 0.25, 0.85, 0.62, 1.16) * mr(told.z, 0.05, 0.72, 0.52, 1.13);
  float along = share.z > share.x ? vStone.x : vStone.z, runs = textureLod(uNoise_, vec2(along / 277.0, vStone.y / 2000.0), lod * 0.5).r, place = textureLod(uNoise_, vec2(vStone.x + vStone.z, vStone.y) / 720.0, 0.0).b;
  stone = mix(stone, vec3(0.052, 0.030, 0.021), 0.42 * smoothstep(0.46, 0.64, runs) * smoothstep(0.44, 0.62, place) * smoothstep(0.35, 0.65, skin.g));
  vec3 rho = mix(mix(stone, vec3(0.53, 0.33, 0.175), dust), vec3(0.53, 0.33, 0.175), sand);

  // ---- light: the sky that is left, what the sand and the other walls send back, the sun
  float open = mix(told.x * mr(told.z, 0.0, 0.5, 0.85, 1.0), 1.0, sand), seen = mix(0.35, 1.0, sunk) * clamp(vSeen.x / max(0.5 + 0.5 * flat_.y, 0.2), 0.0, 1.0), lit = smoothstep(0.04, 0.34, vSeen.x + 0.4 * vSeen.y);
  float high = max(uSunAt.y, 0.0), nl = dot(n, uSunAt), up = dot(flat_, uSunAt), sun = 0.0;
  if (nl > 0.0 && up > -0.05) {
    vec3 off = flat_ * 0.5 + uSunAt; sun = shadeIn(uSunNear, uSunNearAt, uSoft[0], vWorld_ + off * uDrawn.x, flat_); if (sun < 0.0) sun = shadeIn(uSunFar, uSunFarAt, uSoft[1], vWorld_ + off * uDrawn.y, flat_);
    sun = (sun < 0.0 ? 1.0 : sun) * dunesSun(vWorld_);
    float rise = max(up, 0.0) / sqrt(max(1.0 - up * up, 1e-4)); sun *= mix(1.0 - exp(-1.3 * pow(rise / (0.42 * max(depth, 0.3)), 1.3)), 1.0, max(sand, 0.35));      // the relief shades itself
  }
  vec3 fromSand = vec3(0.45, 0.33, 0.20) * (0.62 * uSunLight * high * lit + 0.6 * skyOn(vec3(0.0, 1.0, 0.0)) * vSeen.x) * vSeen.y;
  vec3 fromWalls = vec3(0.24, 0.165, 0.10) * uSunLight * 0.11 * max(lit, 0.22) * max(1.0 - vSeen.x - vSeen.y, 0.0);
  float turned = clamp(1.0 + 1.2 * (n.y - flat_.y) + 0.5 * dot(n - flat_, uSunAt), 0.3, 1.8);                       // in the shade too, the relief is seen: light comes from above
  vec3 light = rho / PI_ * (turned * (skyOn(n) * mix(vec3(seen * open), bounced(seen * open, rho), 0.5) + (fromSand + fromWalls) * (0.4 + 0.6 * open)) + uSunLight * max(nl, 0.0) * sun);
  gl_FragColor = vec4(clamp(toEye_(light, vWorld_), 0.0, 6e4), 1.0);
}`;

export async function loadRampart(url, loader, renderer, { cliff, skin, strata, beds, air = PLAIN, phone = false, bedsFrom = [-420, 1120], place = {} }) {
  const { scene: root } = await loader.loadAsync(url); let told = null;
  root.traverse((o) => { if (o.userData.places) told = o.userData; });
  const size = phone ? 'phone' : 'computer', reach = (place.reach ?? REACH)[size], strays = (place.stray ?? STRAY)[size], coarse = place.coarse ?? 'wings', many = STONES[size];
  root.updateWorldMatrix(true, true);
  const anisotropy = Math.min(phone ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
  for (const [t, wrap, mips] of [[cliff, RepeatWrapping, true], [skin.map, RepeatWrapping, true], [strata, ClampToEdgeWrapping, false], [beds, ClampToEdgeWrapping, false]]) {
    Object.assign(t, { wrapS: wrap, wrapT: wrap, colorSpace: NoColorSpace, generateMipmaps: mips, minFilter: mips ? LinearMipmapLinearFilter : t === beds ? NearestFilter : LinearFilter, magFilter: t === beds ? NearestFilter : LinearFilter, anisotropy: mips ? anisotropy : 1, flipY: false, needsUpdate: true });
  }
  const level = told.level, box = (a, b) => Array.from({ length: 8 }, (_, i) => [i & 1 ? a[0] : b[0], level + (i & 2 ? a[1] : b[1]), i & 4 ? a[2] : b[2]]);
  const near = new SunMap(place.near ?? box([-970, -30, -660], [970, 740, 3075]), phone ? [2048, 1024] : [4096, 2048]), far = new SunMap(place.far ?? box([-9230, -30, -1540], [9230, 980, 4520]), phone ? [2048, place.far ? 1024 : 512] : [4096, place.far ? 2048 : 1024]);
  const U = {
    ...uniformsOf({
      uFace: paint(renderer, FACE, 1024, anisotropy, uniformsOf({ uHeight: skin.map, uTile: skin.tile, uRange: skin.range })), uFaceTile: skin.tile, uFaceRange: skin.range, uCliff: cliff, uStrata: strata, uBedsMap: beds,
      uNoise_: paint(renderer, NOISE, 512, 1), uBeds: new Vector2(...bedsFrom), uSharp: 0.8, uSunAt: new Vector3(0.48, 0.155, -0.86), uSunLight: new Vector3(60, 40, 22),
      uSunNear: near.target.depthTexture, uSunFar: far.target.depthTexture, uSunNearAt: near.at, uSunFarAt: far.at, uSoft: [near.soft, far.soft],
    }), ...air.uniforms,
  };
  // both sides: here and there the lightening has folded the surface, and one would see through the rock.
  // The same stone for every size of the rock; what is drawn from afar is a few metres away from what throws the shadows, and must not be in its own
  const made = new Map(), stone = (part, q) => { const k = part + q; if (!made.has(k)) made.set(k, new ShaderMaterial({ side: DoubleSide, uniforms: { ...U, uDrawn: { value: new Vector3(...(q ? [strays[part], strays[part] + 6, 0.7] : [0, 6, 0.2])) } }, defines: { DUST_: '14.0' }, vertexShader: POINTS(told), fragmentShader: STONE(air) })); return made.get(k); };
  const block = new ShaderMaterial({ side: DoubleSide, uniforms: { ...U, uDrawn: { value: new Vector3() } }, defines: { DUST_: '1.2' }, vertexShader: POINTS(told), fragmentShader: STONE(air) });

  // ---- its blocks, each in two sizes; the whole of it
  const blocks = [], stones = [], group = new Group(); let whole = null;
  root.traverse((o) => {
    if (!o.isMesh) return;
    const [, part, k, q] = /^(rock_[a-z]+|far|stone)_?(\d+)?_(\d)$/.exec(o.name) ?? [];
    if (part !== 'stone') o.material = stone(part === 'far' ? coarse : part.slice(5), part === 'far' ? 1 : +q);
    o.matrixAutoUpdate = false;
    if (part === 'far') whole = o;
    else if (part === 'stone') { (stones[+k] ??= [])[+q] = o; }
    else if (part) { const b = (blocks[+k] ??= { reach: reach[part.slice(5)], size: [], ball: null }); b.size[+q] = o; o.geometry.computeBoundingSphere(); if (!b.ball || q === '0') b.ball = o.geometry.boundingSphere.clone().applyMatrix4(o.matrixWorld); }
  });
  const kept = blocks.filter(Boolean);
  // ---- the blocks that have fallen: their points in metres, and a list of places for each size, filled again when one has moved
  const heaps = stones.map((sizes, k) => {
    const list = told.places[k], turn = new Quaternion(), at = new Vector3(), by = new Vector3();
    const each = list.map((p) => ({ x: p[0], y: p[1], z: p[2], size: p[3], matrix: new Matrix4().compose(at.set(p[0], p[1], p[2]), turn.set(p[4], p[5], p[6], p[7]), by.setScalar(p[3])), own: [p[3], p[8], p[9], p[10]], foot: p[1] - p[11] }));
    const meshes = sizes.map((o) => {
      const own = o.geometry.clone(), P = own.attributes.position, f = new Float32Array(3 * P.count), v = new Vector3();
      for (let i = 0; i < P.count; i++) v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld).toArray(f, 3 * i);
      own.setAttribute('position', new BufferAttribute(f, 3));
      own.setAttribute('fallen', new InstancedBufferAttribute(new Float32Array(4 * list.length), 4)); own.setAttribute('foot', new InstancedBufferAttribute(new Float32Array(list.length), 1));
      const m = new InstancedMesh(own, block, list.length); m.frustumCulled = false; m.count = 0; group.add(m);
      o.removeFromParent();
      return m;
    });
    return { each, meshes };
  });
  root.add(group);
  // ---- all those that are large enough to throw a shadow that is seen
  const casting = heaps.map(({ each, meshes }) => { const big = each.filter((e) => e.size > 0.45), m = new InstancedMesh(meshes.at(-1).geometry, block, big.length); big.forEach((e, i) => m.setMatrixAt(i, e.matrix)); m.updateMatrixWorld(); return m; });
  const last = new Vector3(1e9, 0, 0), ball = new Sphere(), extent = place.extent ?? [[-9216, 0, -1040], [9216, level + 800, 4500]];
  const away = (p) => Math.hypot(...[p.x, p.y, p.z].map((v, i) => Math.max(extent[0][i] - v, 0, v - extent[1][i])));

  return {
    root, told, U, triangles: 0,
    light({ sun, sunE, sky }) {
      U.uSunAt.value.copy(sun).normalize(); U.uSunLight.value.copy(sunE); if (sky && U.uPlainSky) U.uPlainSky.value.copy(sky);
      if (sun.y <= 0) return;
      // both are drawn with the finest rock: a coarser one would throw shadows on it that are not there, in the shape of its triangles
      const all = kept.map((b) => b.size[0]);
      near.draw(renderer, U.uSunAt.value, [...all, ...casting]); far.draw(renderer, U.uSunAt.value, all);
    },
    update(camera) {
      const p = camera.position, all = away(p) > reach.whole; let n = 0;
      if (whole) whole.visible = all;
      for (const b of kept) {
        const d = p.distanceTo(b.ball.center) - b.ball.radius, i = d > b.reach && b.size[1] ? 1 : 0;
        b.size.forEach((o, k) => { o.visible = !all && k === i; });
        if (!all) n += b.size[i].geometry.index.count / 3;
      }
      this.triangles = all ? whole.geometry.index.count / 3 : n;
      if (p.distanceTo(last) < 12) return;
      last.copy(p);
      for (const { each, meshes } of heaps) {
        const count = [0, 0];
        for (const e of each) {
          const d = Math.hypot(e.x - p.x, e.y - p.y, e.z - p.z), far_ = d / (2.4 * e.size); if (far_ > many[1]) continue;
          const i = far_ > many[0] && meshes[1] ? 1 : 0, m = meshes[i], j = count[i]++;
          m.setMatrixAt(j, e.matrix); m.geometry.attributes.fallen.array.set(e.own, 4 * j); m.geometry.attributes.foot.array[j] = e.foot;
        }
        meshes.forEach((m, i) => { m.count = count[i]; m.visible = count[i] > 0; m.instanceMatrix.needsUpdate = m.geometry.attributes.fallen.needsUpdate = m.geometry.attributes.foot.needsUpdate = true; });
      }
    },
    sunMap: { glsl: SHADE, uniforms: Object.fromEntries(['uSunNear', 'uSunFar', 'uSunNearAt', 'uSunFarAt', 'uSoft'].map((k) => [k, U[k]])) },
    /** The fallen blocks one walks around: [x, z, half their width]. */
    fallen: heaps.flatMap(({ each }, k) => each.filter((e) => e.size > 0.35).map((e) => [e.x, e.z, 0.8 * told.stones[k][0] * e.size])),
  };
}

const inflated = async (bytes) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
/** Whole numbers as ground.json writes them: how far each is from the plane through its neighbours, low bytes, then high bytes. */
export function unpacked(raw, columns, rows) {
  const n = columns * rows, v = new Uint16Array(n);
  for (let i = 0, k = 0; i < rows; i++) for (let j = 0; j < columns; j++, k++) {
    const z = raw[k] | (raw[k + n] << 8), d = (z >>> 1) ^ -(z & 1);
    v[k] = d + (i && j ? v[k - 1] + v[k - columns] - v[k - columns - 1] : i ? v[k - columns] : j ? v[k - 1] : 0);
  }
  return v;
}
/** What lies in rampart_walk.bin. All places are in the axes of the game. */
export async function loadWalk(url, rampart = null) {
  const [told, all] = await Promise.all([`${url}.json`, `${url}.bin`].map((u) => fetch(u).then((a) => { if (!a.ok) throw new Error(`${u}: ${a.status}`); return u.endsWith('json') ? a.json() : a.arrayBuffer(); })));
  const S = {};
  await Promise.all(Object.entries(told.sheets).map(async ([k, q]) => { const raw = await inflated(new Uint8Array(all, q.at, q.bytes)); S[k] = { ...q, v: q.kind === 'uint16' ? unpacked(raw, q.columns, q.rows) : raw }; }));
  // row 0 is the north of the game, column 0 its west
  const flat = (q, x, z, layer = 0) => {
    const f = (x - q.from_[0]) / q.step, g = (z - q.from_[1]) / q.step; if (f < 0 || g < 0 || f >= q.columns - 1 || g >= q.rows - 1) return null;
    const j = Math.floor(f), i = Math.floor(g), u = f - j, v = g - i, o = (layer * q.rows + i) * q.columns + j, a = q.v;
    return (((a[o] * (1 - u) + a[o + 1] * u) * (1 - v) + (a[o + q.columns] * (1 - u) + a[o + q.columns + 1] * u) * v) - q.zero) * q.metres;
  };
  const deep = (q, x, y, z) => {
    const h = (y - told.level - q.low) / q.step, k = Math.min(Math.max(Math.floor(h), 0), q.layers - 2), w = Math.min(Math.max(h - k, 0), 1), a = flat(q, x, z, k), b = a === null ? null : flat(q, x, z, k + 1);
    return a === null ? null : a * (1 - w) + b * w + Math.max(h - (q.layers - 1), 0) * q.step;
  };
  const cells = new Map(), key = (i, j) => i * 4096 + j;
  for (const s of rampart?.fallen ?? []) { const r = Math.ceil((s[2] + 8) / 32); const i = Math.floor(s[0] / 32), j = Math.floor(s[1] / 32); for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { const k = key(i + a, j + b); (cells.get(k) ?? cells.set(k, []).get(k)).push(s); } }
  return {
    told,
    wall(x, z) { let d = flat(S.wall_near, x, z) ?? flat(S.wall_far, x, z) ?? 60; for (const [a, b, r] of cells.get(key(Math.floor(x / 32), Math.floor(z / 32))) ?? []) d = Math.min(d, Math.hypot(x - a, z - b) - r); return d; },
    top(x, z) { const y = flat(S.top_near, x, z) ?? flat(S.top_far, x, z); return y === null ? null : y + told.level; },
    solid(x, y, z) { return deep(S.solid_near, x, y, z) ?? deep(S.solid_far, x, y, z) ?? 250; },
  };
}
