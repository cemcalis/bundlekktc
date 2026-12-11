import { nativeColors } from "@ada/tokens";
import { describe, expect, it } from "vitest";
import { AURA_ALPHA, CONTROL_ALPHA, contrast, LITE_ALPHA, over } from "../src/theme/glass-math";

/**
 * `lite` glass and control fills only ever sit on a known backdrop: the screen `bg` plus an Aura wash
 * (tint at AURA_ALPHA, accent at 0.55x). The worst case is the strongest wash of any tint.
 */
const schemes = ["light", "dark"] as const;

function backdrops(sc: "light" | "dark") {
  const c = nativeColors[sc];
  const a = AURA_ALPHA[sc];
  const tints = [c.brand, c.accent, c.info, c.success];
  const out = [c.bg];
  for (const t of tints) {
    const top = over(t, a, c.bg);
    out.push(top, over(c.accent, a * 0.55, top));
  }
  return out;
}

describe("lite glass on Aura", () => {
  for (const sc of schemes) {
    const c = nativeColors[sc];
    for (const ink of ["text1", "text2", "text3", "brand"] as const) {
      it(`${sc}: ${ink} on a lite card is AA over every Aura backdrop`, () => {
        for (const bd of backdrops(sc)) {
          const card = over(c.surfaceRaised, LITE_ALPHA[sc], bd);
          expect(contrast(card, c[ink])).toBeGreaterThanOrEqual(4.5);
        }
      });
    }
    it(`${sc}: text1/text2 on control fills (keys, tiles) is AA over every Aura backdrop`, () => {
      for (const bd of backdrops(sc)) {
        const fill = over(c.surfaceRaised, CONTROL_ALPHA[sc], bd);
        expect(contrast(fill, c.text1)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(fill, c.text2)).toBeGreaterThanOrEqual(4.5);
      }
    });
    it(`${sc}: unused Kelime key (text1 at 8% over a lite panel) keeps text1 AA`, () => {
      for (const bd of backdrops(sc)) {
        const panel = over(c.surfaceRaised, LITE_ALPHA[sc], bd);
        const key = over(c.text1, 0.08, panel);
        expect(contrast(key, c.text1)).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});
