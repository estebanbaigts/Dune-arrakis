import type { Camp } from './camps';
import { flags } from './flags';

/** People in one desert at most, half of them on each side (MOST, in server/src/index.js). */
export const MOST = 20;

/**
 * Where those who share a desert meet: the address of server/, once it is
 * online (wss://...). Empty: the site stays for one, and says nothing of it.
 */
const ONLINE = 'wss://dune-arrakis-rooms.desert-partage.workers.dev';

/** While working on it, the one that runs on this machine: `npm --prefix server run dev`. */
const here = ['localhost', '127.0.0.1'].includes(location.hostname);
export const ROOMS = here && flags.rooms ? 'ws://127.0.0.1:8787' : ONLINE;

/** Letters and figures nobody takes for one another. */
const LETTERS = 'abcdefghijkmnpqrstuvwxyz23456789';
const LONG = 10;

/** A desert nobody else can guess. */
export const invent = () => [...crypto.getRandomValues(new Uint8Array(LONG))].map((n) => LETTERS[n % LETTERS.length]).join('');

/** What one asks the server for: the desert of a link; or an open one, on that side if there is room, the one one was in if one was. */
export const byLink = (code: string) => `room/${code}`;
export const anyone = (camp: Camp, at: number) => `open?${new URLSearchParams({ camp, ...(at ? { at: String(at) } : {}) })}`;

/** How many people play in the open deserts now; null: nobody knows. */
export async function crowd(): Promise<number | null> {
  try {
    const { here } = await (await fetch(`${ROOMS.replace(/^ws/, 'http')}/open`, { signal: AbortSignal.timeout(5000) })).json();
    return Number.isInteger(here) && here >= 0 ? here : null;
  } catch {
    return null; // it is only not said
  }
}

/** What one sends to the others: it opens the same desert. */
export const linkTo = (code: string) => {
  const q = new URLSearchParams({ salon: code, ...(here && flags.rooms ? { rooms: '' } : {}) });
  return `${location.origin}${location.pathname}?${q}#play`;
};

const KEPT = 'arrakis-name';

export function name() {
  try {
    return localStorage.getItem(KEPT) ?? '';
  } catch {
    return '';
  }
}

export function keepName(name: string) {
  try {
    localStorage.setItem(KEPT, name);
  } catch {
    // not remembered: it will be asked again
  }
}
