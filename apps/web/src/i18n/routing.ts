import { defineRouting } from "next-intl/routing";
import { DEFAULT_LOCALE_CODE, LOCALE_CODES } from "./locales";

/** All 8 codes are valid routes (BRIEF §17); incomplete ones fall back en -> tr for messages. */
export const routing = defineRouting({
  locales: LOCALE_CODES,
  defaultLocale: DEFAULT_LOCALE_CODE,
  localePrefix: "as-needed",
  // hreflang is emitted per page in <head> for COMPLETE locales only (BRIEF §17); no Link header for all 8
  alternateLinks: false,
});

export type Locale = (typeof routing.locales)[number];
