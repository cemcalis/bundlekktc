import { brand } from "@ada/shared";
import { DEFAULT_LOCALE_CODE, localizedPath } from "@/i18n/locales";

/** Public origin of the website (canonical URLs, OG, JSON-LD). Never trailing slash. */
export function siteOrigin(): string {
  return (process.env.ADA_PUBLIC_URL ?? `https://${brand.domain}`).replace(/\/+$/, "");
}

/** Reduce an absolute or relative URL from the API to its path (+ optional query). */
export function pathOf(urlOrPath: string): string {
  if (urlOrPath.startsWith("/")) return urlOrPath;
  try {
    const u = new URL(urlOrPath);
    return `${u.pathname}${u.search}` || "/";
  } catch {
    return "/";
  }
}

/** Absolute URL of a locale-less path in `locale` (tr unprefixed). */
export function absoluteUrl(
  path: string,
  locale: string = DEFAULT_LOCALE_CODE,
  origin = siteOrigin(),
): string {
  return `${origin}${localizedPath(path, locale)}`;
}

/** Self canonical for a hub: page 1 has no query, page n carries `?page=n`. */
export function canonicalFor(path: string, locale: string, page = 1, origin = siteOrigin()): string {
  const base = absoluteUrl(path, locale, origin);
  return page > 1 ? `${base}?page=${page}` : base;
}
