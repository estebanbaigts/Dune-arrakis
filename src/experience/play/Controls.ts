/** What the visitor asks for, whatever they hold: keyboard and mouse, or two thumbs. */
export interface Wish {
  /** -1..1: to the right, ahead; 0..1: up */
  side: number;
  ahead: number;
  rise: number;
  fast: boolean;
  /** asked for since the last picture: the wings locked, or beating again */
  swap: boolean;
  /** asked for since the last picture: the jets lit, or put out; the same key climbs when the wings beat */
  jets: boolean;
  /** asked for since the last picture: down to the sand */
  land: boolean;
  /** radians the gaze has turned since the last picture: to the right, up */
  turn: number;
  tilt: number;
  /** one only looks around: the craft does not follow the gaze */
  look: boolean;
  /** notches of the wheel since the last picture: away from the craft, or closer */
  zoom: number;
  /** asked for since the last picture: to step aboard, to step out */
  act: boolean;
  /** asked for since the last picture: that the craft come by itself */
  call: boolean;
  /** the guns shoot for as long as one asks; down on one's heels, the hand is in the sand */
  fire: boolean;
  /** asked for since the last picture, down on one's heels: closer to the sand, or back */
  near: boolean;
  /** asked for since the last picture, on foot: the arm in one's hands, or on one's back; the next one; a new load */
  arm: boolean;
  next: boolean;
  load: boolean;
  /** that very one, by its number: in one's hands; there already, back on one's back */
  take: number | null;
  /** they play with two thumbs, on the picture itself */
  thumbs: boolean;
  /** the point of the picture under their finger, or under a mouse that is not ours, -1..1, up; none: null */
  point: { x: number; y: number } | null;
}

/** Nothing at all. */
export const nothing = (): Wish => ({ side: 0, ahead: 0, rise: 0, fast: false, swap: false, jets: false, land: false, turn: 0, tilt: 0, look: false, zoom: 0, act: false, call: false, fire: false, near: false, arm: false, next: false, load: false, take: null, thumbs: false, point: null });

export type Hold = 'up' | 'down' | 'fast' | 'fire';

/** Keys by their place on the keyboard: the same hand on a French one and on an English one. */
const KEYS: Record<string, readonly [side: number, ahead: number, rise: number]> = {
  KeyW: [0, 1, 0], ArrowUp: [0, 1, 0],
  KeyS: [0, -1, 0], ArrowDown: [0, -1, 0],
  KeyA: [-1, 0, 0], ArrowLeft: [-1, 0, 0],
  KeyD: [1, 0, 0], ArrowRight: [1, 0, 0],
  Space: [0, 0, 1],
};
const FAST = ['ShiftLeft', 'ShiftRight'];
const JETS = 'Space';
const LAND = 'KeyC';
const ACT = ['KeyE', 'Enter'];
const LOOK = 'KeyV';
const CALL = 'KeyR';
const FIRE = 'KeyF';
/** The key of the map: the one that writes an M, which is elsewhere on a French keyboard; where the letters are others, the one in its place on an English one. */
export const isPlan = (e: KeyboardEvent) => /^m$/i.test(e.key) || (e.code === 'KeyM' && !/^[ -~]$/.test(e.key));
/** the arms one carries, one key for each; the one in one's hands, loaded again */
const ARMS = ['Digit1', 'Digit2', 'Digit3', 'Numpad1', 'Numpad2', 'Numpad3'];
const LOAD = 'KeyQ';
/** How far the mouse may go from the middle of the wheel, pixels: it comes back as soon as one turns back. */
const DIAL = 90;
/** in PointerEvent.buttons */
const LEFT = 1;
const RIGHT = 2;
/** the key or the eye let go sooner than this, milliseconds, with the gaze turned by less than this, radians: one goes on looking around until the next touch */
const TAP = { time: 280, far: 0.05 };
/** radians per pixel; a thumb has little room to see all around: it goes faster then */
const MOUSE = 0.0021;
const THUMB = 0.0046;
const THUMB_AROUND = 0.0115;
/** how far a thumb pushes the stick, pixels */
export const STICK = 54;
/** without the mouse to ourselves: the gaze turns by itself near the borders of the picture, radians per second; only
 * once the pointer has left them, for the button that was just pressed may be there */
const EDGE = { from: 0.42, speed: 1.7 };

export class Controls {
  /** the mouse belongs to the page: hidden, without borders */
  locked = false;
  /** the browser refused it (a page shown inside another one) */
  refused = false;
  /** a finger has touched the picture */
  touch = false;
  /** an arm in one's hands: to look around is to aim, and a thumb goes no faster then */
  armed = false;
  /** on one's knees, the whole picture is for the hand: nothing walks, any finger is the one that rakes */
  private low = false;
  /** where the left thumb landed and where it is, pixels of the window */
  stick: { x0: number; y0: number; x: number; y: number } | null = null;
  /** the mouse was given back: the visitor wants to stop for a moment */
  onRelease: (() => void) | null = null;
  /** true: the page keeps that key for itself, it writes nothing; `at`: when it went down, milliseconds, however late one hears of it */
  onKey: ((code: string, at: number) => boolean) | null = null;
  /** such a key is let go */
  onLetGo: ((code: string, at: number) => void) | null = null;
  /** the wheel of what one may say is open: how far the mouse went from its middle, pixels, and the gaze stays where it is */
  dial: { x: number; y: number } | null = null;
  /** a click on it */
  onPick: (() => void) | null = null;
  /** one asks for the map */
  onPlan: (() => void) | null = null;
  /** the names of the walking keys, learnt from the ones that are pressed */
  onLayout: ((keys: string) => void) | null = null;

  private readonly held = new Set<string>();
  /** the keys the page keeps, as long as they are down */
  private readonly seized = new Set<string>();
  private readonly buttons = new Set<Hold>();
  private turn = 0;
  private tilt = 0;
  private zoom = 0;
  private act = false;
  private near = false;
  private arm = false;
  private next = false;
  private load = false;
  private pick: number | null = null;
  private call = false;
  private swap = false;
  private jets = false;
  private land = false;
  private thumb: { id: number; x: number; y: number } | null = null;
  private walker = -1;
  private dragging = false;
  /** the right button of the mouse is down; the left one, unless it only gave us the mouse */
  private right = false;
  private left = false;
  private spent = false;
  /** one looks around: for as long as the key or the eye is held, or kept so by a short touch; since when, how far the gaze went, and whether this touch ends it */
  private readonly around = { held: false, kept: false, since: 0, far: 0, ends: false };
  /** pointer in the window, -1..1; has it been away from the borders? */
  private readonly at = { x: 0, y: 0, inside: false, free: false };
  /** the mouse has just been captured */
  private caught = false;
  private readonly off: (() => void)[] = [];
  private active = false;
  /** the mouse has been ours once: a refusal is only for a moment */
  private ever = false;

  constructor(private readonly surface: HTMLElement) {
    const on = <K extends keyof WindowEventMap>(target: EventTarget, type: K, f: (e: WindowEventMap[K]) => void, options?: AddEventListenerOptions) => {
      target.addEventListener(type, f as EventListener, options);
      this.off.push(() => target.removeEventListener(type, f as EventListener, options));
    };
    on(window, 'keydown', (e) => {
      if (!this.active || e.metaKey || e.ctrlKey || e.altKey || e.target instanceof HTMLInputElement) return; // or one is writing
      if (e.code in KEYS || e.code === LAND || e.code === LOOK || e.code === CALL || e.code === FIRE || e.code === LOAD || ARMS.includes(e.code) || FAST.includes(e.code) || ACT.includes(e.code)) {
        // the button of a panel keeps its keys
        if (e.target instanceof HTMLButtonElement && (e.code === 'Space' || e.code === 'Enter')) return;
        e.preventDefault();
      }
      if (this.seized.has(e.code)) e.preventDefault();
      if (e.repeat) return;
      if (isPlan(e)) return this.onPlan?.();
      this.held.add(e.code);
      if (e.code === 'KeyW' && /^[wz]$/i.test(e.key)) this.onLayout?.(e.key.toLowerCase() === 'z' ? 'ZQSD' : 'WASD');
      if (ACT.includes(e.code)) this.act = true;
      if (FAST.includes(e.code)) this.swap = true;
      if (e.code === JETS) this.jets = true;
      if (e.code === LAND) this.land = true;
      if (e.code === CALL) this.call = true;
      if (e.code === LOAD) this.load = true;
      if (ARMS.includes(e.code)) this.pick = ARMS.indexOf(e.code) % 3;
      if (e.code === LOOK && this.low) this.near = true;
      else if (e.code === LOOK) this.look(true, e);
      if (!this.onKey?.(e.code, e.timeStamp)) return;
      this.seized.add(e.code);
      e.preventDefault();
    });
    on(window, 'keyup', (e) => {
      this.held.delete(e.code);
      if (this.seized.delete(e.code)) this.onLetGo?.(e.code, e.timeStamp);
      if (e.code === LOOK) this.look(false, e);
    });
    on(window, 'blur', () => this.drop());
    on(surface, 'pointerdown', (e) => this.down(e));
    on(window, 'pointermove', (e) => this.move(e));
    on(window, 'pointerup', (e) => this.up(e));
    on(window, 'pointercancel', (e) => this.up(e));
    on(document.documentElement, 'pointerleave', () => (this.at.inside = false));
    on(surface, 'wheel', (e) => {
      if (!this.active) return;
      e.preventDefault();
      this.zoom += Math.max(-1, Math.min(1, e.deltaY / 60));
    }, { passive: false });
    on(surface, 'contextmenu', (e) => this.active && e.preventDefault());
    const change = () => {
      const was = this.locked;
      this.locked = this.caught = document.pointerLockElement === surface;
      this.ever ||= this.locked;
      if (was && !this.locked && this.active) {
        this.drop();
        this.onRelease?.();
      }
    };
    const error = () => (this.refused = !this.ever);
    document.addEventListener('pointerlockchange', change);
    document.addEventListener('pointerlockerror', error);
    this.off.push(() => document.removeEventListener('pointerlockchange', change), () => document.removeEventListener('pointerlockerror', error));
  }

  /** Takes the keys and, if it can, the mouse. To call from a click or a key. */
  take() {
    this.active = true;
    this.at.free = false;
    this.drop();
    if (this.touch || matchMedia('(pointer: coarse)').matches || this.refused || this.locked) return;
    try {
      const asked = this.surface.requestPointerLock?.() as unknown as Promise<void> | undefined;
      if (!this.surface.requestPointerLock) this.refused = true;
      asked?.catch?.(() => (this.refused = !this.ever));
    } catch {
      this.refused = !this.ever;
    }
  }

  give() {
    this.active = false;
    this.drop();
    if (document.pointerLockElement === this.surface) document.exitPointerLock();
  }

  /** The buttons of the screen, for thumbs. */
  hold(button: Hold, on: boolean) {
    if (on) this.buttons.add(button);
    else this.buttons.delete(button);
    if (on && button === 'fast') this.swap = true;
    if (on && button === 'up') this.jets = true;
    if (on && button === 'down') this.land = true;
  }

  /** A line of the interface, tapped: step aboard or out, call the craft, lock the wings or let them beat, light the jets or put them out, look around or ahead. */
  press(what: 'act' | 'call' | 'swap' | 'jets' | 'look' | 'near' | 'land' | 'arm' | 'next' | 'load') {
    if (what === 'look') this.around.kept = !this.around.kept;
    else this[what] = true;
  }

  /** The key or the eye, held or let go; a finger that lies on the eye slides from there. */
  look(on: boolean, e: KeyboardEvent | PointerEvent) {
    const { around } = this;
    if (on) {
      Object.assign(around, { held: true, kept: false, since: e.timeStamp, far: 0, ends: around.kept });
      if ('pointerId' in e) this.thumb ??= { id: e.pointerId, x: e.clientX, y: e.clientY };
    } else if (around.held) {
      around.held = false;
      around.kept = !around.ends && e.timeStamp - around.since < TAP.time && around.far < TAP.far;
    }
  }

  /** The button of the guns, pressed or let go; a finger that lies on it slides from there: one aims with the thumb that shoots. */
  trigger(on: boolean, e: PointerEvent) {
    this.hold('fire', on);
    if (on) this.thumb ??= { id: e.pointerId, x: e.clientX, y: e.clientY };
  }

  /** One goes on looking around without holding anything. */
  get kept() {
    return this.around.kept;
  }

  get kneels() {
    return this.low;
  }
  set kneels(on: boolean) {
    if (on === this.low) return;
    this.low = on;
    this.stick = this.thumb = null;
  }

  /** Eyes ahead again: one steps aboard, or out. */
  ahead() {
    this.around.held = this.around.kept = false;
  }

  private drop() {
    this.dial = null;
    this.held.clear();
    for (const code of this.seized) this.onLetGo?.(code, performance.now());
    this.seized.clear();
    this.buttons.clear();
    this.stick = this.thumb = null;
    this.dragging = this.right = this.left = false;
    this.ahead();
    this.turn = this.tilt = this.zoom = 0;
    this.act = this.call = this.swap = this.jets = this.land = this.near = this.arm = this.next = this.load = false;
    this.pick = null;
  }

  /** A finger or a button of the mouse goes down on the picture. */
  down(e: PointerEvent) {
    if (!this.active) return;
    if (e.pointerType !== 'touch') {
      if (this.dial) {
        this.spent = true; // it shoots at nobody
        return this.onPick?.();
      }
      this.spent = !this.locked;
      if (!this.locked && !this.refused) this.take();
      this.dragging = true;
      this.pressed(e);
      return;
    }
    this.touch = true;
    e.preventDefault();
    if (!this.low && !this.stick && e.clientX < innerWidth * 0.45) {
      this.walker = e.pointerId;
      this.stick = { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
    } else this.thumb ??= { id: e.pointerId, x: e.clientX, y: e.clientY };
  }

  private move(e: PointerEvent) {
    if (!this.active) return;
    if (e.pointerType === 'touch') {
      if (this.stick && e.pointerId === this.walker) {
        this.stick.x = e.clientX;
        this.stick.y = e.clientY;
      } else if (this.thumb?.id === e.pointerId) {
        const way = !this.armed && (this.around.held || this.around.kept) ? THUMB_AROUND : THUMB;
        this.gaze((e.clientX - this.thumb.x) * way, (this.thumb.y - e.clientY) * way);
        this.thumb.x = e.clientX;
        this.thumb.y = e.clientY;
      }
      return;
    }
    this.at.x = (2 * e.clientX) / innerWidth - 1;
    this.at.y = (2 * e.clientY) / innerHeight - 1;
    this.at.inside = true;
    if (this.dial) {
      const [x, y] = this.locked ? [this.dial.x + e.movementX, this.dial.y + e.movementY] : [e.clientX - innerWidth / 2, e.clientY - innerHeight / 2];
      const k = this.locked ? Math.min(1, DIAL / Math.max(Math.hypot(x, y), 1)) : 1;
      this.dial = { x: x * k, y: y * k };
      return;
    }
    this.at.free ||= Math.abs(this.at.x) < EDGE.from && Math.abs(this.at.y) < EDGE.from;
    // a second button that goes down or up is a move, not a press; any other move, once the mouse is ours, may forget which are down
    if (e.button !== -1 || !this.locked) this.pressed(e);
    if (!this.locked && !this.dragging) return;
    // some browsers send a wild jump when the mouse is captured
    const jump = this.caught || Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400;
    this.caught = false;
    if (jump) return;
    const way = this.locked ? 1 : -1.6; // dragging pulls the picture along
    this.gaze(way * e.movementX * MOUSE, -way * e.movementY * MOUSE);
  }

  private pressed({ buttons }: PointerEvent) {
    this.right = (buttons & RIGHT) !== 0;
    this.left = !this.spent && (buttons & LEFT) !== 0;
  }

  /** The gaze turns that much, radians: to the right, up. */
  private gaze(turn: number, tilt: number) {
    this.turn += turn;
    this.tilt += tilt;
    this.around.far += Math.abs(turn) + Math.abs(tilt);
  }

  private up(e: PointerEvent) {
    if (e.pointerId === this.walker) {
      this.stick = null;
      this.walker = -1;
    }
    if (this.thumb?.id === e.pointerId) this.thumb = null;
    if (e.pointerType !== 'touch') this.dragging = this.right = this.left = false;
  }

  /** What was asked during the last `dt` seconds. */
  read(dt: number): Wish {
    const { swap, jets, land, turn, tilt, zoom, act, call, near, arm, next, load } = this;
    const w: Wish = { ...nothing(), swap, jets, land, turn, tilt, zoom, act, call, near, arm, next, load, take: this.pick, look: this.right || this.around.held || this.around.kept, thumbs: this.touch };
    this.turn = this.tilt = this.zoom = 0;
    this.act = this.call = this.swap = this.jets = this.land = this.near = this.arm = this.next = this.load = false;
    this.pick = null;
    for (const code of this.held) {
      const k = KEYS[code];
      if (!k) continue;
      w.side += k[0];
      w.ahead += k[1];
      w.rise += k[2];
    }
    w.fast = FAST.some((c) => this.held.has(c)) || this.buttons.has('fast');
    w.fire = this.left || this.held.has(FIRE) || this.buttons.has('fire');
    if (this.buttons.has('up')) w.rise += 1;
    if (this.stick) {
      const [x, y] = [this.stick.x - this.stick.x0, this.stick.y - this.stick.y0];
      const d = Math.hypot(x, y);
      if (d > 6) {
        const k = Math.min(d / STICK, 1) / d;
        w.side += x * k;
        w.ahead -= y * k;
      }
    }
    if (this.low) {
      w.fire ||= this.dragging;
      if (this.thumb) w.point = { x: (2 * this.thumb.x) / innerWidth - 1, y: 1 - (2 * this.thumb.y) / innerHeight };
      else if (!this.touch && !this.locked && this.at.inside) w.point = { x: this.at.x, y: -this.at.y };
    }
    // the mouse stays with the page around us: the gaze turns when it comes near a border
    if (!this.dial && !this.low && this.refused && !this.touch && this.at.inside && this.at.free && !this.dragging) {
      const pull = (v: number) => Math.sign(v) * Math.max(0, (Math.abs(v) - EDGE.from) / (1 - EDGE.from)) ** 1.6;
      w.turn += pull(this.at.x) * EDGE.speed * dt;
      w.tilt -= pull(this.at.y) * EDGE.speed * 0.55 * dt;
    }
    const clamp = (v: number) => Math.max(-1, Math.min(1, v));
    w.side = clamp(w.side);
    w.ahead = clamp(w.ahead);
    w.rise = clamp(w.rise);
    const both = Math.hypot(w.side, w.ahead);
    if (both > 1) {
      w.side /= both;
      w.ahead /= both;
    }
    return w;
  }

  dispose() {
    this.give();
    this.off.forEach((f) => f());
  }
}

/** Names of the four walking keys on this keyboard. */
export async function walkingKeys(): Promise<string> {
  try {
    const layout = await (navigator as unknown as { keyboard: { getLayoutMap(): Promise<Map<string, string>> } }).keyboard.getLayoutMap();
    const names = ['KeyW', 'KeyA', 'KeyS', 'KeyD'].map((c) => layout.get(c)?.toUpperCase());
    if (names.every(Boolean)) return names.join('');
  } catch {
    // Safari and Firefox do not tell
  }
  return /^fr(?!-CA)/i.test(navigator.language) ? 'ZQSD' : 'WASD';
}
