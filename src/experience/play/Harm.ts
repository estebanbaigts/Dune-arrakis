/** Hits that bring a craft down; that are too much for someone on foot. */
const BEARS = { craft: 14, body: 3 } as const;
/**
 * It mends by itself, seconds: after so long without a hit, that long for all of it; once it was brought down, on the
 * sand, that long before it can leave. What someone took on foot is forgotten after so long.
 */
const MENDS = { waits: 8, all: 25, down: 15, body: 10 } as const;
/** Nothing hurts for so many seconds: once one wakes up, once the craft is mended. */
const SAFE = { wakes: 6, mended: 3 } as const;
/** To hit one's own so many times within so many seconds is no accident: the guns refuse to shoot, and everyone sees who did it, for so many seconds. */
const BETRAYS = { hits: 4, within: 20, blocked: 20, shame: 60 } as const;
/** Someone on foot who took too much, seconds: it gets dark, they wake up elsewhere; how fast it is light again. */
const FALLS = { dark: [0.04, 0.45], wakes: 2, light: 1.5 } as const;

/** What the bolts of the others do to one's craft and to oneself, and what it costs to shoot at one's own. */
export class Harm {
  /** 0..1: how much of the craft is broken */
  hurt = 0;
  /** it cannot fly; seconds on the sand before it can */
  down = false;
  left = 0;
  /** how many times one was brought down, and by whom the last time */
  falls = 0;
  by = 0;
  /** seconds for which nothing hurts */
  safe = 0;
  /** seconds for which everyone sees that one shot one's own */
  shame = 0;
  /** 0..1: how dark it is, for someone who fell; seconds since they did, null: they did not */
  dark = 0;
  out: number | null = null;
  /** 0..1: how hard the last hits shook one */
  jolt = 0;
  /** what one took on foot */
  private body = 0;
  private since = Infinity;
  private bruised = Infinity;
  private readonly betrayals: number[] = [];
  private clock = 0;
  /** the craft was brought down, or oneself on foot, by whom; one shot one's own once too often */
  onFall: ((by: number) => void) | null = null;
  onShame: (() => void) | null = null;

  /** Everything as new. */
  rest() {
    this.hurt = this.left = this.safe = this.shame = this.dark = this.jolt = this.body = 0;
    this.down = false;
    this.out = null;
    this.since = this.bruised = Infinity;
    this.betrayals.length = 0;
  }

  /** The craft is another one: one woke up beside it. */
  wake() {
    this.hurt = this.left = this.body = 0;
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

  private fell(by: number) {
    this.falls++;
    this.by = by;
    this.onFall?.(by);
  }

  /** Someone on foot falls: it gets dark. */
  fall() {
    this.out = 0;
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

  /** `grounded`: the craft is on the sand. True: whoever fell wakes up. */
  step(dt: number, grounded: boolean) {
    this.clock += dt;
    this.since += dt;
    this.bruised += dt;
    this.safe = Math.max(0, this.safe - dt);
    this.shame = Math.max(0, this.shame - dt);
    this.jolt *= Math.exp(-5 * dt);
    if (this.bruised > MENDS.body) this.body = 0;
    if (this.down) {
      if (grounded) this.left = Math.max(0, this.left - dt);
      this.hurt = Math.max(this.left / MENDS.down, 0.01);
      if (this.left === 0) {
        this.down = false;
        this.hurt = 0;
        this.safe = SAFE.mended;
      }
    } else if (this.since > MENDS.waits) this.hurt = Math.max(0, this.hurt - dt / MENDS.all);
    if (this.out === null) {
      this.dark = Math.max(0, this.dark - dt / FALLS.light);
      return false;
    }
    this.out += dt;
    const t = Math.min(Math.max((this.out - FALLS.dark[0]) / (FALLS.dark[1] - FALLS.dark[0]), 0), 1);
    this.dark = Math.max(this.dark, t * t * (3 - 2 * t));
    return this.out > FALLS.wakes;
  }
}
