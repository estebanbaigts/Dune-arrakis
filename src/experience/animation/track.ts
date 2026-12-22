/** A value keyed along the scroll: monotone cubic, so it never overshoots. */
export class Track {
  private readonly slopes: number[];

  constructor(private readonly keys: readonly (readonly [number, number])[]) {
    const n = keys.length;
    const d: number[] = [];
    for (let i = 0; i < n - 1; i++) d.push((keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]));
    this.slopes = keys.map((_, i) => {
      if (i === 0) return d[0];
      if (i === n - 1) return d[n - 2];
      const a = d[i - 1];
      const b = d[i];
      return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
    });
  }

  at(t: number): number {
    const k = this.keys;
    if (t <= k[0][0]) return k[0][1];
    if (t >= k[k.length - 1][0]) return k[k.length - 1][1];
    let i = 0;
    while (t > k[i + 1][0]) i++;
    const h = k[i + 1][0] - k[i][0];
    const u = (t - k[i][0]) / h;
    const u2 = u * u;
    const u3 = u2 * u;
    return (
      k[i][1] * (2 * u3 - 3 * u2 + 1) +
      this.slopes[i] * h * (u3 - 2 * u2 + u) +
      k[i + 1][1] * (3 * u2 - 2 * u3) +
      this.slopes[i + 1] * h * (u3 - u2)
    );
  }
}

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};
