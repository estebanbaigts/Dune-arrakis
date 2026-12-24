/**
 * The picture as a camera sees it: sharp at one distance, blurred in front and behind, seven blades. For the spice (spice.js), whose grains are smaller than the depth of
 * what is sharp. An example for whoever puts it in the site: it is not used by Blender, nor by any other file here.
 *
 *   const lens = makeLens(renderer, spice.uniforms, { samples: 4 });
 *   lens.resize(width, height);                  // in points
 *   lens.draw(scene, camera, spice.air, spice.veil);   // what is already blurred by itself, drawn over the picture; the powder in the wind
 *   lens.target.texture                          // the picture, in light; its tone is still to be given
 *
 * spice.optics: opening of the lens and distance of what is sharp, in metres. Tried with three 0.188.
 */
import * as T from 'three';

const HEAD = 'precision highp float; precision highp sampler2D;\n', FLAT = `${HEAD}in vec3 position; out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
/** How far the light of a point spreads: radius in points of the full picture, negative when it is in front of what is sharp. */
const BLUR = `uniform vec3 uOptics; uniform vec2 uClip; uniform sampler2D uDepth;
float spread(vec2 v) { float z = textureLod(uDepth, v, 0.0).r, d = uClip.x * uClip.y / (uClip.y - z * (uClip.y - uClip.x)); return 0.5 * uOptics.x * (d - uOptics.y) / (d * uOptics.y) * uOptics.z; }`;

export function makeLens(renderer, shared, { samples = 4, rings = 5, share = 0.5 } = {}) {
  const flat = new T.Mesh(new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))), one = new T.Camera(), sheet = new T.Scene().add(flat); flat.frustumCulled = false;
  const target = (o = {}) => new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, format: T.RGBAFormat, depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter, ...o });
  const depth = new T.DepthTexture(4, 4, T.FloatType), sharp = target({ samples, depthBuffer: true, depthTexture: depth }), small = target(), near = [target(), target()], dust = target(), soft = [target(), target()], whole = target();
  const u = { ...shared, uDepth: { value: depth }, uFrom: { value: null }, uSoft: { value: null }, uNear: { value: null }, uVeil: { value: null }, uStep: { value: new T.Vector2() }, uSpread: { value: 1 } };
  shared.uDepth.value = depth;
  const raw = (fragmentShader) => new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: FLAT, fragmentShader: HEAD + fragmentShader, uniforms: u, depthTest: false, depthWrite: false });
  // half the size: four points together, the sharpest of them kept apart from the blurred ones; the powder stands before them
  const DUSTY = `uniform sampler2D uVeil; vec4 dusty(vec2 v) { vec2 e = 1.0 / vec2(textureSize(uVeil, 0)); return 0.25 * (textureLod(uVeil, v + e, 0.0) + textureLod(uVeil, v - e, 0.0) + textureLod(uVeil, v + vec2(e.x, -e.y), 0.0) + textureLod(uVeil, v + vec2(-e.x, e.y), 0.0)); }`;
  const less = raw(`in vec2 vUv; out vec4 o; uniform sampler2D uFrom; uniform vec2 uStep; ${BLUR} ${DUSTY}
    void main() { vec3 c = vec3(0.0); float w = 0.0, b = 1e9, k[4]; vec2 at[4]; for (int i = 0; i < 4; i++) { at[i] = vUv + (vec2(i & 1, i >> 1) - 0.5) * uStep; k[i] = spread(at[i]); if (abs(k[i]) < abs(b)) b = k[i]; }
      for (int i = 0; i < 4; i++) { vec3 q = textureLod(uFrom, at[i], 0.0).rgb; float g = 1.0 / (1.0 + 0.04 * max(q.r, q.g)) / (1.0 + abs(k[i] - b)); c += q * g; w += g; } vec4 d = dusty(vUv); o = vec4(c / w * d.a + d.rgb, clamp(b, -90.0, 90.0)); }`);
  // how far what stands in front spreads over its surroundings
  const reach = raw(`in vec2 vUv; out vec4 o; uniform sampler2D uFrom; uniform vec2 uStep; void main() { float n = 0.0; for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) n = max(n, -textureLod(uFrom, vUv + (vec2(i, j) - 1.5) * 2.0 * uStep, 0.0).a); o = vec4(n); }`);
  const around = raw(`in vec2 vUv; out vec4 o; uniform sampler2D uFrom; uniform vec2 uStep; void main() { float n = 0.0; for (int j = -2; j < 3; j++) for (int i = -2; i < 3; i++) n = max(n, textureLod(uFrom, vUv + vec2(i, j) * uStep, 0.0).r * (1.0 - 0.14 * length(vec2(i, j)))); o = vec4(n); }`);
  const dots = []; for (let r = 1; r <= rings; r++) for (let i = 0; i < 6 * r; i++) { const a = (i + 0.5 * (r % 2)) / (6 * r) * 2 * Math.PI, k = r / rings; dots.push([Math.cos(a) * k, Math.sin(a) * k]); }
  const gather = raw(`in vec2 vUv; out vec4 o; uniform sampler2D uFrom, uNear; uniform vec2 uStep; uniform float uSpread;
    const vec2 DOTS[${dots.length}] = vec2[${dots.length}](${dots.map((d) => `vec2(${d[0].toFixed(5)}, ${d[1].toFixed(5)})`).join(', ')});
    void main() {
      vec4 here = textureLod(uFrom, vUv, 0.0); float near_ = textureLod(uNear, vUv, 0.0).r, own = abs(here.a), R = max(own, near_); if (R < 0.7) { o = vec4(here.rgb, 0.0); return; }
      float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 1.0472; mat2 m = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * R; float gap = R / ${rings}.0;
      vec3 c = here.rgb, f = vec3(0.0); float w = 1.0, a = 0.0;
      for (int i = 0; i < ${dots.length}; i++) { vec2 d = m * DOTS[i]; float l = length(d); vec4 q = textureLod(uFrom, vUv + d * uStep, 0.0); float s = abs(q.a);
        float back = q.a > here.a ? min(s, own + 0.5) : s, k = clamp((back - l) / gap + 0.6, 0.0, 1.0); if (q.a < 0.0 && here.a >= 0.0) k = 0.0; c += q.rgb * k; w += k;                    // what is behind does not spread over what is in front
        if (q.a < -0.7) { float g = clamp((s - l) / gap + 0.6, 0.0, 1.0) * min(R * R / (s * s), 12.0); f += q.rgb * g; a += g; } }
      c /= w; float over = here.a < -0.7 ? smoothstep(2.6, 4.2, own) : clamp(a / ${(dots.length * 0.55).toFixed(1)}, 0.0, 1.0); if (a > 0.0 && here.a > -0.7) c = mix(c, f / a, over);
      o = vec4(c, over); }`);
  const even = raw(`in vec2 vUv; out vec4 o; uniform sampler2D uFrom, uNear; uniform vec2 uStep; ${BLUR} void main() { float R = max(abs(spread(vUv)), textureLod(uNear, vUv, 0.0).r); vec2 q = uStep * smoothstep(3.0, 9.0, R); vec4 s = vec4(0.0); for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) s += textureLod(uFrom, vUv + vec2(i, j) * q, 0.0) * float((2 - abs(i)) * (2 - abs(j))) / 16.0; o = s; }`);
  // close to what is sharp the blur is finer than half a picture: it is worked out on the whole one
  const both = raw(`in vec2 vUv; out vec4 o; uniform sampler2D uFrom, uSoft; uniform vec2 uStep; ${BLUR} ${DUSTY}
    void main() { vec4 s = textureLod(uSoft, vUv, 0.0); float R = abs(spread(vUv)), k = max(smoothstep(2.6, 4.2, R), smoothstep(0.02, 0.5, s.a)); vec3 c = textureLod(uFrom, vUv, 0.0).rgb;
      if (R > 0.45 && k < 1.0) { float w = 1.0, a = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); for (int i = 0; i < 12; i++) { float l = R * sqrt((float(i) + 0.5) / 12.0), b = a + float(i) * 2.399963; vec2 at = vUv + vec2(cos(b), sin(b)) * l * uStep; float g = clamp(abs(spread(at)) - l + 1.0, 0.0, 1.0); c += textureLod(uFrom, at, 0.0).rgb * g; w += g; } c /= w; }
      vec4 d = dusty(vUv); o = vec4(mix(c * d.a + d.rgb, s.rgb, k), 1.0); }`);
  const pass = (material, from, to, more) => { flat.material = material; u.uFrom.value = from.texture; u.uStep.value.set(1 / from.width, 1 / from.height); more?.(); renderer.setRenderTarget(to); renderer.render(sheet, one); };
  return {
    target: whole, sharp,
    resize(w, h) { sharp.setSize(w, h); whole.setSize(w, h); const a = Math.max(2, Math.round(w * share)), b = Math.max(2, Math.round(h * share)); for (const t of [small, ...soft]) t.setSize(a, b); for (const t of near) t.setSize(Math.ceil(a / 8), Math.ceil(b / 8)); dust.setSize(Math.ceil(w / 3), Math.ceil(h / 3)); shared.uSize.value.set(w, h); },
    draw(scene, camera, air, veil) {
      const was = [renderer.getRenderTarget(), renderer.autoClear]; renderer.autoClear = true;
      renderer.setRenderTarget(sharp); renderer.render(scene, camera);
      renderer.setRenderTarget(dust); if (veil) renderer.render(veil, camera); else { const c = renderer.getClearColor(new T.Color()), a = renderer.getClearAlpha(); renderer.setClearColor(0, 1); renderer.clear(); renderer.setClearColor(c, a); }
      u.uVeil.value = dust.texture; pass(less, sharp, small); pass(reach, small, near[0]); pass(around, near[0], near[1]);
      pass(gather, small, soft[0], () => { u.uNear.value = near[1].texture; u.uStep.value.set(1 / sharp.width, 1 / sharp.height); }); pass(even, soft[0], soft[1], () => { u.uNear.value = near[1].texture; });
      pass(both, sharp, whole, () => { u.uSoft.value = soft[1].texture; });
      if (air) { renderer.autoClear = false; renderer.render(air, camera); }
      renderer.setRenderTarget(was[0]); renderer.autoClear = was[1];
    },
    dispose() { for (const t of [sharp, small, dust, ...near, ...soft, whole]) t.dispose(); depth.dispose(); flat.geometry.dispose(); for (const m of [less, reach, around, gather, even, both]) m.dispose(); },
  };
}
