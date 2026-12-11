import { describe, expect, it } from "vitest";
import { growthEntries } from "@/features/growth/entries";
import { surfaceOf } from "@/features/growth/surface";

describe("growth surfaces", () => {
  it("keeps prompts away from quiet screens", () => {
    expect(surfaceOf("/")).toBe("home");
    expect(surfaceOf("/story/ab-123")).toBe("story");
    expect(surfaceOf("/onboarding")).toBe("onboarding");
    expect(surfaceOf("/ben")).toBe("settings");
    expect(surfaceOf("/account")).toBe("settings");
    expect(surfaceOf("/widget-guide")).toBe("settings");
    expect(surfaceOf("/kisa")).toBe("immersive");
    expect(surfaceOf("/reader/x")).toBe("immersive");
    expect(surfaceOf("/games/esle")).toBe("immersive");
    expect(surfaceOf("/ara")).toBe("search");
    expect(surfaceOf("/whatever")).toBe("other");
  });
});

describe("growth copy", () => {
  it("has tr and en for every key and no pressure words", () => {
    const bad = /\b(son şans|acele|hemen|kaçırma|only today|last chance|hurry|don't miss|miss out)\b/i;
    for (const [k, [tr, en]] of Object.entries(growthEntries)) {
      expect(tr.length, k).toBeGreaterThan(0);
      expect(en.length, k).toBeGreaterThan(0);
      expect(bad.test(tr) || bad.test(en), k).toBe(false);
      const ph = (x: string) =>
        [...x.matchAll(/\{(\w+)\}/g)]
          .map((m) => m[1])
          .sort()
          .join();
      expect(ph(tr), k).toBe(ph(en));
    }
  });
});
