/** What each of four points counts for, that far between the two in the middle, 0..1: a cubic curve, as smooth as a dune. */
export function spline(t: number) {
  const [t2, t3] = [t * t, t * t * t];
  return [(1 - 3 * t + 3 * t2 - t3) / 6, (4 - 6 * t2 + 3 * t3) / 6, (1 + 3 * t + 3 * t2 - 3 * t3) / 6, t3 / 6];
}
