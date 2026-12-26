import { CAMPS, GOAL, type Camp } from '../../content/camps';

/** Nobody brings more than that in one round: whoever says so is not believed. */
const MOST = 1e5;
/** So many people can have brought something in one round; whoever comes after them is not counted. */
const PEOPLE = 24;
/** One's own number is one of so many, drawn by chance. */
const NUMBERS = 999_983;

type Both = [rock: number, machine: number];
const CLEAN = (x: number) => x >= 0 && x < MOST;

/**
 * What each side has brought home. Nobody keeps it: everyone says all they know,
 * person by person, and the highest number is right for each. Whoever comes later
 * learns it from the others, and what somebody brought stays when they leave.
 */
export class Tally {
  /** the side one is on */
  camp: Camp = 'rock';
  /** how many times one side has won so far, and which one did the last time */
  round = 0;
  last: Camp | null = null;
  /** who brought how much for each side, grams, since the last one won; by their own number, which outlives a lost line */
  private readonly brought = new Map<number, Both>();
  private me = 1 + Math.floor(Math.random() * NUMBERS);
  private met = false;
  onWin: ((camp: Camp) => void) | null = null;

  /** Grams each side has brought since the last one won. */
  get totals(): Both {
    const sum: Both = [0, 0];
    for (const [a, b] of this.brought.values()) {
      sum[0] += a;
      sum[1] += b;
    }
    return sum;
  }

  /** One brings so much of it for one's side; or somebody the game plays does, under that number. */
  bring(grams: number, camp = this.camp, who = this.me) {
    const i = CAMPS.indexOf(camp);
    const mine: Both = [...(this.brought.get(who) ?? ([0, 0] as Both))];
    mine[i] = Math.round(mine[i] + grams);
    this.brought.set(who, mine);
    if (this.totals[i] >= GOAL) this.win(this.round + 1, camp);
  }

  private win(round: number, camp: Camp, told = true) {
    this.round = round;
    this.last = camp;
    this.brought.clear();
    if (told) this.onWin?.(camp);
  }

  /** What the others must know; nothing as long as nobody brought anything. */
  get told(): number[] | undefined {
    if (!this.round && !this.brought.size) return undefined;
    return [this.round, this.last ? CAMPS.indexOf(this.last) : 0, ...[...this.brought].flatMap(([who, both]) => [who, ...both])];
  }

  hear([round, last, ...all]: readonly number[]) {
    const camp = CAMPS[last];
    if (!camp || !Number.isInteger(round) || !CLEAN(round) || round < this.round || all.length % 3) return;
    // whoever has just come is not told of what was over before
    if (round > this.round) this.win(round, camp, this.met || this.round > 0);
    // both sides won at the same moment: the rock has the odd rounds, the machine the even ones
    else if (round && camp !== this.last && camp === CAMPS[(round + 1) % 2]) {
      this.last = camp;
      this.onWin?.(camp);
    }
    this.met = true;
    for (let i = 0; i < all.length; i += 3) {
      const [who, a, b] = all.slice(i, i + 3);
      const known = this.brought.get(who);
      if (!CLEAN(a) || !CLEAN(b) || (!known && this.brought.size >= PEOPLE)) continue;
      this.brought.set(who, [Math.max(a, known?.[0] ?? 0), Math.max(b, known?.[1] ?? 0)]);
    }
    // together they have brought enough, though each of them thought there was some missing
    const totals = this.totals;
    const i = totals.findIndex((x) => x >= GOAL);
    if (i >= 0) this.win(this.round + 1, CAMPS[i]);
  }

  /** In another desert, with other people. */
  rest() {
    this.win(0, 'rock', false);
    this.last = null;
    this.met = false;
    this.me = 1 + Math.floor(Math.random() * NUMBERS);
  }
}
