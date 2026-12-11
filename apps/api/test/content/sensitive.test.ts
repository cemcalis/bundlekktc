import { describe, expect, it } from "vitest";
import { classifySensitive, isElectionPolitical } from "../../src/modules/content";

const cases: [string, string, string | null][] = [
  ["Lefkoşa'da yol çalışması başladı", "Belediye asfalt çalışması yapacak.", null],
  ["Girne'de deprem tatbikatı yapıldı", "", "disaster"],
  ["Mağusa'da yangın söndürüldü", "Orman yangını kontrol altına alındı", "disaster"],
  ["Erken genel seçim tarihi açıklandı", "YSK takvimi duyurdu", "election"],
  ["Milletvekili adayları listesi belli oldu", "", "election"],
  ["Sınırda bomba paniği", "", "security"],
  ["Cumhurbaşkanı rüşvet iddiası hakkında konuştu", "", "crime-public"],
  ["Weather: storm warning for Famagusta", "", "disaster"],
  ["Football match result", "Team won 2-1", null],
];
describe("classifySensitive (tr + en lexicon)", () => {
  it.each(cases)("%s -> %s", (title, ex, want) => {
    const got = classifySensitive(title, ex);
    if (want === null) expect(got).toBeNull();
    else expect(got).toBe(want);
  });
  it("is Turkish-diacritic insensitive", () => {
    expect(classifySensitive("SEÇİM SANDIĞI hazır")).toBe(classifySensitive("secim sandigi hazir"));
  });
  it("election detection", () => {
    expect(isElectionPolitical("Seçim kampanyası başladı")).toBe(true);
    expect(isElectionPolitical("Hava durumu güneşli")).toBe(false);
  });
});
