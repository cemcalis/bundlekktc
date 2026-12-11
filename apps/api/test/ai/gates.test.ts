import { describe, expect, it } from "vitest";
import {
  attributionProblems,
  buildCorpus,
  copiedRun,
  detectConflict,
  type GateItem,
  gateElection,
  gateEvidence,
  gateSource,
  gateTopic,
  groundingReport,
  headlineProblems,
  neutralityViolations,
  runOutputGates,
  type StoryFacts,
  sizeProblems,
} from "../../src/modules/ai/gates";
import { loadContestedTerms } from "../../src/modules/content";

const TERMS = loadContestedTerms();
const item = (o: Partial<GateItem> = {}): GateItem => ({
  articleId: "a1",
  shortId: "s1abc",
  sourceId: "src1",
  sourceName: "Kıbrıs Postası",
  title: "Girne Belediyesi sahil yolunda asfalt çalışması yapıyor",
  excerpt:
    "Girne Belediyesi, sahil yolundaki asfalt çalışmasının cuma gününe kadar tamamlanacağını duyurdu. Çalışma 3 kilometrelik bölümü kapsıyor.",
  publishedAt: "2026-11-26T08:00:00Z",
  aiAllowed: true,
  excerptAllowed: true,
  sensitiveClass: null,
  electionPolitical: false,
  ...o,
});
const facts = (o: Partial<StoryFacts> = {}): StoryFacts => ({
  sensitiveClass: null,
  electionPolitical: false,
  sourceCount: 2,
  firstPublishedAt: "2026-11-26T08:00:00Z",
  now: Date.parse("2026-11-26T09:00:00Z"),
  ...o,
});

describe("G1 source", () => {
  it("drops items of non-AI sources and keeps the rest", () => {
    const r = gateSource([item(), item({ articleId: "a2", aiAllowed: false })]);
    expect(r.kept).toHaveLength(1);
    expect(r.dropped).toHaveLength(1);
    expect(r.verdict.ok).toBe(true);
  });
  it("fails with source_policy when nothing remains", () => {
    const r = gateSource([item({ aiAllowed: false }), item({ excerptAllowed: false })]);
    expect(r.verdict).toMatchObject({ ok: false, reason: "source_policy" });
  });
});

describe("G2 topic", () => {
  it("passes ordinary news", () => expect(gateTopic([item()], facts()).ok).toBe(true));
  it.each(["graphic", "sexual", "minor"] as const)("blocks %s", (c) => {
    expect(gateTopic([item()], facts({ sensitiveClass: c }))).toMatchObject({
      ok: false,
      reason: "sensitive",
    });
  });
  it("blocks when only an item carries the class", () => {
    expect(gateTopic([item({ sensitiveClass: "minor" })], facts()).ok).toBe(false);
  });
});

describe("G3 election", () => {
  it("only applies in election mode", () => {
    const f = facts({ electionPolitical: true });
    expect(gateElection([item()], f, false).ok).toBe(true);
    expect(gateElection([item()], f, true)).toMatchObject({ ok: false, reason: "election" });
    expect(gateElection([item({ sensitiveClass: "election" })], facts(), true).ok).toBe(false);
  });
});

describe("G4 evidence", () => {
  it("refuses a single source with a short excerpt (thin)", () => {
    expect(gateEvidence([item({ excerpt: "Kısa." })])).toMatchObject({ ok: false, reason: "thin" });
  });
  it("accepts a single source with a long excerpt and multi-source stories", () => {
    expect(gateEvidence([item()]).ok).toBe(true);
    expect(gateEvidence([item({ excerpt: "k" }), item({ sourceId: "src2", excerpt: "k" })]).ok).toBe(true);
  });
  it("refuses a material numeric conflict between sources", () => {
    const a = item({
      sourceId: "x",
      title: "Kazada 3 kişi yaralandı",
      excerpt: "Kazada 3 kişi yaralandı, hastaneye kaldırıldı ve tedavi altına alındı.",
    });
    const b = item({
      sourceId: "y",
      title: "Kazada 5 kişi yaralandı",
      excerpt: "Kazada 5 kişi yaralandı, hastaneye kaldırıldı ve tedavi altına alındı.",
    });
    expect(detectConflict([a, b])).not.toBeNull();
    expect(gateEvidence([a, b])).toMatchObject({ ok: false, reason: "conflict" });
  });
  it("no conflict when numbers agree", () => {
    const a = item({ sourceId: "x", title: "Kazada 3 kişi yaralandı" });
    const b = item({ sourceId: "y", title: "Kazada 3 kişi yaralandı" });
    expect(detectConflict([a, b])).toBeNull();
  });
});

describe("G5 grounding (folded comparison)", () => {
  const corpus = buildCorpus([item()]);
  it("passes grounded text, diacritic-insensitive", () => {
    expect(groundingReport(["Girne Belediyesi’ne göre çalışma cuma günü bitecek."], corpus).missing).toEqual(
      [],
    );
    expect(groundingReport(["GIRNE BELEDIYESI 3 kilometrelik bölüm dedi."], corpus).missing).toEqual([]);
  });
  it("flags invented numbers", () => {
    expect(groundingReport(["Çalışma 7 kilometrelik bölümü kapsıyor."], corpus).missing).toContain(
      "number:7",
    );
  });
  it("flags invented proper nouns", () => {
    const r = groundingReport(["Belediye Başkanı Ahmet Yılmaz açıkladı."], corpus);
    expect(r.missing.some((m) => m.startsWith("name:"))).toBe(true);
    expect(r.score).toBeLessThan(1);
  });
  it("flags invented dates", () => {
    expect(groundingReport(["Çalışma 15 Aralık günü bitecek."], corpus).missing.length).toBeGreaterThan(0);
  });
  it("score is 1 when nothing checkable", () => {
    expect(groundingReport(["yol çalışması sürüyor."], corpus).score).toBe(1);
  });
});

describe("G6 overlap (8-word runs)", () => {
  const src = [
    "Girne Belediyesi, sahil yolundaki asfalt çalışmasının cuma gününe kadar tamamlanacağını duyurdu.",
  ];
  it("detects an 8+ word copied run", () => {
    const c = copiedRun(
      "Haber: sahil yolundaki asfalt çalışmasının cuma gününe kadar tamamlanacağını duyurdu belediye",
      src,
    );
    expect(c.run).toBeGreaterThanOrEqual(8);
  });
  it("accepts a 7 word copy", () => {
    expect(copiedRun("sahil yolundaki asfalt çalışmasının cuma gününe kadar yeni", src).run).toBeLessThan(8);
  });
  it("folds case and diacritics", () => {
    expect(
      copiedRun("GIRNE BELEDIYESI SAHIL YOLUNDAKI ASFALT CALISMASININ CUMA GUNUNE KADAR", src).run,
    ).toBeGreaterThanOrEqual(8);
  });
  it("short outputs never trigger", () => expect(copiedRun("kısa", src).run).toBe(0));
});

describe("G7 size", () => {
  const valid = new Set(["s1abc"]);
  const words = (n: number) => Array.from({ length: n }, (_, i) => `kelime${i}`).join(" ");
  const base = {
    summary: "Belediye'ye göre çalışma sürüyor.",
    keyPoints: [{ text: "Çalışma sürüyor", evidence: ["s1abc"] }],
  };
  it("accepts a valid output", () =>
    expect(sizeProblems(base, { mode: "llm", validEvidence: valid })).toEqual([]));
  it("rejects summary > 60 words", () => {
    expect(
      sizeProblems({ ...base, summary: words(61) }, { mode: "llm", validEvidence: valid }).join(),
    ).toContain("summary");
  });
  it("rejects > 5 key points, long key points, missing/unknown evidence", () => {
    const kp = (e: string[], t = "kısa nokta") => ({ text: t, evidence: e });
    expect(
      sizeProblems(
        { ...base, keyPoints: Array.from({ length: 6 }, () => kp(["s1abc"])) },
        { mode: "llm", validEvidence: valid },
      ).join(),
    ).toContain("keypoints:6");
    expect(
      sizeProblems(
        { ...base, keyPoints: [kp(["s1abc"], words(19))] },
        { mode: "llm", validEvidence: valid },
      ).join(),
    ).toContain("keypoint0");
    expect(
      sizeProblems({ ...base, keyPoints: [kp([])] }, { mode: "llm", validEvidence: valid }).join(),
    ).toContain("no-evidence");
    expect(
      sizeProblems({ ...base, keyPoints: [kp(["zzz"])] }, { mode: "llm", validEvidence: valid }).join(),
    ).toContain("unknown-evidence");
  });
  it("enforces synthesis 150-350 words in llm mode", () => {
    expect(
      sizeProblems({ ...base, synthesis: words(100) }, { mode: "llm", validEvidence: valid }).join(),
    ).toContain("synthesis");
    expect(
      sizeProblems({ ...base, synthesis: words(400) }, { mode: "llm", validEvidence: valid }).join(),
    ).toContain("synthesis");
    expect(sizeProblems({ ...base, synthesis: words(200) }, { mode: "llm", validEvidence: valid })).toEqual(
      [],
    );
  });
});

describe("G8 neutrality", () => {
  it("flags contested terms in own voice (suffix-tolerant)", () => {
    expect(neutralityViolations(["İşgalci güçler bölgeden çekildi."], TERMS).length).toBeGreaterThan(0);
    expect(neutralityViolations(["Sözde devlet açıklaması yapıldı."], TERMS).length).toBeGreaterThan(0);
  });
  it("flags speculation, opinion, cause and prediction words", () => {
    for (const t of [
      "Bu muhtemelen sürecek.",
      "Skandal bir karar.",
      "Yağış yüzünden yol kapandı.",
      "Fiyatlar artacaktır olacaktir.",
    ])
      expect(neutralityViolations([t], TERMS).length, t).toBeGreaterThan(0);
  });
  it("passes plain attributed reporting", () => {
    expect(neutralityViolations(["Belediye’ye göre çalışma cuma günü tamamlanacak."], TERMS)).toEqual([]);
  });
  it("contested-terms.json is a marked draft with terms", () => {
    expect(TERMS.length).toBeGreaterThan(20);
  });
});

describe("G9 attribution", () => {
  it("requires attribution in summary and synthesis paragraphs", () => {
    expect(attributionProblems({ summary: "Çalışma sürüyor.", keyPoints: [] }, ["Kıbrıs Postası"])).toContain(
      "summary:no-attribution",
    );
    expect(attributionProblems({ summary: "Belediye'ye göre çalışma sürüyor.", keyPoints: [] }, [])).toEqual(
      [],
    );
    expect(
      attributionProblems({ summary: "Kıbrıs Postası çalışma sürüyor yazdı.", keyPoints: [] }, [
        "Kıbrıs Postası",
      ]),
    ).toEqual([]);
    expect(
      attributionProblems(
        { summary: "X'e göre a.", synthesis: "X'e göre a.\n\nİkinci paragraf düz.", keyPoints: [] },
        [],
      ).join(),
    ).toContain("synthesis1");
  });
  it("neutral headline keeps facts and adds none", () => {
    const o = "Girne Belediyesi: sahil yolunda 3 kilometrelik çalışma sona eriyor!";
    expect(
      headlineProblems("Girne Belediyesi’ne göre sahil yolunda 3 kilometrelik çalışma sona eriyor", o, TERMS),
    ).toEqual([]);
    expect(
      headlineProblems("Girne Belediyesi sahil yolunda 5 kilometrelik çalışma sona eriyor", o, TERMS),
    ).toContain("numbers-changed");
    expect(
      headlineProblems("Girne Belediyesi ve Ahmet Yılmaz sahil yolunda 3 kilometrelik çalışma", o, TERMS),
    ).toContain("name-added");
    expect(headlineProblems("Sahil yolunda 3 kilometrelik çalışma sona eriyor", o, TERMS)).toContain(
      "name-dropped",
    );
  });
});

describe("runOutputGates", () => {
  const items = [item()];
  const ctx = { items, originalTitle: items[0]?.title ?? "", contestedTerms: TERMS, mode: "llm" as const };
  const good = {
    headline: null,
    summary: "Girne Belediyesi’ne göre sahil yolu çalışması cuma günü bitecek.",
    keyPoints: [{ text: "Çalışma 3 kilometrelik bölümü kapsıyor", evidence: ["s1abc"] }],
  };
  it("passes a clean output", () => {
    const r = runOutputGates(good, ctx);
    expect(r.ok).toBe(true);
    expect(r.groundingScore).toBe(1);
  });
  it("fails grounding / neutrality / attribution distinctly and is not retryable", () => {
    expect(
      runOutputGates({ ...good, summary: "Girne Belediyesi’ne göre çalışma 9 gün sürecek." }, ctx).failed,
    ).toContain("grounding");
    expect(
      runOutputGates({ ...good, summary: "Girne Belediyesi’ne göre skandal çalışma bitecek." }, ctx).failed,
    ).toContain("neutrality");
    expect(runOutputGates({ ...good, summary: "Çalışma cuma günü bitecek." }, ctx).failed).toContain(
      "attribution",
    );
    const r = runOutputGates({ ...good, summary: "Çalışma 9 gün sürecek." }, ctx);
    expect(r.retryable).toBe(false);
  });
  it("overlap and size failures are retryable", () => {
    const copied =
      "Girne Belediyesi’ne göre sahil yolundaki asfalt çalışmasının cuma gününe kadar tamamlanacağını duyurdu.";
    const o = runOutputGates({ ...good, summary: copied }, ctx);
    expect(o.failed).toContain("overlap");
    expect(o.retryable).toBe(true);
    const s = runOutputGates(
      { ...good, keyPoints: [], summary: `${good.summary} ${"yol ".repeat(70)}` },
      ctx,
    );
    expect(s.failed).toContain("size");
  });
  it("extractive mode skips LLM-only gates but keeps size", () => {
    const r = runOutputGates(
      { ...good, summary: "Girne Belediyesi’ne göre skandal 9 gün." },
      { ...ctx, mode: "extractive" },
    );
    expect(r.failed).not.toContain("neutrality");
    expect(r.failed).not.toContain("grounding");
  });
  it("bad headline never fails the output, just headlineOk=false", () => {
    const r = runOutputGates({ ...good, headline: "Ahmet Yılmaz sahil yolunu açtı" }, ctx);
    expect(r.ok).toBe(true);
    expect(r.headlineOk).toBe(false);
  });
});
