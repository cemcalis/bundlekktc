import {
  displayKelime,
  emptyStats,
  gameNumber,
  keyboardStates,
  kktcDateKey,
  liveStreak,
  normalizeKelime,
  recordResult,
  scoreKelime,
  shareBilmece,
  shareEsle,
  shareKelime,
  shiftDate,
} from "@ada/shared";
import { describe, expect, it } from "vitest";

describe("Turkish casing for Kelime", () => {
  it("lowercases with the Turkish dotted/dotless rules", () => {
    expect(normalizeKelime("IŞIK")).toBe("ışık");
    expect(normalizeKelime("İSTİKLAL")).toBe("istiklal");
    expect(normalizeKelime("ISPARTA")).toBe("ısparta");
    expect(normalizeKelime("İzmir")).toBe("izmir");
  });
  it("keeps i and ı distinct, never folds diacritics", () => {
    expect(normalizeKelime("kış")).not.toBe(normalizeKelime("kis"));
    expect(normalizeKelime("ığdır")).toBe("ığdır");
    expect(normalizeKelime("ĞÜŞÖÇ")).toBe("ğüşöç");
  });
  it("drops non-letters and foreign letters", () => {
    expect(normalizeKelime(" a-b 1c ")).toBe("abc");
    expect(normalizeKelime("qwx")).toBe("");
  });
  it("normalises decomposed input (NFC)", () => {
    expect(normalizeKelime("çok")).toBe("çok");
    expect(normalizeKelime("i̇yi")).not.toBe("");
  });
  it("displays tiles in Turkish capitals", () => {
    expect(displayKelime("ışık")).toBe("IŞIK");
    expect(displayKelime("iyi")).toBe("İYİ");
  });
});

describe("scoring", () => {
  it("marks hits, near and misses", () => {
    expect(scoreKelime("kalem", "kalem")).toEqual(["hit", "hit", "hit", "hit", "hit"]);
    expect(scoreKelime("kalem", "makas")).toEqual(["near", "hit", "near", "miss", "miss"]);
  });
  it("uses each answer letter once (duplicates)", () => {
    // answer has one 'a': the second guessed 'a' must be a miss.
    expect(scoreKelime("kalem", "aaaaa")).toEqual(["miss", "hit", "miss", "miss", "miss"]);
    expect(scoreKelime("araba", "aaaaa")).toEqual(["hit", "miss", "hit", "miss", "hit"]);
    // only two b's in the answer: one hit, one near; the remaining b's are misses.
    expect(scoreKelime("abbey", "bbabb")).toEqual(["near", "hit", "near", "miss", "miss"]);
  });
  it("treats ı and i as different letters", () => {
    expect(scoreKelime("ışık", "isik")[0]).toBe("miss");
  });
  it("keyboard keeps the best state per letter", () => {
    const k = keyboardStates([
      { guess: "kalem", pattern: ["miss", "near", "miss", "miss", "miss"] },
      { guess: "araba", pattern: ["miss", "miss", "miss", "miss", "hit"] },
      { guess: "salak", pattern: ["miss", "hit", "miss", "miss", "miss"] },
    ]);
    expect(k.a).toBe("hit");
    expect(k.k).toBe("miss");
  });
});

describe("KKTC date and numbering", () => {
  it("rolls over at KKTC midnight, not UTC midnight", () => {
    // winter: UTC+2 -> 22:30Z is already the next KKTC day
    expect(kktcDateKey(Date.parse("2026-11-26T21:59:59Z"))).toBe("2026-11-26");
    expect(kktcDateKey(Date.parse("2026-11-26T22:00:00Z"))).toBe("2026-11-27");
    // summer: UTC+3
    expect(kktcDateKey(Date.parse("2026-07-10T20:59:59Z"))).toBe("2026-07-10");
    expect(kktcDateKey(Date.parse("2026-07-10T21:00:00Z"))).toBe("2026-07-11");
  });
  it("numbers days from the epoch and shifts calendar days across month/DST edges", () => {
    expect(gameNumber("2026-01-01")).toBe(1);
    expect(gameNumber("2026-11-28")).toBe(332);
    expect(shiftDate("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftDate("2026-03-29", 1)).toBe("2026-03-30");
    expect(shiftDate("2026-03-01", -1)).toBe("2026-02-28");
  });
});

describe("local stats", () => {
  it("counts a streak across consecutive days and resets after a gap or loss", () => {
    let s = emptyStats(6);
    s = recordResult(s, "2026-11-01", true, 2);
    s = recordResult(s, "2026-11-02", true, 3);
    expect(s.streak).toBe(2);
    expect(s.dist[2]).toBe(1);
    s = recordResult(s, "2026-11-04", true, 1); // missed the 3rd
    expect(s.streak).toBe(1);
    expect(s.maxStreak).toBe(2);
    s = recordResult(s, "2026-11-05", false, null);
    expect(s.streak).toBe(0);
    expect(s.played).toBe(4);
    expect(s.won).toBe(3);
  });
  it("is idempotent per date", () => {
    const a = recordResult(emptyStats(6), "2026-11-01", true, 0);
    expect(recordResult(a, "2026-11-01", false, null)).toBe(a);
  });
  it("hides a dead streak", () => {
    const s = recordResult(emptyStats(6), "2026-11-01", true, 0);
    expect(liveStreak(s, "2026-11-02")).toBe(1);
    expect(liveStreak(s, "2026-11-03")).toBe(0);
  });
});

describe("share text", () => {
  it("has no letters of the answer, only glyphs and the link", () => {
    const t = shareKelime({
      number: 333,
      rows: [
        ["miss", "near", "miss", "miss", "miss"],
        ["hit", "hit", "hit", "hit", "hit"],
      ],
      solved: true,
    });
    expect(t).toMatch(/^Ada Kelime #333 2\/6\n/);
    expect(t).toContain("🟢🟢🟢🟢🟢");
    expect(t).toContain("/oyunlar/kelime");
    expect(t.split("\n").slice(1, 3).join("")).not.toMatch(/[a-zA-ZçğıöşüÇĞİÖŞÜ]/);
    expect(
      shareKelime({ number: 1, rows: [["miss", "miss", "miss", "miss", "miss"]], solved: false }),
    ).toContain("X/6");
  });
  it("covers Eşle and Haber Bilmecesi", () => {
    expect(shareEsle({ number: 5, mistakes: 2, solved: true })).toContain("2/5 hata");
    expect(shareBilmece({ number: 5, results: [true, false, true, true, false] })).toContain("3/5");
  });
});
