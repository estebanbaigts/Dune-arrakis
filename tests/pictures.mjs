/** In the page: pictures read by each stage of each shader, counted by the driver itself (each stage linked again with an empty partner). */
export function pictures() {
  const gl = window.__ARRAKIS__.renderer.getContext();
  const kinds = new Set([gl.SAMPLER_2D, gl.SAMPLER_3D, gl.SAMPLER_CUBE, gl.SAMPLER_2D_SHADOW, gl.SAMPLER_2D_ARRAY, gl.SAMPLER_2D_ARRAY_SHADOW, gl.INT_SAMPLER_2D, gl.UNSIGNED_INT_SAMPLER_2D]);
  const link = (vertex, fragment) => {
    const p = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, text);
      gl.compileShader(s);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    let n = 0;
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const u = gl.getActiveUniform(p, i);
      if (kinds.has(u.type)) n += u.size;
    }
    gl.deleteProgram(p);
    return n;
  };
  let most = 0;
  const { programs } = window.__ARRAKIS__.renderer.info;
  for (const { program } of programs) {
    const [v, f] = [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER].map((type) => gl.getShaderSource(gl.getAttachedShaders(program).find((s) => gl.getShaderParameter(s, gl.SHADER_TYPE) === type)));
    // several of a kind may be given at once, several kinds on a line, or an array
    const given = [...f.replace(/;[ \t]*(?=(?:flat|centroid|varying|in)\s)/g, ';\n').matchAll(/^\s*((?:flat|centroid)\s+)?(?:varying|in)\s+((?:highp|mediump|lowp)\s+)?(\w+)\s+([^;]+);/gm)].flatMap((m) => m[4].split(',').map((one) => [m[0], m[1], m[2], m[3], ...one.trim().match(/^(\w+)\s*(\[[^\]]+\])?$/).slice(1)]))
      // the same one may be written in two pieces of which the driver only reads one
      .filter((m, i, all) => all.findIndex((n) => n[4] === m[4]) === i);
    const zero = (t) => ({ float: '0.0', int: '0', uint: '0u' })[t] ?? `${t}(0)`;
    const empty = `#version 300 es\nprecision highp float; precision highp int;\n${given.map((m) => `${m[1] ?? ''}out ${m[2] ?? ''}${m[3]} ${m[4]}${m[5] ?? ''};`).join('\n')}\nvoid main() { ${given.map((m) => (m[5] ? '' : `${m[4]} = ${zero(m[3])};`)).join(' ')} gl_Position = vec4(0.0); }`;
    most = Math.max(most, link(empty, f), link(v, '#version 300 es\nprecision highp float; out vec4 o; void main() { o = vec4(1.0); }'));
  }
  return { most, programs: programs.length };
}
