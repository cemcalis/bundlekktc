import { describe, expect, it } from "vitest";
import { loadConfig } from "../../src/config";
import { dominantGroup, type FocusItem, makeFocus } from "../../src/modules/ai/coherence";
import type { GateItem } from "../../src/modules/ai/gates";
import { generateWithGates } from "../../src/modules/ai/generate";
import type { AiDeps, LlmRequest, LlmResult } from "../../src/modules/ai/types";
import { FakeEmbedder } from "../../src/modules/dedupe/embed";

const unit = (x: number[]): Float32Array => {
  const n = Math.hypot(...x) || 1;
  return Float32Array.from(x.map((v) => v / n));
};

describe("dominantGroup (pure)", () => {
  it("keeps everything when all items belong together", () => {
    const v = [unit([1, 0.1, 0]), unit([1, 0, 0.1]), unit([0.9, 0.1, 0.1])];
    expect(dominantGroup(v, ["a", "b", "c"], 0)).toBeNull();
  });
  it("drops the unrelated outlier (3 related + 1 other event)", () => {
    const v = [unit([1, 0.1, 0]), unit([1, 0, 0.1]), unit([0.9, 0.1, 0.1]), unit([0, 0, 1])];
    expect(dominantGroup(v, ["a", "b", "c", "d"], 0)).toEqual([0, 1, 2]);
  });
  it("prefers the group with more distinct sources even when another group is as large", () => {
    const v = [unit([1, 0, 0]), unit([1, 0.05, 0]), unit([0, 1, 0]), unit([0, 1, 0.05])];
    // group {0,1} comes from one outlet twice, group {2,3} from two outlets
    expect(dominantGroup(v, ["a", "a", "b", "c"], 0)).toEqual([2, 3]);
  });
  it("ties are decided by the lead article's group", () => {
    const v = [unit([1, 0, 0]), unit([1, 0.05, 0]), unit([0, 1, 0]), unit([0, 1, 0.05])];
    expect(dominantGroup(v, ["a", "b", "c", "d"], 2)).toEqual([2, 3]);
    expect(dominantGroup(v, ["a", "b", "c", "d"], 0)).toEqual([0, 1]);
  });
  it("a single item has nothing to split", () => {
    expect(dominantGroup([unit([1, 0])], ["a"], 0)).toBeNull();
  });
});

const fi = (shortId: string, sourceId: string, title: string, excerpt: string): FocusItem => ({
  shortId,
  sourceId,
  title,
  excerpt,
});

describe("makeFocus", () => {
  const deps = (env: Record<string, unknown> = {}): AiDeps =>
    ({ config: { ...loadConfig(), NODE_ENV: "test", ...env } }) as unknown as AiDeps;
  const items = [
    fi(
      "a1",
      "s1",
      "Erhürman Guterres Hristodulidis üçlü görüşme",
      "Guterres Erhürman Hristodulidis görüşme New York tarihi",
    ),
    fi(
      "a2",
      "s2",
      "Guterres Erhürman Hristodulidis görüşmesi",
      "Erhürman Guterres Hristodulidis New York görüşme",
    ),
    fi(
      "a3",
      "s3",
      "Erhürman Hristodulidis Guterres üçlü görüşme",
      "Guterres Erhürman Hristodulidis üçlü görüşme tarihi",
    ),
    fi("a4", "s4", "Narenciye üreticileri birliği genel kurul", "Narenciye birliği başkanı yeniden seçildi"),
  ];
  it("is off under NODE_ENV=test unless an embedder is injected (tests never touch the network)", () => {
    expect(makeFocus(deps())).toBeUndefined();
    expect(makeFocus(deps({ ADA_LLM_COHERENCE: false }), new FakeEmbedder())).toBeUndefined();
  });
  it("splits a mixed cluster with an injected embedder", async () => {
    const f = makeFocus(deps(), new FakeEmbedder());
    expect(f).toBeDefined();
    expect(await f?.(items, "a1")).toEqual([0, 1, 2]);
  });
  it("fails open when the embedder throws (and does not retry for a minute)", async () => {
    let calls = 0;
    const f = makeFocus(deps(), {
      model: "x",
      embed: async () => {
        calls++;
        throw new Error("down");
      },
    });
    expect(await f?.(items, "a1")).toBeNull();
    expect(await f?.(items, "a1")).toBeNull();
    expect(calls).toBe(1);
  });
});

describe("generateWithGates with topic focus", () => {
  const gi = (
    shortId: string,
    sourceId: string,
    sourceName: string,
    title: string,
    excerpt: string,
  ): GateItem => ({
    articleId: shortId,
    shortId,
    sourceId,
    sourceName,
    title,
    excerpt,
    publishedAt: "2026-12-01T08:00:00Z",
    aiAllowed: true,
    excerptAllowed: true,
    sensitiveClass: null,
    electionPolitical: false,
  });
  it("sends only the dominant group to the model and records how many items were left out", async () => {
    const seen: string[][] = [];
    const call = async (r: LlmRequest): Promise<LlmResult> => {
      const p = r.payload as { items: { shortId: string }[] };
      seen.push(p.items.map((i) => i.shortId));
      return {
        data: {
          headline: null,
          summary: "Kıbrıs Postası'na göre Lefkoşa Belediyesi çarşamba günü su kesintisi yapacak.",
          why: null,
          keyPoints: [{ text: "Çarşamba günü su kesilecek", evidence: [p.items[0]?.shortId ?? ""] }],
          synthesis: null,
          tags: null,
        },
        usage: { tokensIn: 1, tokensOut: 1, cacheReadTokens: 0, cacheWriteTokens: 0 },
        costUsd: 0,
        model: "fake",
        latencyMs: 1,
      };
    };
    const g = await generateWithGates({
      call,
      kind: "story",
      items: [
        gi(
          "k1",
          "s1",
          "Kıbrıs Postası",
          "Lefkoşa'da su kesintisi",
          "Lefkoşa Belediyesi çarşamba günü su kesintisi yapacak.",
        ),
        gi("k2", "s2", "Yenidüzen", "Su kesintisi", "Belediye çarşamba su kesintisi yapacak."),
        gi("k3", "s3", "Halkın Sesi", "Caz festivali", "Rialto'da caz festivali başlıyor."),
      ],
      originalTitle: "Lefkoşa'da su kesintisi",
      leadShortId: "k1",
      sensitive: false,
      terms: [],
      priority: "normal",
      why: false,
      focus: async () => [0, 1],
    });
    expect(seen[0]).toEqual(["k1", "k2"]);
    expect(g.info.focusDropped).toBe(1);
    expect(g.kind).toBe("ok");
  });
});
