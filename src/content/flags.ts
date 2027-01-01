import { KINDS } from './weather';

/** Switches for tests and diagnosis, as ?stats&res=max or #stats-res=max. */
const text = `${location.search.slice(1)}&${location.hash.slice(1).replaceAll('-', '&')}`;
const params = new URLSearchParams(text);

export const flags = {
  /** show what this machine really does */
  stats: params.has('stats'),
  /** every pixel of the screen, whatever the cost */
  full: params.get('res') === 'max',
  wind: params.get('wind') !== '0',
  /** the language is known, and one goes straight in, without the film; the sound starts with the first touch */
  lang: (['fr', 'en'] as const).find((l) => l === params.get('lang')) ?? null,
  /** straight to the open desert */
  play: params.has('play'),
  /** the hour of the desert it starts at, alone or for a test: 0..24; the sun comes out at 5 and is gone at 20 */
  hour: params.has('hour') && Number.isFinite(+params.get('hour')!) ? +params.get('hour')! : null,
  /** the sun and the moon stay where they are: at the hour asked for, or in the light of the visit */
  halted: params.get('clock') === '0',
  /** the weather is that one, whatever the hour */
  weather: KINDS.find((k) => k === params.get('weather')) ?? null,
  /** the desert someone shares: the link they sent */
  salon: /^[a-z0-9]{6,16}$/.exec(params.get('salon') ?? '')?.[0] ?? null,
  /** the server of the shared deserts is the one of this machine */
  rooms: params.has('rooms'),
};
