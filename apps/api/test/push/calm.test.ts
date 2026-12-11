import { describe, expect, it } from "vitest";
import { breakingMessage, calmText } from "../../src/modules/push/templates";

describe("calmText", () => {
  it("drops shouting openers, emoji and repeated punctuation without touching facts", () => {
    expect(calmText("SON DAKİKA: Girne'de yangın çıktı!!! 🔥🔥", "tr")).toBe("Girne'de yangın çıktı.");
    expect(calmText("ŞOK! Dolar 50,77 liraya yükseldi", "tr")).toBe("Dolar 50,77 liraya yükseldi");
    expect(calmText("Breaking: Ercan flights resume after 2 hours!!", "en")).toBe(
      "Ercan flights resume after 2 hours.",
    );
  });
  it("sentence-cases shouting with Turkish dotted/dotless i", () => {
    expect(calmText("IRKÇILIK OLAYINDA İKİ KİŞİ GÖZALTINA ALINDI", "tr")).toBe(
      "Irkçılık olayında iki kişi gözaltına alındı",
    );
  });
  it("leaves a normal headline alone and never returns empty", () => {
    expect(calmText("Lefkoşa'da planlı elektrik kesintisi", "tr")).toBe(
      "Lefkoşa'da planlı elektrik kesintisi",
    );
    expect(calmText("ŞOK", "tr")).toBe("ŞOK");
  });
  it("is applied to breaking pushes", () => {
    expect(breakingMessage("tr", "FLAŞ: Köprü kapandı!!!").body).toBe("Köprü kapandı.");
  });
});
