import { nativeColors } from "@ada/tokens";
import { describe, expect, it } from "vitest";
import {
  contrast,
  type GlassMode,
  type GlassTier,
  over,
  WASH,
  washAlpha,
  withAlpha,
  worstCaseContrast,
} from "../src/theme/glass-math";

const BLACK = "#000000";
const WHITE = "#FFFFFF";
const schemes = ["light", "dark"] as const;

describe("glass maths", () => {
  it("withAlpha builds 8-digit hex", () => {
    expect(withAlpha("#0A5F78", 0.5)).toBe("#0A5F7880");
    expect(withAlpha("#0A5F78", 1)).toBe("#0A5F78ff");
    expect(withAlpha("0A5F78", 0)).toBe("#0A5F7800");
  });

  it("over() composites on an opaque backdrop", () => {
    expect(over("#FFFFFF", 0.5, "#000000")).toBe("#808080");
    expect(over("#102030", 1, "#FFFFFF")).toBe("#102030");
  });

  it("alphas grow from liquid to blur to solid for every tier", () => {
    for (const tier of ["text", "icon", "image"] as GlassTier[]) {
      for (const sc of schemes) {
        expect(WASH.liquid[tier][sc]).toBeLessThan(WASH.blur[tier][sc]);
        expect(WASH.blur[tier][sc]).toBeLessThan(WASH.solid[tier][sc]);
      }
    }
  });
});

describe("glass legibility over the worst possible backdrop", () => {
  const modes: GlassMode[] = ["blur", "solid"];
  for (const sc of schemes) {
    const c = nativeColors[sc];
    for (const mode of modes) {
      for (const ink of ["text1", "text2", "brand"] as const) {
        it(`${mode}/${sc}: ${ink} text on a text-tier wash is AA over black and white`, () => {
          const r = worstCaseContrast(c.surfaceRaised, washAlpha(mode, "text", sc), c[ink], sc, BLACK, WHITE);
          expect(r).toBeGreaterThanOrEqual(4.5);
        });
      }
      it(`${mode}/${sc}: icon-tier wash gives text1 icons >= 3:1`, () => {
        const r = worstCaseContrast(c.surfaceRaised, washAlpha(mode, "icon", sc), c.text1, sc, BLACK, WHITE);
        expect(r).toBeGreaterThanOrEqual(3);
      });
      it(`${mode}/${sc}: image-tier wash keeps white ink AA over white photos`, () => {
        const wash = over(nativeColors.dark.bg, washAlpha(mode, "image", sc), WHITE);
        expect(contrast(wash, nativeColors.light.surface)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});

describe("Aura backdrop (text sits directly on it)", () => {
  it("keeps text1/text2 AA over the strongest pool of brand and accent", () => {
    for (const sc of schemes) {
      const c = nativeColors[sc];
      const a = sc === "dark" ? 0.22 : 0.14;
      for (const hue of [c.brand, c.accent]) {
        const bg = over(hue, a, c.bg);
        expect(contrast(c.text1, bg)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(c.text2, bg)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
