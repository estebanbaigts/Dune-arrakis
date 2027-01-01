import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { CAMPS, GOAL } from '../content/camps';
import { useWords, type Words } from '../content/words';
import type { Experience } from '../experience/core/Experience';
import { isPlan } from '../experience/play/Controls';
import { SPOT, type Place, type Places } from '../experience/play/Bearings';
import { plan, type Sheet } from '../experience/world/Plan';
import { AMBER, DOTS, IVORY, NIGHT, SHAPES, drawn, stamp } from './marks';
import { far } from './Names';

/** What one sees first, metres: the middle of the desert, where nearly everything is; half the side of it. Whoever is not there, or that close to its edge, is in the middle. */
const HOME = { x: -900, z: 300, half: 3900, edge: 350 };
/** As close and as far as one may look; no farther aside than that, metres. */
const CLOSE = 900;
const FAR = 9000;
const ASIDE = 10000;
/** A pointer that moved less than this, pixels, chooses; how near a mark, for a mouse and for a finger. */
const TAP = 7;
const NEAR = { mouse: 20, touch: 30 };
/** A square of the grid, metres. */
const SQUARE = 1000;
/** A machine closer than that to the craft, pixels, has no mark of its own. */
const UNDER = 16;
/** Seconds between two looks at the list. */
const SOON = 0.25;

interface View {
  x: number;
  z: number;
  half: number;
}

const clamp = (v: number, low: number, high: number) => Math.min(Math.max(v, low), high);
const kept = ({ x, z, half }: View): View => ({ x: clamp(x, -ASIDE, ASIDE), z: clamp(z, -ASIDE, ASIDE), half: clamp(half, CLOSE, FAR) });
const first = ({ x, z }: { x: number; z: number }): View => {
  const { half, edge } = HOME;
  const there = Math.max(Math.abs(x - HOME.x), Math.abs(z - HOME.z)) < half - edge;
  return { x: there ? HOME.x : x, z: there ? HOME.z : z, half };
};

const nameOf = (p: Place, words: Words) => {
  if (p.who) return p.who.name || words.together.unnamed(p.who.place + 1);
  if (p.ship) return words.ships.names[p.ship];
  return p.ride ? words.rides.names[p.ride] : words.plan.kinds[p.kind as keyof Words['plan']['kinds']];
};

/** What has a mark on the picture, `metres` to a pixel: a machine that waits by the craft is under its mark, or over it if one goes to that machine. The list has all of them. */
const onPicture = ({ all, goal }: Places, metres: number) => {
  const craft = all.find((p) => p.kind === 'craft');
  if (!craft) return all;
  const by = all.filter((p) => p.kind === 'ride' && Math.hypot(p.x - craft.x, p.z - craft.z) / metres <= UNDER);
  const top = by.find((p) => p.id === goal) ?? craft;
  return all.filter((p) => p === top || (p !== craft && !by.includes(p)));
};

interface Props {
  world: Experience;
  touch: boolean;
  onClose(): void;
}

/** The desert from above: where one is, where everything is, and where one chooses to go. */
export function Plan({ world, touch, onClose }: Props) {
  const words = useWords();
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [now, setNow] = useState<Places | null>(() => world.around());
  const view = useRef<View | null>(null);
  /** what lies on the picture, down or moving; how far they went */
  const down = useRef({ at: new Map<number, { x: number; y: number }>(), far: 0 });

  useEffect(() => {
    box.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || !(e.code === 'Escape' || isPlan(e))) return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);

  useEffect(() => {
    const sheets = plan(world.desert.land);
    let last = -Infinity;
    let id = requestAnimationFrame(function look(time) {
      id = requestAnimationFrame(look);
      const seen = world.around();
      if (!seen || !canvas.current) return;
      view.current ??= first(seen.me);
      draw(canvas.current, sheets, view.current, seen, words);
      if (time - last < 1000 * SOON) return;
      last = time;
      setNow(seen);
    });
    return () => cancelAnimationFrame(id);
  }, [world, words]);

  // the page must not scroll: React would not let us say so
  useEffect(() => {
    const at = canvas.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoom(Math.exp(clamp(e.deltaY, -120, 120) * 0.0022), e.clientX, e.clientY);
    };
    at.addEventListener('wheel', wheel, { passive: false });
    return () => at.removeEventListener('wheel', wheel);
  }, []);

  /** Metres of a pixel, and the place under a point of the window. */
  const under = (x: number, y: number) => {
    const r = canvas.current!.getBoundingClientRect();
    const v = view.current!;
    const metres = (2 * v.half) / r.width;
    return { metres, x: v.x - v.half + (x - r.left) * metres, z: v.z - v.half + (y - r.top) * metres };
  };
  /** That place stays under the pointer. */
  const zoom = (by: number, x: number, y: number) => {
    const v = view.current;
    if (!v) return;
    const at = under(x, y);
    const half = clamp(v.half * by, CLOSE, FAR);
    const k = half / v.half;
    view.current = kept({ x: at.x + (v.x - at.x) * k, z: at.z + (v.z - at.z) * k, half });
  };
  const go = (id: string) => {
    const same = world.around()?.goal === id;
    world.toward = same ? null : { id };
    setNow(world.around());
  };
  const choose = (e: PointerEvent) => {
    const at = under(e.clientX, e.clientY);
    const seen = world.around();
    if (!seen) return;
    const near = onPicture(seen, at.metres)
      .map((p) => ({ p, far: Math.hypot(p.x - at.x, p.z - at.z) / at.metres }))
      .filter(({ far }) => far < NEAR[e.pointerType === 'touch' ? 'touch' : 'mouse'])
      .sort((a, b) => a.far - b.far)[0];
    if (near?.p.id === SPOT) world.toward = null;
    else if (near) return go(near.p.id);
    else world.toward = { x: at.x, z: at.z };
    setNow(world.around());
  };

  const press = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.button > 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const d = down.current;
    if (!d.at.size) d.far = 0;
    d.at.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    const d = down.current;
    const was = d.at.get(e.pointerId);
    if (!was || !view.current) return;
    const is = { x: e.clientX, y: e.clientY };
    const other = [...d.at].find(([id]) => id !== e.pointerId)?.[1];
    d.far += Math.hypot(is.x - was.x, is.y - was.y);
    d.at.set(e.pointerId, is);
    if (other) {
      const [a, b] = [was, is].map((p) => Math.max(Math.hypot(p.x - other.x, p.y - other.y), 20));
      return zoom(a / b, other.x, other.y);
    }
    if (d.far < TAP) return;
    const { metres } = under(0, 0);
    const v = view.current;
    view.current = kept({ ...v, x: v.x - (is.x - was.x) * metres, z: v.z - (is.y - was.y) * metres });
  };
  const lift = (e: PointerEvent<HTMLCanvasElement>, chooses: boolean) => {
    const d = down.current;
    if (!d.at.delete(e.pointerId)) return;
    if (d.at.size) d.far = Infinity; // two fingers never choose
    else if (chooses && d.far < TAP) choose(e);
  };

  const { plan: say, camps, comma } = words;
  const told = (metres: number) => far(metres, 0).replace('.', comma);
  const all = [...(now?.all ?? [])].sort((a, b) => a.away - b.away);
  const goal = all.find((p) => p.id === now?.goal);
  const tally = world.journey?.tally;
  return (
    <div ref={box} className="plan" role="dialog" aria-modal="true" aria-label={say.title} tabIndex={-1}>
      <canvas ref={canvas} aria-label={touch ? say.touch : say.choose} onPointerDown={press} onPointerMove={move} onPointerUp={(e) => lift(e, true)} onPointerCancel={(e) => lift(e, false)} onContextMenu={(e) => e.preventDefault()} />
      <div className="plan-side">
        <h2>{say.title}</h2>
        <ul>
          {all.map((p) => (
            <li key={p.id}>
              <button type="button" aria-pressed={p === goal} onClick={() => (p.id === SPOT ? ((world.toward = null), setNow(world.around())) : go(p.id))}>
                <Mark of={p} />
                <span>{nameOf(p, words)}</span>
                <span className="plan-far">{told(p.away)}</span>
              </button>
            </li>
          ))}
        </ul>
        {tally && (
          <div className="plan-round">
            <h3>{say.round(GOAL)}</h3>
            {CAMPS.map((camp, i) => (
              <p key={camp} className={camp === tally.camp ? 'is-ours' : ''}>
                <span>{camp === tally.camp ? say.ours(camps.names[camp]) : camps.names[camp]}</span>
                <span className="plan-far">{Math.round(tally.totals[i])} g</span>
                <i style={{ transform: `scaleX(${Math.min(tally.totals[i] / GOAL, 1)})` }} />
              </p>
            ))}
          </div>
        )}
        <div className="plan-goal">
          <h3>{say.goal}</h3>
          <p className="plan-to">{goal ? `${nameOf(goal, words)}, ${told(goal.away)}` : say.none}</p>
          <p>
            {goal ? say.kept : touch ? say.touch : ''}
            {goal && (
              <button type="button" className="plan-forget" onClick={() => ((world.toward = null), setNow(world.around()))}>
                {say.forget}
              </button>
            )}
          </p>
        </div>
        {!touch && (
          <dl>
            {([[words.click, say.choose], ...say.drag, ['M', say.close]] as const).map(([k, what]) => (
              <div key={k}>
                <dt>
                  <kbd>{k}</kbd>
                </dt>
                <dd>{what}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      <button type="button" className="plan-close" aria-label={say.close} onClick={onClose}>
        <svg viewBox="-12 -12 24 24" aria-hidden="true">
          <path d="M-6 -6L6 6M6 -6L-6 6" />
        </svg>
      </button>
    </div>
  );
}

function Mark({ of }: { of: Place }) {
  const shape = SHAPES[drawn(of)];
  return (
    <svg viewBox="-11 -11 22 22" aria-hidden="true">
      {shape ? shape.line ? <path d={shape.d} fill="none" stroke={shape.ink} strokeWidth="1.8" strokeLinejoin="round" /> : <path d={shape.d} fill={shape.ink} /> : <circle r="4.8" fill={DOTS[of.kind]} />}
    </svg>
  );
}

/** The desert, one's place in it and everybody's. */
function draw(canvas: HTMLCanvasElement, sheets: Sheet[], view: View, seen: Places, words: Words) {
  const { me, goal } = seen;
  const size = canvas.clientWidth;
  const sharp = Math.min(devicePixelRatio, 3);
  const wide = Math.round(size * sharp);
  if (canvas.width !== wide) canvas.width = canvas.height = wide;
  const c = canvas.getContext('2d')!;
  c.setTransform(sharp, 0, 0, sharp, 0, 0);
  c.fillStyle = NIGHT;
  c.fillRect(0, 0, size, size);
  const scale = size / (2 * view.half);
  const X = (x: number) => (x - view.x + view.half) * scale;
  const Z = (z: number) => (z - view.z + view.half) * scale;
  c.imageSmoothingQuality = 'high';
  for (const { picture, half } of sheets) c.drawImage(picture, X(-half), Z(-half), 2 * half * scale, 2 * half * scale);

  // the sandstorm, where it is: thick behind its front, thinner and thinner to the west
  if (seen.storm) {
    const { front, deep, thins, risen } = seen.storm;
    const edge: [number, number][] = Array.from({ length: 49 }, (_, i) => view.z + (i / 24 - 1) * view.half).map((z) => [X(front(z)), Z(z)]);
    const [first, long] = [Math.max(...edge.map(([x]) => x)), (deep + thins) * scale];
    const sand = c.createLinearGradient(first, 0, first - long, 0);
    for (const [at, much] of [[0, 0.95], [deep / (deep + thins), 0.8], [1, 0]]) sand.addColorStop(at, `rgba(196,132,70,${much * Math.min(risen * 1.4, 1)})`);
    c.fillStyle = sand;
    c.beginPath();
    for (const [x, z] of edge) c.lineTo(x, z);
    c.lineTo(first - long, size);
    c.lineTo(first - long, 0);
    c.fill();
    c.strokeStyle = `rgba(255,214,160,${0.8 * risen})`;
    c.lineWidth = 1.5;
    c.beginPath();
    for (const [x, z] of edge) c.lineTo(x, z);
    c.stroke();
  }

  // what one reads must stand out
  const small = size < 420;
  c.fillStyle = 'rgba(251,238,219,0.13)';
  const every = SQUARE * Math.max(1, Math.ceil(24 / (SQUARE * scale)));
  for (let m = Math.ceil((view.x - view.half) / every) * every; m < view.x + view.half; m += every) c.fillRect(X(m) - 0.5, 0, 1, size);
  for (let m = Math.ceil((view.z - view.half) / every) * every; m < view.z + view.half; m += every) c.fillRect(0, Z(m) - 0.5, size, 1);
  const dark = c.createRadialGradient(size / 2, size / 2, size * 0.42, size / 2, size / 2, size * 0.74);
  dark.addColorStop(0, 'rgba(18,10,5,0)');
  dark.addColorStop(1, 'rgba(18,10,5,0.7)');
  c.fillStyle = dark;
  c.fillRect(0, 0, size, size);

  const [mx, mz] = [X(me.x), Z(me.z)];
  const all = onPicture(seen, 1 / scale);
  const to = all.find((p) => p.id === goal);
  if (to) {
    const [x, y] = [X(to.x), Z(to.z)];
    c.strokeStyle = AMBER;
    c.lineWidth = 2;
    c.lineCap = 'round';
    c.setLineDash([2, 7]);
    c.beginPath();
    c.moveTo(mx, mz);
    c.lineTo(x, y);
    c.stroke();
    c.setLineDash([]);
    c.lineWidth = 1.5;
    c.fillStyle = 'rgba(255,138,42,0.18)';
    c.beginPath();
    c.arc(x, y, 19, 0, 7);
    c.fill();
    c.stroke();
  }
  // what one looks at
  const reach = small ? 54 : 74;
  const cone = c.createRadialGradient(mx, mz, 0, mx, mz, reach);
  cone.addColorStop(0, 'rgba(251,238,219,0.5)');
  cone.addColorStop(1, 'rgba(251,238,219,0)');
  c.fillStyle = cone;
  c.beginPath();
  c.moveTo(mx, mz);
  c.arc(mx, mz, reach, me.heading - Math.PI / 2 - 0.42, me.heading - Math.PI / 2 + 0.42);
  c.fill();

  // the last drawn lies on top
  const first = [...all].sort((a, b) => Number(b.id === goal) - Number(a.id === goal) || Number(!!a.who) - Number(!!b.who) || a.away - b.away);
  for (let i = first.length - 1; i >= 0; i--) stamp(c, drawn(first[i]), X(first[i].x), Z(first[i].z), 1.35);
  c.save();
  c.translate(mx, mz);
  c.rotate(me.heading);
  c.beginPath();
  c.moveTo(0, -13);
  c.lineTo(9, 10);
  c.lineTo(0, 5);
  c.lineTo(-9, 10);
  c.closePath();
  c.lineWidth = 2;
  c.strokeStyle = NIGHT;
  c.stroke();
  c.fillStyle = IVORY;
  c.fill();
  c.restore();

  c.lineJoin = 'round';
  c.strokeStyle = 'rgba(18,10,5,0.72)';
  c.fillStyle = IVORY;
  const write = (text: string, x: number, y: number, font: string, thick = 3.5) => {
    c.font = font;
    c.lineWidth = thick;
    c.strokeText(text, x, y);
    c.fillText(text, x, y);
  };
  /** what is written, and the marks: nothing is written over them */
  const taken = [...first.map((p) => [X(p.x) - 10, Z(p.z) - 10, X(p.x) + 10, Z(p.z) + 10]), [mx - 12, mz - 12, mx + 12, mz + 12], [size - 44, 0, size, 54], [0, size - 40, 30 + every * scale, size]];
  /** beside its mark, on the right if there is room, else on the left, below, above; else nowhere: the list has it */
  const label = (x: number, y: number, one: string, two: string, [font, high]: [string, number]) => {
    c.font = font;
    let w = c.measureText(one).width;
    c.font = SMALL;
    w = Math.max(w, two ? c.measureText(two).width : 0);
    const tall = high + (two ? 13 : 0);
    for (const [dx, dy] of [[15, -tall / 2], [-15 - w, -tall / 2], [-w / 2, 15], [-w / 2, -15 - tall]]) {
      const [l, t] = [x + dx, y + dy];
      const r = [l - 3, t - 1, l + w + 3, t + tall + 2];
      if (r[0] < 4 || r[1] < 4 || r[2] > size - 4 || r[3] > size - 4 || taken.some((q) => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1])) continue;
      taken.push(r);
      write(one, l, t + high * 0.8, font);
      if (two) write(two, l, t + high + 10, SMALL);
      return;
    }
  };
  const big: [string, number] = [`500 ${small ? 15 : 19}px 'Ibarra Real Nova', serif`, small ? 14 : 17];
  const plain: [string, number] = ['400 12px B612, sans-serif', 12];
  const told = (metres: number) => far(metres, 0).replace('.', words.comma);
  for (const p of first) {
    const [x, y] = [X(p.x), Z(p.z)];
    if (x < 0 || y < 0 || x > size || y > size) continue;
    label(x, y, nameOf(p, words), told(p.away) + (p.left ? ` · ${Math.round(p.left)} g` : ''), p.who ? plain : big);
  }
  label(mx, mz, words.plan.you, '', ['700 12px B612, sans-serif', 12]);

  c.textAlign = 'center';
  c.fillStyle = AMBER;
  c.beginPath();
  c.moveTo(size - 24, 12);
  c.lineTo(size - 18, 30);
  c.lineTo(size - 24, 26);
  c.lineTo(size - 30, 30);
  c.fill();
  c.fillStyle = IVORY;
  write(words.compass[0], size - 24, 45, '700 12px B612, sans-serif');
  const bar = every * scale;
  c.fillRect(18, size - 19, bar, 1.6);
  c.fillRect(18, size - 24, 1.6, 6);
  c.fillRect(18 + bar - 1.6, size - 24, 1.6, 6);
  write(`${every / 1000} km`, 18 + bar / 2, size - 25, SMALL);
  c.textAlign = 'left';
}

const SMALL = '400 11px B612, sans-serif';
