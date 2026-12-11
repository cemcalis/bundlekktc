import type { Locale } from "@/i18n/routing";

/** Route params are plain strings; the layout already validated them with `hasLocale`. */
export const asLocale = (l: string): Locale => l as Locale;
