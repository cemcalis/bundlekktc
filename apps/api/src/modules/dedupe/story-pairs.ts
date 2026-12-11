import { readFileSync } from "node:fs";
import { buildDoc, type Doc, Idf } from "./features";
import { CapLexicon } from "./lexicon";
import { type FixtureArticle, type Label, type LabelledPair, toDocInput } from "./pairs";
import { repFromDocs, type StoryRep } from "./story-reps";
import { decodeF16 } from "./vec";

/** One hand-labelled pair of STORIES (each with up to 4 member articles), as stored in story-pairs.jsonl. */
export interface StoryPairSide {
  id: string;
  title: string;
  n: number;
  srcs: string[];
  first: string;
  last: string;
  arts: FixtureArticle[];
}
export interface LabelledStoryPair {
  n: number;
  kind: string;
  label: Label;
  cos0?: number;
  a: StoryPairSide;
  b: StoryPairSide;
}

export const loadStoryPairs = (path: string): LabelledStoryPair[] =>
  readFileSync(path, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as LabelledStoryPair);

export function loadStoryVectors(path: string): Map<string, Float32Array> {
  const j = JSON.parse(readFileSync(path, "utf8")) as { items: Record<string, { v: string }> };
  const m = new Map<string, Float32Array>();
  for (const [id, it] of Object.entries(j.items)) m.set(id, decodeF16(Buffer.from(it.v, "base64")));
  return m;
}

export interface StoryPairCorpus {
  idf: Idf;
  pairs: { p: LabelledStoryPair; a: StoryRep; b: StoryRep }[];
}

/** Reps + corpus statistics for a labelled story set, built the way the pass builds them for a window. */
export function storyCorpusOf(
  pairs: LabelledStoryPair[],
  vectors: Map<string, Float32Array>,
): StoryPairCorpus {
  const arts = new Map<string, FixtureArticle>();
  for (const p of pairs) for (const s of [p.a, p.b]) for (const a of s.arts) arts.set(a.id, a);
  const lex = new CapLexicon();
  for (const a of arts.values()) {
    lex.add(a.title);
    lex.add(a.excerpt);
  }
  const docs = new Map<string, Doc>();
  const idf = new Idf();
  for (const a of arts.values()) {
    const d = buildDoc(toDocInput(a, vectors.get(a.id)), lex);
    docs.set(a.id, d);
    idf.add(d);
  }
  const rep = (s: StoryPairSide): StoryRep => {
    const r = repFromDocs(
      { id: s.id, title: s.title, n: s.n },
      s.arts.map((a) => docs.get(a.id) as Doc),
    );
    r.sources = new Set(s.srcs);
    return r;
  };
  return { idf, pairs: pairs.map((p) => ({ p, a: rep(p.a), b: rep(p.b) })) };
}

/** The article-level labelled pairs (pairs.jsonl) read as pairs of one-article stories (extra training data). */
export function singletonStoryPairs(pairs: LabelledPair[]): LabelledStoryPair[] {
  const side = (a: FixtureArticle): StoryPairSide => ({
    id: a.id,
    title: a.title,
    n: 1,
    srcs: [a.src],
    first: a.at,
    last: a.at,
    arts: [a],
  });
  return pairs.map((p) => ({
    n: 100_000 + p.n,
    kind: `art-${p.kind}`,
    label: p.label,
    a: side(p.a),
    b: side(p.b),
  }));
}
