/** Only one browser in two tells how long the graphics card works. */
interface Extension {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
}

/** Asked for one picture out of so many: the question itself is not free. */
const EVERY = 4;

/** How long the graphics card works on a picture, known a few pictures later. */
export class Timer {
  private readonly ext: Extension | null;
  private readonly asked: { query: WebGLQuery; whole: boolean }[] = [];
  private readonly free: WebGLQuery[] = [];
  private open: WebGLQuery | null = null;
  private n = 0;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as Extension | null;
  }

  begin() {
    const { gl, ext } = this;
    if (!ext || this.n++ % EVERY || this.asked.length > 3) return;
    this.open = this.free.pop() ?? gl.createQuery();
    if (this.open) gl.beginQuery(ext.TIME_ELAPSED_EXT, this.open);
  }

  /** `whole`: the desert was drawn anew. A picture that only moved the flying sand says nothing of the others. */
  end(whole: boolean) {
    if (!this.open) return;
    this.gl.endQuery(this.ext!.TIME_ELAPSED_EXT);
    this.asked.push({ query: this.open, whole });
    this.open = null;
  }

  /** The latest answer, ms, if one has just come. */
  read(): number | null {
    const { gl, ext } = this;
    let ms: number | null = null;
    while (this.asked.length && gl.getQueryParameter(this.asked[0].query, gl.QUERY_RESULT_AVAILABLE)) {
      const { query, whole } = this.asked.shift()!;
      const time = (gl.getQueryParameter(query, gl.QUERY_RESULT) as number) / 1e6;
      if (whole && time > 0 && !gl.getParameter(ext!.GPU_DISJOINT_EXT)) ms = time;
      this.free.push(query);
    }
    return ms;
  }

  dispose() {
    for (const q of [...this.asked.map((a) => a.query), ...this.free]) this.gl.deleteQuery(q);
    this.asked.length = this.free.length = 0;
  }
}
