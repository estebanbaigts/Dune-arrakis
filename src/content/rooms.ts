import { flags } from './flags';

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
