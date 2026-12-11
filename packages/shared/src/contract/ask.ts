import { z } from "zod";
import { LIMITS } from "../constants";
import { DistrictIdSchema, IsoDateTimeSchema, PathSchema, RegionSchema, ShortIdSchema } from "./common";

/** "Haberlere Sor". `consent` must be literally true: first-use consent sheet precedes any send. */
export const AskRequestSchema = z.object({
  question: z.string().trim().min(3).max(LIMITS.askQuestionMax),
  region: RegionSchema.default("kktc"),
  district: DistrictIdSchema.optional(),
  locale: z.enum(["tr", "en"]).default("tr"),
  consent: z.literal(true),
});
export type AskRequest = z.infer<typeof AskRequestSchema>;

export const AskRefusalReasonSchema = z.enum([
  "thin_evidence",
  "election",
  "advice",
  "off_topic",
  "personal_data",
  "unavailable",
]);

export const AskCitationSchema = z.object({
  storyShortId: ShortIdSchema,
  path: PathSchema,
  headline: z.string(),
  sourceName: z.string(),
  publishedAt: IsoDateTimeSchema,
});

export const AskResponseSchema = z.object({
  state: z.enum(["answered", "refused"]),
  answer: z.string().nullable(),
  refusal: AskRefusalReasonSchema.nullable(),
  /** Always non-empty when answered. */
  citations: z.array(AskCitationSchema),
  label: z.string(),
  /** Pointer shown on election/advice refusals ("resmi kaynaklara bakın"). */
  pointer: z.string().nullable().default(null),
  generatedAt: IsoDateTimeSchema,
});
export type AskResponse = z.infer<typeof AskResponseSchema>;
