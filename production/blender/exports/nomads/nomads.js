/**
 * The nomads of Ocrane in a Three.js scene: an example for whoever puts them in the site. It is not used by Blender, nor by any other file here.
 *
 *   const spires = await loadNomad('fremen_sentinel.glb', new GLTFLoader().setMeshoptDecoder(MeshoptDecoder));
 *   const someone = spires.spawn({ dye: [0.34, 0.5, 0.86] });     // as many as one likes: they share the shapes and the pictures
 *   scene.add(someone.root);                                      // the feet are at its origin, it looks towards +z, its left hand along +x
 *   someone.update(dt, { pace: 2.6 });                            // every frame: metres per second along the way it faces, less than 0: backwards
 *   someone.update(dt, { does: 'gather' });                       // or 'hang', 'ride', 'fall', 'pilot', 'sandwalk' (with its pace)
 *   someone.see(metres);                                          // how far the eye is: which of the three sizes is drawn
 *   someone.socket(1, target);                                    // the palm of its right hand (0: the left one), where a thing is held
 *
 * The files carry the names the game already knows: sentinel = the Spires, bearer = the Voiles, elder = the Muets. They have the five meshes of the old
 * figures (Body_, Gear_, Cloak_, Front_, Back_ in near, mid, far) and the same moves, with one more: gather (7 s, taking the ember from the sand, on
 * the left knee; it starts and ends standing, play it once). The skeleton is whole: every finger has its own three bones, so whatever adds finger bones
 * to a figure must leave these alone. root.userData also has vrm (standard bone names), follow (the helpers at shoulders, elbows, knees and wrists,
 * already in the clips: recompute them only if bones are moved by code) and hang. Tried with three in Chromium without a graphics card.
 */
import { AnimationMixer, Color, Group, MathUtils, Vector3 } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

const SIZES = ['near', 'mid', 'far'];
const UNTIL = [9, 32];                                    // metres: from there on the next size is enough, for a picture 1,000 points high
const PACES = { walk: 2.6, run: 6.4, sandwalk: 0.41 };    // metres per second at which each looks best
const SOON = { idle: 5, walk: 7, run: 7, sandwalk: 4, hang: 6, ride: 3.2, fall: 7, pilot: 6, gather: 6 };   // how quickly it is taken up, per second

export async function loadNomad(url, loader) {
  const { scene, animations } = await loader.loadAsync(url);
  const root = scene.getObjectByName('Fremen') ?? scene, { clips, tall, who } = root.userData;
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = false;                              // its box is that of the figure at rest: the caller knows better where it is
  });
  const sizes = SIZES.filter((s) => root.getObjectByName(`Body_${s}`));
  return { who, tall, clips, sizes, spawn: (o) => new Someone(root, animations, sizes, o) };
}

class Someone {
  constructor(root, animations, sizes, { dye = [1, 1, 1] } = {}) {
    this.root = new Group();
    this.figure = clone(root);
    this.root.add(this.figure);
    this.sizes = sizes;
    this.clips = root.userData.clips;
    // the cloak and its panels take the dye of whoever wears them: one more material, the same pictures
    const cloth = new Map(), tint = new Color(...dye);
    this.parts = sizes.map((s) => ['Body', 'Gear', 'Cloak', 'Front', 'Back'].map((n) => this.figure.getObjectByName(`${n}_${s}`)));
    for (const part of this.parts) for (const m of part.slice(2)) {
      if (!cloth.has(m.material)) { const c = m.material.clone(); c.color.copy(tint); cloth.set(m.material, c); }
      m.material = cloth.get(m.material);
    }
    this.cloth = [...cloth.values()];
    this.mixer = new AnimationMixer(this.figure);
    this.acts = Object.fromEntries(animations.map((a) => {
      const act = this.mixer.clipAction(a).play();
      act.setEffectiveWeight(a.name === 'idle' ? 1 : 0);
      return [a.name, { act, long: a.duration, share: a.name === 'idle' ? 1 : 0, at: 0 }];
    }));
    this.palms = ['L', 'R'].map((s) => this.figure.getObjectByName(`socket${s}`) ?? this.figure.getObjectByName(`socket.${s}`));
    this.stride = 0;                                      // 0..1 along two steps
    this.pace = 0;
    this.wait = 0;
    this.every = 0;
    this.see(0);
  }

  /** The eye is that far, metres. `high`: of the picture, points. */
  see(away, high = 1000) {
    const k = away * (1000 / high), size = k < UNTIL[0] ? 0 : k < UNTIL[1] ? 1 : 2;
    const at = Math.max(0, this.sizes.indexOf(SIZES[size]) < 0 ? 0 : this.sizes.indexOf(SIZES[size]));
    this.parts.forEach((part, i) => part.forEach((m) => { m.visible = i === at; }));
    this.every = k > 140 ? 1 / 12 : k > 60 ? 1 / 25 : 0;  // from afar nobody counts the pictures of a stride
  }

  update(dt, { does = null, pace = 0 } = {}) {
    const { acts, clips } = this, { smoothstep } = MathUtils;
    this.pace += (pace - this.pace) * (1 - Math.exp(-dt * 10));
    const go = Math.abs(this.pace), want = {};
    if (does && does !== 'sandwalk') want[does] = 1;
    else {
      const moves = smoothstep(go, 0.08, does ? 0.35 : 1.1), run = does ? 0 : smoothstep(go, PACES.walk + 0.3, PACES.run - 0.6);
      want.idle = 1 - moves;
      want[does ?? 'walk'] = moves * (1 - run);
      want.run = moves * run;
    }
    // ---- in step: two steps cover what the moves that are seen cover, more of it the faster one goes
    const seen = ['walk', 'run', 'sandwalk'].map((n) => [n, acts[n].share]), all = seen.reduce((s, [, w]) => s + w, 0);
    const long = all > 1e-3 ? seen.reduce((s, [n, w]) => s + w * clips[n].metres, 0) / all : clips.walk.metres;
    this.stride = (((this.stride + (this.pace * dt) / long) % 1) + 1) % 1;
    let sum = 0;
    for (const [name, a] of Object.entries(acts)) {
      a.share += ((want[name] ?? 0) - a.share) * (1 - Math.exp(-dt * SOON[name]));
      if (a.share < 2e-3 && !want[name]) a.share = 0;
      sum += a.share;
      if (name !== 'gather') a.at = (a.at + dt) % a.long;
      else if (does !== 'gather') a.at = a.share ? a.at : 0;      // once: from its beginning each time, and its last picture is held
      else a.at = Math.min(a.at + dt, a.long - 1e-3);
    }
    this.wait += dt;
    if (this.wait < this.every) return;
    this.wait = 0;
    for (const [name, a] of Object.entries(acts)) {
      a.act.enabled = a.share > 0;
      a.act.setEffectiveWeight(a.share / sum);
      a.act.time = clips[name].metres ? this.stride * a.long : a.at;
    }
    this.mixer.update(0);
  }

  /** The palm of that hand: 0 the left one, 1 the right one. In the world, once its matrices are. */
  socket(i, target = new Vector3()) {
    return this.palms[i].getWorldPosition(target);
  }

  dispose() {
    this.mixer.stopAllAction();
    this.cloth.forEach((m) => m.dispose());
    this.root.removeFromParent();
  }
}
