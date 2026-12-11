import { z } from "zod";
import { IsoDateSchema, IsoDateTimeSchema, SensitiveClassSchema, SourceIdSchema } from "./common";
import { TAKEDOWN_SCOPES } from "./moderation";
import { REUSE_LEVELS } from "./source";

/**
 * Admin API contract (owner: admin module). Every route is under `/v1/admin/*`, bearer `ADA_ADMIN_TOKEN`,
 * `Cache-Control: no-store`, errors `{ error: { code, message, details? } }`. Request schemas are strict;
 * list/detail responses are typed at the envelope level (rows are admin-internal DTOs).
 * OpenAPI tags: `admin`, `admin-sources`, `admin-stories`, `admin-moderation`, `admin-social`,
 * `admin-digest`, `admin-insights`, `admin-ops`.
 */
export const ADMIN_TAGS = {
  core: "admin",
  sources: "admin-sources",
  stories: "admin-stories",
  moderation: "admin-moderation",
  social: "admin-social",
  digest: "admin-digest",
  insights: "admin-insights",
  ops: "admin-ops",
} as const;

const Limit = (def = 50, max = 200) => z.coerce.number().int().min(1).max(max).default(def);
const Reason = z.string().trim().max(500).optional();
const Bool = z.preprocess(
  (v) => (v === "true" || v === "1" ? true : v === "false" || v === "0" ? false : v),
  z.boolean(),
);

export const AdminItemsSchema = z.object({ items: z.array(z.record(z.string(), z.unknown())) });
export const AdminObjectSchema = z.record(z.string(), z.unknown());
export const AdminOkSchema = z.object({ ok: z.literal(true) });

// ---- sources ------------------------------------------------------------------------------------------
export const AdminSourcePatchSchema = z
  .object({
    enabled: z.boolean().optional(),
    weight: z.number().min(0.1).max(1).optional(),
    license: z
      .object({
        reuse: z.enum(REUSE_LEVELS).optional(),
        aiProcessing: z.enum(["none", "excerpt", "article-text"]).optional(),
        socialImages: z.boolean().optional(),
        fullTextLicenseRef: z.string().trim().max(500).nullable().optional(),
        notes: z.string().max(1000).optional(),
      })
      .strict()
      .optional(),
    content: z
      .object({
        mode: z.enum(["summary", "synthesis", "full"]).optional(),
        fetchArticleForAI: z.boolean().optional(),
        fullTextLicenseRef: z.string().trim().max(500).nullable().optional(),
      })
      .strict()
      .optional(),
    images: z
      .object({
        proxy: z.boolean().optional(),
        ogImage: z.boolean().optional(),
        social: z.boolean().optional(),
      })
      .strict()
      .optional(),
    reason: Reason,
  })
  .strict();
export type AdminSourcePatch = z.infer<typeof AdminSourcePatchSchema>;

export const AdminSourceListQuerySchema = z.object({
  enabled: Bool.optional(),
  status: z.string().max(40).optional(),
  q: z.string().max(80).optional(),
});
export const AdminPauseSchema = z.object({ reason: z.string().trim().min(3).max(300) });
export const AdminResumeSchema = z.object({ liftTakedown: z.boolean().default(false), reason: Reason });
export const AdminDiscoverSchema = z.object({ url: z.string().min(3).max(500) });
export const AdminTestFeedSchema = z.object({
  url: z.string().url().max(500),
  type: z.enum(["rss", "atom", "jsonfeed", "wp-json", "sitemap-news", "html"]).optional(),
  homepage: z.string().url().max(500).optional(),
});
export const AdminAddSourceSchema = z
  .object({
    url: z.string().min(3).max(500).optional(),
    source: z.unknown().optional(),
    enable: z.boolean().default(true),
  })
  .refine((v) => v.url || v.source, "url or source is required");
export const AdminBulkAiSchema = z.object({
  dryRun: z.boolean().default(false),
  includeDisabled: z.boolean().default(false),
  ids: z.array(SourceIdSchema).max(500).optional(),
});

// ---- stories / articles -------------------------------------------------------------------------------
export const AdminStoryListQuerySchema = z.object({
  q: z.string().max(120).optional(),
  state: z.enum(["visible", "hidden", "taken_down", "merged"]).optional(),
  flag: z.enum(["pinned", "featured", "breaking", "ai_blocked", "sensitive", "election"]).optional(),
  limit: Limit(50, 100),
  cursor: z.string().max(200).optional(),
});
export const AdminStoryActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("hide"), reason: Reason }),
  z.object({ type: z.literal("unhide"), reason: Reason }),
  z.object({
    type: z.literal("pin"),
    until: IsoDateTimeSchema.optional(),
    hours: z
      .number()
      .min(1)
      .max(24 * 14)
      .optional(),
    reason: Reason,
  }),
  z.object({ type: z.literal("unpin") }),
  z.object({ type: z.literal("feature"), rank: z.number().int().min(0).max(99).optional() }),
  z.object({ type: z.literal("unfeature") }),
  z.object({
    type: z.literal("headline"),
    headline: z.string().trim().min(5).max(200).nullable(),
    reason: Reason,
  }),
  z.object({ type: z.literal("ai_block"), blocked: z.boolean(), reason: Reason }),
  z.object({
    type: z.literal("sensitive"),
    sensitiveClass: SensitiveClassSchema.nullable(),
    reason: Reason,
  }),
  z.object({ type: z.literal("election_political"), value: z.boolean(), reason: Reason }),
  z.object({ type: z.literal("revert_ai"), reason: z.string().trim().min(3).max(300) }),
  z.object({ type: z.literal("recompute") }),
]);
export type AdminStoryAction = z.infer<typeof AdminStoryActionSchema>;
export const AdminMergeSchema = z.object({ into: z.string().min(6).max(40), reason: Reason });
export const AdminArticleListQuerySchema = z.object({
  q: z.string().max(120).optional(),
  sourceId: SourceIdSchema.optional(),
  state: z.enum(["visible", "hidden", "taken_down"]).optional(),
  limit: Limit(50, 100),
});
export const AdminArticleActionSchema = z.object({
  type: z.enum(["hide", "unhide", "split"]),
  reason: Reason,
});

// ---- takedowns / corrections / reports / log ----------------------------------------------------------
export const AdminTakedownListQuerySchema = z.object({
  status: z.enum(["received", "acknowledged", "interim_applied", "decided", "rejected"]).optional(),
  open: Bool.optional(),
  limit: Limit(),
});
export const AdminTakedownResolveSchema = z.object({
  outcome: z.enum(["decided", "rejected"]),
  decision: z.string().trim().min(5).max(2000),
});
export const AdminCorrectionCreateSchema = z.object({
  subjectKind: z.enum(["article", "story", "ai_text", "digest", "ask"]),
  subjectId: z.string().max(40).optional(),
  subjectPath: z.string().startsWith("/").max(300).optional(),
  whatChanged: z.string().trim().min(5).max(1000),
  reason: z.string().trim().min(3).max(500),
  isPublic: z.boolean().default(true),
});
export const AdminReportListQuerySchema = z.object({ handled: Bool.optional(), limit: Limit() });
export const AdminLogQuerySchema = z.object({
  subjectKind: z.string().max(40).optional(),
  subjectId: z.string().max(60).optional(),
  action: z.string().max(60).optional(),
  limit: Limit(100, 500),
});
export { TAKEDOWN_SCOPES };

// ---- settings / election ------------------------------------------------------------------------------
export const AdminSettingKeySchema = z.string().regex(/^[a-z0-9][a-z0-9._-]{0,63}$/);
export const AdminSettingPutSchema = z.object({ value: z.unknown() });
export const AdminElectionSchema = z.object({
  enabled: z.boolean(),
  banner: z.string().trim().max(300).nullable().optional(),
  reason: Reason,
});
export const AdminElectionStatusSchema = z.object({
  enabled: z.boolean(),
  env: z.boolean(),
  setting: z.boolean(),
  banner: z.string().nullable(),
});

// ---- social / alerts / digests ------------------------------------------------------------------------
export const AdminSocialListQuerySchema = z.object({ state: z.string().max(30).optional(), limit: Limit() });
export const AdminSocialEnqueueSchema = z.object({
  channel: z.enum(["instagram", "facebook", "whatsapp"]),
  format: z.enum(["story", "portrait", "square", "og"]).optional(),
  subjectKind: z.enum(["story", "article", "digest", "services", "recap"]).default("story"),
  subjectId: z.string().max(60).nullable().optional(),
  scheduledFor: IsoDateTimeSchema.optional(),
  caption: z.string().max(2200).optional(),
});
export const AdminScheduleSchema = z.object({ at: IsoDateTimeSchema });
export const AdminAlertSchema = z.object({
  storyId: z.string().min(6).max(40),
  push: z.boolean().default(true),
  channels: z
    .array(z.enum(["instagram", "facebook", "whatsapp"]))
    .max(3)
    .default([]),
});
export const AdminDigestEditSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  script: z.string().max(6000).optional(),
  whatsappText: z.string().max(3000).optional(),
  items: z
    .array(
      z.object({
        storyShortId: z.string().min(6).max(12),
        headline: z.string().min(3).max(220),
        line: z.string().max(400),
      }),
    )
    .max(12)
    .optional(),
});
export const AdminDigestBuildSchema = z.object({
  date: IsoDateSchema,
  edition: z.enum(["morning", "evening"]),
});
export const AdminDigestWithdrawSchema = z.object({ reason: z.string().trim().min(3).max(300) });

// ---- analytics / sponsors ------------------------------------------------------------------------------
export const AdminRangeQuerySchema = z.object({
  from: IsoDateSchema.optional(),
  to: IsoDateSchema.optional(),
  days: z.coerce.number().int().min(1).max(90).optional(),
});
export const AdminSponsorSchema = z.object({
  name: z.string().trim().min(2).max(120),
  targetUrl: z.string().url().max(500),
  placement: z.enum(["feed-card", "story-footer", "rehber", "digest"]),
  creative: z.object({
    headline: z.string().trim().min(3).max(120),
    body: z.string().max(300).optional(),
    imagePath: z.string().max(300).optional(),
  }),
  startsAt: IsoDateTimeSchema.nullable().optional(),
  endsAt: IsoDateTimeSchema.nullable().optional(),
  active: z.boolean().optional(),
});
export const AdminSponsorPatchSchema = AdminSponsorSchema.partial();
export const SponsorEventSchema = z.object({ kind: z.enum(["impression", "click"]) });
export const SPONSOR_LABEL = "Sponsorlu" as const;

// ---- ops ------------------------------------------------------------------------------------------------
export const AdminServicePharmaciesSchema = z.object({
  date: IsoDateSchema,
  items: z.array(z.record(z.string(), z.unknown())).max(200),
});
export const AdminHealthBoardSchema = AdminObjectSchema;
