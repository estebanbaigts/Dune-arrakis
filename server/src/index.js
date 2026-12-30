// The deserts that people share. Whoever opens the same link is in the same room, and what one says there reaches all the
// others. The server knows nothing of the desert: it says who is there, gives each a place, and decides one thing only,
// who leads the worm. Nothing is ever kept: a room exists as long as someone is in it.
//
//   wss://<host>/room/<code>
//
// Whoever has no link comes to an open desert: the first one where there is room, ten on each side at most.
//
//   wss://<host>/open?camp=<rock|machine>&at=<the one they were in>      https://<host>/open   how many people are in all of them
//
// What it says: { t: 'hi', you, place, who: [[id, place, name]], worm } on the way in, in an open one `camp` and `at` too, the side
// one is on there and which desert it is; { t: 'camp', camp }, the side one is on after one asked for it, the other one or not; { t: 'in', id, place, name }, { t: 'out', id };
// { t: 'worm', id } whoever leads it from now on, 0: nobody. Everything else goes from one to the others, `id` added.
// What it understands: { t: 'name', name }; { t: 'camp', camp } in an open one; { t: 'worm', take } to lead it, or to let it go. `on`, in what the one who leads
// it says: they are on its back, and nobody takes it from them.

/** People in one desert; letters of a message, and of the longest one: all of the way of a worm; messages per second one may send, and at once. */
const MOST = 20;
const LONG = 24000;
const RATE = { each: 30, atOnce: 90 };
/** Messages one may send over that, in all, before being shown out. Nobody who plays sends a single one. */
const DEAF = 600;
const FLOOD = 4002;
/** Milliseconds without a word after which whoever leads the worm has lost it. */
const SILENT = 3000;
/** Who may come: the site, and whoever works on it. */
const DOORS = /^(https:\/\/(www\.)?ocrane\.fr|https:\/\/estebanbaigts\.github\.io|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/;
const CODE = /^[a-z0-9]{6,16}$/;
/** The two sides, as many on each at most; whoever asks for a side is on it unless it already has so many more people than the other. */
const CAMPS = ['rock', 'machine'];
const SIDE = MOST / CAMPS.length;
const AHEAD = 2;
/** Open deserts there may be at once; people of one address in one of them: friends, a school, but not all of it. */
const DESERTS = 30;
const SAME = 8;
const FULL = 4001;

const named = (name) => (typeof name === 'string' ? name.replace(/[\p{C}<>]/gu, '').trim().slice(0, 18) : '');

export default {
  async fetch(request, env) {
    const { pathname, searchParams: asks } = new URL(request.url);
    const [, room, code] = pathname.split('/');
    const open = pathname === '/open';
    if (!open && (room !== 'room' || !CODE.test(code ?? ''))) return new Response('No desert here', { status: 404 });
    const origin = request.headers.get('Origin') ?? '';
    if (!DOORS.test(origin)) return new Response('Not from here', { status: 403 });
    const enters = request.headers.get('Upgrade') === 'websocket';
    if (!open && !enters) return new Response('A websocket is needed', { status: 426 });
    // one address does not knock without end: it would use up the day of everyone (wrangler.jsonc says how often)
    const from = request.headers.get('CF-Connecting-IP') ?? '';
    if (env.KNOCKS && !(await env.KNOCKS.limit({ key: from })).success) return new Response('Too often', { status: 429 });
    if (!open) return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
    // no code has a dash: nobody comes to an open desert by a link
    const desert = (n, what) => env.ROOMS.get(env.ROOMS.idFromName(`open-${n}`)).fetch(new Request(`https://desert/${what}`, request));
    if (!enters) {
      let here = 0;
      for (let n = 1; n <= DESERTS; n++) {
        const many = Number(await (await desert(n, 'many')).text());
        here += many;
        if (!many && n > 1) break; // they are filled one after the other
      }
      return new Response(JSON.stringify({ here }), { headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': origin, 'Cache-Control': 'no-store' } });
    }
    const camp = CAMPS.includes(asks.get('camp')) ? asks.get('camp') : CAMPS[0];
    const was = Number(asks.get('at'));
    const order = Array.from({ length: DESERTS }, (_, i) => i + 1);
    if (order.includes(was)) order.unshift(...order.splice(was - 1, 1)); // back where they were, if they still can
    for (const n of order) {
      const answer = await desert(n, `open?camp=${camp}&at=${n}`);
      if (answer.status === 101) return answer;
    }
    return shut();
  },
};

/** No room: said as a word of the line itself, for a browser hears nothing else. */
function shut() {
  const [client, server] = Object.values(new WebSocketPair());
  server.accept();
  server.close(FULL, 'full');
  return new Response(null, { status: 101, webSocket: client });
}

export class Room {
  constructor() {
    /** socket → { id, place, name, left, at, heard, on }, and in an open desert { camp, from } */
    this.people = new Map();
    this.count = 0;
    this.worm = 0;
  }

  async fetch(request) {
    const { pathname, searchParams: asks } = new URL(request.url);
    if (pathname === '/many') return new Response(String(this.people.size));
    const open = pathname === '/open';
    const from = request.headers.get('CF-Connecting-IP') ?? '';
    const here = [...this.people.values()];
    const crowd = open && !/^(127\.|::1$|$)/.test(from) && here.filter((p) => p.from === from).length >= SAME;
    if (here.length >= MOST || crowd) return open ? new Response('full', { status: 409 }) : shut();
    const [client, server] = Object.values(new WebSocketPair());
    server.accept();
    const camp = open ? this.side(asks.get('camp')) : null;
    const taken = new Set(here.map((p) => p.place));
    // each side begins on its own half of the places
    const free = Array.from({ length: MOST }, (_, i) => (i + SIDE * Math.max(CAMPS.indexOf(camp), 0)) % MOST);
    const place = free.find((i) => !taken.has(i));
    const me = { id: ++this.count, place, name: '', left: RATE.atOnce, at: Date.now(), heard: Date.now(), on: false, over: 0, camp, from };
    server.send(JSON.stringify({ t: 'hi', you: me.id, place, who: [...this.people.values()].map((p) => [p.id, p.place, p.name]), worm: this.worm, ...(open && { camp, at: Number(asks.get('at')) }) }));
    this.people.set(server, me);
    this.tell({ t: 'in', id: me.id, place, name: '' }, server);
    server.addEventListener('message', ({ data }) => this.hear(server, me, data));
    const gone = () => this.leave(server, me);
    server.addEventListener('close', gone);
    server.addEventListener('error', gone);
    return new Response(null, { status: 101, webSocket: client });
  }

  /** The side whoever wants that one is on, `me` left out: theirs, as long as both stay about as many. */
  side(wants, me = null) {
    const [ours, others] = [wants, CAMPS.find((c) => c !== wants)].map((c) => [...this.people.values()].filter((p) => p !== me && p.camp === c).length);
    return ours < SIDE && (ours - others < AHEAD || others >= SIDE) ? wants : CAMPS.find((c) => c !== wants);
  }

  hear(socket, me, data) {
    if (!this.people.has(socket)) return; // shown out: what is still on its way is not heard
    const now = Date.now();
    me.left = Math.min(RATE.atOnce, me.left + ((now - me.at) / 1000) * RATE.each);
    me.at = now;
    if (typeof data !== 'string' || data.length > LONG || me.left < 1) {
      if (++me.over === DEAF) {
        this.leave(socket, me);
        socket.close(FLOOD, 'too much');
      }
      return;
    }
    me.left--;
    let said;
    try {
      said = JSON.parse(data);
    } catch {
      return;
    }
    if (!said || typeof said !== 'object' || Array.isArray(said)) return;
    me.heard = now;
    if (said.t === 'name') {
      me.name = named(said.name);
      this.tell({ t: 'name', id: me.id, name: me.name });
    } else if (said.t === 'camp') {
      if (!me.camp || !CAMPS.includes(said.camp)) return;
      if (said.camp !== me.camp) me.camp = this.side(said.camp, me);
      socket.send(JSON.stringify({ t: 'camp', camp: me.camp }));
    } else if (said.t === 'worm') this.give(socket, me, said.take === true, now);
    else if (said.t === 's') {
      me.on = said.on === 1;
      this.tell({ ...said, id: me.id }, socket);
    } else if (said.t === 'way' && this.worm === me.id) this.tell({ ...said, id: me.id }, socket);
  }

  /** Who leads the worm: whoever wakes it, or climbs on it while the one who leads it does not. */
  give(socket, me, take, now) {
    const leads = [...this.people.values()].find((p) => p.id === this.worm);
    if (take && (!leads || leads === me || !leads.on || now - leads.heard > SILENT)) this.lead(me.id);
    else if (!take && leads === me) this.lead(0);
    else if (take) socket.send(JSON.stringify({ t: 'worm', id: this.worm })); // no: it is someone else's
  }

  lead(id) {
    for (const p of this.people.values()) p.on = false;
    this.worm = id;
    this.tell({ t: 'worm', id });
  }

  tell(what, but) {
    const text = JSON.stringify(what);
    for (const socket of this.people.keys()) {
      if (socket === but) continue;
      try {
        socket.send(text);
      } catch {
        // on its way out: `close` will say so
      }
    }
  }

  leave(socket, me) {
    if (!this.people.delete(socket)) return;
    this.tell({ t: 'out', id: me.id });
    if (this.worm === me.id) this.lead(0);
  }
}
