import type { Guns, Sounded, Struck } from '../experience/play/Guns';
import { raw } from '../experience/core/files';
import blow from './martinet/blow.mp3';
import shot from './martinet/gun.mp3';
import echo from './martinet/guns.mp3';
import clang from './sand/clang.mp3';
import thud from './sand/thud.mp3';

// Real cannons, and what is left of a craft, put together by Blender: martinet/SOURCES.md. Real iron, real sand:
// production/web/make_sand_sound.py.

const FILES = { shot, echo, blow, thud, clang } as const;
type Name = keyof typeof FILES;
/** What a bolt that ends there sounds like: which one, how loud, how much faster, and higher, than it was made. */
const ENDS: Record<Struck, readonly [Name, loud: number, rate: number]> = {
  sand: ['thud', 0.75, 1],
  stone: ['clang', 0.6, 0.72],
  iron: ['clang', 0.9, 0.6],
  worm: ['thud', 0.9, 0.7],
  craft: ['clang', 0.85, 1],
  body: ['thud', 0.6, 1.5],
  wreck: ['blow', 1.25, 1],
  crash: ['thud', 1.5, 0.45],
  falls: ['thud', 0.8, 0.8],
};
/** How loud one's own guns are, and those of the others next to one's ear; metres at which half of that is lost. */
const LOUD = { own: 0.34, other: 0.6, half: 130 } as const;
/** Eight of them a second must stay eight: after so many seconds each makes room for the next one, that quickly, down to that share of it. */
const ROOM = { after: 0.06, dies: 0.08, left: 0.12 } as const;
/** One's own guns fall silent, and the desert answers; then one's shells come down: so many seconds after the last shot, from that second of the recording on, how loud. */
const ANSWER = { after: 0.17, from: 0.6, loud: 0.5 } as const;
/** Far away one hears it late, metres per second, and dull: what the air lets through, Hz, from right here to that far, metres. */
const AIR = { speed: 343, through: [16000, 420], far: 1800 } as const;
/** No more than this at once. */
const MOST = 26;

/** The guns of the ornithopters, and what their bolts meet: each from where it is, and as late as it is far. */
export class Shots {
  private context: AudioContext | null = null;
  private out!: GainNode;
  private readonly sounds = new Map<Name, AudioBuffer>();
  private loading: Promise<void> | null = null;
  private playing = 0;
  /** what the desert answers to the last shot so far, and when: the clock of the sound */
  private answer: { source: AudioBufferSourceNode; gain: GainNode; at: number } | null = null;

  connect(c: AudioContext, out: AudioNode) {
    this.context = c;
    this.out = c.createGain();
    this.out.connect(out);
  }

  /** One is in the open desert; pauses, or goes back to the guided visit. */
  hear(on: boolean) {
    if (!this.context) return;
    this.out.gain.setTargetAtTime(on ? 1 : 0, this.context.currentTime, 0.08);
    if (on) void this.load();
  }

  /** From now on one hears those. */
  follow(guns: Guns) {
    guns.onShot = (heard) => {
      this.play('shot', heard.mine ? LOUD.own : LOUD.other, 0.95 + 0.1 * Math.random(), heard);
      if (heard.mine) this.dies();
    };
    guns.onStrike = (what, heard) => {
      const [name, loud, rate] = ENDS[what];
      this.play(name, loud, rate * (0.9 + 0.2 * Math.random()), heard);
    };
  }

  private load() {
    return (this.loading ??= (async () => {
      const all = Object.entries(FILES).map(async ([name, file]) => this.sounds.set(name as Name, await this.context!.decodeAudioData(await raw(file, true))));
      for (const one of await Promise.allSettled(all)) if (one.status === 'rejected') console.warn('Not heard of the guns:', one.reason);
    })());
  }

  private play(name: Name, loud: number, rate: number, { away, side, mine }: Sounded) {
    const c = this.context;
    if (!c || c.state !== 'running') return;
    void this.load(); // the sound may have come after the desert
    const buffer = this.sounds.get(name);
    if (!buffer || this.playing >= MOST) return;
    const far = mine && name === 'shot' ? 0 : away;
    const source = new AudioBufferSourceNode(c, { buffer, playbackRate: rate });
    const [low, high] = [AIR.through[1], AIR.through[0]];
    const air = new BiquadFilterNode(c, { type: 'lowpass', frequency: high * (low / high) ** Math.min(far / AIR.far, 1), Q: 0.4 });
    const gain = new GainNode(c, { gain: loud / (1 + far / LOUD.half) });
    const place = new StereoPannerNode(c, { pan: 0.8 * side * Math.min(far / 25, 1) });
    source.connect(air).connect(gain).connect(place).connect(this.out);
    const at = c.currentTime + far / AIR.speed;
    if (name === 'shot') gain.gain.setTargetAtTime(ROOM.left * gain.gain.value, at + ROOM.after, ROOM.dies);
    source.start(at);
    this.playing++;
    source.onended = () => {
      this.playing--;
      place.disconnect();
    };
  }

  /** The last shot of one's own guns, unless another one comes. */
  private dies() {
    const c = this.context;
    const buffer = this.sounds.get('echo');
    if (!c || !buffer) return;
    const now = c.currentTime;
    if (this.answer) {
      const { source, gain, at } = this.answer;
      if (at > now) source.stop();
      else {
        gain.gain.setTargetAtTime(0, Math.max(now, at + 0.08), 0.03);
        source.stop(now + 0.3);
      }
    }
    const at = now + ANSWER.after;
    const gain = new GainNode(c, { gain: 0 });
    gain.gain.setValueAtTime(0, at).linearRampToValueAtTime(ANSWER.loud, at + 0.08);
    const source = new AudioBufferSourceNode(c, { buffer });
    source.connect(gain).connect(this.out);
    source.start(at, ANSWER.from);
    this.answer = { source, gain, at };
    source.onended = () => gain.disconnect();
  }
}
