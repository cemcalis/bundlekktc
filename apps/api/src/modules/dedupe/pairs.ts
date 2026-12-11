import { existsSync, readFileSync } from "node:fs";
import { buildDoc, type Doc, type DocInput, Idf } from "./features";
import { CapLexicon } from "./lexicon";
import { decodeF16 } from "./vec";

export type Label = "s" | "d" | "n";

export interface FixtureArticle {
  id: string;
  src: string;
  lang: string;
  region: string;
  at: string;
  title: string;
  excerpt: string;
  url: string;
  author: string | null;
  img?: string | null;
}

export interface LabelledPair {
  n: number;
  kind: string;
  label: Label;
  /** did the pre-dedupe clustering (old algorithm) already put both in one story */
  baseSame: boolean;
  a: FixtureArticle;
  b: FixtureArticle;
}

export function loadPairs(path: string): LabelledPair[] {
  return readFileSync(path, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as LabelledPair);
}

/** Stored embeddings of the fixture articles (test/fixtures/dedupe/vectors.json): lets tests and the eval run offline. */
export interface FixtureVectors {
  model: string;
  recipe: string;
  dim: number;
  /** article id -> content hash + base64 float16 */
  items: Record<string, { h: string; v: string }>;
}

export function loadFixtureVectors(path: string): Map<string, Float32Array> | null {
  if (!existsSync(path)) return null;
  const j = JSON.parse(readFileSync(path, "utf8")) as FixtureVectors;
  const m = new Map<string, Float32Array>();
  for (const [id, it] of Object.entries(j.items)) m.set(id, decodeF16(Buffer.from(it.v, "base64")));
  return m;
}

export const toDocInput = (a: FixtureArticle, vec?: Float32Array | null): DocInput => ({
  id: a.id,
  lang: a.lang,
  region: a.region,
  publishedAt: Date.parse(a.at),
  title: a.title,
  excerpt: a.excerpt,
  sourceId: a.src,
  url: a.url,
  author: a.author,
  imageUrl: a.img ?? null,
  vec: vec ?? null,
});

/** Docs + corpus statistics for a labelled set, built exactly like the engine builds them for a window. */
export function corpusOf(
  pairs: LabelledPair[],
  vectors?: Map<string, Float32Array> | null,
): { docs: Map<string, Doc>; idf: Idf; lexicon: CapLexicon } {
  const arts = new Map<string, FixtureArticle>();
  for (const p of pairs) {
    arts.set(p.a.id, p.a);
    arts.set(p.b.id, p.b);
  }
  const lexicon = new CapLexicon();
  for (const a of arts.values()) {
    lexicon.add(a.title);
    lexicon.add(a.excerpt);
  }
  const docs = new Map<string, Doc>();
  const idf = new Idf();
  for (const a of arts.values()) {
    const d = buildDoc(toDocInput(a, vectors?.get(a.id)), lexicon);
    docs.set(a.id, d);
    idf.add(d);
  }
  return { docs, idf, lexicon };
}
