import { describe, expect, it } from "vitest";
import { createTestDb } from "../../src/db/testing";
import { clusterBatch } from "../../src/modules/cluster";
import {
  computeHeat,
  detectBreaking,
  emptyProfile,
  type ForYouCandidate,
  pickFeatured,
  popularityScore,
  rankForYou,
  refreshRanks,
  type SourceReport,
  scoreForYou,
} from "../../src/modules/rank";
import { addArticle, addSource, BASE } from "../cluster/helpers";

const H = 3_600_000;
const NOW = BASE;
const rep = (id: string, weight: number, minAgo: number, kind = "portal"): SourceReport => ({
  sourceId: id,
  weight,
  kind,
  firstAt: NOW - minAgo * 60_000,
});

describe("computeHeat", () => {
  it("grows with distinct source weight and recency velocity", () => {
    const one = computeHeat({ reports: [rep("a", 0.6, 10)], lastAt: NOW - 10 * 60_000, now: NOW });
    const five = computeHeat({
      reports: [
        rep("a", 0.8, 50),
        rep("b", 0.8, 40),
        rep("c", 0.7, 30),
        rep("d", 0.6, 20),
        rep("e", 0.6, 10),
      ],
      lastAt: NOW - 10 * 60_000,
      now: NOW,
    });
    expect(five).toBeGreaterThan(one);
    expect(one).toBeGreaterThan(5);
    expect(five).toBeLessThanOrEqual(100);
  });
  it("halves its raw value every 8 hours and never goes negative", () => {
    const r = [rep("a", 0.9, 5), rep("b", 0.9, 4)];
    const fresh = computeHeat({ reports: r, lastAt: NOW, now: NOW });
    const old = computeHeat({ reports: r, lastAt: NOW - 24 * H, now: NOW });
    expect(old).toBeLessThan(fresh / 2);
    expect(old).toBeGreaterThanOrEqual(0);
    expect(computeHeat({ reports: [], lastAt: NOW, now: NOW })).toBe(0);
  });
  it("popularity is log-damped and decays", () => {
    expect(popularityScore({ views: 1000, shares: 10, ageHours: 0 })).toBeGreaterThan(
      popularityScore({ views: 100, shares: 0, ageHours: 0 }),
    );
    expect(popularityScore({ views: 1000, shares: 10, ageHours: 48 })).toBeLessThan(
      popularityScore({ views: 1000, shares: 10, ageHours: 1 }),
    );
  });
});

describe("detectBreaking", () => {
  const base = { sensitive: null, electionPolitical: false, electionMode: false, now: NOW };
  it("needs 3 sources inside 30 minutes", () => {
    expect(
      detectBreaking({ ...base, reports: [rep("a", 0.7, 20), rep("b", 0.7, 15), rep("c", 0.7, 5)] }).breaking,
    ).toBe(true);
    expect(
      detectBreaking({ ...base, reports: [rep("a", 0.7, 90), rep("b", 0.7, 50), rep("c", 0.7, 5)] }).breaking,
    ).toBe(false);
    expect(detectBreaking({ ...base, reports: [rep("a", 0.5, 20), rep("b", 0.5, 15)] }).breaking).toBe(false);
  });
  it("agency fast path with two sources", () => {
    const r = detectBreaking({ ...base, reports: [rep("ajans", 0.9, 10, "agency"), rep("b", 0.5, 5)] });
    expect(r).toMatchObject({ breaking: true, reason: "agency" });
  });
  it("never flags sensitive classes marked Never and is stricter for security", () => {
    const three = [rep("a", 0.8, 20), rep("b", 0.8, 15), rep("c", 0.8, 5)];
    expect(detectBreaking({ ...base, reports: three, sensitive: "minor" }).breaking).toBe(false);
    const agencyPair = [rep("ajans", 0.9, 10, "agency"), rep("b", 0.5, 5)];
    expect(detectBreaking({ ...base, reports: agencyPair, sensitive: "security" }).breaking).toBe(false);
    expect(detectBreaking({ ...base, reports: three, sensitive: "security" }).breaking).toBe(true);
  });
  it("election mode blocks political items unless official results are among 3+ sources", () => {
    const three = [rep("a", 0.8, 20), rep("b", 0.8, 15), rep("c", 0.8, 5)];
    const el = { ...base, electionMode: true, electionPolitical: true };
    expect(detectBreaking({ ...el, reports: three })).toMatchObject({
      breaking: false,
      reason: "blocked-election",
    });
    expect(
      detectBreaking({
        ...el,
        reports: [rep("ajans", 0.9, 20, "agency"), rep("b", 0.8, 15), rep("c", 0.8, 5)],
      }).breaking,
    ).toBe(true);
    expect(detectBreaking({ ...base, electionMode: true, reports: three }).breaking).toBe(true);
  });
  it("expires after 12 hours", () => {
    const old = [rep("a", 0.8, 14 * 60), rep("b", 0.8, 14 * 60 - 5), rep("c", 0.8, 14 * 60 - 10)];
    expect(detectBreaking({ ...base, reports: old })).toMatchObject({ breaking: false, reason: "stale" });
  });
});

describe("pickFeatured", () => {
  const c = (id: string, category: string, src: string, heat: number, extra = {}) => ({
    id,
    category,
    leadSourceId: src,
    heat,
    sourceCount: 3,
    hasImage: true,
    sensitive: null,
    lastAt: NOW - H,
    ...extra,
  });
  it("enforces category and source diversity", () => {
    const ids = pickFeatured(
      [
        c("1", "gundem", "a", 90),
        c("2", "gundem", "b", 88),
        c("3", "gundem", "c", 87),
        c("4", "spor", "a", 60),
        c("5", "ekonomi", "a", 59),
        c("6", "yasam", "d", 40),
      ],
      NOW,
      { max: 4 },
    );
    expect(ids).toEqual(["1", "2", "4", "6"]);
  });
  it("excludes never-class sensitive stories and puts pinned first", () => {
    const ids = pickFeatured(
      [
        c("1", "gundem", "a", 99, { sensitive: "graphic" }),
        c("2", "spor", "b", 10),
        c("3", "yasam", "c", 80, { pinned: true }),
      ],
      NOW,
    );
    expect(ids).toEqual(["3", "2"]);
  });
});

describe("For-You scoring", () => {
  const cand = (id: string, category: string, extra: Partial<ForYouCandidate> = {}): ForYouCandidate => ({
    id,
    category,
    region: "kktc",
    heat: 40,
    popularity: 2,
    lastAt: NOW - H,
    sourceIds: [`s-${id}`],
    leadSourceId: `s-${id}`,
    topics: [],
    districts: [],
    ...extra,
  });
  it("boosts followed sources and topics and explains why", () => {
    const p = { ...emptyProfile(), followSources: new Set(["s-b"]), followTopics: new Set(["elektrik"]) };
    const a = scoreForYou(cand("a", "gundem"), p, NOW);
    const b = scoreForYou(cand("b", "gundem"), p, NOW);
    const c = scoreForYou(cand("c", "gundem", { topics: ["elektrik"] }), p, NOW);
    expect(b.score).toBeGreaterThan(a.score);
    expect(b.reason).toEqual({ kind: "follow-source", ref: "s-b" });
    expect(c.reason).toEqual({ kind: "follow-topic", ref: "elektrik" });
  });
  it("drops muted items and keeps diversity", () => {
    const p = {
      ...emptyProfile(),
      mutedCategories: new Set(["magazin"]),
      mutedSources: new Set(["s-m"]),
      categoryAffinity: { spor: 0.9 },
    };
    const list = [
      cand("1", "spor"),
      cand("2", "spor"),
      cand("3", "spor"),
      cand("4", "spor"),
      cand("5", "gundem", { heat: 20 }),
      cand("6", "magazin"),
      cand("m", "yasam", { sourceIds: ["s-m"], leadSourceId: "s-m" }),
    ];
    const out = rankForYou(list, p, { now: NOW, maxRun: 2 }).map((x) => x.id);
    expect(out).not.toContain("6");
    expect(out).not.toContain("m");
    expect(out).toHaveLength(5);
    // never more than 2 sports in a row while another category is available
    expect(out.slice(0, 3).filter((id) => ["1", "2", "3", "4"].includes(id)).length).toBeLessThanOrEqual(2);
  });
  it("is deterministic", () => {
    const list = [cand("1", "spor"), cand("2", "gundem"), cand("3", "yasam")];
    expect(rankForYou(list, emptyProfile(), { now: NOW })).toEqual(
      rankForYou([...list].reverse(), emptyProfile(), { now: NOW }),
    );
  });
});

describe("refreshRanks (db)", () => {
  it("sets heat, breaking and featured flags from clustered stories", async () => {
    const h = await createTestDb();
    addSource(h, "ajans", { weight: 0.9, kind: "agency" });
    addSource(h, "b", { weight: 0.7 });
    addSource(h, "c", { weight: 0.7 });
    const t = "Lefkoşa’da büyük yangın çıktı, itfaiye bölgeye sevk edildi";
    addArticle(h, {
      source: "ajans",
      title: t,
      excerpt: "Yangın söndürme çalışmaları sürüyor.",
      at: NOW - 20 * 60_000,
      image: true,
    });
    addArticle(h, {
      source: "b",
      title: "Lefkoşa’da büyük yangın: İtfaiye ekipleri bölgede",
      excerpt: "Yangına müdahale sürüyor.",
      at: NOW - 12 * 60_000,
    });
    addArticle(h, {
      source: "c",
      title: "Lefkoşa büyük yangın itfaiye sevk edildi",
      excerpt: "Yangın söndürme çalışmaları devam ediyor.",
      at: NOW - 5 * 60_000,
    });
    addArticle(h, {
      source: "b",
      title: "Üniversite burs başvuruları başladı",
      excerpt: "Çevrim içi.",
      at: NOW - 2 * H,
    });
    clusterBatch(h, { now: new Date(NOW).toISOString() });
    const r = refreshRanks(h, { now: NOW });
    expect(r.stories).toBe(2);
    const rows = h.sqlite
      .prepare("SELECT original_title, heat, is_breaking, is_featured FROM stories ORDER BY heat DESC")
      .all() as Record<string, number | string>[];
    expect(rows[0]).toMatchObject({ is_breaking: 1, is_featured: 1 });
    expect(rows[0]?.heat as number).toBeGreaterThan(rows[1]?.heat as number);
    expect(rows[1]).toMatchObject({ is_breaking: 0 });
    h.close();
  });
});
