// The search for the right definition, tried on imaginary machines.
//   npm run test:pace
// Node 22.18 or later reads the TypeScript source itself.
import { Pace } from '../src/experience/core/Pace.ts';

let seed = 7;
const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

/** `full`: ms of drawing at scale 1; `fixed`: ms whatever the scale; `held`: rhythm imposed by the system, ms. */
function live({ full, fixed = 2, held = 1000 / 60, start = 0.6, seconds = 40, strict = false, free = Infinity, hiccups = 0 }) {
  const pace = new Pace(start);
  let t = 0;
  let changes = 0;
  let late = 0;
  let n = 0;
  let lowest = 1;
  while (t < seconds * 1000) {
    const step = t > free * 1000 ? 1000 / 60 : held;
    let cost = fixed + full * (pace.scale * pace.share) ** 2 * (0.94 + 0.12 * random());
    if (random() < hiccups) cost += 40;
    // a picture waits for the next beat; some browsers average instead
    const ms = strict ? Math.max(1, Math.ceil(cost / step)) * step : Math.max(step, cost);
    t += ms;
    if (pace.tick(ms)) changes++;
    lowest = Math.min(lowest, pace.scale);
    if (t > (seconds - 10) * 1000) {
      n++;
      if (ms > step * 1.5) late++;
    }
  }
  return { scale: +pace.scale.toFixed(2), share: +pace.share.toFixed(2), changes, late: late / n, rhythm: Math.round(pace.rhythm), lowest: +lowest.toFixed(2) };
}

const show = (r) => JSON.stringify(r);
let r = live({ full: 8 });
check(r.scale === 1 && r.late < 0.02, `fast machine: climbs to full definition ${show(r)}`);
r = live({ full: 8, held: 1000 / 30 });
check(r.scale === 1, `fast machine held at 30 pictures per second: full definition all the same ${show(r)}`);
r = live({ full: 8, held: 1000 / 30, strict: true, free: 15 });
check(r.scale === 1 && r.rhythm < 18, `the same, freed after 15 s: goes back to 60 ${show(r)}`);
r = live({ full: 30, strict: true });
check(r.late < 0.05 && r.scale > 0.5 && r.scale < 0.75, `average phone: settles where it holds 60 ${show(r)}`);
r = live({ full: 30 });
check(r.late < 0.05 && r.scale > 0.5 && r.scale < 0.8, `average phone, uneven beat: settles too ${show(r)}`);
r = live({ full: 90, strict: true });
check(r.scale <= 0.5 && r.share < 1 && r.late < 0.05, `slow phone: coarsest, then a smaller screen ${show(r)}`);
r = live({ full: 45, held: 1000 / 30, strict: true });
check(r.scale > 0.55 && r.late < 0.05, `average phone held at 30: uses the time it has ${show(r)}`);
r = live({ full: 8, held: 1000 / 30, start: 0.5 });
check(r.scale === 1, `held at 30, starting low: full definition ${show(r)}`);
r = live({ full: 4, fixed: 26, strict: true });
check(r.scale === 1, `busy processor, idle graphics card: full definition ${show(r)}`);
r = live({ full: 12, held: 1000 / 120 });
check(r.scale === 1, `fast screen (120): full definition ${show(r)}`);
r = live({ full: 9, hiccups: 0.02 });
check(r.scale === 1 && r.lowest >= 0.6, `a few hiccups change nothing ${show(r)}`);
r = live({ full: 30, seconds: 120, strict: true });
check(r.changes < 14, `no endless back and forth ${show(r)}`);
r = live({ full: 900, fixed: 30, seconds: 12 });
check(r.scale < 0.45 && r.share < 0.6, `no graphics card (1 picture per second): gives up pixels within 12 s ${show(r)}`);
const seen = new Pace(0.8);
for (let i = 0; i < 60; i++) seen.tick(1000 / 60);
seen.tick(45000);
for (let i = 0; i < 60; i++) seen.tick(1000 / 60);
check(seen.scale >= 0.8 && seen.rhythm < 17, `page hidden then shown again: nothing changes ${seen.scale.toFixed(2)}`);
process.exit(failures.length ? 1 : 0);
