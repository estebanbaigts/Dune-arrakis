// The server of the shared deserts (server/src/index.js), without the desert: who comes, who leaves, what one hears of
// the others, who leads the Gouffre.
//   npm --prefix server run dev &   then   npm run test:rooms [http://127.0.0.1:8787]
import { createRequire } from 'node:module';

const { WebSocket } = createRequire(new URL('../server/package.json', import.meta.url))('ws');
const at = (process.argv[2] ?? 'http://127.0.0.1:8787').replace(/^http/, 'ws');
const local = at.includes('127.0.0.1') || at.includes('localhost');
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};
const wait = (ms) => new Promise((go) => setTimeout(go, ms));
/** On the internet a word takes its time, and two people's words may cross: wait until it is heard, three seconds at most. */
const until = async (heard) => {
  for (let i = 0; i < 60 && !heard(); i++) await wait(50);
  return !!heard();
};
const room = () => Array.from({ length: 8 }, () => 'abcdefghijkmnpqrstuvwxyz23456789'[Math.floor(Math.random() * 32)]).join('');

/** Someone who comes in: what they heard, and what they say. */
async function come(code, origin = 'http://127.0.0.1:4173', way = `room/${code}`) {
  const socket = new WebSocket(`${at}/${way}`, { origin });
  const heard = [];
  let refused = 0;
  socket.on('message', (m) => heard.push(JSON.parse(String(m))));
  socket.on('close', (c) => (refused = c));
  socket.on('error', () => (refused ||= 1));
  for (let i = 0; i < 60 && !heard.length && !refused; i++) await wait(50);
  return {
    heard, socket,
    get refused() { return refused; },
    hi: heard[0],
    say: (what) => socket.send(typeof what === 'string' ? what : JSON.stringify(what)),
    last: (t) => heard.filter((m) => m.t === t).at(-1),
    of: (t) => heard.filter((m) => m.t === t).length,
  };
}

const code = room();
const a = await come(code);
const b = await come(code);
await until(() => a.last('in'));
check(a.hi?.t === 'hi' && a.hi.who.length === 0 && b.hi.who.length === 1 && a.hi.place !== b.hi.place, 'two people in one desert, each in a place of their own');
check(a.last('in')?.id === b.hi.you, 'the first one is told that someone came');
b.say({ t: 'name', name: '  <b>Ilan</b>\u0007 of the very deep desert ' });
b.say({ t: 's', p: [1, 2, 3], id: 99 });
await until(() => a.last('s'));
check(a.last('name')?.name === 'bIlan/b of the ver', 'a name is short, and nothing but a name');
check(a.last('s')?.p[2] === 3 && a.last('s').id === b.hi.you && b.of('s') === 0, 'what one does reaches the other, not oneself, and nobody speaks for someone else');
const c = await come(room());
a.say({ t: 's', p: [4] });
await until(() => b.last('s'));
await wait(200);
check(c.of('s') === 0, 'nothing goes from one desert to another');

a.say({ t: 'worm', take: true });
await until(() => b.last('worm'));
b.say({ t: 's', on: 0 });
a.say({ t: 's', on: 1 });
await until(() => b.last('s')?.on === 1);
const told = b.of('worm');
b.say({ t: 'worm', take: true });
await until(() => b.of('worm') > told);
check(b.of('worm') > told && b.last('worm').id === a.hi.you, 'whoever holds on to the Gouffre keeps it');
a.say({ t: 's', on: 0 });
await until(() => b.last('s').on === 0);
b.say({ t: 'worm', take: true });
check(await until(() => a.last('worm')?.id === b.hi.you), 'whoever takes a Gouffre nobody holds leads it');
b.socket.close();
check(await until(() => a.last('out')?.id === b.hi.you && a.last('worm').id === 0), 'the one who leaves lets go of the Gouffre');

const before = a.of('s');
const d = await come(code);
for (let i = 0; i < 400; i++) d.say({ t: 's', i });
d.say('not json');
d.say('[1]');
await until(() => a.of('s') - before >= 80);
await wait(500);
check(a.of('s') - before <= 100 && a.of('s') - before >= 80, `someone who shouts is not heard more than others (${a.of('s') - before} of 400)`);
const more = await Promise.all(Array.from({ length: 19 }, () => come(code)));
await until(() => more.some((m) => m.refused));
check(more.filter((m) => m.refused === 4001).length === 1 && more.filter((m) => m.hi).length === 18, `twenty people, not one more (${more.map((m) => (m.hi ? 'in' : m.refused || 'silence')).join(', ')})`);
check((await come(code, 'https://elsewhere.example')).refused !== 0 && (await come('NO')).refused !== 0, 'nobody comes from another site, nor to a desert without a name');
for (let i = 0; i < 800; i++) d.say({ t: 's', i });
check(await until(() => d.refused === 4002) && (await until(() => a.last('out')?.id === d.hi.you)), 'who goes on shouting is shown out');
for (const x of [a, c, d, ...more]) x.socket.terminate();

// the open deserts, only on this machine: on the real server somebody may be playing there
if (local) {
  await wait(61000); // the door counts who knocks, minute by minute
  const site = 'http://127.0.0.1:4173';
  const open = (camp, was = '') => come('', site, `open?camp=${camp}${was && `&at=${was}`}`);
  const here = async (origin = site) => (await fetch(`${at.replace(/^ws/, 'http')}/open`, { headers: { Origin: origin } })).json().catch(() => null);
  await wait(300);
  check((await here()).here === 0 && (await here('https://elsewhere.example')) === null, 'nobody is in an open desert yet; no other site is told');
  // everybody wants the same side
  const all = [];
  for (let i = 0; i < 20; i++) all.push(await open('rock'));
  const count = () => ['rock', 'machine'].map((s) => all.filter((x) => (x.last('camp') ?? x.hi).camp === s).length);
  check(all.every((x) => x.hi?.at === 1) && new Set(all.map((x) => x.hi.place)).size === 20, 'twenty people without a link in one desert, each in a place of their own');
  check(count().join() === '10,10', `ten against ten, though all wanted the same side: ${count().join(' and ')}`);
  let [most, ours, others] = [0, 0, 0];
  for (const { hi } of all) most = Math.max(most, (hi.camp === 'rock' ? ++ours : ++others) && Math.abs(ours - others));
  check(most <= 2, `never more than two apart as they come (${most})`);
  check(all.every(({ hi }) => (hi.camp === 'rock') === hi.place < 10), 'each side begins on its own half of the places');
  const next = await open('machine');
  check(next.hi?.at === 2 && next.hi.camp === 'machine' && next.hi.who.length === 0, 'the next one opens another desert');
  check((await here()).here === 21, 'one is told how many people play');
  // over to the other side: not while it is full, then yes
  const mover = all.find((x) => x.hi.camp === 'rock');
  mover.say({ t: 'camp', camp: 'machine' });
  await until(() => mover.last('camp'));
  check(mover.last('camp')?.camp === 'rock', 'nobody goes over to a side that is full');
  const gone = all.find((x) => x.hi.camp === 'machine');
  gone.socket.close();
  await until(() => mover.last('out'));
  mover.say({ t: 'camp', camp: 'machine' });
  await until(() => mover.of('camp') > 1);
  check(mover.last('camp')?.camp === 'machine' && mover.of('s') === 0, 'one does once somebody of it has left');
  const back = await open('machine', 2);
  check(back.hi?.at === 2 && back.hi.who.length === 1, 'whoever was in one comes back to that one');
  const filled = await open('machine');
  check(filled.hi?.at === 1 && filled.hi.camp === 'rock', `a place that is free again is taken first, on the side that lacks somebody (${filled.hi?.at}, ${filled.hi?.camp})`);
  check((await come('open-1')).refused !== 0, 'nobody comes to an open desert by a link');
  for (const x of [...all, next, back, filled]) x.socket.terminate();
}
// last of all, and only on this machine: it shuts the door on this address for a minute
if (local) {
  let shut = false;
  for (let i = 0; i < 60 && !shut; i++) {
    const x = await come(room());
    shut = !x.hi && !!x.refused;
    x.socket.terminate();
  }
  check(shut, 'one address does not knock without end');
}
console.log(failed ? `${failed} FAILED` : 'all good');
process.exit(failed ? 1 : 0);
