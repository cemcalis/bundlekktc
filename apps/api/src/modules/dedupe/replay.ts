import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { foldTr, slugifyTr } from "@ada/shared";
import type { AdaDb } from "../../db";
import { createDb } from "../../db";
import { initSchema } from "../../db/push";
import { newShortId, nowIso, sha256Hex } from "../../db/util";
import { type BorderlinePair, clusterBatch } from "../cluster/engine";
import { judgeAndLink } from "../cluster/semantic";
import { runStoryPass, type StoryPassPair, type StoryPassStats } from "../cluster/story-pass";
import type { JudgeClient } from "./judge";
import type { LabelledPair } from "./pairs";
import { findSuspectDuplicates, type SuspectPair } from "./suspects";

export interface ReplayResult {
  articles: number;
  stories: number;
  multiSource: number;
  ms: number;
  msPer1000: number;
  /** story id per article id */
  storyOf: Map<string, string>;
  suspects: SuspectPair[];
  biggest: number[];
}

/** Insert the articles of a labelled set into an empty DB (sources auto-created) without any story. */
export function loadFixtureArticles(h: AdaDb, pairs: LabelledPair[]): number {
  const seen = new Set<string>();
  const now = nowIso();
  const src = h.sqlite.prepare(
    `INSERT OR IGNORE INTO sources (id, name, short_name, region, kind, homepage, enabled, weight, reuse, config, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'portal', ?, 1, 0.6, 'snippet+ai+link', '{}', ?, ?)`,
  );
  const ins = h.sqlite.prepare(
    `INSERT INTO articles (id, short_id, source_id, url, url_hash, slug, category, region, lang, title, title_fold, excerpt, excerpt_fold,
       author, published_at, fetched_at, state, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'gundem', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'visible', ?, ?)`,
  );
  const img = h.sqlite.prepare(
    `INSERT OR IGNORE INTO article_images (id, article_id, kind, original_url, allowed, is_primary, created_at) VALUES (?, ?, 'feed', ?, 1, 1, ?)`,
  );
  let n = 0;
  h.sqlite.transaction(() => {
    for (const p of pairs)
      for (const a of [p.a, p.b]) {
        if (seen.has(a.id)) continue;
        seen.add(a.id);
        src.run(a.src, a.src, a.src, a.region, `https://${a.src}.example/`, now, now);
        ins.run(
          a.id,
          newShortId(),
          a.src,
          a.url,
          sha256Hex(a.url),
          slugifyTr(a.title) || "haber",
          a.region,
          a.lang,
          a.title,
          foldTr(a.title),
          a.excerpt,
          foldTr(a.excerpt),
          a.author,
          a.at,
          a.at,
          now,
          now,
        );
        if (a.img) img.run(`img-${a.id}`, a.id, a.img, now);
        n++;
      }
  })();
  return n;
}

/** Copy a real DB to `dest`, drop every story and re-cluster all visible articles from scratch. */
export function prepareReplayDb(src: string, dest: string): AdaDb {
  mkdirSync(dirname(dest), { recursive: true });
  for (const ext of ["", "-wal", "-shm"])
    if (existsSync(dest + ext)) throw new Error(`${dest}${ext} exists; delete it first`);
  copyFileSync(src, dest);
  const h = createDb(dest);
  h.sqlite.pragma("foreign_keys = OFF");
  h.sqlite.exec(
    "DELETE FROM story_topics; DELETE FROM story_articles; DELETE FROM stories; UPDATE articles SET story_id = NULL",
  );
  h.sqlite.pragma("foreign_keys = ON");
  return h;
}

export interface JudgedReplay extends ReplayResult {
  borderline: number;
  judged: number;
  linked: { same: number; development: number };
  judgeMs: number;
}

export function summarize(h: AdaDb, ms: number, suspectDays?: number): ReplayResult {
  const storyOf = new Map<string, string>();
  for (const r of h.sqlite.prepare("SELECT id, story_id FROM articles WHERE story_id IS NOT NULL").all() as {
    id: string;
    story_id: string;
  }[])
    storyOf.set(r.id, r.story_id);
  const q = (sql: string) => h.sqlite.prepare(sql).get() as Record<string, number>;
  const newest = (h.sqlite.prepare("SELECT max(published_at) AS m FROM articles").get() as { m: string }).m;
  const since = new Date(Date.parse(newest) - (suspectDays ?? 45) * 86_400_000).toISOString();
  const articles = (q("SELECT count(*) AS n FROM articles WHERE state = 'visible'") as { n: number }).n;
  return {
    articles,
    stories: (q("SELECT count(*) AS n FROM stories WHERE state = 'visible'") as { n: number }).n,
    multiSource: (
      q("SELECT count(*) AS n FROM stories WHERE state = 'visible' AND source_count > 1") as { n: number }
    ).n,
    ms: Math.round(ms),
    msPer1000: Math.round((ms / Math.max(1, articles)) * 1000),
    storyOf,
    suspects: findSuspectDuplicates(h.sqlite, { sinceIso: since }),
    biggest: (
      h.sqlite
        .prepare("SELECT article_count AS n FROM stories WHERE state = 'visible' ORDER BY n DESC LIMIT 8")
        .all() as {
        n: number;
      }[]
    ).map((r) => r.n),
  };
}

export function runReplay(
  h: AdaDb,
  opts: { suspectDays?: number; embedModel?: string | null } = {},
): ReplayResult {
  const t0 = performance.now();
  for (;;) {
    const s = clusterBatch(h, {
      limit: 500,
      ...(opts.embedModel !== undefined ? { embedModel: opts.embedModel } : {}),
    });
    if (s.processed === 0) break;
  }
  return summarize(h, performance.now() - t0, opts.suspectDays);
}

/**
 * Replay + LLM judge: cluster everything, collect the borderline pairs, judge the `cap` most promising ones
 * (sequentially) and link what survives the vetoes. `ms` covers the clustering only (the judge is reported apart).
 */
export async function runReplayJudged(
  h: AdaDb,
  judge: JudgeClient,
  opts: { cap: number; suspectDays?: number; onProgress?: (done: number) => void },
): Promise<JudgedReplay> {
  const t0 = performance.now();
  const collect = new Map<string, BorderlinePair>();
  for (;;) {
    const s = clusterBatch(h, { limit: 500, collectBorderline: collect });
    if (s.processed === 0) break;
  }
  const ms = performance.now() - t0;
  const pairs = [...collect.values()].filter((p) => {
    const a = h.sqlite.prepare("SELECT story_id FROM articles WHERE id = ?").get(p.a) as
      | { story_id: string }
      | undefined;
    const b = h.sqlite.prepare("SELECT story_id FROM articles WHERE id = ?").get(p.b) as
      | { story_id: string }
      | undefined;
    return a && b && a.story_id !== b.story_id;
  });
  const r = await judgeAndLink(h, judge, pairs, opts.cap);
  return {
    ...summarize(h, ms, opts.suspectDays),
    borderline: pairs.length,
    judged: r.judged,
    linked: r.linked,
    judgeMs: r.ms,
  };
}

export interface StoryPassReplay {
  passes: number;
  merged: number;
  judged: number;
  judgeMerged: number;
  borderline: number;
  vetoed: Record<string, number>;
  ms: number;
  pairs: StoryPassPair[];
}

/**
 * Replay the story-level pass over a clustered corpus: `now` advances through the corpus in `stepH` steps (each pass
 * looks at the 72 h before it, like the periodic job), then one final pass at the end. Mutates the DB.
 */
export async function runStoryPassReplay(
  h: AdaDb,
  opts: {
    stepH?: number;
    judge?: JudgeClient | null;
    judgeCap?: number;
    onPass?: (s: StoryPassStats) => void;
  } = {},
): Promise<StoryPassReplay> {
  const t0 = performance.now();
  const range = h.sqlite
    .prepare("SELECT min(published_at) AS lo, max(published_at) AS hi FROM articles")
    .get() as {
    lo: string;
    hi: string;
  };
  const step = (opts.stepH ?? 6) * 3_600_000;
  const out: StoryPassReplay = {
    passes: 0,
    merged: 0,
    judged: 0,
    judgeMerged: 0,
    borderline: 0,
    vetoed: {},
    ms: 0,
    pairs: [],
  };
  const end = Date.parse(range.hi) + step;
  let judgeLeft = opts.judgeCap ?? 0;
  for (let now = Date.parse(range.lo) + 72 * 3_600_000; now <= end; now += step) {
    const s = await runStoryPass(h, {
      now,
      recentH: (opts.stepH ?? 6) * 2,
      judge: opts.judge && judgeLeft > 0 ? opts.judge : null,
      judgeCap: Math.min(judgeLeft, 8),
    });
    judgeLeft -= s.judged;
    out.passes++;
    out.merged += s.merged;
    out.judged += s.judged;
    out.judgeMerged += s.judgeMerged;
    out.borderline += s.borderline;
    for (const [k, v] of Object.entries(s.vetoed)) out.vetoed[k] = (out.vetoed[k] ?? 0) + v;
    out.pairs.push(...s.pairs);
    opts.onPass?.(s);
  }
  out.ms = Math.round(performance.now() - t0);
  return out;
}

export { initSchema };
