/** UI languages are data. `complete` locales ship full dictionaries; the rest fall back (user -> en -> tr). */
export interface LocaleMeta {
  code: "tr" | "en" | "de" | "ru" | "ar" | "fa" | "el" | "fr";
  nativeName: string;
  dir: "ltr" | "rtl";
  complete: boolean;
  /** BCP-47 tag for Intl. */
  intl: string;
}

export const LOCALES: readonly LocaleMeta[] = [
  { code: "tr", nativeName: "Türkçe", dir: "ltr", complete: true, intl: "tr-TR" },
  { code: "en", nativeName: "English", dir: "ltr", complete: true, intl: "en-GB" },
  { code: "de", nativeName: "Deutsch", dir: "ltr", complete: false, intl: "de-DE" },
  { code: "ru", nativeName: "Русский", dir: "ltr", complete: false, intl: "ru-RU" },
  { code: "ar", nativeName: "العربية", dir: "rtl", complete: false, intl: "ar-u-nu-latn" },
  { code: "fa", nativeName: "فارسی", dir: "rtl", complete: false, intl: "fa-IR" },
  { code: "el", nativeName: "Ελληνικά", dir: "ltr", complete: false, intl: "el-GR" },
  { code: "fr", nativeName: "Français", dir: "ltr", complete: false, intl: "fr-FR" },
];
export type LocaleCode = LocaleMeta["code"];
export const DEFAULT_LOCALE: LocaleCode = "tr";

export function localeMeta(code: string): LocaleMeta {
  return LOCALES.find((l) => l.code === code) ?? (LOCALES[0] as LocaleMeta);
}

/** user locale -> en -> tr */
export function fallbackChain(code: string): LocaleCode[] {
  const first = LOCALES.find((l) => l.code === code)?.code ?? DEFAULT_LOCALE;
  return [...new Set<LocaleCode>([first, "en", "tr"])];
}

/** Pick a supported locale from an Accept-Language header or a device locale tag (e.g. "tr-CY", "en-US"). */
export function resolveLocale(input: string | null | undefined): LocaleCode {
  if (!input) return DEFAULT_LOCALE;
  const tags = input
    .split(",")
    .map((p) => {
      const [tag = "", q] = p.trim().split(";q=");
      return { tag: tag.toLowerCase(), q: q ? Number(q) : 1 };
    })
    .filter((t) => t.tag)
    .sort((a, b) => b.q - a.q);
  for (const { tag } of tags) {
    const base = tag.split("-")[0];
    const hit = LOCALES.find((l) => l.code === base);
    if (hit) return hit.code;
  }
  return DEFAULT_LOCALE;
}

/**
 * Machine-translated locales are marked here until a native speaker reviews them
 * (BRIEF §17). Empty for tr/en (authored); other locales list their status when added.
 */
export const TRANSLATION_STATUS: Record<LocaleCode, "authored" | "machine" | "reviewed" | "missing"> = {
  tr: "authored",
  en: "authored",
  de: "machine",
  ru: "machine",
  ar: "machine",
  fa: "machine",
  el: "machine",
  fr: "machine",
};
