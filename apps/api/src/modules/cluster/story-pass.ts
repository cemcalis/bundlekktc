import type Database from "better-sqlite3";
import type { AdaDb } from "../../db";
import { EMBED_MODEL_DEFAULT } from "../dedupe/embed";
import { hasJudgment, type JudgeClient, judgePair, saveJudgment } from "../dedupe/judge";
import { decideStories, STORY_PARAMS, type StoryDecision, type StoryWeights } from "../dedupe/story-model";
import { candidatePairs, loadStoryReps, type StoryRep, StoryRepCache } from "../dedupe/story-reps";
import { loadPins } from "./pins";
import { mergeStories } from "./service";

/**
 * Story-level merge pass (after clustering): merges two recent stories when a story-level model says they report one
 * event (docs/DEDUPE.md section 8). Model-confident pairs merge on their own; the borderline band goes to the optional
 * local LLM judge, whose answer is overruled by the same strict vetoes. Merges are audited and reversible
 * (`story_merges`, `undoMerge`), never touch admin-pinned / featured stories or pairs an admin split apart, never grow
 * a story past `STORY_PARAMS.maxArticles`, and prefer to keep the story that was already pushed.
 */
export interface StoryPassOptions {
  /** epoch ms "now" (replays pass the corpus time) */
  now?: number;
  windowH?: number;
  /** only pairs where at least one story had an article in the last `recentH` hours (the rest was decided earlier) */
  recentH?: number;
  embedModel?: string | null;
  weights?: StoryWeights;
  mergeP?: number;
  judgeLo?: number;
  judge?: JudgeClient | null;
  judgeCap?: number;
  dryRun?: boolean;
  cache?: StoryRepCache;
}

export interface StoryPassPair {
  keep: string;
  drop: string;
  keepTitle: string;
  dropTitle: string;
  p: number;
  via: "model" | "judge";
}

export interface StoryPassStats {
  stories: number;
  candidates: number;
  merged: number;
  judged: number;
  judgeMerged: number;
  borderline: number;
  vetoed: Record<string, number>;
  skipped: Record<string, number>;
  ms: number;
  pairs: StoryPassPair[];
}

const caches = new WeakMap<object, StoryRepCache>();
const cacheOf = (sqlite: Database.Database) => {
  let c = caches.get(sqlite);
  if (!c) {
    c = new StoryRepCache();
    caches.set(sqlite, c);
  }
  return c;
};

function pushedStories(sqlite: Database.Database, ids: string[]): Set<string> {
  const out = new Set<string>();
  try {
    for (let i = 0; i < ids.length; i += 400) {
      const part = ids.slice(i, i + 400);
      for (const r of sqlite
        .prepare(
          `SELECT DISTINCT story_id AS id FROM push_campaigns WHERE kind = 'auto' AND state = 'sent' AND story_id IN (${part.map(() => "?").join(",")})`,
        )
        .all(...part) as { id: string }[])
        out.add(r.id);
    }
  } catch {
    // no push tables (tests / fresh DB)
  }
  return out;
}

const bump = (m: Record<string, number>, k: string) => {
  m[k] = (m[k] ?? 0) + 1;
};

const memberIds = (sqlite: Database.Database, storyId: string): string[] =>
  (
    sqlite.prepare("SELECT article_id FROM story_articles WHERE story_id = ?").all(storyId) as {
      article_id: string;
    }[]
  ).map((r) => r.article_id);

function pinnedBetween(sqlite: Database.Database, pins: ReturnType<typeof loadPins>, a: string, b: string) {
  if (pins.size === 0) return false;
  const ma = memberIds(sqlite, a);
  const mb = memberIds(sqlite, b);
  for (const x of ma) for (const y of mb) if (pins.has(x, y)) return true;
  return false;
}

const sideOf = (sqlite: Database.Database, id: string) =>
  sqlite
    .prepare(
      `SELECT a.id, a.title, a.excerpt, a.published_at AS at, s.name AS source
       FROM articles a JOIN sources s ON s.id = a.source_id WHERE a.id = ?`,
    )
    .get(id) as { id: string; title: string; excerpt: string; at: string; source: string } | undefined;

export async function runStoryPass(handle: AdaDb, opts: StoryPassOptions = {}): Promise<StoryPassStats> {
  const t0 = performance.now();
  const { sqlite } = handle;
  const now = opts.now ?? Date.now();
  const windowH = opts.windowH ?? STORY_PARAMS.windowH;
  const stats: StoryPassStats = {
    stories: 0,
    candidates: 0,
    merged: 0,
    judged: 0,
    judgeMerged: 0,
    borderline: 0,
    vetoed: {},
    skipped: {},
    ms: 0,
    pairs: [],
  };
  const { reps, idf } = loadStoryReps(handle, {
    sinceIso: new Date(now - windowH * 3_600_000).toISOString(),
    nowMs: now,
    ...(opts.embedModel !== undefined
      ? { embedModel: opts.embedModel }
      : { embedModel: EMBED_MODEL_DEFAULT }),
    cache: opts.cache ?? cacheOf(sqlite),
  });
  stats.stories = reps.length;
  const cands = candidatePairs(reps, {
    minCos: STORY_PARAMS.minCos,
    maxGapH: STORY_PARAMS.maxGapH,
    ...(opts.recentH !== undefined ? { recentSinceMs: now - opts.recentH * 3_600_000 } : {}),
  });
  stats.candidates = cands.length;
  const decided: { a: StoryRep; b: StoryRep; d: StoryDecision }[] = [];
  for (const c of cands) {
    if (c.a.manual || c.b.manual) {
      bump(stats.skipped, "manual");
      continue;
    }
    const d = decideStories(c.a, c.b, idf, opts.weights, {
      ...(opts.mergeP !== undefined ? { merge: opts.mergeP } : {}),
      ...(opts.judgeLo !== undefined ? { judgeLo: opts.judgeLo } : {}),
    });
    if (d.veto) {
      bump(stats.vetoed, d.veto);
      continue;
    }
    if (d.verdict !== "apart") decided.push({ a: c.a, b: c.b, d });
  }
  decided.sort((x, y) => y.d.p - x.d.p);
  const pins = loadPins(sqlite);
  const pushed = pushedStories(
    sqlite,
    decided.flatMap((x) => [x.a.id, x.b.id]),
  );
  const gone = new Set<string>();
  const size = new Map<string, number>(reps.map((r) => [r.id, r.n]));
  const absorb = (
    x: { a: StoryRep; b: StoryRep },
    p: number,
    via: "model" | "judge",
    reason: string,
  ): boolean => {
    const { a, b } = x;
    if (gone.has(a.id) || gone.has(b.id)) return false;
    const na = size.get(a.id) ?? a.n;
    const nb = size.get(b.id) ?? b.n;
    if (na + nb > STORY_PARAMS.maxArticles) {
      bump(stats.skipped, "size-cap");
      return false;
    }
    if (pinnedBetween(sqlite, pins, a.id, b.id)) {
      bump(stats.skipped, "pinned-apart");
      return false;
    }
    // survivor: the pushed one (URL continuity), else the bigger, else the older
    const pa = pushed.has(a.id);
    const pb = pushed.has(b.id);
    const keepA = pa !== pb ? pa : na !== nb ? na > nb : a.first <= b.first;
    const [keep, drop] = keepA ? [a, b] : [b, a];
    if (!opts.dryRun)
      mergeStories(handle, keep.id, drop.id, { kind: via === "judge" ? "judge" : "pass", p, reason });
    gone.add(drop.id);
    size.set(keep.id, na + nb);
    stats.merged++;
    if (via === "judge") stats.judgeMerged++;
    stats.pairs.push({ keep: keep.id, drop: drop.id, keepTitle: keep.title, dropTitle: drop.title, p, via });
    return true;
  };

  for (const x of decided)
    if (x.d.verdict === "merge") absorb(x, x.d.p, "model", `story model p=${x.d.p.toFixed(3)}`);

  const border = decided.filter((x) => x.d.verdict === "judge" && !gone.has(x.a.id) && !gone.has(x.b.id));
  stats.borderline = border.length;
  if (opts.judge && border.length > 0) {
    const todo = border
      .filter((x) => !hasJudgment(sqlite, x.a.lead.id, x.b.lead.id, (opts.judge as JudgeClient).model))
      .slice(0, opts.judgeCap ?? 6);
    for (const x of todo) {
      if (gone.has(x.a.id) || gone.has(x.b.id)) continue;
      const sa = sideOf(sqlite, x.a.lead.id);
      const sb = sideOf(sqlite, x.b.lead.id);
      if (!sa || !sb) continue;
      const [first, second] = sa.at <= sb.at ? [sa, sb] : [sb, sa];
      const j = await judgePair(opts.judge, first, second, { f: x.d.f.lf, rule: null, p: x.d.p });
      if (j.llm === null && j.reason.startsWith("error:")) continue;
      saveJudgment(sqlite, j);
      stats.judged++;
      if (j.final === "same" || j.final === "development")
        absorb(x, x.d.p, "judge", `judge ${j.final}: ${j.reason}`.slice(0, 200));
    }
  }
  stats.ms = Math.round(performance.now() - t0);
  return stats;
}
