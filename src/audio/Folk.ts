import type { Folk as People, Speaker } from '../experience/folk/Folk';
import type { Journey } from '../experience/play/Journey';

/** How many one hears at once, and from how near, metres; how loud one is from one step away; metres at which half of that is lost. */
const HEARS = { most: 3, near: 30, loud: 0.13, half: 6 } as const;
/** One syllable: seconds, and until the next one; now and then a breath, how often, seconds. */
const SPEAKS = { long: [0.09, 0.2], gap: [0.02, 0.07], breath: 0.13, rests: [0.25, 0.7] } as const;
/** What a mouth does to a voice for each vowel, Hz: no language, only that somebody speaks. */
const MOUTHS = [[310, 870], [430, 1950], [640, 1150], [520, 1720], [350, 2150], [570, 840]] as const;
/** Written so long before it is heard, seconds. */
const AHEAD = 0.25;
/** Hello: two notes, half tones over their voice, seconds; those who guard whistle it, Hz. */
const HELLO = { notes: [[3, 0.13], [-2, 0.3]], loud: 0.2, whistle: 1180 } as const;

const between = ([a, b]: readonly [number, number]) => a + (b - a) * Math.random();

/** The people of the rock: a murmur without words that comes from those who talk, and their hello. */
export class Folk {
  private context: AudioContext | null = null;
  private master!: GainNode;
  private hall!: AudioNode;
  private wanted = false;
  private heard: People | null = null;
  /** when each of them says the next syllable, seconds */
  private readonly next = new Map<number, number>();
  private ear = { x: 0, z: 0 };
  private right = { x: 1, z: 0 };

  /** `hall`: what its walls send back. */
  connect(c: AudioContext, out: AudioNode, hall: AudioNode) {
    this.context = c;
    this.master = new GainNode(c, { gain: this.wanted ? 1 : 0 });
    this.master.connect(out);
    this.hall = hall;
  }

  hear(on: boolean) {
    this.wanted = on;
    if (this.context) this.master.gain.setTargetAtTime(on ? 1 : 0, this.context.currentTime, on ? 0.2 : 0.06);
  }

  /** Once per picture. */
  update({ folk }: Journey, ear: Readonly<{ x: number; z: number }>, right: Readonly<{ x: number; z: number }>) {
    const c = this.context;
    if (!c || !folk || !this.wanted || c.state !== 'running') return;
    this.ear = { x: ear.x, z: ear.z };
    this.right = { x: right.x, z: right.z };
    if (this.heard !== folk) {
      this.heard = folk;
      folk.onGreet = (who, guards) => this.hello(who, guards);
    }
    for (const who of folk.speakers(ear.x, ear.z, HEARS.near).slice(0, HEARS.most)) {
      let t = Math.max(this.next.get(who.index) ?? 0, c.currentTime + 0.02);
      while (t < c.currentTime + AHEAD) {
        const long = between(SPEAKS.long);
        this.syllable(c, who, t, long);
        t += long + between(SPEAKS.gap) + (Math.random() < SPEAKS.breath ? between(SPEAKS.rests) : 0);
      }
      this.next.set(who.index, t);
    }
  }

  /** From where they are: how loud, how dull, on which side. */
  private place(c: AudioContext, { x, z }: Speaker) {
    const [dx, dz] = [x - this.ear.x, z - this.ear.z];
    const far = Math.hypot(dx, dz);
    const near = 2 ** (-Math.max(far - 2, 0) / HEARS.half);
    const dull = new BiquadFilterNode(c, { type: 'lowpass', frequency: 700 + 2600 * near });
    const side = new StereoPannerNode(c, { pan: far > 0.5 ? (0.7 * (dx * this.right.x + dz * this.right.z)) / far : 0 });
    dull.connect(side).connect(this.master);
    side.connect(this.hall);
    return { to: dull, near, over: () => side.disconnect() };
  }

  private syllable(c: AudioContext, who: Speaker, t: number, long: number) {
    const { to, near, over } = this.place(c, who);
    const note = who.voice * 2 ** ((3.5 * Math.random() - 1.5) / 12);
    const throat = new OscillatorNode(c, { type: 'sawtooth', frequency: note });
    throat.frequency.setValueAtTime(note, t);
    throat.frequency.linearRampToValueAtTime(note * (0.92 + 0.1 * Math.random()), t + long);
    const loud = HEARS.loud * near * who.speaks * (0.6 + 0.4 * Math.random());
    const mouth = new GainNode(c, { gain: 0 });
    mouth.gain.setValueAtTime(0, t);
    mouth.gain.linearRampToValueAtTime(loud, t + 0.03);
    mouth.gain.setTargetAtTime(0, t + 0.6 * long, 0.03);
    const vowel = MOUTHS[Math.floor(Math.random() * MOUTHS.length)];
    vowel.forEach((frequency, i) => throat.connect(new BiquadFilterNode(c, { type: 'bandpass', frequency, Q: i ? 9 : 5 })).connect(new GainNode(c, { gain: i ? 0.45 : 1 })).connect(mouth));
    mouth.connect(to);
    throat.start(t);
    throat.stop(t + long + 0.2);
    throat.onended = over;
  }

  private hello(who: Speaker, guards: boolean) {
    const c = this.context;
    if (!c || !this.wanted || c.state !== 'running') return;
    const { to, near, over } = this.place(c, who);
    const base = guards ? HELLO.whistle : who.voice;
    const throat = new OscillatorNode(c, { type: guards ? 'sine' : 'sawtooth', frequency: base });
    const mouth = new GainNode(c, { gain: 0 });
    let t = c.currentTime + 0.35; // the hand first
    const start = t;
    throat.frequency.setValueAtTime(base * 2 ** (HELLO.notes[0][0] / 12), t);
    for (const [note, long] of HELLO.notes) {
      throat.frequency.setTargetAtTime(base * 2 ** (note / 12), t, 0.025);
      mouth.gain.setTargetAtTime(HELLO.loud * near * (guards ? 0.35 : 1), t, 0.02);
      mouth.gain.setTargetAtTime(0, t + 0.7 * long, 0.035);
      t += long;
    }
    if (guards) throat.connect(mouth);
    else MOUTHS[2].forEach((frequency, i) => throat.connect(new BiquadFilterNode(c, { type: 'bandpass', frequency, Q: i ? 8 : 4 })).connect(new GainNode(c, { gain: i ? 0.4 : 1 })).connect(mouth));
    mouth.connect(to);
    throat.start(start);
    throat.stop(t + 0.3);
    throat.onended = over;
  }
}
