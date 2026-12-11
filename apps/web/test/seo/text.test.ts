import { describe, expect, it } from "vitest";
import { cutOnWord, fitDescription, fitTitle } from "@/lib/seo/text";

describe("fitTitle", () => {
  it("keeps short titles untouched and appends the brand", () => {
    expect(fitTitle("Girne’de yeni yol", "Ada")).toBe("Girne’de yeni yol | Ada");
  });
  it("cuts long Turkish headlines on a word boundary, total <= 65", () => {
    const h =
      "Tarım Dairesi’nden Değirmenlik üreticilerine sulama uyarısı: yetkililer takvimin önümüzdeki hafta açıklanacağını söyledi";
    const t = fitTitle(h, "Ada");
    expect(t.length).toBeLessThanOrEqual(65);
    expect(t.endsWith("… | Ada")).toBe(true);
    const head = t.replace("… | Ada", "");
    expect(h.startsWith(head)).toBe(true);
    expect(h[head.length]).toBe(" ");
  });
  it("is idempotent when the API already added the brand", () => {
    expect(fitTitle("Girne’de yeni yol | Ada", "Ada")).toBe("Girne’de yeni yol | Ada");
  });
});

describe("cutOnWord", () => {
  it("never ends on a dangling Turkish connector", () => {
    const out = cutOnWord("Belediye açıklama ve duyuru yaptı", 24);
    expect(out).toBe("Belediye açıklama…");
  });
  it("strips markup", () => {
    expect(cutOnWord("<b>Merhaba</b>   dünya", 50)).toBe("Merhaba dünya");
  });
});

describe("fitDescription", () => {
  it("cuts to <= 160", () => {
    const d = fitDescription("Kelime ".repeat(60));
    expect(d.length).toBeLessThanOrEqual(160);
    expect(d.endsWith("…")).toBe(true);
  });
  it("tops up short text with fillers up to 140+", () => {
    const d = fitDescription("Kısa özet.", [
      "Ada, Kuzey Kıbrıs haberlerini yerel kaynaklardan derler ve özetler.",
      "Orijinal habere tek dokunuşla ulaşın ve kaynakları karşılaştırın.",
    ]);
    expect(d.length).toBeGreaterThanOrEqual(140);
    expect(d.length).toBeLessThanOrEqual(160);
  });
});
