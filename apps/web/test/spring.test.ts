import { glass, motion, springAt, springEasing } from "@ada/tokens";
import { describe, expect, it } from "vitest";

describe("spring sampler", () => {
  it("starts at 0, ends at 1 and settles within 1.5 s for every web spring", () => {
    for (const p of Object.values(motion.webSpring)) {
      const e = springEasing(p);
      expect(e.easing.startsWith("linear(0,")).toBe(true);
      expect(e.easing.endsWith(", 1)")).toBe(true);
      expect(e.duration).toBeGreaterThan(100);
      expect(e.duration).toBeLessThan(1500);
    }
  });
  it("snappy never overshoots, liquid and bouncy do", () => {
    expect(springEasing(motion.webSpring.snappy).overshoot).toBe(0);
    expect(springEasing(motion.webSpring.liquid).overshoot).toBeGreaterThan(0.1);
    expect(springEasing(motion.webSpring.bouncy).overshoot).toBeGreaterThan(0.05);
  });
  it("is the unit-step response of a damped oscillator", () => {
    const p = motion.webSpring.soft;
    expect(springAt(p, 0)).toBeCloseTo(0, 5);
    expect(springAt(p, 5)).toBeCloseTo(1, 3);
  });
});

describe("glass tokens", () => {
  it("keeps tints translucent and fallbacks opaque hex", () => {
    for (const th of ["light", "dark"] as const) {
      for (const k of ["thin", "regular", "thick", "bar", "onImage"] as const) {
        expect(glass[th][k].a).toBeGreaterThan(0.4);
        expect(glass[th][k].a).toBeLessThan(1);
      }
      for (const k of ["solid", "solidThick", "solidBar", "solidOnImage"] as const)
        expect(glass[th][k]).toMatch(/^#[0-9A-F]{6}$/i);
    }
  });
});
