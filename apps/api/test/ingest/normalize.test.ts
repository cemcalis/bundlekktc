import { describe, expect, it } from "vitest";
import {
  acceptImage,
  canonicalUrl,
  classifyCategory,
  cleanTitle,
  detectLanguage,
  detectPlaces,
  isNearDuplicate,
  jaccard,
  sentenceCaseTr,
  shingles,
  upgradeHttps,
} from "../../src/modules/ingest/normalize";

describe("url", () => {
  it("strips tracking params and fragments", () => {
    const u = canonicalUrl("https://x.test/a/b?utm_source=fb&fbclid=1&id=7#top");
    expect(u).toBe("https://x.test/a/b?id=7");
  });
  it("upgrades http", () => expect(upgradeHttps("http://x.test/i.jpg")).toBe("https://x.test/i.jpg"));
  it("rejects junk", () => expect(canonicalUrl("not a url")).toBeNull());
});

describe("title", () => {
  it("decodes entities, trims whitespace and source suffix", () => {
    expect(
      cleanTitle("  Meclis  &amp; hükümet\n toplandı - Kıbrıs Postası ", { sourceNames: ["Kıbrıs Postası"] }),
    ).toBe("Meclis & hükümet toplandı");
  });
  it("sentence-cases ALL CAPS with tr-TR", () => {
    const t = sentenceCaseTr("LEFKOŞA'DA TRAFİK KAZASI: İKİ YARALI");
    expect(t.startsWith("Lefkoşa")).toBe(true);
    expect(t).not.toBe(t.toUpperCase());
    expect(t).toMatch(/yaralı/);
  });
});

describe("language", () => {
  it("tr", () =>
    expect(detectLanguage("Bakanlar Kurulu bugün toplanarak yeni kararları açıkladı")).toBe("tr"));
  it("en", () =>
    expect(detectLanguage("The council has announced new measures for the island this week")).toBe("en"));
});

describe("classifier", () => {
  it("sport tr", () =>
    expect(classifyCategory("Süper Lig'de maç sonucu: gol attı", "futbol takımı").category).toBe("spor"));
  it("null under threshold", () =>
    expect(classifyCategory("Merhaba komşum nasılsın", "").category).toBeNull());
});

describe("places", () => {
  it("finds districts incl. diacritic-free", () => {
    const p = detectPlaces("Girne'de yangin", "Gazimagusa ve Lefkoşa");
    expect(p.length).toBeGreaterThanOrEqual(2);
  });
});

describe("dedupe", () => {
  it("near duplicates across sources", () => {
    expect(
      isNearDuplicate("Girne'de büyük yangın çıktı, iki ev yandı", "Girne'de büyük yangın: iki ev yandı"),
    ).toBe(true);
    expect(isNearDuplicate("Girne'de büyük yangın çıktı", "Meclis bütçeyi onayladı")).toBe(false);
  });
  it("jaccard bounds", () => {
    const a = shingles("kapı komşu mavi deniz");
    expect(jaccard(a, a)).toBe(1);
    expect(jaccard(a, shingles("yeşil kitap uzak dağ"))).toBe(0);
  });
});

describe("images", () => {
  it("rejects logos, data URIs and sprites", () => {
    for (const url of [
      "data:image/png;base64,AAAA",
      "https://x.test/logo.png",
      "https://x.test/sprite.svg",
      "https://x.test/avatar-1.jpg",
    ])
      expect(acceptImage({ url, kind: "content-html" } as never, "https://x.test/")).toBeNull();
    expect(
      acceptImage(
        { url: "https://x.test/uploads/haber.jpg", kind: "content-html" } as never,
        "https://x.test/",
      ),
    ).not.toBeNull();
  });
});
