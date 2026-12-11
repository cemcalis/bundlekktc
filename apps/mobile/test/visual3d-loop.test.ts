import { describe, expect, it } from "vitest";
import { canLoop } from "../src/features/visual3d/loop-policy";

const ok = { reduced: false, senior: false, os: "ios", api: "27.2" };
describe("canLoop", () => {
  it("plays on iOS and on Android 30+", () => {
    expect(canLoop(ok)).toBe(true);
    expect(canLoop({ ...ok, os: "android", api: 34 })).toBe(true);
  });
  it("stays still for Reduce Motion, Kolay mod, old Android and other platforms", () => {
    expect(canLoop({ ...ok, reduced: true })).toBe(false);
    expect(canLoop({ ...ok, senior: true })).toBe(false);
    expect(canLoop({ ...ok, os: "android", api: 29 })).toBe(false);
    expect(canLoop({ ...ok, os: "web" })).toBe(false);
  });
});
