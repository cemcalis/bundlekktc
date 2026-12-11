import type { StoryDetail } from "@ada/shared";
import { describe, expect, it } from "vitest";
import { pEntries } from "../src/features/catalog/strings-data";
import { clampWords, resolveSwipe, stepIndex, wordCount } from "../src/features/kisa/summary";
import { formatBytes, pickPackageStories, planTrim, utf8Bytes } from "../src/features/offline/logic";
import { pickSummary, readingMinutes, toReaderData } from "../src/features/reader/content";
import { DEFAULT_READER_PREFS, READER_SIZES, sanitizeReaderPrefs } from "../src/features/reader/prefs-core";

describe("parity strings", () => {
  it("has tr and en for every key with matching placeholders", () => {
    for (const [k, [tr, en]] of Object.entries(pEntries)) {
      expect(tr.length, k).toBeGreaterThan(0);
      expect(en.length, k).toBeGreaterThan(0);
      const ph = (s: string) => [...s.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]).sort();
      expect(ph(tr), k).toEqual(ph(en));
    }
  });
  it("uses the p. namespace only", () => {
    expect(Object.keys(pEntries).every((k) => k.startsWith("p."))).toBe(true);
  });
});

describe("kisa", () => {
  it("clamps summaries to 60 words preferring a sentence end", () => {
    const sentence = `${"kelime ".repeat(40).trim()}. ${"daha ".repeat(40).trim()}.`;
    const out = clampWords(sentence);
    expect(wordCount(out)).toBeLessThanOrEqual(60);
    expect(out.endsWith(".")).toBe(true);
    expect(clampWords("kısa metin")).toBe("kısa metin");
  });
  it("adds an ellipsis when no sentence boundary fits", () => {
    const out = clampWords("a ".repeat(100).trim());
    expect(out.endsWith("…")).toBe(true);
    expect(wordCount(out)).toBe(60);
  });
  it("steps within bounds", () => {
    expect(stepIndex(0, -1, 5)).toBe(0);
    expect(stepIndex(4, 1, 5)).toBe(4);
    expect(stepIndex(2, 1, 5)).toBe(3);
  });
  it("resolves swipes by distance or velocity", () => {
    expect(resolveSwipe(-200, 0, 800)).toBe(1);
    expect(resolveSwipe(200, 0, 800)).toBe(-1);
    expect(resolveSwipe(-20, 0, 800)).toBe(0);
    expect(resolveSwipe(-20, -1500, 800)).toBe(1);
    expect(resolveSwipe(-120, 900, 800)).toBe(-1);
  });
});

describe("offline logic", () => {
  const items = [
    { shortId: "a", bytes: 400, savedAt: "2026-11-01T00:00:00Z" },
    { shortId: "b", bytes: 400, savedAt: "2026-11-03T00:00:00Z" },
    { shortId: "c", bytes: 400, savedAt: "2026-11-02T00:00:00Z" },
  ];
  it("trims oldest first until the limit fits", () => {
    expect(planTrim(items, 2000)).toEqual([]);
    expect(planTrim(items, 800)).toEqual(["a"]);
    expect(planTrim(items, 400)).toEqual(["a", "c"]);
    expect(planTrim(items, 0)).toEqual(["a", "c", "b"]);
  });
  it("counts utf-8 bytes", () => {
    expect(utf8Bytes("abc")).toBe(3);
    expect(utf8Bytes("ğüş")).toBe(6);
    expect(utf8Bytes("😀")).toBe(4);
  });
  it("formats bytes", () => {
    expect(formatBytes(512, "en")).toBe("512 B");
    expect(formatBytes(2048, "en")).toBe("2 KB");
    expect(formatBytes(5 * 1024 * 1024, "en")).toBe("5 MB");
  });
  it("picks package stories by any facet, newest first, de-duplicated", () => {
    const s = (
      shortId: string,
      updatedAt: string,
      o: Partial<{ src: string; cat: string; topic: string; d: string }> = {},
    ) => ({
      shortId,
      updatedAt,
      sources: [{ id: o.src ?? "x" }],
      category: o.cat ?? "gundem",
      topics: o.topic ? [{ slug: o.topic }] : [],
      districts: o.d ? [o.d] : [],
    });
    const pool = [
      s("1", "2026-11-01", { src: "kibris-postasi" }),
      s("2", "2026-11-03", { topic: "ekonomi" }),
      s("3", "2026-11-02", { cat: "spor" }),
      s("2", "2026-11-03", { topic: "ekonomi" }),
      s("4", "2026-11-04", { d: "girne" }),
    ];
    const out = pickPackageStories(
      pool,
      { sourceIds: ["kibris-postasi"], topicSlugs: ["ekonomi"], districtIds: [], categories: [] },
      10,
    );
    expect(out.map((x) => x.shortId)).toEqual(["2", "1"]);
    const out2 = pickPackageStories(
      pool,
      { sourceIds: [], topicSlugs: [], districtIds: ["girne"], categories: ["spor"] },
      1,
    );
    expect(out2.map((x) => x.shortId)).toEqual(["4"]);
  });
});

describe("reader", () => {
  const base = {
    shortId: "abc123",
    slug: "haber",
    headline: { text: "Tarafsız", original: "Şok!", isAi: true, label: "AI" },
    updatedAt: "2026-11-28T10:00:00Z",
    teaser: "Kısa özet.",
    summary: {
      state: "ok",
      text: "Yapay zekâ özeti burada.",
      label: "AI özeti",
      generatedAt: null,
      reason: null,
    },
    keyPoints: [{ text: "Birinci nokta", evidence: ["x"] }],
    synthesis: ["Birinci paragraf metni.", "İkinci paragraf."],
    synthesisLabel: { state: "ok", text: null, label: "Derleme", generatedAt: null, reason: null },
    sources: [
      {
        source: { id: "s1", name: "Kaynak", shortName: "K", logoUrl: null },
        article: { headline: { original: "Orijinal başlık" } },
        outbound: {
          domain: "kaynak.example",
          ctaUrl: "https://kaynak.example/x?utm=1",
          rel: "noopener",
          url: "https://kaynak.example/x",
        },
      },
    ],
    electionNotice: null,
    correction: null,
  } as unknown as StoryDetail;
  it("prefers the AI summary and falls back to the extractive teaser", () => {
    expect(pickSummary(base)).toMatchObject({ ai: true, text: "Yapay zekâ özeti burada." });
    const thin = {
      ...base,
      summary: { ...base.summary, state: "thin", text: null },
    } as unknown as StoryDetail;
    expect(pickSummary(thin)).toMatchObject({ ai: false, text: "Kısa özet." });
  });
  it("builds reader data from our own content only", () => {
    const d = toReaderData(base);
    expect(d.sources[0]).toMatchObject({ domain: "kaynak.example", headline: "Orijinal başlık" });
    expect(d.synthesisLabel).toBe("Derleme");
    expect(d.words).toBeGreaterThan(8);
    expect(readingMinutes(d.words)).toBe(1);
    expect(readingMinutes(1000)).toBe(5);
  });
  it("sanitises stored typography prefs", () => {
    expect(sanitizeReaderPrefs(null)).toEqual(DEFAULT_READER_PREFS);
    expect(sanitizeReaderPrefs({ size: 99, face: "comic", leading: -1, paper: "sepia" })).toEqual({
      ...DEFAULT_READER_PREFS,
      paper: "sepia",
    });
    expect(READER_SIZES[sanitizeReaderPrefs({ size: 4 }).size]).toBe(25);
  });
});
