// Those the game plays in the open desert: they come, fly, land, gather, bring their spice home, fight one another, get away from
// what lives under the sand; the fierce ones attack whoever plays, in the air and on the sand, two at once at most, and can be shot down. With others:
// one machine leads them, everyone sees the same ones, the next one goes on when it falls silent, and they make room.
//   npm run build && npx vite preview --port 4173 &   and for `shared`   npm --prefix server run dev &
//   then   npm run test:pilots [http://127.0.0.1:4173/] [life|fight|ground|shared]
// Nothing is drawn and time goes by as fast as it can: it proves what happens, never how fast it is drawn.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { still } from './still.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://127.0.0.1:4173/';
const only = process.argv[3];
const out = join(dirname(fileURLToPath(import.meta.url)), 'output');
mkdirSync(out, { recursive: true });
const PATIENCE = 240000;
let failed = 0;
const errors = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });

/** In the open desert, everything there, nothing drawn, the hour and every clock in our hands. */
async function visit(room = '') {
  const context = await browser.newContext({ viewport: { width: 900, height: 620 } });
  await still(context, false);
  await context.addInitScript(() => {
    Element.prototype.requestPointerLock = undefined;
    localStorage.setItem('arrakis-look', '[0,0]'); // one of the Watchers
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 300)));
  await page.goto(`${url}?lang=fr&clock=0${room}#play`);
  const button = page.getByRole('button', { name: room ? 'Entrer ensemble' : 'Entrer', exact: true }).first();
  await button.waitFor({ timeout: PATIENCE });
  await page.waitForFunction(() => window.__ARRAKIS__?.journey, null, { timeout: PATIENCE });
  await page.evaluate(() => window.__ARRAKIS__.stop());
  await button.click();
  await page.waitForFunction(() => {
    const X = window.__ARRAKIS__;
    return X.site && X.harvester && X.pocket && X.journey.hunt && X.journey.gather.soil;
  }, null, { timeout: PATIENCE });
  await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const J = X.journey;
    X.stop();
    J.hurry();
    J.tremor.most = 0.3; // what lives under the sand stays there, unless one asks for it
    window.HOUR = 480 * Math.floor(1.8e9 / 480) + 20; // a pocket has just burst open
    X.hour = () => window.HOUR;
    const { company } = X;
    const from = window.HOUR;
    company.clock = () => window.HOUR - from + 1000;
    if (!X.site.on) X.site.set(true, X.renderer, X.desert.shades);
    window.crew = company.crew;
    // the same chances each time, so that what is found once is found again
    window.chance = (seed) => {
      let a = seed;
      Math.random = () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    };
    window.chance(7919);
    // what lives under the sand, once it is asked for: only they know of it
    window.worm = null;
    const told = Object.create(J, { hunt: { get: () => window.worm ?? J.hunt } });
    window.J = J;
    /** so many seconds; `flies`: what one asks of one's own craft, if anything */
    window.pass = (seconds, look, wish = null, dt = 1 / 30) => {
      for (let t = 0; t < seconds - 1e-6; t += dt) {
        window.HOUR += dt;
        X.pocket.step(window.HOUR);
        X.harvester.step(window.HOUR, J.eye);
        if (wish) J.step(dt, { side: 0, ahead: 0, rise: 0, turn: 0, tilt: 0, zoom: 0, point: null, ...wish(t) }, 1.5);
        company.step(dt);
        crew.step(dt, window.worm ? told : J, X.harvester, false);
        J.guns.advance(dt);
        look?.(t, dt);
      }
    };
    window.pass(0.2, null, () => ({}));
  });
  return page;
}

async function life() {
  const page = await visit();
  const told = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const { land } = X.desert;
    const seen = {};
    let [room, roomOf, under, walls, close] = [99, '', 99, 99, 999];
    let [lands, steps, longest, letters] = [0, 0, 0, 0];
    const was = new Map();
    const stuck = new Map();
    const begun = performance.now();
    window.pass(8 * 60, (t, dt) => {
      const all = [...crew.minds.values()];
      for (const f of all) {
        steps++;
        const s = (seen[f.told.name] ??= { errands: {}, knelt: 0, given: 0, shots: 0, falls: 0, fast: 0, high: 0 });
        s.errands[f.errand] = (s.errands[f.errand] ?? 0) + dt;
        s.shots = f.shots;
        s.falls = f.harm.falls;
        s.duels = f.arm.shots;
        s.hurt = Math.max(s.hurt ?? 0, f.harm.hurt);
        s.fast = Math.max(s.fast, 3.6 * f.flight.speed);
        s.high = Math.max(s.high, f.flight.height);
        const p = f.flight.position;
        const solid = J.solids.distance(p);
        if (solid < room && !f.harm.down) [room, roomOf] = [solid, `${f.told.name} ${f.errand}`];
        // whoever is shot down does hit the sand
        const over = p.y - land.height(p.x, p.z);
        if (over < under && !f.harm.down) [under, window.underOf] = [over, `${f.told.name} ${f.errand}`];
        if (f.outside) walls = Math.min(walls, J.solids.stone(f.walker.position.clone().setY(f.walker.position.y + 1)));
        const before = was.get(f.id);
        if (f.flight.grounded && before && !before.grounded) lands++;
        if (f.mode === 'kneeling' && before?.mode !== 'kneeling') s.knelt++;
        if (f.errand === 'returns' && before?.errand === 'gives') s.given++;
        was.set(f.id, { grounded: f.flight.grounded, mode: f.mode, errand: f.errand });
        const key = `${f.errand}`;
        const k = stuck.get(f.id);
        if (!k || k.key !== key) stuck.set(f.id, { key, since: t });
        else if (t - k.since > longest) [longest, window.longestOf] = [t - k.since, `${f.told.name} ${f.errand}`];
        for (const g of all) if (g !== f && !f.flight.grounded && !g.flight.grounded) close = Math.min(close, p.distanceTo(g.flight.position));
      }
      letters = Math.max(letters, JSON.stringify(crew.words).length);
    });
    return { seen, underOf: window.underOf, room, roomOf, under, walls, close, lands, longest, longestOf: window.longestOf, letters, ms: (performance.now() - begun) / (8 * 60 * 30), scores: J.tally.totals, round: J.tally.round, many: crew.all.size };
  });
  for (const [name, s] of Object.entries(told.seen)) {
    console.log(`     ${name}: ${Object.entries(s.errands).map(([e, t]) => `${e} ${t.toFixed(0)} s`).join(', ')}; knelt ${s.knelt}, gave ${s.given}, ${s.shots} shots, ${s.duels} on foot, fell ${s.falls}, ${s.fast.toFixed(0)} km/h, ${s.high.toFixed(0)} m`);
  }
  const all = Object.values(told.seen);
  check(all.length === 15 && told.many === 15, `fifteen of them come (${all.length})`);
  const calm = ['Sohane', 'Maugre', 'Yvoise', 'Vastrel', 'Aubrane', 'Cazimir', 'Nerisse'].map((n) => told.seen[n]);
  check(calm.every((s) => s.knelt > 0), 'each of the calm ones has gathered spice');
  check(calm.every((s) => !s.errands.roams && !s.errands.lands && (s.errands.fights ?? 0) < 90), 'and looks for nobody');
  check(calm.filter((s) => s.given > 0).length >= 5, `most have brought some home (${calm.filter((s) => s.given > 0).length})`);
  const [rock, machine] = told.scores;
  check(told.round === 0 && rock > 20 && machine > 20 && rock + machine < 900, `eight minutes of theirs: ${rock} g and ${machine} g, far from winning by themselves`);
  check(told.lands >= 12, `they landed ${told.lands} times`);
  check(told.under > 2 && told.room > 2.5, `never in the sand nor in a stone (${told.under.toFixed(1)} m, ${told.underOf}, ${told.room.toFixed(1)} m, ${told.roomOf})`);
  check(told.walls > 0.6, `nor in a wall, on foot (${told.walls.toFixed(2)} m)`);
  check(told.close > 6, `nor into one another (${told.close.toFixed(0)} m)`);
  check(told.longest < 320, `none of them is stuck (${told.longest.toFixed(0)} s: ${told.longestOf})`);
  check(all.some((s) => s.shots > 20), 'they fight one another');
  check(all.some((s) => s.duels > 2), 'on foot too');
  // how many fall is up to chance: from none to five in eight minutes
  check(Math.max(...all.map((s) => s.hurt)) > 0.4, `their bolts do harm to one another (${(100 * Math.max(...all.map((s) => s.hurt))).toFixed(0)} % at worst, ${all.reduce((n, s) => n + s.falls, 0)} fell)`);
  check(told.letters < 6000, `what is said of them is short (${told.letters} letters at most)`);
  console.log(`     ${told.ms.toFixed(2)} ms for each step, with everything else`);
  // ---- their names: from close by only, and closer still on foot
  const near = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const eye = X.camera.clone();
    const from = (id, g, away) => {
      const at = g.above.clone();
      eye.position.set(at.x, at.y + 0.8 * away, at.z + 0.6 * away);
      eye.lookAt(at);
      eye.updateMatrixWorld(true);
      return X.company.marks(eye).some((m) => m.id === id);
    };
    const out = [];
    for (const [id, g] of X.company.crew.all) {
      if (!g.shown) continue;
      g.named = false;
      const most = g.onFoot ? 40 : 220;
      out.push([from(id, g, 6 * most), from(id, g, 1.05 * most), from(id, g, 0.8 * most), from(id, g, 1.05 * most), from(id, g, 1.3 * most)]);
    }
    return out;
  });
  check(near.length >= 12 && near.every((n) => n.join() === 'false,false,true,true,false'), `their names are only written from close by (${near.map((n) => n.map(Number).join('')).join(' ')})`);

  // ---- the compass: each thing where it really is, seen from one's craft; of the others, those closer than 1500 m, by their side
  const strip = await page.evaluate(() => {
    const X = window.__ARRAKIS__;
    const [[id, g]] = [...X.company.crew.all].filter(([, g]) => g.shown);
    const off = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    const { position } = J.flight;
    const kept = position.clone();
    const seen = (away) => {
      position.set(g.above.x + away, g.above.y, g.above.z);
      J.walker.position.copy(position);
      return X.bearings();
    };
    const [near, far] = [seen(700), seen(2600)];
    const one = near.points.find((p) => /friend|foe|traitor/.test(p.kind) && Math.abs(p.away - 700) < 5);
    // seen again from the first place, for what does not move
    const { points } = seen(700);
    const wrong = [['harvester', X.harvester.heart], ['sietch', X.site.mouth], ['spice', X.pocket.at]].map(([kind, at]) => {
      const p = points.find((q) => q.kind === kind);
      return p ? off(p.azimuth, Math.atan2(at.x - position.x, position.z - at.z)) + Math.abs(p.away - Math.hypot(at.x - position.x, at.z - position.z)) : 99;
    });
    const farther = far.points.some((p) => /friend|foe|traitor/.test(p.kind) && p.away >= 1500);
    position.copy(kept);
    return { id, kind: one?.kind, west: one ? off(one.azimuth, -Math.PI / 2) : 9, side: g.look.camp, mine: X.company.look.camp, wrong, farther };
  });
  check(strip.wrong.every((w) => w < 0.01), `the compass has the harvester, the sietch and the pocket where they are (${strip.wrong.map((w) => w.toFixed(4)).join(', ')})`);
  check(strip.west < 0.05 && !strip.farther && strip.kind === (strip.side === strip.mine ? 'friend' : 'foe'), `and one of the others to the west, as a ${strip.kind}; nobody farther than 1500 m`);

  // ---- a name over a button of the page, one in the open sky, and one over a button too that says something
  const names = await page.evaluate(async () => {
    const X = window.__ARRAKIS__;
    const { width, height } = document.querySelector('.cockpit .names').getBoundingClientRect();
    const r = document.querySelector('.cockpit .compass').getBoundingClientRect();
    const [x, y] = [(r.x + r.width / 2) / width, (r.bottom + 6) / height];
    const one = { place: 0, away: 300, says: null, there: false, mine: false, speaks: false, friend: false, shame: false, hostile: false, turn: null };
    const marks = [{ ...one, id: 1, name: 'Over', x, y }, { ...one, id: 2, name: 'Sky', x: 0.3, y: 0.4 }, { ...one, id: 3, name: 'Says', x, y, says: { text: 'Here' } }];
    X.marks = () => marks;
    for (let i = 0; i < 3; i++) {
      X.onJourney(J, 0.05);
      await new Promise((go) => setTimeout(go, 450));
    }
    const found = [...document.querySelectorAll('.names p')].filter((p) => /Over|Sky|Says/.test(p.textContent)).map((p) => [p.querySelector('.who').textContent, getComputedStyle(p).opacity]);
    delete X.marks;
    return Object.fromEntries(found);
  });
  check(names.Over === '0' && names.Sky === '1' && names.Says === '1', `no name is written over a button, unless they speak (${JSON.stringify(names)})`);
}

const FIERCE = ['Korvane', 'Ildric', 'Tessane', 'Drogane', 'Brannoc', 'Selvane', 'Orlune', 'Torvek'];

/** Alone against them: left alone first, then attacked, by two at once at most; one wins; they fall, mend, lose what they carry, get away. */
async function fight() {
  const page = await visit();
  // one flies in wide circles and never shoots back: the easiest prey there is
  const prey = await page.evaluate(() => {
    const circles = () => {
      const [p, m] = [J.flight.position, window.__ARRAKIS__.harvester.heart];
      const [x, z] = [m.x - p.x, m.z - p.z];
      const way = Math.atan2(x, -z) - (Math.PI / 2) * Math.min(1, 700 / Math.hypot(x, z)) - J.azimuth;
      const off = Math.atan2(Math.sin(way), Math.cos(way));
      return { ahead: 1, turn: Math.max(-0.01, Math.min(0.01, off)), rise: J.flight.height < 60 ? 1 : 0 };
    };
    if (J.mode === 'walking') {
      const { x, z } = J.flight.position;
      J.walker.place(x - 9, z + 6);
      window.pass(0.1, null, () => ({}));
      window.pass(0.05, null, () => ({ act: true }));
    }
    window.pass(20, null, () => ({ rise: 1 }));
    const up = J.mode;
    const [attacks, on] = [[], new Set()];
    let [first, most, worst, falls] = [null, 0, 0, J.harm.falls];
    window.pass(6 * 60, (t) => {
      const now = [...crew.minds.values()].filter((f) => f.hunts && f.prey?.real);
      most = Math.max(most, now.length);
      for (const f of now) if (!on.has(f.id)) attacks.push([Math.round(t), f.told.name]);
      on.clear();
      for (const f of now) on.add(f.id);
      if (J.harm.hurt > 0 && first === null) first = t;
      worst = Math.max(worst, J.harm.hurt);
    }, circles);
    return { up, attacks, first, most, worst, falls: J.harm.falls - falls, friends: [...crew.minds.values()].filter((f) => f.camp === J.tally.camp).map((f) => f.told.name) };
  });
  check(prey.up === 'flying', 'one is in the air');
  check(prey.attacks.length >= 2 && prey.attacks.length <= 12, `in six minutes, attacked ${prey.attacks.length} times: ${prey.attacks.map(([t, who]) => `${who} at ${t} s`).join(', ')}`);
  check(prey.attacks.every(([t]) => t > 20), 'left alone at first');
  check(prey.most <= 2, `by two of them at once at most (${prey.most})`);
  check(prey.attacks.every(([, who]) => FIERCE.includes(who)), 'only by the fierce ones');
  check(prey.attacks.every(([, who]) => !prey.friends.includes(who)), 'never by one of one\'s own side');
  check(prey.first !== null && prey.worst > 0.05, `their bolts do hit (${(100 * prey.worst).toFixed(0)} % of the craft at worst)`);
  console.log(`     who never shoots back was brought down ${prey.falls} times`);

  // one goes for one of them, with one's own guns
  const won = await page.evaluate(() => {
    // brought down at the end of the six minutes, one wakes up on foot: back aboard first
    const began = J.mode;
    for (let t = 0; t < 60 && J.mode !== 'walking' && J.mode !== 'flying'; t++) window.pass(1, null, () => ({}));
    if (J.mode === 'walking') {
      const { x, z } = J.flight.position;
      J.walker.place(x - 9, z + 6);
      window.pass(0.1, null, () => ({}));
      window.pass(0.05, null, () => ({ act: true }));
      window.pass(20, null, () => ({ rise: 1 }));
    }
    // well in the air: an empty craft, shot on the sand, mends where it is, and no other one comes
    const flown = () => [...crew.minds.values()].find((f) => f.camp !== J.tally.camp && f.flight.height > 80 && !f.flight.landing);
    for (let t = 0; t < 300 && !flown(); t++) window.pass(1, null, () => ({ rise: 1 }));
    const foe = flown();
    const p = foe.flight.position;
    J.flight.position.set(p.x + 140, p.y + 10, p.z + 40);
    const before = foe.harm.falls;
    const shots = J.guns.shots;
    let t = 0;
    const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    for (; t < 90 && foe.harm.falls === before; t += 0.1) {
      window.pass(0.1, null, () => {
        const [e, g] = [J.eye, foe.flight.position];
        const far = Math.hypot(g.x - e.x, g.z - e.z);
        const [side, tilt] = [turn(Math.atan2(g.x - e.x, e.z - g.z) - J.azimuth), Math.atan2(g.y - e.y, far) - J.pitch - 0.06];
        return { ahead: far > 90 ? 1 : 0, turn: 0.3 * side, tilt: 0.3 * tilt, fire: Math.abs(side) < 0.04 && Math.abs(tilt) < 0.04 };
      });
    }
    const [down, mine] = [foe.harm.down, foe.harm.by === X_ME()];
    let landed = null;
    let again = null;
    let sees = 0;
    let back = 0;
    window.pass(80, (s) => {
      if (landed === null && foe.flight.grounded) landed = s;
      if (landed !== null && again === null && !foe.harm.down && !foe.flight.grounded) [again, back] = [s, foe.flight.position.distanceTo(J.eye)];
      sees = Math.max(sees, crew.all.get(foe.id)?.hurt ?? 0);
    }, () => ({ rise: 0 }));
    return { began, mode: J.mode, t, shots: J.guns.shots - shots, down, mine, landed, again, back, sees, who: foe.told.name };
    function X_ME() { return window.__ARRAKIS__.company.self; }
  });
  console.log(`     one began it ${won.began}, ended it ${won.mode}`);
  check(won.down && won.mine, `one can shoot ${won.who} down: ${won.shots} shots, ${won.t.toFixed(0)} s`);
  check(won.sees > 0.9 && won.landed !== null, `they smoke, fall, and hit the sand (${won.landed?.toFixed(0)} s)`);
  check(won.again !== null && won.back > 600, `another craft of theirs comes, from far away (${won.again?.toFixed(0)} s, ${won.back.toFixed(0)} m)`);

  // on their knees, shot at: what they carry is lost, they wake up in their craft
  const spilt = await page.evaluate(() => {
    let one = null;
    for (let t = 0; t < 600 && !one; t += 1) {
      window.pass(1);
      one = [...crew.minds.values()].find((f) => f.camp !== J.tally.camp && f.mode === 'kneeling' && f.gather.held > 4) ?? null;
    }
    if (!one) return null;
    const held = one.gather.held;
    const falls = one.harm.falls;
    const mine = J.gather.stored;
    for (let i = 0; i < 3; i++) window.__ARRAKIS__.company.strike(one.id, 'body');
    const now = { held, left: one.gather.held, dropped: one.gather.dropped, falls: one.harm.falls - falls };
    window.pass(8);
    return { ...now, mode: one.mode, gained: J.gather.stored - mine };
  });
  check(spilt && spilt.falls === 1 && spilt.left === 0 && Math.abs(spilt.dropped - spilt.held) < 0.1, `shot on foot they lose what they carry (${spilt?.dropped.toFixed(0)} g)`);
  check(spilt && Math.abs(spilt.gained - spilt.dropped) < 0.2, `whoever did it has it (${spilt?.gained.toFixed(0)} g)`);
  check(spilt && ['ready', 'flying'].includes(spilt.mode), 'and wake up in their craft');

  // what lives under the sand comes where most of them are
  const fled = await page.evaluate(() => {
    J.flight.position.y += 400; // nobody rises under someone else
    const at = [...crew.minds.values()][0].at.clone();
    const near = () => [...crew.minds.values()].map((f) => Math.hypot(f.at.x - at.x, f.at.z - at.z));
    const threatened = [...crew.minds.values()].filter((_, i) => near()[i] < 2600);
    window.worm = { deed: 'hunts', at };
    window.pass(100);
    const left = threatened.map((f) => ({ who: f.told.name, foot: f.outside, height: f.flight.height, far: Math.hypot(f.at.x - at.x, f.at.z - at.z) }));
    window.worm = null;
    window.pass(20);
    return { left, back: [...crew.minds.values()].every((f) => f.errand !== 'flees') };
  });
  check(fled.left.length > 0 && fled.left.every((f) => !f.foot && f.height > 60), `they get away from the Gouffre: ${fled.left.map((f) => `${f.who} ${f.height.toFixed(0)} m up, ${f.far.toFixed(0)} m off`).join(', ')}`);
  check(fled.back, 'and go on once it is gone');

  // people come: those the game plays make room, one after the other
  const room = await page.evaluate(() => {
    const { company } = window.__ARRAKIS__;
    const many = [crew.all.size];
    // one on the other side, one on one's own, and so on
    const fake = (id, i) => {
      const g = company.make();
      g.look = { who: 'elder', cloak: 'soot', camp: (i % 2 === 0) === (J.tally.camp === 'rock') ? 'machine' : 'rock' };
      company.guests.set(id, g);
    };
    for (const n of [3, 5, 9, 19]) {
      while (company.guests.size < n) fake(500 + company.guests.size, company.guests.size);
      window.pass(60);
      many.push([...crew.minds.values()].filter((f) => f.camp === 'rock').length + '+' + [...crew.minds.values()].filter((f) => f.camp === 'machine').length);
    }
    for (const id of [...company.guests.keys()]) { company.guests.get(id).leave(); company.guests.delete(id); }
    window.pass(45); // one every two and a half seconds
    many.push(crew.minds.size);
    return many;
  });
  check(room.join() === '15,8+7,7+7,5+5,0+0,15', `fifteen of them alone, then ten on each side at most, people counted: with four people, six, ten, twenty, alone again: ${room.join(', ')}`);
  await page.context().close();
}

/** On the sand: shot at from the air, then by somebody who lands; warned first; left alone in the sietch; a calm one shoots back. */
async function ground() {
  const page = await visit();
  const told = await page.evaluate(() => {
    const { company } = window.__ARRAKIS__;
    const seen = { air: 0, foot: 0, falls: null, arms: 0, first: null, shot: null, most: 0, drawn: 0 };
    const [hit, arms] = [company.onHit, company.onArms];
    let now = 0;
    company.onHit = (a, b, by) => {
      seen.first ??= now;
      hit(a, b, by);
    };
    company.onArms = (...all) => {
      seen.arms += all[2];
      arms?.(...all);
    };
    const falls = J.harm.falls;
    for (let i = 0; i < 8 && !(seen.falls !== null && seen.foot > 3 && seen.arms && seen.air); i++) {
      if (J.walker.position.distanceTo(J.site.mouth) < 300) J.walker.place(-1100, 1200); // out of the rock again
      window.pass(60, (t, dt) => {
        now += dt;
        const on = [...crew.minds.values()].filter((f) => f.hunts && f.prey?.real);
        seen.most = Math.max(seen.most, on.length);
        for (const f of on) {
          if (f.errand === 'fights' && f.burst) [seen.air, seen.shot] = [seen.air + dt, seen.shot ?? now];
          if (f.errand !== 'duels') continue;
          seen.foot += dt;
          if (crew.all.get(f.id)?.armed?.drawn) seen.drawn += dt;
        }
        if (J.harm.falls > falls) seen.falls ??= now;
      }, () => ({}));
    }
    return seen;
  });
  check(told.air > 0, 'someone on the sand is shot at from the air');
  check(told.foot > 3 && told.drawn > 1 && told.arms > 0, `and by somebody who lands, an arm in their hands (${told.foot.toFixed(0)} s, ${told.arms} shots seen)`);
  check(told.first !== null && told.first - told.shot > 1, `the first bolts miss (${(told.first - told.shot).toFixed(1)} s before the first hit)`);
  check(told.falls !== null, `whoever stands there without moving falls (${told.falls?.toFixed(0)} s)`);
  check(told.most <= 2, `two at once at most (${told.most})`);

  const safe = await page.evaluate(() => {
    J.walker.place(J.site.mouth.x, J.site.mouth.z);
    window.pass(3, null, () => ({}));
    let on = 0;
    window.pass(120, () => (on = Math.max(on, [...crew.minds.values()].filter((f) => f.hunts && f.prey?.real).length)), () => ({}));
    return on;
  });
  check(safe === 0, 'before the great door one is left alone');

  const back = await page.evaluate(() => {
    let one = null;
    for (let t = 0; t < 400 && !one; t++) {
      window.pass(1);
      one = [...crew.minds.values()].find((f) => !f.fierce && f.camp !== J.tally.camp && f.mode === 'kneeling') ?? null;
    }
    if (!one) return null;
    const { x, z } = one.walker.position;
    J.walker.place(x + 30, z);
    window.pass(0.1, null, () => ({}));
    const was = one.errand;
    window.__ARRAKIS__.company.strike(one.id, 'body');
    window.pass(0.1, null, () => ({}));
    const now = one.errand;
    window.pass(12, null, () => ({}));
    return { who: one.told.name, was, now, shots: one.arm.shots };
  });
  check(back?.was === 'gathers' && back.now === 'duels' && back.shots > 0, `a calm one shoots back when shot at (${JSON.stringify(back)})`);
  await page.context().close();
}

/** Two people, each in a browser of their own, and the real server. */
async function shared() {
  const enter = async (address, name) => {
    const context = await browser.newContext({ viewport: { width: 900, height: 620 } });
    await still(context, false);
    await context.addInitScript(() => location.protocol !== 'about:' && localStorage.setItem('arrakis-look', '[0,0]'));
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(`${name}: ${e}`));
    page.on('console', (m) => m.type() === 'error' && errors.push(`${name}: ${m.text().slice(0, 300)}`));
    await page.goto(address.includes('clock=') ? address : address.replace('?', '?clock=0&'));
    const open = page.getByRole('button', { name: 'Play with friends' });
    await open.waitFor({ timeout: PATIENCE });
    await page.waitForFunction(() => !document.querySelector('.ways button:disabled') && window.__ARRAKIS__?.journey, null, { timeout: PATIENCE });
    await page.evaluate(() => window.__ARRAKIS__.stop());
    await open.click();
    await page.getByLabel('Your name').fill(name);
    const link = page.getByLabel('Link to this desert');
    const to = (await link.count()) ? await link.inputValue() : null;
    await page.getByRole('button', { name: 'Enter together' }).click();
    await page.waitForFunction(() => {
      const X = window.__ARRAKIS__;
      return X.playing && X.harvester && X.pocket && X.journey.hunt && X.journey.gather.soil;
    }, null, { timeout: PATIENCE });
    await page.evaluate(() => {
      const X = window.__ARRAKIS__;
      X.stop();
      X.journey.hurry();
      X.journey.tremor.most = 0.3;
      window.crew = X.company.crew;
      window.lives = () => {
        let last = performance.now();
        window.beat = setInterval(() => {
          const now = performance.now();
          for (let left = Math.min((now - last) / 1000, 0.5); left > 0.004; left -= 0.05) {
            const dt = Math.min(left, 0.05);
            X.run(dt, {}, dt, 0);
            X.mingle(dt);
            X.onJourney(X.journey, dt);
          }
          last = now;
        }, 16);
      };
      window.lives();
    });
    return [page, to];
  };
  const until = (page, what, arg, timeout = 40000) => page.waitForFunction(what, arg, { timeout, polling: 60 }).then(() => true, () => false);
  const [a, link] = await enter(`${url}?lang=en&clock=0&rooms#play`, 'Nour');
  const [b] = await enter(link.replace('?', '?lang=en&'), 'Ilan');
  const where = (page) => page.evaluate(() => Object.fromEntries([...crew.all].map(([id, g]) => [id, { at: g.craft.group.position.toArray(), name: g.name }])));
  const gap = (p, q) => Math.max(...Object.keys(p).map((id) => (q[id] ? Math.hypot(...p[id].at.map((x, i) => x - q[id].at[i])) : Infinity)));
  const four = () => crew.all.size === 15 && [...crew.all.values()].every((g) => g.shown);
  check((await until(a, four, null, 150000)) && (await until(b, four, null, 60000)), 'both see all fifteen of them');
  check((await a.evaluate(() => crew.leads)) && !(await b.evaluate(() => crew.leads)), 'whoever came first leads them, the other one only looks');
  const [p, q] = await Promise.all([where(a), where(b)]);
  check(Object.keys(p).every((id) => p[id].name === q[id]?.name), `the same ones: ${Object.values(p).map((g) => g.name).join(', ')}`);
  check(gap(p, q) < 40, `at the same places (${gap(p, q).toFixed(0)} m apart at most, two looks at two machines)`);

  // the one who only looks shoots one down: whoever leads them learns it, and both see it
  const id = 1002;
  await b.evaluate((id) => {
    window.volley = setInterval(() => window.__ARRAKIS__.company.strike(id, 'craft'), 150);
  }, id);
  check(await until(a, (id) => crew.minds.get(id)?.harm.falls > 0, id), 'shot at by the one who only looks, one of them is brought down');
  await b.evaluate(() => clearInterval(window.volley));
  check(await until(b, (id) => crew.all.get(id)?.hurt > 0.5, id), 'and smokes for both');
  check(await until(b, () => document.querySelector('.news')?.textContent.includes('You shot down Korvane'), null, 8000), 'whoever did it is told');

  // the list
  await b.keyboard.down('Tab');
  check(await until(b, () => document.querySelectorAll('.roll-bot').length === 15), 'the list says of each that the game plays them');
  check(/2/.test(await b.locator('.roll h2').textContent()), `and does not count them as people: ${await b.locator('.roll h2').textContent()}`);
  await b.screenshot({ path: join(out, 'pilots_roll.png') });
  await b.keyboard.up('Tab');

  // whoever leads them stops the game: the other one goes on from there
  const before = await where(b);
  const begun = Date.now();
  await a.evaluate(() => clearInterval(window.beat));
  check(await until(b, () => crew.leads && crew.minds.size > 0, null, 15000), `the one who leads falls silent: the other one leads (${((Date.now() - begun) / 1000).toFixed(1)} s)`);
  const after = await where(b);
  check(Object.keys(after).length === 15 && gap(before, after) < 700, `the same ones, from where they were (${gap(before, after).toFixed(0)} m farther at most)`);
  await a.evaluate(() => window.lives());
  await b.waitForTimeout(6000);
  const leads = await Promise.all([a, b].map((page) => page.evaluate(() => crew.leads)));
  check(leads.filter(Boolean).length === 1, `back again, only one of the two leads them (${leads.join(', ')})`);
  check((await until(a, () => crew.all.size === 15)) && gap(await where(a), await where(b)) < 40, 'and both still see the same');
  await a.context().close();
  check(await until(b, () => crew.leads && crew.all.size === 15, null, 20000), 'the first one leaves for good: they stay');
  await b.context().close();
}

for (const [name, part] of Object.entries({ life, fight, ground, shared })) if (!only || only === name) await part();
check(!errors.length, errors.length ? errors.slice(0, 4).join(' | ') : 'no error');
console.log(failed ? `${failed} FAILED` : 'all good');
await browser.close();
process.exit(failed ? 1 : 0);
