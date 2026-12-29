/** Kilometres: the ground, the end of the air, how high the eye is. */
const PLANET = { ground: 6360, top: 6440, eye: 0.6 } as const;
/** What a kilometre of air takes from red, green and blue at the ground, and up to how high there is some. */
const AIR = { takes: [0.0058, 0.0135, 0.0331], high: 8 } as const;
/** The dust: it takes more of the blue, and gives less of it back. */
const DUST = { takes: [0.05, 0.057, 0.068], gives: [0.98, 0.9, 0.74], high: 1.4, forward: 0.74 } as const;
/** High up, what turns the hour after sunset blue. */
const OZONE = { takes: [0.00065, 0.00188, 0.000085], at: 25, wide: 15 } as const;
/** Light that was thrown around more than once, for one thrown once. */
const AGAIN = 0.3;
const STEPS = { eye: 18, sun: 9 } as const;
const RAD = Math.PI / 180;

/** What the air takes between a point `r` from the heart of the planet and the sun, whose height there has the sine `up`; null: the planet is in between. */
function towardsSun(r: number, up: number, out: number[]): boolean {
  const b = r * up;
  const low = r * r - b * b;
  if (b < 0 && low < PLANET.ground ** 2) return false;
  const far = -b + Math.sqrt(PLANET.top ** 2 - low);
  let [air, dust, ozone] = [0, 0, 0];
  // from the lowest point of the way, where the air is thickest, to each of its ends
  const add = (from: number, to: number) => {
    for (let i = 0; i < STEPS.sun; i++) {
      const [a, c] = [from + (i / STEPS.sun) ** 2 * (to - from), from + ((i + 1) / STEPS.sun) ** 2 * (to - from)];
      const h = Math.sqrt(low + ((a + c) / 2) ** 2) - PLANET.ground;
      const d = Math.abs(c - a);
      air += Math.exp(-h / AIR.high) * d;
      dust += Math.exp(-h / DUST.high) * d;
      ozone += Math.max(1 - Math.abs(h - OZONE.at) / OZONE.wide, 0) * d;
    }
  };
  if (b < 0) {
    add(0, b);
    add(0, far + b);
  } else add(b, far + b);
  for (let k = 0; k < 3; k++) out[k] = AIR.takes[k] * air + DUST.takes[k] * dust + OZONE.takes[k] * ozone;
  return true;
}

/**
 * What a clear, dusty sky sends from there, for one of sun: `el` above the
 * horizon and `az` from the sun, degrees. Only good to say how one sky differs
 * from another: the skies themselves were measured in Blender.
 */
export function skyOf(sun: number, el: number, az: number, to: number[]): number[] {
  const [s, c] = [Math.sin(sun * RAD), Math.cos(sun * RAD)];
  const [y, flat] = [Math.sin(el * RAD), Math.cos(el * RAD)];
  const x = flat * Math.cos(az * RAD);
  const mu = x * c + y * s;
  const g = DUST.forward;
  const thin = (3 / (16 * Math.PI)) * (1 + mu * mu);
  const thick = (3 / (8 * Math.PI)) * (((1 - g * g) * (1 + mu * mu)) / ((2 + g * g) * (1 + g * g - 2 * g * mu) ** 1.5));
  const all = AGAIN / (4 * Math.PI);
  const r0 = PLANET.ground + PLANET.eye;
  const b = r0 * y;
  const far = -b + Math.sqrt(PLANET.top ** 2 - (r0 * r0 - b * b));
  const [lost, sunny] = [[0, 0, 0], [0, 0, 0]];
  to[0] = to[1] = to[2] = 0;
  for (let i = 0; i < STEPS.eye; i++) {
    const [from, end] = [(i / STEPS.eye) ** 2 * far, ((i + 1) / STEPS.eye) ** 2 * far];
    const [t, dt] = [(from + end) / 2, end - from];
    const r = Math.sqrt(r0 * r0 + t * t + 2 * b * t);
    const h = r - PLANET.ground;
    const [air, dust] = [Math.exp(-h / AIR.high), Math.exp(-h / DUST.high)];
    const ozone = Math.max(1 - Math.abs(h - OZONE.at) / OZONE.wide, 0);
    const lit = towardsSun(r, (r0 * s + t * mu) / r, sunny);
    for (let k = 0; k < 3; k++) {
      const [a, d] = [AIR.takes[k] * air, DUST.takes[k] * dust];
      const takes = (a + d + OZONE.takes[k] * ozone) * dt;
      if (lit) to[k] += (a * (thin + all) + d * DUST.gives[k] * (thick + all)) * dt * Math.exp(-lost[k] - 0.5 * takes - sunny[k]);
      lost[k] += takes;
    }
  }
  return to;
}
