import { describe, expect, it } from "vitest";
import type { ArticleRow } from "../../src/modules/seo";
import {
  buildSeoBlock,
  cutOnWord,
  fitDescription,
  fitTitle,
  indexabilityOf,
  loadIndexationPolicy,
} from "../../src/modules/seo";

const BASE = "https://ada.example";
const policy = loadIndexationPolicy();
const art = (o: Partial<ArticleRow> = {}) =>
  ({
    id: "a1",
    state: "visible",
    sensitiveClass: null,
    electionPolitical: false,
    shortId: "abcd1234",
    slug: "x",
    ...o,
  }) as unknown as ArticleRow;
const goodFacts = {
  hasUniqueAiSummary: true,
  ownChars: 0,
  hasImage: true,
  sourceSnippetsAllowed: true,
  sourceAiAllowed: true,
};

const LONG = [
  "İstanbul Şişli'de Ğ harfiyle başlayan ışıklı ağaç süsleme yarışması için Lefkoşa Belediyesi'nden olağanüstü açıklama geldi ve yarışma ertelendi",
  "ISPARTA'DA İĞNE İPLİK ŞEHİRDE ÇOK ŞİDDETLİ YAĞIŞ NEDENİYLE ÇOCUKLARIN OKULA GİDEMEDİĞİ İLÇELERDE YOL KAPANDI VE ELEKTRİK KESİNTİSİ YAŞANDI",
];

describe("indexabilityOf", () => {
  it("indexes a fully qualified article with max-image-preview:large", () => {
    const d = indexabilityOf(art(), policy, goodFacts);
    expect(d.indexable).toBe(true);
    expect(d.robots).toContain("max-image-preview:large");
    expect(d.robots).toContain("max-snippet:-1");
  });
  it("accepts >= 600 own chars without an AI summary, rejects 599", () => {
    expect(
      indexabilityOf(art(), policy, { ...goodFacts, hasUniqueAiSummary: false, ownChars: 600 }).indexable,
    ).toBe(true);
    const d = indexabilityOf(art(), policy, { ...goodFacts, hasUniqueAiSummary: false, ownChars: 599 });
    expect(d.indexable).toBe(false);
    expect(d.reasons).toContain("thin_content");
    expect(d.robots).toBe("noindex,follow");
  });
  it("noindexes sensitive, election-political and source-disallowed content", () => {
    expect(indexabilityOf(art({ sensitiveClass: "minor" as never }), policy, goodFacts).reasons).toContain(
      "sensitive",
    );
    expect(indexabilityOf(art({ electionPolitical: true } as never), policy, goodFacts).reasons).toContain(
      "election_political",
    );
    expect(indexabilityOf(art(), policy, { ...goodFacts, sourceSnippetsAllowed: false }).indexable).toBe(
      false,
    );
    expect(indexabilityOf(art(), policy, { ...goodFacts, sourceAiAllowed: false }).indexable).toBe(false);
  });
  it("answers 410 for hidden and taken-down; unknown facts do not index", () => {
    for (const state of ["hidden", "taken_down"]) {
      const d = indexabilityOf(art({ state } as never), policy, goodFacts);
      expect(d.status).toBe(410);
      expect(d.indexable).toBe(false);
    }
    expect(indexabilityOf(art(), policy).indexable).toBe(false);
  });
});

describe("text fitting", () => {
  it("cuts on a word boundary within the limit", () => {
    const s = cutOnWord("bir iki üç dört beş altı yedi sekiz", 16);
    expect(s.length).toBeLessThanOrEqual(16);
    expect(s).not.toMatch(/\s…$/);
  });
  it("fitTitle never exceeds 65 chars for the longest Turkish headlines", () => {
    for (const h of LONG) {
      const t = fitTitle("{headline} | {brand}", { headline: h, brand: "Ada" }, "headline", 65);
      expect(t.length).toBeLessThanOrEqual(65);
      expect(t.length).toBeGreaterThan(20);
    }
  });
  it("fitDescription lands in 140-160", () => {
    const d = fitDescription("Kısa özet.", [
      "KKTC'den son dakika haberleri, bölgesel gelişmeler ve kaynaklarıyla birlikte Ada'da.",
      "Tüm kaynaklar tek yerde, tarafsız, hızlı ve şeffaf biçimde sunulur.",
    ]);
    expect(d.length).toBeGreaterThanOrEqual(140);
    expect(d.length).toBeLessThanOrEqual(160);
  });
});

describe("buildSeoBlock", () => {
  const dec = indexabilityOf(art(), policy, goodFacts);
  const subj = (headline: string, decision = dec) => ({
    kind: "article" as const,
    shortId: "abcd1234",
    slug: "slug",
    category: "gundem" as never,
    headline,
    summary:
      "Lefkoşa'da yapılan toplantıda alınan kararlar kamuoyuna duyuruldu. Kaynak haberlerde ayrıntılar yer alıyor.",
    publishedAt: "2026-11-26T08:00:00.000Z",
    modifiedAt: "2026-11-26T09:00:00.000Z",
    source: { name: "Kıbrıs Postası", url: "https://kaynak.example/haber/1" },
    imageUrl: `${BASE}/v1/img/x/1200.webp?sig=a&exp=1`,
    decision,
  });
  it("produces title/description limits, canonical, robots and honest JSON-LD", () => {
    for (const h of LONG) {
      const b = buildSeoBlock(subj(h), { base: BASE });
      expect(b.title.length).toBeLessThanOrEqual(65);
      expect(b.description.length).toBeGreaterThanOrEqual(120);
      expect(b.description.length).toBeLessThanOrEqual(160);
      expect(b.canonical.startsWith(BASE)).toBe(true);
      expect(b.robots).toContain("max-image-preview:large");
      const na = JSON.stringify(b.jsonLd);
      expect(na).toContain("NewsArticle");
      expect(na).toContain("BreadcrumbList");
      expect(na).toContain("https://kaynak.example/haber/1");
    }
  });
  it("noindexed article canonicalises to its story when present", () => {
    const d = indexabilityOf(art(), policy, { ...goodFacts, ownChars: 0, hasUniqueAiSummary: false });
    const b = buildSeoBlock(
      { ...subj("Kısa başlık", d), story: { shortId: "ssss1234", slug: "hikaye" } },
      { base: BASE },
    );
    expect(b.robots).toBe("noindex,follow");
    expect(b.canonical).toContain("ssss1234");
  });
  it("emits hreflang only for complete locales", () => {
    const b = buildSeoBlock(subj("Başlık"), { base: BASE });
    for (const h of b.hreflang ?? []) expect(["tr", "en", "x-default"]).toContain(h.lang);
  });
});
