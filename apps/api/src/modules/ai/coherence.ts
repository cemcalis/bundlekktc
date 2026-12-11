import { type Embedder, embedTextOf, OllamaEmbedder } from "../dedupe/embed";
import type { AiDeps } from "./types";

/**
 * Topic focus. A cluster sometimes holds unrelated events (a USWNT match with a jazz festival, a party anniversary
 * with a Schengen reaction). Small models happily summarise both, and every fact is "grounded", so no gate objects.
 * This splits the items by embedding similarity (average-link agglomeration) and keeps the dominant group:
 * most distinct sources, then the group of the lead article, then size. Measured on real clusters (bge-m3):
 * related items score 0.6-1.0 against their group, unrelated ones 0.3-0.5.
 */
export interface FocusItem {
  title: string;
  excerpt: string;
  sourceId: string;
  shortId: string;
}

const dot = (a: Float32Array, b: Float32Array): number => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += (a[i] ?? 0) * (b[i] ?? 0);
  return s;
};

/** Pure: indices (ascending) of the dominant group, or null when everything belongs together. */
export function dominantGroup(
  vecs: Float32Array[],
  sourceIds: string[],
  leadIndex: number,
  threshold = 0.6,
): number[] | null {
  const n = vecs.length;
  if (n < 2) return null;
  const sim: number[][] = vecs.map((a) => vecs.map((b) => dot(a, b)));
  let groups: number[][] = vecs.map((_, i) => [i]);
  const link = (x: number[], y: number[]): number => {
    let s = 0;
    for (const i of x) for (const j of y) s += sim[i]?.[j] ?? 0;
    return s / (x.length * y.length);
  };
  for (;;) {
    let best = -1;
    let bi = 0;
    let bj = 0;
    for (let i = 0; i < groups.length; i++)
      for (let j = i + 1; j < groups.length; j++) {
        const l = link(groups[i] as number[], groups[j] as number[]);
        if (l > best) {
          best = l;
          bi = i;
          bj = j;
        }
      }
    if (best < threshold) break;
    const merged = [...(groups[bi] as number[]), ...(groups[bj] as number[])];
    groups = groups.filter((_, k) => k !== bi && k !== bj);
    groups.push(merged);
    if (groups.length === 1) return null;
  }
  if (groups.length === 1) return null;
  const score = (g: number[]) => ({
    sources: new Set(g.map((i) => sourceIds[i])).size,
    lead: g.includes(leadIndex) ? 1 : 0,
    size: g.length,
  });
  const top = [...groups].sort((a, b) => {
    const x = score(a);
    const y = score(b);
    return y.sources - x.sources || y.lead - x.lead || y.size - x.size;
  })[0] as number[];
  return [...top].sort((a, b) => a - b);
}

/** Returns the indices to keep (ascending) or null = keep everything (also when the embedder is unavailable). */
export type FocusFn = (items: FocusItem[], leadShortId: string) => Promise<number[] | null>;

/**
 * Output coherence: does the generated summary (and "why") still talk about the story the headline announces?
 * A mixed cluster that survives the topic focus (a transfer rumour under a Netanyahu/UEFA headline, a football
 * sentence in a TV-show story) shows up as a low cosine similarity between the original title and the text.
 * Measured on the hand-graded set (bge-m3, 51 outputs): faithful summaries 0.54-0.95, the mixed one 0.46;
 * faithful "why" lines 0.48-0.76, the mixed ones 0.35-0.41.
 */
export const COHERENCE_SUMMARY_MIN = 0.5;
export const COHERENCE_WHY_MIN = 0.45;
/** Similarity of each text to the title, or null when no embedder is available (fail open). */
export type SimilarityFn = (title: string, texts: string[]) => Promise<number[] | null>;

function resolveEmbedder(deps: AiDeps, embedder?: Embedder | null): Embedder | null {
  const c = deps.config;
  let emb: Embedder | null | undefined = embedder ?? deps.embedder;
  if (emb === undefined) {
    if (c.NODE_ENV === "test" || c.ADA_LLM_API !== "ollama") return null;
    emb = new OllamaEmbedder({ baseUrl: c.ADA_LLM_BASE_URL, model: c.ADA_LLM_EMBED_MODEL, keepAlive: "10m" });
  }
  return emb ?? null;
}

export function makeSimilarity(deps: AiDeps, embedder?: Embedder | null): SimilarityFn | undefined {
  if (!deps.config.ADA_LLM_COHERENCE) return undefined;
  const emb = resolveEmbedder(deps, embedder);
  if (!emb) return undefined;
  let downUntil = 0;
  return async (title, texts) => {
    if (texts.length === 0 || Date.now() < downUntil) return null;
    try {
      const v = await emb.embed([title, ...texts]);
      const t = v[0];
      if (!t) return null;
      return texts.map((_, i) => dot(t, v[i + 1] as Float32Array));
    } catch {
      downUntil = Date.now() + 60_000;
      return null;
    }
  };
}

/** Focus function for a deployment, or undefined when switched off / no local embedder (tests never touch the network). */
export function makeFocus(deps: AiDeps, embedder?: Embedder | null): FocusFn | undefined {
  const c = deps.config;
  if (!c.ADA_LLM_COHERENCE) return undefined;
  let emb: Embedder | null | undefined = embedder ?? deps.embedder;
  if (emb === undefined) {
    if (c.NODE_ENV === "test" || c.ADA_LLM_API !== "ollama") return undefined;
    emb = new OllamaEmbedder({ baseUrl: c.ADA_LLM_BASE_URL, model: c.ADA_LLM_EMBED_MODEL, keepAlive: "10m" });
  }
  if (!emb) return undefined;
  const e = emb;
  let downUntil = 0;
  return async (items, leadShortId) => {
    if (items.length < 2 || Date.now() < downUntil) return null;
    try {
      const vecs = await e.embed(items.map((i) => embedTextOf(i)));
      const lead = Math.max(
        0,
        items.findIndex((i) => i.shortId === leadShortId),
      );
      return dominantGroup(
        vecs,
        items.map((i) => i.sourceId),
        lead,
        c.ADA_LLM_COHERENCE_MIN,
      );
    } catch {
      downUntil = Date.now() + 60_000; // embedder down: fail open, retry in a minute
      return null;
    }
  };
}
