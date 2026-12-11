import { beforeEach, describe, expect, it } from "vitest";
import { fastTierDelayMs, resetFastTier } from "../../src/modules/ingest/fast-tier";

const on = { ADA_FAST_TIER: "1" };
const base = { feedId: "f1", intervalMin: 30, weight: 0.9, kind: "agency", hadNew: false };
const exact = () => 0.5; // zero jitter

beforeEach(() => resetFastTier());

describe("ingest fast tier", () => {
  it("is off under NODE_ENV=test unless forced, and off for ordinary sources", () => {
    expect(fastTierDelayMs(base, exact, { NODE_ENV: "test" })).toBeNull();
    expect(fastTierDelayMs({ ...base, weight: 0.5, kind: "portal" }, exact, on)).toBeNull();
    expect(fastTierDelayMs({ ...base, kind: "blog", weight: 0.95 }, exact, on)).toBeNull();
  });

  it("polls top sources every ~90 s while they publish and backs off towards 5 minutes when quiet", () => {
    expect(fastTierDelayMs({ ...base, hadNew: true }, exact, on)).toBe(90_000);
    const quiet = [1, 2, 3, 4, 5].map(() => fastTierDelayMs(base, exact, on));
    expect(quiet[0]).toBe(135_000);
    expect(quiet[1]).toBe(202_500);
    expect(quiet[2]).toBe(300_000); // capped
    expect(quiet[4]).toBe(300_000);
    expect(fastTierDelayMs({ ...base, hadNew: true }, exact, on)).toBe(90_000); // new item resets
  });

  it("never polls faster than the configured interval allows and honours the feed cap", () => {
    expect(
      fastTierDelayMs({ ...base, intervalMin: 5, hadNew: true }, exact, {
        ...on,
        ADA_FAST_TIER_MAX_SEC: "120",
      }),
    ).toBe(90_000);
    resetFastTier();
    expect(
      fastTierDelayMs({ ...base, feedId: "a" }, exact, { ...on, ADA_FAST_TIER_MAX_FEEDS: "1" }),
    ).not.toBeNull();
    expect(
      fastTierDelayMs({ ...base, feedId: "b" }, exact, { ...on, ADA_FAST_TIER_MAX_FEEDS: "1" }),
    ).toBeNull();
  });
});
