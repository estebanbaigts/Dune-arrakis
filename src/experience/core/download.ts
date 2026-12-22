/** Milliseconds before asking again: a dropped request comes back at once, a busy server needs a moment. */
const WAITS = [250, 900, 2200, 5000, 9000];
/** A connection that says nothing for this long is cut, and the file asked for again. */
const SILENCE = 15000;

/** Wait after the `i`th failure (0 for the first), never twice exactly the same. */
export const pause = (i: number) => new Promise<void>((go) => setTimeout(go, WAITS[Math.min(i, WAITS.length - 1)] * (0.8 + 0.4 * Math.random())));

/** Hands over the bytes of a file as they arrive. Fails on an error, a cut or a long silence. */
export async function download(url: string, onBytes: (bytes: Uint8Array<ArrayBuffer>) => void, { again = false, inflate = false } = {}) {
  const cut = new AbortController();
  let timer = 0;
  const listen = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => cut.abort(new Error('no answer')), SILENCE);
  };
  try {
    listen();
    const r = await fetch(url, { cache: again ? 'reload' : 'default', signal: cut.signal });
    if (!r.ok || !r.body) throw new Error(`error ${r.status}`);
    const reader = (inflate ? r.body.pipeThrough(new DecompressionStream('deflate')) : r.body).getReader();
    for (;;) {
      listen();
      const { done, value } = await reader.read();
      if (done) return;
      onBytes(value);
    }
  } finally {
    clearTimeout(timer);
  }
}
