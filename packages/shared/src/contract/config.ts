import { z } from "zod";
import { CategorySchema, DistrictIdSchema, LocaleSchema, RegionSchema } from "./common";

const Bilingual = z.object({ tr: z.string(), en: z.string() });

/** `GET /v1/config`: bootstraps every client. Cache 5 min, ETag. */
export const ConfigResponseSchema = z.object({
  apiVersion: z.string(),
  serverTime: z.string(),
  brand: z.object({
    name: z.string(),
    taglineTr: z.string(),
    taglineEn: z.string(),
    domain: z.string(),
    socials: z.record(z.string(), z.string()),
  }),
  timeZone: z.string(),
  locales: z.array(
    z.object({
      code: LocaleSchema,
      nativeName: z.string(),
      dir: z.enum(["ltr", "rtl"]),
      complete: z.boolean(),
    }),
  ),
  defaultLocale: LocaleSchema,
  regions: z.array(z.object({ id: RegionSchema, label: Bilingual })),
  categories: z.array(
    z.object({ slug: CategorySchema, label: Bilingual, colorKey: z.string(), icon: z.string() }),
  ),
  districts: z.array(
    z.object({
      id: DistrictIdSchema,
      kind: z.enum(["district", "town"]),
      label: Bilingual,
      parent: z.string(),
      lat: z.number(),
      lon: z.number(),
    }),
  ),
  topics: z.array(z.object({ slug: z.string(), kind: z.string(), label: Bilingual })),
  tabs: z.array(
    z.object({ id: z.enum(["akis", "rehber", "kesfet", "kisa", "ara", "ben"]), enabled: z.boolean() }),
  ),
  features: z.object({
    askNews: z.boolean(),
    shortMode: z.boolean(),
    pushMobile: z.boolean(),
    pushWeb: z.boolean(),
    digestAudio: z.boolean(),
    ads: z.boolean(),
    sponsors: z.boolean(),
    electionMode: z.boolean(),
    aiSummaries: z.boolean(),
    analytics: z.boolean(),
  }),
  electionBanner: z.string().nullable(),
  minVersions: z.object({ ios: z.string(), android: z.string(), web: z.string().nullable() }),
  limits: z.object({
    excerptDisplay: z.number(),
    maxPushPerDay: z.number(),
    historyMax: z.number(),
    bookmarksMax: z.number(),
  }),
  outbound: z.object({ rel: z.string(), utm: z.record(z.string(), z.string()) }),
  legal: z.record(z.string(), z.string()),
  publicKeys: z.object({ vapid: z.string().nullable() }),
});
export type ConfigResponse = z.infer<typeof ConfigResponseSchema>;
