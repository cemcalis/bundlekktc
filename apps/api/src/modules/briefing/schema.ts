import { z } from "zod";

const Sentence = z.object({
  id: z.number().int(),
  itemIndex: z.number().int(),
  kind: z.enum(["intro", "marker", "headline", "summary", "source", "outro"]),
  text: z.string(),
  startMs: z.number().int(),
  durationMs: z.number().int(),
});

export const BriefingItemSchema = z.object({
  rank: z.number().int(),
  shortId: z.string(),
  headline: z.string(),
  /** Two sentences, the same ones the voice reads. */
  summary: z.string(),
  /** "ai" = gated AI summary, "excerpt" = extractive fallback from the (policy-clamped) excerpt. */
  summaryKind: z.enum(["ai", "excerpt"]),
  sources: z.array(z.object({ name: z.string() })),
  sourceCount: z.number().int(),
  publishedAt: z.string(),
  category: z.string(),
  /** Web path of the Story page. */
  path: z.string(),
  /** Deep link into the app (`ada://haber/<slug>-<shortId>`). */
  appLink: z.string(),
});

export const BriefingSchema = z.object({
  id: z.string(),
  date: z.string(),
  edition: z.enum(["morning", "evening"]),
  title: z.string(),
  /** UI locale the chrome texts were written for (story text is Turkish). */
  locale: z.string(),
  district: z.string().nullable(),
  topic: z.string().nullable(),
  /** Start of the edition window (stable, so the ETag only changes with content). */
  generatedAt: z.string(),
  aiLabel: z.string(),
  estimatedSeconds: z.number().int(),
  items: z.array(BriefingItemSchema),
  script: z.object({
    lang: z.string(),
    text: z.string(),
    sentences: z.array(Sentence),
    chapters: z.array(
      z.object({
        itemIndex: z.number().int(),
        startMs: z.number().int(),
        endMs: z.number().int(),
        from: z.number().int(),
        to: z.number().int(),
      }),
    ),
    totalMs: z.number().int(),
  }),
  /** Web path of the briefing page and the app link used by push / widgets. */
  path: z.string(),
  appLink: z.string(),
});
export type Briefing = z.infer<typeof BriefingSchema>;

const slug = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]{1,39}$/u)
  .optional();
export const BriefingQuerySchema = z.object({
  locale: z.string().max(12).optional(),
  district: slug,
  topic: slug,
  edition: z.enum(["morning", "evening"]).optional(),
});
