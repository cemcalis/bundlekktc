/**
 * MinHash over word bigrams of a text: a fixed-size signature whose agreement rate estimates Jaccard similarity.
 * Tolerant to a changed word (a one-word edit in a 30-word lead keeps ~90 % of bigrams), so reposted wire copy
 * with one word changed still matches. 64 permutations, 32-bit.
 */
export const MH_PERMS = 64;
const A = new Int32Array(MH_PERMS);
const B = new Int32Array(MH_PERMS);
{
  // deterministic odd multipliers / offsets (xorshift)
  let x = 0x9e3779b9;
  const next = () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return x | 0;
  };
  for (let i = 0; i < MH_PERMS; i++) {
    A[i] = next() | 1;
    B[i] = next();
  }
}

function hashWord(w: string): number {
  let h = 2166136261;
  for (let i = 0; i < w.length; i++) h = Math.imul(h ^ w.charCodeAt(i), 16777619);
  return h | 0;
}

/** Signature of the word-bigram set of `words` (null when fewer than `minWords` words: too short to trust). */
export function minhash(words: string[], minWords = 10): Int32Array | null {
  if (words.length < minWords) return null;
  const hs = words.map(hashWord);
  const sig = new Int32Array(MH_PERMS).fill(0x7fffffff);
  for (let i = 0; i + 1 < hs.length; i++) {
    const g = Math.imul(hs[i] as number, 31) + (hs[i + 1] as number);
    for (let k = 0; k < MH_PERMS; k++) {
      const v = (Math.imul(g, A[k] as number) + (B[k] as number)) >>> 1; // non-negative 31-bit
      if (v < (sig[k] as number)) sig[k] = v;
    }
  }
  return sig;
}

export function minhashJaccard(a: Int32Array | null, b: Int32Array | null): number {
  if (!a || !b) return 0;
  let eq = 0;
  for (let k = 0; k < MH_PERMS; k++) if (a[k] === b[k]) eq++;
  return eq / MH_PERMS;
}
