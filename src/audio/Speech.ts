/** A voice carries whole that far, metres, less and less beyond, and not at all from there on; how fast it fades. */
const CARRIES = { whole: 12, lost: 260, fades: 0.6 };
/** What is left of it: the highest of its tones, Hz, close by and at the end; how loud it is next to the desert, which gives way to it by so much. */
const TONES = { near: 14000, far: 1700 };
const LOUD = 1.6;
const YIELDS = 0.45;
/**
 * What is a voice, dB: nothing under the first is, the second is as loud as one speaks; it stands out by so much from what
 * is always there, a fan, a street, which is learnt that fast, dB per second. How fast it rises, and dies away, per second.
 */
const VOICE = { least: -46, most: -14, over: 9, learns: 2, rises: 22, falls: 2.6 };
/** From there on, 0..1, someone is seen to speak. */
const SPEAKS = 0.12;
/** The key let go sooner than this, milliseconds: the microphone stays open until the next touch. */
const TAP = 280;
/** Milliseconds after which a closed microphone is given back to the machine: until then the next word loses nothing. */
const KEPT = 10000;

const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const ease = (dt: number, speed: number) => 1 - Math.exp(-dt * speed);

/** How much of a voice is left that far away, metres, 0..1. */
export const carried = (away: number) => (CARRIES.whole / Math.max(away, CARRIES.whole)) ** CARRIES.fades * (1 - smooth(0.5 * CARRIES.lost, CARRIES.lost, away));
/** Farther than this, metres, nobody hears anyone; from there one gets ready to. */
export const HEARING = { lost: CARRIES.lost, near: 1.6 * CARRIES.lost } as const;

/** How loud someone speaks, 0..1. */
class Ear {
  level = 0;
  private always = VOICE.least;
  private readonly heard: Float32Array<ArrayBuffer>;
  private readonly ear: AnalyserNode;

  constructor(c: AudioContext, private readonly from: AudioNode) {
    this.ear = new AnalyserNode(c, { fftSize: 2048 });
    this.heard = new Float32Array(this.ear.fftSize);
    from.connect(this.ear);
  }

  step(dt: number, open = true) {
    let now = -120;
    if (open) {
      this.ear.getFloatTimeDomainData(this.heard);
      let sum = 0;
      for (const v of this.heard) sum += v * v;
      now = 10 * Math.log10(sum / this.heard.length + 1e-12);
      this.always = Math.max(now < this.always ? now : this.always + VOICE.learns * dt, -90);
    }
    const least = Math.max(VOICE.least, this.always + VOICE.over);
    const loud = now < least ? 0 : 0.25 + 0.75 * clamp((now - least) / (VOICE.most - least));
    this.level += (loud - this.level) * ease(dt, loud > this.level ? VOICE.rises : VOICE.falls);
    if (this.level < 0.01) this.level = 0;
  }

  close() {
    this.from.disconnect();
  }
}

interface Other {
  ear: Ear;
  dull: BiquadFilterNode;
  loud: GainNode;
  place: StereoPannerNode;
  /** Chrome only lets a voice from afar through once something plays it */
  plays: HTMLAudioElement;
}

export type Mic = 'off' | 'asks' | 'open';
/** Why it stays closed: nobody allows it, there is none. */
export type Deaf = 'refused' | 'none';

/**
 * The voices of those who share a desert. One's own, while the microphone is open: closed until one asks for it, and
 * given back soon after. Those of the others, where they are: close by one hears them well, far away not at all.
 */
export class Speech {
  mic: Mic = 'off';
  onMic: ((mic: Mic) => void) | null = null;
  onDeaf: ((why: Deaf) => void) | null = null;
  /** the visitor has allowed it before: it opens without a question */
  allowed = false;
  private stream: MediaStream | null = null;
  private own: Ear | null = null;
  private context: AudioContext | null = null;
  private out: AudioNode | null = null;
  private world: GainNode | null = null;
  private readonly others = new Map<number, Other>();
  private wanted = false;
  /** the machine is about to lend it */
  private opening = false;
  private rests = 0;
  /** when the key went down, milliseconds; it closes what was open; never: something else opened it, and no key closes it by coming up */
  private pressed = { at: Infinity, ends: false };

  /** `world`: what gives way to a voice. */
  connect(c: AudioContext, out: AudioNode, world: GainNode) {
    [this.context, this.out, this.world] = [c, out, world];
  }

  /** Whether it will have to ask. */
  async learn() {
    try {
      const state = await navigator.permissions.query({ name: 'microphone' as PermissionName });
      const look = () => (this.allowed = state.state === 'granted');
      state.onchange = look;
      look();
    } catch {
      // not every browser tells: it asks, once
    }
  }

  /** How loud one speaks, 0..1. */
  get level() {
    return this.own?.level ?? 0;
  }
  /** One's voice, for the others. */
  get voice() {
    return this.mic === 'open' ? (this.stream?.getAudioTracks()[0] ?? null) : null;
  }
  /** Someone speaks, and one hears it. */
  speaks(id: number) {
    const other = this.others.get(id);
    return other !== undefined && other.ear.level > SPEAKS && other.loud.gain.value > 0.02;
  }
  /** One speaks oneself. */
  get speaking() {
    return this.level > SPEAKS;
  }

  /** The key goes down: it is open as long as it is held, or, after a short touch, until the next one. */
  press(at: number) {
    const ends = this.wanted;
    if (!ends) void this.open();
    this.pressed = { at, ends };
  }
  letGo(at: number) {
    if (this.wanted && (this.pressed.ends || at - this.pressed.at > TAP)) this.shut();
  }
  toggle() {
    if (this.wanted) this.shut();
    else void this.open();
  }

  /** It opens, and stays so. */
  async open() {
    this.wanted = true;
    this.pressed = { at: Infinity, ends: false };
    clearTimeout(this.rests);
    if (this.opening) return;
    if (!this.stream?.getAudioTracks().some((t) => t.readyState === 'live')) {
      this.opening = true;
      if (!this.allowed) this.be('asks');
      this.session('play-and-record');
      try {
        this.take(await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }));
        this.allowed = true;
      } catch (e) {
        this.wanted = false;
        this.giveBack();
        this.be('off');
        const name = e instanceof DOMException ? e.name : '';
        return this.onDeaf?.(name === 'NotAllowedError' || name === 'SecurityError' ? 'refused' : 'none');
      } finally {
        this.opening = false;
      }
      if (!this.wanted) return this.shut();
    }
    this.stream!.getAudioTracks().forEach((t) => (t.enabled = true));
    this.be('open');
  }

  /** Nothing is heard of one any more; `now`: the microphone goes back to the machine at once. */
  shut(now = false) {
    this.wanted = false;
    clearTimeout(this.rests);
    if (this.opening) return; // once it is there, it is closed
    this.stream?.getAudioTracks().forEach((t) => (t.enabled = false));
    this.be('off');
    if (now) this.giveBack();
    else this.rests = window.setTimeout(() => this.giveBack(), KEPT);
  }

  private be(mic: Mic) {
    if (mic === this.mic) return;
    this.mic = mic;
    this.onMic?.(mic);
  }

  private take(stream: MediaStream) {
    this.stream = stream;
    // pulled out, or taken back by the browser
    stream.getAudioTracks().forEach((t) => (t.onended = () => this.stream === stream && this.shut(true)));
    if (this.context) this.own = new Ear(this.context, this.context.createMediaStreamSource(stream));
  }

  private giveBack() {
    this.stream?.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
    this.own?.close();
    this.stream = this.own = null;
    this.session('playback');
  }

  /** What a phone is told of the sound of the page: with a microphone, or without. */
  private session(type: 'playback' | 'play-and-record') {
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = type;
  }

  /** Someone can be heard from now on. */
  hear(id: number, stream: MediaStream) {
    this.lose(id);
    const { context: c, out } = this;
    if (!c || !out) return;
    const from = c.createMediaStreamSource(stream);
    const dull = new BiquadFilterNode(c, { type: 'lowpass', frequency: TONES.near, Q: 0.4 });
    const loud = new GainNode(c, { gain: 0 });
    const place = new StereoPannerNode(c);
    const plays = new Audio();
    plays.muted = true;
    plays.srcObject = stream;
    void plays.play().catch(() => undefined);
    const ear = new Ear(c, from);
    from.connect(dull).connect(loud).connect(place).connect(out);
    this.others.set(id, { ear, dull, loud, place, plays });
  }

  lose(id: number) {
    const other = this.others.get(id);
    if (!other) return;
    this.others.delete(id);
    other.ear.close();
    other.place.disconnect();
    other.plays.srcObject = null;
  }

  /** Where they are: how far, metres; on which side, -1..1. */
  place(id: number, away: number, side: number) {
    const [other, c] = [this.others.get(id), this.context];
    if (!other || !c) return;
    const left = carried(away);
    other.loud.gain.setTargetAtTime(LOUD * left, c.currentTime, 0.08);
    other.dull.frequency.setTargetAtTime(TONES.far * (TONES.near / TONES.far) ** Math.sqrt(1 - clamp(away / CARRIES.lost)), c.currentTime, 0.08);
    // beside one there is no side
    other.place.pan.setTargetAtTime(0.7 * side * smooth(1, 8, away), c.currentTime, 0.08);
  }

  /** Once per picture. */
  step(dt: number) {
    this.own?.step(dt, this.mic === 'open');
    let most = 0;
    for (const { ear, loud } of this.others.values()) {
      ear.step(dt);
      most = Math.max(most, ear.level > SPEAKS ? Math.min(loud.gain.value / LOUD, 1) : 0);
    }
    if (this.context) this.world?.gain.setTargetAtTime(1 - YIELDS * smooth(0, 0.4, most), this.context.currentTime, most > 0 ? 0.12 : 0.6);
  }

  /** One leaves the others. */
  rest() {
    this.shut(true);
    for (const id of [...this.others.keys()]) this.lose(id);
    if (this.context) this.world?.gain.setTargetAtTime(1, this.context.currentTime, 0.3);
  }
}
