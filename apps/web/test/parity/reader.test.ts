import type { StoryDetail } from "@ada/shared";
import { describe, expect, it } from "vitest";
import { DEFAULT_READER_PREFS, sanitizeReaderPrefs } from "@/features/reader/prefs";
import { toReaderData } from "@/features/reader/toReaderData";

describe("reader prefs", () => {
  it("falls back to defaults for junk and clamps ranges", () => {
    expect(sanitizeReaderPrefs(null)).toEqual(DEFAULT_READER_PREFS);
    expect(sanitizeReaderPrefs({ size: 99, face: "comic", width: "huge", leading: -1 })).toEqual(
      DEFAULT_READER_PREFS,
    );
    expect(sanitizeReaderPrefs({ size: 4, face: "sans", width: "wide", leading: 2 })).toEqual({
      size: 4,
      face: "sans",
      width: "wide",
      leading: 2,
    });
  });
});

describe("toReaderData", () => {
  const base = {
    shortId: "abc12345",
    path: "/haber/x-abc12345",
    headline: { text: "Tarafsız", original: "Orijinal", isAi: true },
    teaser: "Kaynak özeti.",
    updatedAt: "2026-11-28T10:00:00.000Z",
    summary: { state: "ok", text: "AI özeti burada.", label: "AI özeti", generatedAt: null, reason: null },
    keyPoints: [{ text: "Nokta", evidence: ["a"] }],
    synthesis: ["Bir iki üç dört."],
    synthesisLabel: { state: "ok", text: null, label: "AI sentezi", generatedAt: null, reason: null },
    sources: [
      {
        source: { id: "s", name: "Kaynak", shortName: "K" },
        article: {
          headline: { text: "n", original: "Yayıncı başlığı", isAi: false },
          excerpt: "TAM METİN ASLA",
          shortId: "z",
        },
        outbound: { domain: "kaynak.example", ctaUrl: "https://kaynak.example/x", rel: "noopener" },
      },
    ],
    electionNotice: null,
    correction: null,
  } as unknown as StoryDetail;

  it("carries our content and source links, never publisher excerpts", () => {
    const r = toReaderData(base);
    expect(r.summary).toEqual({ text: "AI özeti burada.", label: "AI özeti", ai: true });
    expect(r.sources[0]).toMatchObject({ headline: "Yayıncı başlığı", domain: "kaynak.example" });
    expect(JSON.stringify(r)).not.toContain("TAM METİN ASLA");
    expect(r.words).toBeGreaterThan(5);
  });

  it("falls back to the extractive teaser when AI is not ok", () => {
    const r = toReaderData({
      ...base,
      summary: { ...base.summary, state: "refused", text: null },
    } as StoryDetail);
    expect(r.summary).toMatchObject({ text: "Kaynak özeti.", ai: false });
  });
});
