import { z } from "zod";

/** Social Distribution Engine contract (owner: social module). Additive only. */

export const SocialChannelSchema = z.enum(["instagram", "facebook", "whatsapp", "web_push", "x"]);
export type SocialChannel = z.infer<typeof SocialChannelSchema>;

/** Card formats: story 1080x1920, portrait 1080x1350, square 1080x1080, og 1200x630. */
export const CardFormatSchema = z.enum(["story", "portrait", "square", "og"]);
export type CardFormat = z.infer<typeof CardFormatSchema>;

export const CardVariantSchema = z.enum(["light", "dark"]);
export type CardVariant = z.infer<typeof CardVariantSchema>;

export const SocialPostStateSchema = z.enum([
  "draft",
  "pending_approval",
  "approved",
  "scheduled",
  "published",
  "dry_run",
  "failed",
  "blocked",
  "cancelled",
]);
export type SocialPostState = z.infer<typeof SocialPostStateSchema>;

export const ShortLinkSchema = z.object({ code: z.string(), url: z.string(), target: z.string() });
export type ShortLinkDto = z.infer<typeof ShortLinkSchema>;

/** GET /v1/stories/:ref/share (public, no-store-ish). */
export const StoryShareSchema = z.object({
  shortId: z.string(),
  headline: z.string(),
  /** Absolute PNG URLs (served by /og/story/:shortId.png). */
  cards: z.object({
    story: z.string(),
    portrait: z.string(),
    square: z.string(),
    og: z.string(),
  }),
  /** True when the cards carry a publisher photo (policy allowed); false => typographic cards. */
  cardsUsePublisherImage: z.boolean(),
  /** Tracked short links per channel (UTM: utm_source=<channel>&utm_medium=social&utm_campaign=story). */
  links: z.object({
    direct: ShortLinkSchema,
    whatsapp: ShortLinkSchema,
    instagram: ShortLinkSchema,
    facebook: ShortLinkSchema,
  }),
  /** WhatsApp message with *bold* / _italic_ and the whatsapp short link. */
  whatsappText: z.string(),
  /** https://www.facebook.com/sharer/sharer.php?u=<facebook short link> */
  facebookShareUrl: z.string(),
  whatsappShareUrl: z.string(),
  instagram: z.object({
    caption: z.string(),
    hashtags: z.array(z.string()),
    /** Stories can carry a link sticker; feed captions cannot hold clickable links. */
    linkStickerUrl: z.string(),
    note: z.string(),
  }),
  facebook: z.object({ message: z.string(), link: z.string() }),
  aiLabel: z.string().nullable(),
  /** Share is allowed (cards, captions) but autoposting may still be blocked: reasons are advisory. */
  autopost: z.object({ ok: z.boolean(), reasons: z.array(z.string()) }),
});
export type StoryShare = z.infer<typeof StoryShareSchema>;

export const AdminPostSchema = z.object({
  id: z.string(),
  channel: SocialChannelSchema,
  format: z.string(),
  subjectKind: z.string(),
  subjectId: z.string().nullable(),
  caption: z.string(),
  hashtags: z.array(z.string()),
  state: SocialPostStateSchema,
  blockedReason: z.string().nullable(),
  scheduledFor: z.string().nullable(),
  publishedAt: z.string().nullable(),
  externalId: z.string().nullable(),
  error: z.string().nullable(),
  createdAt: z.string(),
});
export type AdminPost = z.infer<typeof AdminPostSchema>;

export const EnqueueBodySchema = z.object({
  channel: SocialChannelSchema,
  format: z.string().default("portrait"),
  subjectKind: z.enum(["story", "article", "digest", "services", "recap"]),
  subjectId: z.string().nullable().optional(),
  kind: z.string().default("standard"),
  scheduledFor: z.string().datetime().optional(),
  caption: z.string().max(5000).optional(),
});
export type EnqueueBody = z.infer<typeof EnqueueBodySchema>;
