import type { Journey } from '../experience/play/Journey';
import type { Fleet } from '../experience/ships/Fleet';
import type { Haul, HaulCue } from '../experience/ships/Haul';
import type { Skimmer, SkimCue } from '../experience/ships/Skimmer';
import { raw } from '../experience/core/files';
import cannon from './anvil/cannon.mp3';
import crane from './anvil/crane.mp3';
import door from './anvil/door.mp3';
import hold from './anvil/hold.mp3';
import horn from './anvil/horn.mp3';
import murmur from './anvil/idle.mp3';
import land from './anvil/land.mp3';
import leaves from './anvil/leave.mp3';
import legs from './anvil/legs.mp3';
import power from './anvil/power.mp3';
import ramp from './anvil/ramp.mp3';
import wakes from './anvil/start.mp3';
import touch from './anvil/touch.mp3';
import turrets from './anvil/turrets.mp3';
import flight from './ray/flight.mp3';
import guns from './ray/guns.mp3';
import idle from './ray/idle.mp3';
import leave from './ray/leave.mp3';
import rise from './ray/rise.mp3';
import skim from './ray/skim.mp3';
import start from './ray/start.mp3';
import sting from './ray/sting.mp3';
import stop from './ray/stop.mp3';
import clang from './sand/clang.mp3';

// Real fighters, real turbines, the horns of real ships, real cannons, each at its own speed, never faster nor slower: chosen by
// Blender and brought here by production/web/take_sounds.mjs; where each comes from is in ray/SOURCES.md and anvil/SOURCES.md.

type Name = 'ray' | 'anvil';
/** What lasts: its file; it repeats itself exactly after so many seconds, from START of its file on; how loud. */
const LASTS = {
  ray: { idle: [idle, 10.5, 0.62], flight: [flight, 13.5, 0.6] },
  anvil: { murmur: [murmur, 10.5, 0.3], power: [power, 8.5, 0.55], hold: [hold, 10.5, 0.3] },
} as const satisfies Record<Name, Record<string, readonly [string, number, number]>>;
const START = 0.2;
/** Each moment of each: its file, how loud. */
const MOMENTS = {
  ray: { start: [start, 0.9], rise: [rise, 0.55], skim: [skim, 0.5], leave: [leave, 0.5], stop: [stop, 0.6], sting: [sting, 0.8], guns: [guns, 0.75], clang: [clang, 0.8] },
  anvil: { horn: [horn, 0.6], ramp: [ramp, 0.6], door: [door, 0.8], start: [wakes, 0.7], leave: [leaves, 0.9], legs: [legs, 0.5], land: [land, 0.5], touch: [touch, 0.95], crane: [crane, 0.6], turrets: [turrets, 0.22], cannon: [cannon, 0.75] },
} as const satisfies { ray: Record<SkimCue | 'guns' | 'clang', readonly [string, number]>; anvil: Record<HaulCue | 'cannon', readonly [string, number]> };
/** They go on for as long as what they are heard of does, no longer: seconds in which they die away then. */
const ENDS = 0.7;
/** The guns of a ray: a whole burst is one recording, that long; somebody lets go and what is left of it is heard, from that second on. */
const BURST = { long: 2.9, echo: 3.1, dies: 0.04 } as const;
/** From where one stands: metres at which half of it is lost, beyond which one hears nothing of it; of what is louder than the rest; what the air lets through, Hz, from right here to that far; the sound, metres per second. */
const FAR = {
  ray: { half: 38, last: 900, loud: { guns: 2.4, sting: 1.8 } as Record<string, number> },
  anvil: { half: 95, last: 2600, loud: { horn: 3, cannon: 2.6 } as Record<string, number> },
  through: [18000, 420], speed: 343,
} as const;
/** They are fetched as soon as one is that close, metres. */
const LOADS = 1100;
/** Which cannon is heard over the last one: as many at once as that. */
const VOICES = 4;
/** In the hold, what is outside is heard through the hull: so much of it. */
const HULL = 0.45;
/** How hard a ray runs into a stone for one to hear it, metres per second, from what to what. */
const HITS = [2.5, 24] as const;
const HUSH = 0.6;

const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);

interface Heard {
  readonly name: Name;
  readonly ship: Haul | Skimmer;
  /** what comes from it, before the air does what it does to it; what of it is louder than the rest, the same way */
  readonly out: GainNode;
  readonly loud: Map<string, GainNode>;
  readonly air: BiquadFilterNode;
  readonly side: StereoPannerNode;
  readonly loops: Map<string, GainNode>;
  /** what one hears of it now, to be cut short when it does something else */
  readonly once: Map<string, { source: AudioBufferSourceNode; gain: GainNode }>;
  /** how many of its rounds one has heard; since when it shoots, on the clock of the sound; -1: it does not */
  rounds: number;
  since: number;
  last: number;
  clanged: number;
  away: number;
}

/** The Enclume and its two rays, wherever one is, whoever holds their helms. */
export class Ships {
  private context: AudioContext | null = null;
  private master!: GainNode;
  private readonly sounds = new Map<string, AudioBuffer>();
  private loading: Promise<void> | null = null;
  private wanted = false;
  private fleet: Fleet | null = null;
  private heard: Heard[] = [];
  /** how much of the wind it covers from where one is, 0..1 */
  cover = 0;

  connect(c: AudioContext, out: AudioNode) {
    this.context = c;
    this.master = new GainNode(c, { gain: this.wanted ? 1 : 0 });
    this.master.connect(out);
  }

  /** One is in the open desert; pauses, or goes back to the guided visit. */
  hear(on: boolean) {
    this.wanted = on;
    if (!on) this.cover = 0;
    if (this.context) this.master.gain.setTargetAtTime(on ? 1 : 0, this.context.currentTime, on ? 0.2 : 0.08);
  }

  /** One goes back to the guided visit: nothing of them is left to hear. */
  rest() {
    this.hear(false);
    for (const h of this.heard) for (const what of [...h.once.keys()]) this.cut(h, what, 0.1);
  }

  private load() {
    return (this.loading ??= (async () => {
      const files = (['ray', 'anvil'] as const).flatMap((name) => [...Object.entries(LASTS[name]), ...Object.entries(MOMENTS[name])].map(([what, [file]]) => [`${name}_${what}`, file] as const));
      const all = files.map(async ([name, file]) => this.sounds.set(name, await this.context!.decodeAudioData(await raw(file, true))));
      for (const one of await Promise.allSettled(all)) if (one.status === 'rejected') console.warn('Not heard of the ships:', one.reason);
    })());
  }

  private meet(fleet: Fleet) {
    this.fleet = fleet;
    this.heard = [fleet.haul, ...fleet.skimmers].map((ship) => {
      const c = this.context!;
      const side = new StereoPannerNode(c);
      side.connect(this.master);
      const air = new BiquadFilterNode(c, { type: 'lowpass', frequency: FAR.through[0], Q: 0.3 });
      air.connect(side);
      const out = new GainNode(c, { gain: 0 });
      out.connect(air);
      const loud = new Map(Object.keys(FAR[ship.kind].loud).map((what) => {
        const gain = new GainNode(c, { gain: 0 });
        gain.connect(air);
        return [what, gain] as const;
      }));
      const h: Heard = { name: ship.kind, ship, out, loud, air, side, loops: new Map(), once: new Map(), rounds: ship.rounds, since: -1, last: 0, clanged: 0, away: Infinity };
      ship.onCue = (cue: HaulCue | SkimCue, after: number) => this.cue(h, cue, after);
      return h;
    });
  }

  /** It does something new: what it did is over. */
  private cue(h: Heard, what: HaulCue | SkimCue, after: number) {
    const ends: Partial<Record<HaulCue | SkimCue, readonly string[]>> = h.name === 'ray'
      ? { start: ['stop'], rise: ['start', 'leave'], leave: ['rise', 'skim'], stop: ['leave'] }
      : { horn: ['crane', 'door', 'ramp'], leave: ['start'], legs: ['land'], touch: ['land'] };
    if (after === 0) for (const old of ends[what] ?? []) this.cut(h, old, ENDS);
    this.play(h, what, after);
  }

  /** Once per picture. `hush`: 0..1, how much of the world holds its breath. */
  update({ eye, azimuth, fleet, walker, report: r }: Journey, hush: number) {
    const c = this.context;
    if (!c || !this.wanted || c.state !== 'running' || !fleet) return;
    if (this.fleet !== fleet) this.meet(fleet);
    const { haul, at } = fleet;
    if (Math.min(...[haul, ...fleet.skimmers].map((s) => s.at.distanceTo(eye))) < LOADS) void this.load();
    if (!this.loading) return;
    const now = c.currentTime;
    const deep = haul.within(eye);
    const on = r.mode === 'sailing' ? null : haul.holds(walker.position);
    const [cos, sin] = [Math.cos(azimuth), Math.sin(azimuth)];
    this.cover = 0;
    for (const h of this.heard) {
      const { ship, name } = h;
      this.turn(h);
      const own = at === ship || (ship === haul && on !== null);
      const [x, y, z] = [ship.at.x - eye.x, ship.at.y + (ship === haul ? 18 : 0) - eye.y, ship.at.z - eye.z];
      const far = Math.hypot(x, y, z);
      const away = own ? 0 : Math.max(far - (name === 'anvil' ? 22 : 5), 0);
      h.away = away;
      const { half, last, loud } = FAR[name];
      const through = 1 - (1 - HULL) * deep * (ship === haul ? 0.5 : 1);
      const near = (times: number) => (1 / (1 + (away / (half * times)) ** 1.35)) * clamp((last * Math.min(times, 1.4) - away) / 200) * (1 - HUSH * hush) * through;
      h.out.gain.setTargetAtTime(near(1), now, 0.12);
      for (const [what, gain] of h.loud) gain.gain.setTargetAtTime(near(loud[what]), now, 0.12);
      h.side.pan.setTargetAtTime(own ? 0 : (0.8 * (x * cos + z * sin) * Math.min(far / 30, 1)) / Math.max(far, 1), now, 0.08);
      h.air.frequency.setTargetAtTime(FAR.through[0] * (FAR.through[1] / FAR.through[0]) ** (clamp(away / last) ** 0.7) * (1 - 0.7 * deep * (ship === haul ? 0 : 1)), now, 0.15);
      const want = ship.kind === 'ray' ? this.ray(h, ship, now) : { murmur: ship.stands ? 0.6 : 0.4, power: clamp(ship.anvil.power.lift), hold: ship.stands ? deep : 0.5 * deep };
      for (const [what, [, , much]] of Object.entries(LASTS[name])) h.loops.get(what)?.gain.setTargetAtTime(much * ((want as Record<string, number>)[what] ?? 0), now, 0.25);
      if (ship.kind === 'anvil' && ship.rounds > h.rounds) this.play(h, 'cannon', away / FAR.speed);
      h.rounds = ship.rounds;
      this.cover = Math.max(this.cover, near(1) * (name === 'ray' ? (own ? 0.75 : 0.5) * (ship.kind === 'ray' && ship.flying ? 1 : 0) : 0.8 * clamp((ship as Haul).anvil.power.lift)), 0.8 * deep);
    }
  }

  /** The guns of a ray, for as long as it shoots; what it runs into; how loud its fans are, and its flight. */
  private ray(h: Heard, ship: Skimmer, now: number) {
    const late = h.away / FAR.speed;
    if (ship.rounds > h.rounds) {
      h.last = now;
      if (h.since < 0 || now - h.since > BURST.long) {
        if (h.since >= 0) this.cut(h, 'guns', 0.05);
        h.since = now;
        this.play(h, 'guns', late);
      }
    } else if (h.since >= 0 && now - h.last > 0.14) {
      if (now - h.since < BURST.long - 0.2) {
        this.cut(h, 'guns', BURST.dies, late);
        this.play(h, 'guns', late, BURST.echo);
      }
      h.since = -1;
    }
    if (ship.hit > HITS[0] && now > h.clanged) {
      h.clanged = now + 0.5;
      this.play(h, 'clang', 0, 0, clamp((ship.hit - HITS[0]) / (HITS[1] - HITS[0]), 0.15, 1));
    }
    const runs = ship.flying ? 1 : ship.state === 'wakes' ? clamp(ship.since - 0.8) : 0;
    const fast = clamp(ship.v / 40);
    return { idle: runs * (1 - fast), flight: ship.flying ? fast * (0.65 + 0.35 * clamp((ship.v - 24) / 40)) : 0 };
  }

  /** What lasts turns from the start, unheard. */
  private turn(h: Heard) {
    const c = this.context!;
    for (const [what, [, turn]] of Object.entries(LASTS[h.name])) {
      const buffer = this.sounds.get(`${h.name}_${what}`);
      if (!buffer || h.loops.has(what)) continue;
      const source = new AudioBufferSourceNode(c, { buffer, loop: true, loopStart: START, loopEnd: START + turn });
      const gain = new GainNode(c, { gain: 0 });
      source.connect(gain).connect(h.out);
      source.start(0, START + Math.random() * turn);
      h.loops.set(what, gain);
    }
  }

  private play(h: Heard, what: string, after = 0, from = 0, share = 1) {
    const c = this.context!;
    const buffer = this.sounds.get(`${h.name}_${what}`);
    if (!buffer || !this.wanted || c.state !== 'running') return;
    const at = c.currentTime + after;
    const source = new AudioBufferSourceNode(c, { buffer });
    const gain = new GainNode(c, { gain: 0 });
    const [, much] = (MOMENTS[h.name] as Record<string, readonly [string, number]>)[what];
    gain.gain.setValueAtTime(0, at).linearRampToValueAtTime(much * share, at + (from ? 0.04 : 0.004));
    source.connect(gain).connect(h.loud.get(what) ?? h.out);
    source.start(at, from);
    // several rounds of a cannon are heard one over the other, a few at most
    const key = what === 'cannon' ? `cannon${(this.barrel = (this.barrel + 1) % VOICES)}` : from ? `${what}_left` : what;
    this.cut(h, key, 0.08);
    const one = { source, gain };
    h.once.set(key, one);
    source.onended = () => {
      gain.disconnect();
      if (h.once.get(key) === one) h.once.delete(key);
    };
  }
  private barrel = 0;

  private cut(h: Heard, what: string, seconds: number, after = 0) {
    const one = h.once.get(what);
    if (!one) return;
    h.once.delete(what);
    const at = this.context!.currentTime + after;
    one.gain.gain.cancelScheduledValues(at);
    one.gain.gain.setTargetAtTime(0, at, seconds / 2);
    one.source.stop(at + 3 * seconds);
  }
}
