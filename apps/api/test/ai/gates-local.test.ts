import { describe, expect, it } from "vitest";
import type { GateItem } from "../../src/modules/ai/gates";
import {
  buildCorpus,
  causeProblems,
  languageProblems,
  neutralityViolations,
  numberWordProblems,
  quoteProblems,
  repetitionProblems,
  runOutputGates,
  sanitizeTags,
} from "../../src/modules/ai/gates";
import { generateWithGates, materialWords } from "../../src/modules/ai/generate";
import { tidyModelText } from "../../src/modules/ai/local";
import { pickPromptItems } from "../../src/modules/ai/prompts-local";
import type { LlmRequest, LlmResult, StoryGen } from "../../src/modules/ai/types";

const SRC =
  "Lefkoşa Belediyesi ana boruda bakım nedeniyle çarşamba günü 09.00 ile 15.00 arasında 3 mahallede su verilemeyeceğini duyurdu. Belediye Başkanı Ahmet Yılmaz çalışmanın 'bir gün' süreceğini söyledi.";
const gi = (over: Partial<GateItem> = {}): GateItem => ({
  articleId: "a1",
  shortId: "k7m2p9qa",
  sourceId: "s1",
  sourceName: "Kıbrıs Postası",
  title: "Lefkoşa'da su kesintisi",
  excerpt: SRC,
  publishedAt: "2026-12-01T08:00:00Z",
  aiAllowed: true,
  excerptAllowed: true,
  sensitiveClass: null,
  electionPolitical: false,
  ...over,
});

describe("language gate", () => {
  it("accepts Turkish", () => {
    expect(
      languageProblems(["Lefkoşa Belediyesi'nin duyurusuna göre çarşamba günü su verilemeyecek."], SRC),
    ).toEqual([]);
  });
  it("rejects CJK / Cyrillic leaks (multilingual model slip)", () => {
    expect(languageProblems(["Belediye 宣布 çarşamba su kesintisi yapılacağını bildirdi."], SRC)).toContain(
      "foreign-script",
    );
    expect(languageProblems(["Belediye объявил kesinti."], SRC)).toContain("foreign-script");
  });
  it("tolerates a foreign-script name that is in the source", () => {
    expect(languageProblems(["Kaynak 王 adlı kişiyi andı."], "王 geldi")).toEqual([]);
  });
  it("rejects English prose where Turkish is required", () => {
    const en =
      "The municipality said that the water will be cut on Wednesday for the repair of the main pipe in three districts";
    expect(languageProblems([en], SRC)).toContain("english-prose");
  });
  it("rejects serialization artifacts", () => {
    expect(languageProblems(["Belediye null olarak duyurdu"], SRC)).toContain("artifact");
    expect(languageProblems(["<think>düşünce</think> Belediye duyurdu"], SRC)).toContain("artifact");
  });
});

describe("repetition gate", () => {
  const base = { keyPoints: [], headline: null };
  it("accepts normal text", () => {
    expect(
      repetitionProblems({
        ...base,
        summary: "Belediye su kesintisi duyurdu. Çarşamba günü üç mahalle etkilenecek.",
      }),
    ).toEqual([]);
  });
  it("flags a repeated sentence and a looping n-gram", () => {
    expect(
      repetitionProblems({
        ...base,
        summary: "Belediye bakım yapacağını duyurdu. Belediye bakım yapacağını duyurdu.",
      }).join(),
    ).toContain("duplicate-sentence");
    const loop = "su kesintisi olacak su kesintisi olacak su kesintisi olacak su kesintisi olacak";
    expect(repetitionProblems({ ...base, summary: loop }).join()).toContain("ngram");
  });
  it("a fact that recurs across summary, key point and synthesis is not degeneration", () => {
    const o = {
      headline: null,
      summary: "Guterres 10 Aralık'ta New York'ta liderlerle görüşecek.",
      keyPoints: [{ text: "Görüşme 10 Aralık'ta New York'ta yapılacak", evidence: ["x"] }],
      synthesis: "BM, 10 Aralık'ta New York'ta üçlü görüşme düzenleyecek.",
    };
    expect(repetitionProblems(o)).toEqual([]);
  });
  it("flags duplicate key points", () => {
    const kp = { text: "Üç mahalle etkilenecek", evidence: ["x"] };
    expect(
      repetitionProblems({ ...base, summary: "Kısa bir özet cümlesi burada.", keyPoints: [kp, kp] }).join(),
    ).toContain("duplicate-keypoint");
  });
});

describe("cause / number-word / quote grounding", () => {
  it("cause words must exist in the source", () => {
    expect(causeProblems(["Su kesintisi trafik yüzünden uzadı."], SRC)).toEqual(["yuzunden"]);
    expect(causeProblems(["Su, bakım nedeniyle kesilecek."], SRC)).toEqual([]); // 'nedeniyle' is in the source
    expect(causeProblems(["Çünkü boru eskiydi."], SRC)).toEqual(["cunku"]);
  });
  it("written-out numbers need a matching figure or word in the source", () => {
    expect(numberWordProblems(["Üç mahalle etkilenecek."], SRC)).toEqual([]); // 3 in source
    expect(numberWordProblems(["Beş mahalle etkilenecek."], SRC)).toEqual(["bes"]);
    expect(numberWordProblems(["İki saat sürecek."], "09.00 ile 15.00")).toEqual(["iki"]);
  });
  it("quotes: short and present in the source only", () => {
    expect(quoteProblems(['Başkan çalışmanın "bir gün" süreceğini söyledi.'], SRC)).toEqual([]);
    expect(quoteProblems(['Başkan "çok büyük bir sorun yok" dedi.'], SRC).join()).toContain("quote-invented");
    const long = '"ana boruda bakım nedeniyle çarşamba günü 09.00 ile 15.00 arasında su verilemeyecek"';
    expect(quoteProblems([long], SRC).join()).toContain("quote-too-long");
  });
  it("neutrality lexicon covers filler phrases", () => {
    expect(neutralityViolations(["Konu kamuoyunda ilgiyle izleniyor."], [])).toContain("kamuoyunda");
    expect(neutralityViolations(["Bu önemli bir adım."], [])).toContain("onemli bir adim");
  });
});

describe("tags sanitizer", () => {
  const corpus = buildCorpus([
    { title: "Lefkoşa Belediyesi su kesintisi", excerpt: SRC, sourceName: "Kıbrıs Postası" },
  ]);
  it("keeps taxonomy-valid values and entities from the source; drops the rest", () => {
    const { tags, dropped } = sanitizeTags(
      {
        category: "yasam",
        topics: ["belediye", "uzay", "belediye"],
        entities: ["Lefkoşa Belediyesi", "Ahmet Yılmaz", "Mehmet Demir"],
      },
      corpus,
    );
    expect(tags).toEqual({
      category: "yasam",
      topics: ["belediye"],
      entities: ["Lefkoşa Belediyesi", "Ahmet Yılmaz"],
    });
    expect(dropped).toEqual(expect.arrayContaining(["topic:uzay", "entity:Mehmet Demir"]));
  });
  it("a taxonomy topic without any matching hint in the sources is dropped (model guessed it from the list)", () => {
    const { tags, dropped } = sanitizeTags(
      { category: "yasam", topics: ["ulasim", "belediye"], entities: [] },
      corpus,
    );
    expect(tags?.topics).toEqual(["belediye"]);
    expect(dropped).toContain("topic:ulasim");
  });
  it("invalid category becomes null; null stays null", () => {
    expect(
      sanitizeTags({ category: "ekonomik", topics: [], entities: [] }, corpus).tags?.category,
    ).toBeNull();
    expect(sanitizeTags(null, corpus).tags).toBeNull();
  });
});

describe("hygiene of small-model prose", () => {
  it("truncated / ellipsis text is a language-gate failure (a copied teaser must not be published)", () => {
    expect(languageProblems(["Toplam işlem hacmi... (Kıbrıs Genç TV)"], "")).toContain("truncated");
    expect(languageProblems(["Endeks yüzde 0,32 geriledi."], "")).not.toContain("truncated");
  });
  it("tidyModelText cuts at the last full sentence before an ellipsis and strips outlet markers", () => {
    const t = tidyModelText("Endeks 11.104 puana geriledi. Toplam işlem hacmi... (Kıbrıs Genç TV)", [
      "Kıbrıs Genç TV",
    ]);
    expect(t).toBe("Endeks 11.104 puana geriledi.");
    expect(
      tidyModelText("Anlaşma imzalandı. (Yenidüzen, Gündem Kıbrıs) [kaynak: Yenidüzen]", [
        "Yenidüzen",
        "Gündem Kıbrıs",
      ]),
    ).toBe("Anlaşma imzalandı.");
    // a parenthesis that is NOT an outlet list stays
    expect(tidyModelText("Birlik (KTNÜB) toplandı.", ["Yenidüzen"])).toBe("Birlik (KTNÜB) toplandı.");
    // nothing to cut before the ellipsis: kept as is (the gate rejects it)
    expect(tidyModelText("Toplam işlem...", [])).toBe("Toplam işlem...");
  });
  it("topic needs evidence: a title hint or two sources; outlets are not entities", () => {
    const items = [
      { title: "Servet 158 milyar dolar", excerpt: "Yatırımcı öldü.", sourceName: "DW Türkçe" },
      { title: "Yatırımcı vefat etti", excerpt: "Omaha'nın Kahini.", sourceName: "TRT Haber" },
    ];
    const c = buildCorpus(items);
    const r = sanitizeTags({ category: "ekonomi", topics: ["doviz"], entities: ["TRT Haber", "Omaha"] }, c);
    // "dolar" is in one title ("dolar" folded) -> the title hint holds; the outlet entity is dropped
    expect(r.tags?.topics).toEqual(["doviz"]);
    expect(r.tags?.entities).toEqual(["Omaha"]);
    expect(r.dropped).toContain("entity:TRT Haber");
    const c2 = buildCorpus([
      { title: "Yatırımcı vefat etti", excerpt: "158 milyar dolarlık servet.", sourceName: "DW Türkçe" },
      { title: "Yatırımcı öldü", excerpt: "Omaha'nın Kahini.", sourceName: "TRT Haber" },
    ]);
    expect(sanitizeTags({ category: "ekonomi", topics: ["doviz"], entities: [] }, c2).tags?.topics).toEqual(
      [],
    );
  });
});

describe("runOutputGates with the hardening", () => {
  const ctx = (items = [gi()]) => ({
    items,
    originalTitle: "Lefkoşa'da su kesintisi",
    contestedTerms: [],
    mode: "llm" as const,
  });
  const out = (summary: string) => ({
    summary,
    keyPoints: [{ text: "Üç mahallede su kesilecek", evidence: ["k7m2p9qa"] }],
  });
  it("passes a faithful Turkish summary", () => {
    expect(
      runOutputGates(
        out("Lefkoşa Belediyesi'nin duyurusuna göre çarşamba günü üç mahallede su verilemeyecek."),
        ctx(),
      ).ok,
    ).toBe(true);
  });
  it("fails on invented number words, causes and language, and marks them retryable", () => {
    const r = runOutputGates(
      out("Kıbrıs Postası'na göre beş mahallede su verilemeyecek çünkü boru patladı."),
      ctx(),
    );
    expect(r.failed).toContain("grounding");
    expect(r.retryable).toBe(true);
    expect(r.details.join()).toMatch(/numword:bes/);
    expect(r.details.join()).toMatch(/cause:cunku/);
    expect(runOutputGates(out("Kıbrıs Postası'na göre 水 kesintisi olacak."), ctx()).failed).toContain(
      "language",
    );
  });
  it("neutrality failures are NOT retried", () => {
    const r = runOutputGates(out("Kıbrıs Postası'na göre skandal bir kesinti olacak."), ctx());
    expect(r.failed).toEqual(["neutrality"]);
    expect(r.retryable).toBe(false);
  });
});

describe("generateWithGates (shared by pipeline, worker and bench)", () => {
  const items = [gi()];
  const good: StoryGen = {
    headline: null,
    summary: "Lefkoşa Belediyesi'nin duyurusuna göre çarşamba günü üç mahallede su verilemeyecek.",
    why: null,
    keyPoints: [{ text: "Kesinti 09.00-15.00 arasında", evidence: ["k7m2p9qa"] }],
    synthesis: null,
    tags: { category: "yasam", topics: ["belediye", "uzay"], entities: ["Lefkoşa Belediyesi", "Zeki Müren"] },
  };
  const res = (data: unknown, verify?: LlmResult["meta"]): LlmResult => ({
    data,
    usage: { tokensIn: 1, tokensOut: 1, cacheReadTokens: 0, cacheWriteTokens: 0 },
    costUsd: 0,
    model: "fake",
    latencyMs: 5,
    ...(verify ? { meta: verify } : {}),
  });
  const args = (call: (r: LlmRequest) => Promise<LlmResult>) => ({
    call,
    kind: "story" as const,
    items,
    originalTitle: "Lefkoşa'da su kesintisi",
    leadShortId: "k7m2p9qa",
    sensitive: false,
    terms: [],
    priority: "normal" as const,
  });

  it("ok on first attempt; tags are sanitized against the sources", async () => {
    const g = await generateWithGates(args(async () => res(good)));
    expect(g.kind).toBe("ok");
    if (g.kind === "ok")
      expect(g.out.tags).toEqual({
        category: "yasam",
        topics: ["belediye"],
        entities: ["Lefkoşa Belediyesi"],
      });
    expect(g.info).toMatchObject({ attempts: 1, firstFailed: [] });
  });
  it("regenerates once with the failure named, and records what the first attempt failed on", async () => {
    let n = 0;
    const notes: (string | undefined)[] = [];
    const g = await generateWithGates(
      args(async (r) => {
        notes.push((r.payload as { retryNote?: string }).retryNote);
        return res(
          ++n === 1 ? { ...good, summary: "Kıbrıs Postası'na göre 12 mahallede su kesilecek." } : good,
        );
      }),
    );
    expect(g.kind).toBe("ok");
    expect(g.info.attempts).toBe(2);
    expect(g.info.firstFailed).toContain("grounding");
    expect(notes[1]).toMatch(/number:12/);
  });
  it("two failures -> gate (caller serves extractive)", async () => {
    const bad = { ...good, summary: "Kıbrıs Postası'na göre 12 mahallede su kesilecek." };
    const g = await generateWithGates(args(async () => res(bad)));
    expect(g.kind).toBe("gate");
    expect(g.info.attempts).toBe(2);
  });
  it("an unsupported summary from the checker fails like a gate (verify)", async () => {
    const meta = {
      calls: 2,
      tokPerSec: 1,
      promptMs: 0,
      genMs: 0,
      loadMs: 0,
      verify: { ran: true, unsupported: [{ field: "summary", text: "x" }], droppedWhy: false },
    };
    const g = await generateWithGates(args(async () => res(good, meta)));
    expect(g.kind).toBe("gate");
    if (g.kind === "gate") expect(g.failed).toContain("verify");
  });
  it("an unsupported why does not fail the story (it was dropped by the provider)", async () => {
    const meta = {
      calls: 2,
      tokPerSec: 1,
      promptMs: 0,
      genMs: 0,
      loadMs: 0,
      verify: { ran: true, unsupported: [{ field: "why", text: "x" }], droppedWhy: true },
    };
    expect((await generateWithGates(args(async () => res(good, meta)))).kind).toBe("ok");
  });
  it("repair (local models): a copied sentence is rewritten in one short call, not regenerated", async () => {
    const copied: StoryGen = {
      ...good,
      summary:
        "Kıbrıs Postası'na göre Lefkoşa Belediyesi ana boruda bakım nedeniyle çarşamba günü 09.00 ile 15.00 arasında 3 mahallede su verilemeyeceğini duyurdu.",
    };
    const calls: string[] = [];
    const g = await generateWithGates({
      ...args(async (r) => {
        const rep = (r.payload as { repair?: { texts: { field: string; problems: string[] }[] } }).repair;
        const ent = (r.payload as { entail?: unknown }).entail;
        calls.push(rep ? "repair" : ent ? "entail" : "story");
        if (rep) {
          expect(rep.texts[0]?.field).toBe("summary");
          expect(rep.texts[0]?.problems.join()).toMatch(/kopyalandı/);
          return res({
            texts: [
              {
                field: "summary",
                text: "Kıbrıs Postası'nın aktardığına göre çarşamba günü üç mahallede su kesintisi olacak; belediye ana boru bakımını gerekçe gösterdi.",
              },
            ],
          });
        }
        return res(copied);
      }),
      salvage: true,
    });
    // the repaired text ("gerekçe gösterdi") is a risky claim: one entailment call checks it
    expect(calls).toEqual(["story", "repair", "entail"]);
    expect(g.kind).toBe("ok");
    expect(g.info.repairs).toBe(1);
  });
  it("a failing repair call is not fatal: regeneration and salvage still run", async () => {
    const copied: StoryGen = {
      ...good,
      summary:
        "Kıbrıs Postası'na göre Lefkoşa Belediyesi ana boruda bakım nedeniyle çarşamba günü 09.00 ile 15.00 arasında 3 mahallede su verilemeyeceğini duyurdu.",
    };
    let stories = 0;
    const g = await generateWithGates({
      ...args(async (r) => {
        if ((r.payload as { repair?: unknown }).repair) throw new Error("boom");
        stories++;
        return res(stories === 1 ? copied : good);
      }),
      salvage: true,
    });
    expect(stories).toBe(2);
    expect(g.kind).toBe("ok");
  });
  it("short synthesis: core kept, one synthesis-only retry, then the grown synthesis is accepted", async () => {
    const pad =
      ` ${"Ek ayrıntı olarak bakım ekiplerinin sahada çalışacağı bildirildi.".repeat(1)} ${SRC}`.repeat(6);
    const multi = [
      gi({ excerpt: pad }),
      gi({ articleId: "a2", shortId: "z9y8x7w6", sourceId: "s2", sourceName: "Yenidüzen", excerpt: pad }),
    ];
    const long = Array.from(
      { length: 9 },
      (_, i) =>
        `Kıbrıs Postası'na göre belediye ${i + 1}. ayrıntı olarak çarşamba günü 3 mahallede ana boruda bakım yapılacağını bildirdi`,
    ).join(". ");
    const kinds: string[] = [];
    const g = await generateWithGates({
      ...args(async (r) => {
        const pl = r.payload as { only?: string; retryNote?: string };
        kinds.push(pl.only ?? "core");
        if (pl.only === "synthesis") {
          expect(pl.retryNote).toMatch(/kaynaklardaki tüm ayrıntıları/);
          return res({ synthesis: long });
        }
        return res({ ...good, synthesis: "Kıbrıs Postası'na göre bakım var." });
      }),
      items: multi,
      salvage: true,
    });
    expect(kinds).toEqual(["core", "synthesis"]);
    expect(g.kind).toBe("ok");
  });
  it("per-story time budget: no repair round or regeneration is started once the budget is spent", async () => {
    const badCore = { ...good, summary: "Kıbrıs Postası'na göre 12 mahallede su kesilecek." };
    let calls = 0;
    const g = await generateWithGates({
      ...args(async () => {
        calls++;
        return { ...res(badCore), latencyMs: 300_000 };
      }),
      salvage: true,
      maxMs: 240_000,
    });
    expect(calls).toBe(1);
    expect(g.kind).toBe("gate");
    expect(g.info.attempts).toBe(1);
  });
  describe("output coherence (similarity gate)", () => {
    const two = [
      gi(),
      gi({ articleId: "a2", shortId: "p3k8w2xz", sourceId: "s2", sourceName: "Kıbrıs Genç TV" }),
    ];
    const withWhy: StoryGen = {
      ...good,
      why: "Kıbrıs Postası'na göre ana boruda bakım yapılacak ve çarşamba günü 3 mahalle etkilenecek.",
    };
    const run = (sims: number[], call: (r: LlmRequest) => Promise<LlmResult>) =>
      generateWithGates({
        ...args(call),
        items: two,
        salvage: true,
        verify: "off",
        similarity: async () => sims,
      });
    it("a summary that drifted from the title event is regenerated with the span named", async () => {
      const notes: (string | undefined)[] = [];
      let n = 0;
      const g = await run([0.2, 0.9], async (r) => {
        notes.push((r.payload as { retryNote?: string }).retryNote);
        n++;
        return res(good);
      });
      expect(g.kind).toBe("gate"); // similarity is faked constant, so the second attempt drifts too
      expect(n).toBe(2);
      expect(notes[1]).toMatch(/coherence:summary/);
    });
    it("an off-topic why is dropped without failing the story", async () => {
      const g = await run([0.9, 0.2], async () => res(withWhy));
      expect(g.kind).toBe("ok");
      if (g.kind === "ok") {
        expect(g.out.why).toBeNull();
        expect(g.info.claimsDropped.join(" ")).toMatch(/claim:why:coherence/);
      }
    });
    it("close texts pass untouched", async () => {
      const g = await run([0.9, 0.8], async () => res(good));
      expect(g.kind).toBe("ok");
    });
  });
  it("salvage (local models): a failing optional part is dropped, core and passing parts are kept", async () => {
    const withBadParts: StoryGen = {
      ...good,
      keyPoints: [
        { text: "Kesinti 09.00-15.00 arasında", evidence: ["k7m2p9qa"] },
        { text: "Kıbrıs Postası'na göre 12 mahalle etkilenecek", evidence: ["k7m2p9qa"] },
      ],
      synthesis: "Kısa sentez metni.",
    };
    const g = await generateWithGates({ ...args(async () => res(withBadParts)), salvage: true });
    expect(g.kind).toBe("ok");
    if (g.kind === "ok") {
      expect(g.out.keyPoints.map((k) => k.text)).toEqual(["Kesinti 09.00-15.00 arasında"]);
      expect(g.out.synthesis).toBeNull();
      expect(g.info.salvaged).toEqual(expect.arrayContaining(["keyPoint1", "synthesis"]));
    }
  });
  it("salvage never rescues a failing core (summary) and is off by default (Claude path stays all-or-nothing)", async () => {
    const badCore = { ...good, summary: "Kıbrıs Postası'na göre 12 mahallede su kesilecek." };
    expect((await generateWithGates({ ...args(async () => res(badCore)), salvage: true })).kind).toBe("gate");
    const badPart: StoryGen = {
      ...good,
      keyPoints: [{ text: "Kıbrıs Postası'na göre 12 mahalle", evidence: ["k7m2p9qa"] }],
    };
    expect((await generateWithGates(args(async () => res(badPart)))).kind).toBe("gate");
    expect((await generateWithGates({ ...args(async () => res(badPart)), salvage: true })).kind).toBe("ok");
  });
  it("rescue: a summary that keeps copying the source is rebuilt from the key points that pass (source named)", async () => {
    const copying: StoryGen = {
      ...good,
      summary:
        "Kıbrıs Postası'na göre Lefkoşa Belediyesi ana boruda bakım nedeniyle çarşamba günü 09.00 ile 15.00 arasında 3 mahallede su verilemeyeceğini duyurdu.",
      keyPoints: [
        { text: "Su çarşamba günü kesilecek", evidence: ["k7m2p9qa"] },
        { text: "Kesinti 09.00-15.00 arasında sürecek", evidence: ["k7m2p9qa"] },
        { text: "Kesintiden 3 mahalle etkilenecek", evidence: ["k7m2p9qa"] },
      ],
    };
    let calls = 0;
    const g = await generateWithGates({
      ...args(async () => {
        calls++;
        return res(copying);
      }),
      salvage: true,
    });
    expect(g.kind).toBe("ok");
    if (g.kind === "ok") {
      expect(g.out.summary).toMatch(
        /^Kıbrıs Postası'na göre su çarşamba günü kesilecek\. Kesinti 09\.00-15\.00/u,
      );
      expect(g.info.salvaged).toContain("summary:rebuilt");
      expect(g.out.keyPoints).toHaveLength(3);
    }
    // never for Claude (all-or-nothing contract)
    expect((await generateWithGates(args(async () => res(copying)))).kind).toBe("gate");
    expect(calls).toBeGreaterThan(0);
  });
  it("rescue needs two usable key points and never keeps an unsupported one", async () => {
    const one: StoryGen = {
      ...good,
      summary:
        "Kıbrıs Postası'na göre Lefkoşa Belediyesi ana boruda bakım nedeniyle çarşamba günü 09.00 ile 15.00 arasında 3 mahallede su verilemeyeceğini duyurdu.",
      keyPoints: [
        { text: "Su çarşamba günü kesilecek", evidence: ["k7m2p9qa"] },
        { text: "Kesinti 11.00-18.00 arasında sürecek", evidence: ["k7m2p9qa"] },
      ],
    };
    expect((await generateWithGates({ ...args(async () => res(one)), salvage: true })).kind).toBe("gate");
  });
  it("provider errors are classified", async () => {
    const { ProviderError } = await import("../../src/modules/ai/anthropic");
    expect(
      (
        await generateWithGates(
          args(async () => {
            throw new ProviderError("x", "invalid");
          }),
        )
      ).kind,
    ).toBe("provider");
    expect(
      (
        await generateWithGates(
          args(async () => {
            throw new ProviderError("down", "api");
          }),
        )
      ).kind,
    ).toBe("error");
  });
});

describe("prompt item selection and synthesis material", () => {
  const mk = (n: number, sources: number) =>
    Array.from({ length: n }, (_, i) => ({
      articleId: `a${i}`,
      shortId: `s${i}`,
      sourceId: `src${i % sources}`,
      sourceName: "X",
      title: `Başlık ${i}`,
      excerpt: "x".repeat(10 + i),
      publishedAt: `2026-12-01T${String(i % 24).padStart(2, "0")}:00:00Z`,
    }));
  it("caps at 10 items, round-robins sources first, keeps chronological order", () => {
    const picked = pickPromptItems(mk(25, 5));
    expect(picked).toHaveLength(10);
    expect(new Set(picked.map((p) => p.sourceId)).size).toBe(5);
    expect([...picked].map((p) => p.publishedAt)).toEqual([...picked.map((p) => p.publishedAt)].sort());
  });
  it("small clusters are untouched", () => {
    expect(pickPromptItems(mk(3, 3))).toHaveLength(3);
  });
  it("material words count one item per source", () => {
    expect(
      materialWords([
        { sourceId: "a", title: "bir iki", excerpt: "üç dört beş" },
        { sourceId: "a", title: "x y z", excerpt: "q" },
        { sourceId: "b", title: "a", excerpt: "b" },
      ]),
    ).toBe(7);
  });
});
