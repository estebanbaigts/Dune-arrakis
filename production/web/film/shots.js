// The film of the opening, shot after shot: how long, seconds; how it begins; where the camera is at each moment.
// Someone stands on the crest of a dune; the Gouffre comes from the sun. A frame that stands has framings of its own.
(() => {
  const { stage } = window;
  const { height, step, wait, DEG, x } = stage;
  const { storm } = x;
  const tall = stage.high > stage.wide;
  const mix = (a, b, k) => a + (b - a) * k;
  const smooth = (t, a, b) => {
    const k = Math.min(Math.max((t - a) / (b - a), 0), 1);
    return k * k * (3 - 2 * k);
  };
  /** Metres; where it comes from, degrees. */
  const SPOT = [2880, -2200];
  const FROM = 330;
  const from = FROM * DEG;
  const [s, o] = [Math.sin(from), -Math.cos(from)];
  const crest = height(...SPOT);
  /** So many metres towards it, to the right of that, over the sand there or over `ground`. */
  const at = (ahead, right, up, ground) => {
    const [X, Z] = [SPOT[0] + ahead * s - right * o, SPOT[1] + ahead * o + right * s];
    return [X, (ground ?? height(X, Z)) + up, Z];
  };
  const add = (p, q) => p.map((v, i) => v + q[i]);
  /** A camera held by hand: it breathes; it takes the blow. */
  const hand = (u, k) => [0, 1, 2].map((i) => k * (Math.sin(u * (1.7 + i * 0.6) + i * 2.1) + 0.5 * Math.sin(u * (4.1 + i) + i) + 0.22 * Math.sin(u * (9.7 - i) + 3 * i)));
  const jolt = (u, k) => [0, 1, 2].map((i) => k * (Math.sin(u * (61 + 13 * i) + i) + 0.7 * Math.sin(u * (97 - 11 * i) + 2 * i)));
  const along = ({ at: p, looks }, d) => p.map((v, i) => v + looks[i] * d);
  /** Metres from them to where it comes out; for the last look at them, and at it. */
  const FAR = 1900;
  const TAKES = 1150;
  let shakes = 1;
  /** how far they have looked up, 0..1 */
  let lifts = 0;

  /** Seconds of `Rise` at so many seconds after the sand has opened: its point comes through at 1.35. */
  const RISES = (t) => {
    const at_ = [[0, -4], [1, 1.1], [2.2, 5.2], [3.4, 9.6], [4.5, 13.6]];
    const i = Math.max(1, at_.findIndex(([a]) => a >= t));
    const [[a, p], [b, q]] = t >= 4.5 ? [at_[3], at_[4]] : [at_[i - 1], at_[i]];
    return p + ((q - p) * (t - a)) / (b - a);
  };

  const shots = {
    // it comes
    1: {
      long: 2.9,
      async begin() {
        stage.comes(...SPOT, from, 2650, 150);
        await stage.someone(...SPOT, from);
        wait(4);
      },
      shot(u) {
        const k = u / 2.9;
        const eye = at(mix(-14.5, -12.6, k), tall ? 1.05 : 2.5, 0);
        eye[1] = Math.max(eye[1] + 0.4, crest - 0.25);
        return { camera: { eye: add(eye, hand(u, 0.012)), at: add(at(300, tall ? -3.6 : -20, tall ? 42 : 25, crest), hand(u + 9, 0.5)), fov: tall ? 27 : 19.5 }, sun: [6.5, FROM + (tall ? 4 : 7)], exposure: -1.05, dark: 1 - smooth(u, 0, 0.7) };
      },
    },
    // the sand jumps at one's feet; it goes under, and nothing moves
    2: {
      long: 1.9,
      async begin() {
        shakes = 1;
        stage.comes(...SPOT, from, 1750, 150);
        await stage.someone(...SPOT, from);
        wait(4.2);
      },
      after(dt, u) {
        if (u > 1.15) shakes = Math.max(0, shakes - dt * 5);
        stage.sinks(smooth(u, 0.75, 1.5));
      },
      shot(u) {
        const k = smooth(u, 0, 0.9) * shakes;
        return { camera: { eye: add(at(mix(-3.3, -3, u / 1.9), 0.62, 0.17), add(hand(u, 0.004), jolt(u, 0.006 * k))), at: add(at(6, tall ? 0.1 : -0.5, tall ? 0.98 : 0.42, crest), jolt(u + 1, 0.02 * k)), fov: tall ? 50 : 30 }, sun: [5.2, FROM + 3.4], exposure: -0.9, quake: (0.35 + 0.65 * smooth(u, 0, 0.8)) * shakes };
      },
    },
    // not a sound: they look up
    3: {
      long: 1.4,
      async begin() {
        lifts = 0;
        stage.comes(...SPOT, from, 2650, 150);
        await stage.someone(...SPOT, from, () => ({ pitch: mix(-0.12, 0.42, lifts) }));
        wait(3);
      },
      after(dt, u) {
        lifts = smooth(u, 0.35, 1.25);
      },
      shot(u) {
        return { camera: { eye: add(at(mix(2.5, 2.35, u / 1.4), tall ? 0.9 : 1.15, 1.42, crest), hand(u, 0.004)), at: add(at(0, tall ? 0 : -0.2, tall ? 1.6 : 1.69, crest), hand(u + 4, 0.004)), fov: tall ? 26 : 16 }, sun: [6, FROM + 56], exposure: -1.1, quake: 0 };
      },
    },
    // the desert opens, and it screws itself out of it
    4: {
      long: 3.4,
      async begin() {
        await stage.someone(...SPOT, from);
        stage.rises(...SPOT, from, FAR, (t) => ['Rise', RISES(t)]);
        wait(1);
      },
      shot(u) {
        const blow = u > 0.12 ? Math.exp(-(u - 0.12) / 0.5) : 0;
        const up = smooth(u, 0.2, 3.1);
        const eye = at(mix(-8.6, -7.4, u / 3.4), tall ? 0.45 : 1.75, 0);
        eye[1] = Math.max(eye[1] + 0.35, crest - 0.25);
        return { camera: { eye: add(eye, add(hand(u, 0.012), jolt(u, 0.018 * blow))), at: add(at(1000, tall ? 0 : -90, mix(tall ? 200 : 130, tall ? 470 : 350, up), crest), jolt(u + 2, 8 * blow + 1.2)), fov: tall ? 58 : 44 }, sun: [8, FROM + 30], exposure: mix(-0.9, -0.62, up) };
      },
    },
    // it is for us: its beak opens, and all is dark
    5: {
      long: 2.1,
      begin() {
        stage.nobody();
        stage.rises(...SPOT, from, TAKES, (t) => ['Roar', Math.max(0, 0.2 + 1.3 * (t - 1))]);
        wait(1);
      },
      shot(u) {
        const mouth = stage.bone('Head');
        const k = Math.min(u / 1.98, 1.02) ** 2.3;
        const start = at(0, 0, 1.7);
        const inside = along(mouth, -40);
        const before = add(along(mouth, 700), [0, 170, 0]); // over its arms
        // up from the sand, in front of it, then straight in
        const bend = (i) => mix(mix(start[i], before[i], k), mix(before[i], inside[i], k), k);
        const eye = [0, 1, 2].map(bend);
        const near = smooth(u, 0.9, 1.9);
        return { camera: { eye: add(eye, add(hand(u, 0.05), jolt(u, 0.6 * near))), at: add(along(mouth, -420), add(hand(u + 3, 4), jolt(u + 3, 5 * near + 1))), up: [0.22 * smooth(u, 0.3, 2), 1, 0], fov: tall ? mix(62, 80, k) : mix(38, 62, k) }, sun: [8, FROM + 30], exposure: mix(-0.7, 0.05, near), dark: smooth(u, 1.94, 2.08) };
      },
    },
    // the way out, over the desert of the site: its beak opens at once, and we are thrown between its teeth
    out: {
      long: 1.7,
      matte: true,
      begin() {
        stage.nobody();
        this.pose = stage.hangs(...SPOT, from, 2400);
        storm.clear();
        this.after(0, 0);
      },
      after(dt, u) {
        this.pose('Roar', 2.6 * smooth(u, 0.08, 0.62));
        storm.clear();
      },
      shot(u) {
        const mouth = stage.bone('Head');
        const deep = -175 + 560 * Math.max(0, (u - 0.16) / 1.54) ** 2.2;
        const blow = u > 0.08 ? Math.exp(-Math.max(0, u - 0.1) / 0.22) : 0;
        return { camera: { eye: add(along(mouth, deep), add(hand(u, 1), jolt(u, 2.2 * blow))), at: add(along(mouth, 1200), add(hand(u + 4, 6), jolt(u + 1, 16 * blow))), up: [Math.sin(-0.2 * (1 - smooth(u, 0.1, 1.5))), 1, 0], fov: tall ? 74 : 58 }, sun: [13, FROM + 205], exposure: -0.35, dark: 1 - smooth(u, 0.02, 0.2) };
      },
    },
  };

  let now = null;
  /** One picture of a shot, that many seconds after it begins, without a shutter: to see how it is framed and lit. */
  window.look = async (name, at, passes) => {
    const p = shots[name];
    if (now?.name !== name || now.u > at) {
      now = { name, u: 0, i: 0 };
      await p.begin();
    }
    for (; now.u < at - 1e-6; now.u += 1 / 60) {
      step(1 / 60);
      p.after?.(1 / 60, now.u);
    }
    stage.shoot(p.shot(now.u));
    x.temporal.reset();
    stage.draw(passes);
    const sum = new Float32Array(3 * stage.wide * stage.high);
    stage.add(sum, null);
    return stage.save(sum, 1);
  };
  /** The next pictures of a shot: `moments` of each, while the shutter is open, half of the time. */
  window.roll = async (name, rate, moments, count) => {
    const p = shots[name];
    if (now?.name !== name) {
      now = { name, u: 0, i: 0 };
      await p.begin();
      stage.shoot(p.shot(0));
      x.temporal.reset();
      stage.draw(4);
    }
    const dt = 1 / rate / (2 * moments);
    const pictures = [];
    for (let f = 0; f < count && now.u < p.long - 1e-6; f++) {
      const sum = new Float32Array(3 * stage.wide * stage.high);
      const matte = p.matte ? new Float32Array(sum.length) : null;
      for (let k = 0; k < 2 * moments; k++) {
        step(dt);
        now.u += dt;
        p.after?.(dt, now.u);
        if (k >= moments) continue;
        stage.shoot(p.shot(now.u));
        stage.draw(1);
        stage.add(sum, matte);
      }
      pictures.push([now.i++, stage.save(sum, moments), matte && stage.save(matte, moments)]);
    }
    return { pictures, done: now.u >= p.long - 1e-6 };
  };
})();
