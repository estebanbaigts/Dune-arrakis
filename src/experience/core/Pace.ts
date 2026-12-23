/** Coarsest picture ever asked of a machine, as a share of the finished one. */
export const COARSEST = 0.42;

const SMOOTH = 1000 / 60;
const WINDOW = 24;
/** No system holds a visible page under some fifteen pictures per second: slower than that, it is the machine. */
const HELD = 70;
/**
 * Share of the time between two pictures the graphics card works, where the browser tells: what is
 * aimed at, what is too much, and so little that there is no need for care.
 */
const WORK = { aim: 0.82, most: 0.97, little: 0.5 };
/** What is tried each time all goes well, on a side. */
const STEP = 1.12;
/** How long a definition that was too much stays forbidden, ms: longer and longer when it proves too much again. */
const PATIENCE = { first: 7000, last: 90000 };

/**
 * Finds how many pixels a machine can draw at sixty pictures per second, and
 * goes on looking: a file that arrives or another program that wakes up spoils
 * the picture for a moment, never for good.
 *
 * One thing decides: do the pictures come on time? As long as they do, a little
 * more is tried, and taken back at once if it was too much. Where the browser
 * tells how long the graphics card works, that only helps to go faster: up when
 * it is nearly idle, down to the right size at once when it is what is late. It
 * is never a reason to give pixels up: a card with little to do slows down by
 * itself to save the battery, and then seems busy all the time.
 *
 * A slow picture is not always the fault of the card either: a phone saving its
 * battery, or a page shown inside another one, is held at thirty pictures per
 * second whatever it draws. Fewer pixels would then spoil the picture for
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
  /** what the graphics card works for a picture, ms; 0 where nobody tells */
  load = 0;
  /** the screen's own beat, and how many of them between two pictures */
  private beat = SMOOTH;
  private every = 1;
  private ceiling = 1;
  private patience = PATIENCE.first;
  /** steps up in a row that proved right: the next ones come sooner and go further */
  private streak = 0;
  /** ms without trouble since the last change */
  private calm = 0;
  /** where to go back to if the last change, a step into what had been too much, proves too much again */
  private back: { scale: number; share: number } | null = null;
  private slow = 0;
  private wait = 0;
  /** pictures during which the verdict of the last trial holds */
  private known = 0;
  private window: number[] = [];
  private trial: { scale: number; ms: number; load: number } | null = null;
  /** times the graphics card has told how long it works since the last change */
  private told = 0;

  constructor(scale: number) {
    this.scale = scale;
  }

  /** The screen changes its picture every `ms`. A fast one gets one of ours every two or three beats: even steps, not hurried ones. */
  screen(ms: number) {
    if (!(ms > 3 && ms < 30)) return;
    this.beat = ms;
    this.every = Math.max(1, Math.floor(SMOOTH / ms + 0.1));
    this.rhythm = this.own;
  }

  private get own() {
    return this.beat * this.every;
  }

  /** Too soon after the previous picture? */
  early(elapsed: number) {
    return this.every > 1 && elapsed < (this.every - 0.5) * this.beat;
  }

  /** Something heavy is about to happen, that says nothing of the machine: the next pictures do not count. */
  hold(pictures = 40) {
    this.wait = Math.max(this.wait, pictures);
    this.window = [];
    this.slow = this.told = 0;
  }

  /**
   * Time since the previous picture, if it drew the desert, and how long the
   * graphics card worked on a recent one, if known. True when `scale` or `share` changed.
   */
  tick(elapsed: number, gpu: number | null = null): boolean {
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
    this.calm += ms;
    if (gpu !== null && !this.trial) {
      this.load += (gpu - this.load) * (this.load === 0 ? 1 : 0.3);
      this.told++;
    }

    const n = this.window.length;
    const total = this.window.reduce((x, y) => x + y, 0);
    if (n < (this.trial ? 16 : this.back ? 4 : 12) && (n < 3 || total < 500)) return false;
    // a few hiccups (a loading file, a notification, a page just shown again) do not count
    const kept = [...this.window].sort((x, y) => x - y).slice(0, Math.max(2, n - (n < 20 ? 1 : 2)));
    const now = kept.reduce((x, y) => x + y, 0) / kept.length;
    if (this.trial) return this.judge(now);
    if (now < this.rhythm * 0.8) this.rhythm = Math.max(this.own, SMOOTH); // held no longer
    if (now > this.rhythm * 1.12) this.slow += weight;
    else this.slow = Math.max(0, this.slow - 1);
    if (this.slow > (this.back ? 1 : this.busy > WORK.most ? 4 : 8)) return this.drop(now);
    if (this.slow > 0) return false;
    if (this.back && this.calm > 1500) {
      this.back = null;
      this.patience = PATIENCE.first;
      this.streak++;
    }
    return this.climb();
  }

  /** Share of the time the card works, where it is known. */
  private get busy() {
    return this.load / this.rhythm;
  }

  /** All is on time: is there room for more? */
  private climb(): boolean {
    const { scale, share, busy } = this;
    if (scale >= 1 && share >= 1) return false;
    if (this.load > 0 && this.told < 3) {
      if (this.calm > 4000) this.load = 0; // it speaks no longer
      return false; // it has not spoken yet about this size
    }
    const known = this.load > 0;
    const inside = share === 1 && scale < this.ceiling; // it was never too much there
    const safe = inside || this.streak > 0; // or it was, and the last try showed that it is no longer
    const idle = known && safe && busy < WORK.little;
    // too much a while ago, perhaps no longer; or the card says it would be, but it may only be taking its time
    const risky = known ? busy * STEP * STEP > WORK.most || !safe : !inside;
    const step = idle ? Math.min(1.35, Math.sqrt(WORK.aim / busy)) : !risky ? STEP : 1.06 + (known ? 0 : 0.03 * Math.min(this.streak, 4));
    if (this.calm < (idle ? 700 : !risky ? 2300 : this.streak ? 1500 : this.patience)) return false;
    if (share < 1) this.share = Math.min(1, share * step);
    else this.scale = Math.min(inside ? this.ceiling : 1, scale * step);
    this.ceiling = Math.max(this.ceiling, this.scale);
    this.expect(scale, share);
    this.changed();
    this.wait = 2;
    this.back = { scale, share };
    return true;
  }

  /** What the card should work from now on, when its pictures had this size until now. */
  private expect(scale: number, share: number) {
    const fixed = this.fixed;
    this.load = fixed + (this.load - fixed) * ((this.scale * this.share) / (scale * share)) ** 2;
  }

  /** The part of its work that does not depend on the size of the picture. */
  private get fixed() {
    return Math.min(0.18 * this.rhythm, 0.6 * this.load);
  }

  private drop(now: number): boolean {
    const { scale, share, load } = this;
    if (this.back) {
      // too much: back to what holds, and a longer wait before the next try
      Object.assign(this, this.back);
      this.ceiling = this.scale;
      this.streak = 0;
      this.patience = Math.min(PATIENCE.last, this.patience * 2.5);
      this.expect(scale, share);
      return this.changed();
    }
    const guilty = this.busy > WORK.most;
    if (this.known === 0 && !guilty) {
      this.trial = { scale, ms: now, load };
      this.scale *= 0.6;
      return this.changed();
    }
    this.ceiling = scale * 0.94;
    const k = guilty ? Math.min(Math.max(Math.sqrt((WORK.aim * this.rhythm - this.fixed) / (load - this.fixed)), 0.6), 0.92) : 0.84;
    if (scale > COARSEST * 1.001) this.scale = Math.max(COARSEST, scale * k);
    else if (share > 0.5) this.share = Math.max(0.5, share * Math.max(k, 0.8)); // even the coarsest is too much: a smaller screen
    else {
      this.slow = 0; // nothing more to give up
      return false;
    }
    this.expect(scale, share);
    this.streak = 0;
    return this.changed();
  }

  private judge(now: number): boolean {
    const { scale, ms, load } = this.trial!;
    this.trial = null;
    this.load = load;
    if (now >= HELD) {
      // desperately slow, whatever made it so: straight to the lightest
      this.known = 900;
      this.scale = COARSEST;
      this.ceiling = scale * 0.94;
      this.expect(scale, this.share);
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
    this.streak = 0;
    this.expect(scale, this.share);
    return this.changed();
  }

  private changed() {
    this.back = null;
    this.slow = this.calm = this.told = 0;
    this.window = [];
    this.wait = 4;
    return true;
  }
}
