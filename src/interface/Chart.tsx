import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { LANDINGS, LANDS, REGIONS, type Region } from '../content/regions';
import { useWords, type Lang } from '../content/words';
import type { Experience } from '../experience/core/Experience';
import { Credits } from './Credits';

/** A finger that moved less than that, pixels, meant what is under it. */
const TAP = 7;
/** One notch of a wheel, one press of a key: how much farther; a key turns it by so many pixels. */
const NOTCH = 0.0012;
const PRESS = { zoom: 1.25, turn: 60 } as const;
/** The radius of the planet, for the width and the height the words leave free: beside them, or above them in a tall window. */
const FILLS = 0.45;

interface Props {
  world: Experience;
  lang: Lang;
  touch: boolean;
  /** the camera leaves, for a region or back */
  onTravel(): void;
  onLand(region: Region): void;
  onClose(): void;
}

/** The planet from space: one turns it, picks a region, sees it from above, and goes down there. */
export function Chart({ world, lang, touch, onTravel, onLand, onClose }: Props) {
  const words = useWords();
  const { chart } = words;
  const lands = LANDS[lang];
  const { trip } = world.atlas!;
  const dialog = useRef<HTMLDialogElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  /** the region one points at; the one the camera goes to, or is over; it is there */
  const [meant, setMeant] = useState<Region | null>(null);
  const [region, setRegion] = useState<Region | null>(null);
  const [there, setThere] = useState(false);
  const [says, setSays] = useState('');
  const [busy, setBusy] = useState(false);
  const shown = useRef<Region | null>(null);
  shown.current = region ? null : meant;

  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    d.focus(); // itself, not its first name: none is meant before one points at it
    const frame = () => {
      const words = d.querySelector('.chart-all')?.getBoundingClientRect();
      if (!words) return;
      const [w, h] = [innerWidth, innerHeight];
      const [left, bottom] = w > h ? [words.right, h] : [0, words.top];
      trip.frame((left + w) / 2 / w, bottom / 2 / h, (FILLS * Math.min(w - left, bottom)) / h);
    };
    frame();
    addEventListener('resize', frame);
    // the page behind must not scroll
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      trip.zoom(Math.exp(e.deltaY * (e.deltaMode ? 30 : 1) * NOTCH));
    };
    d.addEventListener('wheel', wheel, { passive: false });
    let next = 0;
    const follow = () => {
      next = requestAnimationFrame(follow);
      const spot = shown.current && world.atlas!.marks().find((m) => m.name === shown.current);
      const el = pin.current;
      if (!el) return; // it has just closed
      el.style.opacity = String(spot ? spot.seen : 0);
      if (spot) el.style.transform = `translate(${spot.x * innerWidth}px, ${spot.y * innerHeight}px)`;
    };
    follow();
    return () => {
      cancelAnimationFrame(next);
      removeEventListener('resize', frame);
      d.removeEventListener('wheel', wheel);
      d.close();
    };
  }, [world, trip]);

  // the window may have changed while one was over a region
  useEffect(() => {
    if (!region) dispatchEvent(new Event('resize'));
  }, [region]);

  const mean = (name: Region | null) => {
    setMeant(name);
    if (name) trip.face(name);
  };
  const visit = async (name: Region) => {
    if (region || trip.busy) return;
    setMeant(name);
    setRegion(name);
    setSays('');
    try {
      onTravel();
      if (!(await trip.visit(name))) return setRegion(null);
      setThere(true);
      title.current?.focus();
    } catch (e) {
      console.warn(e);
      setRegion(null);
      setSays(chart.failed);
    }
  };
  const rise = async () => {
    if (!there || busy) return;
    setThere(false);
    onTravel();
    await trip.leave();
    setRegion(null);
  };
  const land = async () => {
    if (!region || !there || busy) return;
    setBusy(true);
    setSays(chart.nears);
    await world.ready(region);
    onLand(region);
  };

  /** one finger turns it, two bring it closer */
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const moved = useRef(0);
  const spread = () => {
    const [a, b] = [...fingers.current.values()];
    return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const down = (e: PointerEvent) => {
    if (e.target !== e.currentTarget || e.button) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (!fingers.current.size) moved.current = 0;
    else moved.current = TAP;
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const move = (e: PointerEvent) => {
    const was = fingers.current.get(e.pointerId);
    if (!was) return;
    const [dx, dy] = [e.clientX - was.x, e.clientY - was.y];
    const apart = spread();
    Object.assign(was, { x: e.clientX, y: e.clientY });
    moved.current += Math.hypot(dx, dy);
    if (apart) trip.zoom(apart / Math.max(spread(), 1));
    else if (moved.current > TAP) trip.turn(dx, dy);
  };
  const up = (e: PointerEvent) => {
    if (!fingers.current.delete(e.pointerId) || fingers.current.size || moved.current >= TAP || region || e.type !== 'pointerup') return;
    const under = world.atlas!.under(e.clientX / innerWidth, e.clientY / innerHeight);
    if (under) void visit(under);
  };
  const back = () => {
    if (busy) return;
    if (region) void rise();
    else onClose();
  };

  const over = region && lands[region];
  return (
    <dialog
      ref={dialog}
      className="chart"
      tabIndex={-1}
      aria-label={chart.open}
      onCancel={(e) => {
        e.preventDefault();
        back();
      }}
      onKeyDown={(e) => {
        const step = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
        if (step) trip.turn(step[0] * PRESS.turn, step[1] * PRESS.turn);
        else if (e.key === '+' || e.key === '=') trip.zoom(1 / PRESS.zoom);
        else if (e.key === '-') trip.zoom(PRESS.zoom);
        else return;
        e.preventDefault();
      }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      <div ref={pin} className="chart-pin" aria-hidden="true">
        <span>{meant && lands[meant].name}</span>
      </div>
      {!region && (
        <section className="chart-all">
          <h2>Ocrane</h2>
          <p>{chart.line}</p>
          <ul onPointerLeave={() => setMeant(null)} onBlur={() => setMeant(null)}>
            {REGIONS.map((name) => (
              <li key={name}>
                <button type="button" data-region={name} className={LANDINGS[name] ? 'open' : undefined} onPointerEnter={(e) => e.pointerType === 'mouse' && mean(name)} onFocus={(e) => e.target.matches(':focus-visible') && mean(name)} onClick={() => void visit(name)}>
                  {lands[name].name}
                  <span className="only-read">. {LANDINGS[name] ? chart.down : chart.look}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="chart-key" aria-hidden="true">
            <span className="open">{chart.down}</span>
            <span>{chart.look}</span>
          </p>
          <p className="ways">
            <button type="button" className="again" onClick={onClose}>
              {words.close}
            </button>
            <Credits lines={world.atlas!.planet.credits} intro={chart.measured} />
          </p>
        </section>
      )}
      {over && (
        <section className={there ? 'chart-one' : 'chart-one far'}>
          <h2 ref={title} tabIndex={-1}>
            {over.name}
          </h2>
          <p>{over.about}</p>
          <p className="ways">
            {LANDINGS[region] && (
              <button type="button" className="again" disabled={!there || busy} onClick={() => void land()}>
                {chart.land}
              </button>
            )}
            <button type="button" className="again" disabled={!there || busy} onClick={() => void rise()}>
              {chart.up}
            </button>
          </p>
        </section>
      )}
      <p className="chart-says" role="status">
        {says || (region ? '' : chart.turn[touch ? 'touch' : 'mouse'])}
      </p>
    </dialog>
  );
}
