import type { Guns, Sounded, Struck } from '../experience/play/Guns';
import { raw } from '../experience/core/files';
import clang from './sand/clang.mp3';
import shot from './sand/shot.mp3';
import thud from './sand/thud.mp3';
import wreck from './sand/wreck.mp3';

// A real cannon, real iron, real sand: production/web/make_sand_sound.py.

const FILES = { shot, thud, clang, wreck } as const;
type Name = keyof typeof FILES;
/** What a bolt that ends there sounds like: which one, how loud, how much faster, and higher, than it was made. */
const ENDS: Record<Struck, readonly [Name, loud: number, rate: number]> = {
  sand: ['thud', 0.75, 1],
  stone: ['clang', 0.6, 0.72],
  iron: ['clang', 0.9, 0.6],
  worm: ['thud', 0.9, 0.7],
  craft: ['clang', 0.85, 1],
  body: ['thud', 0.6, 1.5],
  wreck: ['wreck', 1.1, 1],
  crash: ['thud', 1.5, 0.45],
  falls: ['thud', 0.8, 0.8],
};
/** How loud one's own guns are, and those of the others next to one's ear; metres at which half of that is lost. */
const LOUD = { own: 0.42, other: 0.75, half: 130 } as const;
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
    guns.onShot = (heard) => this.play('shot', heard.mine ? LOUD.own : LOUD.other, 0.95 + 0.1 * Math.random(), heard);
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
    source.start(c.currentTime + far / AIR.speed);
    this.playing++;
    source.onended = () => {
      this.playing--;
      place.disconnect();
    };
  }
}
