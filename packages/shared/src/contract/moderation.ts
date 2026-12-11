import { z } from "zod";
import { TAKEDOWN_SLA_HOURS } from "../constants";
import { IsoDateTimeSchema, PathSchema, ShortIdSchema, SourceIdSchema } from "./common";

/** "Hatalı mı?" / "Bildir" (CONTENT-POLICY §5.12: 3 reports revert an AI text to extractive). */
export const ReportCreateSchema = z.object({
  targetKind: z.enum(["ai_text", "article", "story", "ask_answer", "image"]),
  targetShortId: ShortIdSchema.optional(),
  aiKind: z
    .enum(["headline", "summary", "why", "keypoints", "synthesis", "translation", "digest", "ask"])
    .optional(),
  reason: z.enum(["wrong_fact", "wrong_attribution", "biased", "offensive", "copyright", "other"]),
  note: z.string().trim().max(500).optional(),
});
export type ReportCreate = z.infer<typeof ReportCreateSchema>;
export const ReportAckSchema = z.object({ id: z.string(), receivedAt: IsoDateTimeSchema });

export const TAKEDOWN_SCOPES = [
  "remove_source",
  "headline_link_only",
  "no_ai",
  "no_images",
  "no_social",
  "snippet_length",
  "remove_item",
] as const;

/** `/yayinci-basvuru` form and takedown channel; the clock starts at `receivedAt`. */
export const TakedownCreateSchema = z.object({
  requesterName: z.string().trim().min(2).max(120),
  requesterEmail: z.string().email().max(200),
  organization: z.string().trim().max(160).optional(),
  role: z.string().trim().max(120).optional(),
  sourceId: SourceIdSchema.optional(),
  url: z.string().url().max(500).optional(),
  scope: z.array(z.enum(TAKEDOWN_SCOPES)).min(1),
  message: z.string().trim().min(10).max(4000),
  affirmAuthority: z.literal(true),
});
export type TakedownCreate = z.infer<typeof TakedownCreateSchema>;

export const TakedownAckSchema = z.object({
  id: z.string(),
  receivedAt: IsoDateTimeSchema,
  acknowledgeBy: IsoDateTimeSchema,
  /** Interim measure due: receivedAt + 24 h (TAKEDOWN_SLA_HOURS.interimMeasure). */
  interimMeasureBy: IsoDateTimeSchema,
});
export const TAKEDOWN_ACK_HOURS = TAKEDOWN_SLA_HOURS.acknowledge;

export const CorrectionPublicSchema = z.object({
  id: z.string(),
  subjectKind: z.enum(["article", "story", "ai_text", "digest", "ask"]),
  subjectPath: PathSchema.nullable(),
  summary: z.string(),
  correctedAt: IsoDateTimeSchema,
});
export const CorrectionListSchema = z.object({ items: z.array(CorrectionPublicSchema) });
