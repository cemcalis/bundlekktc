import { describe, expect, it } from "vitest";
import { foldTr, formatTry, relativeTimeTr, slugifyTr, toLowerTr, toUpperTr, truncateWords } from "../index";

describe("foldTr", () => {
  it.each([
    ["İstanbul", "istanbul"],
    ["IĞDIR", "igdir"],
    ["Kıbrıs", "kibris"],
    ["Şişli", "sisli"],
    ["ÇAĞRI", "cagri"],
    ["Kasım", "kasim"],
    ["Akın", "akin"],
    ["ÖĞRETMEN", "ogretmen"],
    ["Üzüm", "uzum"],
    ["Güzelyurt", "guzelyurt"],
    ["Gazimağusa", "gazimagusa"],
    ["Lefkoşa", "lefkosa"],
    ["İskele", "iskele"],
    ["  çok   boşluk\t\nvar ", "cok bosluk var"],
    ["Café Zoë", "cafe zoe"],
    ["BREAKING News", "breaking news"],
    ["", ""],
  ])("folds %j to %j", (input, expected) => {
    expect(foldTr(input)).toBe(expected);
  });

  it("is idempotent", () => {
    const once = foldTr("İĞNE ÇUVALDIZ ŞÖYLE ÜZÜLÜR ISPARTA");
    expect(foldTr(once)).toBe(once);
  });

  it("keeps digits, punctuation and emoji", () => {
    expect(foldTr("Ünlü 1.234,56 ₺ 🔥")).toBe("unlu 1.234,56 ₺ 🔥");
  });
});

describe("slugifyTr", () => {
  it.each([
    ["İstanbul'da büyük yangın", "istanbulda-buyuk-yangin"],
    ["Kıbrıs’ta Kasım ayı", "kibrista-kasim-ayi"],
    ["IĞDIR haberleri", "igdir-haberleri"],
    ["Şişli’de ÇAĞRI merkezi", "sislide-cagri-merkezi"],
    ["  --Merhaba   Dünya!!  ", "merhaba-dunya"],
    ["Ekonomi & Finans", "ekonomi-ve-finans"],
    ["Fiyat 1.234,56 TL oldu", "fiyat-1-234-56-tl-oldu"],
    ["Breaking: Cyprus talks resume", "breaking-cyprus-talks-resume"],
    ["Yangın 🔥 son dakika", "yangin-son-dakika"],
    ["!!!", ""],
    ["Akın", "akin"],
  ])("slugifies %j to %j", (input, expected) => {
    expect(slugifyTr(input)).toBe(expected);
  });

  it("is ASCII only, has no double or edge hyphens", () => {
    const s = slugifyTr("  Çılgın -- Türkçe/başlık: ğüşiöç İI ıi ");
    expect(s).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("cuts very long headlines at a word boundary within 80 chars", () => {
    const long = "kıbrıs ".repeat(40);
    const s = slugifyTr(long);
    expect(s.length).toBeLessThanOrEqual(80);
    expect(s.endsWith("-")).toBe(false);
    expect(s.split("-").every((w) => w === "kibris")).toBe(true);
  });

  it("cuts a single enormous word hard at max", () => {
    expect(slugifyTr("a".repeat(200)).length).toBe(80);
  });

  it("respects a custom max", () => {
    expect(slugifyTr("bir iki üç dört beş", 10)).toBe("bir-iki-uc");
  });
});

describe("toUpperTr / toLowerTr", () => {
  it("uppercases i to İ and ı to I", () => {
    expect(toUpperTr("istanbul ılık")).toBe("İSTANBUL ILIK");
  });
  it("lowercases İ to i and I to ı", () => {
    expect(toLowerTr("İZMİR IĞDIR")).toBe("izmir ığdır");
  });
  it("round-trips Turkish words", () => {
    expect(toLowerTr(toUpperTr("çağrı şişli"))).toBe("çağrı şişli");
  });
});

describe("relativeTimeTr", () => {
  const now = new Date("2026-11-26T12:00:00Z");
  const ago = (ms: number) => new Date(now.getTime() - ms);
  it("az önce under a minute", () => expect(relativeTimeTr(ago(20_000), now)).toBe("az önce"));
  it("az önce for slightly future times", () => expect(relativeTimeTr(ago(-5_000), now)).toBe("az önce"));
  it("minutes", () => expect(relativeTimeTr(ago(5 * 60_000), now)).toBe("5 dk"));
  it("59 minutes", () => expect(relativeTimeTr(ago(59 * 60_000), now)).toBe("59 dk"));
  it("hours", () => expect(relativeTimeTr(ago(2 * 3_600_000), now)).toBe("2 sa"));
  it("23 hours", () => expect(relativeTimeTr(ago(23 * 3_600_000), now)).toBe("23 sa"));
  it("yesterday", () => expect(relativeTimeTr(ago(30 * 3_600_000), now)).toBe("dün"));
  it("3 days", () => expect(relativeTimeTr(ago(3 * 86_400_000 + 3_600_000), now)).toBe("3 gün"));
  it("full date after a week", () => {
    expect(relativeTimeTr(new Date("2026-11-01T10:00:00Z"), now)).toBe("1 Kasım 2026");
  });
  it("accepts ISO strings", () => expect(relativeTimeTr("2026-11-26T11:55:00Z", now)).toBe("5 dk"));
  it("returns empty for invalid dates", () => expect(relativeTimeTr("nope", now)).toBe(""));
});

describe("formatTry", () => {
  it.each([
    [1234.56, "₺ 1.234,56"],
    [0, "₺ 0,00"],
    [5, "₺ 5,00"],
    [1_234_567.891, "₺ 1.234.567,89"],
    [0.5, "₺ 0,50"],
  ])("formats %d as %s", (n, expected) => {
    expect(formatTry(n).replace(/ /g, " ")).toBe(expected);
  });
});

describe("truncateWords", () => {
  it("returns short text unchanged", () => expect(truncateWords("kısa metin", 5)).toBe("kısa metin"));
  it("truncates with an ellipsis", () => expect(truncateWords("bir iki üç dört beş", 3)).toBe("bir iki üç…"));
  it("strips trailing punctuation before the ellipsis", () => {
    expect(truncateWords("Merhaba, dünya, nasılsın bugün", 2)).toBe("Merhaba, dünya…");
  });
  it("collapses whitespace", () => expect(truncateWords("  a   b\n c ", 10)).toBe("a b c"));
  it("returns empty for n <= 0", () => expect(truncateWords("a b", 0)).toBe(""));
  it("handles emoji words", () => expect(truncateWords("🔥 son dakika haber", 2)).toBe("🔥 son…"));
  it("supports a custom ellipsis", () => expect(truncateWords("a b c", 2, "...")).toBe("a b..."));
});
