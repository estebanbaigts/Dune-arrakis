/** Seconds for the picture to go black, and to come back. */
const FALL = 0.4;
const RISE = 0.6;

/** The eyes shut for a moment, and open on something else: what must change at once changes out of sight. */
export class Curtain {
  /** 1 wide open .. 0 shut */
  private k = 1;
  private falling = false;
  private wait: (() => void)[] = [];

  /** What it lets through, 0..1. */
  get light() {
    return this.k * this.k * (3 - 2 * this.k);
  }

  get moving() {
    return this.falling || this.wait.length > 0;
  }

  /** Resolves in the dark; the picture comes back by itself. */
  fall() {
    this.falling = true;
    return new Promise<void>((done) => this.wait.push(done));
  }

  step(dt: number) {
    if (!this.falling) {
      this.k = Math.min(1, this.k + dt / RISE);
      return;
    }
    this.k = Math.max(0, this.k - dt / FALL);
    if (this.k === 0) this.open(0);
  }

  /** At once, whoever was waiting. */
  open(k = 1) {
    this.falling = false;
    this.k = k;
    for (const done of this.wait.splice(0)) done();
  }
}
