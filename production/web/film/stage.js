// In the page of the built site: the desert and the Gouffre of the game, with a camera, a sun and a hazard of the film's own.
// Everything moves by hand, a step at a time: a picture takes as long as it takes.
window.stage = (() => {
  const x = window.__ARRAKIS__;
  const { journey, company } = x;
  const { hunt } = journey;
  const { land } = x.desert;
  const DEG = Math.PI / 180;
  /** what its arms lie on */
  const lies = (hunt.gouffre.lies ??= hunt.gouffre.land);
  const { trail } = x.storm;
  const STILL = { side: 0, ahead: 0, rise: 0, fast: false, swap: false, jets: false, land: false, turn: 0, tilt: 0, look: false, zoom: 0, act: false, hold: false, call: false, thumbs: false };
  // the same hazard for every shape of the film
  let seed = 7;
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let v = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    v = (v + Math.imul(v ^ (v >>> 7), 61 | v)) ^ v;
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
  };

  // ---- the camera, the sun and what the eye sees, held by the film and not by the journey
  const camera = { eye: [0, 0, 0], at: [0, 0, -1], up: [0, 1, 0], fov: 40 };
  const sun = { height: 8, from: 0 };
  let [exposure, dark, quake] = [0, 0, null];
  const set = x.light.set.bind(x.light);
  // `from`: where the sun stands, as on the compass of the game: 0 the north, 90 the east
  const compass = () => Math.atan2(x.light.uniforms.uSunDir.value.x, -x.light.uniforms.uSunDir.value.z) / DEG;
  set(8, 0);
  const zero = compass();
  set(8, 10);
  const sign = Math.round((compass() - zero) / 10) || 1;
  x.light.set = () => set(sun.height, (sun.from - zero) * sign);
  journey.aim = (c) => {
    c.fov = camera.fov;
    c.up.set(...camera.up);
    c.position.set(...camera.eye);
    c.lookAt(...camera.at);
    c.up.set(0, 1, 0);
    c.updateProjectionMatrix();
    c.updateMatrixWorld(true);
  };
  const hold = (name, get) => Object.defineProperty(journey, name, { configurable: true, get, set() {} });
  hold('iris', () => exposure);
  hold('light', () => 1 - dark);
  hold('rush', () => 0);
  hold('quake', () => quake ?? hunt.quake);
  const shoot = (shot) => {
    Object.assign(camera, { up: [0, 1, 0] }, shot.camera);
    if (shot.sun) [sun.height, sun.from] = shot.sun;
    exposure = shot.exposure ?? exposure;
    dark = shot.dark ?? 0;
    quake = shot.quake ?? null;
  };

  // ---- time
  let clock = 0;
  let keep = null;
  let stand = null;
  const step = (dt) => {
    keep?.();
    clock += dt;
    stand?.();
    x.clock += dt;
    x.go(dt, STILL);
    if (hunt.dark < 1) hunt.dark = 0;
    company.step(dt);
  };
  const wait = (seconds) => {
    for (let t = 0; t < seconds - 1e-6; t += 1 / 60) step(1 / 60);
  };

  // ---- the picture
  let [w, h] = [0, 0];
  const size = (wide, high) => {
    [w, h] = [wide, high];
    x.pace.share = x.pace.scale = 1;
    x.frame = '';
    x.renderer.setPixelRatio(1);
    x.renderer.setSize(w, h, false);
    x.camera.aspect = w / h;
    x.sizeTargets();
    x.temporal.reset();
  };
  const draw = (passes = 1) => {
    x.state.dawn = x.state.free = x.curtain.light = 1;
    x.playing = true;
    x.stage = null;
    x.draw(x.clock, passes);
  };
  const LINEAR = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2);
  /** What is nearer than 700 m is a part of it: 1 - exp(-700 / 1500), as the engine packs a distance, in half precision. */
  const NEAR = 13816;
  let far = null;
  /** Adds the picture to the others the open shutter has seen, in light; `matte`: only its mouth, and where that is. */
  const add = (sum, matte) => {
    const gl = x.renderer.getContext();
    const p = new Uint8Array(4 * w * h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, p);
    if (matte) {
      if (far?.length !== p.length) far = new Uint16Array(p.length);
      x.renderer.readRenderTargetPixels(x.post.target, 0, 0, w, h, far);
    }
    for (let i = 0, k = 0; i < p.length; i += 4, k += 3) {
      if (matte) {
        // the sign only says that it moves by itself
        if ((far[i + 3] & 0x7fff) > NEAR) {
          for (let c = 0; c < 3; c++) matte[k + c] += dark;
          continue;
        }
        for (let c = 0; c < 3; c++) matte[k + c]++;
      }
      for (let c = 0; c < 3; c++) sum[k + c] += LINEAR[p[i + c]];
    }
  };
  const paper = document.createElement('canvas');
  const save = (sum, n) => {
    [paper.width, paper.height] = [w, h];
    const c = paper.getContext('2d');
    const image = c.createImageData(w, h);
    for (let row = 0; row < h; row++) {
      for (let q = 0; q < w; q++) {
        const to = 4 * ((h - 1 - row) * w + q);
        for (let k = 0; k < 3; k++) image.data[to + k] = 255 * (sum[3 * (row * w + q) + k] / n) ** (1 / 2.2);
        image.data[to + 3] = 255;
      }
    }
    c.putImageData(image, 0, 0);
    return paper.toDataURL('image/jpeg', 0.97).split(',')[1];
  };

  // ---- the actors
  let craft = null;
  return {
    x, land, hunt, DEG, shoot, step, wait, size, draw, add, save,
    height: (X, Z) => land.height(X, Z),
    get wide() { return w; },
    get high() { return h; },
    /** Someone stands there and looks that way: one of the Fremen of the game with others. There once they are dressed, down to the finest thread. */
    async someone(X, Z, azimuth, look = () => ({})) {
      company.clock = () => clock;
      if (!company.guests.size) {
        company.hear({ t: 'hi', you: 1, place: 0, who: [[2, 0, 'x']], worm: 0 });
      }
      if (!craft) {
        company.told.at = -1e9;
        craft = company.tell(journey).c.slice();
      }
      stand = () => {
        const c = craft.slice();
        [c[0], c[1], c[2], c[3]] = [X + 9000, 0, Z + 9000, 0];
        company.hear({ t: 's', id: 2, T: Math.round(clock * 1000), c, f: [X, Z, 0, 0, azimuth, look().pitch ?? 0, 0] });
      };
      stand(); // they are dressed once they have said who they are
      const { figure } = company.guests.get(2);
      const wait = () => new Promise((go) => setTimeout(go, 50));
      while (!figure.dressed) await wait();
      const { kind } = figure.fremen;
      kind.approach();
      while (!kind.fine) await wait();
    },
    nobody() { stand = null; },
    /** It comes under the sand from that side, so many metres away, metres per second. */
    comes(X, Z, from, away, pace, dust = 0.3) {
      const { heave } = land;
      hunt.rest();
      heave.end();
      journey.mode = 'walking';
      journey.walker.place(X, Z);
      journey.azimuth = from;
      hunt.at.set(X + Math.sin(from) * away, 0, Z - Math.cos(from) * away);
      Object.assign(hunt, { way: from + Math.PI, pace, seen: true, met: false });
      heave.begin(X + Math.sin(from) * 1500, Z - Math.cos(from) * 1500);
      heave.swelling.high = 140;
      hunt.turnTo('comes');
      hunt.gouffre.land = lies;
      hunt.shown = 1; // the point of its shell stands out of the sand already, and out of the dust
      x.storm.trail = (s, length, pace) => trail.call(x.storm, s, dust * length, pace);
      keep = () => {
        hunt.tremor.heed = 1;
        hunt.tremor.source.set(X, 0, Z);
        hunt.pace = pace;
      };
      keep();
    },
    /** It goes under: 0..1, how much of that is done. */
    sinks(k) {
      hunt.shown = Math.min(hunt.shown, 1 - k);
      land.heave.swelling.high = Math.min(land.heave.swelling.high, 84 * (1 - k));
      if (k > 0.3) x.storm.trail = () => {};
    },
    /**
     * It comes out of the sand on that side, so many metres away, turned towards whoever stands there. `tells`: seconds of the
     * shot → which movement, which second of it, and the one it comes out of, as `Gouffre.pose` takes them.
     */
    rises(X, Z, from, away, tells) {
      const { heave } = land;
      keep = null;
      hunt.rest();
      heave.end();
      journey.mode = 'walking';
      journey.walker.place(X, Z);
      journey.azimuth = from;
      const [ox, oz] = [X + Math.sin(from) * away, Z - Math.cos(from) * away];
      heave.begin(ox, oz);
      hunt.open(ox, oz, from + Math.PI);
      hunt.gouffre.land = lies;
      hunt.turnTo('stands');
      hunt.dust.cry = () => {}; // nothing hides its mouth
      let t = 0;
      hunt.stand = (dt) => {
        t += dt;
        const { gouffre, out } = hunt;
        gouffre.place(out.x, out.y, out.z, from + Math.PI);
        hunt.solids.beast = gouffre;
        heave.whirl.even = heave.whirl.much = 1;
        hunt.at.copy(out).setY(0);
        hunt.move(...tells(t).slice(0, 2), dt, tells(t)[2]);
      };
    },
    /** It hangs in the sky, over everything that could be taken for a part of it. */
    hangs(X, Z, from, high) {
      this.rises(X, Z, from, 0, () => ['Watch', 0]);
      const { gouffre } = hunt;
      const y = land.height(X, Z) + high;
      gouffre.land = () => y - 320; // no sand under its arms: they hang out of the picture
      hunt.stand = () => {};
      hunt.solids.beast = gouffre;
      land.heave.end();
      return (act, second) => {
        gouffre.place(X, y, Z, from + Math.PI);
        gouffre.pose(act, second);
      };
    },
    /** One of its bones: where it is, and where it points. */
    bone(name) {
      let it = null;
      hunt.gouffre.group.traverse((o) => { if (o.name === name) it = o; });
      const e = it.matrixWorld.elements;
      return { at: [e[12], e[13], e[14]], looks: [e[8], e[9], e[10]] };
    },
  };
})();
