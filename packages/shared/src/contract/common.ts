import { z } from "zod";
import { CATEGORY_SLUGS, DISTRICT_IDS, LIMITS, REGIONS } from "../constants";

export const RegionSchema = z.enum(REGIONS);
export const CategorySchema = z.enum(CATEGORY_SLUGS);
export const DistrictIdSchema = z.enum(DISTRICT_IDS);
export const LocaleSchema = z.enum(["tr", "en", "de", "ru", "ar", "fa", "el", "fr"]);
export type Locale = z.infer<typeof LocaleSchema>;

/** ISO-8601 instant ("2026-11-26T11:24:09.000Z"); the server always emits UTC `Z`. */
export const IsoDateTimeSchema = z.iso.datetime({ offset: true });
export const IsoDateSchema = z.iso.date();
export const UlidSchema = z.string().min(20).max(32);
export const ShortIdSchema = z.string().regex(/^[0-9a-z]{8}$/);
export const SlugSchema = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(LIMITS.slugMax);
export const SourceIdSchema = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(64);
export const PathSchema = z.string().startsWith("/");

/** Image as served to clients: always a signed proxy URL, never a publisher URL. */
export const ImageRefSchema = z.object({
  src: z.string(),
  srcset: z.string().nullable().default(null),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  thumbhash: z.string().nullable().default(null),
  dominantColor: z.string().nullable().default(null),
  alt: z.string(),
  credit: z.string().nullable().default(null),
  /** Sensitive items: client blurs the image until tapped. */
  sensitive: z.boolean().default(false),
});
export type ImageRef = z.infer<typeof ImageRefSchema>;

/** Opaque cursor pagination. `limit` defaults to 20, max 50. */
export const PageQuerySchema = z.object({
  cursor: z.string().max(256).optional(),
  limit: z.coerce.number().int().min(1).max(LIMITS.pageMax).default(LIMITS.pageDefault),
});
export type PageQuery = z.infer<typeof PageQuerySchema>;

export function pageOf<T extends z.ZodType>(item: T) {
  return z.object({ items: z.array(item), nextCursor: z.string().nullable() });
}
export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export const ERROR_CODES = [
  "bad_request",
  "validation_failed",
  "unauthorized",
  "forbidden",
  "not_found",
  "gone",
  "conflict",
  "rate_limited",
  "payload_too_large",
  "unsupported_media_type",
  "consent_required",
  "ai_unavailable",
  "upstream_unavailable",
  "internal_error",
] as const;
export const ErrorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

/** `{ error: { code, message, details? } }` (BRIEF §8). */
export const ErrorResponseSchema = z.object({
  error: z.object({
    code: ErrorCodeSchema,
    message: z.string(),
    details: z.unknown().optional(),
    requestId: z.string().optional(),
  }),
});
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;

/** Public reference to a source on cards (no policy internals). */
export const SourceRefSchema = z.object({
  id: SourceIdSchema,
  name: z.string(),
  shortName: z.string(),
  /** Logo only when the source policy allows it; otherwise clients draw a letter avatar. */
  logoUrl: z.string().nullable().default(null),
  kind: z.string(),
});
export type SourceRef = z.infer<typeof SourceRefSchema>;

/** SEO metadata computed by the API (seo module owns the policy), consumed by web `generateMetadata`. */
export const SeoMetaSchema = z.object({
  title: z.string(),
  description: z.string(),
  canonical: z.string(),
  /** e.g. "index,follow,max-image-preview:large,max-snippet:-1" or "noindex,follow". */
  robots: z.string(),
  indexable: z.boolean(),
  ogImage: z.string().nullable(),
  hreflang: z.array(z.object({ lang: z.string(), href: z.string() })).default([]),
});
export type SeoMeta = z.infer<typeof SeoMetaSchema>;

/** State of an AI element after the legal gates (CONTENT-POLICY §5). */
export const AiStateSchema = z.enum(["ok", "extractive", "refused", "reverted"]);
export type AiState = z.infer<typeof AiStateSchema>;

/** One AI-written text with its label and provenance. `text` is null unless state is `ok`. */
export const AiTextSchema = z.object({
  state: AiStateSchema,
  text: z.string().nullable(),
  /** "AI özeti", "AI başlık", "AI çevirisi" (localized by the server from the i18n dictionary). */
  label: z.string(),
  generatedAt: IsoDateTimeSchema.nullable(),
  /** Why not ok: thin | conflict | sensitive | election | source_policy | gate | reported. */
  reason: z.string().nullable().default(null),
});
export type AiText = z.infer<typeof AiTextSchema>;

/** Key point with the evidence it rests on (improvement #3, "evidence drawer"). */
export const KeyPointSchema = z.object({
  text: z.string(),
  /** Article shortIds supporting the point; must be non-empty. */
  evidence: z.array(ShortIdSchema).min(1),
});
export type KeyPoint = z.infer<typeof KeyPointSchema>;

export const SensitiveClassSchema = z.enum([
  "graphic",
  "sexual",
  "minor",
  "self-harm",
  "obituary",
  "crime-private",
  "crime-public",
  "health",
  "security",
  "disaster",
  "election",
  "identity",
]);
export type SensitiveClass = z.infer<typeof SensitiveClassSchema>;

export const OutboundSchema = z.object({
  /** Publisher URL exactly as ingested (no tracking params added by Ada). */
  url: z.string().url(),
  /** CTA URL with UTM per BRIEF §15 (used for the "Siteye git" button). */
  ctaUrl: z.string().url(),
  domain: z.string(),
  rel: z.string().default("noopener"),
});
export type Outbound = z.infer<typeof OutboundSchema>;
