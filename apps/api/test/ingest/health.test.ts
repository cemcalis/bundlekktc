import { describe, expect, it } from "vitest";
import { MAX_BACKOFF_MS, nextDelayMs, withJitter } from "../../src/modules/ingest/health";

describe("backoff", () => {
  const mid = () => 0.5;
  it("uses the interval when healthy", () => expect(nextDelayMs(30, 0, mid)).toBe(30 * 60_000));
  it("doubles per failure and caps at 6 h", () => {
    expect(nextDelayMs(30, 1, mid)).toBe(60 * 60_000);
    expect(nextDelayMs(30, 2, mid)).toBe(120 * 60_000);
    expect(nextDelayMs(30, 20, mid)).toBe(MAX_BACKOFF_MS);
  });
  it("jitter stays within 10 percent", () => {
    expect(withJitter(1000, () => 0)).toBe(900);
    expect(withJitter(1000, () => 1)).toBe(1100);
  });
});
