import { describe, expect, it } from "vitest";
import {
  briefProgress,
  continueList,
  dailyBrief,
  forYouPicks,
  localDay,
} from "../src/features/feed/brief-math";
import { togglePick } from "../src/features/onboarding/picks";
import { chunkForSpeech } from "../src/features/settings/speech-chunks";

const s = (id: string) => ({ shortId: id });
const NOW = new Date("2026-12-01T10:00:00Z"); // 12:00 in Nicosia

describe("daily brief (gentle progress)", () => {
  it("takes the first N distinct stories, highlights first", () => {
    const brief = dailyBrief(
      [
        [s("a"), s("b")],
        [s("b"), s("c"), s("d")],
        [s("e"), s("f"), s("g")],
      ],
      5,
    );
    expect(brief.map((x) => x.shortId)).toEqual(["a", "b", "c", "d", "e"]);
  });
  it("counts only stories opened today (KKTC day) and names the next one", () => {
    const brief = [s("a"), s("b"), s("c"), s("d"), s("e")];
    const p = briefProgress(
      brief,
      [
        { shortId: "a", at: "2026-12-01T08:00:00Z" },
        { shortId: "b", at: "2026-11-30T08:00:00Z" }, // yesterday: does not count
        { shortId: "c", at: "2026-12-01T09:00:00Z" },
      ],
      NOW,
    );
    expect(p).toMatchObject({ total: 5, done: 2, remaining: 3, nextId: "b" });
    expect(p.ratio).toBeCloseTo(0.4);
  });
  it("is calm when finished: nothing left, nothing to open", () => {
    const brief = [s("a"), s("b")];
    const p = briefProgress(
      brief,
      [
        { shortId: "a", at: "2026-12-01T08:00:00Z" },
        { shortId: "b", at: "2026-12-01T08:30:00Z" },
      ],
      NOW,
    );
    expect(p).toMatchObject({ remaining: 0, nextId: null, ratio: 1 });
  });
  it("uses the Nicosia calendar day, not UTC (late evening still counts as today)", () => {
    expect(localDay("2026-12-01T22:30:00Z")).toBe("2026-12-02");
    expect(localDay("2026-12-01T21:30:00Z")).toBe("2026-12-01");
  });
  it("handles an empty brief", () => {
    expect(briefProgress([], [], NOW)).toMatchObject({ total: 0, remaining: 0, ratio: 0, nextId: null });
  });
});

describe("continue reading and for-you shelves", () => {
  it("keeps recent stories, newest first, one each, capped", () => {
    const h = [
      { shortId: "a", at: "2026-12-01T09:00:00Z", subject: "story" },
      { shortId: "a", at: "2026-12-01T07:00:00Z", subject: "story" },
      { shortId: "b", at: "2026-11-28T00:00:00Z", subject: "story" }, // too old
      { shortId: "c", at: "2026-12-01T08:00:00Z", subject: "article" }, // articles are not stories
      { shortId: "d", at: "2026-11-30T12:00:00Z", subject: "story" },
    ];
    expect(continueList(h, NOW).map((x) => x.shortId)).toEqual(["a", "d"]);
    expect(continueList(h, NOW, 72, 1)).toHaveLength(1);
  });
  it("for-you hides what is already visible", () => {
    expect(forYouPicks([s("a"), s("b"), s("c"), s("d")], [s("a"), s("c")], 3).map((x) => x.shortId)).toEqual([
      "b",
      "d",
    ]);
  });
});

describe("onboarding interests and read-aloud", () => {
  it("allows 5 picks at most and lets users unpick", () => {
    let l: string[] = [];
    for (const id of ["1", "2", "3", "4", "5", "6"]) l = togglePick(l, id);
    expect(l).toEqual(["1", "2", "3", "4", "5"]);
    expect(togglePick(l, "3")).toEqual(["1", "2", "4", "5"]);
  });
  it("splits text into sentence chunks the voice can start on quickly", () => {
    const chunks = chunkForSpeech("Birinci cümle. İkinci cümle burada! Üçüncü?  Dördüncü…", 40);
    expect(chunks).toEqual(["Birinci cümle.", "İkinci cümle burada!", "Üçüncü?", "Dördüncü…"]);
    expect(chunkForSpeech("x".repeat(500), 220).every((c) => c.length <= 220)).toBe(true);
    expect(chunkForSpeech("   ")).toEqual([]);
  });
});
