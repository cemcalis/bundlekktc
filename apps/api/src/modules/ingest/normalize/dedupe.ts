import { foldTr } from "@ada/shared";

const STOP = new Set(
  "ve bir bu da de ile icin ama gibi daha cok en ki mi mu the and of to in for is on with at by from as are was a an it its".split(
    " ",
  ),
);

/** Folded title tokens (stop-words dropped, 5-char stems so Turkish suffixes collapse). */
export function titleTokens(title: string): string[] {
  return foldTr(title)
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !STOP.has(t))
    .map((t) => t.slice(0, 5));
}

/** Word shingles (size k, over the stemmed token stream). */
export function shingles(title: string, k = 2): Set<string> {
  const t = titleTokens(title);
  const out = new Set<string>();
  if (t.length === 0) return out;
  if (t.length < k) {
    out.add(t.join(" "));
    return out;
  }
  for (let i = 0; i + k <= t.length; i++) out.add(t.slice(i, i + k).join(" "));
  return out;
}

export function jaccard<T>(a: Set<T>, b: Set<T>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

/** Similarity of two headlines: max of token-set Jaccard and bigram-shingle Jaccard. */
export function titleSimilarity(a: string, b: string): number {
  const ta = new Set(titleTokens(a));
  const tb = new Set(titleTokens(b));
  const tokenSim = ta.size >= 4 && tb.size >= 4 ? jaccard(ta, tb) : 0;
  return Math.max(tokenSim, jaccard(shingles(a), shingles(b)));
}

export const NEAR_DUP_THRESHOLD = 0.6;
export const NEAR_DUP_WINDOW_MS = 72 * 3600_000;

export function isNearDuplicate(a: string, b: string, threshold = NEAR_DUP_THRESHOLD): boolean {
  return titleSimilarity(a, b) >= threshold;
}

/** 64-bit simhash (hex, 16 chars) over stemmed tokens; the cluster module may use it for pre-filtering. */
export function simhash64(text: string): string {
  const toks = titleTokens(text);
  const acc = new Array<number>(64).fill(0);
  for (const t of toks) {
    let h = 0xcbf29ce484222325n;
    for (let i = 0; i < t.length; i++) {
      h ^= BigInt(t.charCodeAt(i));
      h = (h * 0x100000001b3n) & 0xffffffffffffffffn;
    }
    for (let b = 0; b < 64; b++) acc[b]! += (h >> BigInt(b)) & 1n ? 1 : -1;
  }
  let out = 0n;
  for (let b = 0; b < 64; b++) if (acc[b]! > 0) out |= 1n << BigInt(b);
  return out.toString(16).padStart(16, "0");
}

export interface RecentTitle {
  id: string;
  sourceId: string;
  titleFold: string;
  title?: string;
  publishedAt: string;
}

/** In-memory index of recent headlines for cross-source near-duplicate lookup. */
export class RecentTitleIndex {
  private rows: RecentTitle[] = [];
  private sets: Array<Set<string>> = [];
  constructor(rows: RecentTitle[] = []) {
    for (const r of rows) this.add(r);
  }
  add(r: RecentTitle): void {
    this.rows.push(r);
    this.sets.push(new Set(titleTokens(r.titleFold)));
  }
  get size(): number {
    return this.rows.length;
  }
  /** Closest earlier article from ANOTHER source within the window, or null. */
  findNear(
    titleFold: string,
    sourceId: string,
    publishedAtMs: number,
    threshold = NEAR_DUP_THRESHOLD,
  ): RecentTitle | null {
    const toks = new Set(titleTokens(titleFold));
    if (toks.size < 3) return null;
    let best: RecentTitle | null = null;
    let bestSim = 0;
    for (let i = 0; i < this.rows.length; i++) {
      const r = this.rows[i] as RecentTitle;
      if (r.sourceId === sourceId) continue;
      if (Math.abs(Date.parse(r.publishedAt) - publishedAtMs) > NEAR_DUP_WINDOW_MS) continue;
      const other = this.sets[i] as Set<string>;
      const tokenSim = toks.size >= 4 && other.size >= 4 ? jaccard(toks, other) : 0;
      const sim = Math.max(tokenSim, jaccard(shingles(titleFold), shingles(r.titleFold)));
      if (sim >= threshold && sim > bestSim) {
        best = r;
        bestSim = sim;
      }
    }
    return best;
  }
}
