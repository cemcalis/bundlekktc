import type { LocaleCode } from "./locales";

/**
 * The "read this in your language?" hint is shown BEFORE the visitor has a locale, so it is written in the
 * suggested language itself (not in the page language). Hand-authored, short, never forced.
 */
export interface LanguageHintCopy {
  ask: string;
  yes: string;
  no: string;
  /** Short label for locales that are machine-translated and not yet reviewed by a native speaker. */
  ai: string;
}

export const LANGUAGE_HINT: Record<LocaleCode, LanguageHintCopy> = {
  tr: { ask: "Siteyi Türkçe okumak ister misiniz?", yes: "Türkçe", no: "Şimdi değil", ai: "Yapay zekâ çevirisi" },
  en: { ask: "Read this site in English?", yes: "English", no: "Not now", ai: "AI-translated" },
  de: { ask: "Diese Seite auf Deutsch lesen?", yes: "Deutsch", no: "Nicht jetzt", ai: "KI-übersetzt" },
  fr: { ask: "Lire ce site en français ?", yes: "Français", no: "Pas maintenant", ai: "traduit par IA" },
  ru: { ask: "Читать сайт на русском?", yes: "Русский", no: "Не сейчас", ai: "перевод ИИ" },
  el: { ask: "Να διαβάσετε τον ιστότοπο στα ελληνικά;", yes: "Ελληνικά", no: "Όχι τώρα", ai: "μετάφραση με ΤΝ" },
  ar: { ask: "هل تريد قراءة الموقع بالعربية؟", yes: "العربية", no: "ليس الآن", ai: "ترجمة بالذكاء الاصطناعي" },
  fa: { ask: "می‌خواهید سایت را به فارسی بخوانید؟", yes: "فارسی", no: "حالا نه", ai: "ترجمه با هوش مصنوعی" },
};

/** First supported locale in a device/browser language list (e.g. navigator.languages) that differs from `current`; else null. */
export function suggestLocale(languages: readonly string[], current: string): LocaleCode | null {
  for (const tag of languages) {
    const base = tag.toLowerCase().split("-")[0];
    const hit = (Object.keys(LANGUAGE_HINT) as LocaleCode[]).find((c) => c === base);
    if (hit) return hit === current ? null : hit;
  }
  return null;
}
