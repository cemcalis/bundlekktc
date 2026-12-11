import { describe, expect, it } from "vitest";
import {
  buildScript,
  estimateMs,
  leadSentences,
  ordinal,
  sameHeadline,
  speakable,
  spokenSources,
  twoSentenceSummary,
} from "../../src/modules/briefing/script";

const input = {
  greeting: "Günaydın",
  intro: "Ada günün özeti, 5 Aralık 2026. Sizin için 2 haber.",
  items: [
    {
      headline: "Girne sahil yolunda çalışma başlıyor",
      summary:
        "Bayındırlık Bakanlığı'na göre sahil yolunda iki hafta sürecek yenileme yarın başlayacak. Trafik tek şeritten akacak. Üçüncü cümle okunmamalı.",
      sourceNames: ["Kıbrıs Postası", "Yenidüzen", "Havadis", "Detay"],
    },
    {
      headline: "Elektrik kesintisi duyuruldu.",
      summary: "Kıb-Tek yarın Lefkoşa'nın bazı mahallelerinde bakım yapacak.",
      sourceNames: ["Kıbrıs Genç TV"],
    },
  ],
  outro: "Özet bu kadar.",
};

describe("briefing script builder", () => {
  it("orders intro, items (marker, headline, <=2 summary sentences, source) and outro", () => {
    const s = buildScript(input);
    const kinds = s.sentences.map((x) => `${x.itemIndex}:${x.kind}`);
    expect(kinds[0]).toBe("-1:intro");
    expect(kinds).toContain("0:marker");
    expect(kinds.filter((k) => k === "0:summary")).toHaveLength(2);
    expect(kinds.filter((k) => k === "1:summary")).toHaveLength(1);
    expect(kinds.at(-1)).toBe("-1:outro");
    expect(s.text).not.toContain("Üçüncü cümle");
  });

  it("lists at most three sources, joined the Turkish way", () => {
    const s = buildScript(input);
    const src = s.sentences.find((x) => x.itemIndex === 0 && x.kind === "source");
    expect(src?.text).toBe("Kaynak: Kıbrıs Postası, Yenidüzen ve Havadis.");
    expect(spokenSources(["A", "B"])).toBe("A ve B");
    expect(spokenSources([])).toBe("");
  });

  it("timings are contiguous, monotonic and add up to totalMs", () => {
    const s = buildScript(input);
    let at = 0;
    for (const [i, x] of s.sentences.entries()) {
      expect(x.id).toBe(i);
      expect(x.startMs).toBe(at);
      expect(x.durationMs).toBeGreaterThanOrEqual(700);
      at += x.durationMs;
    }
    expect(s.totalMs).toBe(at);
  });

  it("chapters cover each story once and never overlap", () => {
    const s = buildScript(input);
    expect(s.chapters.map((c) => c.itemIndex)).toEqual([0, 1]);
    const [a, b] = s.chapters;
    expect(a?.endMs).toBe(b?.startMs);
    expect(a && s.sentences[a.from]?.kind).toBe("marker");
    expect(b && s.sentences[b.to]?.kind).toBe("source");
  });

  it("longer text takes longer, commas add a pause", () => {
    expect(estimateMs("Bir iki üç dört beş altı yedi sekiz.")).toBeGreaterThan(estimateMs("Bir iki."));
    expect(estimateMs("bir, iki, üç")).toBeGreaterThan(estimateMs("bir iki üç"));
  });

  it("speakable() speaks percent and lira and drops urls and markup", () => {
    expect(speakable("Faiz %45 oldu, fiyat ₺120 https://x.example/a *kalın*")).toBe(
      "Faiz yüzde 45 oldu, fiyat 120 lira kalın",
    );
    expect(speakable("10% artış")).toBe("yüzde 10 artış");
  });

  it("leadSentences keeps abbreviations together and caps length", () => {
    expect(leadSentences("Dr. Ahmet geldi. İkinci. Üçüncü.", 2)).toHaveLength(2);
    expect(twoSentenceSummary("Tek cümle")).toBe("Tek cümle.");
    const long = `${"kelime ".repeat(120)}.`;
    expect(leadSentences(long, 2, 200)[0]?.split(" ").length).toBeLessThanOrEqual(39);
  });

  it("ordinal words, then numbers beyond eight", () => {
    expect(ordinal(0)).toBe("Birinci haber.");
    expect(ordinal(7)).toBe("Sekizinci haber.");
    expect(ordinal(8)).toBe("9. haber.");
  });

  it("sameHeadline folds case, diacritics and punctuation", () => {
    expect(sameHeadline("Kıbrıs'ta yeni yol!", "KIBRIS ta yeni yol")).toBe(true);
    expect(sameHeadline("a b", "a c")).toBe(false);
  });
});
