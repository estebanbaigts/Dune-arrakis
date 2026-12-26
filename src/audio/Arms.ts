import { raw } from '../experience/core/files';
import type { Arms as Carried, Handled } from '../experience/arms/Arms';
import type { ArmKind } from '../experience/arms/kinds';
import type { Sounded } from '../experience/play/Guns';
import breaker from './sand/breaker.mp3';
import home from './sand/home.mp3';
import latch from './sand/latch.mp3';
import needle from './sand/needle.mp3';
import rack from './sand/rack.mp3';
import rattle from './sand/rattle.mp3';
import sling from './sand/sling.mp3';
import wakes from './sand/wakes.mp3';
import whirl from './sand/whirl.mp3';

// Real iron, a real cannon played faster, sand: production/web/make_sand_sound.py.

const FILES = { breaker, needle, rattle, latch, sling, home, rack, wakes, whirl } as const;
type Name = keyof typeof FILES;
/** How loud each is in one's own hands, and in those of others next to one's ear; metres at which half of that is lost: how far each carries. */
const LOUD: Record<ArmKind, { own: number; other: number; half: number }> = {
  breaker: { own: 0.4, other: 0.6, half: 70 },
  needle: { own: 0.62, other: 0.95, half: 190 },
  rattle: { own: 0.3, other: 0.46, half: 42 },
};
/** What one's hands do to it: which sounds, seconds after, how loud, how much faster, and higher, than they were made. */
const HANDS: Record<Handled, readonly (readonly [Name, after: number, loud: number, rate: number])[]> = {
  draw: [['sling', 0, 0.4, 1]],
  away: [['sling', 0, 0.3, 0.86]],
  cloth: [['sling', 0, 0.16, 1.25]],
  // what holds it lets go; it slides out; a full one is struck home
  free: [['latch', 0, 0.36, 1.25]],
  slide: [['rack', 0, 0.26, 0.8]],
  home: [['home', 0, 0.62, 1]],
  // pulled back, let go; the ember wakes; the wheel is set spinning
  back: [['rack', 0, 0.42, 1]],
  snap: [['home', 0, 0.42, 1.5], ['latch', 0.01, 0.4, 1.35]],
  wakes: [['wakes', 0, 0.3, 1]],
  whirl: [['whirl', 0, 0.42, 1]],
  empty: [['latch', 0, 0.24, 1.9]],
  // the lever: up and back, home and down
  cycle: [['latch', 0.27, 0.3, 1.3], ['rack', 0.42, 0.4, 1.12], ['home', 0.8, 0.34, 1.6], ['latch', 0.92, 0.36, 1.1], ['wakes', 0.7, 0.2, 1.2]],
};
/** Far away one hears it late, metres per second, and dull: what the air lets through, Hz, from right here to that far, metres. */
const AIR = { speed: 343, through: [16000, 420], far: 1500 } as const;
/** No more than this at once. */
const MOST = 22;

/** The arms people carry: each shot from where it is, and as late as it is far; one's own hands. */
export class Arms {
  private context: AudioContext | null = null;
  private out!: GainNode;
  private readonly sounds = new Map<Name, AudioBuffer>();
  private loading: Promise<void> | null = null;
  private playing = 0;

  connect(c: AudioContext, out: AudioNode) {
    this.context = c;
    this.out = c.createGain();
    this.out.gain.value = 0;
    this.out.connect(out);
  }

  /** One is in the open desert; pauses, or goes back to the guided visit. */
  hear(on: boolean) {
    if (!this.context) return;
    this.out.gain.setTargetAtTime(on ? 1 : 0, this.context.currentTime, 0.08);
    if (on) void this.load();
  }

  /** From now on one hears those. */
  follow(arms: Carried) {
    arms.onShot = (kind, heard) => {
      const { own, other, half } = LOUD[kind];
      this.play(kind, heard.mine ? own : other, 0.95 + 0.1 * Math.random(), heard, half);
    };
    arms.onHandle = (what) => {
      for (const [name, after, loud, rate] of HANDS[what]) this.play(name, loud, rate * (0.97 + 0.06 * Math.random()), HERE, 1, after);
    };
  }

  private load() {
    return (this.loading ??= (async () => {
      const all = Object.entries(FILES).map(async ([name, file]) => this.sounds.set(name as Name, await this.context!.decodeAudioData(await raw(file, true))));
      for (const one of await Promise.allSettled(all)) if (one.status === 'rejected') console.warn('Not heard of the arms:', one.reason);
    })());
  }

  private play(name: Name, loud: number, rate: number, { away, side, mine }: Sounded, half: number, after = 0) {
    const c = this.context;
    if (!c || c.state !== 'running') return;
    void this.load(); // the sound may have come after the desert
    const buffer = this.sounds.get(name);
    if (!buffer || this.playing >= MOST) return;
    const far = mine ? 0 : away;
    const source = new AudioBufferSourceNode(c, { buffer, playbackRate: rate });
    const [high, low] = AIR.through;
    const air = new BiquadFilterNode(c, { type: 'lowpass', frequency: high * (low / high) ** Math.min(far / AIR.far, 1), Q: 0.4 });
    const gain = new GainNode(c, { gain: loud / (1 + far / half) });
    const place = new StereoPannerNode(c, { pan: 0.8 * side * Math.min(far / 25, 1) });
    source.connect(air).connect(gain).connect(place).connect(this.out);
    source.start(c.currentTime + after + far / AIR.speed);
    this.playing++;
    source.onended = () => {
      this.playing--;
      place.disconnect();
    };
  }
}

/** In one's own hands. */
const HERE: Sounded = { away: 0, side: 0, mine: true };
