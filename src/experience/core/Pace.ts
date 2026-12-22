/** Coarsest picture ever asked of a machine, as a share of the finished one. */
export const COARSEST = 0.42;

const SMOOTH = 1000 / 60;
const WINDOW = 24;
/** No system holds a visible page under some fifteen pictures per second: slower than that, it is the machine. */
const HELD = 70;

/**
 * Finds how many pixels a machine can draw at sixty pictures per second.
 *
 * A slow picture is not always the fault of the graphics card: a phone saving
 * its battery, or a page shown inside another one, is held at thirty pictures
 * per second whatever it draws. Fewer pixels would then spoil the picture for
 * nothing. So before giving anything up, a short trial with a third of the
 * pixels tells whether the pixels are what takes the time.
 */
export class Pace {
  /** share of the finished picture drawn each time, 0..1 on a side */
  scale: number;
  /** share of the screen's own definition, lowered on the slowest machines only */
  share = 1;
  /** time between two pictures, smoothed, ms */
  mean = SMOOTH;
  /** the rhythm this machine is held at, ms */
  rhythm = SMOOTH;
  private ceiling = 1;
  private slow = 0;
  private fast = 0;
  private wait = 0;
  /** pictures during which the verdict of the last trial holds */
  private known = 0;
  private window: number[] = [];
  private trial: { scale: number; ms: number } | null = null;

  constructor(scale: number) {
    this.scale = scale;
  }

  /** Time since the previous picture, if it drew the desert. True when `scale` or `share` changed. */
  tick(elapsed: number): boolean {
    const ms = Math.min(elapsed, 2000);
    this.mean += (ms - this.mean) * Math.min(1, 0.08 * Math.max(1, ms / 40));
    // counted in pictures, or in time on a machine so slow that pictures are rare
    const weight = Math.min(10, Math.max(1, ms / 40));
    if (this.known > 0) this.known--;
    if (this.wait > 0) {
      this.wait -= weight; // sizes have just changed: these pictures say nothing
      return false;
    }
    this.window.push(ms);
    if (this.window.length > WINDOW) this.window.shift();
    const n = this.window.length;
    const total = this.window.reduce((x, y) => x + y, 0);
    if (n < (this.trial ? 16 : 12) && (n < 3 || total < 500)) return false;
    // a few hiccups (a loading file, a notification, a page just shown again) do not count
    const kept = [...this.window].sort((x, y) => x - y).slice(0, Math.max(2, Math.floor(n * 0.86)));
    const now = kept.reduce((x, y) => x + y, 0) / kept.length;
    if (this.trial) return this.judge(now);
    if (now < this.rhythm * 0.8) this.rhythm = SMOOTH; // held no longer
    if (now > this.rhythm * 1.26) {
      this.slow += weight;
      this.fast = 0;
    } else {
      this.fast++;
      this.slow = Math.max(0, this.slow - 1);
    }
    if (this.slow > 8) return this.drop(now);
    if (this.fast > 140 && this.scale < this.ceiling) {
      this.scale = Math.min(this.ceiling, this.scale * 1.12);
      return this.changed();
    }
    return false;
  }

  private drop(now: number): boolean {
    if (this.known === 0) {
      this.trial = { scale: this.scale, ms: now };
      this.scale *= 0.6;
      return this.changed();
    }
    this.ceiling = this.scale * 0.94;
    if (this.scale > COARSEST * 1.001) this.scale = Math.max(COARSEST, this.scale * 0.84);
    else if (this.share > 0.5) this.share *= 0.82; // even the coarsest is too much: a smaller screen
    else {
      this.slow = 0; // nothing more to give up
      return false;
    }
    return this.changed();
  }

  private judge(now: number): boolean {
    const { scale, ms } = this.trial!;
    this.trial = null;
    if (now >= HELD) {
      // desperately slow, whatever made it so: straight to the lightest
      this.known = 900;
      this.scale = COARSEST;
      this.ceiling = scale * 0.94;
      return this.changed();
    }
    if (now > ms * 0.88) {
      // a third of the pixels and no gain: something else sets the rhythm
      this.rhythm = now;
      this.scale = scale;
      this.ceiling = 1;
      return this.changed();
    }
    // time = fixed + pixels x cost: aim straight at the right size
    this.known = 900;
    const cost = (ms - now) / (scale * scale * 0.64);
    const fixed = Math.max(0, ms - cost * scale * scale);
    const room = Math.max(this.rhythm * 0.96 - fixed, 0);
    this.scale = Math.max(COARSEST, Math.min(scale * 0.9, Math.max(scale * 0.6, Math.sqrt(room / cost))));
    this.ceiling = scale * 0.94;
    return this.changed();
  }

  private changed() {
    this.slow = this.fast = 0;
    this.window = [];
    this.wait = 4;
    return true;
  }
}
