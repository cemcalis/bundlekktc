import { describe, expect, it } from "vitest";
import { clampWords, KISA_WORDS, wordCount } from "@/features/kisa/summary";

const sentence = (n: number, tag: string) =>
  `${Array.from({ length: n - 1 }, (_, i) => `${tag}${i}`).join(" ")} bitti.`;

describe("clampWords", () => {
  it("keeps short text untouched (whitespace normalised)", () => {
    expect(clampWords("  Merhaba   dünya.  ")).toBe("Merhaba dünya.");
  });
  it("never exceeds 60 words", () => {
    const long = Array.from({ length: 200 }, (_, i) => `w${i}`).join(" ");
    expect(wordCount(clampWords(long))).toBeLessThanOrEqual(KISA_WORDS);
    expect(clampWords(long).endsWith("…")).toBe(true);
  });
  it("prefers a sentence boundary that keeps at least half the budget", () => {
    const text = `${sentence(40, "a")} ${sentence(40, "b")}`;
    const out = clampWords(text);
    expect(out.endsWith("bitti.")).toBe(true);
    expect(wordCount(out)).toBe(40);
  });
  it("ignores an early sentence end and cuts on a word instead", () => {
    const text = `${sentence(5, "a")} ${Array.from({ length: 100 }, (_, i) => `b${i}`).join(" ")}`;
    const out = clampWords(text);
    expect(out.endsWith("…")).toBe(true);
    expect(wordCount(out)).toBeLessThanOrEqual(KISA_WORDS);
  });
});
