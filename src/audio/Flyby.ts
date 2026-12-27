import type { Company } from '../experience/company/Company';
import type { Guest } from '../experience/company/Guest';
import type { Journey } from '../experience/play/Journey';
import { raw } from '../experience/core/files';
import close from './martinet/flyby.mp3';
import far from './martinet/flyby_far.mp3';

// Two real fighters that go by, put together by Blender: martinet/SOURCES.md.

/** Each recording: the second at which it is closest; how close it has to pass to be heard so, metres; how loud, and metres at which half of that is lost. */
const PASSES = [
  { name: 'close', peak: 1.6, within: 80, loud: 0.85, half: 60 },
  { name: 'far', peak: 3.2, within: 420, loud: 0.32, half: 190 },
] as const;
const FILES = { close, far } as const;
type Pass = (typeof PASSES)[number];
/** It passes: that fast at least, metres per second; not twice in so many seconds; no more than so many at once. */
const RULES = { fast: 26, again: 6, most: 3 } as const;
/** Aboard, the hull keeps some of it out; how much of it is left when nothing else is heard any more. */
const LEFT = { aboard: 0.65, hushed: 0.25 } as const;

/** The craft of the others, as they go by: heard before they are there, closest when they are, and then behind one. */
export class Flyby {
  private context: AudioContext | null = null;
  private master!: GainNode;
  private readonly sounds = new Map<Pass['name'], AudioBuffer>();
  private loading: Promise<void> | null = null;
  private wanted = false;
  private readonly passing = new Map<Guest, { pass: Pass; source: AudioBufferSourceNode; gain: GainNode; side: StereoPannerNode }>();
  /** when each of them was last heard to come, on the clock of the sound */
  private readonly heard = new Map<Guest, number>();

  connect(c: AudioContext, out: AudioNode) {
    this.context = c;
    this.master = new GainNode(c, { gain: this.wanted ? 1 : 0 });
    this.master.connect(out);
  }

  /** One is in the open desert; pauses, or goes back to the guided visit. */
  hear(on: boolean) {
    this.wanted = on;
    if (!this.context) return;
    this.master.gain.setTargetAtTime(on ? 1 : 0, this.context.currentTime, on ? 0.2 : 0.08);
    if (on) void this.load();
  }

  private load() {
    return (this.loading ??= (async () => {
      const all = PASSES.map(async ({ name }) => this.sounds.set(name, await this.context!.decodeAudioData(await raw(FILES[name], true))));
      for (const one of await Promise.allSettled(all)) if (one.status === 'rejected') console.warn('Not heard of those who pass:', one.reason);
    })());
  }

  /** Once per picture. `hush`: 0..1, how much of the world holds its breath. */
  update({ eye, azimuth, flight, report: r }: Journey, company: Company | null, hush: number) {
    const c = this.context;
    if (!c || !this.wanted || c.state !== 'running' || !company) return;
    void this.load();
    const now = c.currentTime;
    const aboard = r.mode === 'flying' || r.mode === 'ready';
    this.master.gain.setTargetAtTime((aboard ? LEFT.aboard : 1) * (1 - (1 - LEFT.hushed) * hush), now, 0.15);
    const own = r.mode === 'flying' ? flight.velocity : { x: 0, y: 0, z: 0 };
    const [cos, sin] = [Math.cos(azimuth), Math.sin(azimuth)];
    const there = new Set<Guest>();
    for (const [, g] of company.everyone()) {
      if (!g.shown || g.stood) continue;
      there.add(g);
      const at = g.craft.group.position;
      const [x, y, z] = [at.x - eye.x, at.y - eye.y, at.z - eye.z];
      const away = Math.hypot(x, y, z);
      this.passing.get(g)?.side.pan.setTargetAtTime((0.8 * (x * cos + z * sin) * Math.min(away / 30, 1)) / Math.max(away, 1), now, 0.08);
      // when it will be closest, if it keeps to its way, and how close
      const [vx, vy, vz] = [g.going.x - own.x, g.going.y - own.y, g.going.z - own.z];
      const speed = Math.hypot(vx, vy, vz);
      if (speed < RULES.fast) continue;
      const until = -(x * vx + y * vy + z * vz) / speed ** 2;
      if (until <= 0.05) continue;
      const miss = Math.hypot(x + vx * until, y + vy * until, z + vz * until);
      const pass = PASSES.find((p) => miss < p.within);
      if (pass && until <= pass.peak) this.pass(g, pass, until, miss);
    }
    for (const g of this.passing.keys()) if (!there.has(g)) this.fade(g, 0.5);
    for (const g of this.heard.keys()) if (!there.has(g)) this.heard.delete(g);
  }

  private pass(g: Guest, pass: Pass, until: number, miss: number) {
    const c = this.context!;
    const now = c.currentTime;
    const other = this.passing.get(g);
    // heard from afar, it comes closer than one thought
    const closer = other?.pass.name === 'far' && pass.name === 'close';
    if (!closer && (other || now - (this.heard.get(g) ?? -Infinity) < RULES.again)) return;
    const buffer = this.sounds.get(pass.name);
    if (!buffer || (!closer && this.passing.size >= RULES.most)) return;
    this.fade(g, 0.4);
    this.heard.set(g, now);
    const from = Math.max(pass.peak - until, 0);
    const loud = pass.loud / (1 + (miss / pass.half) ** 1.4);
    const source = new AudioBufferSourceNode(c, { buffer });
    const gain = new GainNode(c, { gain: 0 });
    gain.gain.setTargetAtTime(loud, now, from > 0.1 ? 0.12 : 0.01);
    const side = new StereoPannerNode(c);
    source.connect(gain).connect(side).connect(this.master);
    source.start(now, from);
    const one = { pass, source, gain, side };
    this.passing.set(g, one);
    source.onended = () => {
      side.disconnect();
      if (this.passing.get(g) === one) this.passing.delete(g);
    };
  }

  private fade(g: Guest, seconds: number) {
    const one = this.passing.get(g);
    if (!one) return;
    this.passing.delete(g);
    const now = this.context!.currentTime;
    one.gain.gain.setTargetAtTime(0, now, seconds / 2);
    one.source.stop(now + 3 * seconds);
  }
}
