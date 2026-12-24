/** Where the numbers come from: the same ones every time. */
const chance = (i: number, j: number) => {
  let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Smooth hills and hollows, 0..1, about one for each unit. */
export function hills(x: number, y: number) {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - i, y - j];
  const [a, b] = [u * u * (3 - 2 * u), v * v * (3 - 2 * v)];
  const low = chance(i, j) + (chance(i + 1, j) - chance(i, j)) * a;
  const high = chance(i, j + 1) + (chance(i + 1, j + 1) - chance(i, j + 1)) * a;
  return low + (high - low) * b;
}
