import { fallbackChain, LOCALES, type LocaleCode, type LocaleMeta, resolveLocale } from "@ada/shared";

/** Every locale code the router accepts (all 8; only `complete` ones are advertised to crawlers). */
export const LOCALE_CODES = LOCALES.map((l) => l.code) as LocaleCode[];
export const COMPLETE_LOCALES = LOCALES.filter((l) => l.complete).map((l) => l.code) as LocaleCode[];
export const DEFAULT_LOCALE_CODE: LocaleCode = "tr";

export function isLocaleCode(value: string | null | undefined): value is LocaleCode {
  return !!value && (LOCALE_CODES as string[]).includes(value);
}

export function localeInfo(code: string): LocaleMeta {
  return LOCALES.find((l) => l.code === code) ?? (LOCALES[0] as LocaleMeta);
}

export const dirOf = (code: string): "ltr" | "rtl" => localeInfo(code).dir;
export const intlTagOf = (code: string): string => localeInfo(code).intl;

/** Locale-prefixed path: tr is unprefixed (`as-needed`). `path` must start with "/". */
export function localizedPath(path: string, locale: string): string {
  const p = path.startsWith("/") ? path : `/${path}`;
  if (locale === DEFAULT_LOCALE_CODE) return p;
  return p === "/" ? `/${locale}` : `/${locale}${p}`;
}

/** Remove a leading locale segment from a pathname. */
export function stripLocale(pathname: string): string {
  const m = pathname.match(/^\/([a-z]{2})(?=\/|$)/);
  if (m && isLocaleCode(m[1])) return pathname.slice(3) || "/";
  return pathname || "/";
}

export interface Alternates {
  canonical: string;
  languages: Record<string, string>;
}

/**
 * hreflang builder. Alternates are advertised only for COMPLETE locales (and, when given, only
 * those the page actually exists in via `available`), plus `x-default` = the default locale.
 * Incomplete locales still render (fallback chain) but are never promoted to crawlers.
 */
export function buildAlternates(opts: {
  /** Path WITHOUT locale prefix, e.g. "/gundem" or "/". */
  path: string;
  locale: string;
  baseUrl: string;
  available?: readonly string[];
}): Alternates {
  const base = opts.baseUrl.replace(/\/+$/, "");
  const abs = (loc: string) => {
    const lp = localizedPath(opts.path, loc);
    return lp === "/" ? `${base}/` : `${base}${lp}`;
  };
  const pool = COMPLETE_LOCALES.filter((c) => !opts.available || opts.available.includes(c));
  const languages: Record<string, string> = {};
  for (const code of pool) languages[code] = abs(code);
  if (pool.includes(DEFAULT_LOCALE_CODE)) languages["x-default"] = abs(DEFAULT_LOCALE_CODE);
  // Incomplete locales render fallback text: their canonical points at the default-locale page
  // so they never compete with it (and they are absent from hreflang).
  const own = (COMPLETE_LOCALES as string[]).includes(opts.locale) ? opts.locale : DEFAULT_LOCALE_CODE;
  return { canonical: abs(own), languages };
}

/**
 * Locale negotiation: best COMPLETE locale for an Accept-Language header. Incomplete locales are
 * never auto-selected (a visitor with `ar` gets tr/en until a translation pass ships), they stay
 * reachable through the explicit language switcher.
 */
export function negotiateLocale(acceptLanguage: string | null | undefined): LocaleCode {
  if (!acceptLanguage) return DEFAULT_LOCALE_CODE;
  const tags = acceptLanguage
    .split(",")
    .map((p) => {
      const [tag = "", q] = p.trim().split(";q=");
      return { tag: tag.toLowerCase(), q: q ? Number(q) : 1 };
    })
    .filter((t) => t.tag && t.q > 0)
    .sort((a, b) => b.q - a.q);
  for (const { tag } of tags) {
    const base = tag.split("-")[0] as string;
    if ((COMPLETE_LOCALES as string[]).includes(base)) return base as LocaleCode;
  }
  return resolveLocale(null);
}

/** Rewrite an Accept-Language header so only complete locales remain (for next-intl detection). */
export function filterAcceptLanguage(header: string | null | undefined): string | undefined {
  if (!header) return undefined;
  const kept = header
    .split(",")
    .map((p) => p.trim())
    .filter((p) => {
      const base = (p.split(";")[0] ?? "").toLowerCase().split("-")[0] ?? "";
      return base === "*" || (COMPLETE_LOCALES as string[]).includes(base);
    });
  return kept.length ? kept.join(", ") : undefined;
}

export { fallbackChain };
