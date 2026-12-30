import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { Sound } from '../audio/Sound';
import { HEARING, type Mic } from '../audio/Speech';
import { flags } from '../content/flags';
import { placeAt, SCREENS, shareAt } from '../content/scenes';
import type { Camp } from '../content/camps';
import { PINGS, type Call } from '../content/calls';
import { keepLook, look as worn, type Look } from '../content/looks';
import { anyone, byLink, crowd, invent, keepName, name as called, ROOMS } from '../content/rooms';
import type { Region } from '../content/regions';
import { keep, likely, NAMES, Spoken, WORDS, type Words } from '../content/words';
import { Experience } from '../experience/core/Experience';
import { smooth } from '../experience/animation/track';
import { PLACES, type Message, type Named } from '../experience/company/Company';
import { Controls, walkingKeys } from '../experience/play/Controls';
import type { Journey } from '../experience/play/Journey';
import { Chart } from '../interface/Chart';
import { Cockpit, type CockpitHandle } from '../interface/Cockpit';
import { Credits } from '../interface/Credits';
import { Film, type FilmHandle } from '../interface/Film';
import { Stats } from '../interface/Stats';
import { Together } from '../interface/Together';
import { Lines } from '../net/Lines';
import { Room, type Tie } from '../net/Room';

gsap.registerPlugin(ScrollTrigger);

declare global {
  interface Window {
    __ARRAKIS__?: Experience;
    __ROOM__?: Room;
    __VOICES__?: { lines: Lines; speech: Sound['speech'] };
  }
}

type Phase = 'loading' | 'open' | 'unsupported' | 'failed';
/** the open desert: on its way (0..1), lost on the way, ready, in it, paused */
type Play = number | 'lost' | 'ready' | 'on' | 'paused';

/** How far the sun has risen as one comes out of the dark of the film, 0..1. */
const FIRST_LIGHT = 0.28;
/** Radians one turns oneself as the pointer crosses the window. */
const TURN = 5;

function canDraw(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    return gl !== null && gl.getExtension('EXT_color_buffer_float') !== null;
  } catch {
    return false;
  }
}

/** A word laid over the picture: each letter takes the ink that reads on what passes behind it. */
function Inked({ text }: { text: string }) {
  return (
    <>
      <span className="only-read">{text}</span>
      <span className="inked" aria-hidden="true">
        {[...text].map((c, i) => (c === ' ' ? c : <span key={i} data-ink={c}>{c}</span>))}
      </span>
    </>
  );
}

export function App() {
  const [phase, setPhase] = useState<Phase>(() => (canDraw() ? 'loading' : 'unsupported'));
  const [lang, setLang] = useState(likely);
  const words = WORDS[lang];
  const spoken = useRef(lang);
  spoken.current = lang;
  /** the desert is ready: the sun may rise */
  const rise = useRef<(() => void) | null>(null);
  /** the film of the opening, in which the Gouffre eats us while the desert loads; it is over, and one stands on Arrakis */
  const film = useRef<FilmHandle>(null);
  const [landed, setLanded] = useState(false);
  /** what is loaded next, as soon as there is time for it */
  const follows = useRef<(() => void) | null>(null);
  /** the browser lets the sound out */
  const [heard, setHeard] = useState(false);
  const sound = useRef<Sound | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const header = useRef<HTMLElement>(null);
  const signature = useRef<HTMLDivElement>(null);
  const second = useRef<HTMLElement>(null);
  const third = useRef<HTMLElement>(null);
  const held = useRef<HTMLParagraphElement>(null);
  /** the visit goes on by itself, until the visitor takes it back */
  const stroll = useRef<gsap.core.Tween | null>(null);
  const shade = useRef<HTMLDivElement>(null);
  const world = useRef<Experience | null>(null);
  /** the world is built once per attempt, each time on a new canvas */
  const [attempt, setAttempt] = useState(0);
  const [reason, setReason] = useState('');
  const losses = useRef(0);
  const [play, setPlay] = useState<Play>(0);
  const [keys, setKeys] = useState('WASD');
  const [touch] = useState(() => matchMedia('(pointer: coarse)').matches);
  const hands = useRef<HTMLDivElement>(null);
  const controls = useRef<Controls | null>(null);
  const cockpit = useRef<CockpitHandle>(null);

  /** the desert one shares with others, and the line to them */
  const [salon, setSalon] = useState(ROOMS ? flags.salon : null);
  /** an open one instead, where whoever wants comes; how many people play there; the other side has enough of them */
  const [open, setOpen] = useState(false);
  const [there, setThere] = useState<number | null>(null);
  const [packed, setPacked] = useState(false);
  const room = useRef<Room | null>(null);
  /** the lines that carry the voices, from one to the other; one's own microphone */
  const lines = useRef<Lines | null>(null);
  const [mic, setMic] = useState<Mic>('off');
  const [asking, setAsking] = useState(false);
  const [says, setSays] = useState('');
  const [name, setName] = useState(called);
  const [busy, setBusy] = useState(false);
  const [look, setLook] = useState(worn);
  /** the planet from space: on its way, there, or it did not arrive */
  const [chart, setChart] = useState<'off' | 'comes' | 'on' | 'lost'>('off');

  const again = () => {
    part();
    controls.current?.give();
    sound.current?.leave();
    setPlay(0);
    setChart('off');
    setLanded(false);
    setPhase('loading');
    setAttempt((n) => n + 1);
  };

  useEffect(() => {
    if (!canvas.current || !track.current || phase === 'unsupported') return;
    let alive = true;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const experience = new Experience(canvas.current);
    world.current = experience;
    window.__ARRAKIS__ = experience;
    const fail = (e: unknown) => {
      console.error(e);
      if (!alive) return;
      experience.stop();
      sound.current?.reel.rest();
      setReason(e instanceof Error ? e.message : String(e));
      setPhase('failed');
    };

    const show = (el: HTMLElement | null, opacity: number) => {
      if (!el) return;
      el.style.opacity = opacity.toFixed(3);
      el.style.visibility = opacity < 0.004 ? 'hidden' : 'visible';
    };
    for (const veiled of [header, signature, second, third, held, shade]) show(veiled.current, 0);
    let waiting = 0;
    // a phone short of memory takes the graphics card back: start again from the same place
    const onLoss = (e: Event) => {
      e.preventDefault();
      if (!alive) return;
      if (++losses.current > 2) fail(new Error('the graphics card stopped answering'));
      else again();
    };
    const surface = canvas.current;
    surface.addEventListener('webglcontextlost', onLoss);
    // texts are drawn from the same smoothed scroll as the camera: they cannot drift apart
    experience.onFrame = ({ progress, dawn, free }) => {
      show(header.current, smooth(0.35, 0.8, dawn));
      show(signature.current, smooth(0.62, 0.98, dawn) * (1 - smooth(0.035, 0.13, progress)));
      const guided = 1 - smooth(0, 0.6, free);
      show(second.current, smooth(0.9, 0.985, progress) * (1 - smooth(1.08, 1.2, progress)) * guided);
      show(third.current, smooth(1.84, 1.97, progress) * guided);
      waiting += ((experience.held ? 1 : 0) - waiting) * 0.06;
      show(held.current, waiting * guided);
      show(shade.current, smooth(0.3, 0.9, dawn) * (1 - 0.3 * free));
      sound.current?.wind.setExposure(Math.min(progress, 1));
    };

    const letters = () => [...(header.current?.querySelectorAll('[data-ink]') ?? [])];
    experience.places = () => letters().map((el) => el.getBoundingClientRect());
    experience.onTone = (dark) => letters().forEach((el, i) => el.toggleAttribute('data-dark', dark[i]));

    const trigger = ScrollTrigger.create({
      trigger: track.current,
      start: 'top top',
      end: 'bottom bottom',
      onUpdate: (self) => {
        if (!experience.playing) experience.goal = placeAt(self.progress);
      },
    });
    const onResize = () => experience.resize();
    window.addEventListener('resize', onResize);
    let dawn: gsap.core.Tween | null = null;
    gsap.ticker.lagSmoothing(0); // the sunrise lasts nine seconds, even on a slow machine

    experience
      .load((share) => {
        film.current?.load(share);
      })
      .then(() => {
        if (!alive) return;
        setPhase('open');
        ScrollTrigger.refresh();
        rise.current = () => {
          rise.current = null;
          if (flags.play) {
            window.scrollTo({ top: shareAt(1) * (document.documentElement.scrollHeight - innerHeight) });
            ScrollTrigger.update();
          }
          experience.jump(placeAt(trigger.progress));
          experience.start();
          // arriving in the middle of the journey (reload): no need to replay the sunrise
          const resumed = trigger.progress > 0.02;
          // its mouth opens on the first light, not on the night
          if (flags.lang === null) experience.state.dawn = FIRST_LIGHT;
          dawn = gsap.to(experience.state, { dawn: 1, duration: calm ? 0.01 : resumed ? 1.4 : 9, ease: 'sine.inOut' });
        };
        let seeing = true;
        if (flags.lang === null) seeing = film.current?.ready() ?? false;
        else {
          rise.current();
          land();
        }
        // the ornithopter follows, once the visit has everything it needs before; nothing else is done while its mouth opens
        follows.current = () => call(experience);
        if (seeing) follow();
      })
      .catch(fail);

    return () => {
      alive = false;
      rise.current = null;
      dawn?.kill();
      stroll.current?.kill();
      trigger.kill();
      window.removeEventListener('resize', onResize);
      surface.removeEventListener('webglcontextlost', onLoss);
      experience.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  // the sound is part of the journey: it opens as soon as the browser allows it, and stays
  useEffect(() => {
    const s = (sound.current = new Sound());
    s.onHeard = () => setHeard(true);
    s.speech.onMic = setMic;
    s.speech.onDeaf = (why) => cockpit.current?.tell(WORDS[spoken.current].voice[why]);
    s.listen();
    if (flags.lang === null) s.open();
    return () => s.dispose();
  }, []);

  useEffect(() => {
    keep(lang);
  }, [lang]);

  // no scrolling before one stands on Arrakis
  useEffect(() => {
    document.documentElement.classList.toggle('outside', !landed);
  }, [landed]);

  /** One stands on Arrakis. */
  const land = () => {
    sound.current?.arrive();
    document.documentElement.classList.remove('thrown');
    setLanded(true);
  };
  const follow = () => {
    follows.current?.();
    follows.current = null;
  };

  /** Brings the ornithopter and its voice. */
  const call = (experience: Experience) => {
    let shown = -1;
    setPlay(0);
    const here = experience.bring((share) => {
      if (world.current !== experience || Math.round(share * 50) === shown) return;
      shown = Math.round(share * 50);
      setPlay(share);
    });
    // a craft without its voice still flies
    const voice = sound.current?.voice.load(`${import.meta.env.BASE_URL}assets/sound`).catch((e: unknown) => console.warn(e));
    Promise.all([here, voice])
      .then(() => world.current === experience && setPlay('ready'))
      .catch((e: unknown) => {
        console.error(e);
        if (world.current === experience) setPlay('lost');
      });
  };

  useEffect(() => void walkingKeys().then(setKeys), []);

  // one's own hands on the desert, for as long as one is in it
  const playing = play === 'on' || play === 'paused';
  useEffect(() => {
    document.documentElement.classList.toggle('playing', playing);
  }, [playing]);

  /** The line to the others is cut: one goes. */
  const part = () => {
    room.current?.leave();
    room.current = null;
    lines.current?.rest();
    lines.current = null;
    sound.current?.speech.rest();
    if (world.current?.journey) world.current.journey.tremor.voice = 0;
  };
  /** Before one goes to the others, one stands in the desert, as they will see one. */
  const dress = (now: Look | null) => {
    if (now) setLook(now);
    world.current?.mirror(now).catch((e: unknown) => console.warn(e)); // one chooses without seeing
  };
  useEffect(() => {
    document.documentElement.classList.toggle('choosing', asking && !playing);
  }, [asking, playing]);
  /** What is told of whoever shares the desert: those who play, and those the game plays. */
  const news = (experience: Experience) => {
    const company = experience.company!;
    /** what the guns do to one or the other */
    const tells = (what: (guns: Words['guns'], name: (who: Named) => string | null) => string) => {
      const { guns, together } = WORDS[spoken.current];
      cockpit.current?.tell(what(guns, (who) => who && (who.name || together.unnamed(who.place + 1))));
    };
    company.onFall = (who, by) => tells((guns, name) => (by === 'me' ? guns.youHit(name(who)!) : guns.fell(name(who)!, name(by))));
    company.onSpoils = (who, grams) => {
      experience.journey!.gather.stored += grams;
      tells((guns, name) => guns.spoils(name(who)!, grams));
    };
    company.onShame = (who) => tells((guns, name) => guns.shame(name(who)!));
    const { harm } = experience.journey!;
    harm.onFall = (by) => tells((guns, name) => guns.youFell(name(company.named(by))));
    harm.onShame = () => tells((guns) => guns.yours);
    company.onHeard = (heard) => {
      cockpit.current?.hear(heard);
      sound.current?.calls.whistle(heard.call, heard.side, heard.away);
    };
  };
  /** Meets the others first, then goes in: each has a place of their own. */
  const join = async () => {
    const experience = world.current;
    if (!(salon || open) || busy || play !== 'ready' || !experience?.journey) return;
    keepName(name.trim());
    keepLook(look);
    setBusy(true);
    setSays(words.together.reaching);
    enter(true); // the hands first: a browser only lends the mouse to a click
    const company = experience.company!;
    company.look = look;
    /** which open desert it is; the side one is given there */
    let at = 0;
    let given: Camp | null = null;
    const sided = (camp: Camp) => {
      setLook((was) => ({ ...was, camp }));
      experience.side(camp);
    };
    const placed = (camp: Camp) => cockpit.current?.tell(WORDS[spoken.current].together.placed(camp));
    const line = (window.__ROOM__ = room.current = new Room(ROOMS, () => (open ? anyone(company.look.camp, at) : byLink(salon!)), name.trim()));
    let place = 0;
    line.onMessage = (m) => {
      const said = m as Message;
      if (said.t === 'hi') {
        place = said.place;
        [at, given] = [said.at ?? 0, said.camp ?? null];
        // back after the line broke: somebody may have taken one's side meanwhile
        if (given && experience.playing && given !== company.look.camp) (sided(given), placed(given));
      } else if (said.t === 'camp') {
        setPacked(said.camp === company.look.camp);
        if (said.camp !== company.look.camp) sided(said.camp);
        return;
      }
      company.hear(said);
    };
    company.onSay = (what) => line.say(what);
    const { speech } = sound.current!;
    const voices = (lines.current = new Lines());
    window.__VOICES__ = { lines: voices, speech };
    voices.onSay = (note) => company.note(note);
    company.joined = false; // in each desert, nobody hears nor is reached before opening their microphone
    voices.welcome = (id) => company.agrees(id);
    voices.onVoice = (id, voice) => speech.hear(id, voice);
    voices.onEnd = (id) => speech.lose(id);
    company.onNote = (id, note) => voices.hear(id, note);
    company.speaks = (id) => (id ? speech.speaks(id) : speech.speaking);
    if (!open) void speech.learn(); // among strangers nobody speaks: a voice would tell them one's address
    company.onChange = (what, who, at) => {
      const { together } = WORDS[spoken.current];
      cockpit.current?.tell(together[what === 'in' ? 'came' : 'left'](who || together.unnamed(at + 1)));
    };
    company.onSide = (who, at, ours, first) => {
      const { together } = WORDS[spoken.current];
      cockpit.current?.tell(together.sided(who || together.unnamed(at + 1), ours, first));
    };
    await line.answer();
    setBusy(false);
    if (world.current !== experience || room.current !== line) return;
    if (line.tie === 'full') {
      part();
      controls.current?.give();
      return setSays(words.together.full);
    }
    setSays('');
    setAsking(false);
    let was: Tie = 'open';
    line.onTie = (tie) => {
      if (tie !== 'open') company.cut();
      // said once, however many times it is tried again
      if (tie !== was && tie !== 'reaching') cockpit.current?.tell(WORDS[spoken.current].together[tie === 'open' ? 'back' : tie]);
      was = tie;
    };
    experience.journey.place = PLACES[place];
    setPacked(false);
    const moved = given && given !== look.camp ? given : null;
    if (moved) setLook({ ...look, camp: moved });
    begin(undefined, moved ? { ...look, camp: moved } : look);
    if (moved) window.setTimeout(() => placed(moved), 100);
    if (line.tie === 'lost') window.setTimeout(() => line.onTie?.('lost'), 100);
  };

  /** One calls out to the others, or writes to them; to send them somewhere is to look at the place. */
  const speak = (call: Call | null, text: string) => {
    const experience = world.current;
    const word = { call, text, at: PINGS.includes(call) && experience ? experience.aim() : null };
    if (!room.current) experience?.company?.point(word);
    else if (!experience?.company?.speak(word)) return cockpit.current?.tell(words.together.lost);
    cockpit.current?.say(call, text);
    sound.current?.calls.whistle(call);
  };

  /** Who one hears, and where they are; who hears one: the others, and what lives under the sand. */
  const listen = (journey: Journey, dt: number) => {
    const [company, speech, voices] = [world.current!.company!, sound.current!.speech, lines.current!];
    const there = company.voiced(journey);
    company.open = speech.mic === 'open';
    company.joined ||= company.open;
    voices.voice = speech.voice;
    voices.follow(company.self, there.filter(({ id }) => company.agrees(id)).map(({ id, away, open }) => ({ id, near: (open || company.open) && away < HEARING.near, hears: away < HEARING.lost })));
    for (const { id, away, side } of there) speech.place(id, away, side);
    speech.step(dt);
    journey.tremor.voice = speech.level;
  };
  /** The key of the microphone, or a thumb on it. The first time the browser asks: the mouse is free to answer, and the desert waits. */
  const speakUp = async (what: 'down' | 'up' | 'tap', at = performance.now()) => {
    const { speech } = sound.current!;
    const experience = world.current!;
    if (what === 'up') return speech.letGo(at);
    if (speech.mic === 'asks') return;
    if (speech.mic === 'open' || speech.allowed) return what === 'down' ? speech.press(at) : speech.toggle();
    controls.current?.give();
    experience.paused = true;
    await speech.open();
    if (!room.current || !experience.playing) return speech.shut(true);
    experience.paused = false;
    if (document.hidden) return pause();
    controls.current?.take();
  };

  /** The planet, from space. */
  const survey = async () => {
    const experience = world.current;
    if (!experience || chart === 'comes' || chart === 'on') return;
    stroll.current?.kill();
    setChart('comes');
    const now = await experience.chart().then(
      () => (experience.charted ? 'on' : 'off'),
      (e: unknown) => {
        console.warn(e);
        return 'lost' as const;
      },
    );
    if (world.current === experience) setChart(now);
  };
  /** Back from the planet to the visit. */
  const comeBack = async () => {
    await world.current?.uncharted();
    setChart('off');
  };

  /** `later`: only the hands and the ears; `begin` does the rest. */
  const enter = (later = false, region?: Region) => {
    const experience = world.current;
    if (!experience?.journey || experience.playing || !hands.current || play !== 'ready') return;
    stroll.current?.kill();
    const c = (controls.current ??= new Controls(hands.current));
    c.touch = touch;
    c.onRelease = pause;
    c.onKey = (code, at) => {
      if (code !== 'Escape') return cockpit.current?.key(code, at) ?? false;
      pause();
      return false;
    };
    c.onLetGo = (code, at) => cockpit.current?.letGo(code, at);
    c.onPlan = () => cockpit.current?.plan();
    c.onLayout = setKeys;
    c.take();
    const heard = sound.current;
    const voice = heard?.voice;
    experience.hands = (dt) => c.read(dt);
    news(experience);
    experience.onJourney = (journey, dt) => {
      cockpit.current?.update(journey, dt);
      heard?.follow(journey, experience.company);
      if (room.current) listen(journey, dt);
      const word = room.current && experience.company!.tell(journey, experience.paused);
      if (word) room.current!.say(word);
      const lore = room.current && experience.company!.lore(journey.hunt, experience.paused);
      if (lore) room.current!.say(lore);
    };
    const { journey } = experience;
    const { walker, flight, travel, guns } = journey;
    if (guns) heard?.shots.follow(guns);
    if (journey.arms) heard?.arms.follow(journey.arms);
    experience.onArms = (arms) => heard?.arms.follow(arms);
    const { power } = flight;
    journey.onMode = (mode) => {
      if (mode === 'arriving' && !calm()) heard?.travel(travel.time);
      if (mode === 'boarding' || mode === 'leaving') c.ahead();
    };
    walker.onStep = (strength, steep) => voice?.step(strength, steep, !!journey.site?.on && journey.site.inside(walker.position) > 0.3);
    journey.onGive = () => voice?.give();
    flight.onGear = (folded) => voice?.legs(folded);
    flight.onTouch = () => heard?.land();
    power.onLock = (locked) => voice?.lock(locked);
    power.onSweep = (swept) => voice?.sweep(swept);
    power.onIgnite = () => voice?.ignite();
    power.onDouse = () => voice?.douse(0.12);
    if (!later) begin(region);
  };
  const begin = (region?: Region, as = look) => {
    sound.current?.hear(true);
    keepLook(look); // the first time chance chose: one stays who one was
    world.current!.play(as, region);
    setPlay('on');
  };
  const pause = () => {
    const experience = world.current;
    if (!experience?.playing || experience.paused) return;
    experience.paused = true;
    controls.current?.give();
    sound.current?.hear(false);
    sound.current?.speech.shut(true);
    setPlay('paused');
  };
  /** The map: the mouse is for it. Alone, everything waits; among others, nothing can. */
  const spread = (open: boolean) => {
    const experience = world.current;
    if (!experience?.playing) return;
    if (open) {
      controls.current?.give();
      if (room.current) return;
      experience.paused = true;
      sound.current?.hear(false);
    } else {
      controls.current?.take();
      if (!experience.paused) return;
      experience.paused = false;
      sound.current?.hear(true);
    }
  };
  const carryOn = () => {
    if (!world.current) return;
    controls.current?.take();
    sound.current?.hear(true);
    world.current.paused = false;
    setPlay('on');
  };
  const leave = () => {
    const experience = world.current;
    if (!experience) return;
    part();
    controls.current?.give();
    experience.onJourney = null;
    sound.current?.leave();
    experience.leave(() => placeAt(scrollY / (document.documentElement.scrollHeight - innerHeight)));
    setPlay('ready');
  };
  useEffect(() => () => {
    part();
    controls.current?.dispose();
  }, []);
  // nobody flies while looking at another page
  useEffect(() => {
    const look = () => document.hidden && pause();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('charting', chart === 'on');
  }, [chart]);

  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** Where the page must be scrolled for this place of the journey. */
  const top = (place: number) => shareAt(place) * (document.documentElement.scrollHeight - innerHeight);

  /** On with the visit, without a hand: down to the ornithopter and around it. */
  const goOn = (place: number) => {
    stroll.current?.kill();
    const at = { y: scrollY };
    const to = top(place);
    if (calm()) return void window.scrollTo({ top: to });
    const seconds = 2 + (9 * Math.abs(to - at.y)) / (5 * innerHeight);
    stroll.current = gsap.to(at, { y: to, duration: seconds, ease: 'sine.inOut', onUpdate: () => window.scrollTo(0, at.y) });
  };
  // a hand on the page takes the visit back
  useEffect(() => {
    const stop = () => stroll.current?.kill();
    const signs = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
    signs.forEach((s) => window.addEventListener(s, stop, { passive: true }));
    return () => signs.forEach((s) => window.removeEventListener(s, stop));
  }, []);

  const other = lang === 'fr' ? 'en' : 'fr';
  const way = (name: string, go: () => void) => (
    <button type="button" className="again" disabled={play !== 'ready'} onClick={go}>
      {name}
    </button>
  );

  /** Alone, in an open game, or with friends; who came by a link is expected. */
  const meet = (strangers: boolean) => {
    setOpen(strangers);
    if (!strangers) setSalon((code) => code ?? invent());
    else void crowd().then(setThere);
    setSays('');
    setAsking(true);
    dress(look);
  };
  const together = ROOMS ? way(words.together.title, () => meet(false)) : null;
  const doors = () => (
    <>
      {flags.salon && together}
      {way(words.enter, () => enter())}
      {ROOMS && way(words.together.open, () => meet(true))}
      {!flags.salon && together}
      {way(chart === 'comes' ? words.chart.comes : chart === 'lost' ? words.chart.lost : words.chart.open, () => void survey())}
    </>
  );

  if (phase === 'unsupported') {
    return (
      <main className="still">
        <h1 className="only-read">Ocrane</h1>
        <p className="signature">{words.signature}</p>
        <p className="still-note">{words.noWebgl}</p>
      </main>
    );
  }

  return (
    <Spoken value={words}>
      <canvas key={attempt} ref={canvas} className="world" aria-hidden="true" />
      <div ref={shade} className="shade" aria-hidden="true" />
      <main>
        <h1 className="only-read">Ocrane. {words.signature}</h1>
        <div ref={track} style={{ height: `${100 * (SCREENS + 1)}vh` }} />
        <div ref={signature} className="opening veiled">
          <p className="signature">{words.signature}</p>
          <p className="cue">{words.cue}</p>
        </div>
        <p ref={held} className="opening coming veiled">
          {typeof play === 'number' && words.coming(Math.round(play * 100))}
        </p>
        <section ref={second} className="chapter veiled" aria-label={words.second.title}>
          <h2>{words.second.title}</h2>
          <p>{words.second.line}</p>
          <p className="ways">
            {play === 'lost' ? (
              <button type="button" className="again" onClick={() => world.current && call(world.current)}>
                {words.lost}
              </button>
            ) : (
              <>
                {doors()}
                {way(words.goOn, () => goOn(2))}
              </>
            )}
          </p>
        </section>
        <section ref={third} className="chapter veiled" aria-label={words.third.title}>
          <h2>{words.third.title}</h2>
          <p>{words.third.line}</p>
          <p className="ways">{doors()}</p>
          <div className="notice">
            {words.notice} <Credits lines={world.current?.desert?.land.credits ?? []} />
          </div>
        </section>
      </main>
      <div ref={hands} className="hands" hidden={!playing} />
      {playing && world.current && controls.current && (
        <Cockpit
          ref={cockpit}
          world={world.current}
          controls={controls.current}
          keys={keys}
          touch={touch}
          paused={play === 'paused'}
          salon={room.current && !open ? salon : null}
          open={!!room.current && open}
          packed={packed}
          name={name.trim()}
          onSay={speak}
          mic={mic}
          onMic={(what, at) => void speakUp(what, at)}
          onPlan={spread}
          onResume={carryOn}
          onLeave={leave}
          camp={look.camp}
          onCamp={(camp) => {
            if (room.current && open) return room.current.say({ t: 'camp', camp }); // the server keeps both sides equal
            const now = { ...look, camp };
            setLook(now);
            keepLook(now);
            world.current?.side(camp);
          }}
        />
      )}
      {/* while one plays, the top of the picture belongs to the compass; the name and the language come back in the pause */}
      <header ref={header} className={play === 'on' ? 'veiled away' : 'veiled'}>
        <span className="wordmark">
          <Inked text="Ocrane" />
        </span>
        <button type="button" className="tongue" lang={other} onClick={() => setLang(other)}>
          <Inked text={NAMES[other]} />
        </button>
      </header>
      {phase === 'failed' ? (
        <div className="still failure" role="alert">
          <p className="still-note">{words.failed}</p>
          <button type="button" className="again" onClick={again}>
            {words.again}
          </button>
          <p className="notice">{reason}</p>
        </div>
      ) : (
        !landed &&
        flags.lang === null && (
          <Film
            key={attempt}
            ref={film}
            again={attempt > 0}
            touch={touch}
            heard={heard}
            onPlay={(reel) => sound.current?.reel.follow(reel)}
            onDark={() => {
              sound.current?.reel.rest();
              rise.current?.();
            }}
            onOpen={() => {
              sound.current?.reel.out();
              sound.current?.arrive();
              document.documentElement.classList.add('thrown');
            }}
            onOut={() => {
              land();
              follow();
            }}
          />
        )
      )}
      {asking && (open || salon) && !playing && (
        <Together
          code={open ? null : salon}
          crowd={there}
          name={name}
          invited={!open && salon === flags.salon}
          says={says}
          ready={play === 'ready' && !busy}
          look={look}
          onName={setName}
          onLook={dress}
          onTurn={(by) => world.current?.company?.mirror.turn((TURN * by) / innerWidth)}
          onEnter={() => void join()}
          onClose={() => {
            if (busy) return;
            setAsking(false);
            dress(null);
          }}
        />
      )}
      {chart === 'on' && world.current?.atlas && (
        <Chart
          world={world.current}
          lang={lang}
          touch={touch}
          onTravel={() => !calm() && sound.current?.travel(5)}
          onLand={(region) => {
            setChart('off');
            enter(false, region);
          }}
          onClose={() => void comeBack()}
        />
      )}
      {flags.stats && <Stats world={world} />}
    </Spoken>
  );
}
