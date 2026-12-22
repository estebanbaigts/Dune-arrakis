import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { Wind } from '../audio/Wind';
import { flags } from '../content/flags';
import { COPY } from '../content/scenes';
import { Experience } from '../experience/core/Experience';
import { smooth } from '../experience/animation/track';
import { ProgressLine, type ProgressLineHandle } from '../interface/ProgressLine';
import { Stats } from '../interface/Stats';

gsap.registerPlugin(ScrollTrigger);

declare global {
  interface Window {
    __ARRAKIS__?: Experience;
  }
}

type Phase = 'loading' | 'open' | 'unsupported' | 'failed';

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
  const [sound, setSound] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const line = useRef<ProgressLineHandle>(null);
  const header = useRef<HTMLElement>(null);
  const signature = useRef<HTMLDivElement>(null);
  const second = useRef<HTMLDivElement>(null);
  const shade = useRef<HTMLDivElement>(null);
  const wind = useRef<Wind | null>(null);
  const world = useRef<Experience | null>(null);
  /** the world is built once per attempt, each time on a new canvas */
  const [attempt, setAttempt] = useState(0);
  const [reason, setReason] = useState('');
  const losses = useRef(0);

  const again = () => {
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
    for (const veiled of [header, signature, second, shade]) show(veiled.current, 0);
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
    experience.onFrame = ({ progress, dawn }) => {
      show(header.current, smooth(0.35, 0.8, dawn));
      show(signature.current, smooth(0.62, 0.98, dawn) * (1 - smooth(0.035, 0.13, progress)));
      show(second.current, smooth(0.9, 0.985, progress));
      show(shade.current, smooth(0.3, 0.9, dawn));
      line.current?.travel(progress);
      wind.current?.setExposure(progress);
    };

    const letters = () => [...(header.current?.querySelectorAll('[data-ink]') ?? [])];
    experience.places = () => letters().map((el) => el.getBoundingClientRect());
    experience.onTone = (dark) => letters().forEach((el, i) => el.toggleAttribute('data-dark', dark[i]));

    const trigger = ScrollTrigger.create({
      trigger: track.current,
      start: 'top top',
      end: 'bottom bottom',
      onUpdate: (self) => {
        experience.goal = self.progress;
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
        experience.goal = experience.state.progress = trigger.progress;
        experience.start();
        // arriving in the middle of the journey (reload): no need to replay the sunrise
        const resumed = trigger.progress > 0.02;
        dawn = gsap.to(experience.state, { dawn: 1, duration: calm ? 0.01 : resumed ? 1.4 : 9, ease: 'sine.inOut' });
      })
      .catch(fail);

    return () => {
      alive = false;
      dawn?.kill();
      trigger.kill();
      window.removeEventListener('resize', onResize);
      surface.removeEventListener('webglcontextlost', onLoss);
      experience.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  useEffect(() => () => wind.current?.dispose(), []);

  const toggleSound = () => {
    wind.current ??= new Wind();
    if (sound) wind.current.stop();
    else void wind.current.start();
    setSound(!sound);
  };

  const visit = (at: number) => {
    const max = document.documentElement.scrollHeight - innerHeight;
    window.scrollTo({ top: at * max, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };

  if (phase === 'unsupported') {
    return (
      <main className="still">
        <h1 className="only-read">Dune: Arrakis</h1>
        <p className="signature">{COPY.signature}</p>
        <p className="still-note">{COPY.noWebgl}</p>
      </main>
    );
  }

  return (
    <>
      <canvas key={attempt} ref={canvas} className="world" aria-hidden="true" />
      <div ref={shade} className="shade" aria-hidden="true" />
      <main>
        <h1 className="only-read">Dune: Arrakis. {COPY.signature}</h1>
        <div ref={track} className="track" />
        <div ref={signature} className="opening veiled">
          <p className="signature">{COPY.signature}</p>
          <p className="cue">{COPY.cue}</p>
        </div>
        <section ref={second} className="chapter veiled" aria-label={COPY.second.title}>
          <h2>{COPY.second.title}</h2>
          <p>{COPY.second.line}</p>
          <p className="notice">{COPY.notice}</p>
        </section>
      </main>
      <header ref={header} className="veiled">
        <span className="wordmark">
          <Inked text={COPY.name} />
        </span>
        <button type="button" className="sound" aria-pressed={sound} onClick={toggleSound}>
          <Inked text={sound ? COPY.soundOn : COPY.soundOff} />
          <span className={sound ? 'wave is-on' : 'wave'} data-ink="" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
        </button>
      </header>
      {phase === 'failed' ? (
        <div className="still failure" role="alert">
          <p className="still-note">{COPY.failed}</p>
          <button type="button" className="again" onClick={again}>
            {COPY.again}
          </button>
          <p className="notice">{reason}</p>
        </div>
      ) : (
        <ProgressLine ref={line} onVisit={visit} loading={phase === 'loading'} />
      )}
      {flags.stats && <Stats world={world} />}
    </>
  );
}
