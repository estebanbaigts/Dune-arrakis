/** Switches for tests and diagnosis, as ?stats&res=max or #stats-res=max. */
const text = `${location.search.slice(1)}&${location.hash.slice(1).replaceAll('-', '&')}`;
const params = new URLSearchParams(text);

export const flags = {
  /** show what this machine really does */
  stats: params.has('stats'),
  /** every pixel of the screen, whatever the cost */
  full: params.get('res') === 'max',
  wind: params.get('wind') !== '0',
  /** the language is known: no door to open; the sound starts with the first touch */
  lang: (['fr', 'en'] as const).find((l) => l === params.get('lang')) ?? null,
  /** straight to the open desert */
  play: params.has('play'),
};
