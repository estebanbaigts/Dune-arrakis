import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { Sound } from '../audio/Sound';
import { flags } from '../content/flags';
import { placeAt, SCREENS, shareAt } from '../content/scenes';
import { invent, keepName, name as called, ROOMS } from '../content/rooms';
import { keep, likely, NAMES, Spoken, WORDS, type Lang } from '../content/words';
import { Experience } from '../experience/core/Experience';
import { smooth } from '../experience/animation/track';
import { PLACES, type Message } from '../experience/company/Company';
import { Controls, walkingKeys } from '../experience/play/Controls';
import { Cockpit, type CockpitHandle } from '../interface/Cockpit';
import { Credits } from '../interface/Credits';
import { Entrance } from '../interface/Entrance';
import { ProgressLine, type ProgressLineHandle } from '../interface/ProgressLine';
import { Stats } from '../interface/Stats';
import { Together } from '../interface/Together';
import { Room, type Tie } from '../net/Room';

gsap.registerPlugin(ScrollTrigger);

declare global {
  interface Window {
    __ARRAKIS__?: Experience;
    __ROOM__?: Room;
  }
}

type Phase = 'loading' | 'open' | 'unsupported' | 'failed';
/** the open desert: on its way (0..1), lost on the way, ready, in it, paused */
type Play = number | 'lost' | 'ready' | 'on' | 'paused';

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
  /** the visitor has opened a door: the sun may rise */
  const [inside, setInside] = useState(flags.lang !== null);
  const entered = useRef(inside);
  const rise = useRef<(() => void) | null>(null);
  const sound = useRef<Sound | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const line = useRef<ProgressLineHandle>(null);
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
  const journeyLine = useRef<HTMLDivElement>(null);

  /** the desert one shares with others, and the line to them */
  const [salon, setSalon] = useState(ROOMS ? flags.salon : null);
  const room = useRef<Room | null>(null);
  const [asking, setAsking] = useState(false);
  const [says, setSays] = useState('');
  const [name, setName] = useState(called);
  const [busy, setBusy] = useState(false);

  const again = () => {
    part();
    controls.current?.give();
    sound.current?.leave();
    setPlay(0);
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
      show(journeyLine.current, guided);
      line.current?.travel(progress);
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
      .load((share) => line.current?.load(share))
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
          dawn = gsap.to(experience.state, { dawn: 1, duration: calm ? 0.01 : resumed ? 1.4 : 9, ease: 'sine.inOut' });
        };
        if (entered.current) rise.current();
        // the ornithopter follows, once the visit has everything it needs before
        call(experience);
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

  // the sound is part of the journey: it opens with the first door and stays
  useEffect(() => {
    const s = (sound.current = new Sound());
    s.listen();
    return () => s.dispose();
  }, []);

  useEffect(() => {
    keep(lang);
  }, [lang]);

  // no scrolling from outside the door
  useEffect(() => {
    document.documentElement.classList.toggle('outside', !inside);
  }, [inside]);

  const choose = (l: Lang) => {
    sound.current?.open();
    setLang(l);
    entered.current = true;
    setInside(true);
    rise.current?.();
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
  };
  /** Meets the others first, then goes in: each has a place of their own. */
  const join = async () => {
    const experience = world.current;
    if (!salon || busy || play !== 'ready' || !experience?.journey) return;
    keepName(name.trim());
    setBusy(true);
    setSays(words.together.reaching);
    enter(true); // the hands first: a browser only lends the mouse to a click
    const line = (window.__ROOM__ = room.current = new Room(ROOMS, salon, name.trim()));
    const company = experience.company!;
    let place = 0;
    line.onMessage = (m) => {
      const said = m as Message;
      if (said.t === 'hi') place = said.place;
      company.hear(said);
    };
    company.onSay = (what) => line.say(what);
    company.onChange = (what, who, at) => {
      const { together } = WORDS[spoken.current];
      cockpit.current?.tell(together[what === 'in' ? 'came' : 'left'](who || together.unnamed(at + 1)));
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
    begin();
    if (line.tie === 'lost') window.setTimeout(() => line.onTie?.('lost'), 100);
  };

  /** `later`: only the hands and the ears; `begin` does the rest. */
  const enter = (later = false) => {
    const experience = world.current;
    if (!experience?.journey || experience.playing || !hands.current || play !== 'ready') return;
    stroll.current?.kill();
    const c = (controls.current ??= new Controls(hands.current));
    c.touch = touch;
    c.onRelease = pause;
    c.onKey = (code) => code === 'Escape' && pause();
    c.onLayout = setKeys;
    c.take();
    const heard = sound.current;
    const voice = heard?.voice;
    experience.hands = (dt) => c.read(dt);
    experience.onJourney = (journey, dt) => {
      cockpit.current?.update(journey, dt);
      heard?.follow(journey);
      const word = room.current && experience.company!.tell(journey, experience.paused);
      if (word) room.current!.say(word);
      const lore = room.current && experience.company!.lore(journey.hunt, experience.paused);
      if (lore) room.current!.say(lore);
    };
    const { journey } = experience;
    const { walker, flight, travel } = journey;
    const { power } = flight;
    journey.onMode = (mode) => {
      if (mode === 'arriving' && !calm()) heard?.travel(travel.time);
      if (mode === 'boarding' || mode === 'leaving') c.ahead();
    };
    journey.onRide = (turn) => {
      heard?.deep.turn(turn);
      if (turn === 'lands') voice?.step(1.6, 1);
    };
    walker.onStep = (strength, steep) => voice?.step(strength, steep);
    flight.onGear = (folded) => voice?.legs(folded);
    flight.onTouch = () => heard?.land();
    power.onLock = (locked) => voice?.lock(locked);
    power.onSweep = (swept) => voice?.sweep(swept);
    power.onIgnite = () => voice?.ignite();
    power.onDouse = () => voice?.douse(0.12);
    if (!later) begin();
  };
  const begin = () => {
    sound.current?.hear(true);
    world.current!.play();
    setPlay('on');
  };
  const pause = () => {
    const experience = world.current;
    if (!experience?.playing || experience.paused) return;
    experience.paused = true;
    controls.current?.give();
    sound.current?.hear(false);
    setPlay('paused');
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

  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** Where the page must be scrolled for this place of the journey. */
  const top = (place: number) => shareAt(place) * (document.documentElement.scrollHeight - innerHeight);
  const visit = (place: number) => {
    stroll.current?.kill();
    window.scrollTo({ top: top(place), behavior: calm() ? 'auto' : 'smooth' });
  };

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

  /** Alone, or with others; who came by a link is expected. */
  const together = ROOMS
    ? way(words.together.title, () => {
        setSalon((code) => code ?? invent());
        setSays('');
        setAsking(true);
      })
    : null;
  const doors = () => (
    <>
      {flags.salon && together}
      {way(words.enter, () => enter())}
      {!flags.salon && together}
    </>
  );

  if (phase === 'unsupported') {
    return (
      <main className="still">
        <h1 className="only-read">Dune: Arrakis</h1>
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
        <h1 className="only-read">Dune: Arrakis. {words.signature}</h1>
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
          <p className="notice">
            {words.notice} <Credits lines={world.current?.desert?.land.credits ?? []} />
          </p>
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
          salon={room.current ? salon : null}
          onResume={carryOn}
          onLeave={leave}
        />
      )}
      <header ref={header} className="veiled">
        <span className="wordmark">
          <Inked text="Dune" />
        </span>
        <button type="button" className="tongue" lang={other} onClick={() => choose(other)}>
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
        <div ref={journeyLine}>
          <ProgressLine ref={line} onVisit={visit} loading={phase === 'loading' || !inside} />
        </div>
      )}
      {flags.lang === null && phase !== 'failed' && <Entrance open={inside} onChoose={choose} />}
      {asking && salon && !playing && (
        <Together
          code={salon}
          name={name}
          invited={salon === flags.salon}
          says={says}
          ready={play === 'ready' && !busy}
          onName={setName}
          onEnter={() => void join()}
          onClose={() => !busy && setAsking(false)}
        />
      )}
      {flags.stats && <Stats world={world} />}
    </Spoken>
  );
}
