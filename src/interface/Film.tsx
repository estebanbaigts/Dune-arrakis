import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useWords } from '../content/words';
import tall from '../assets/film/tall.mp4';
import tallOpen from '../assets/film/tall.webm';
import tallStill from '../assets/film/tall.webp';
import wide from '../assets/film/wide.mp4';
import wideOpen from '../assets/film/wide.webm';
import wideStill from '../assets/film/wide.webp';
import tallOut from '../assets/film/tall-out.mp4';
import tallOutOpen from '../assets/film/tall-out.webm';
import wideOut from '../assets/film/wide-out.mp4';
import wideOutOpen from '../assets/film/wide-out.webm';
import { teeth } from './teeth';

/** Shot twice, for a screen that lies and for one that stands: the one every machine has a chip for comes first. */
const FILMS = {
  wide: { files: [[wide, 'video/mp4'], [wideOpen, 'video/webm']], still: wideStill, out: [wideOut, wideOutOpen] },
  tall: { files: [[tall, 'video/mp4'], [tallOpen, 'video/webm']], still: tallStill, out: [tallOut, tallOutOpen] },
} as const;
/** A screen narrower than that for its height stands. */
const STANDS = 0.8;
/** Seconds: the picture has not moved for so long: one is told what is awaited; the desert is there, one goes to it. */
const STUCK = { told: 0.8, enough: 2.5 };
/** Seconds of the film left: enough of them to get the craft ready meanwhile. */
const LEFT = 3;
/** Seconds: nothing but the dark, while the desert draws its first pictures; its mouth opens at once, or never will; how long that takes at most. */
const OUT = { dark: 0.8, late: 1.5, longest: 4 };
/** Without it, the dark clears, seconds: for whoever has no film, and for those who asked for less movement. */
const CLEARS = { film: 1.6, calm: 0.7 };

export interface FilmHandle {
  /** share of the desert that has arrived, 0..1 */
  load(share: number): void;
  /** all of it is there; true: there is still a part of the film to see */
  ready(): boolean;
}

interface Props {
  /** the desert was lost on the way and is asked for again: one has already seen the film */
  again: boolean;
  touch: boolean;
  /** one hears it */
  heard: boolean;
  onPlay: (film: HTMLVideoElement) => void;
  /** one sees nothing but the dark: the desert may be drawn behind */
  onDark: () => void;
  /** its mouth opens again */
  onOpen: () => void;
  onOut: () => void;
}

/**
 * The opening: a film, shot in the desert of the site with its own Gouffre
 * (production/web/make_film.mjs). It comes for us and swallows us: the dark.
 * Then its mouth opens again, all at once, and throws us out between its teeth;
 * what one sees through them is the desert of the site itself. It loads
 * meanwhile; if it takes longer than the film, a light waits in the dark, and
 * grows with what arrives.
 */
export const Film = forwardRef<FilmHandle, Props>(function Film({ again, touch, heard, onPlay, onDark, onOpen, onOut }, ref) {
  const words = useWords();
  const [calm] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [shape] = useState<keyof typeof FILMS>(() => (innerWidth < innerHeight * STANDS ? 'tall' : 'wide'));
  /** playing; the browser does not want to; over */
  const [reel, setReel] = useState<'on' | 'refused' | 'over'>(calm ? 'refused' : again ? 'over' : 'on');
  /** nothing moves: what is one waiting for? */
  const [stuck, setStuck] = useState(false);
  const [share, setShare] = useState(0);
  const [there, setThere] = useState(false);
  /** its mouth opens; without that, the dark clears */
  const [out, setOut] = useState<'no' | 'opens' | 'clears'>('no');
  const film = useRef<HTMLVideoElement>(null);
  const bite = useRef<HTMLCanvasElement>(null);
  /** the second film, whole: nothing may hold it up when it starts */
  const exit = useRef<HTMLVideoElement | null>(null);
  const latest = useRef({ onPlay, onDark, onOpen, onOut, reel });
  latest.current = { onPlay, onDark, onOpen, onOut, reel };
  const { files, still, out: outs } = FILMS[shape];

  useImperativeHandle(ref, () => ({
    load: (now) => setShare(Math.floor(100 * now) / 100),
    ready() {
      setThere(true);
      const video = film.current;
      return latest.current.reel === 'on' && video !== null && video.duration - video.currentTime > LEFT;
    },
  }), []);

  useEffect(() => {
    if (calm) return;
    const video = document.createElement('video');
    const [mp4, webm] = outs;
    let address = '';
    let gone = false;
    video.muted = video.defaultMuted = video.playsInline = true;
    video.preload = 'auto';
    fetch(video.canPlayType('video/mp4; codecs="avc1.640020"') ? mp4 : webm)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((film) => {
        if (gone) return;
        video.src = address = URL.createObjectURL(film);
        exit.current = video;
      })
      .catch((e: unknown) => console.warn('Its mouth will not open again:', e));
    return () => {
      gone = true;
      exit.current = null;
      video.pause();
      video.removeAttribute('src');
      URL.revokeObjectURL(address);
    };
  }, [calm, outs]);

  // it starts by itself; a phone that saves its battery waits for a finger, and a page one comes back to has stopped it
  useEffect(() => {
    const video = film.current;
    if (!video) return;
    const start = () => {
      if (document.hidden || video.ended || !video.paused) return;
      video.play().then(
        () => setReel((now) => (now === 'refused' ? 'on' : now)),
        (e: Error) => e.name !== 'AbortError' && setReel((now) => (now === 'on' ? 'refused' : now)),
      );
    };
    video.muted = video.defaultMuted = true;
    start();
    document.addEventListener('visibilitychange', start);
    window.addEventListener('pointerup', start);
    return () => {
      document.removeEventListener('visibilitychange', start);
      window.removeEventListener('pointerup', start);
    };
  }, []);

  // a film that stops on the way keeps nobody out of the desert
  useEffect(() => {
    if (reel !== 'on') return;
    let [at, since] = [-1, performance.now()];
    const look = window.setInterval(() => {
      const now = film.current?.currentTime ?? 0;
      if (now !== at || document.hidden) [at, since] = [now, performance.now()];
      const seconds = (performance.now() - since) / 1000;
      setStuck(seconds > STUCK.told);
      if (there && seconds > STUCK.enough) setReel('over');
    }, 250);
    return () => clearInterval(look);
  }, [reel, there]);

  // out of the dark: the desert is there, and there is nothing left to see before it
  const goes = there && reel !== 'on';
  useEffect(() => {
    if (!goes) return;
    latest.current.onDark();
    const clocks: number[] = [];
    const later = (seconds: number, go: () => void) => clocks.push(window.setTimeout(go, 1000 * seconds));
    let still = true;
    let bites: ReturnType<typeof teeth> = null;
    const leave = () => still && latest.current.onOut();
    const clear = () => {
      setOut('clears');
      later(calm ? CLEARS.calm : CLEARS.film, leave);
    };
    const open = () => {
      const video = exit.current;
      const canvas = bite.current;
      if (!video || !canvas) return clear();
      const next = (go: () => void) => ('requestVideoFrameCallback' in video ? video.requestVideoFrameCallback(go) : requestAnimationFrame(go));
      const draw = () => {
        if (!still || (!bites && video.readyState < 2)) return;
        if (!bites) {
          bites = teeth(canvas, video);
          if (!bites) return clear();
          // seen and heard at the same moment, whatever the page has to do next
          flushSync(() => setOut('opens'));
          latest.current.onOpen();
        }
        bites.draw();
        next(draw);
      };
      next(draw);
      video.addEventListener('ended', leave, { once: true });
      video.play().catch(() => bites || clear());
      later(OUT.late, () => bites || clear());
      later(OUT.longest, leave);
    };
    later(calm ? 0 : OUT.dark, calm ? clear : open);
    return () => {
      still = false;
      clocks.forEach(clearTimeout);
      bites?.rest();
    };
  }, [goes, calm]);

  const waits = !there && (reel !== 'on' || stuck);
  const percent = Math.round(100 * share);
  const state = [shape, reel, waits && 'waits', out !== 'no' && out, calm && 'calm'].filter(Boolean).map((s) => `is-${s as string}`);
  return (
    <div className={`film ${state.join(' ')}`} style={{ '--clears': `${calm ? CLEARS.calm : CLEARS.film}s`, '--share': share } as React.CSSProperties}>
      <div className="film-dark" />
      {!calm && !again && (
        <video ref={film} playsInline preload="auto" disablePictureInPicture disableRemotePlayback aria-hidden="true" onPlaying={() => latest.current.onPlay(film.current!)} onEnded={() => setReel('over')}>
          {files.map(([src, type]) => (
            <source key={type} src={src} type={type} />
          ))}
        </video>
      )}
      {reel === 'refused' && <img className="film-still" src={still} alt="" draggable={false} />}
      <i className="film-light" aria-hidden="true" />
      {!calm && <canvas ref={bite} className="film-teeth" aria-hidden="true" />}
      <i className="film-glare" aria-hidden="true" />
      <p className="film-number" aria-hidden="true">
        {percent}&nbsp;%
      </p>
      {/* a voice that reads the screen is told now and then, not a hundred times */}
      <p className="only-read" role="status">
        {!there && words.loading(Math.floor(share * 4) * 25)}
      </p>
      {reel === 'on' && !heard && (
        <button type="button" className="film-word">
          {touch ? words.film.tap : words.film.click}
        </button>
      )}
      {reel === 'on' && there && (
        <button type="button" className="film-word film-skip" onClick={() => setReel('over')}>
          {words.film.skip}
        </button>
      )}
    </div>
  );
});
