import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { colors } from "@ada/tokens";
import { describe, expect, it } from "vitest";
import {
  addRead,
  briefProgress,
  cleanTitle,
  continueList,
  dailyBrief,
  forYouPicks,
  isReadablePath,
  localDay,
  type ReadEntry,
} from "../src/components/retention/brief-math";
import { chunkForSpeech } from "../src/components/story/ReadAloudButton";
import { shouldShowWelcome } from "../src/features/onboarding/welcome";
import { easyCopyEn, easyCopyTr } from "../src/features/settings/easy-copy";
import {
  contrastRatio,
  DEFAULT_EASY,
  EASY_COOKIE,
  EASY_MAX_SCALE,
  EASY_MIN_TAP,
  EASY_SCALES,
  type EasyPrefs,
  easyAttrs,
  easyFromCookieHeader,
  easyHeadlineScale,
  easyInitScript,
  easyTapTarget,
  easyTextScale,
  mixHex,
  normalizeEasy,
  parseEasy,
  serializeEasy,
  serializeEasyCookie,
} from "../src/features/settings/easy-mode";

const css = readFileSync(new URL("../src/styles/easy.css", import.meta.url), "utf8");

describe("Kolay mod: preference persistence (cookie)", () => {
  it("round-trips every combination", () => {
    for (const enabled of [true, false])
      for (const scale of EASY_SCALES)
        for (const contrast of [true, false])
          for (const readAloud of [true, false]) {
            const p: EasyPrefs = { enabled, scale, contrast, readAloud };
            expect(parseEasy(serializeEasy(p))).toEqual(p);
          }
  });
  it("garbage means off with defaults, never a throw", () => {
    for (const bad of [null, undefined, "", "x", "%E0%A4%A"]) {
      const p = parseEasy(bad as string);
      expect(p.enabled).toBe(false);
      expect(EASY_SCALES).toContain(p.scale);
    }
    expect(EASY_SCALES).toContain(parseEasy("1:9:2:z").scale); // unknown scale falls back to 1.25
    expect(parseEasy("0:1.5:1:1").enabled).toBe(false);
    expect(normalizeEasy({ scale: 3 as never }).scale).toBe(1.25);
  });
  it("reads the cookie out of a Cookie header and writes a 1-year SameSite=Lax cookie", () => {
    const p: EasyPrefs = { enabled: true, scale: 1.5, contrast: true, readAloud: false };
    expect(easyFromCookieHeader(`a=1; ${EASY_COOKIE}=${serializeEasy(p)}; b=2`)).toEqual(p);
    expect(easyFromCookieHeader("a=1")).toEqual(DEFAULT_EASY);
    const c = serializeEasyCookie(p);
    expect(c).toContain("Max-Age=31536000");
    expect(c).toContain("SameSite=Lax");
    expect(c).not.toMatch(/HttpOnly/); // the pre-paint script must read it
  });
  it("sets html attributes only when the mode is on", () => {
    expect(easyAttrs(DEFAULT_EASY)).toEqual({});
    expect(easyAttrs({ enabled: true, scale: 1.75, contrast: false, readAloud: true })).toEqual({
      "data-easy": "1",
      "data-easy-scale": "1.75",
      "data-easy-read": "1",
    });
  });
  it("the static pre-paint script produces the same attributes as the helper", () => {
    for (const p of [
      { enabled: true, scale: 1.5, contrast: true, readAloud: true },
      { enabled: true, scale: 1.25, contrast: false, readAloud: false },
      { enabled: true, scale: 1.75, contrast: true, readAloud: false },
      { enabled: false, scale: 1.5, contrast: true, readAloud: true },
    ] as EasyPrefs[]) {
      const attrs: Record<string, string> = {};
      const doc = {
        cookie: `${EASY_COOKIE}=${serializeEasy(p)}`,
        documentElement: { setAttribute: (k: string, v: string) => (attrs[k] = v) },
      };
      runInNewContext(easyInitScript, { document: doc, decodeURIComponent });
      expect(attrs).toEqual(easyAttrs(p));
    }
  });
});

describe("Kolay mod: size and target maths", () => {
  it("offers 1.25x, 1.5x and 1.75x; headlines grow gentler than body", () => {
    expect([...EASY_SCALES]).toEqual([1.25, 1.5, 1.75]);
    for (const s of EASY_SCALES) {
      expect(easyHeadlineScale(s)).toBeLessThan(s);
      expect(easyHeadlineScale(s)).toBeGreaterThan(1);
      expect(easyTextScale({ ...DEFAULT_EASY, enabled: true, scale: s })).toBe(s);
    }
    expect(Math.max(...EASY_SCALES)).toBeLessThanOrEqual(EASY_MAX_SCALE);
    expect(easyTextScale(DEFAULT_EASY)).toBe(1);
  });
  it("lifts tap targets to 56 px only when on", () => {
    const on = { ...DEFAULT_EASY, enabled: true };
    expect(EASY_MIN_TAP).toBeGreaterThanOrEqual(56);
    expect(easyTapTarget(44, on)).toBe(56);
    expect(easyTapTarget(72, on)).toBe(72);
    expect(easyTapTarget(44, DEFAULT_EASY)).toBe(44);
  });
  it("easy.css really sets the 56 px target, the scales, no motion and no colour literals", () => {
    expect(css).toMatch(/--ada-easy-tap: 56px/);
    for (const s of ["1.25", "1.5", "1.75"]) expect(css).toContain(`--ada-easy-scale: ${s}`);
    expect(css).toMatch(/animation: none !important/);
    expect(css).toMatch(/transition: none !important/);
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/\b(left|right|margin-left|margin-right|padding-left|padding-right)\s*:/);
  });
});

describe("Kolay mod: high-contrast ink is AAA in both themes", () => {
  const pct = (name: string) => {
    const m = css.match(new RegExp(`--ada-${name}: color-mix\\(in srgb, var\\(--ada-[a-z-]+\\) (\\d+)%`));
    expect(m, name).toBeTruthy();
    return Number(m?.[1]) / 100;
  };
  for (const theme of ["light", "dark"] as const) {
    const c = colors[theme];
    it(`${theme}: text roles reach 7:1 on page and card, borders 3:1`, () => {
      const bgs = [c.bg, c.surface];
      const text2 = c.text2; // --ada-text-3 -> --ada-text-2
      const brand = c.brandHover; // --ada-brand -> --ada-brand-hover
      const breaking = mixHex(c.breaking, c.text1, pct("breaking"));
      const success = mixHex(c.success, c.text1, pct("success"));
      const info = mixHex(c.info, c.text1, pct("info"));
      const accent = mixHex(c.accentText, c.text1, pct("accent-text"));
      const warning = c.text1; // --ada-warning -> --ada-text-1
      for (const [name, ink] of Object.entries({
        text1: c.text1,
        text2,
        brand,
        breaking,
        success,
        info,
        accent,
        warning,
      }))
        for (const bg of bgs) expect(contrastRatio(ink, bg), `${name} on ${bg}`).toBeGreaterThanOrEqual(7);
      const border = mixHex(c.text2, c.bg, 0.65);
      expect(css).toMatch(/--ada-border: color-mix\(in srgb, var\(--ada-text-2\) 65%, var\(--ada-bg\)\)/);
      expect(contrastRatio(border, c.bg)).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(c.text2, c.bg)).toBeGreaterThanOrEqual(3);
    });
  }
});

describe("retention maths (web copy of the mobile logic)", () => {
  const s = (id: string) => ({ shortId: id });
  const NOW = new Date("2026-12-01T10:00:00Z");
  it("daily brief progress counts today's reads only", () => {
    const brief = dailyBrief([
      [s("a"), s("b")],
      [s("b"), s("c"), s("d")],
      [s("e"), s("f")],
    ]);
    expect(brief.map((x) => x.shortId)).toEqual(["a", "b", "c", "d", "e"]);
    const p = briefProgress(
      brief,
      [
        { shortId: "a", at: "2026-12-01T08:00:00Z" },
        { shortId: "b", at: "2026-11-30T08:00:00Z" },
      ],
      NOW,
    );
    expect(p).toMatchObject({ done: 1, remaining: 4, nextId: "b" });
    expect(localDay("2026-12-01T22:30:00Z")).toBe("2026-12-02");
  });
  it("continue and for-you shelves", () => {
    const h = [
      { shortId: "a", at: "2026-12-01T09:00:00Z" },
      { shortId: "a", at: "2026-12-01T07:00:00Z" },
      { shortId: "b", at: "2026-11-20T00:00:00Z" },
    ];
    expect(continueList(h, NOW).map((x) => x.shortId)).toEqual(["a"]);
    expect(forYouPicks([s("a"), s("b"), s("c")], [s("a")]).map((x) => x.shortId)).toEqual(["b", "c"]);
  });
  it("read log: only story/article pages count, newest first, capped, titles cleaned", () => {
    expect(isReadablePath("/haber/magusa-lefkosa-yolunda-olumlu-kaza-c7mmu10h")).toBe(true);
    expect(isReadablePath("/en/gundem/magusa-lefkosa-yolunda-olumlu-kaza-nu2kzauy")).toBe(true);
    for (const p of ["/", "/rehber", "/arama", "/ayarlar", "/arsiv/2026/12/01", "/konu/saglik", "/kisa"])
      expect(isReadablePath(p)).toBe(false);
    let log: ReadEntry[] = [];
    for (let i = 0; i < 40; i++)
      log = addRead(log, { path: `/haber/x-${i}`, title: "t", at: "2026-12-01T00:00:00Z" });
    log = addRead(log, { path: "/haber/x-39", title: "again", at: "2026-12-01T01:00:00Z" });
    expect(log).toHaveLength(30);
    expect(log[0]?.title).toBe("again");
    expect(cleanTitle("Başlık | Ada", "Ada")).toBe("Başlık");
    expect(cleanTitle("Başlık", "Ada")).toBe("Başlık");
  });
  it("first-run card never shows during load, only after a scroll or six calm seconds, and once", () => {
    expect(shouldShowWelcome({ welcomed: false, scrolledPx: 0, msSinceLoad: 1500 })).toBe(false);
    expect(shouldShowWelcome({ welcomed: false, scrolledPx: 400, msSinceLoad: 1500 })).toBe(true);
    expect(shouldShowWelcome({ welcomed: false, scrolledPx: 0, msSinceLoad: 6500 })).toBe(true);
    expect(shouldShowWelcome({ welcomed: true, scrolledPx: 900, msSinceLoad: 9000 })).toBe(false);
  });
  it("read-aloud splits into short sentences", () => {
    expect(chunkForSpeech("Bir. İki burada! Üç?", 40)).toEqual(["Bir.", "İki burada!", "Üç?"]);
    expect(chunkForSpeech("x".repeat(500)).every((c) => c.length <= 220)).toBe(true);
    expect(chunkForSpeech("  ")).toEqual([]);
  });
});

describe("copy", () => {
  it("English has every Turkish key and the key words are plain", () => {
    expect(Object.keys(easyCopyEn).sort()).toEqual(Object.keys(easyCopyTr).sort());
    expect(easyCopyTr.lead).toBe("Yazıları büyüt, ekranı sadeleştir");
    expect(easyCopyTr.tabHome).toBe("Ana sayfa");
    expect(easyCopyTr.todayLeft).toContain("haber kaldı");
  });
});
