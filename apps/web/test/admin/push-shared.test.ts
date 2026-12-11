import { describe, expect, it } from "vitest";
import { fmtLag, pct } from "@/features/admin/screens/PushShared";

describe("push studio helpers", () => {
  it("formats latency in the language of the console", () => {
    expect(fmtLag(null, "tr")).toBe("-");
    expect(fmtLag(42_000, "tr")).toBe("42 sn");
    expect(fmtLag(42_000, "en")).toBe("42 s");
    expect(fmtLag(150_000, "tr")).toBe("2,5 dk");
    expect(fmtLag(150_000, "en")).toBe("2.5 min");
    expect(fmtLag(3 * 3_600_000, "en")).toBe("3 h");
  });
  it("open rate is a percentage with one decimal and never divides by zero", () => {
    expect(pct(1, 3)).toBe("33.3%");
    expect(pct(0, 0)).toBe("-");
  });
});
