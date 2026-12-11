import { LIMITS, slugifyTr } from "@ada/shared";
import { and, eq, gte } from "drizzle-orm";
import type { AdaDb } from "../../db";
import { authorKeyOf } from "../../db/extras";
import { newId, newShortId, nowIso } from "../../db/util";
import { articleImages, articles } from "./db-tables";
import { NEAR_DUP_WINDOW_MS, RecentTitleIndex } from "./normalize/dedupe";
import type { DropReason, NormalizedArticle } from "./types";

/** Columns that may or may not exist yet (REQUESTS.md: ingest -> architect). Detected once per database. */
const OPTIONAL_COLUMNS = ["districts", "duplicate_of", "ingest_flags", "category_confidence"] as const;
const columnCache = new WeakMap<object, Set<string>>();

export function optionalArticleColumns(db: AdaDb): Set<string> {
  let s = columnCache.get(db.sqlite);
  if (!s) {
    const cols = new Set(
      (db.sqlite.prepare("PRAGMA table_info(articles)").all() as Array<{ name: string }>).map((c) => c.name),
    );
    s = new Set(OPTIONAL_COLUMNS.filter((c) => cols.has(c)));
    columnCache.set(db.sqlite, s);
  }
  return s;
}

/** Headlines of the last 72 h for cross-source near-duplicate detection. */
export function loadRecentTitles(db: AdaDb, now: number): RecentTitleIndex {
  const since = nowIso(now - NEAR_DUP_WINDOW_MS);
  const rows = db.db
    .select({
      id: articles.id,
      sourceId: articles.sourceId,
      titleFold: articles.titleFold,
      publishedAt: articles.publishedAt,
    })
    .from(articles)
    .where(and(gte(articles.publishedAt, since), eq(articles.state, "visible")))
    .all();
  return new RecentTitleIndex(rows);
}

export interface PersistOptions {
  now: number;
  index: RecentTitleIndex;
  feedId: string;
  /** hard cap on newly inserted rows per run */
  maxNew?: number;
  /** ids of rows already known to exist (skip og:image lookups for these) */
  isKnown?: (urlHash: string) => boolean;
}

export interface PersistResult {
  newIds: string[];
  updated: number;
  dropped: Partial<Record<DropReason, number>>;
  nearDuplicates: number;
  newestPublishedAt: string | null;
}

export function existingUrlHashes(db: AdaDb, sourceId: string, hashes: string[]): Set<string> {
  if (hashes.length === 0) return new Set();
  const out = new Set<string>();
  const stmt = db.sqlite.prepare("SELECT 1 FROM articles WHERE source_id = ? AND url_hash = ?");
  for (const h of hashes) if (stmt.get(sourceId, h)) out.add(h);
  return out;
}

const KIND_DB: Record<string, string> = {
  feed: "feed",
  "wp-embed": "wp-embed",
  "content-html": "content-html",
  og: "og",
};

export function persistArticles(
  db: AdaDb,
  source: { id: string; region: string },
  items: NormalizedArticle[],
  o: PersistOptions,
): PersistResult {
  const res: PersistResult = {
    newIds: [],
    updated: 0,
    dropped: {},
    nearDuplicates: 0,
    newestPublishedAt: null,
  };
  const extras = optionalArticleColumns(db);
  const ts = nowIso(o.now);
  const maxNew = o.maxNew ?? 200;
  const drop = (r: DropReason) => {
    res.dropped[r] = (res.dropped[r] ?? 0) + 1;
  };
  const byHash = db.sqlite.prepare(
    "SELECT id, content_hash, state FROM articles WHERE source_id = ? AND url_hash = ?",
  );
  const byGuid = db.sqlite.prepare(
    "SELECT id, content_hash, state FROM articles WHERE source_id = ? AND guid = ?",
  );
  const titleDup = db.sqlite.prepare(
    "SELECT id FROM articles WHERE source_id = ? AND title_fold = ? AND published_at >= ? LIMIT 1",
  );

  db.sqlite.transaction(() => {
    for (const a of items) {
      if (!res.newestPublishedAt || a.publishedAt > res.newestPublishedAt)
        res.newestPublishedAt = a.publishedAt;
      const found = (byHash.get(source.id, a.urlHash) ??
        (a.guid ? byGuid.get(source.id, a.guid) : undefined)) as
        | { id: string; content_hash: string | null; state: string }
        | undefined;
      if (found) {
        // Never resurrect or alter takedowns / hidden rows; follow publisher edits otherwise.
        if (found.state === "visible" && found.content_hash !== a.contentHash) {
          db.db
            .update(articles)
            .set({
              title: a.title,
              titleFold: a.titleFold,
              excerpt: a.excerpt,
              excerptFold: a.excerptFold,
              modifiedAt: a.modifiedAt,
              simhash: a.simhash,
              contentHash: a.contentHash,
              updatedAt: ts,
            })
            .where(eq(articles.id, found.id))
            .run();
          res.updated++;
        }
        continue;
      }
      if (res.newIds.length >= maxNew) {
        drop("over-cap");
        continue;
      }
      const since = new Date(Date.parse(a.publishedAt) - NEAR_DUP_WINDOW_MS).toISOString();
      if (titleDup.get(source.id, a.titleFold, since)) {
        drop("dup-title");
        continue;
      }
      const near = o.index.findNear(a.titleFold, source.id, Date.parse(a.publishedAt));
      const id = newId(o.now);
      const slug = slugifyTr(a.title, LIMITS.slugMax) || "haber";
      let shortId = newShortId();
      for (
        let i = 0;
        i < 3 && db.sqlite.prepare("SELECT 1 FROM articles WHERE short_id = ?").get(shortId);
        i++
      )
        shortId = newShortId();
      db.db
        .insert(articles)
        .values({
          id,
          shortId,
          sourceId: source.id,
          feedId: o.feedId,
          guid: a.guid,
          url: a.url,
          urlHash: a.urlHash,
          slug,
          category: a.category,
          region: source.region,
          lang: a.lang,
          title: a.title,
          titleFold: a.titleFold,
          excerpt: a.excerpt,
          excerptFold: a.excerptFold,
          author: a.author,
          authorKey: authorKeyOf(a.author),
          publishedAt: a.publishedAt,
          fetchedAt: ts,
          modifiedAt: a.modifiedAt,
          simhash: a.simhash,
          contentHash: a.contentHash,
          storyId: null, // handoff: story_id IS NULL => waiting for the cluster module
          state: "visible",
          sensitiveClass: a.sensitiveClass,
          indexable: false,
          electionPolitical: a.sensitiveClass === "election",
          expiresAt: new Date(
            Date.parse(a.publishedAt) + LIMITS.itemRetentionDays * 86_400_000,
          ).toISOString(),
          createdAt: ts,
          updatedAt: ts,
        })
        .run();
      let primaryTaken = false;
      for (const im of a.images.slice(0, 3)) {
        const primary = im.allowed && !primaryTaken;
        if (primary) primaryTaken = true;
        db.db
          .insert(articleImages)
          .values({
            id: newId(o.now),
            articleId: id,
            kind: KIND_DB[im.kind] ?? "feed",
            originalUrl: im.url,
            width: im.width ?? null,
            height: im.height ?? null,
            credit: im.credit ?? null,
            alt: im.alt ?? null,
            allowed: im.allowed,
            isPrimary: primary,
            fetchedAt: im.kind === "og" ? ts : null,
            createdAt: ts,
          })
          .onConflictDoNothing()
          .run();
      }
      if (extras.size > 0) {
        const sets: string[] = [];
        const vals: unknown[] = [];
        const put = (col: string, v: unknown) => {
          if (extras.has(col)) {
            sets.push(`${col} = ?`);
            vals.push(v);
          }
        };
        put("districts", JSON.stringify(a.districts));
        put("duplicate_of", near?.id ?? null);
        put("category_confidence", a.categoryConfidence);
        put(
          "ingest_flags",
          JSON.stringify({
            published: a.publishedFlag,
            sponsored: a.sponsored,
            categorySource: a.categorySource,
          }),
        );
        if (sets.length)
          db.sqlite.prepare(`UPDATE articles SET ${sets.join(", ")} WHERE id = ?`).run(...vals, id);
      }
      if (near) res.nearDuplicates++;
      o.index.add({ id, sourceId: source.id, titleFold: a.titleFold, publishedAt: a.publishedAt });
      res.newIds.push(id);
    }
  })();
  return res;
}
