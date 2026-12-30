/** Seconds before one tries again to reach the others, longer each time. */
const AGAIN = [1, 2, 4, 8, 15] as const;
/** Milliseconds one waits for the first answer. */
const PATIENCE = 5000;
/** The room is full: no use trying again. */
const FULL = 4001;

export type Tie = 'reaching' | 'open' | 'lost' | 'full';

/** The line to those who share a desert (server/src/index.js). It mends itself when it breaks. */
export class Room {
  tie: Tie = 'reaching';
  onTie: ((tie: Tie) => void) | null = null;
  onMessage: ((message: { t: string }) => void) | null = null;
  private socket: WebSocket | null = null;
  private tries = 0;
  private timer = 0;
  private closed = false;
  private readonly waiting: (() => void)[] = [];

  /** `way`: what one asks the server for, each time anew. */
  constructor(private readonly server: string, private readonly way: () => string, private name: string) {
    this.reach();
  }

  private reach() {
    let socket: WebSocket;
    try {
      socket = new WebSocket(`${this.server}/${this.way()}`);
    } catch {
      return this.be('lost');
    }
    this.socket = socket;
    const late = window.setTimeout(() => socket.close(), PATIENCE);
    socket.onmessage = ({ data }) => {
      let message: { t: string };
      try {
        message = JSON.parse(String(data));
      } catch {
        return;
      }
      if (message?.t === 'hi') {
        clearTimeout(late);
        this.tries = 0;
        this.onMessage?.(message);
        this.be('open');
        this.say({ t: 'name', name: this.name });
      } else this.onMessage?.(message);
    };
    socket.onclose = ({ code }) => {
      clearTimeout(late);
      if (this.closed || this.socket !== socket) return;
      if (code === FULL) return this.be('full');
      this.be('lost');
      this.timer = window.setTimeout(() => this.reach(), 1000 * AGAIN[Math.min(this.tries++, AGAIN.length - 1)]);
    };
  }

  private be(tie: Tie) {
    this.tie = tie;
    this.waiting.splice(0).forEach((go) => go());
    this.onTie?.(tie);
  }

  /** The first answer, good or bad. */
  answer() {
    return this.tie === 'reaching' ? new Promise<void>((go) => this.waiting.push(go)) : Promise.resolve();
  }

  say(what: object) {
    // a line that chokes gets no more: old words would only come later
    if (this.socket?.readyState === WebSocket.OPEN && this.socket.bufferedAmount < 60000) this.socket.send(JSON.stringify(what));
  }

  leave() {
    this.closed = true;
    clearTimeout(this.timer);
    this.socket?.close();
    this.socket = null;
  }
}
