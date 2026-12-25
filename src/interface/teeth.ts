const vertex = `
attribute vec2 at;
varying vec2 vAt;
void main() {
  vAt = at;
  gl_Position = vec4(2.0 * at - 1.0, 0.0, 1.0);
}`;
/** `uHalf`: where the second half starts; `uSize`: of one half, in pixels. */
const fragment = `
precision highp float;
varying vec2 vAt;
uniform sampler2D uFilm;
uniform vec2 uHalf, uSize;
void main() {
  vec2 p = clamp(vAt, 0.75 / uSize, 1.0 - 0.75 / uSize) * (1.0 - uHalf);
  // colour above, or on the left; what hides the desert below, or on the right
  vec2 up = vec2(0.0, uHalf.y), aside = vec2(uHalf.x, 0.0);
  float hides = smoothstep(0.03, 0.97, texture2D(uFilm, p + aside).r);
  gl_FragColor = vec4(min(texture2D(uFilm, p + up).rgb, hides), hides);
}`;

/**
 * A film one sees through. No film has holes in every browser: each picture
 * of this one comes with a second, white where it hides what is behind, and
 * the two are put together here. False when it cannot be done.
 */
export function teeth(canvas: HTMLCanvasElement, film: HTMLVideoElement) {
  const [w, h] = [film.videoWidth, film.videoHeight];
  // the two halves lie one over the other, or side by side for a screen that stands
  const beside = w > h;
  const size = beside ? [w / 2, h] : [w, h / 2];
  [canvas.width, canvas.height] = size;
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, stencil: false });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(gl.getAttribLocation(program, 'at'), 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.uniform2f(gl.getUniformLocation(program, 'uHalf'), beside ? 0.5 : 0, beside ? 0 : 0.5);
  gl.uniform2f(gl.getUniformLocation(program, 'uSize'), size[0], size[1]);
  return {
    draw() {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, film);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    /** gives the graphics card back */
    rest: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),
  };
}
