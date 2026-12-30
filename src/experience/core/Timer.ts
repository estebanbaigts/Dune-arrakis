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
  private readonly asked: { query: WebGLQuery; whole: boolean; part: string; last: boolean }[] = [];
  private readonly free: WebGLQuery[] = [];
  private open: WebGLQuery | null = null;
  private n = 0;
  private part = '';
  private sum = 0;
  /** what each part of a picture costs, ms: only where one wants to know, as it is one more question for each */
  readonly parts: Record<string, number> = {};

  constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly detailed = false,
  ) {
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as Extension | null;
  }

  /** `part`: what it draws first. */
  begin(part = '') {
    if (!this.ext || this.n++ % EVERY || this.asked.length > (this.detailed ? 9 : 3)) return;
    this.ask(part);
  }

  /** From here on it draws something else. */
  mark(part: string) {
    if (!this.detailed || !this.open || part === this.part) return;
    this.close(true, false);
    this.ask(part);
  }

  private ask(part: string) {
    this.part = part;
    this.open = this.free.pop() ?? this.gl.createQuery();
    if (this.open) this.gl.beginQuery(this.ext!.TIME_ELAPSED_EXT, this.open);
  }

  private close(whole: boolean, last: boolean) {
    this.gl.endQuery(this.ext!.TIME_ELAPSED_EXT);
    this.asked.push({ query: this.open!, whole, part: this.part, last });
    this.open = null;
  }

  /** `whole`: the desert was drawn anew. A picture that only moved the flying sand says nothing of the others. */
  end(whole: boolean) {
    if (this.open) this.close(whole, true);
  }

  /** The latest answer, ms, if one has just come. */
  read(): number | null {
    const { gl, ext } = this;
    let ms: number | null = null;
    while (this.asked.length && gl.getQueryParameter(this.asked[0].query, gl.QUERY_RESULT_AVAILABLE)) {
      const { query, whole, part, last } = this.asked.shift()!;
      const time = (gl.getQueryParameter(query, gl.QUERY_RESULT) as number) / 1e6;
      this.free.push(query);
      if (gl.getParameter(ext!.GPU_DISJOINT_EXT)) continue;
      this.sum += time;
      if (this.detailed && part) this.parts[part] = (this.parts[part] ?? time) * 0.8 + 0.2 * time;
      if (!last) continue;
      if (whole && this.sum > 0) ms = this.sum;
      this.sum = 0;
    }
    return ms;
  }

  dispose() {
    for (const q of [...this.asked.map((a) => a.query), ...this.free]) this.gl.deleteQuery(q);
    this.asked.length = this.free.length = 0;
  }
}
