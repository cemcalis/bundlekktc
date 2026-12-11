import type { AdaDb } from "../../db";
import { nowIso } from "../../db/util";
import { EMBED_MODEL_DEFAULT, loadEmbeddings } from "../dedupe/embed";
import { buildDoc, type Doc, Idf } from "../dedupe/features";
import { type FinalVerdict, isBorderline, JUDGE_BAND, loadJudgments, pairKey } from "../dedupe/judge";
import { CapLexicon } from "../dedupe/lexicon";
import { decidePair, lexicalSame, type PairDecision } from "../dedupe/model";
import { VecIndex } from "../dedupe/vec";
import { loadPins, type Pins } from "./pins";
import { attachArticle, createStoryFor, mergeStories, recomputeStory } from "./service";
import { CLUSTER_PARAMS } from "./similarity";

interface ArticleRow {
  id: string;
  story_id: string | null;
  source_id: string;
  lang: string;
  region: string;
  published_at: string;
  title: string;
  excerpt: string;
  url: string;
  author: string | null;
  img: string | null;
}

export interface ClusterRunStats {
  processed: number;
  joined: number;
  created: number;
  touchedStories: number;
  /** stories folded into another because one article bridged both */
  merged: number;
  /** stories recomputed because a member article was edited by its publisher */
  refreshed: number;
  /** window documents that had a stored embedding (0 = pure algorithmic run) */
  embedded: number;
  /** story links created because of a cached judge verdict */
  judged: number;
  durationMs: number;
}

/** A pair the model is unsure about, queued for the LLM judge (see cluster/semantic.ts). */
export interface BorderlinePair {
  a: string;
  b: string;
  p: number;
  embCos: number | null;
}

const totals = {
  runs: 0,
  processed: 0,
  joined: 0,
  created: 0,
  merged: 0,
  refreshed: 0,
  lastRunAt: null as string | null,
  lastDurationMs: 0,
};
export const getClusterMetrics = () => ({ ...totals });
export const resetClusterMetrics = () => {
  Object.assign(totals, {
    runs: 0,
    processed: 0,
    joined: 0,
    created: 0,
    merged: 0,
    refreshed: 0,
    lastRunAt: null,
    lastDurationMs: 0,
  });
};

const toInput = (r: ArticleRow) => ({
  id: r.id,
  lang: r.lang,
  region: r.region,
  publishedAt: Date.parse(r.published_at),
  title: r.title,
  excerpt: r.excerpt,
  sourceId: r.source_id,
  url: r.url,
  author: r.author,
  imageUrl: r.img,
});

const ARTICLE_SELECT = `SELECT a.id, a.story_id, a.source_id, a.lang, a.region, a.published_at, a.title, a.excerpt, a.url, a.author,
  (SELECT i.original_url FROM article_images i WHERE i.article_id = a.id AND i.allowed = 1 ORDER BY i.is_primary DESC LIMIT 1) AS img
  FROM articles a`;

/**
 * Per-database cache of built docs and the capitalisation lexicon, so a one-minute tick over a 48 h window does not
 * re-tokenise thousands of articles (measured: this is most of the cost of a naive rebuild). A doc is rebuilt when its
 * title / excerpt / url / image changes (publisher edit); entries older than the window are evicted.
 */
class DocCache {
  readonly lex = new CapLexicon();
  /** document frequencies of the last clustering window (feed-level near-duplicate guard reuses them) */
  idf: Idf | null = null;
  private lexSeen = new Set<string>();
  private docs = new Map<string, { sig: string; doc: Doc }>();
  /** decoded embeddings of the window (only hits are cached: an article embedded later is picked up next run) */
  vecs = new Map<string, Float32Array>();
  vecModel: string | null = null;

  doc(r: ArticleRow): Doc {
    const sig = `${r.title}\u0000${r.excerpt}\u0000${r.url}\u0000${r.img ?? ""}\u0000${r.author ?? ""}`;
    const hit = this.docs.get(r.id);
    if (hit && hit.sig === sig) return hit.doc;
    if (!this.lexSeen.has(r.id)) {
      this.lexSeen.add(r.id);
      this.lex.add(r.title);
      this.lex.add(r.excerpt);
    }
    const doc = buildDoc(toInput(r), this.lex);
    this.docs.set(r.id, { sig, doc });
    return doc;
  }

  /** Learn the vocabulary of an article without building its doc (pending articles are added before any doc is built). */
  learn(r: ArticleRow): void {
    if (this.lexSeen.has(r.id)) return;
    this.lexSeen.add(r.id);
    this.lex.add(r.title);
    this.lex.add(r.excerpt);
  }

  evictBefore(t: number): void {
    for (const [id, e] of this.docs)
      if (e.doc.t < t) {
        this.docs.delete(id);
        this.vecs.delete(id);
      }
    if (this.lexSeen.size > 20_000) this.lexSeen = new Set(this.docs.keys());
  }
}
const caches = new WeakMap<object, DocCache>();
const cacheOf = (h: AdaDb): DocCache => {
  let c = caches.get(h.sqlite);
  if (!c) {
    c = new DocCache();
    caches.set(h.sqlite, c);
  }
  return c;
};

/** Idf of the most recent clustering window of this database, if the batch has run in this process. */
export const windowIdf = (h: Pick<AdaDb, "sqlite">): Idf | null => caches.get(h.sqlite)?.idf ?? null;

/** In-memory view of the clustering window: docs, inverted index, story membership. */
class Window {
  readonly idf = new Idf();
  readonly docs = new Map<string, Doc>();
  private postings = new Map<string, Set<string>>();
  readonly storyOf = new Map<string, string>();
  readonly members = new Map<string, Doc[]>();
  private urls = new Map<string, string>();
  /** brute-force cosine index over the window's embeddings (typed arrays, no native dependency) */
  private vi: VecIndex | null = null;

  add(d: Doc, storyId?: string): void {
    this.docs.set(d.id, d);
    if (d.vec) {
      if (!this.vi) this.vi = new VecIndex(d.vec.length);
      this.vi.add(d.id, d.vec, d.t);
    }
    this.idf.add(d);
    for (const t of d.xset) {
      let p = this.postings.get(t);
      if (!p) {
        p = new Set();
        this.postings.set(t, p);
      }
      p.add(d.id);
    }
    if (d.urlKey && !this.urls.has(d.urlKey)) this.urls.set(d.urlKey, d.id);
    if (storyId) this.assign(d, storyId);
  }

  assign(d: Doc, storyId: string): void {
    this.storyOf.set(d.id, storyId);
    const l = this.members.get(storyId);
    if (l) l.push(d);
    else this.members.set(storyId, [d]);
  }

  /** Move every member of `drop` into `keep`. */
  fold(keep: string, drop: string): void {
    const moved = this.members.get(drop) ?? [];
    for (const d of moved) this.storyOf.set(d.id, keep);
    const k = this.members.get(keep);
    if (k) k.push(...moved);
    else this.members.set(keep, [...moved]);
    this.members.delete(drop);
  }

  /** Stories that hold an article sharing >= minShared terms (or the same URL) with `f`. */
  candidateStories(f: Doc): Set<string> {
    const counts = new Map<string, number>();
    for (const t of f.xset) {
      const p = this.postings.get(t);
      if (!p || p.size > CLUSTER_PARAMS.maxPosting) continue;
      for (const id of p) if (id !== f.id) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    const out = new Set<string>();
    for (const [id, c] of counts) {
      if (c < CLUSTER_PARAMS.minSharedTerms) continue;
      const s = this.storyOf.get(id);
      if (s) out.add(s);
    }
    if (f.urlKey) {
      const u = this.urls.get(f.urlKey);
      const s = u ? this.storyOf.get(u) : undefined;
      if (s) out.add(s);
    }
    // semantic candidates: paraphrases and cross-language twins share few words but sit close in embedding space
    if (f.vec && this.vi)
      for (const n of this.vi.search(f.vec, CLUSTER_PARAMS.annK, f.id, CLUSTER_PARAMS.annMinCos, {
        from: f.t - CLUSTER_PARAMS.windowMs,
        to: f.t + CLUSTER_PARAMS.windowMs,
      })) {
        const s = this.storyOf.get(n.id);
        if (s) out.add(s);
      }
    return out;
  }
}

interface MatchCtx {
  pins: Pins;
  /** cached judge verdicts of the window (pair key -> final verdict) */
  judg: Map<string, FinalVerdict>;
  /** collects unjudged borderline pairs for the async judge step */
  collect: Map<string, BorderlinePair> | null;
  judged: { n: number };
}

/** The pair model's decision, adjusted by a cached (already vetoed) judge verdict, or queued for the judge. */
function decide(w: Window, f: Doc, o: Doc, ctx: MatchCtx): PairDecision {
  const d = decidePair(f, o, w.idf);
  const k = pairKey(f.id, o.id);
  const j = ctx.judg.get(k);
  if (j) {
    const open = d.rule === null || d.rule === "cross-region-weak" || d.rule === "cross-language-weak";
    if (open && d.verdict !== "same" && (j === "same" || j === "development")) {
      ctx.judged.n++;
      return { ...d, p: Math.max(d.p, DEDUPE_JUDGE_P), verdict: "same", rule: `judge-${j}` };
    }
    if (
      open &&
      d.verdict === "same" &&
      j === "different" &&
      d.p < JUDGE_BAND.hi &&
      CLUSTER_PARAMS.judgeVetoesSame
    )
      return { ...d, p: DEDUPE_JUDGE_VETO_P, verdict: "related", rule: "judge-veto" };
    return d;
  }
  if (ctx.collect && isBorderline(d) && !ctx.collect.has(k))
    ctx.collect.set(k, { a: f.id, b: o.id, p: d.p, embCos: d.f.embCos });
  return d;
}
const DEDUPE_JUDGE_P = 0.8;
const DEDUPE_JUDGE_VETO_P = 0.6;

interface StoryMatch {
  storyId: string;
  best: number;
  same: number;
  /** 'same' links that hold without the embedding (see lexicalSame) */
  lex: number;
  related: number;
  size: number;
}

function matchStory(w: Window, f: Doc, storyId: string, ctx: MatchCtx): StoryMatch {
  const pins = ctx.pins;
  let members = w.members.get(storyId) ?? [];
  if (members.length > CLUSTER_PARAMS.maxCompare)
    members = [...members]
      .sort((a, b) => Math.abs(a.t - f.t) - Math.abs(b.t - f.t))
      .slice(0, CLUSTER_PARAMS.maxCompare);
  const m: StoryMatch = {
    storyId,
    best: 0,
    same: 0,
    lex: 0,
    related: 0,
    size: w.members.get(storyId)?.length ?? 0,
  };
  // an admin pinned this article apart from a member: it never joins that story
  for (const o of w.members.get(storyId) ?? []) if (pins.has(f.id, o.id)) return m;
  for (const o of members) {
    const d = decide(w, f, o, ctx);
    if (d.p > m.best) m.best = d.p;
    if (d.verdict === "same") {
      m.same++;
      if (lexicalSame(d)) m.lex++;
    } else if (d.verdict === "related") m.related++;
  }
  return m;
}

/** Does the evidence justify attaching an article to this story? */
function joins(m: StoryMatch): boolean {
  if (m.same === 0) return false;
  // an embedding-only link needs a second witness or a very strong score: no semantic chaining. The judge can approve it.
  if (m.lex === 0 && m.same < 2 && m.best < CLUSTER_PARAMS.embStrongP) return false;
  if (m.size >= CLUSTER_PARAMS.bigStory && m.same < 2 && m.best < CLUSTER_PARAMS.bigStrongP) return false;
  return true;
}

/** Is any member of story `a` pinned apart from any member of story `b`? Such stories are never folded. */
function pinnedBetween(w: Window, pins: Pins, a: string, b: string): boolean {
  if (pins.size === 0) return false;
  for (const x of w.members.get(a) ?? [])
    for (const y of w.members.get(b) ?? []) if (pins.has(x.id, y.id)) return true;
  return false;
}

const rank = (a: StoryMatch, b: StoryMatch) => b.best - a.best || b.same - a.same || b.size - a.size;

export interface ClusterBatchOptions {
  /** Max unclustered articles handled per run (the rest wait for the next tick). */
  limit?: number;
  now?: string;
  /** Override the join probability (eval / tuning only). */
  threshold?: number;
  /** Embedding model whose stored vectors are used (default bge-m3). `null` forces the pure algorithmic path. */
  embedModel?: string | null;
  /** Receives the unjudged borderline pairs of this run (for the async judge step). */
  collectBorderline?: Map<string, BorderlinePair>;
  /** Apply cached judge verdicts (default true). */
  useJudgments?: boolean;
}

/**
 * Idempotent batch. Assigns every visible article without a story (`story_id IS NULL`) to the best matching visible
 * story inside the 48 h window or creates one; folds two stories into one when a single article bridges both
 * (never splits: splitting is an admin action, see admin/stories.ts); recomputes stories whose member articles were
 * edited by their publisher since the last run. Articles are processed oldest first so a story's first reporter is stable.
 */
export function clusterBatch(handle: AdaDb, opts: ClusterBatchOptions = {}): ClusterRunStats {
  const t0 = performance.now();
  const { sqlite } = handle;
  const now = opts.now ?? nowIso();
  const stats: ClusterRunStats = {
    processed: 0,
    joined: 0,
    created: 0,
    touchedStories: 0,
    merged: 0,
    refreshed: 0,
    embedded: 0,
    judged: 0,
    durationMs: 0,
  };

  const pending = sqlite
    .prepare(
      `${ARTICLE_SELECT} WHERE a.story_id IS NULL AND a.state = 'visible' ORDER BY a.published_at ASC, a.id ASC LIMIT ?`,
    )
    .all(opts.limit ?? 500) as ArticleRow[];

  // publisher edits: article touched after its story was last computed (same-URL headline change => update, never a new story)
  const edited = sqlite
    .prepare(
      `SELECT DISTINCT a.story_id FROM articles a JOIN stories s ON s.id = a.story_id
       WHERE a.state = 'visible' AND s.state = 'visible' AND a.published_at >= ? AND a.updated_at > s.updated_at`,
    )
    .all(new Date(Date.parse(now) - 7 * 86_400_000).toISOString()) as { story_id: string }[];

  if (pending.length === 0 && edited.length === 0) return stats;

  const touched = new Set<string>(edited.map((e) => e.story_id));
  stats.refreshed = edited.length;
  const first = pending[0];
  const windowStart = new Date(
    (first ? Date.parse(first.published_at) : Date.now()) - CLUSTER_PARAMS.windowMs,
  ).toISOString();
  const clustered = sqlite
    .prepare(
      `${ARTICLE_SELECT} JOIN stories s ON s.id = a.story_id
       WHERE a.state = 'visible' AND s.state = 'visible' AND a.published_at >= ?`,
    )
    .all(windowStart) as ArticleRow[];

  const cache = cacheOf(handle);
  for (const r of clustered) cache.learn(r);
  for (const r of pending) cache.learn(r);
  const embedModel = opts.embedModel === undefined ? EMBED_MODEL_DEFAULT : opts.embedModel;
  if (cache.vecModel !== embedModel) {
    cache.vecs.clear();
    cache.vecModel = embedModel;
  }
  if (embedModel) {
    const missing = [...clustered, ...pending].filter((r) => !cache.vecs.has(r.id)).map((r) => r.id);
    for (const [id, v] of loadEmbeddings(sqlite, missing, embedModel)) cache.vecs.set(id, v);
  }
  const docOf = (r: ArticleRow): Doc => {
    const d = cache.doc(r);
    d.vec = cache.vecs.get(r.id) ?? null;
    if (d.vec) stats.embedded++;
    return d;
  };
  const win = new Window();
  for (const r of clustered) win.add(docOf(r), r.story_id as string);
  cache.idf = win.idf;
  const ctx: MatchCtx = {
    pins: loadPins(sqlite),
    judg: opts.useJudgments === false ? new Map() : loadJudgments(sqlite, windowStart),
    collect: opts.collectBorderline ?? null,
    judged: { n: 0 },
  };
  const pins = ctx.pins;
  const threshold = opts.threshold;

  sqlite.transaction(() => {
    for (const r of pending) {
      const f = docOf(r);
      const matches: StoryMatch[] = [];
      for (const sid of win.candidateStories(f)) {
        const m = matchStory(win, f, sid, ctx);
        if (threshold !== undefined ? m.best >= threshold : joins(m)) matches.push(m);
      }
      matches.sort(rank);
      const best = matches[0];
      let target: string;
      if (best) {
        target = best.storyId;
        attachArticle(handle, target, r.id, best.best, now);
        win.add(f, target);
        stats.joined++;
        // bridging: the same article is strongly the same as another story -> fold the smaller into the bigger
        for (const other of matches.slice(1)) {
          if (other.best < CLUSTER_PARAMS.mergeP || other.storyId === target) continue;
          if (pinnedBetween(win, pins, target, other.storyId)) continue;
          const keep = (win.members.get(target)?.length ?? 0) >= other.size ? target : other.storyId;
          const drop = keep === target ? other.storyId : target;
          mergeStories(handle, keep, drop, {
            kind: "engine",
            p: other.best,
            reason: "article bridges two stories",
          });
          win.fold(keep, drop);
          touched.delete(drop);
          target = keep;
          stats.merged++;
        }
      } else {
        target = createStoryFor(handle, r.id, now);
        win.add(f, target);
        stats.created++;
      }
      touched.add(target);
      stats.processed++;
    }
    for (const sid of touched) recomputeStory(handle, sid, now);
  })();

  cache.evictBefore(Date.parse(windowStart));
  stats.judged = ctx.judged.n;
  stats.touchedStories = touched.size;
  stats.durationMs = Math.round(performance.now() - t0);
  totals.runs++;
  totals.processed += stats.processed;
  totals.joined += stats.joined;
  totals.created += stats.created;
  totals.merged += stats.merged;
  totals.refreshed += stats.refreshed;
  totals.lastRunAt = now;
  totals.lastDurationMs = stats.durationMs;
  return stats;
}

/**
 * Pair decision for two stored articles with the same docs / idf / vectors the clustering run used (for the judge step
 * and the admin "possible duplicates" view). Returns null when an article is missing.
 */
export function decideStored(
  handle: AdaDb,
  aId: string,
  bId: string,
  embedModel: string | null = EMBED_MODEL_DEFAULT,
): { a: ArticleRow; b: ArticleRow; d: PairDecision } | null {
  const rows = handle.sqlite.prepare(`${ARTICLE_SELECT} WHERE a.id IN (?, ?)`).all(aId, bId) as ArticleRow[];
  const a = rows.find((r) => r.id === aId);
  const b = rows.find((r) => r.id === bId);
  if (!a || !b) return null;
  const cache = cacheOf(handle);
  const vecs = embedModel
    ? loadEmbeddings(handle.sqlite, [aId, bId], embedModel)
    : new Map<string, Float32Array>();
  const da = cache.doc(a);
  const db = cache.doc(b);
  da.vec = vecs.get(aId) ?? null;
  db.vec = vecs.get(bId) ?? null;
  return { a, b, d: decidePair(da, db, cache.idf ?? new Idf()) };
}
