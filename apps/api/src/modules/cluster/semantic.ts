import type { AdaDb } from "../../db";
import { type Embedder, type EmbedStats, embedPending } from "../dedupe/embed";
import {
  hasJudgment,
  type JudgeClient,
  type JudgeSide,
  type Judgment,
  judgePair,
  saveJudgment,
} from "../dedupe/judge";
import { type BorderlinePair, type ClusterRunStats, clusterBatch, decideStored } from "./engine";
import { loadPins } from "./pins";
import { mergeStories } from "./service";

/**
 * The semantic layer around the synchronous clustering batch (all optional, all free and local):
 *   1. embed new articles with Ollama bge-m3 (incremental, content-hash cached),
 *   2. cluster (the pair model uses the vectors for features and for extra candidate stories),
 *   3. ask the LLM judge about a capped number of borderline pairs (vetoes applied afterwards, every answer audited),
 *   4. link the stories the judge (after vetoes) says are the same event or a development of it: one card, a timeline.
 * With no embedder and no judge this is exactly `clusterBatch`.
 */
export interface SemanticOptions {
  embedder?: Embedder | null;
  judge?: JudgeClient | null;
  /** max judge calls per run (be polite: one generation at a time on a shared machine) */
  judgeCap?: number;
  embedLimit?: number;
  clusterLimit?: number;
  now?: string;
  /** Skip embedding work older than this (backfill window) */
  embedSinceIso?: string;
  /** Collect borderline pairs here instead of judging inline (the scheduler judges them in a separate job). */
  borderlineSink?: Map<string, BorderlinePair>;
}

export interface SemanticStats {
  cluster: ClusterRunStats;
  embed: EmbedStats | null;
  borderline: number;
  judged: number;
  linked: { same: number; development: number };
  judgeMs: number;
}

const sideOf = (handle: AdaDb, id: string): JudgeSide | null => {
  const r = handle.sqlite
    .prepare(
      `SELECT a.id, a.title, a.excerpt, a.published_at AS at, s.name AS source
       FROM articles a JOIN sources s ON s.id = a.source_id WHERE a.id = ?`,
    )
    .get(id) as JudgeSide | undefined;
  return r ?? null;
};

/** Merge the stories of two articles judged to belong together. Returns false when nothing was linked. */
export function linkJudged(handle: AdaDb, aId: string, bId: string, maxSize = 15): boolean {
  const { sqlite } = handle;
  const row = (id: string) =>
    sqlite
      .prepare(
        `SELECT a.story_id AS sid, s.article_count AS n, s.first_published_at AS first
         FROM articles a JOIN stories s ON s.id = a.story_id WHERE a.id = ? AND s.state = 'visible'`,
      )
      .get(id) as { sid: string; n: number; first: string } | undefined;
  const a = row(aId);
  const b = row(bId);
  if (!a || !b || a.sid === b.sid) return false;
  if (a.n + b.n > maxSize) return false;
  const pins = loadPins(sqlite);
  if (pins.size > 0) {
    const mem = (sid: string) =>
      (
        sqlite.prepare("SELECT article_id FROM story_articles WHERE story_id = ?").all(sid) as {
          article_id: string;
        }[]
      ).map((r) => r.article_id);
    const ma = mem(a.sid);
    const mb = mem(b.sid);
    for (const x of ma) for (const y of mb) if (pins.has(x, y)) return false;
  }
  const [keep, drop] = a.n > b.n || (a.n === b.n && a.first <= b.first) ? [a, b] : [b, a];
  mergeStories(handle, keep.sid, drop.sid, { kind: "judge", reason: "article-level judge link" });
  return true;
}

/**
 * Judge `pairs` (highest model probability first, at most `cap`), store every decision, and link the approved ones.
 * Sequential on purpose: one generation at a time.
 */
export async function judgeAndLink(
  handle: AdaDb,
  client: JudgeClient,
  pairs: BorderlinePair[],
  cap: number,
): Promise<{ judged: number; linked: { same: number; development: number }; ms: number; list: Judgment[] }> {
  const t0 = performance.now();
  const todo = pairs
    .filter((p) => !hasJudgment(handle.sqlite, p.a, p.b, client.model))
    .sort((x, y) => y.p - x.p)
    .slice(0, cap);
  const out = { judged: 0, linked: { same: 0, development: 0 }, ms: 0, list: [] as Judgment[] };
  for (const p of todo) {
    const dec = decideStored(handle, p.a, p.b);
    const sa = sideOf(handle, p.a);
    const sb = sideOf(handle, p.b);
    if (!dec || !sa || !sb) continue;
    // an earlier link of this run may already have put them together
    if (dec.a.story_id && dec.a.story_id === dec.b.story_id) continue;
    // order by time: A is the earlier item (the judge reads "B is a later step of A")
    const [x, y] = sa.at <= sb.at ? [sa, sb] : [sb, sa];
    const j = await judgePair(client, x, y, dec.d);
    // a transport failure is retried next run, not cached as "different"
    if (j.llm === null && j.reason.startsWith("error:")) continue;
    saveJudgment(handle.sqlite, j);
    out.judged++;
    out.list.push(j);
    if (j.final === "same" || j.final === "development") {
      if (linkJudged(handle, p.a, p.b)) out.linked[j.final]++;
    }
  }
  out.ms = Math.round(performance.now() - t0);
  return out;
}

/** One full cycle: embed -> cluster -> judge -> link. Safe to call every minute. */
export async function clusterCycle(handle: AdaDb, opts: SemanticOptions = {}): Promise<SemanticStats> {
  let embed: EmbedStats | null = null;
  if (opts.embedder) {
    try {
      embed = await embedPending(handle.sqlite, opts.embedder, {
        limit: opts.embedLimit ?? 300,
        ...(opts.embedSinceIso ? { sinceIso: opts.embedSinceIso } : {}),
      });
    } catch {
      embed = null;
    }
  }
  const collect = opts.borderlineSink ?? new Map<string, BorderlinePair>();
  const cluster = clusterBatch(handle, {
    ...(opts.clusterLimit ? { limit: opts.clusterLimit } : {}),
    ...(opts.now ? { now: opts.now } : {}),
    ...(opts.judge || opts.borderlineSink ? { collectBorderline: collect } : {}),
  });
  let judged = 0;
  let judgeMs = 0;
  const linked = { same: 0, development: 0 };
  if (opts.judge && collect.size > 0) {
    const r = await judgeAndLink(handle, opts.judge, [...collect.values()], opts.judgeCap ?? 12);
    judged = r.judged;
    judgeMs = r.ms;
    linked.same = r.linked.same;
    linked.development = r.linked.development;
  }
  return { cluster, embed, borderline: collect.size, judged, linked, judgeMs };
}

/**
 * In-process queue between the clustering job (collects borderline pairs) and the judge job (drains a capped number
 * per tick, best candidates first). Bounded so a flood of ingest never grows memory.
 */
export class BorderlineQueue {
  readonly map = new Map<string, BorderlinePair>();
  constructor(private max = 400) {}
  get size() {
    return this.map.size;
  }
  drain(n: number): BorderlinePair[] {
    const top = [...this.map.values()].sort((a, b) => b.p - a.p).slice(0, n);
    for (const p of top) this.map.delete(`${p.a}|${p.b}`);
    // keys are pair keys with the smaller id first; remove either order
    for (const p of top) this.map.delete(`${p.b}|${p.a}`);
    return top;
  }
  trim(): void {
    if (this.map.size <= this.max) return;
    const keep = [...this.map.entries()].sort((a, b) => b[1].p - a[1].p).slice(0, this.max);
    this.map.clear();
    for (const [k, v] of keep) this.map.set(k, v);
  }
}
