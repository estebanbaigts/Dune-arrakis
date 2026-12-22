import type { PackEntry } from 'virtual:packs';
import { download, pause } from './download';

const TRIES = 5;

/**
 * Many small files joined in one and compressed. It is unpacked while it
 * arrives: each file is handed over as soon as its last byte is there.
 */
export class Pack {
  /** bytes arrived, unpacked */
  got = 0;
  readonly size: number;
  private data: Uint8Array<ArrayBuffer>;
  private readonly places = new Map<string, [number, number]>();
  /** The pack leaves the memory with the last of its files. */
  private readonly unread: Set<string>;
  private waiting: { end: number; go: () => void; no: (e: unknown) => void }[] = [];
  private lost: unknown = null;

  constructor(
    base: string,
    entry: PackEntry,
    private readonly onBytes: () => void,
  ) {
    this.size = entry.size;
    this.data = new Uint8Array(entry.size);
    let at = 0;
    for (const [name, size] of entry.files) {
      this.places.set(name, [at, size]);
      at += size;
    }
    this.unread = new Set(this.places.keys());
    void this.fill(`${base}${entry.file}`);
  }

  async read(name: string): Promise<Uint8Array<ArrayBuffer>> {
    const [at, size] = this.places.get(name)!;
    await this.upTo(at + size);
    const file = this.data.slice(at, at + size);
    if (this.unread.delete(name) && !this.unread.size) this.data = new Uint8Array(0);
    return file;
  }

  private upTo(end: number) {
    return new Promise<void>((go, no) => {
      if (this.got >= end) go();
      else if (this.lost) no(this.lost);
      else this.waiting.push({ end, go, no });
    });
  }

  private async fill(url: string) {
    for (let i = 0; ; i++) {
      let at = 0;
      try {
        await download(
          url,
          (part) => {
            this.take(part, at);
            at += part.length;
          },
          { again: i > 0, inflate: true },
        );
        if (at !== this.size) throw new Error(`${at} bytes instead of ${this.size}`);
        return;
      } catch (e) {
        if (i === TRIES - 1) {
          this.lost = e;
          this.waiting.forEach((w) => w.no(e));
          this.waiting = [];
          return;
        }
        await pause(i);
      }
    }
  }

  /** A second attempt brings the same bytes again: what was handed over stays true. */
  private take(part: Uint8Array<ArrayBuffer>, at: number) {
    if (at + part.length > this.size) throw new Error('not the file asked for');
    this.data.set(part, at);
    if (at + part.length <= this.got) return;
    this.got = at + part.length;
    this.onBytes();
    const ready = this.waiting.filter((w) => w.end <= this.got);
    this.waiting = this.waiting.filter((w) => w.end > this.got);
    ready.forEach((w) => w.go());
  }
}
