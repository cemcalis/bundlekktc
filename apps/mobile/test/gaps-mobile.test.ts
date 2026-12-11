import { describe, expect, it } from "vitest";
import { countNew } from "../src/features/feed/frozen";
import { titleCase } from "../src/features/rehber/helpers";
import { chunkForSpeech } from "../src/features/settings/speech-chunks";

describe("titleCase (pharmacy names)", () => {
  it("lowers Turkish capitals without breaking dotted/dotless i", () => {
    expect(titleCase("NECLA EMİN ECZANESİ", "tr")).toBe("Necla Emin Eczanesi");
    expect(titleCase("IŞIK ECZANESİ", "tr")).toBe("Işık Eczanesi");
  });
  it("capitalises after slash, hyphen and bracket", () => {
    expect(titleCase("ÖZ-ŞİFA (MERKEZ)", "tr")).toBe("Öz-Şifa (Merkez)");
  });
  it("leaves already mixed-case text alone", () => {
    expect(titleCase("Kıbrıs Eczanesi", "tr")).toBe("Kıbrıs Eczanesi");
  });
  it("uses English casing for en", () => {
    expect(titleCase("CITY PHARMACY", "en")).toBe("City Pharmacy");
  });
});

describe("countNew (feed pill)", () => {
  const ids = (...x: string[]) => x.map((id) => ({ id }));
  it("counts stories above the one the reader has first", () => {
    expect(countNew(ids("b", "c"), ids("a", "b", "c"))).toBe(1);
  });
  it("counts unseen stories after a re-sort", () => {
    expect(countNew(ids("x", "y"), ids("a", "b", "y"))).toBe(2);
  });
  it("is zero when nothing changed or nothing is shown", () => {
    expect(countNew(ids("a"), ids("a", "b"))).toBe(0);
    expect(countNew([], ids("a"))).toBe(0);
  });
});

describe("chunkForSpeech (story Dinle)", () => {
  it("splits on sentences and never exceeds the chunk size", () => {
    const parts = chunkForSpeech("Birinci cümle. İkinci cümle! Üçüncü?", 30);
    expect(parts).toEqual(["Birinci cümle.", "İkinci cümle!", "Üçüncü?"]);
    expect(chunkForSpeech("a".repeat(500), 220).every((p) => p.length <= 220)).toBe(true);
  });
  it("returns nothing for blank text", () => {
    expect(chunkForSpeech("   ")).toEqual([]);
  });
});
