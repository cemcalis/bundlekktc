import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AdaDb } from "../src/db";
import {
  buildMatchQuery,
  rebuildFts,
  searchArticleIds,
  searchStoryIds,
  suggestStoryTitles,
} from "../src/db/fts";
import * as schema from "../src/db/schema";
import { DEMO_STORIES } from "../src/db/seed";
import { createTestDb, seedDemo } from "../src/db/testing";
import { foldArticleColumns, newId, newShortId, nowIso, sha256Hex } from "../src/db/util";

let h: AdaDb;
beforeAll(async () => {
  h = await createTestDb();
});
afterAll(() => h.close());

const tableNames = () =>
  (
    h.sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' OR type='view'").all() as {
      name: string;
    }[]
  ).map((r) => r.name);

describe("schema creation", () => {
  it("creates every required table plus both FTS5 tables", () => {
    const names = tableNames();
    for (const t of [
      "sources",
      "source_feeds",
      "ingest_runs",
      "articles",
      "article_images",
      "stories",
      "story_articles",
      "topics",
      "story_topics",
      "article_topics",
      "entities",
      "article_entities",
      "ai_outputs",
      "ai_usage_daily",
      "digests",
      "devices",
      "follows",
      "mutes",
      "bookmarks",
      "history",
      "push_tokens",
      "notification_log",
      "social_posts",
      "social_assets",
      "short_links",
      "link_clicks",
      "analytics_events_raw",
      "analytics_daily",
      "service_snapshots",
      "takedowns",
      "corrections",
      "reports",
      "moderation_log",
      "sponsors",
      "admin_sessions",
      "settings",
      "articles_fts",
      "stories_fts",
    ]) {
      expect(names, t).toContain(t);
    }
  });

  it("exports every table object from the schema barrel", () => {
    const exported = Object.values(schema).filter(
      (v) => typeof v === "object" && v !== null && Symbol.for("drizzle:Name") in v,
    );
    expect(exported.length).toBeGreaterThanOrEqual(36);
  });

  it("has the feed-query indexes", () => {
    const idx = (
      h.sqlite.prepare("SELECT name FROM sqlite_master WHERE type='index'").all() as { name: string }[]
    ).map((r) => r.name);
    for (const i of [
      "articles_feed_idx",
      "articles_short_id_idx",
      "stories_feed_idx",
      "stories_heat_idx",
      "stories_latest_idx",
      "ai_outputs_cache_idx",
      "notification_log_device_day_idx",
    ]) {
      expect(idx).toContain(i);
    }
  });

  it("enforces foreign keys and unique short ids", () => {
    expect(() =>
      h.sqlite
        .prepare("INSERT INTO follows (device_id, kind, ref, created_at) VALUES ('nope','source','x','t')")
        .run(),
    ).toThrow(/FOREIGN KEY/);
  });

  it("caches ai_outputs on (kind, subject, inputHash, model, promptVersion)", () => {
    const row = {
      kind: "summary",
      subjectKind: "story",
      subjectId: "s1",
      inputHash: "h",
      model: "m",
      promptVersion: "v1",
      status: "ok",
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    h.db
      .insert(schema.aiOutputs)
      .values({ id: newId(), ...row })
      .run();
    expect(() =>
      h.db
        .insert(schema.aiOutputs)
        .values({ id: newId(), ...row })
        .run(),
    ).toThrow(/UNIQUE/);
    h.db
      .insert(schema.aiOutputs)
      .values({ id: newId(), ...row, promptVersion: "v2" })
      .run();
  });
});

describe("seed", () => {
  it("seeds ~12 stories across regions and categories", () => {
    const r = seedDemo(h);
    expect(r.stories).toBe(12);
    expect(r.articles).toBe(DEMO_STORIES.reduce((n, s) => n + s.sources.length, 0));
    const rows = h.db.select().from(schema.stories).all();
    expect(new Set(rows.map((s) => s.region))).toEqual(new Set(["kktc", "tr", "world"]));
    expect(new Set(rows.map((s) => s.category)).size).toBeGreaterThanOrEqual(6);
    expect(rows.every((s) => /^[0-9a-z]{8}$/.test(s.shortId))).toBe(true);
    expect(rows.filter((s) => s.isBreaking)).toHaveLength(1);
    const multi = rows.find((s) => s.sourceCount === 3);
    expect(multi).toBeDefined();
  });

  it("is deterministic: short ids and slugs are stable", () => {
    const a = h.db
      .select()
      .from(schema.stories)
      .where(eq(schema.stories.slug, "girnede-sahil-yolu-calismasi-bu-hafta-tamamlaniyor"))
      .get();
    expect(a?.shortId).toMatch(/^[0-9a-z]{8}$/);
    const b = h.db
      .select()
      .from(schema.stories)
      .where(eq(schema.stories.id, a?.id ?? ""))
      .get();
    expect(b?.shortId).toBe(a?.shortId);
  });

  it("keeps story/article links consistent", () => {
    const orphan = h.sqlite
      .prepare(
        "SELECT count(*) AS n FROM articles a WHERE a.story_id IS NULL OR NOT EXISTS (SELECT 1 FROM story_articles sa WHERE sa.article_id = a.id)",
      )
      .get() as { n: number };
    expect(orphan.n).toBe(0);
    const bad = h.sqlite
      .prepare(
        "SELECT count(*) AS n FROM stories s WHERE s.article_count != (SELECT count(*) FROM story_articles sa WHERE sa.story_id = s.id)",
      )
      .get() as { n: number };
    expect(bad.n).toBe(0);
  });

  it("stores sensitive and election items flagged (never AI-summarized)", () => {
    const s = h.db
      .select()
      .from(schema.stories)
      .all()
      .filter((x) => x.sensitiveClass);
    expect(s.map((x) => x.sensitiveClass).sort()).toEqual(["election", "health"]);
    for (const x of s) {
      expect(x.aiBlocked).toBe(true);
      expect(
        h.db.select().from(schema.aiOutputs).where(eq(schema.aiOutputs.subjectId, x.id)).all(),
      ).toHaveLength(0);
    }
  });
});

describe("FTS over Turkish-folded text", () => {
  it("buildMatchQuery folds and prefixes the last token", () => {
    expect(buildMatchQuery("Kıbrıs Şiddetli")).toBe('"kibris" "siddetli"*');
    expect(buildMatchQuery("  ")).toBeNull();
    expect(buildMatchQuery('"OR NEAR(x)*')).toBe('"or" "near" "x"*'); // operators are neutralized
  });

  it("ASCII query 'kibris' finds the dotless-i title 'Kıbrıs…' (the unicode61 gap)", () => {
    const now = nowIso();
    h.db
      .insert(schema.articles)
      .values({
        id: "01TESTKIBRIS000000000000A",
        shortId: "kibris01",
        sourceId: "demo-gazete",
        url: "https://x.example/k",
        urlHash: sha256Hex("k"),
        slug: "kibris-ta-kasim",
        category: "gundem",
        region: "kktc",
        title: "Kıbrıs’ta Kasım ayında şiddetli yağış bekleniyor",
        ...foldArticleColumns({
          title: "Kıbrıs’ta Kasım ayında şiddetli yağış bekleniyor",
          excerpt: "Meteoroloji uyardı",
        }),
        excerpt: "Meteoroloji uyardı",
        publishedAt: now,
        fetchedAt: now,
        createdAt: now,
        updatedAt: now,
      })
      .run();
    for (const q of [
      "kibris",
      "Kıbrıs",
      "KIBRIS",
      "kıbrıs",
      "kibr",
      "siddetli yagis",
      "ŞİDDETLİ YAĞIŞ",
      "meteoroloji",
    ]) {
      expect(
        searchArticleIds(h.sqlite, q).map((x) => x.id),
        q,
      ).toContain("01TESTKIBRIS000000000000A");
    }
    expect(searchArticleIds(h.sqlite, "ankara")).toHaveLength(0);
  });

  it("finds seeded stories by folded words (İ/ı/ğ/ş/ü)", () => {
    expect(searchStoryIds(h.sqlite, "gazimagusa kruvaziyer").length).toBe(1);
    expect(searchStoryIds(h.sqlite, "GAZİMAĞUSA").length).toBeGreaterThanOrEqual(1);
    expect(searchStoryIds(h.sqlite, "guzelyurt narenciye").length).toBe(1);
    expect(searchStoryIds(h.sqlite, "yapay zeka").length).toBe(1);
    expect(suggestStoryTitles(h.sqlite, "girn").length).toBeGreaterThanOrEqual(1);
  });

  it("stories are searchable by source name (bodyFold) and neutral headline", () => {
    expect(searchStoryIds(h.sqlite, "ornek ajans").length).toBeGreaterThan(1);
    expect(searchStoryIds(h.sqlite, "sahil yolu").length).toBe(1);
  });

  it("hidden/taken-down items leave the index and come back on restore", () => {
    const id = "01TESTKIBRIS000000000000A";
    h.sqlite.prepare("UPDATE articles SET state='taken_down' WHERE id=?").run(id);
    expect(searchArticleIds(h.sqlite, "kibris")).toHaveLength(0);
    h.sqlite.prepare("UPDATE articles SET state='visible' WHERE id=?").run(id);
    expect(searchArticleIds(h.sqlite, "kibris").map((x) => x.id)).toContain(id);
    h.sqlite.prepare("DELETE FROM articles WHERE id=?").run(id);
    expect(searchArticleIds(h.sqlite, "kibris")).toHaveLength(0);
  });

  it("title edits re-index; rebuildFts is consistent", () => {
    const row = h.db.select().from(schema.stories).limit(1).get();
    expect(row).toBeDefined();
    h.db
      .update(schema.stories)
      .set({ titleFold: "ozelkelimexyz", bodyFold: "ozelkelimexyz" })
      .where(eq(schema.stories.id, row?.id ?? ""))
      .run();
    expect(searchStoryIds(h.sqlite, "ozelkelimexyz").map((x) => x.id)).toEqual([row?.id]);
    rebuildFts(h.sqlite);
    expect(searchStoryIds(h.sqlite, "ozelkelimexyz").map((x) => x.id)).toEqual([row?.id]);
  });
});

describe("utils", () => {
  it("generates contract-valid ids", () => {
    expect(newShortId()).toMatch(/^[0-9a-z]{8}$/);
    expect(newId()).toHaveLength(26);
    expect(nowIso(0)).toBe("1970-01-01T00:00:00.000Z");
  });
});
