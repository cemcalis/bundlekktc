import { nativeColors } from "@ada/tokens";
import { describe, expect, it } from "vitest";
import { contrast } from "../src/theme/glass-math";
import {
  AAA,
  DEFAULT_SENIOR,
  highContrastColors,
  liftContrast,
  normalizeSenior,
  SENIOR_MAX_TOTAL_SCALE,
  SENIOR_MIN_TAP,
  SENIOR_SCALES,
  type SeniorPrefs,
  seniorEffectiveScale,
  seniorFontCap,
  seniorTabVisible,
  seniorTapTarget,
  seniorTextScale,
  shouldSuggestSenior,
} from "../src/theme/senior";

const on = (scale: SeniorPrefs["scale"]): SeniorPrefs => ({ ...DEFAULT_SENIOR, enabled: true, scale });

describe("senior mode: prefs persistence", () => {
  it("round-trips through JSON (what AsyncStorage does)", () => {
    const p: SeniorPrefs = { enabled: true, scale: 1.75, highContrast: false, readAloud: false };
    expect(normalizeSenior(JSON.parse(JSON.stringify(p)))).toEqual(p);
  });
  it("falls back to defaults for garbage and never throws", () => {
    for (const bad of [null, undefined, 3, "x", [], { scale: 9, enabled: "yes" }]) {
      const n = normalizeSenior(bad);
      expect(n.enabled).toBe(false);
      expect(SENIOR_SCALES).toContain(n.scale);
    }
  });
  it("keeps partial saved objects and fills the rest", () => {
    expect(normalizeSenior({ enabled: true })).toEqual({ ...DEFAULT_SENIOR, enabled: true });
    expect(normalizeSenior({ enabled: true, scale: 1.5 }).scale).toBe(1.5);
  });
  it("is off by default (normal app untouched)", () => {
    expect(DEFAULT_SENIOR.enabled).toBe(false);
    expect(seniorTextScale(DEFAULT_SENIOR)).toBe(1);
    expect(seniorTapTarget(44, DEFAULT_SENIOR)).toBe(44);
  });
});

describe("senior mode: text scale math", () => {
  it("offers exactly 1.25x, 1.5x, 1.75x", () => {
    expect([...SENIOR_SCALES]).toEqual([1.25, 1.5, 1.75]);
    for (const s of SENIOR_SCALES) expect(seniorTextScale(on(s))).toBe(s);
  });
  it("caps OS scaling so scale x OS stays within the ceiling", () => {
    for (const s of SENIOR_SCALES) {
      const cap = seniorFontCap(on(s));
      expect(cap).toBeGreaterThanOrEqual(1);
      expect(s * cap).toBeLessThanOrEqual(SENIOR_MAX_TOTAL_SCALE + 0.02);
    }
  });
  it("survives 200 % Dynamic Type without exceeding the ceiling", () => {
    for (const s of SENIOR_SCALES) {
      expect(seniorEffectiveScale(on(s), 2)).toBeLessThanOrEqual(SENIOR_MAX_TOTAL_SCALE + 0.02);
      // and it never shrinks below the chosen in-app size
      expect(seniorEffectiveScale(on(s), 0.8)).toBeGreaterThanOrEqual(s);
    }
  });
  it("the in-app steps stay clearly distinct", () => {
    const a = seniorEffectiveScale(on(1.25), 1);
    const b = seniorEffectiveScale(on(1.5), 1);
    const c = seniorEffectiveScale(on(1.75), 1);
    expect(b).toBeGreaterThan(a);
    expect(c).toBeGreaterThan(b);
  });
});

describe("senior mode: tap targets, tabs, suggestion", () => {
  it("raises small targets to 56 and leaves big ones alone", () => {
    expect(SENIOR_MIN_TAP).toBeGreaterThanOrEqual(56);
    expect(seniorTapTarget(44, on(1.25))).toBe(SENIOR_MIN_TAP);
    expect(seniorTapTarget(72, on(1.25))).toBe(72);
  });
  it("shows only 3-4 big tabs when on, all tabs when off", () => {
    const routes = ["index", "rehber", "kesfet", "kisa", "ara", "ben"];
    expect(routes.filter((r) => seniorTabVisible(r, on(1.25)))).toEqual(["index", "rehber", "ara", "ben"]);
    expect(routes.filter((r) => seniorTabVisible(r, DEFAULT_SENIOR))).toEqual(routes);
  });
  it("suggests Kolay mod when the system text is already large", () => {
    expect(shouldSuggestSenior(1)).toBe(false);
    expect(shouldSuggestSenior(1.3)).toBe(true);
    expect(shouldSuggestSenior(2)).toBe(true);
  });
});

describe("senior mode: high-contrast palette is AAA", () => {
  for (const scheme of ["light", "dark"] as const) {
    const base = nativeColors[scheme] as unknown as Record<string, string>;
    const hc = highContrastColors(base, scheme);
    it(`${scheme}: all text roles reach 7:1 on page and card`, () => {
      for (const key of [
        "text1",
        "text2",
        "text3",
        "brand",
        "accentText",
        "breaking",
        "success",
        "warning",
        "info",
      ]) {
        for (const bg of ["bg", "surface"]) {
          expect(contrast(hc[key] as string, hc[bg] as string), `${key} on ${bg}`).toBeGreaterThanOrEqual(
            AAA,
          );
        }
      }
    });
    it(`${scheme}: on-colour pairs and borders`, () => {
      expect(contrast(hc.brandSoftText as string, hc.brandSoft as string)).toBeGreaterThanOrEqual(AAA);
      expect(contrast(hc.brandContrast as string, hc.brand as string)).toBeGreaterThanOrEqual(AAA);
      expect(contrast(hc.border as string, hc.bg as string)).toBeGreaterThanOrEqual(3);
      expect(contrast(hc.focusRing as string, hc.bg as string)).toBeGreaterThanOrEqual(3);
    });
    it(`${scheme}: leaves surfaces and unrelated tokens alone`, () => {
      expect(hc.bg).toBe(base.bg);
      expect(hc.surface).toBe(base.surface);
      expect(hc.overlay).toBe(base.overlay);
    });
  }
  it("liftContrast picks the first passing candidate, else the strongest", () => {
    const white = nativeColors.light.surface;
    const ink = nativeColors.light.text1;
    expect(liftContrast([white, ink], [white], AAA)).toBe(ink);
    expect(liftContrast([ink, white], [white], AAA)).toBe(ink);
    expect(liftContrast([white, nativeColors.light.bg], [white], AAA)).toBe(nativeColors.light.bg);
  });
});
