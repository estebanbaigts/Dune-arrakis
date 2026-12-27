import type { Heights, Land } from './Land';

/** The desert seen from straight above, north up: a picture, and how far it goes from the middle of the desert, metres. */
export interface Sheet {
  picture: HTMLCanvasElement;
  half: number;
}

/** Points along the side of a picture. */
const POINTS = 1024;
/** Where the light comes from: the west, the height, the south; and how much steeper than they are the dunes are drawn. */
const SUN = [-0.62, 0.55, -0.56] as const;
const STEEP = 2.2;
/** The hollows, the slopes, the crests, and where the slopes stand between the lowest and the highest. */
const INKS = [[62, 38, 22], [150, 101, 62], [214, 170, 118]] as const;
const SLOPES = 0.35;
const CRESTS = 0.9;

const known = new WeakMap<Land, Sheet[]>();

/** The country, then the erg to lay over it, from the very heights one walks on. Drawn once, when they are first asked for. */
export function plan(land: Land): Sheet[] {
  let sheets = known.get(land);
  if (!sheets) {
    // the lowest and the highest of the erg: the same height has the same ink on both
    const { data, cell } = part(land.erg);
    let [low, high] = [Infinity, -Infinity];
    for (const v of data) {
      if (v < low) low = v;
      if (v > high) high = v;
    }
    const [from, step] = land.erg.scale;
    const inks = [from + low * step, from + high * step] as const;
    sheets = [draw(land.country, part(land.country), inks), draw(land.erg, { data, cell }, inks)];
    known.set(land, sheets);
  }
  return sheets;
}

const part = (heights: Heights) => {
  const level = Math.max(0, Math.round(Math.log2(heights.size / POINTS)));
  return { data: heights.levels[level], cell: heights.cell * 2 ** level };
};

function draw(heights: Heights, { data, cell }: { data: Uint16Array; cell: number }, [low, high]: readonly [number, number]): Sheet {
  const n = Math.round(heights.extent / cell);
  const [from, step] = heights.scale;
  const picture = Object.assign(document.createElement('canvas'), { width: n, height: n });
  const c = picture.getContext('2d')!;
  const image = c.createImageData(n, n);
  const lean = (STEEP * step) / (2 * cell);
  for (let i = 0; i < n; i++) {
    const [south, north] = [Math.max(i - 1, 0) * n, Math.min(i + 1, n - 1) * n];
    for (let j = 0; j < n; j++) {
      const k = i * n + j;
      const east = (data[k + (j < n - 1 ? 1 : 0)] - data[k - (j > 0 ? 1 : 0)]) * lean;
      const rise = (data[north + j] - data[south + j]) * lean;
      const lit = Math.max(0, (-east * SUN[0] + SUN[1] + rise * SUN[2]) / Math.hypot(east, 1, rise));
      const t = Math.min(Math.max((from + data[k] * step - low) / (high - low), 0), 1);
      const [a, b, s] = t < SLOPES ? [INKS[0], INKS[1], t / SLOPES] : [INKS[1], INKS[2], Math.min((t - SLOPES) / (CRESTS - SLOPES), 1)];
      // the first row of a relief is the south, the first of a picture the north
      const p = 4 * ((n - 1 - i) * n + j);
      for (let q = 0; q < 3; q++) image.data[p + q] = (a[q] + (b[q] - a[q]) * s) * (0.45 + 0.95 * lit);
      image.data[p + 3] = 255;
    }
  }
  c.putImageData(image, 0, 0);
  return { picture, half: heights.extent / 2 };
}
