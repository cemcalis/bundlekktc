import { describe, expect, it } from "vitest";
import { buildDigest, getDigest, ttsClean } from "../../src/modules/ai/digest";
import { ensureStoryAi } from "../../src/modules/ai/pipeline";
import { recordReport, redactNote, revertAi } from "../../src/modules/ai/reports";
import { translateStoryText } from "../../src/modules/ai/translate";
import { fakeProvider, GIRNE, goodStory, makeDeps } from "./helpers";

describe("buildDigest", () => {
  it("builds a published digest in extractive mode with TTS script, WhatsApp text and story ids", async () => {
    const deps = await makeDeps({});
    const d = await buildDigest(deps, "2026-11-26", "evening", { force: true });
    expect(d.state).toBe("published");
    expect(d.items.length).toBeGreaterThan(0);
    expect(d.script).toMatch(/haber\./);
    expect(d.script).not.toMatch(/[*_#]|https?:/);
    expect(d.whatsappText).toMatch(/^\*/);
    expect(d.whatsappText).toMatch(/\/haber\//);
    for (const it of d.items) expect(it.storyShortId).toMatch(/^[a-z0-9]{8}$/);
  });
  it("never includes election stories in election mode or blocked stories", async () => {
    const deps = await makeDeps({ isElectionMode: () => true });
    const d = await buildDigest(deps, "2026-11-26", "evening", { force: true });
    const ids = d.items.map((i) => i.storyShortId);
    expect(ids).not.toContain("8imlrqi2");
  });
  it("is idempotent without force and retrievable", async () => {
    const deps = await makeDeps({});
    const a = await buildDigest(deps, "2026-11-26", "evening", { force: true });
    const b = await buildDigest(deps, "2026-11-26", "evening");
    expect(b.id).toBe(a.id);
    expect(getDigest(deps, "2026-11-26", "evening")?.id).toBe(a.id);
    expect(getDigest(deps, "2026-01-01", "morning")).toBeNull();
  });
  it("LLM digest lines pass per-line gates; an ungrounded line falls back to the story summary", async () => {
    const provider = fakeProvider((req) => {
      if (req.payload.task === "digest")
        return {
          lines: req.payload.stories.map((s) => ({
            shortId: s.shortId,
            line: `${s.sourceNames[0]}’ya göre toplam 777 kişi etkilendi.`,
          })),
        };
      return goodStory(req);
    });
    const deps = await makeDeps({ provider });
    const d = await buildDigest(deps, "2026-11-26", "evening", { force: true });
    expect(d.script).not.toContain("777");
  });
  it("an empty window yields a draft with no items", async () => {
    const d = await buildDigest(await makeDeps({}), "2030-01-01", "morning");
    expect(d.items).toEqual([]);
    expect(d.state).toBe("draft");
  });
  it("ttsClean strips markup and speaks percentages", () => {
    const t = ttsClean("**Faiz** %25 oldu, bkz https://x.example/a");
    expect(t).not.toMatch(/\*|https/);
    expect(t.toLowerCase()).toContain("yüzde");
  });
});

describe("reports and reverts", () => {
  const rep = (short: string) => ({
    targetKind: "ai_text" as const,
    targetShortId: short,
    aiKind: "summary" as const,
    reason: "wrong_fact" as const,
  });
  it("redacts contact details in notes", () => {
    const n = redactNote("bana ali@example.com veya 0533 123 45 67 yazın https://x.example/a");
    expect(n).not.toMatch(/@example|0533|https/);
  });
  it("3 distinct reports revert the AI text and add a public correction", async () => {
    const deps = await makeDeps({ provider: fakeProvider((r) => goodStory(r)) });
    const before = await ensureStoryAi(deps, GIRNE, { onDemand: true });
    expect(before.state).toBe("ok");
    expect(recordReport(deps, rep(GIRNE), "h1").reverted).toBe(false);
    expect(recordReport(deps, rep(GIRNE), "h1").reverted).toBe(false); // same reporter twice counts once
    expect(recordReport(deps, rep(GIRNE), "h2").reverted).toBe(false);
    expect(recordReport(deps, rep(GIRNE), "h3").reverted).toBe(true);
    const after = await ensureStoryAi(deps, GIRNE, { onDemand: true });
    expect(["blocked", "reported"]).toContain(after.reason);
    expect(after.summary).toBeNull();
    expect(after.headline.isAi).toBe(false);
    const c = deps.db.sqlite
      .prepare("SELECT COUNT(*) AS n FROM corrections WHERE subject_kind = 'story'")
      .get() as { n: number };
    expect(c.n).toBe(1);
    const blocked = deps.db.sqlite
      .prepare("SELECT ai_blocked FROM stories WHERE short_id = ?")
      .get(GIRNE) as { ai_blocked: number };
    expect(blocked.ai_blocked).toBe(1);
  });
  it("non-ai_text reports are stored without reverting", async () => {
    const deps = await makeDeps({});
    const r = recordReport(
      deps,
      { targetKind: "story", targetShortId: GIRNE, reason: "other", note: "x" },
      "h1",
    );
    expect(r.reverted).toBe(false);
    expect((deps.db.sqlite.prepare("SELECT COUNT(*) AS n FROM reports").get() as { n: number }).n).toBe(1);
  });
  it("revertAi on an unknown output is a no-op", async () => {
    const deps = await makeDeps({});
    expect(() => revertAi(deps, "missing", "r", "admin")).not.toThrow();
  });
});

describe("translateStoryText", () => {
  const setup = async (handler: (r: never) => unknown) => {
    const deps = await makeDeps({ provider: fakeProvider(handler as never) });
    deps.db.sqlite
      .prepare(
        "UPDATE articles SET lang = 'en', title = 'Central bank raises rates by 2 points', excerpt = 'The central bank said on Tuesday that rates rise by 2 points.' WHERE short_id = (SELECT short_id FROM articles LIMIT 1)",
      )
      .run();
    const sid = (
      deps.db.sqlite.prepare("SELECT short_id FROM articles WHERE lang = 'en' LIMIT 1").get() as {
        short_id: string;
      }
    ).short_id;
    return { deps, sid };
  };
  it("translates headline and excerpt, labeled, cached", async () => {
    const { deps, sid } = await setup(() => ({
      headline: "Merkez bankası faizi 2 puan artırdı",
      excerpt: "Merkez bankası salı günü faizlerin 2 puan arttığını açıkladı.",
    }));
    const a = await translateStoryText(deps, sid);
    expect(a.state).toBe("ok");
    expect(a.label).toBeTruthy();
    const b = await translateStoryText(deps, sid);
    expect(b.headline).toBe(a.headline);
    expect((deps.provider as ReturnType<typeof fakeProvider>).calls).toHaveLength(1);
  });
  it("refuses when numbers change", async () => {
    const { deps, sid } = await setup(() => ({
      headline: "Merkez bankası faizi 5 puan artırdı",
      excerpt: "Merkez bankası faizlerin 5 puan arttığını açıkladı.",
    }));
    expect((await translateStoryText(deps, sid)).state).toBe("refused");
  });
  it("is unavailable for Turkish articles and without a provider", async () => {
    const deps = await makeDeps({ provider: fakeProvider(() => ({})) });
    const sid = (
      deps.db.sqlite.prepare("SELECT short_id FROM articles LIMIT 1").get() as { short_id: string }
    ).short_id;
    expect((await translateStoryText(deps, sid)).reason).toBe("same_language");
    const { deps: d2, sid: s2 } = await setup(() => ({}));
    d2.provider = undefined;
    expect((await translateStoryText(d2, s2)).reason).toBe("no_provider");
  });
});
