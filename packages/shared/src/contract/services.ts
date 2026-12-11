import { z } from "zod";
import { DistrictIdSchema, IsoDateSchema, IsoDateTimeSchema } from "./common";

/** Every service payload carries provenance and staleness so clients can show "son güncelleme". */
const Provenance = {
  source: z.string(),
  sourceUrl: z.string().url().nullable().default(null),
  fetchedAt: IsoDateTimeSchema,
  /** true when serving the last good snapshot because the upstream failed or is old. */
  stale: z.boolean().default(false),
};

export const ServiceDistrictQuerySchema = z.object({ district: DistrictIdSchema.default("lefkosa") });

const hhmm = z.string().regex(/^\d{2}:\d{2}$/);

export const WeatherSchema = z.object({
  district: DistrictIdSchema,
  ...Provenance,
  current: z.object({
    tempC: z.number(),
    feelsLikeC: z.number().nullable().default(null),
    humidityPct: z.number().min(0).max(100).nullable().default(null),
    windKph: z.number().nonnegative().nullable().default(null),
    /** Provider-neutral code, mapped to icons by clients. */
    condition: z.enum([
      "clear",
      "partly-cloudy",
      "cloudy",
      "fog",
      "drizzle",
      "rain",
      "thunder",
      "snow",
      "wind",
      "unknown",
    ]),
    conditionLabel: z.string(),
  }),
  hourly: z
    .array(
      z.object({
        at: IsoDateTimeSchema,
        tempC: z.number(),
        condition: z.string(),
        precipProbPct: z.number().nullable().default(null),
      }),
    )
    .max(48),
  daily: z
    .array(
      z.object({
        date: IsoDateSchema,
        minC: z.number(),
        maxC: z.number(),
        condition: z.string(),
        precipProbPct: z.number().nullable().default(null),
      }),
    )
    .max(10),
});
export type Weather = z.infer<typeof WeatherSchema>;

export const FxRateSchema = z.object({
  code: z.enum(["USD", "EUR", "GBP", "CHF"]),
  buy: z.number().nullable(),
  sell: z.number().nullable(),
  /** TRY per 1 unit of `code`. */
  mid: z.number(),
  changePct: z.number().nullable().default(null),
});
export const FxSchema = z.object({ base: z.literal("TRY"), ...Provenance, rates: z.array(FxRateSchema) });
export type Fx = z.infer<typeof FxSchema>;
/** `?codes=all`: adds JPY, CNY, RUB, ... (code is a free ISO string). */
export const FxWideSchema = FxSchema.extend({ rates: z.array(FxRateSchema.extend({ code: z.string() })) });
export type FxWide = z.infer<typeof FxWideSchema>;
/** Header ticker order (Bundle parity: USD, EUR, GBP, CHF, JPY, CNY, RUB). */
export const TICKER_CODES = ["USD", "EUR", "GBP", "CHF", "JPY", "CNY", "RUB"] as const;

export const GoldItemSchema = z.object({
  kind: z.enum(["gram", "ceyrek", "yarim", "tam", "ons-usd"]),
  buy: z.number().nullable(),
  sell: z.number().nullable(),
  changePct: z.number().nullable().default(null),
});
export const GoldSchema = z.object({ ...Provenance, items: z.array(GoldItemSchema) });
export type Gold = z.infer<typeof GoldSchema>;

export const PrayerSchema = z.object({
  district: DistrictIdSchema,
  date: IsoDateSchema,
  ...Provenance,
  /** e.g. "kktc-dib-official" (Turkey method at Lefke coordinates, +-2 min vs official table). */
  method: z.string(),
  times: z.object({ imsak: hhmm, gunes: hhmm, ogle: hhmm, ikindi: hhmm, aksam: hhmm, yatsi: hhmm }),
  next: z
    .object({ name: z.enum(["imsak", "gunes", "ogle", "ikindi", "aksam", "yatsi"]), at: IsoDateTimeSchema })
    .nullable(),
});
export type Prayer = z.infer<typeof PrayerSchema>;

export const PharmacySchema = z.object({
  name: z.string(),
  district: DistrictIdSchema,
  address: z.string(),
  phone: z.string().nullable(),
  lat: z.number().nullable().default(null),
  lon: z.number().nullable().default(null),
  from: IsoDateTimeSchema.nullable().default(null),
  to: IsoDateTimeSchema.nullable().default(null),
  note: z.string().nullable().default(null),
});
export const PharmaciesSchema = z.object({
  district: DistrictIdSchema,
  date: IsoDateSchema,
  ...Provenance,
  /** "Son doğrulama" time shown in the UI (improvement #12). */
  verifiedAt: IsoDateTimeSchema.nullable(),
  items: z.array(PharmacySchema),
});
export type Pharmacies = z.infer<typeof PharmaciesSchema>;

export const HolidaySchema = z.object({
  date: IsoDateSchema,
  endDate: IsoDateSchema.nullable().default(null),
  nameTr: z.string(),
  nameEn: z.string(),
  kind: z.enum(["official", "religious", "national", "half-day"]),
});
export const HolidaysSchema = z.object({
  year: z.number().int(),
  ...Provenance,
  items: z.array(HolidaySchema),
});
export type Holidays = z.infer<typeof HolidaysSchema>;

export const EmergencyNumberSchema = z.object({
  key: z.string(),
  nameTr: z.string(),
  nameEn: z.string(),
  number: z.string(),
  note: z.string().nullable().default(null),
  verifiedAt: IsoDateSchema,
});
export const EmergencySchema = z.object({ ...Provenance, items: z.array(EmergencyNumberSchema) });
export type Emergency = z.infer<typeof EmergencySchema>;

/** Power cuts etc. Best effort; empty list is a designed state. */
export const OutagesSchema = z.object({
  ...Provenance,
  items: z.array(
    z.object({
      kind: z.enum(["power", "water", "other"]),
      district: DistrictIdSchema.nullable(),
      area: z.string(),
      from: IsoDateTimeSchema.nullable(),
      to: IsoDateTimeSchema.nullable(),
      note: z.string().nullable(),
    }),
  ),
});
export type Outages = z.infer<typeof OutagesSchema>;

export const SERVICE_KINDS = [
  "weather",
  "fx",
  "gold",
  "prayer",
  "pharmacies",
  "holidays",
  "emergency",
  "outages",
] as const;
export type ServiceKind = (typeof SERVICE_KINDS)[number];
