import { describe, expect, it } from "vitest";
import { emptyProfile, type ForYouCandidate, rankForYou, scoreForYou } from "../../src/modules/rank/foryou";

const NOW = Date.parse("2026-11-26T09:00:00Z");
const H = 3_600_000;
const cand = (id: string, category: string, x: Partial<ForYouCandidate> = {}): ForYouCandidate => ({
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
  ...x,
});

describe("For You: truthful reasons", () => {
  it("explains a followed category (interest chip) and never invents one", () => {
    const p = { ...emptyProfile(), followCategories: new Set(["spor"]) };
    expect(scoreForYou(cand("a", "spor"), p, NOW).reason).toEqual({ kind: "follow-category", ref: "spor" });
    expect(scoreForYou(cand("b", "ekonomi"), p, NOW).reason.kind).toBe("latest");
    expect(scoreForYou(cand("c", "ekonomi", { heat: 80 }), p, NOW).reason.kind).toBe("popular");
  });
  it("picks the strongest real contribution and uses reading habits only as a clear signal", () => {
    const p = {
      ...emptyProfile(),
      followTopics: new Set(["elektrik"]),
      followCategories: new Set(["yasam"]),
      categoryAffinity: { yasam: 0.9, gundem: 0.35 },
    };
    expect(scoreForYou(cand("a", "yasam", { topics: ["elektrik"] }), p, NOW).reason.kind).toBe(
      "follow-topic",
    );
    expect(scoreForYou(cand("b", "gundem"), p, NOW).reason.kind).toBe("latest"); // weak affinity is not a reason
    const habit = { ...emptyProfile(), categoryAffinity: { spor: 0.9 } };
    expect(scoreForYou(cand("c", "spor"), habit, NOW).reason).toEqual({ kind: "affinity", ref: "spor" });
  });
  it("follow boosts never resurrect a muted item", () => {
    const p = { ...emptyProfile(), followCategories: new Set(["spor"]), mutedTopics: new Set(["futbol"]) };
    const out = rankForYou([cand("a", "spor", { topics: ["futbol"] }), cand("b", "spor")], p, { now: NOW });
    expect(out.map((x) => x.id)).toEqual(["b"]);
  });
});

describe("For You: diversity", () => {
  it("reserves every 6th slot for a non-personal story when the user follows things", () => {
    const p = { ...emptyProfile(), followCategories: new Set(["spor"]) };
    const cands = [
      ...Array.from({ length: 12 }, (_, i) => cand(`s${i}`, "spor", { lastAt: NOW - H })),
      cand("x", "dunya", { heat: 30, lastAt: NOW - 12 * H }),
    ];
    const out = rankForYou(cands, p, { now: NOW, maxRun: 99 });
    expect(out.findIndex((r) => r.id === "x")).toBe(5);
  });
  it("does not explore for a cold profile and decays repeated topics", () => {
    const cold = rankForYou([cand("a", "gundem"), cand("b", "spor")], emptyProfile(), { now: NOW });
    expect(cold).toHaveLength(2);
    const p = { ...emptyProfile(), followTopics: new Set(["secim"]) };
    const cands = [
      ...Array.from({ length: 4 }, (_, i) => cand(`t${i}`, "siyaset", { topics: ["secim"], heat: 60 })),
      cand("u", "yasam", { topics: ["saglik"], heat: 60 }),
    ];
    const ids = rankForYou(cands, p, {
      now: NOW,
      exploreEvery: 0,
      maxRun: 99,
      categoryDecay: 1,
      sourceDecay: 1,
      topicDecay: 0.2,
    }).map((r) => r.id);
    expect(ids.indexOf("u")).toBeLessThan(4);
  });
});
