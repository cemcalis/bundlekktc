import { z } from "zod";
import { AiStateSchema, IsoDateSchema, IsoDateTimeSchema, PathSchema, ShortIdSchema } from "./common";

export const DigestEditionSchema = z.enum(["morning", "evening"]);
export const DigestParamsSchema = z.object({ date: IsoDateSchema, edition: DigestEditionSchema });
export const DigestQuerySchema = z.object({ edition: DigestEditionSchema.optional() });

export const DigestItemSchema = z.object({
  storyShortId: ShortIdSchema,
  path: PathSchema,
  headline: z.string(),
  /** One spoken line per story (grounded, <= 60 words). */
  line: z.string(),
  sourceCount: z.number().int().positive(),
});

/** Daily briefing. Audio is on-device TTS from `script` (no audio file served in v1). */
export const DigestSchema = z.object({
  id: z.string(),
  date: IsoDateSchema,
  edition: DigestEditionSchema,
  title: z.string(),
  state: AiStateSchema,
  /** Label shown above the script ("AI özeti"); null when state is extractive and no AI was used. */
  aiLabel: z.string().nullable(),
  script: z.string(),
  locale: z.string().default("tr-TR"),
  estimatedSeconds: z.number().int().nonnegative(),
  items: z.array(DigestItemSchema),
  /** WhatsApp-formatted text (`*bold*`, link per item). */
  whatsappText: z.string(),
  publishedAt: IsoDateTimeSchema,
  path: PathSchema,
});
export type Digest = z.infer<typeof DigestSchema>;
