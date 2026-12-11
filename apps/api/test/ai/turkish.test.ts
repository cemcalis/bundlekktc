import { describe, expect, it } from "vitest";
import { tidyModelText } from "../../src/modules/ai/local";
import { dative, fixAttributionSuffixes } from "../../src/modules/ai/turkish";

describe("attribution suffixes", () => {
  it.each([
    ["Sözcü", "Sözcü'ye"],
    ["Habertürk", "Habertürk'e"],
    ["Haberler.com", "Haberler.com'a"],
    ["Anadolu Ajansı", "Anadolu Ajansı'na"],
    ["Kıbrıs Manşet", "Kıbrıs Manşet'e"],
    ["Yenidüzen", "Yenidüzen'e"],
    ["Halkın Sesi", "Halkın Sesi'ne"],
    ["TRT Haber", "TRT Haber'e"],
    ["Star", "Star'a"],
    ["Akşam", "Akşam'a"],
    ["Türk Ajansı Kıbrıs", "Türk Ajansı Kıbrıs'a"],
  ])("%s -> %s", (name, want) => expect(dative(name)).toBe(want));
  it("foreign or numbered outlet names are not inflected", () => {
    expect(dative("France 24")).toBeNull();
    expect(dative("The Guardian")).toBeNull();
    expect(dative("Cyprus Mail")).toBeNull();
  });
  it("fixes the wrong dative the 8B model writes, leaves right ones and unknown names alone", () => {
    const names = ["Haberler.com", "Sözcü", "Akşam"];
    expect(fixAttributionSuffixes("Haberler.com'ya göre Rusya açıklama istedi.", names)).toBe(
      "Haberler.com'a göre Rusya açıklama istedi.",
    );
    expect(fixAttributionSuffixes("Sözcü'a göre bir şey oldu. Akşam'a göre başka.", names)).toBe(
      "Sözcü'ye göre bir şey oldu. Akşam'a göre başka.",
    );
    expect(fixAttributionSuffixes("Bilinmeyen'e göre", names)).toBe("Bilinmeyen'e göre");
    expect(tidyModelText("Haberler.com'ya göre olay oldu.", ["Haberler.com"])).toBe(
      "Haberler.com'a göre olay oldu.",
    );
  });
});
