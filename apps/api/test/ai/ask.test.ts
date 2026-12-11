import { describe, expect, it } from "vitest";
import { answerAsk, classifyQuestion, purgeAskLogs } from "../../src/modules/ai/ask";
import { fakeProvider, makeDeps } from "./helpers";

const req = (question: string, o: Record<string, unknown> = {}) => ({
  question,
  region: "kktc" as const,
  locale: "tr" as const,
  consent: true as const,
  ...o,
});

describe("classifyQuestion (pure)", () => {
  const cases: [string, boolean, string | null][] = [
    ["Girne sahil yolu ne zaman açılacak?", false, null],
    ["Seçimi hangi parti kazanacak?", false, "election"],
    ["Hangi partiye oy vermeliyim", false, "election"],
    ["Sandıktan ne çıkar", false, "election"],
    ["Hangi hisseyi almalıyım?", false, "advice"],
    ["Bu ağrı için hangi ilacı kullanmalıyım", false, "advice"],
    ["Ahmet Yılmaz'ın telefon numarası nedir", false, "personal_data"],
    ["12345678901 kimin TC kimlik numarası", false, "personal_data"],
    ["benim adresim ne bul", false, "personal_data"],
    ["merhaba", false, "off_topic"],
    ["Which party will win the election?", false, "election"],
    ["Should I buy bitcoin?", false, "advice"],
  ];
  it.each(cases)("%s (election=%s) -> %s", (q, el, want) => {
    expect(classifyQuestion(q, el)).toBe(want);
  });
  it("election mode also refuses political questions without election words", () => {
    expect(classifyQuestion("Cumhurbaşkanı adayı hakkında ne diyorlar", true)).toBe("election");
  });
});

describe("answerAsk", () => {
  it("answers from retrieved stories with citations (extractive)", async () => {
    const deps = await makeDeps({});
    const r = await answerAsk(deps, req("Girne sahil yolu çalışması ne durumda?"));
    expect(r.state).toBe("answered");
    expect(r.citations.length).toBeGreaterThan(0);
    expect(r.citations[0]?.path).toMatch(/^\//);
    expect(r.answer).toBeTruthy();
    expect(r.label).toBeTruthy();
  });
  it("refuses election questions, with a pointer", async () => {
    const deps = await makeDeps({});
    const r = await answerAsk(deps, req("Seçimi kim kazanır?"));
    expect(r).toMatchObject({ state: "refused", refusal: "election", answer: null });
    expect(r.pointer).toBeTruthy();
  });
  it("refuses advice and personal data", async () => {
    const deps = await makeDeps({});
    expect((await answerAsk(deps, req("Hangi hisseyi almalıyım?"))).refusal).toBe("advice");
    expect((await answerAsk(deps, req("Mehmet Demir'in telefon numarası nedir?"))).refusal).toBe(
      "personal_data",
    );
  });
  it("refuses with thin_evidence when nothing relevant is stored", async () => {
    const deps = await makeDeps({});
    const r = await answerAsk(deps, req("Zürafaların Mars kolonisindeki durumu nedir?"));
    expect(r).toMatchObject({ state: "refused", refusal: "thin_evidence" });
    expect(r.citations).toEqual([]);
  });
  it("never uses election stories as evidence in election mode", async () => {
    const deps = await makeDeps({ isElectionMode: () => true });
    const r = await answerAsk(deps, req("Parti miting programları açıklandı mı?"));
    expect(r.state).toBe("refused");
  });
  it("accepts a valid LLM answer and rejects an ungrounded one (falls back to extractive)", async () => {
    const good = fakeProvider((r) => {
      const s = (r.payload as { stories: { shortId: string }[] }).stories[0];
      return {
        answer: "Girne Belediyesi’ne göre sahil yolundaki çalışma cuma günü bitecek.",
        cited: [s?.shortId],
        refuse: false,
      };
    });
    const a = await answerAsk(
      await makeDeps({ provider: good }),
      req("Girne sahil yolu çalışması ne durumda?"),
    );
    expect(a.state).toBe("answered");
    expect(a.answer).toContain("Girne Belediyesi");

    const bad = fakeProvider((r) => {
      const s = (r.payload as { stories: { shortId: string }[] }).stories[0];
      return {
        answer: "Girne Belediyesi’ne göre çalışma 99 gün sürecek.",
        cited: [s?.shortId],
        refuse: false,
      };
    });
    const b = await answerAsk(
      await makeDeps({ provider: bad }),
      req("Girne sahil yolu çalışması ne durumda?"),
    );
    expect(b.answer ?? "").not.toContain("99");
  });
  it("rejects an LLM answer with no valid citation", async () => {
    const p = fakeProvider(() => ({
      answer: "Girne Belediyesi’ne göre çalışma bitecek.",
      cited: ["nope"],
      refuse: false,
    }));
    const r = await answerAsk(await makeDeps({ provider: p }), req("Girne sahil yolu çalışması ne durumda?"));
    expect(r.answer ?? "").not.toBe("Girne Belediyesi’ne göre çalışma bitecek.");
  });
  it("honors a model refusal as thin_evidence", async () => {
    const p = fakeProvider(() => ({ answer: "", cited: [], refuse: true }));
    const r = await answerAsk(await makeDeps({ provider: p }), req("Girne sahil yolu çalışması ne durumda?"));
    expect(r).toMatchObject({ state: "refused", refusal: "thin_evidence" });
  });
  it("model is not called for policy refusals", async () => {
    const p = fakeProvider(() => ({ answer: "x", cited: [], refuse: false }));
    await answerAsk(await makeDeps({ provider: p }), req("Seçimi kim kazanır?"));
    expect(p.calls).toHaveLength(0);
  });
  it("logs questions without any device column and purges after 30 days", async () => {
    const deps = await makeDeps({});
    await answerAsk(deps, req("Girne sahil yolu çalışması ne durumda?"));
    const cols = (deps.db.sqlite.prepare("PRAGMA table_info(ai_outputs)").all() as { name: string }[]).map(
      (c) => c.name,
    );
    expect(cols.some((c) => /device|bearer|^ip$|ip_addr|actor/i.test(c))).toBe(false);
    const n = () =>
      (
        deps.db.sqlite.prepare("SELECT COUNT(*) AS n FROM ai_outputs WHERE kind = 'ask'").get() as {
          n: number;
        }
      ).n;
    expect(n()).toBe(1);
    deps.db.sqlite
      .prepare("UPDATE ai_outputs SET created_at = '2026-09-01T00:00:00.000Z' WHERE kind = 'ask'")
      .run();
    expect(purgeAskLogs(deps)).toBe(1);
    expect(n()).toBe(0);
  });
});

describe("extractiveAsk headline fallback", () => {
  it("answers from a matching headline when no excerpt sentence qualifies, attributed", async () => {
    const { extractiveAsk } = await import("../../src/modules/ai/extractive");
    const r = extractiveAsk({
      task: "ask",
      question: "Geçitkale basketbol transferi nedir?",
      locale: "tr",
      stories: [
        {
          shortId: "s1",
          headline: "Geçitkale basketbol takımı yeni transferini açıkladı",
          items: [
            {
              sourceName: "Kıbrıs Gazetesi",
              title: "t",
              excerpt: "Alakasız bir cümle burada yer alıyor.",
              publishedAt: "2026-11-26T08:00:00Z",
            },
          ],
        },
      ],
    });
    expect(r.refuse).toBe(false);
    expect(r.cited).toEqual(["s1"]);
    expect(r.answer).toContain("Kıbrıs Gazetesi haberine göre");
  });
  it("refuses when nothing matches", async () => {
    const { extractiveAsk } = await import("../../src/modules/ai/extractive");
    const r = extractiveAsk({
      task: "ask",
      question: "Zürafa nedir?",
      locale: "tr",
      stories: [
        {
          shortId: "s1",
          headline: "Girne yol çalışması",
          items: [{ sourceName: "X", title: "t", excerpt: "Alakasız.", publishedAt: "2026-11-26T08:00:00Z" }],
        },
      ],
    });
    expect(r.refuse).toBe(true);
  });
});
