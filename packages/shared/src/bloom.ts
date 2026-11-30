/**
 * Bloom filter over SHA-256 hex hashes of normalized article URLs.
 *
 * The extension downloads this once in a while and checks every link on a page
 * locally, so the server only hears about links that (probably) have comments.
 * The inputs are already uniformly distributed hashes, so the k indices are
 * derived from the hash bytes with double hashing (no extra hashing needed).
 *
 * Wire format (little endian):
 *   0  u8[2]  magic "TB"
 *   2  u8     version (1)
 *   3  u8     k
 *   4  u32    m (bits, multiple of 8)
 *   8  u32    n (entries inserted)
 *  12  u8[]   bit array (m / 8 bytes)
 */

const HEADER = 12;

export class BloomFilter {
  constructor(
    readonly m: number,
    readonly k: number,
    readonly bits: Uint8Array,
    public n = 0,
  ) {}

  /** Size a filter for `capacity` entries at false-positive rate `p`. */
  static create(capacity: number, p = 0.01): BloomFilter {
    const n = Math.max(1, capacity);
    let m = Math.ceil((-n * Math.log(p)) / (Math.LN2 * Math.LN2));
    m = Math.max(1024, Math.ceil(m / 8) * 8);
    const k = Math.min(16, Math.max(1, Math.round((m / n) * Math.LN2)));
    return new BloomFilter(m, k, new Uint8Array(m / 8));
  }

  private *indices(hex: string): Generator<number> {
    const h1 = parseInt(hex.slice(0, 8), 16) >>> 0;
    const h2 = (parseInt(hex.slice(8, 16), 16) | 1) >>> 0;
    for (let i = 0; i < this.k; i++) yield (h1 + i * h2) % this.m;
  }

  add(hex: string): void {
    for (const i of this.indices(hex)) this.bits[i >> 3]! |= 1 << (i & 7);
    this.n++;
  }

  has(hex: string): boolean {
    for (const i of this.indices(hex)) {
      if ((this.bits[i >> 3]! & (1 << (i & 7))) === 0) return false;
    }
    return true;
  }

  serialize(): Uint8Array {
    const out = new Uint8Array(HEADER + this.bits.length);
    const view = new DataView(out.buffer);
    out[0] = 0x54; // T
    out[1] = 0x42; // B
    out[2] = 1;
    out[3] = this.k;
    view.setUint32(4, this.m, true);
    view.setUint32(8, this.n, true);
    out.set(this.bits, HEADER);
    return out;
  }

  static deserialize(input: ArrayBuffer | Uint8Array): BloomFilter {
    const buf = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (buf.length < HEADER || buf[0] !== 0x54 || buf[1] !== 0x42 || buf[2] !== 1) {
      throw new Error('Invalid bloom filter');
    }
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const k = buf[3]!;
    const m = view.getUint32(4, true);
    const n = view.getUint32(8, true);
    const bits = buf.slice(HEADER, HEADER + m / 8);
    if (bits.length !== m / 8) throw new Error('Truncated bloom filter');
    return new BloomFilter(m, k, bits, n);
  }
}
