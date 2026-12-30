import type { Fleet } from './Fleet';
import type { Haul, Hauled } from './Haul';
import type { Skimmed, Skimmer } from './Skimmer';

/** One of the ships as whoever leads it says it is. `which`: 0, the Enclume; 1 and 2, the rays. `turns`: how many times it was taken so far, by anybody; `held`: they have its helm in their hands. */
export type Led = { turns: number; held: boolean } & ({ which: 0; ship: Hauled } | { which: 1 | 2; ship: Skimmed });

/** Who else is there, as far as the ships care. */
export interface Others {
  /** one's own number, 0: alone */
  readonly self: number;
  /** their numbers */
  ids(): Iterable<number>;
  /** what they say of the ships they lead, as it is now */
  ships(id: number): readonly Led[] | null;
}
const ALONE: Others = { self: 0, ids: () => [], ships: () => null };
/** Nobody has ever moved it; one moves it oneself; otherwise the number of whoever does. */
const NOBODY = -1;
const ME = 0;

/**
 * The ships are the same for everyone, and the server knows nothing of them: whoever took one last leads it, moves it and says
 * where it is, even once they have got out of it, until somebody else takes it. Two who take it at once: the one who came first
 * into this desert has it. When whoever leads one goes away, the one of those left who came first looks after it.
 */
export class Convoy {
  others: Others = ALONE;
  private readonly turns = [0, 0, 0];
  private readonly by = [NOBODY, NOBODY, NOBODY];
  private readonly held = [false, false, false];
  /** somebody else has the helm one thought one had */
  onLost: (() => void) | null = null;

  constructor(private readonly fleet: Fleet) {}

  private at(which: number): Haul | Skimmer {
    return which ? this.fleet.skimmers[which - 1] : this.fleet.haul;
  }
  private which(ship: Haul | Skimmer) {
    return ship.kind === 'anvil' ? 0 : 1 + this.fleet.skimmers.indexOf(ship);
  }
  /** One has it in one's own hands. */
  private mine(which: number) {
    return this.fleet.at === this.at(which);
  }

  /** One takes it. */
  take(ship: Haul | Skimmer) {
    const i = this.which(ship);
    this.turns[i]++;
    this.by[i] = ME;
    this.held[i] = false;
  }

  /** Somebody else is at its helm. */
  taken(ship: Haul | Skimmer) {
    return this.held[this.which(ship)];
  }
  /** Who leads it: their number; 0: oneself; -1: nobody. */
  leader(ship: Haul | Skimmer) {
    return this.by[this.which(ship)];
  }
  /** Somebody else moves it: how it is now, null as long as one has not understood it. Not so: undefined. */
  told(ship: Haul | Skimmer) {
    const i = this.which(ship);
    return this.by[i] > 0 ? (this.others.ships(this.by[i])?.find((s) => s.which === i)?.ship ?? null) : undefined;
  }

  /** What one says of those one leads. */
  tell(): Led[] {
    const all: Led[] = [];
    this.by.forEach((by, i) => {
      if (by !== ME) return;
      const more = { turns: this.turns[i], held: this.mine(i) };
      if (i === 0) all.push({ which: 0, ...more, ship: this.fleet.haul.tell() });
      else all.push({ which: i as 1 | 2, ...more, ship: this.fleet.skimmers[i - 1].tell() });
    });
    return all;
  }

  /** What somebody else says of those they lead. */
  hear(id: number, led: readonly Led[]) {
    const { self } = this.others;
    for (const { which: i, turns, held } of led) {
      const by = this.by[i];
      if (by !== id) {
        // whoever has it in their hands only gives it to somebody who has it too
        if (by === ME && this.mine(i) && !held) {
          this.turns[i] = Math.max(this.turns[i], turns + 1);
          continue;
        }
        if (turns < this.turns[i] || (turns === this.turns[i] && by !== NOBODY && (by === ME ? self : by) < id)) continue;
        if (by === ME && this.mine(i)) this.onLost?.();
        this.by[i] = id;
      }
      this.turns[i] = Math.max(this.turns[i], turns);
      this.held[i] = held;
    }
    // what they no longer speak of is no longer in their hands
    this.by.forEach((by, i) => by === id && !led.some((l) => l.which === i) && (this.held[i] = false));
  }

  /** They went away. */
  gone(id: number) {
    const { self } = this.others;
    const first = [...this.others.ids()].every((other) => other === id || other > self);
    this.by.forEach((by, i) => {
      if (by !== id) return;
      this.held[i] = false;
      if (first) [this.by[i], this.turns[i]] = [ME, this.turns[i] + 1];
      else this.by[i] = NOBODY;
    });
  }

  /** One comes into a desert where others are already: the ships are where they say, or where they always were. */
  join() {
    this.by.forEach((_, i) => {
      if (this.mine(i)) return;
      [this.by[i], this.turns[i], this.held[i]] = [NOBODY, 0, false];
      this.fleet.berth(this.at(i));
    });
  }

  /** The line is cut: one goes on alone with all of them. */
  cut() {
    this.by.forEach((by, i) => {
      if (by > 0) this.by[i] = ME;
      this.held[i] = false;
    });
  }

  /** As if nobody had ever touched them. */
  rest() {
    this.by.fill(NOBODY);
    this.turns.fill(0);
    this.held.fill(false);
  }
}
