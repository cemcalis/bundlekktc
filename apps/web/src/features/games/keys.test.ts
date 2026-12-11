import { describe, expect, it } from "vitest";
import { keyToLetter } from "./keys";

describe("keyToLetter", () => {
  it("maps Turkish keys to Turkish letters", () => {
    expect(keyToLetter("ı", true)).toBe("ı");
    expect(keyToLetter("İ", true)).toBe("i");
    expect(keyToLetter("ğ", false)).toBe("ğ");
    expect(keyToLetter("Ş", true)).toBe("ş");
  });
  it("treats a shifted I as dotless only on a Turkish page", () => {
    expect(keyToLetter("I", true)).toBe("ı");
    expect(keyToLetter("I", false)).toBe("i");
    expect(keyToLetter("i", true)).toBe("i");
  });
  it("ignores control keys and foreign letters", () => {
    expect(keyToLetter("Enter", true)).toBeNull();
    expect(keyToLetter("q", true)).toBeNull();
    expect(keyToLetter("1", true)).toBeNull();
  });
});
