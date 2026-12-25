import { raw } from '../experience/core/files';
import exit from '../assets/film/out.mp3';
import track from '../assets/film/sound.mp3';

/** Seconds: farther than that from the picture, it goes back to it; how long it takes to come in, and to fall silent. */
const DRIFT = 0.14;
const FADES = { in: 0.04, out: 0.35 };

/**
 * What one hears of the film of the opening. The film itself is silent, or no
 * browser would start it by itself: its sound follows it, and comes in where
 * the picture is when the visitor first touches the page. Then its mouth opens
 * again, whenever the desert is there, and that is heard at once.
 */
export class Reel {
  private context: AudioContext | null = null;
  private to!: AudioNode;
  private film: HTMLVideoElement | null = null;
  private buffer: AudioBuffer | null = null;
  private opens: AudioBuffer | null = null;
  private loading: Promise<unknown> | null = null;
  private playing: { source: AudioBufferSourceNode; gain: GainNode; since: number } | null = null;

  connect(c: AudioContext, out: AudioNode) {
    this.context = c;
    this.to = out;
    c.addEventListener('statechange', this.keep);
    this.keep();
  }

  /** The film has started. */
  follow(film: HTMLVideoElement) {
    if (this.film === film) return this.keep();
    this.film = film;
    for (const moment of ['timeupdate', 'playing', 'waiting', 'pause'] as const) film.addEventListener(moment, this.keep);
    this.keep();
  }

  /** Is it where the picture is? */
  private keep = () => {
    const { context: c, film } = this;
    if (!c || !film) return;
    const read = async (file: string) => c.decodeAudioData(await raw(file));
    this.loading ??= Promise.all([
      read(track).then((buffer) => {
        this.buffer = buffer;
        this.keep();
      }),
      read(exit).then((buffer) => (this.opens = buffer)),
    ]).catch((e: unknown) => console.warn('A silent film:', e));
    // what is still to be heard once the picture is over is left to end
    if (film.ended || !this.buffer || c.state !== 'running') return;
    if (film.paused || film.seeking || film.readyState < 3) return this.hush();
    const at = film.currentTime;
    if (this.playing && Math.abs(c.currentTime - this.playing.since - at) < DRIFT) return;
    this.hush(FADES.in);
    if (at >= this.buffer.duration) return;
    const source = c.createBufferSource();
    source.buffer = this.buffer;
    const gain = c.createGain();
    gain.gain.setValueAtTime(0, c.currentTime);
    gain.gain.linearRampToValueAtTime(1, c.currentTime + FADES.in);
    source.connect(gain).connect(this.to);
    source.onended = () => gain.disconnect();
    source.start(0, at);
    this.playing = { source, gain, since: c.currentTime - at };
  };

  private hush(fade = FADES.out) {
    if (!this.playing || !this.context) return;
    const { source, gain } = this.playing;
    this.playing = null;
    const t = this.context.currentTime;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setTargetAtTime(0, t, fade / 3);
    source.stop(t + 2 * fade);
  }

  /** Its mouth opens. */
  out() {
    if (this.context?.state !== 'running' || !this.opens) return;
    const source = this.context.createBufferSource();
    source.buffer = this.opens;
    source.connect(this.to);
    source.start();
  }

  /** The film is over, or one does not want to see the rest. */
  rest() {
    const { film } = this;
    if (film) for (const moment of ['timeupdate', 'playing', 'waiting', 'pause'] as const) film.removeEventListener(moment, this.keep);
    if (!film?.ended) this.hush();
    this.film = null;
    this.buffer = null;
  }
}
