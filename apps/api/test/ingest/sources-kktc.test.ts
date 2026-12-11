import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { SourceConfigSchema } from "@ada/shared";
import { describe, expect, it } from "vitest";
import { getAdapter, parseRelativeTime } from "../../src/modules/ingest/adapters";
import { summarizeItems } from "../../src/modules/ingest/cli/sources-check";
import { normalizeItem } from "../../src/modules/ingest/normalize";
import { API_ROOT, loadCatalog, SOURCES_DIR } from "./helpers";

const catalog = loadCatalog();
const FIXTURES = join(API_ROOT, "test", "fixtures", "sources");
/** The html fixtures were captured 2026-12-05 ~11:15Z (list pages show "N saat önce"). */
const SNAP = Date.parse("2026-12-05T11:15:00Z");

describe("catalog invariants (kktc-*, tr-*, world*)", () => {
  it("every catalog file parses with the unified schema", () => {
    for (const f of readdirSync(SOURCES_DIR).filter((n) => n.endsWith(".json") && n !== "user.json")) {
      const arr = JSON.parse(readFileSync(join(SOURCES_DIR, f), "utf8")) as unknown[];
      for (const raw of arr) expect(SourceConfigSchema.safeParse(raw).success, `${f}`).toBe(true);
    }
  });

  it("ids and feed URLs are unique (the same story must not enter twice through one outlet)", () => {
    const ids = new Set<string>();
    const urls = new Map<string, string>();
    for (const s of catalog) {
      expect(ids.has(s.id), `duplicate id ${s.id}`).toBe(false);
      ids.add(s.id);
      for (const f of s.feeds) {
        const prev = urls.get(f.url);
        expect(prev, `feed ${f.url} in ${s.id} and ${prev}`).toBeUndefined();
        urls.set(f.url, s.id);
      }
    }
  });

  it("one outlet per registrable host (no duplicate domains) except documented pairs", () => {
    // Language editions of one outlet (aa.com.tr / aa.com.tr/en, bianet.org / bianet.org/english) may share a host.
    const seen = new Map<string, string>();
    for (const s of catalog) {
      const u = new URL(s.homepage);
      // Language editions and distinct verticals (bbc.com/news vs /sport) are separate outlets; the same section is not.
      const host = `${u.hostname.replace(/^www\./, "")}${u.pathname.replace(/\/$/, "")}|${s.lang}`;
      expect(seen.get(host), `${s.id} and ${seen.get(host)} share ${host}`).toBeUndefined();
      seen.set(host, s.id);
    }
  });

  it("enabled sources are verified; disabled ones say why", () => {
    for (const s of catalog) {
      if (s.enabled) {
        expect(s.verified.at, `${s.id} enabled without verification date`).not.toBeNull();
        expect(
          s.feeds.some((f) => f.enabled),
          `${s.id} has no enabled feed`,
        ).toBe(true);
        expect(s.license.robotsAllowsFeeds, `${s.id} robots`).toBe(true);
        expect(s.license.botChallenged, `${s.id} bot-challenged but enabled`).toBe(false);
      } else {
        expect(s.verified.notes.length, `${s.id} disabled without a reason`).toBeGreaterThan(15);
      }
    }
  });

  it("catalog sources default to snippet+link with AI off until an editor approves (BRIEF 16)", () => {
    for (const s of catalog) {
      if (s.license.aiProcessing !== "none") continue;
      expect(s.license.reuse === "snippet+link" || s.license.reuse === "link-only").toBe(true);
    }
    for (const s of catalog) {
      if (s.license.contentSignal.aiTrain === false || s.license.tdmReservation)
        expect(s.license.aiProcessing, `${s.id} has an AI reservation`).toBe("none");
    }
  });

  it("kktc region has the expected breadth", () => {
    const kktc = catalog.filter((s) => s.region === "kktc");
    expect(kktc.filter((s) => s.enabled).length).toBeGreaterThanOrEqual(30);
    for (const kind of [
      "newspaper",
      "portal",
      "agency",
      "official",
      "municipality",
      "university",
      "sports-body",
    ])
      expect(
        kktc.some((s) => s.kind === kind && s.enabled),
        kind,
      ).toBe(true);
  });
});

describe("parseRelativeTime", () => {
  it("reads Turkish and English relative stamps", () => {
    const now = Date.parse("2026-12-05T12:00:00Z");
    expect(parseRelativeTime("21 dakika önce | ", now)).toBe(now - 21 * 60_000);
    expect(parseRelativeTime("3 saat önce", now)).toBe(now - 3 * 3_600_000);
    expect(parseRelativeTime("2 gün önce", now)).toBe(now - 2 * 86_400_000);
    expect(parseRelativeTime("5 minutes ago", now)).toBe(now - 5 * 60_000);
    expect(parseRelativeTime("az önce", now)).toBe(now);
  });
  it("ignores absolute dates", () => {
    expect(parseRelativeTime("05.12.2026 14:30", 0)).toBeNull();
    expect(parseRelativeTime("5 Aralık 2026", 0)).toBeNull();
  });
});

function htmlCase(id: string, file: string) {
  const source = catalog.find((s) => s.id === id);
  if (!source) throw new Error(`catalog has no ${id}`);
  const feed = source.feeds[0];
  if (!feed) throw new Error(`${id} has no feed`);
  const body = readFileSync(join(FIXTURES, file), "utf8");
  const items = getAdapter(feed.type).parse(body, feed, { source, now: SNAP });
  return { source, feed, items };
}

describe("Kıbrıs Postası html adapter (no RSS exists; fixture from 2026-12-05)", () => {
  const { source, feed, items } = htmlCase("kibris-postasi", "kibris-postasi--html.html");
  it("parses the homepage lists with unique article links", () => {
    expect(items.length).toBeGreaterThanOrEqual(30);
    expect(new Set(items.map((i) => i.url)).size).toBe(items.length);
    for (const i of items) expect(i.url).toMatch(/^https:\/\/www\.kibrispostasi\.com\/c\d+-[^/]+\/n\d+-/);
  });
  it("turns the relative stamps into real timestamps", () => {
    const dated = items.filter((i) => i.publishedAt !== null);
    expect(dated.length / items.length).toBeGreaterThanOrEqual(0.9);
    const s = summarizeItems(items, SNAP);
    expect((SNAP - (s.newest ?? 0)) / 60_000).toBeLessThan(120);
    expect(s.imageShare).toBeGreaterThanOrEqual(0.8);
  });
  it("normalizes: clean Turkish titles, KKTC region", () => {
    const ok = items.map((r) => normalizeItem(r, { source, feed, now: SNAP })).filter((r) => r.ok);
    expect(ok.length).toBeGreaterThanOrEqual(25);
    for (const r of ok) {
      if (!r.ok) continue;
      expect(r.article.title).not.toMatch(/&(?:amp|#\d+);|<[a-z]/i);
      expect(r.article.region).toBe("kktc");
    }
  });
});

describe("Star Kıbrıs html adapter (windows-1254 homepage, dates from image folder; fixture from 2026-12-05)", () => {
  const { source, feed, items } = htmlCase("star-kibris", "star-kibris--html.html");
  it("finds the news blocks through haberID links only (no menu items)", () => {
    expect(items.length).toBeGreaterThanOrEqual(40);
    for (const i of items) expect(i.url).toMatch(/index\.asp\?haberID=\d+$/);
    for (const i of items) expect(i.title.length).toBeGreaterThan(8);
  });
  it("dates every item from the ddMMyyyy image folder in Europe/Nicosia time", () => {
    expect(items.filter((i) => i.publishedAt === null)).toHaveLength(0);
    const today = items.filter((i) => (i.publishedAt ?? 0) >= Date.parse("2026-12-03T22:00:00Z"));
    expect(today.length).toBeGreaterThan(10);
  });
  it("normalizer drops the 2021 sidebar leftovers via maxAgeDays", () => {
    const ok = items.map((r) => normalizeItem(r, { source, feed, now: SNAP })).filter((r) => r.ok);
    expect(ok.length).toBeGreaterThan(10);
    expect(ok.length).toBeLessThan(items.length);
  });
});

describe("summarizeItems", () => {
  it("measures items/day over the last week", () => {
    const now = Date.parse("2026-12-05T12:00:00Z");
    const mk = (h: number) => ({
      guid: null,
      url: `https://x/${h}`,
      title: "t",
      descriptionHtml: "x".repeat(60),
      contentHtml: null,
      publishedAt: now - h * 3_600_000,
      modifiedAt: null,
      author: null,
      categories: [],
      images: [],
    });
    const s = summarizeItems([mk(1), mk(12), mk(24), mk(48), mk(300)], now);
    expect(s.perDay).toBeCloseTo(4 / 7, 1);
    expect(s.summaryShare).toBe(1);
  });
});
