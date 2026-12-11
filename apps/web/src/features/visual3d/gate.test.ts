import { describe, expect, it } from "vitest";
import { gate3D } from "./gate";
import { eulerMat3 } from "./scene";

const base = {
  reducedMotion: false,
  moreContrast: false,
  saveData: false,
  easy: false,
  batteryLow: false,
  hidden: false,
};

describe("gate3D", () => {
  it("allows a normal device", () => expect(gate3D({ ...base, deviceMemory: 8 })).toEqual({ ok: true }));
  it("allows browsers that do not report memory", () => expect(gate3D(base).ok).toBe(true));
  it.each([
    [{ easy: true }, "easy-mode"],
    [{ reducedMotion: true }, "reduced-motion"],
    [{ moreContrast: true }, "more-contrast"],
    [{ saveData: true }, "save-data"],
    [{ deviceMemory: 2 }, "low-memory"],
    [{ batteryLow: true }, "battery-saver"],
  ])("refuses %j", (patch, reason) => expect(gate3D({ ...base, ...patch })).toEqual({ ok: false, reason }));
});

describe("eulerMat3", () => {
  it("is identity for zero angles and orthonormal otherwise", () => {
    for (const [i, v] of Array.from(eulerMat3(0, 0, 0)).entries())
      expect(v).toBeCloseTo(i % 4 === 0 ? 1 : 0, 6);
    const m = eulerMat3(0.4, -0.7, 1.1);
    const dot = (a: number, b: number) => m[a] * m[b] + m[a + 1] * m[b + 1] + m[a + 2] * m[b + 2];
    expect(dot(0, 0)).toBeCloseTo(1, 5);
    expect(dot(0, 3)).toBeCloseTo(0, 5);
    expect(dot(3, 6)).toBeCloseTo(0, 5);
  });
});
