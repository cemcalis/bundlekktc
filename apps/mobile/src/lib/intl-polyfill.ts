/**
 * Hermes on Android (Expo Go) ships without Intl.PluralRules, which @ada/shared's ICU-lite formatter needs.
 * Minimal CLDR cardinal rules for the supported locales; a no-op wherever the platform has the real thing.
 */
type Rule = "zero" | "one" | "two" | "few" | "many" | "other";

export function pluralRule(locale: string, n: number): Rule {
  const lang = locale.split("-")[0]?.toLowerCase() ?? "en";
  const i = Math.floor(Math.abs(n));
  const int = Number.isInteger(n);
  switch (lang) {
    case "ru": {
      if (!int) return "other";
      const m10 = i % 10;
      const m100 = i % 100;
      if (m10 === 1 && m100 !== 11) return "one";
      if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return "few";
      return "many";
    }
    case "ar": {
      if (!int) return "other";
      const m100 = i % 100;
      if (i === 0) return "zero";
      if (i === 1) return "one";
      if (i === 2) return "two";
      if (m100 >= 3 && m100 <= 10) return "few";
      if (m100 >= 11) return "many";
      return "other";
    }
    case "fr":
      return i === 0 || i === 1 ? "one" : "other";
    default:
      // en, tr, de, el, fa: "one" for exactly 1
      return n === 1 ? "one" : "other";
  }
}

const g = globalThis as unknown as { Intl?: { PluralRules?: unknown } };
if (g.Intl && typeof g.Intl.PluralRules !== "function") {
  class PluralRulesPolyfill {
    private readonly locale: string;
    constructor(locale?: string | string[]) {
      this.locale = (Array.isArray(locale) ? locale[0] : locale) ?? "en";
    }
    select(n: number): Rule {
      return pluralRule(this.locale, n);
    }
  }
  g.Intl.PluralRules = PluralRulesPolyfill;
}

/**
 * Hermes on Android (Expo Go) also lacks Intl.RelativeTimeFormat (used for non-Turkish relative times).
 * Short phrases per supported language: [now, minutes, hours, days] with {n}; future times fall back to "in {n}".
 */
const REL: Record<string, [string, string, string, string]> = {
  en: ["now", "{n}m ago", "{n}h ago", "{n}d ago"],
  de: ["jetzt", "vor {n} Min.", "vor {n} Std.", "vor {n} T."],
  fr: ["maintenant", "il y a {n} min", "il y a {n} h", "il y a {n} j"],
  ru: ["сейчас", "{n} мин. назад", "{n} ч назад", "{n} дн. назад"],
  el: ["τώρα", "πριν από {n} λ.", "πριν από {n} ώ.", "πριν από {n} ημ."],
  ar: ["الآن", "قبل {n} د", "قبل {n} س", "قبل {n} ي"],
  fa: ["اکنون", "{n} دقیقه پیش", "{n} ساعت پیش", "{n} روز پیش"],
};
const gi = globalThis as unknown as { Intl?: { RelativeTimeFormat?: unknown } };
if (gi.Intl && typeof gi.Intl.RelativeTimeFormat !== "function") {
  class RelativeTimeFormatPolyfill {
    private readonly rel: [string, string, string, string];
    constructor(locale?: string | string[]) {
      const tag = ((Array.isArray(locale) ? locale[0] : locale) ?? "en").split("-")[0] ?? "en";
      this.rel = REL[tag] ?? (REL.en as [string, string, string, string]);
    }
    format(value: number, unit: string): string {
      if (value === 0 && unit === "second") return this.rel[0];
      const n = String(Math.abs(value));
      const at = unit === "minute" ? 1 : unit === "hour" ? 2 : 3;
      if (value > 0) return `+${n}${unit[0]}`; // the feed only shows past times
      return this.rel[at].replace("{n}", n);
    }
  }
  gi.Intl.RelativeTimeFormat = RelativeTimeFormatPolyfill;
}
