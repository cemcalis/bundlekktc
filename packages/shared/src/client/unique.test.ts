import { describe, expect, it } from "vitest";
import { uniqueById } from "./unique";

describe("uniqueById", () => {
  it("keeps the first occurrence and the order", () => {
    expect(
      uniqueById([
        { id: "a", n: 1 },
        { id: "b", n: 2 },
        { id: "a", n: 3 },
      ]),
    ).toEqual([
      { id: "a", n: 1 },
      { id: "b", n: 2 },
    ]);
  });
  it("returns the same array when nothing repeats and [] for nullish", () => {
    const xs = [{ id: "a" }, { id: "b" }];
    expect(uniqueById(xs)).toBe(xs);
    expect(uniqueById(undefined)).toEqual([]);
  });
});
