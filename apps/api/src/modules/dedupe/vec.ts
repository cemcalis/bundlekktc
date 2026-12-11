/**
 * Compact vector helpers: float16 BLOB codec (2 bytes per dimension, ~1e-3 relative error: invisible in a cosine),
 * unit normalisation and a typed-array dot product. No native dependency; a 1024-d dot is ~1 microsecond.
 */
const f32 = new Float32Array(1);
const u32 = new Uint32Array(f32.buffer);

export function toHalf(x: number): number {
  f32[0] = x;
  const b = u32[0] as number;
  const sign = (b >>> 16) & 0x8000;
  const exp = ((b >>> 23) & 0xff) - 127 + 15;
  let man = b & 0x7fffff;
  if (exp >= 31) return sign | 0x7c00; // overflow -> inf (never happens for unit vectors)
  if (exp <= 0) {
    if (exp < -10) return sign;
    man = (man | 0x800000) >> (1 - exp);
    return sign | ((man + 0x1000) >> 13);
  }
  // round to nearest even-ish
  let h = sign | (exp << 10) | (man >> 13);
  if (man & 0x1000) h++;
  return h;
}

export function fromHalf(h: number): number {
  const sign = h & 0x8000 ? -1 : 1;
  const exp = (h >> 10) & 0x1f;
  const man = h & 0x3ff;
  if (exp === 0) return sign * 2 ** -14 * (man / 1024);
  if (exp === 31) return man ? Number.NaN : sign * Number.POSITIVE_INFINITY;
  return sign * 2 ** (exp - 15) * (1 + man / 1024);
}

export function normalize(v: Float32Array): Float32Array {
  let s = 0;
  for (let i = 0; i < v.length; i++) s += (v[i] as number) * (v[i] as number);
  const n = Math.sqrt(s);
  if (n === 0) return v;
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) out[i] = (v[i] as number) / n;
  return out;
}

export function encodeF16(v: Float32Array): Buffer {
  const buf = Buffer.allocUnsafe(v.length * 2);
  for (let i = 0; i < v.length; i++) buf.writeUInt16LE(toHalf(v[i] as number), i * 2);
  return buf;
}

let HALF_LUT: Float32Array | null = null;
const halfLut = (): Float32Array => {
  if (!HALF_LUT) {
    HALF_LUT = new Float32Array(65536);
    for (let i = 0; i < 65536; i++) HALF_LUT[i] = fromHalf(i);
  }
  return HALF_LUT;
};

export function decodeF16(b: Uint8Array): Float32Array {
  const lut = halfLut();
  const out = new Float32Array(b.byteLength >> 1);
  for (let i = 0; i < out.length; i++)
    out[i] = lut[((b[i * 2] as number) | ((b[i * 2 + 1] as number) << 8)) & 0xffff] as number;
  return out;
}

/** Dot product of two equal-length vectors (cosine when both are unit vectors). */
export function dot(a: Float32Array, b: Float32Array): number {
  const n = Math.min(a.length, b.length);
  let s0 = 0;
  let s1 = 0;
  let s2 = 0;
  let s3 = 0;
  let i = 0;
  for (; i + 3 < n; i += 4) {
    s0 += (a[i] as number) * (b[i] as number);
    s1 += (a[i + 1] as number) * (b[i + 1] as number);
    s2 += (a[i + 2] as number) * (b[i + 2] as number);
    s3 += (a[i + 3] as number) * (b[i + 3] as number);
  }
  for (; i < n; i++) s0 += (a[i] as number) * (b[i] as number);
  return s0 + s1 + s2 + s3;
}

/**
 * Brute-force nearest-neighbour index over unit vectors (one contiguous buffer, ids in insertion order).
 * Intended for a time-windowed candidate set of a few thousand vectors.
 */
export class VecIndex {
  private buf: Float32Array;
  private ids: string[] = [];
  private ts: number[] = [];
  private pos = new Map<string, number>();
  constructor(
    readonly dim: number,
    cap = 4096,
  ) {
    this.buf = new Float32Array(cap * dim);
  }
  get size() {
    return this.ids.length;
  }
  has(id: string) {
    return this.pos.has(id);
  }
  add(id: string, v: Float32Array, t = 0): void {
    if (v.length !== this.dim || this.pos.has(id)) return;
    if ((this.ids.length + 1) * this.dim > this.buf.length) {
      const nb = new Float32Array(this.buf.length * 2);
      nb.set(this.buf);
      this.buf = nb;
    }
    this.buf.set(v, this.ids.length * this.dim);
    this.pos.set(id, this.ids.length);
    this.ids.push(id);
    this.ts.push(t);
  }
  /** Top-k cosine neighbours of `q` (excluding `skipId`), best first. */
  search(
    q: Float32Array,
    k: number,
    skipId?: string,
    minCos = -1,
    /** only entries whose timestamp lies in [from, to] are scanned (the clustering window is +-48 h) */
    range?: { from: number; to: number },
  ): { id: string; cos: number }[] {
    const out: { id: string; cos: number }[] = [];
    const d = this.dim;
    let floor = minCos;
    for (let r = 0; r < this.ids.length; r++) {
      const id = this.ids[r] as string;
      if (id === skipId) continue;
      if (range) {
        const t = this.ts[r] as number;
        if (t < range.from || t > range.to) continue;
      }
      let s = 0;
      const o = r * d;
      for (let i = 0; i < d; i++) s += (q[i] as number) * (this.buf[o + i] as number);
      if (s < floor) continue;
      if (out.length < k) {
        out.push({ id, cos: s });
        if (out.length === k) {
          out.sort((x, y) => y.cos - x.cos);
          floor = Math.max(floor, (out[k - 1] as { cos: number }).cos);
        }
      } else {
        out[k - 1] = { id, cos: s };
        out.sort((x, y) => y.cos - x.cos);
        floor = (out[k - 1] as { cos: number }).cos;
      }
    }
    return out.sort((x, y) => y.cos - x.cos);
  }
}

/**
 * Process-wide registry of recent article vectors (id -> unit vector), filled by the embed step and the clustering
 * window load, so code that builds a `Doc` by itself (the feed-level near-duplicate net) gets the embedding for free
 * without touching the database. Bounded (oldest entries leave first).
 */
const REGISTRY_CAP = 30_000;
const registry = new Map<string, Float32Array>();
export const vecRegistry = {
  get: (id: string): Float32Array | undefined => registry.get(id),
  set(id: string, v: Float32Array): void {
    if (registry.has(id)) registry.delete(id);
    registry.set(id, v);
    if (registry.size > REGISTRY_CAP) registry.delete(registry.keys().next().value as string);
  },
  clear: (): void => registry.clear(),
  get size() {
    return registry.size;
  },
};
