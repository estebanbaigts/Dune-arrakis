/** Hits that bring a craft down; that are too much for someone on foot. */
export const BEARS = { craft: 14, body: 3 } as const;
/**
 * It mends by itself, seconds: after so long without a hit, that long for all of it; brought down as it stood there with
 * nobody in it, that long before it can leave. What someone took on foot is forgotten after so long.
 */
const MENDS = { waits: 8, all: 25, down: 15, body: 10 } as const;
/** Nothing hurts for so many seconds: once one wakes up, once the craft is mended. */
const SAFE = { wakes: 6, mended: 3 } as const;
/** To hit one's own so many times within so many seconds is no accident: the guns refuse to shoot, and everyone sees who did it, for so many seconds. */
const BETRAYS = { hits: 4, within: 20, blocked: 20, shame: 60 } as const;
/**
 * Someone who dies, seconds since: it gets dark, they wake up elsewhere. On foot they fall first; aboard, the craft has hit
 * the sand, and burns; those who asked for less movement see neither. How fast it is light again.
 */
const DIES = { foot: { dark: [2.6, 3.5], wakes: 4.3 }, craft: { dark: [2.3, 3.2], wakes: 4 }, calm: { dark: [0.04, 0.45], wakes: 2 }, light: 1.5 } as const;

/** What the bolts of the others do to one's craft and to oneself, and what it costs to shoot at one's own. */
export class Harm {
  /** 0..1: how much of the craft is broken */
  hurt = 0;
  /** it cannot fly: it falls, and whoever is in it dies as it hits the sand; empty, seconds before it can */
  down = false;
  left = 0;
  /** how many times one was brought down, and by whom the last time */
  falls = 0;
  by = 0;
  /** seconds for which nothing hurts */
  safe = 0;
  /** seconds for which everyone sees that one shot one's own */
  shame = 0;
  /** 0..1: how dark it is, for someone who dies; seconds since they began to, null: they do not; how */
  dark = 0;
  out: number | null = null;
  fate: 'foot' | 'craft' = 'foot';
  /** they asked their machine to move less */
  calm = false;
  /** 0..1: how hard the last hits shook one */
  jolt = 0;
  /** 0..1: how much the ray one flies has taken */
  ship = 0;
  /** what one took on foot */
  private body = 0;
  private since = Infinity;
  private bruised = Infinity;
  private readonly betrayals: number[] = [];
  private clock = 0;
  /** the craft was brought down, or oneself on foot, by whom; one shot one's own once too often */
  onFall: ((by: number) => void) | null = null;
  onShame: (() => void) | null = null;
  /** the craft has hit the sand, and oneself with it */
  onCrash: (() => void) | null = null;

  /** Everything as new. */
  rest() {
    this.hurt = this.left = this.safe = this.shame = this.dark = this.jolt = this.body = this.ship = 0;
    this.down = false;
    this.out = null;
    this.since = this.bruised = Infinity;
    this.betrayals.length = 0;
  }

  /** The craft is another one: one woke up beside it. */
  wake() {
    this.hurt = this.left = this.body = this.ship = 0;
    this.down = false;
    this.out = null;
    this.safe = SAFE.wakes;
  }

  /** So many hits, on the craft, on oneself. True: it is too much for whoever is on foot. */
  hit(craft: number, body: number, by: number) {
    if (this.safe > 0 || this.out !== null) return false;
    this.jolt = 1;
    if (craft && !this.down) {
      this.since = 0;
      this.hurt = Math.min(1, this.hurt + craft / BEARS.craft);
      if (this.hurt > 0.999) {
        this.down = true;
        this.left = MENDS.down;
        this.fell(by);
      }
    }
    if (!body) return false;
    this.body += body;
    this.bruised = 0;
    if (this.body < BEARS.body) return false;
    this.body = 0;
    this.fell(by);
    return true;
  }

  /** The same, on the ray one flies. True: it comes down. */
  hole(hits: number, by: number) {
    if (this.safe > 0 || this.out !== null || this.ship === 1) return false;
    this.jolt = 1;
    this.bruised = 0;
    this.ship = Math.min(1, this.ship + hits / BEARS.craft);
    if (this.ship < 0.999) return false;
    this.ship = 1;
    this.fell(by);
    return true;
  }

  /** It has hit the sand, and oneself with it. */
  crash() {
    if (this.out !== null) return;
    [this.out, this.fate, this.jolt] = [0, 'craft', 1];
  }

  /** Hits oneself can still take, on foot. */
  get stands() {
    return this.out !== null ? 0 : BEARS.body - this.body;
  }

  private fell(by: number) {
    this.falls++;
    this.by = by;
    this.onFall?.(by);
  }

  /** Someone on foot falls. */
  fall() {
    [this.out, this.fate] = [0, 'foot'];
  }

  /** One has just hit one of one's own. True: once too often. */
  betray() {
    const { betrayals, clock } = this;
    betrayals.push(clock);
    while (clock - betrayals[0] > BETRAYS.within) betrayals.shift();
    if (betrayals.length < BETRAYS.hits) return false;
    betrayals.length = 0;
    this.shame = BETRAYS.shame;
    this.onShame?.();
    return true;
  }

  static readonly blocked = BETRAYS.blocked;

  /** `grounded`: the craft is on the sand; `aboard`: one is in it. True: whoever died wakes up. */
  step(dt: number, grounded: boolean, aboard = false) {
    this.clock += dt;
    this.since += dt;
    this.bruised += dt;
    this.safe = Math.max(0, this.safe - dt);
    this.shame = Math.max(0, this.shame - dt);
    this.jolt *= Math.exp(-5 * dt);
    if (this.bruised > MENDS.body) this.body = 0;
    if (this.ship < 1 && this.bruised > MENDS.waits) this.ship = Math.max(0, this.ship - dt / MENDS.all);
    if (this.down && aboard) {
      this.hurt = 1;
      if (grounded && this.out === null) {
        [this.out, this.fate, this.jolt] = [0, 'craft', 1];
        this.onCrash?.();
      }
    } else if (this.down) {
      if (grounded) this.left = Math.max(0, this.left - dt);
      this.hurt = Math.max(this.left / MENDS.down, 0.01);
      if (this.left === 0) {
        this.down = false;
        this.hurt = 0;
        this.safe = SAFE.mended;
      }
    } else if (this.since > MENDS.waits) this.hurt = Math.max(0, this.hurt - dt / MENDS.all);
    if (this.out === null) {
      this.dark = Math.max(0, this.dark - dt / DIES.light);
      return false;
    }
    this.out += dt;
    const { dark, wakes } = DIES[this.calm ? 'calm' : this.fate];
    const t = Math.min(Math.max((this.out - dark[0]) / (dark[1] - dark[0]), 0), 1);
    this.dark = Math.max(this.dark, t * t * (3 - 2 * t));
    return this.out > wakes;
  }
}
