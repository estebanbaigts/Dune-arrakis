// The deserts that people share. Whoever opens the same link is in the same room, and what one says there reaches all the
// others. The server knows nothing of the desert: it says who is there, gives each a place, and decides one thing only,
// who leads the worm. Nothing is ever kept: a room exists as long as someone is in it.
//
//   wss://<host>/room/<code>
//
// What it says: { t: 'hi', you, who: [[id, place, name]], worm } on the way in; { t: 'in', id, place, name }, { t: 'out', id };
// { t: 'worm', id } whoever leads it from now on, 0: nobody. Everything else goes from one to the others, `id` added.
// What it understands: { t: 'name', name }; { t: 'worm', take } to lead it, or to let it go. `on`, in what the one who leads
// it says: they are on its back, and nobody takes it from them.

/** People in one desert; letters of a message, and of the longest one: all of the way of a worm; messages per second one may send, and at once. */
const MOST = 8;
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

const named = (name) => (typeof name === 'string' ? name.replace(/[\p{C}<>]/gu, '').trim().slice(0, 18) : '');

export default {
  async fetch(request, env) {
    const [, room, code] = new URL(request.url).pathname.split('/');
    if (room !== 'room' || !CODE.test(code ?? '')) return new Response('No desert here', { status: 404 });
    if (!DOORS.test(request.headers.get('Origin') ?? '')) return new Response('Not from here', { status: 403 });
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('A websocket is needed', { status: 426 });
    // one address does not knock without end: it would use up the day of everyone (wrangler.jsonc says how often)
    const from = request.headers.get('CF-Connecting-IP') ?? '';
    if (env.KNOCKS && !(await env.KNOCKS.limit({ key: from })).success) return new Response('Too often', { status: 429 });
    return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
  },
};

export class Room {
  constructor() {
    /** socket → { id, place, name, left, at, heard, on } */
    this.people = new Map();
    this.count = 0;
    this.worm = 0;
  }

  async fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    server.accept();
    if (this.people.size >= MOST) {
      server.close(4001, 'full');
      return new Response(null, { status: 101, webSocket: client });
    }
    const taken = new Set([...this.people.values()].map((p) => p.place));
    const place = Array.from({ length: MOST }, (_, i) => i).find((i) => !taken.has(i));
    const me = { id: ++this.count, place, name: '', left: RATE.atOnce, at: Date.now(), heard: Date.now(), on: false, over: 0 };
    server.send(JSON.stringify({ t: 'hi', you: me.id, place, who: [...this.people.values()].map((p) => [p.id, p.place, p.name]), worm: this.worm }));
    this.people.set(server, me);
    this.tell({ t: 'in', id: me.id, place, name: '' }, server);
    server.addEventListener('message', ({ data }) => this.hear(server, me, data));
    const gone = () => this.leave(server, me);
    server.addEventListener('close', gone);
    server.addEventListener('error', gone);
    return new Response(null, { status: 101, webSocket: client });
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
