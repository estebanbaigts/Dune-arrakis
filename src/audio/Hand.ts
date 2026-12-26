import type { Journey } from '../experience/play/Journey';
import { raw } from '../experience/core/files';
import amber from './sand/amber.mp3';
import rake from './sand/rake.mp3';

// Real sand, real iron made as light as a scale of spice: production/web/make_sand_sound.py.

/** They repeat themselves exactly after so many seconds, from that second of their file on. */
const LOOP = { turn: 5, start: 0.2 } as const;
/** How loud: the fingers in the sand, the spice they gather, at so many grams per second. */
const LOUD = { rake: 0.5, amber: 0.16, rich: 5 } as const;
/** A slow hand is heard lower than a fast one. */
const RATE = [0.72, 1.12] as const;

type Loop = { source: AudioBufferSourceNode; gain: GainNode };

/** A hand in the spice, from as close as one looks at it. */
export class Hand {
  private context: AudioContext | null = null;
  private master!: GainNode;
  private side!: StereoPannerNode;
  private loops: { rake: Loop; amber: Loop } | null = null;
  private loading: Promise<void> | null = null;
  private wanted = false;
  private had = 0;
  private before = 0;

  connect(c: AudioContext, out: AudioNode) {
    this.context = c;
    this.master = new GainNode(c, { gain: this.wanted ? 1 : 0 });
    this.side = new StereoPannerNode(c);
    this.side.connect(this.master).connect(out);
  }

  /** The visitor is in the open desert; pauses, or goes back to the guided visit. */
  hear(on: boolean) {
    this.wanted = on;
    if (this.context) this.master.gain.setTargetAtTime(on ? 1 : 0, this.context.currentTime, on ? 0.1 : 0.05);
  }

  private load() {
    return (this.loading ??= (async () => {
      const c = this.context!;
      const loop = async (file: string): Promise<Loop> => {
        const source = new AudioBufferSourceNode(c, { buffer: await c.decodeAudioData(await raw(file, true)), loop: true, loopStart: LOOP.start, loopEnd: LOOP.start + LOOP.turn });
        const gain = new GainNode(c, { gain: 0 });
        source.connect(gain).connect(this.side);
        source.start(0, LOOP.start);
        return { source, gain };
      };
      const [a, b] = await Promise.all([loop(rake), loop(amber)]);
      this.loops = { rake: a, amber: b };
    })().catch((e: unknown) => console.warn('Not heard of the spice:', e)));
  }

  /** Once per picture. */
  update({ gather, report: r }: Journey) {
    const c = this.context;
    if (!c || !this.wanted || c.state !== 'running') return;
    // it arrives as one walks onto the spice
    if (r.rich !== null || gather.grip !== 'none') void this.load();
    const t = c.currentTime;
    const got = Math.max(r.got - this.had, 0) / Math.max(t - this.before, 0.008);
    [this.had, this.before] = [r.got, t];
    if (!this.loops) return;
    const { rake, amber } = this.loops;
    rake.gain.gain.setTargetAtTime(LOUD.rake * gather.loud ** 0.7, t, 0.035);
    rake.source.playbackRate.setTargetAtTime(RATE[0] + (RATE[1] - RATE[0]) * gather.loud, t, 0.06);
    amber.gain.gain.setTargetAtTime(LOUD.amber * Math.min(got / LOUD.rich, 1), t, got > 0 ? 0.05 : 0.18);
    this.side.pan.setTargetAtTime(0.5 * gather.aside, t, 0.08);
  }
}
