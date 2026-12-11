import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { brand, type Locale } from "@ada/shared";
import { z } from "zod";

const Dict = z.record(z.string(), z.string());
const TemplatesSchema = z.object({
  locale: z.string(),
  ogLocale: z.string(),
  complete: z.boolean(),
  title: Dict,
  description: Dict,
  fillers: z.record(z.string(), z.array(z.string())),
  labels: Dict,
  months: z.array(z.string()).length(12),
});
export type Templates = z.infer<typeof TemplatesSchema>;

const dir = new URL("../../../data/seo/", import.meta.url);
const cache = new Map<string, Templates>();

/** Templates for a locale; locales without a file fall back to Turkish (and are not "complete"). */
export function loadTemplates(locale: Locale | string): Templates {
  const key = locale === "en" ? "en" : "tr";
  let t = cache.get(key);
  if (!t) {
    t = TemplatesSchema.parse(
      JSON.parse(readFileSync(fileURLToPath(new URL(`templates.${key}.json`, dir)), "utf8")),
    );
    cache.set(key, t);
  }
  return t;
}
/** Locales whose template file is marked complete: the only ones that may appear in hreflang. */
export const COMPLETE_LOCALES: readonly Locale[] = (["tr", "en"] as const).filter(
  (l) => loadTemplates(l).complete,
);

export const brandVars = () => ({ brand: brand.name, tagline: brand.tagline_tr });
export const brandVarsFor = (locale: Locale | string) => ({
  brand: brand.name,
  tagline: locale === "en" ? brand.tagline_en : brand.tagline_tr,
});
