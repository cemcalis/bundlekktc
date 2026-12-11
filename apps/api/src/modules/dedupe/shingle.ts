/** Word shingles and 64-bit simhash over folded tokens; used for agency-copy / repost detection. */

const FNV_OFFSET = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;
const MASK = 0xffffffffffffffffn;

export function fnv64(s: string): bigint {
  let h = FNV_OFFSET;
  for (let i = 0; i < s.length; i++) {
    h ^= BigInt(s.charCodeAt(i));
    h = (h * FNV_PRIME) & MASK;
  }
  return h;
}

/** Hashes (32 bit) of every k-word window; empty when the text has fewer than k words. */
export function shingleSet(words: string[], k = 3): Set<number> {
  const out = new Set<number>();
  for (let i = 0; i + k <= words.length; i++) {
    out.add(Number(fnv64(words.slice(i, i + k).join(" ")) & 0xffffffffn));
  }
  return out;
}

export function jaccardSets<T>(a: Set<T>, b: Set<T>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  const [s, l] = a.size <= b.size ? [a, b] : [b, a];
  for (const x of s) if (l.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

/** |A ∩ B| / min(|A|,|B|): high when one text is a (re)quote of the other. */
export function containment<T>(a: Set<T>, b: Set<T>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  const [s, l] = a.size <= b.size ? [a, b] : [b, a];
  for (const x of s) if (l.has(x)) inter++;
  return inter / s.size;
}

export function simhash(words: string[], k = 2): bigint {
  const acc = new Array<number>(64).fill(0);
  const grams =
    words.length >= k
      ? Array.from({ length: words.length - k + 1 }, (_, i) => words.slice(i, i + k).join(" "))
      : words;
  for (const g of grams) {
    const h = fnv64(g);
    for (let b = 0; b < 64; b++) acc[b] = (acc[b] ?? 0) + ((h >> BigInt(b)) & 1n ? 1 : -1);
  }
  let out = 0n;
  for (let b = 0; b < 64; b++) if ((acc[b] ?? 0) > 0) out |= 1n << BigInt(b);
  return out;
}

export function hamming64(a: bigint, b: bigint): number {
  let x = a ^ b;
  let n = 0;
  while (x) {
    n += Number(x & 1n);
    x >>= 1n;
  }
  return n;
}
