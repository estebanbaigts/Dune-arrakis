// The search for the right definition, tried on imaginary machines.
//   npm run test:pace
// Node 22.18 or later reads the TypeScript source itself.
const { Pace } = await import(process.env.PACE ?? '../src/experience/core/Pace.ts');

let seed = 7;
const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

/**
 * `full`: ms of drawing at scale 1; `fixed`: ms whatever the scale; `held`: rhythm imposed by the system, ms;
 * `timed`: the browser tells how long the graphics card works; `rough`: seconds during which everything stutters;
 * `beat`: the screen's own, known beforehand; `other`: share of the card taken by another program;
 * `lazy`: the card slows down by itself until it works this share of the time (every recent one does, to save the battery);
 * `lies`: what the browser says of its work, times this.
 */
function live({ full, fixed = 2, held = 1000 / 60, start = 0.6, seconds = 40, strict = false, free = Infinity, hiccups = 0, timed = false, rough = 0, beat = 0, other = 0, lazy = 0, lies = 1 }) {
  const pace = new Pace(start);
  if (beat) pace.screen(beat);
  let t = 0;
  let n0 = 0;
  let changes = 0;
  let late = 0;
  let n = 0;
  let lowest = 1;
  let clock = 1;
  let stutter = 0;
  while (t < seconds * 1000) {
    const step = t > free * 1000 ? 1000 / 60 : held;
    let cost = fixed + full * (pace.scale * pace.share) ** 2 * (0.94 + 0.12 * random());
    if (lazy) {
      const work = cost;
      cost /= clock;
      clock += (Math.min(1, Math.max(0.25, work / (lazy * step))) - clock) * 0.15; // it follows the need, a few pictures later
    }
    const work = cost * lies;
    if (random() < hiccups) cost += 40;
    if (t < rough * 1000) cost += 30 * random();
    cost /= 1 - other;
    // a picture waits for the next beat; some browsers average instead
    let ms = strict ? Math.max(1, Math.ceil(cost / step)) * step : Math.max(step, cost);
    while (pace.early(ms)) ms += step;
    t += ms;
    if (pace.tick(ms, timed && n0++ % 4 === 0 ? work : null)) changes++;
    lowest = Math.min(lowest, pace.scale);
    if (t > 4000 && ms > Math.max(step, beat ? 1000 / 60 : 0) * 1.5) stutter++;
    if (t > (seconds - 10) * 1000) {
      n++;
      if (ms > Math.max(step, beat ? 1000 / 60 : 0) * 1.5) late++;
    }
  }
  return { scale: +pace.scale.toFixed(2), share: +pace.share.toFixed(2), changes, late: late / n, rhythm: Math.round(pace.rhythm), lowest: +lowest.toFixed(2), stutter };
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
check(r.changes < 20, `no endless back and forth ${show(r)}`);
r = live({ full: 900, fixed: 30, seconds: 12 });
check(r.scale < 0.45 && r.share < 0.6, `no graphics card (1 picture per second): gives up pixels within 12 s ${show(r)}`);
r = live({ full: 11, rough: 3, seconds: 40 });
check(r.scale > 0.95 && r.late < 0.05, `three rough seconds at the start: forgotten ${show(r)}`);
r = live({ full: 11, rough: 3, seconds: 30, timed: true });
check(r.scale > 0.9 && r.late < 0.05, `the same, with a card that tells its time ${show(r)}`);
r = live({ full: 24, strict: true, timed: true });
check(r.scale > 0.66 && r.scale < 0.79 && r.late < 0.03 && r.changes < 8, `card that tells its time: settles where it holds 60 ${show(r)}`);
r = live({ full: 9, timed: true, seconds: 6 });
check(r.scale === 1 && r.late < 0.03, `the same, fast: full definition within 6 s ${show(r)}`);
r = live({ full: 90, strict: true, timed: true });
check(r.scale <= 0.5 && r.share < 0.95 && r.late < 0.05, `the same, slow: coarsest, then a smaller screen ${show(r)}`);
r = live({ full: 8, held: 1000 / 30, strict: true, timed: true });
check(r.scale === 1, `the same, held at 30: full definition ${show(r)}`);
r = live({ full: 12, strict: true, timed: true, other: 0.35 });
check(r.late < 0.06 && r.scale > 0.6, `card shared with another program: leaves it some room ${show(r)}`);
r = live({ full: 9, held: 1000 / 120, beat: 1000 / 120, strict: true, timed: true });
check(r.scale === 1 && r.late < 0.02, `fast screen (120), known beforehand: a steady 60 at full definition ${show(r)}`);
r = live({ full: 9, timed: true, lazy: 0.75, strict: true, start: 0.7, seconds: 15 });
check(r.scale === 1 && r.late < 0.02, `card that slows down when it has little to do, and so always seems busy: full definition all the same ${show(r)}`);
r = live({ full: 9, timed: true, lazy: 0.92, strict: true, start: 0.7, seconds: 30 });
check(r.scale === 1 && r.late < 0.02, `the same, seeming even busier ${show(r)}`);
r = live({ full: 24, timed: true, lazy: 0.75, strict: true, seconds: 60 });
check(r.scale > 0.62 && r.scale < 0.78 && r.late < 0.03, `the same, really too small for the task: settles where it holds 60 ${show(r)}`);
r = live({ full: 9, timed: true, lies: 1.8, strict: true, start: 0.7 });
check(r.scale === 1 && r.late < 0.02, `browser that overstates the work: the pictures come on time, so it is not believed ${show(r)}`);
const quick = new Pace(1);
quick.screen(1000 / 120);
check(quick.early(8.3) && !quick.early(16.7), 'fast screen: one picture every two beats');
quick.screen(1000 / 60);
check(!quick.early(16.7) && !quick.early(8), 'ordinary screen: every beat');
const seen = new Pace(0.8);
for (let i = 0; i < 60; i++) seen.tick(1000 / 60);
seen.tick(45000);
for (let i = 0; i < 60; i++) seen.tick(1000 / 60);
check(seen.scale >= 0.8 && seen.rhythm < 17, `page hidden then shown again: nothing changes ${seen.scale.toFixed(2)}`);
process.exit(failures.length ? 1 : 0);
