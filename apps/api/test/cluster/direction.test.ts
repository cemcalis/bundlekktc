import { describe, expect, it } from "vitest";
import { buildDoc, headlineDirection, Idf } from "../../src/modules/dedupe/features";
import { decidePair } from "../../src/modules/dedupe/model";

const T0 = Date.parse("2026-12-01T13:55:00Z");
const doc = (id: string, title: string, hours: number) =>
  buildDoc({
    id,
    lang: "tr",
    region: "tr",
    publishedAt: T0 + hours * 3_600_000,
    title,
    excerpt: "Serbest piyasada altın fiyatları gün içinde işlem gördü.",
    sourceId: id,
  });

describe("headline direction (day-end price items of different days are not one report)", () => {
  it("reads up/down stems and ignores look-alikes and mixed headlines", () => {
    expect(headlineDirection("Altın günü artışla kapattı")).toBe("up");
    expect(headlineDirection("Borsa günü düşüşle tamamladı")).toBe("down");
    expect(headlineDirection("Yüksek yargı kararı")).toBeNull();
    expect(headlineDirection("Düşünce özgürlüğü tartışıldı")).toBeNull();
    expect(headlineDirection("Dolar düştü, euro yükseldi")).toBeNull();
  });

  it("opposite moves are never merged, whatever the embeddings say", () => {
    const a = doc("a", "Altın günü artışla kapattı", 0);
    const b = doc("b", "Altının kilogram fiyatı gün sonunda düştü", 23.7);
    const idf = new Idf();
    idf.add(a);
    idf.add(b);
    const d = decidePair(a, b, idf);
    expect(d.rule).toBe("direction-conflict");
    expect(d.verdict).not.toBe("same");
  });

  it("a Monday week-open report never joins a next-morning market item, even one that names no session", () => {
    const a = doc("a", "Döviz kurları yeni haftaya nasıl başladı?", 0);
    const b = doc("b", "Döviz piyasasında Aralık ayının ilk rakamları", 23);
    const idf = new Idf();
    idf.add(a);
    idf.add(b);
    const d = decidePair(a, b, idf);
    expect(d.rule).toBe("market-session");
    expect(d.verdict).toBe("different");
  });

  it("two market items of the same session and day are not split by the recurring-format rule", () => {
    const a = doc("a", "Borsa güne yükselişle başladı", 0);
    const b = doc("b", "BIST 100 endeksi 10.984,82 puandan başladı", 0.1);
    const idf = new Idf();
    idf.add(a);
    idf.add(b);
    expect(decidePair(a, b, idf).rule).not.toBe("series-slot");
  });
});
