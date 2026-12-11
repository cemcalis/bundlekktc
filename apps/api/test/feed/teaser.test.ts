import { describe, expect, it } from "vitest";
import { buildTeaser, cutAtWord, splitSentences, stripAttribution } from "../../src/modules/feed/teaser";

describe("stripAttribution", () => {
  it("removes the generic extractive prefix", () => {
    const r = stripAttribution(
      "KKTC Enformasyon Dairesi (Basın-Yayın ve Enformasyon), Haberkıbrıs ve Bugün Kıbrıs haberlerine göre: AB Komisyonu GKRY'ye Schengen şartlarını karşıladığını açıkladı.",
    );
    expect(r.stripped).toBe(true);
    expect(r.text.startsWith("AB Komisyonu")).toBe(true);
  });
  it("handles the singular form", () => {
    expect(stripAttribution("Habertürk haberine göre: Dolar yükseldi.").text).toBe("Dolar yükseldi.");
  });
  it("keeps in-sentence attribution and real sentences", () => {
    expect(stripAttribution("Sözcü'ye göre Bakan Londra'da görüştü.").stripped).toBe(false);
    expect(stripAttribution("Olay yeri incelendi. Polis haberine göre: iki kişi yaralandı.").stripped).toBe(
      false,
    );
  });
});

describe("splitSentences", () => {
  it("does not split on ordinals, initials or abbreviations", () => {
    expect(splitSentences("Süper Lig ve 1. Lig yayın ihalesi yapıldı. Sonuç belli oldu.")).toHaveLength(2);
    expect(splitSentences("Dr. Ali Yılmaz konuştu. Toplantı bitti.")).toHaveLength(2);
    expect(splitSentences("M. Kemal geldi. Herkes ayağa kalktı.")).toHaveLength(2);
    expect(splitSentences("Olay 3. Aralık günü oldu.")).toHaveLength(1);
  });
});

describe("cutAtWord", () => {
  it("never cuts mid-word and drops dangling conjunctions", () => {
    const t = cutAtWord(
      "Kıbrıs Türk Ticaret Odası yeni dönem başkanını seçti ve ardından yönetim kurulu ile",
      50,
    );
    expect(t.endsWith("…")).toBe(true);
    expect(t).not.toMatch(/\b(ve|ile)…$/);
    const body = t.slice(0, -1);
    expect(
      "Kıbrıs Türk Ticaret Odası yeni dönem başkanını seçti ve ardından yönetim kurulu ile".startsWith(body),
    ).toBe(true);
    expect(body.length).toBeLessThan(50);
  });
  it("keeps short text untouched", () => {
    expect(cutAtWord("Kısa metin", 50)).toBe("Kısa metin");
  });
});

describe("buildTeaser", () => {
  it("strips attribution and returns the first sentence", () => {
    const t = buildTeaser({
      summary:
        "Cyprus Mail, DW News ve Euronews haberlerine göre: Kilise duvarlarına 'dini savaş' yazıldı. Yerleşimciler yangın çıkardı.",
    });
    expect(t.startsWith("Kilise duvarlarına")).toBe(true);
    expect(t).toBe("Kilise duvarlarına 'dini savaş' yazıldı. Yerleşimciler yangın çıkardı.");
  });
  it("capitalises the stripped start with Turkish rules", () => {
    expect(buildTeaser({ summary: "AA haberine göre: iş insanları toplandı." })).toBe(
      "İş insanları toplandı.",
    );
  });
  it("cuts long text on a word, with an ellipsis", () => {
    const long = `${"Kıbrıs'taki yeni düzenleme kapsamında belediyeler ".repeat(6)}hizmet verecek.`;
    const t = buildTeaser({ excerpt: long, max: 120 });
    expect(t.length).toBeLessThanOrEqual(120);
    expect(t.endsWith("…")).toBe(true);
    expect(t).not.toMatch(/\s…$/);
  });
  it("drops the partial last word of an excerpt the source cut by length", () => {
    const body = `${"Haber metni devam ediyor ".repeat(11)}ve sonuçta açıkl`;
    const t = buildTeaser({ excerpt: `${body}…`, max: 400 });
    expect(t).not.toContain("açıkl");
  });
  it("returns nothing for an excerpt that only repeats the headline", () => {
    const h = "Sağlık Bakanlığı Filo Jet kazasında DNA çalışmalarının tamamlanmadığını açıkladı";
    expect(buildTeaser({ excerpt: h, headline: h })).toBe("");
    expect(buildTeaser({ excerpt: `${h}.`, headline: h })).toBe("");
  });
  it("removes a repeated headline and keeps the continuation", () => {
    const h = "Gaziantep FK tarihinin en başarısız sezonunu geçiriyor";
    const t = buildTeaser({
      excerpt: `${h}. Takım üst üste kaybederek ligde en kötü başlangıcı yaşadı.`,
      headline: h,
    });
    expect(t.startsWith("Takım üst üste")).toBe(true);
  });
  it("joins a very short first sentence with the second", () => {
    expect(buildTeaser({ excerpt: "Kaza oldu. Üç kişi yaralanarak hastaneye kaldırıldı." })).toBe(
      "Kaza oldu. Üç kişi yaralanarak hastaneye kaldırıldı.",
    );
  });
  it("handles empty input", () => {
    expect(buildTeaser({})).toBe("");
  });
});

describe("attribution variants (real-content review)", () => {
  const sourceNames = ["Akşam", "Haberler.com", "Cyprus Mail", "Sözcü"];
  it("strips a source-in-dative opening only for the story's own sources", () => {
    expect(
      buildTeaser({ summary: "Akşam'a göre ABD'li aktör Willem Dafoe jüri başkanı oldu.", sourceNames }),
    ).toBe("ABD'li aktör Willem Dafoe jüri başkanı oldu.");
    expect(
      buildTeaser({
        summary: "Polis'e göre kazada iki kişi yaralandı ve hastaneye kaldırıldı.",
        sourceNames,
      }),
    ).toMatch(/^Polis'e göre/);
  });
  it("strips 'edinilen bilgiye göre' and a trailing 'X haberine göre'", () => {
    expect(
      buildTeaser({
        summary: "Haberler.com'dan edinilen bilgiye göre, İngiltere Parlamentosu kamera yasağı getirdi.",
      }),
    ).toBe("İngiltere Parlamentosu kamera yasağı getirdi.");
    expect(buildTeaser({ summary: "Galatasaray opsiyonu kullanmayacak. Sözcü haberine göre." })).toBe(
      "Galatasaray opsiyonu kullanmayacak.",
    );
  });
  it("drops English text on a Turkish page and SEO 'canlı izle' strings", () => {
    expect(
      buildTeaser({ summary: "Compressed wood could one day replace aluminum in satellites.", locale: "tr" }),
    ).toBe("");
    expect(
      buildTeaser({ summary: "Compressed wood could one day replace aluminum in satellites.", locale: "en" }),
    ).not.toBe("");
    expect(
      buildTeaser({ summary: "Beşiktaş Galatasaray maçı canlı izle, BJK GS maçı nereden izlenir." }),
    ).toBe("");
  });
});

it("looksEnglish: short English headline-like text yes, Turkish without diacritics no", async () => {
  const { looksEnglish } = await import("../../src/modules/feed/teaser");
  expect(looksEnglish("Church walls tagged with graffiti reading 'religious war'.")).toBe(true);
  expect(looksEnglish("Trump Rusya ile Ukrayna arasindaki gorusmeler hakkinda aciklama yapti.")).toBe(false);
});
