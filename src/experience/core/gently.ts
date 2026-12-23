/** Milliseconds of work at a time, then of rest: a picture lasts sixteen. */
const WORK = 3;
const REST = 6;

/** Leaves the page a moment: a picture may be waiting to be drawn. */
export const breathe = () => new Promise<void>((go) => setTimeout(go, REST));

/** A long piece of work done while the visit goes on, a little between two pictures: none of them is late. */
export async function gently<T>(work: Generator<void, T>) {
  for (;;) {
    const until = performance.now() + WORK;
    do {
      const step = work.next();
      if (step.done) return step.value;
    } while (performance.now() < until);
    await breathe();
  }
}
