import { describe, expect, it } from "vitest";
import { ProviderError } from "../../src/modules/ai/anthropic";
import { ExtractiveProvider } from "../../src/modules/ai/extractive";
import { ensureArticleAi, ensureStoryAi } from "../../src/modules/ai/pipeline";
import { ELECTION, fakeProvider, GIRNE, goodStory, makeDeps, THIN } from "./helpers";

const rows = (deps: Awaited<ReturnType<typeof makeDeps>>, model: string) =>
  deps.db.sqlite.prepare("SELECT kind,status,refusal_reason FROM ai_outputs WHERE model = ?").all(model) as {
    kind: string;
    status: string;
    refusal_reason: string | null;
  }[];

describe("ensureStoryAi with a fake LLM", () => {
  it("ok path writes ai_outputs and returns an LLM text; second call is a cache hit", async () => {
    const provider = fakeProvider((r) => goodStory(r));
    const deps = await makeDeps({ provider });
    const a = await ensureStoryAi(deps, GIRNE, { onDemand: true });
    expect(a.state).toBe("ok");
    expect(a.summary).toContain("Girne Belediyesi");
    expect(a.keyPoints[0]?.evidence).toHaveLength(1);
    expect(a.provider).toBe("fake");
    expect(a.groundingScore).toBe(1);
    expect(rows(deps, "fake-fast").some((r) => r.kind === "summary" && r.status === "ok")).toBe(true);
    const b = await ensureStoryAi(deps, GIRNE, { onDemand: true });
    expect(b.summary).toBe(a.summary);
    expect(provider.calls).toHaveLength(1);
  });

  it("accepts the story id as well as the short id", async () => {
    const provider = fakeProvider((r) => goodStory(r));
    const deps = await makeDeps({ provider });
    const id = (
      deps.db.sqlite.prepare("SELECT id FROM stories WHERE short_id = ?").get(GIRNE) as { id: string }
    ).id;
    expect((await ensureStoryAi(deps, id, { onDemand: true })).state).toBe("ok");
  });

  it("grounding failure -> regenerated once with the missing facts named, then extractive", async () => {
    const provider = fakeProvider((r) =>
      goodStory(r, { summary: "Girne Belediyesi’ne göre çalışma 12 kilometre sürecek." }),
    );
    const deps = await makeDeps({ provider });
    const r = await ensureStoryAi(deps, GIRNE, { onDemand: true });
    expect(r.failedGates).toContain("grounding");
    expect(r.reason).toBe("gate");
    expect(r.provider).toBe("extractive");
    expect(r.summary).not.toContain("12 kilometre");
    expect(provider.calls).toHaveLength(2);
    expect((provider.calls[1]?.payload as { retryNote?: string } | undefined)?.retryNote).toMatch(
      /number:12/,
    );
  });

  it("neutrality failure -> extractive", async () => {
    const deps = await makeDeps({
      provider: fakeProvider((r) =>
        goodStory(r, { summary: "Girne Belediyesi’ne göre skandal çalışma cuma bitecek." }),
      ),
    });
    const r = await ensureStoryAi(deps, GIRNE, { onDemand: true });
    expect(r.failedGates).toContain("neutrality");
    expect(r.provider).toBe("extractive");
    expect(r.summary).not.toMatch(/skandal/);
  });

  it("attribution failure -> extractive", async () => {
    const deps = await makeDeps({
      provider: fakeProvider((r) =>
        goodStory(r, { summary: "Sahil yolunda çalışma cuma günü sona erecek." }),
      ),
    });
    const r = await ensureStoryAi(deps, GIRNE, { onDemand: true });
    expect(r.failedGates).toContain("attribution");
  });

  it("overlap failure is regenerated once and then succeeds", async () => {
    const copied =
      "Girne Belediyesi’ne göre sahil yolundaki asfalt çalışmasının cuma gününe kadar tamamlanacağını duyurdu.";
    const provider = fakeProvider((r, n) => (n === 1 ? goodStory(r, { summary: copied }) : goodStory(r)));
    const deps = await makeDeps({ provider });
    const r = await ensureStoryAi(deps, GIRNE, { onDemand: true });
    expect(r.state).toBe("ok");
    expect(provider.calls).toHaveLength(2);
    const retry = provider.calls[1]?.payload as { retryNote?: string } | undefined;
    expect(retry?.retryNote).toMatch(/overlap/);
  });

  it("persistent overlap -> extractive after exactly two attempts", async () => {
    const copied =
      "Girne Belediyesi’ne göre sahil yolundaki asfalt çalışmasının cuma gününe kadar tamamlanacağını duyurdu.";
    const provider = fakeProvider((r) => goodStory(r, { summary: copied }));
    const deps = await makeDeps({ provider });
    const r = await ensureStoryAi(deps, GIRNE, { onDemand: true });
    expect(r.failedGates).toContain("overlap");
    expect(provider.calls).toHaveLength(2);
  });

  it("size failure (no evidence on a key point) -> extractive", async () => {
    const deps = await makeDeps({
      provider: fakeProvider((r) => goodStory(r, { keyPoints: [{ text: "Bir nokta", evidence: [] }] })),
    });
    const r = await ensureStoryAi(deps, GIRNE, { onDemand: true });
    expect(r.failedGates).toContain("size");
  });

  it("thin evidence is refused before the model is called", async () => {
    const provider = fakeProvider((r) => goodStory(r));
    const deps = await makeDeps({ provider });
    const r = await ensureStoryAi(deps, THIN, { onDemand: true });
    expect(r.state).toBe("refused");
    expect(r.reason).toBe("thin");
    expect(provider.calls).toHaveLength(0);
  });

  it("election mode: extractive-only, model not called", async () => {
    const provider = fakeProvider((r) => goodStory(r));
    const deps = await makeDeps({ provider, isElectionMode: () => true });
    deps.db.sqlite.prepare("UPDATE stories SET ai_blocked = 0 WHERE short_id = ?").run(ELECTION);
    const r = await ensureStoryAi(deps, ELECTION, { onDemand: true });
    expect(r.reason).toBe("election");
    expect(r.why).toBeNull();
    expect(provider.calls).toHaveLength(0);
  });

  it("seeded sensitive stories are ai_blocked and never reach the model", async () => {
    const provider = fakeProvider((r) => goodStory(r));
    const deps = await makeDeps({ provider });
    const r = await ensureStoryAi(deps, ELECTION, { onDemand: true });
    expect(r.reason).toBe("blocked");
    expect(provider.calls).toHaveLength(0);
  });

  it("source policy: TDM-reserved sources never reach the model", async () => {
    const provider = fakeProvider((r) => goodStory(r));
    const deps = await makeDeps({ provider });
    deps.db.sqlite.exec(
      "UPDATE sources SET config = json_set(config, '$.license.tdmReservation', json('true'))",
    );
    const r = await ensureStoryAi(deps, GIRNE, { onDemand: true });
    expect(r.reason).toBe("source_policy");
    expect(provider.calls).toHaveLength(0);
  });

  it("budget exhausted -> extractive with reason budget, model not called", async () => {
    const provider = fakeProvider((r) => goodStory(r));
    const deps = await makeDeps({ provider, env: { ADA_AI_DAILY_BUDGET_USD: 0 } });
    const r = await ensureStoryAi(deps, GIRNE, { onDemand: true });
    expect(provider.calls).toHaveLength(0);
    expect(r.reason).toBe("budget");
    expect(r.state).not.toBe("refused");
  });

  it("usage is recorded in ai_usage_daily", async () => {
    const deps = await makeDeps({ provider: fakeProvider((r) => goodStory(r)) });
    await ensureStoryAi(deps, GIRNE, { onDemand: true });
    const u = deps.db.sqlite.prepare("SELECT SUM(cost_usd) AS c FROM ai_usage_daily").get() as { c: number };
    expect(u.c).toBeGreaterThan(0);
  });

  it("provider error -> extractive fallback", async () => {
    const deps = await makeDeps({
      provider: fakeProvider(() => {
        throw new Error("network down");
      }),
    });
    const r = await ensureStoryAi(deps, GIRNE, { onDemand: true });
    expect(r.reason).toBe("error");
    expect(r.state).not.toBe("refused");
  });

  it("deterministic provider refusal/invalid output -> extractive, remembered", async () => {
    const provider = fakeProvider(() => {
      throw new ProviderError("bad json", "invalid");
    });
    const deps = await makeDeps({ provider });
    await ensureStoryAi(deps, GIRNE, { onDemand: true });
    await ensureStoryAi(deps, GIRNE, { onDemand: true });
    expect(provider.calls).toHaveLength(1);
  });

  it("reported (flagged) stories are never regenerated", async () => {
    const provider = fakeProvider((r) => goodStory(r));
    const deps = await makeDeps({ provider });
    const a = await ensureStoryAi(deps, GIRNE, { onDemand: true });
    deps.db.sqlite
      .prepare("UPDATE ai_outputs SET review_state = 'flagged', status = 'reverted' WHERE id = ?")
      .run(a.outputIds[0]);
    const b = await ensureStoryAi(deps, GIRNE, { onDemand: true });
    expect(b.state).toBe("reverted");
    expect(b.summary).toBeNull();
    expect(provider.calls).toHaveLength(1);
  });
});

describe("no-key extractive mode", () => {
  it("produces a grounded, attributed summary and keeps the original headline", async () => {
    const deps = await makeDeps({});
    const r = await ensureStoryAi(deps, GIRNE, { onDemand: true });
    expect(r.provider).toBe("extractive");
    expect(r.summary).toBeTruthy();
    expect(r.headline.isAi).toBe(false);
    expect(r.keyPoints.every((k) => k.evidence.length >= 1)).toBe(true);
  });
  it("is cached", async () => {
    const deps = await makeDeps({});
    const a = await ensureStoryAi(deps, GIRNE, { onDemand: true });
    const n = (deps.db.sqlite.prepare("SELECT COUNT(*) AS n FROM ai_outputs").get() as { n: number }).n;
    const b = await ensureStoryAi(deps, GIRNE, { onDemand: true });
    expect(b.summary).toBe(a.summary);
    expect((deps.db.sqlite.prepare("SELECT COUNT(*) AS n FROM ai_outputs").get() as { n: number }).n).toBe(n);
  });
  it("thin stories are refused here too", async () => {
    const r = await ensureStoryAi(await makeDeps({}), THIN, { onDemand: true });
    expect(r.state).toBe("refused");
  });
  it("explicit ExtractiveProvider injection works", async () => {
    const r = await ensureStoryAi(await makeDeps({ provider: new ExtractiveProvider() }), GIRNE, {
      onDemand: true,
    });
    expect(r.provider).toBe("extractive");
  });
});

describe("ensureArticleAi", () => {
  it("returns a state for a seeded article without throwing", async () => {
    const deps = await makeDeps({
      provider: fakeProvider((req) =>
        req.payload.task === "article"
          ? { summary: "Test Gazete’ye göre Lefkoşa’da elektrik kesintisi olacak." }
          : goodStory(req),
      ),
    });
    const id = (deps.db.sqlite.prepare("SELECT id FROM articles LIMIT 1").get() as { id: string }).id;
    const r = await ensureArticleAi(deps, id);
    expect(["ok", "extractive", "refused"]).toContain(r.state);
  });
});
