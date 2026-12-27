import { raw } from '../experience/core/files';
import type { Arms as Carried } from '../experience/arms/Arms';
import type { ArmKind } from '../experience/arms/kinds';
import type { Fallen } from '../experience/arms/Litter';
import type { Sounded } from '../experience/play/Guns';
import away from './arms/away.mp3';
import back from './arms/back.mp3';
import breaker from './arms/shot_breaker.mp3';
import cloth from './arms/cloth.mp3';
import draw from './arms/draw.mp3';
import empty from './arms/empty.mp3';
import free from './arms/free.mp3';
import home from './arms/home.mp3';
import latch from './arms/latch.mp3';
import needle from './arms/shot_needle.mp3';
import rack from './arms/rack.mp3';
import rattle from './arms/shot_rattle.mp3';
import shell from './arms/shell.mp3';
import slide from './arms/slide.mp3';
import snap from './arms/snap.mp3';
import thud from './arms/thud.mp3';
import wakes from './arms/wakes.mp3';
import whirl from './arms/whirl.mp3';

// Real shots, the pump of a real gun, a ratchet, a vise, a match: arms/SOURCES.md, production/web/take_arms_sound.mjs.

const FILES = { away, back, breaker, cloth, draw, empty, free, home, latch, needle, rack, rattle, shell, slide, snap, thud, wakes, whirl } as const;
type Name = keyof typeof FILES;
/** How loud each is in one's own hands, and in those of others next to one's ear; metres at which half of that is lost: how far each carries. */
const LOUD: Record<ArmKind, { own: number; other: number; half: number }> = {
  breaker: { own: 0.5, other: 0.75, half: 70 },
  needle: { own: 0.9, other: 1.35, half: 190 },
  rattle: { own: 0.34, other: 0.52, half: 42 },
};
/** What one's hands do to it: each thing has its own sound, already as loud as it is next to the others; louder or softer all at once. */
const HANDS = 0.9;
/** The lever of the needle after a shot: up, back and home, the ember that wakes, down; seconds after it. */
const CYCLE: readonly (readonly [Name, after: number])[] = [['latch', 0.32], ['rack', 0.5], ['wakes', 0.84], ['home', 0.96]];
/** What falls in the sand: how loud next to one's ear, metres at which half of that is lost; seconds between two of them at least. */
const FALLS: Record<Fallen, { name: Name; loud: number; half: number; apart: number }> = {
  shell: { name: 'shell', loud: 1.6, half: 3, apart: 0.05 },
  store: { name: 'thud', loud: 1.6, half: 4, apart: 0.1 },
};
/** Far away one hears it late, metres per second, and dull: what the air lets through, Hz, from right here to that far, metres. */
const AIR = { speed: 343, through: [16000, 420], far: 1500 } as const;
/** No more than this at once. */
const MOST = 28;

/** The arms people carry: each shot from where it is, and as late as it is far; one's own hands. */
export class Arms {
  private context: AudioContext | null = null;
  private out!: GainNode;
  private readonly sounds = new Map<Name, AudioBuffer>();
  private loading: Promise<void> | null = null;
  private playing = 0;
  /** when the last one fell, by the clock of the sound */
  private readonly fell: Record<Fallen, number> = { shell: -1, store: -1 };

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
    const hand = (name: Name, after = 0) => this.play(name, HANDS, 0.97 + 0.06 * Math.random(), HERE, 1, after);
    arms.onHandle = (what) => (what === 'cycle' ? CYCLE.forEach(([name, after]) => hand(name, after)) : hand(what));
    arms.onFalls = (what, heard) => {
      const { name, loud, half, apart } = FALLS[what];
      const now = this.context?.currentTime ?? 0;
      if (now - this.fell[what] < apart) return;
      this.fell[what] = now;
      this.play(name, loud * (0.6 + 0.4 * Math.random()), 0.92 + 0.16 * Math.random(), heard, half);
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
