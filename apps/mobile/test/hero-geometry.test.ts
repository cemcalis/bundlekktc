import { describe, expect, it } from "vitest";
import { coverSize, heroGeometry } from "../src/lib/motion/matched-geometry";

const target = { x: 0, y: 0, width: 390, height: 344 };
const origin = { x: 20, y: 500, width: 350, height: 197, at: 0 };

describe("hero matched geometry", () => {
  it("coverSize crops like contentFit=cover", () => {
    expect(coverSize(100, 100, 2)).toEqual({ width: 200, height: 100 });
    expect(coverSize(100, 100, 0.5)).toEqual({ width: 100, height: 200 });
  });

  for (const ar of [16 / 9, 4 / 3, 3 / 4, 1]) {
    it(`start frame shows the image at the origin cover size, centred on the origin (aspect ${ar.toFixed(2)})`, () => {
      const g = heroGeometry(origin, target, ar);
      // outer scale a0/b0, inner counter-scale su/a0 and su/b0 => net scale su on both axes (no stretch)
      const net = { x: g.a0 * (g.su / g.a0), y: g.b0 * (g.su / g.b0) };
      expect(net.x).toBeCloseTo(net.y, 10);
      const shown = { w: g.cover.width * g.su, h: g.cover.height * g.su };
      const want = coverSize(origin.width, origin.height, ar);
      expect(shown.w).toBeCloseTo(want.width, 6);
      expect(shown.h).toBeCloseTo(want.height, 6);
      // visible window = target box scaled by (a0, b0) = the origin box
      expect(target.width * g.a0).toBeCloseTo(origin.width, 6);
      expect(target.height * g.b0).toBeCloseTo(origin.height, 6);
      expect(g.dx).toBeCloseTo(origin.x + origin.width / 2 - target.width / 2, 6);
    });
    it(`end frame is the plain cover of the target (aspect ${ar.toFixed(2)})`, () => {
      const g = heroGeometry(origin, target, ar);
      const want = coverSize(target.width, target.height, ar);
      expect(g.cover.width).toBeCloseTo(want.width, 6);
      expect(g.cover.height).toBeCloseTo(want.height, 6);
    });
  }
});
