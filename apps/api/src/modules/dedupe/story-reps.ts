import type { AdaDb } from "../../db";
import { EMBED_MODEL_DEFAULT, loadEmbeddings } from "./embed";
import { buildDoc, type Doc, type DocInput, Idf } from "./features";
import { CapLexicon } from "./lexicon";
import { dot, normalize } from "./vec";

/**
 * Story representation for the story-level merge pass: the lead article's doc, a few member docs (for guards and the
 * best article pair), a centroid embedding (mean of the members' unit vectors, renormalised) and bookkeeping.
 * Built from the database (`loadStoryReps`) or from fixture articles (`repFromDocs`).
 */
export interface StoryRep {
  id: string;
  shortId: string;
  slug: string;
  title: string;
  /** article count of the whole story (docs below are capped) */
  n: number;
  sources: Set<string>;
  first: number;
  last: number;
  /** lead first, then the other members (earliest first), at most MAX_DOCS */
  docs: Doc[];
  lead: Doc;
  centroid: Float32Array | null;
  /** an admin pinned / featured the story: the pass never touches it */
  manual: boolean;
}

export const MAX_DOCS = 6;

export function repFromDocs(
  meta: { id: string; shortId?: string; slug?: string; title?: string; n?: number; manual?: boolean },
  docs: Doc[],
): StoryRep {
  const lead = docs[0] as Doc;
  const vecs = docs.map((d) => d.vec).filter((v): v is Float32Array => v !== null);
  let centroid: Float32Array | null = null;
  const first = vecs[0];
  if (first) {
    const sum = new Float32Array(first.length);
    for (const v of vecs) if (v.length === sum.length) for (let i = 0; i < sum.length; i++) sum[i]! += v[i]!;
    centroid = normalize(sum);
  }
  return {
    id: meta.id,
    shortId: meta.shortId ?? meta.id,
    slug: meta.slug ?? "",
    title: meta.title ?? lead.titleToks.join(" "),
    n: meta.n ?? docs.length,
    sources: new Set(docs.map((d) => d.sourceId).filter(Boolean)),
    first: Math.min(...docs.map((d) => d.t)),
    last: Math.max(...docs.map((d) => d.t)),
    docs,
    lead,
    centroid,
    manual: meta.manual ?? false,
  };
}

interface StoryRow {
  id: string;
  short_id: string;
  slug: string;
  original_title: string;
  lead_article_id: string;
  article_count: number;
  first_published_at: string;
  pinned_until: string | null;
  is_featured: number;
}
interface MemberRow {
  story_id: string;
  id: string;
  source_id: string;
  lang: string;
  region: string;
  published_at: string;
  title: string;
  excerpt: string;
  url: string;
  author: string | null;
}

/** Per-database cache of built docs and the capitalisation lexicon so a periodic pass does not re-tokenise the window. */
export class StoryRepCache {
  readonly lex = new CapLexicon();
  private seen = new Set<string>();
  readonly docs = new Map<string, { sig: string; doc: Doc }>();
  learn(id: string, title: string, excerpt: string): void {
    if (this.seen.has(id)) return;
    this.seen.add(id);
    this.lex.add(title);
    this.lex.add(excerpt);
  }
  evict(keep: Set<string>): void {
    for (const id of this.docs.keys()) if (!keep.has(id)) this.docs.delete(id);
    if (this.seen.size > 30_000) this.seen = new Set(this.docs.keys());
  }
}

export interface LoadedReps {
  reps: StoryRep[];
  idf: Idf;
}

/** Visible stories whose last article is newer than `sinceIso`, with their docs, centroid and the window idf. */
export function loadStoryReps(
  handle: Pick<AdaDb, "sqlite">,
  opts: {
    sinceIso?: string;
    ids?: string[];
    embedModel?: string | null;
    nowMs?: number;
    cache?: StoryRepCache;
  },
): LoadedReps {
  const { sqlite } = handle;
  const cols =
    "id, short_id, slug, original_title, lead_article_id, article_count, first_published_at, pinned_until, is_featured";
  const stories: StoryRow[] = opts.ids
    ? opts.ids.length === 0
      ? []
      : (sqlite
          .prepare(`SELECT ${cols} FROM stories WHERE id IN (${opts.ids.map(() => "?").join(",")})`)
          .all(...opts.ids) as StoryRow[])
    : (sqlite
        .prepare(`SELECT ${cols} FROM stories WHERE state = 'visible' AND last_published_at >= ?`)
        .all(opts.sinceIso ?? "") as StoryRow[]);
  const ids = stories.map((s) => s.id);
  const members: MemberRow[] = [];
  const CH = 500;
  for (let i = 0; i < ids.length; i += CH) {
    const part = ids.slice(i, i + CH);
    members.push(
      ...(sqlite
        .prepare(
          `SELECT sa.story_id, a.id, a.source_id, a.lang, a.region, a.published_at, a.title, a.excerpt, a.url, a.author
           FROM story_articles sa JOIN articles a ON a.id = sa.article_id
           WHERE a.state = 'visible' AND sa.story_id IN (${part.map(() => "?").join(",")})
           ORDER BY a.published_at ASC, a.id ASC`,
        )
        .all(...part) as MemberRow[]),
    );
  }
  const by = new Map<string, MemberRow[]>();
  for (const m of members) {
    const l = by.get(m.story_id);
    if (l) l.push(m);
    else by.set(m.story_id, [m]);
  }
  const cache = opts.cache ?? new StoryRepCache();
  for (const m of members) cache.learn(m.id, m.title, m.excerpt);
  const lex = cache.lex;
  const model = opts.embedModel === undefined ? EMBED_MODEL_DEFAULT : opts.embedModel;
  const vecs = model
    ? loadEmbeddings(
        sqlite,
        members.map((m) => m.id),
        model,
      )
    : new Map<string, Float32Array>();
  const nowMs = opts.nowMs ?? Date.now();
  const idf = new Idf();
  const docOf = new Map<string, Doc>();
  const mkDoc = (m: MemberRow): Doc => {
    let d = docOf.get(m.id);
    if (!d) {
      const sig = `${m.title}\u0000${m.excerpt}\u0000${m.url}`;
      const hit = cache.docs.get(m.id);
      if (hit && hit.sig === sig) {
        d = hit.doc;
        d.vec = vecs.get(m.id) ?? d.vec;
        docOf.set(m.id, d);
        idf.add(d);
        return d;
      }
      const input: DocInput = {
        id: m.id,
        lang: m.lang,
        region: m.region,
        publishedAt: Date.parse(m.published_at),
        title: m.title,
        excerpt: m.excerpt,
        sourceId: m.source_id,
        url: m.url,
        author: m.author,
        vec: vecs.get(m.id) ?? null,
      };
      d = buildDoc(input, lex);
      cache.docs.set(m.id, { sig, doc: d });
      docOf.set(m.id, d);
      idf.add(d);
    }
    return d;
  };
  const reps: StoryRep[] = [];
  for (const s of stories) {
    const ms = by.get(s.id);
    if (!ms || ms.length === 0) continue;
    const leadRow = ms.find((m) => m.id === s.lead_article_id) ?? (ms[0] as MemberRow);
    const rest = ms.filter((m) => m.id !== leadRow.id);
    // the nearest-in-time members after the lead keep guards cheap on huge stories
    const picked = [leadRow, ...rest.slice(0, MAX_DOCS - 1)];
    const rep = repFromDocs(
      {
        id: s.id,
        shortId: s.short_id,
        slug: s.slug,
        title: s.original_title,
        n: s.article_count,
        manual: s.is_featured === 1 || (s.pinned_until !== null && Date.parse(s.pinned_until) > nowMs),
      },
      picked.map(mkDoc),
    );
    // sources / centroid over ALL members: a 20-article story is not defined by its first 6
    rep.sources = new Set(ms.map((m) => m.source_id));
    if (ms.length > picked.length) {
      const all = ms.map((m) => vecs.get(m.id)).filter((v): v is Float32Array => v !== undefined);
      const f = all[0];
      if (f) {
        const sum = new Float32Array(f.length);
        for (const v of all) for (let i = 0; i < sum.length; i++) sum[i]! += v[i]!;
        rep.centroid = normalize(sum);
      }
      rep.first = Math.min(...ms.map((m) => Date.parse(m.published_at)));
      rep.last = Math.max(...ms.map((m) => Date.parse(m.published_at)));
    }
    reps.push(rep);
  }
  cache.evict(new Set(members.map((m) => m.id)));
  return { reps, idf };
}

/** Candidate story pairs: centroid (or lead) cosine >= minCos, first publications within `maxGapH` hours. */
export function candidatePairs(
  reps: StoryRep[],
  opts: { minCos: number; maxGapH: number; onlyIds?: Set<string>; recentSinceMs?: number },
): { a: StoryRep; b: StoryRep; cos: number }[] {
  const out: { a: StoryRep; b: StoryRep; cos: number }[] = [];
  const sorted = [...reps].sort((x, y) => x.first - y.first);
  const gapMs = opts.maxGapH * 3_600_000;
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i] as StoryRep;
    if (!a.centroid) continue;
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j] as StoryRep;
      if (b.first - a.last > gapMs) break;
      if (!b.centroid) continue;
      if (opts.recentSinceMs !== undefined && a.last < opts.recentSinceMs && b.last < opts.recentSinceMs)
        continue;
      if (opts.onlyIds && !opts.onlyIds.has(a.id) && !opts.onlyIds.has(b.id)) continue;
      const cos = dot(a.centroid, b.centroid);
      if (cos >= opts.minCos) out.push({ a, b, cos });
    }
  }
  return out;
}
