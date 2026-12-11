import { describe, expect, it } from "vitest";
import { routeForPayload } from "../src/features/push/route";
import { pushStrings } from "../src/features/strings/push";

describe("push payload routing (inbox rows and notification taps share it)", () => {
  it("maps a site story URL from the server payload to the story route", () => {
    expect(routeForPayload({ path: "https://adahaber.example/haber/2rjfrg5m" })).toBe("/story/2rjfrg5m");
  });
  it("prefers the explicit URL, falls back to shortId, then to nothing", () => {
    expect(routeForPayload({ url: "/ozet", shortId: "abc12345" })).toBe("/digest");
    expect(routeForPayload({ shortId: "abc12345" })).toBe("/story/abc12345");
    expect(routeForPayload({})).toBeNull();
    expect(routeForPayload(undefined)).toBeNull();
  });
});

describe("push strings", () => {
  it("has Turkish and English for every key and keeps the same placeholders", () => {
    for (const [key, [tr, en]] of Object.entries(pushStrings)) {
      expect(tr.length, key).toBeGreaterThan(0);
      expect(en.length, key).toBeGreaterThan(0);
      const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
      expect(ph(tr), key).toBe(ph(en));
    }
  });
});
