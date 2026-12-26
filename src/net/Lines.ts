/** Whom one asks how one can be reached from outside; nothing that is said goes through it. */
const ASKED: RTCIceServer[] = [{ urls: 'stun:stun.cloudflare.com:3478' }];
/** Milliseconds for which the ways to reach one are gathered, to tell several at once; for a line to open; before one that did not is tried again, longer each time. */
const GATHERS = 120;
const PATIENCE = 15000;
const AGAIN = [3000, 8000, 20000] as const;
/** Bits per second of a voice. */
const FINE = 32000;
/** Letters of a description, of a way to reach someone; how many of those at once: nothing longer is believed. */
const LONG = { all: 9000, way: 400, ways: 24 };

/** What two people tell each other through the room to open a line between them: whom it is for, which try, how one speaks, how one is reached. */
export interface Note {
  to: number;
  n: number;
  d?: string;
  c?: string[];
}

/** Someone one may speak with: a line is worth having; they are to hear one. */
export interface Peer {
  id: number;
  near: boolean;
  hears: boolean;
}

interface Line {
  pc: RTCPeerConnection;
  n: number;
  /** what carries one's voice; what it carries now */
  mouth: RTCRtpSender | null;
  carries: MediaStreamTrack | null;
  /** ways to reach one, not told yet; ways to reach them, too early */
  mine: string[];
  theirs: string[];
  told: number;
  late: number;
  /** their description is known */
  known: boolean;
}

const believed = (v: unknown): v is Note => {
  const { n, d, c } = (v ?? {}) as Partial<Note>;
  if (typeof n !== 'number' || (d !== undefined && (typeof d !== 'string' || d.length > LONG.all))) return false;
  return c === undefined || (Array.isArray(c) && c.length <= LONG.ways && c.every((w) => typeof w === 'string' && w.length <= LONG.way));
};

/**
 * Voices go straight from one to the other: the server never hears them. So each learns the internet address of the other,
 * and a line is only made between two who have both opened their microphone (`welcome`). Of two people, the one who came first opens the
 * line, the other answers; it is made once, both ways, and stays silent as long as nobody speaks into it.
 */
export class Lines {
  onSay: ((note: Note) => void) | null = null;
  /** whether a line may be made with them: it shows each the internet address of the other */
  welcome: (id: number) => boolean = () => false;
  onVoice: ((id: number, voice: MediaStream) => void) | null = null;
  onEnd: ((id: number) => void) | null = null;
  /** one's own voice, while the microphone is open */
  voice: MediaStreamTrack | null = null;
  private me = 0;
  private count = 0;
  private readonly lines = new Map<number, Line>();
  /** when a line that failed may be tried again, and how often it was */
  private readonly failed = new Map<number, { at: number; times: number }>();

  /** Once per picture: who is there. Whoever is not in the list is gone. */
  follow(me: number, peers: readonly Peer[]) {
    if (me !== this.me) this.rest();
    this.me = me;
    for (const id of this.lines.keys()) if (!peers.some((p) => p.id === id)) this.drop(id);
    for (const { id, near, hears } of peers) {
      const line = this.lines.get(id);
      if (line) this.speak(line, hears ? this.voice : null);
      else if (near && me < id && performance.now() > (this.failed.get(id)?.at ?? 0)) void this.call(id);
    }
  }

  /** Someone answers, or calls. */
  hear(id: number, note: unknown) {
    if (!believed(note) || note.to !== this.me || !this.welcome(id)) return;
    const { n, d, c } = note;
    if (this.me > id && d !== undefined && this.lines.get(id)?.n !== n) void this.answer(id, n, d);
    const line = this.lines.get(id);
    if (!line || line.n !== n) return;
    if (this.me < id && d !== undefined && !line.known) void this.learn(id, line, 'answer', d);
    if (!c) return;
    if (line.known) this.reach(line, c);
    else if (line.theirs.length < LONG.ways) line.theirs.push(...c);
  }

  /** How many are open. */
  get open() {
    return [...this.lines.values()].filter((l) => l.pc.connectionState === 'connected').length;
  }

  private make(id: number, n: number) {
    this.drop(id);
    const pc = new RTCPeerConnection({ iceServers: ASKED });
    const line: Line = { pc, n, mouth: null, carries: null, mine: [], theirs: [], told: 0, late: 0, known: false };
    this.lines.set(id, line);
    line.late = window.setTimeout(() => this.fail(id, line), PATIENCE);
    pc.ontrack = ({ track }) => track.kind === 'audio' && this.lines.get(id) === line && this.onVoice?.(id, new MediaStream([track]));
    pc.onicecandidate = ({ candidate }) => {
      if (!candidate?.candidate) return;
      line.mine.push(candidate.candidate);
      line.told ||= window.setTimeout(() => {
        line.told = 0;
        if (this.lines.get(id) === line) this.onSay?.({ to: id, n, c: line.mine.splice(0, LONG.ways) });
      }, GATHERS);
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        clearTimeout(line.late);
        this.failed.delete(id);
      } else if (pc.connectionState === 'failed') this.fail(id, line);
    };
    return line;
  }

  private async call(id: number) {
    const line = this.make(id, ++this.count);
    const { pc } = line;
    try {
      line.mouth = pc.addTransceiver('audio', { direction: 'sendrecv' }).sender;
      await pc.setLocalDescription();
      this.onSay?.({ to: id, n: line.n, d: pc.localDescription!.sdp });
    } catch (e) {
      this.fail(id, line, e);
    }
  }

  private async answer(id: number, n: number, d: string) {
    const line = this.make(id, n);
    const { pc } = line;
    if (!(await this.learn(id, line, 'offer', d))) return;
    try {
      const [way] = pc.getTransceivers();
      if (!way) return this.fail(id, line);
      way.direction = 'sendrecv';
      line.mouth = way.sender;
      await pc.setLocalDescription();
      this.onSay?.({ to: id, n, d: pc.localDescription!.sdp });
    } catch (e) {
      this.fail(id, line, e);
    }
  }

  private async learn(id: number, line: Line, type: 'offer' | 'answer', sdp: string) {
    try {
      await line.pc.setRemoteDescription({ type, sdp });
      line.known = true;
      this.reach(line, line.theirs.splice(0));
      return true;
    } catch (e) {
      this.fail(id, line, e);
      return false;
    }
  }

  private reach({ pc }: Line, ways: readonly string[]) {
    // there is one thing only on the line; a way that leads nowhere is no loss
    for (const candidate of ways) pc.addIceCandidate({ candidate, sdpMLineIndex: 0 }).catch(() => undefined);
  }

  private speak(line: Line, voice: MediaStreamTrack | null) {
    const { mouth } = line;
    if (!mouth || line.carries === voice || line.pc.connectionState !== 'connected') return;
    line.carries = voice;
    mouth.replaceTrack(voice).then(() => {
      if (!voice) return;
      const how = mouth.getParameters();
      if (!how.encodings?.length) return;
      how.encodings[0].maxBitrate = FINE;
      return mouth.setParameters(how);
    }).catch((e: unknown) => console.warn(e));
  }

  private fail(id: number, line: Line, why?: unknown) {
    if (this.lines.get(id) !== line) return;
    if (why) console.warn(why);
    const times = this.failed.get(id)?.times ?? 0;
    this.failed.set(id, { at: performance.now() + AGAIN[Math.min(times, AGAIN.length - 1)], times: times + 1 });
    this.drop(id);
  }

  private drop(id: number) {
    const line = this.lines.get(id);
    if (!line) return;
    this.lines.delete(id);
    clearTimeout(line.late);
    clearTimeout(line.told);
    line.pc.ontrack = line.pc.onicecandidate = line.pc.onconnectionstatechange = null;
    line.pc.close();
    this.onEnd?.(id);
  }

  /** Nobody is there any more. */
  rest() {
    for (const id of [...this.lines.keys()]) this.drop(id);
    this.failed.clear();
    this.me = 0;
  }
}
