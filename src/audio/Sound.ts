import type { Company } from '../experience/company/Company';
import type { Journey } from '../experience/play/Journey';
import { Calls } from './Calls';
import { Deep } from './Deep';
import { Flyby } from './Flyby';
import { Folk } from './Folk';
import { Hand } from './Hand';
import { Reel } from './Reel';
import { Rides } from './Rides';
import { Ships } from './Ships';
import { Rock } from './Rock';
import { Arms } from './Arms';
import { Shots } from './Shots';
import { Speech } from './Speech';
import { Spout } from './Spout';
import { Voice } from './Voice';
import { Wind } from './Wind';
import { Works } from './Works';

/**
 * Everything one hears, through one door: the wind of the erg from the first
 * touch, the craft once it is there, what the noise of the visitor
 * wakes under the sand. Sound is part of the journey: no
 * button takes it away. Browsers keep silent until the visitor clicks, taps
 * or presses a key; from then on it only stops while the page is hidden.
 */
export class Sound {
  readonly wind = new Wind();
  readonly voice = new Voice();
  /** those of the others, when they pass close by */
  readonly flyby = new Flyby();
  /** the machines of the sand */
  readonly rides = new Rides();
  readonly ships = new Ships();
  readonly deep = new Deep();
  /** the guns, and what they hit */
  readonly shots = new Shots();
  /** the arms people carry on foot */
  readonly arms = new Arms();
  /** the harvester */
  readonly works = new Works();
  /** the hand in the spice */
  readonly hand = new Hand();
  /** the pockets of spice that burst open */
  readonly spout = new Spout();
  /** the sietch: its door, its hall */
  readonly rock = new Rock();
  /** the people of the rock */
  readonly folk = new Folk();
  /** what people call out to one another */
  readonly calls = new Calls();
  /** their voices, and one's own */
  readonly speech = new Speech();
  /** the film of the opening */
  readonly reel = new Reel();
  /** the browser lets the sound out at last */
  onHeard: (() => void) | null = null;
  private context: AudioContext | null = null;
  /** the wind of the site, once one is there: the film has its own */
  private outside: GainNode | null = null;
  private there = false;
  private readonly gestures = ['pointerup', 'keydown', 'touchend', 'click'] as const;

  constructor() {
    document.addEventListener('visibilitychange', this.look);
  }

  /** From a click, a touch or a key; some browsers need none. */
  open = () => {
    if (!this.context) this.build();
    if (this.context!.state !== 'running' && !document.hidden) void this.context!.resume().catch(() => undefined);
  };

  /** Whatever the visitor does first opens the sound, and opens it again if a phone call took it away. */
  listen() {
    this.gestures.forEach((g) => window.addEventListener(g, this.open, { passive: true }));
  }

  /** One stands on Arrakis. */
  arrive() {
    if (this.there) return;
    this.there = true;
    this.outside?.gain.setTargetAtTime(1, this.context!.currentTime, 0.9);
  }

  /** Once per picture of the open desert: the craft, and what it leaves to hear of the wind. */
  follow(journey: Journey, company: Company | null) {
    const hush = journey.hunt?.hush ?? 0;
    this.voice.update(journey, hush);
    this.flyby.update(journey, company, hush);
    this.rides.update(journey, company, hush);
    this.ships.update(journey, hush);
    this.deep.update(journey);
    this.works.update(journey, hush);
    this.hand.update(journey);
    this.spout.update(journey);
    this.rock.update(journey, journey.eye, { x: Math.cos(journey.azimuth), z: Math.sin(journey.azimuth) });
    this.folk.update(journey, journey.eye, { x: Math.cos(journey.azimuth), z: Math.sin(journey.azimuth) });
    this.wind.surround(journey.report.height, Math.max(this.voice.cover, this.deep.cover, this.works.cover, this.rides.cover, this.ships.cover, this.rock.shelter), hush, journey.blows);
    const { heard, within, walls } = journey.looms;
    this.wind.loom(heard * (1 - hush), within * (1 - hush), walls);
  }

  /** The visitor goes into the open desert; pauses, or goes back to the guided visit. */
  hear(on: boolean) {
    this.voice.hear(on);
    this.flyby.hear(on);
    this.rides.hear(on);
    this.ships.hear(on);
    this.deep.hear(on);
    this.shots.hear(on);
    this.arms.hear(on);
    this.works.hear(on);
    this.hand.hear(on);
    this.spout.hear(on);
    this.rock.hear(on);
    this.folk.hear(on);
  }

  /** On the way to the craft, for that many seconds. */
  travel(seconds: number) {
    this.wind.sweep(seconds);
  }

  /** The craft touches the sand: its legs first, then the calm. */
  land() {
    this.voice.land();
    this.wind.rest();
  }

  /** Back to the guided visit. */
  leave() {
    this.voice.rest();
    this.flyby.hear(false);
    this.rides.rest();
    this.ships.rest();
    this.deep.hear(false);
    this.shots.hear(false);
    this.arms.hear(false);
    this.works.hear(false);
    this.hand.hear(false);
    this.spout.hear(false);
    this.rock.hear(false);
    this.folk.hear(false);
    this.wind.surround(0, 0);
    this.wind.loom(0, 0, 0);
  }

  private look = () => {
    if (document.hidden) void this.context?.suspend();
    else if (this.context) this.open();
  };

  private build() {
    // on a phone, heard as a film is, even with the ringer off
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';
    const c = (this.context = new AudioContext({ latencyHint: 'interactive' }));
    const running = () => c.state === 'running' && this.onHeard?.();
    c.addEventListener('statechange', running);
    running();
    const door = (to: AudioNode, threshold: number, knee: number, ratio: number, attack: number, release: number) => {
      const limit = c.createDynamicsCompressor();
      Object.entries({ threshold, knee, ratio, attack, release }).forEach(([name, value]) => (limit[name as 'knee'].value = value));
      limit.connect(to);
      return limit;
    };
    // nothing goes over the top, not even the first instant of a crash, which a limiter lets through
    const out = c.createGain();
    out.gain.value = 0.93;
    out.connect(c.destination);
    const top = door(out, -2, 2, 20, 0.001, 0.08);
    // the world is held back before that already: the desert that bursts open must be louder than all of it
    const yields = c.createGain();
    yields.connect(top);
    const world = door(yields, -7, 6, 14, 0.002, 0.14);
    this.outside = c.createGain();
    this.outside.gain.value = this.there ? 1 : 0;
    this.outside.connect(world);
    this.wind.connect(c, this.outside);
    this.voice.connect(c, world);
    this.flyby.connect(c, world);
    this.rides.connect(c, world);
    this.ships.connect(c, world);
    this.deep.connect(c, top);
    this.shots.connect(c, world);
    this.arms.connect(c, world);
    this.works.connect(c, world);
    this.hand.connect(c, world);
    this.spout.connect(c, world);
    this.rock.connect(c, world);
    this.folk.connect(c, world, this.rock.hall);
    this.voice.answer(this.rock.hall);
    this.reel.connect(c, top);
    this.calls.connect(c, top);
    this.speech.connect(c, top, yields);
  }

  dispose() {
    document.removeEventListener('visibilitychange', this.look);
    this.gestures.forEach((g) => window.removeEventListener(g, this.open));
    this.wind.dispose();
    this.speech.rest();
    void this.context?.close();
    this.context = null;
  }
}
