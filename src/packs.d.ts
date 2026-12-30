/** Written by production/web/packs.mjs when the site is built; empty while developing. */
declare module 'virtual:packs' {
  export interface PackEntry {
    /** compressed with zlib */
    file: string;
    when: 'opening' | 'rest' | 'play' | 'deep' | 'rides' | 'ships' | 'toil' | 'grains' | 'sietch';
    device: 'both' | 'phone' | 'computer';
    /** bytes, once unpacked */
    size: number;
    /** name and size of each file, in the order they lie */
    files: [string, number][];
  }
  const packs: PackEntry[];
  export default packs;
}
