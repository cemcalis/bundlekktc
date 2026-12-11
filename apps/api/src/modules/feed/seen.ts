import { createHash } from "node:crypto";
import { windowIdf } from "../cluster/engine";
import { StoryCollapser } from "../dedupe/collapse";
import { buildDoc, type Doc, Idf } from "../dedupe/features";
import { decidePair } from "../dedupe/model";
import type { FeedEnv } from "./ctx";

/** All the seen-set needs from a request env: the database. */
export type SeenEnv = Pick<FeedEnv, "sqlite">;

import type { StoryRow } from "./mapper";

/**
 * Feed-level duplicate guard: one story appears once in everything a reader is shown in one session (home shelves,
 * every page of every list). Two layers:
 *   1. identity: a story id (or its short id) that was already shown is never shown again, even when ranks change
 *      between page requests (the served set rides along in a server-side snapshot referenced from the cursor);
 *   2. near-duplicate net: a story whose lead article is the same story as an already shown one (pair model verdict
 *      "same", the same decision the clustering engine uses) is dropped, so a duplicate that clustering has not (yet)
 *      folded is still never visible.
 */

const MAX_SERVED = 300;
const SNAP_TTL_MS = 45 * 60_000;
const SNAP_MAX = 3000;

interface Snapshot {
  at: number;
  ids: string[];
}
const snapshots = new Map<string, Snapshot>();
const sweep = () => {
  const now = Date.now();
  for (const [k, v] of snapshots) {
    if (snapshots.size <= SNAP_MAX && now - v.at < SNAP_TTL_MS) break;
    snapshots.delete(k);
  }
};

/** Immutable snapshot of the served story ids; returns the token that goes into the next cursor. */
export function putSnapshot(ids: Iterable<string>): string {
  sweep();
  const arr = [...ids].slice(-MAX_SERVED);
  // content-addressed: the same served set always yields the same token (stable ETags, idempotent retries)
  const key = createHash("sha1").update(arr.join(",")).digest("base64url").slice(0, 12);
  snapshots.set(key, { at: Date.now(), ids: arr });
  return key;
}
export function getSnapshot(key: string | undefined): string[] | null {
  if (!key) return null;
  const s = snapshots.get(key);
  if (!s || Date.now() - s.at > SNAP_TTL_MS) return null;
  return s.ids;
}
export const snapshotCount = () => snapshots.size;
export const clearSnapshots = () => snapshots.clear();

// ---- story docs ----------------------------------------------------------------------------------------------------

interface LeadRow {
  id: string;
  lang: string;
  region: string;
  published_at: string;
  title: string;
  excerpt: string;
  source_id: string;
  url: string;
  author: string | null;
}
const docCache = new Map<string, { sig: string; doc: Doc }>();
const DOC_CACHE_MAX = 6000;

const LEAD_SQL = `SELECT a.id, a.lang, a.region, a.published_at, a.title, a.excerpt, a.source_id, a.url, a.author FROM articles a WHERE a.id = ?`;

function storyDoc(
  env: SeenEnv,
  row: Pick<StoryRow, "id" | "lead_article_id" | "original_title" | "neutral_title">,
): Doc | null {
  const sig = `${row.lead_article_id}|${row.original_title}`;
  const hit = docCache.get(row.id);
  if (hit && hit.sig === sig) return hit.doc;
  if (!row.lead_article_id) return null;
  const a = env.sqlite.prepare(LEAD_SQL).get(row.lead_article_id) as LeadRow | undefined;
  if (!a) return null;
  const doc = buildDoc({
    id: row.id,
    lang: a.lang,
    region: a.region,
    publishedAt: Date.parse(a.published_at),
    title: a.title,
    excerpt: a.excerpt,
    sourceId: a.source_id,
    url: a.url,
    author: a.author,
  });
  if (docCache.size >= DOC_CACHE_MAX) docCache.clear();
  docCache.set(row.id, { sig, doc });
  return doc;
}

function storyDocById(env: SeenEnv, id: string): Doc | null {
  const hit = docCache.get(id);
  if (hit) return hit.doc;
  const r = env.sqlite
    .prepare("SELECT id, lead_article_id, original_title, neutral_title FROM stories WHERE id = ?")
    .get(id) as Pick<StoryRow, "id" | "lead_article_id" | "original_title" | "neutral_title"> | undefined;
  return r ? storyDoc(env, r) : null;
}

// ---- the seen set ----------------------------------------------------------------------------------------------------

export interface SeenOptions {
  /** story ids shown earlier in this session (from a cursor snapshot) */
  served?: string[];
  /** turn the near-duplicate net off (identity check only) */
  identityOnly?: boolean;
}

/**
 * Everything already shown (or deliberately swallowed as a duplicate) in this response / session. Pass one instance
 * through every shelf builder of a response; `accept` is the only way a story may enter a list.
 */
export class StorySeen {
  /** story ids shown or swallowed, oldest first */
  private order: string[] = [];
  private set = new Set<string>();
  private docs: Doc[] = [];
  private postings = new Map<string, number[]>();
  private tkeys = new Map<string, number>();
  private priorLoaded = false;
  private prior: string[];
  /** stories dropped as near-duplicates of an already shown story: id -> id it duplicates */
  readonly collapsed = new Map<string, string>();
  /** story-model net (dedupe/collapse.ts): a duplicate that clustering and the story pass did not fold is hidden behind the winner */
  private collapser: StoryCollapser | null = null;
  /** rows accepted in this response, so a collapsed duplicate can credit its sources to the winner ("+N more sources") */
  private accepted = new Map<string, StoryRow>();
  private extraSources = new Map<string, Set<string>>();

  constructor(
    private env: SeenEnv,
    private opts: SeenOptions = {},
  ) {
    this.prior = opts.served ?? [];
    for (const id of this.prior) this.mark(id);
  }

  private mark(id: string) {
    if (this.set.has(id)) return;
    this.set.add(id);
    this.order.push(id);
  }

  /** Remember an id as shown without comparing it with anything (identity only). */
  markServed(id: string): void {
    this.mark(id);
  }

  has(id: string): boolean {
    return this.set.has(id);
  }
  get size(): number {
    return this.set.size;
  }
  /** ids to exclude in SQL for the next query */
  excludedIds(): string[] {
    return this.order.slice(-MAX_SERVED);
  }
  /** snapshot token for the next cursor */
  snapshot(): string {
    return putSnapshot(this.order);
  }

  private index(doc: Doc) {
    const i = this.docs.push(doc) - 1;
    for (const t of doc.tset) {
      const l = this.postings.get(t);
      if (l) l.push(i);
      else this.postings.set(t, [i]);
    }
    if (doc.tkeyWords >= 3) this.tkeys.set(doc.tkey, i);
  }

  private col(): StoryCollapser {
    if (!this.collapser) this.collapser = new StoryCollapser(this.env.sqlite);
    return this.collapser;
  }

  private loadPrior() {
    if (this.priorLoaded) return;
    this.priorLoaded = true;
    if (this.opts.identityOnly) return;
    for (const id of this.prior.slice(-120)) {
      const d = storyDocById(this.env, id);
      if (d) this.index(d);
      this.col().adopt(id);
    }
  }

  /** Index a story that is on screen without going through accept (e.g. the story whose page is being rendered). */
  adopt(row: StoryRow): void {
    this.mark(row.id);
    if (this.opts.identityOnly) return;
    const d = storyDoc(this.env, row);
    if (d) this.index(d);
    this.col().adopt(row.id);
    this.accepted.set(row.id, row);
  }

  private duplicateOf(doc: Doc): string | null {
    const cand = new Map<number, number>();
    for (const t of doc.tset) for (const i of this.postings.get(t) ?? []) cand.set(i, (cand.get(i) ?? 0) + 1);
    const byKey = doc.tkeyWords >= 3 ? this.tkeys.get(doc.tkey) : undefined;
    if (byKey !== undefined) cand.set(byKey, 99);
    if (cand.size === 0) return null;
    const idf = windowIdf({ sqlite: this.env.sqlite }) ?? localIdf(this.docs, doc);
    for (const [i, c] of cand) {
      if (c < 2) continue;
      const o = this.docs[i] as Doc;
      if (decidePair(doc, o, idf).verdict === "same") return o.id;
    }
    return null;
  }

  /** May this story be shown? true = yes, and it is now marked seen; false = already shown or a duplicate of a shown one. */
  accept(row: StoryRow): boolean {
    if (this.set.has(row.id)) return false;
    if (this.opts.identityOnly) {
      this.mark(row.id);
      return true;
    }
    this.loadPrior();
    const doc = storyDoc(this.env, row);
    this.mark(row.id);
    if (doc) {
      const dup = this.duplicateOf(doc);
      if (dup) {
        this.collapsed.set(row.id, dup);
        return false;
      }
    }
    // story-level net: same event as a shown story although the pair model of the two leads did not say "same"
    const near = this.col().duplicateOf(row.id);
    if (near) {
      this.collapsed.set(row.id, near.winner);
      this.creditSources(near.winner, row.id);
      return false;
    }
    this.col().adopt(row.id);
    this.accepted.set(row.id, row);
    if (doc) this.index(doc);
    return true;
  }

  /** "+N more sources": the winner's card counts the sources of the story hidden behind it. */
  private creditSources(winnerId: string, loserId: string) {
    const w = this.accepted.get(winnerId);
    const a = this.col().repOf(winnerId);
    const b = this.col().repOf(loserId);
    if (!w || !a || !b) return;
    const union = this.extraSources.get(winnerId) ?? new Set(a.sources);
    for (const x of b.sources) union.add(x);
    this.extraSources.set(winnerId, union);
    if (union.size > w.source_count) w.source_count = union.size;
  }

  /** Filter rows (in order) down to the ones that may be shown. */
  take(rows: StoryRow[], limit = Number.POSITIVE_INFINITY): StoryRow[] {
    const out: StoryRow[] = [];
    for (const r of rows) {
      if (out.length >= limit) break;
      if (this.accept(r)) out.push(r);
    }
    return out;
  }
}

function localIdf(docs: Doc[], extra: Doc): Idf {
  const idf = new Idf();
  for (const d of docs) idf.add(d);
  idf.add(extra);
  return idf;
}

/**
 * One-shot helper for lists that are not paged through `listStories` (search results, related stories, briefing
 * candidates): drops repeated ids and near-duplicates, keeps order. Pass a shared `seen` to dedupe across lists.
 */
export function dedupeStoryRows(
  env: SeenEnv,
  rows: StoryRow[],
  seen?: StorySeen,
  limit?: number,
): StoryRow[] {
  return (seen ?? new StorySeen(env)).take(rows, limit);
}
