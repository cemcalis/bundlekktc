import type { AdaDb } from "../../db";
import { EMBED_MODEL_DEFAULT, loadEmbeddings } from "../dedupe/embed";
import { decideStories } from "../dedupe/story-model";
import { candidatePairs, loadStoryReps } from "../dedupe/story-reps";
import { findSuspectDuplicates } from "../dedupe/suspects";
import { dot } from "../dedupe/vec";
import { loadPins } from "./pins";

/**
 * Admin "possible duplicates": visible story pairs that the engine kept apart but that look like one story:
 *  - `headline` / `copy`: the independent detector (identical normalised headline or identical lead text, suspects.ts),
 *  - `meaning`: the lead articles' embeddings are very close (bge-m3 cosine), i.e. a paraphrase the pair model
 *    did not dare to merge on its own,
 *  - `model`: the story-level model (centroid + guards, dedupe/story-model.ts) gives the pair p >= 0.5 and no veto
 *    fires: the story pass did not merge it (below the merge threshold, judge off or pending).
 * The admin merges with the existing `POST /v1/admin/stories/:ref/merge {into, reason}`; pairs an admin split apart
 * (pins) never show up again.
 */
export interface DuplicateCandidate {
  kind: "headline" | "copy" | "meaning" | "model";
  /** cosine for `meaning`, 1 for exact matches */
  score: number;
  a: DupStory;
  b: DupStory;
  /** suggested direction for the merge call: fold `from` into `into` (the bigger / older story survives) */
  suggest: { from: string; into: string };
  /** the request that merges the suggestion with one click (admin token required) */
  oneClick: { method: "POST"; path: string; body: { from: string; into: string } };
}
export interface DupStory {
  id: string;
  shortId: string;
  slug: string;
  title: string;
  articleCount: number;
  sourceCount: number;
  firstPublishedAt: string;
}

interface StoryRow {
  id: string;
  short_id: string;
  slug: string;
  original_title: string;
  article_count: number;
  source_count: number;
  first_published_at: string;
  lead_article_id: string;
}

const toStory = (r: StoryRow): DupStory => ({
  id: r.id,
  shortId: r.short_id,
  slug: r.slug,
  title: r.original_title,
  articleCount: r.article_count,
  sourceCount: r.source_count,
  firstPublishedAt: r.first_published_at,
});

export function possibleDuplicates(
  handle: AdaDb,
  opts: { days?: number; limit?: number; minCos?: number; now?: number; embedModel?: string } = {},
): DuplicateCandidate[] {
  const { sqlite } = handle;
  const days = opts.days ?? 3;
  const since = new Date((opts.now ?? Date.now()) - days * 86_400_000).toISOString();
  const stories = sqlite
    .prepare(
      `SELECT id, short_id, slug, original_title, article_count, source_count, first_published_at, lead_article_id
       FROM stories WHERE state = 'visible' AND last_published_at >= ?`,
    )
    .all(since) as StoryRow[];
  const byId = new Map(stories.map((s) => [s.id, s]));
  const pins = loadPins(sqlite);
  const out = new Map<string, DuplicateCandidate>();
  const key = (x: string, y: string) => (x < y ? `${x}|${y}` : `${y}|${x}`);
  const add = (kind: DuplicateCandidate["kind"], score: number, x: StoryRow, y: StoryRow) => {
    const k = key(x.id, y.id);
    const have = out.get(k);
    if (have && have.score >= score) return;
    const [keep, drop] =
      x.article_count > y.article_count ||
      (x.article_count === y.article_count && x.first_published_at <= y.first_published_at)
        ? [x, y]
        : [y, x];
    out.set(k, {
      kind,
      score,
      a: toStory(x),
      b: toStory(y),
      suggest: { from: drop.id, into: keep.id },
      oneClick: {
        method: "POST",
        path: "/v1/admin/duplicates/merge",
        body: { from: drop.id, into: keep.id },
      },
    });
  };

  for (const s of findSuspectDuplicates(sqlite, { sinceIso: since })) {
    const x = byId.get(s.a);
    const y = byId.get(s.b);
    if (x && y) add(s.why === "title" ? "headline" : "copy", 1, x, y);
  }

  const model = opts.embedModel ?? EMBED_MODEL_DEFAULT;
  const leads = stories.map((s) => s.lead_article_id);
  const vecs = loadEmbeddings(sqlite, leads, model);
  const minCos = opts.minCos ?? 0.86;
  const withVec = stories.filter((s) => vecs.has(s.lead_article_id));
  for (let i = 0; i < withVec.length; i++) {
    const x = withVec[i] as StoryRow;
    const vx = vecs.get(x.lead_article_id) as Float32Array;
    for (let j = i + 1; j < withVec.length; j++) {
      const y = withVec[j] as StoryRow;
      if (Math.abs(Date.parse(x.first_published_at) - Date.parse(y.first_published_at)) > 48 * 3_600_000)
        continue;
      const c = dot(vx, vecs.get(y.lead_article_id) as Float32Array);
      if (c < minCos) continue;
      if (pins.has(x.lead_article_id, y.lead_article_id)) continue;
      add("meaning", Math.round(c * 1000) / 1000, x, y);
    }
  }
  // story-level model: what the pass would merge / judge but did not (manual stories are never touched, but are listed)
  try {
    const { reps, idf } = loadStoryReps(handle, {
      sinceIso: since,
      embedModel: model,
      nowMs: opts.now ?? Date.now(),
    });
    for (const c of candidatePairs(reps, { minCos: 0.7, maxGapH: 30 })) {
      const d = decideStories(c.a, c.b, idf);
      if (d.veto || d.p < 0.5) continue;
      const x = byId.get(c.a.id);
      const y = byId.get(c.b.id);
      if (x && y && !pins.has(x.lead_article_id, y.lead_article_id))
        add("model", Math.round(d.p * 1000) / 1000, x, y);
    }
  } catch {
    // no embeddings stored: the lexical kinds above still work
  }
  return [...out.values()]
    .filter((c) => !pins.has(c.a.id, c.b.id))
    .sort(
      (p, q) =>
        q.score - p.score || q.a.articleCount + q.b.articleCount - (p.a.articleCount + p.b.articleCount),
    )
    .slice(0, opts.limit ?? 100);
}
