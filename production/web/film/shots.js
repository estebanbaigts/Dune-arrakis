// The film of the opening, shot after shot: how long, seconds; how it begins; where the camera is at each moment.
// Someone stands on the crest of a dune; it comes from the sun. A frame that stands has framings of its own.
(() => {
  const { stage } = window;
  const { hunt, height, step, wait, DEG, x } = stage;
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
  const head = (n = 0) => {
    const e = hunt.worm.joints[n].matrixWorld.elements;
    return [e[12], e[13], e[14]];
  };
  /** Its mouth, and where it looks. */
  const mouth = () => {
    const [a, b] = [head(0), head(3)];
    const d = a.map((v, i) => v - b[i]);
    const long = Math.hypot(...d);
    return { lips: a, looks: d.map((v) => v / long) };
  };
  const along = ({ lips, looks }, d) => lips.map((v, i) => v + looks[i] * d);
  /** High over the desert, almost level, its mouth towards the sun. */
  const level = {
    pose(l, p, turn) {
      p.set(0, 620 + 0.05 * l, l);
      turn.set(Math.sin(-0.025), 0, 0, Math.cos(-0.025));
      return 400;
    },
  };
  const lie = (lips, open, dt) => {
    hunt.worm.place(SPOT[0], 0, SPOT[1], (FROM + 180) * DEG);
    hunt.worm.lie(level, lips, open, dt);
  };
  const facing = ({ looks: [a, b, c] }) => [Math.asin(b) / DEG + 1.2, Math.atan2(a, -c) / DEG];
  // nothing may hide its mouth from us: the dust goes the other way
  const { puff } = storm;
  const clear = (on) => {
    storm.puff = !on
      ? puff
      : function (X, Y, Z, vx, vy, vz, ...rest) {
          const k = Math.min(0, 2 * (vx * s + vz * o));
          return puff.call(this, X, Y, Z, vx - k * s, vy, vz - k * o, ...rest);
        };
  };
  let shakes = 1;
  /** how far they have looked up, 0..1 */
  let lifts = 0;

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
        const eye = at(mix(-14.5, -12.6, k), tall ? 0.5 : 2.5, 0);
        eye[1] = Math.max(eye[1] + 0.4, crest - 0.25);
        return { camera: { eye: add(eye, hand(u, 0.012)), at: add(at(300, tall ? 4 : -20, tall ? 42 : 25, crest), hand(u + 9, 0.5)), fov: tall ? 27 : 19.5 }, sun: [6.5, FROM + (tall ? 4 : 7)], exposure: -1.05, dark: 1 - smooth(u, 0, 0.7) };
      },
    },
    // the sand jumps at one's feet, then nothing moves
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
        return { camera: { eye: add(at(mix(2.5, 2.35, u / 1.4), tall ? 0.9 : 1.15, 1.42, crest), hand(u, 0.004)), at: add(at(0, tall ? 0 : -0.2, tall ? 1.6 : 1.67, crest), hand(u + 4, 0.004)), fov: tall ? 26 : 14.5 }, sun: [6, FROM + 56], exposure: -1.1, quake: 0 };
      },
    },
    // the desert bursts open
    4: {
      long: 3,
      async begin() {
        await stage.someone(...SPOT, from);
        stage.takes(...SPOT, from, 1000);
        wait(0.45);
      },
      shot(u) {
        const blow = u > 0.1 ? Math.exp(-(u - 0.1) / 0.5) : 0;
        const up = smooth(u, 0.4, 2.9);
        const eye = at(mix(-8.2, -7.3, u / 3), tall ? 0.45 : 1.75, 0);
        eye[1] = Math.max(eye[1] + 0.35, crest - 0.25);
        return { camera: { eye: add(eye, add(hand(u, 0.012), jolt(u, 0.02 * blow))), at: add(at(1000, tall ? 0 : -70, mix(tall ? 235 : 190, tall ? 470 : 330, up), crest), jolt(u + 2, 9 * blow + 1.5)), fov: tall ? 56 : 40 }, sun: [11, FROM + 24], exposure: -0.9 };
      },
    },
    // it is for us: it swallows us, and all is dark
    5: {
      long: 1.72,
      begin() {
        clear(true);
        stage.takes(...SPOT, from, 1000);
        stage.nobody();
        wait(4.02);
      },
      shot(u) {
        const t = 4.02 + u;
        const near = smooth(t, 4.6, 5.6);
        const [a, b, k] = [head(), at(700, 0, 620, crest), smooth(t, 4.95, 5.55)];
        return { camera: { eye: add(at(0, 0, 1.6), add(hand(u, 0.03), jolt(u, 0.012 * near))), at: add(a.map((v, i) => mix(v, b[i], k)), jolt(u + 3, 3.2 * near + 0.7)), fov: tall ? 74 : 50 }, sun: [11, FROM + 62], exposure: mix(-0.62, -0.4, near), dark: smooth(t, 5.5, 5.74) };
      },
    },
    // the way out, over the desert of the site: its mouth opens at once, and we are thrown between its teeth
    out: {
      long: 1.7,
      matte: true,
      begin() {
        clear(false);
        stage.takes(...SPOT, from, 1000);
        stage.nobody();
        wait(4.3);
        storm.clear();
        this.after(1 / 60, 0);
      },
      after(dt, u) {
        lie(1500 - 60 * u, 0.86 * smooth(u, 0.1, 0.62) + 0.14 * smooth(u, 0.5, 1), dt);
        hunt.worm.veil.mesh.visible = false;
        storm.clear();
      },
      shot(u) {
        const it = mouth();
        const deep = 425 - 315 * Math.max(0, (u - 0.12) / 1.5) ** 2.3;
        const blow = u > 0.08 ? Math.exp(-Math.max(0, u - 0.1) / 0.22) : 0;
        return { camera: { eye: add(along(it, -deep), add(hand(u, 1), jolt(u, 2.5 * blow))), at: add(along(it, 500), add(hand(u + 4, 5), jolt(u + 1, 16 * blow))), up: [Math.sin(-0.16 * (1 - smooth(u, 0.1, 1.5))), 1, 0], fov: tall ? 66 : 50 }, sun: facing(it), exposure: -0.75 + 0.5 * smooth(u, 0.1, 0.6), quake: 0 };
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
