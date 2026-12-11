import { z } from "zod";
import { LIMITS } from "../constants";
import { IsoDateTimeSchema } from "./common";
import { PlatformSchema } from "./profile";

export const EVENT_NAMES = [
  "app_open",
  "feed_view",
  "story_open",
  "article_open",
  "outbound_click",
  "summary_expand",
  "original_headline_toggle",
  "share",
  "search",
  "bookmark_add",
  "bookmark_remove",
  "follow",
  "mute",
  "digest_play",
  "ask_submit",
  "push_open",
  "rehber_open",
  "district_set",
  "report_ai",
  "install_prompt",
  "prompt_shown",
  "prompt_accept",
  "prompt_dismiss",
  "account_signin",
] as const;
export const EventNameSchema = z.enum(EVENT_NAMES);

const PropValue = z.union([z.string().max(120), z.number(), z.boolean()]);

/**
 * `analyticsId` is a random id generated on the client, independent of the device token, rotated at
 * least every 30 days. `sessionId` is per app session. The server never stores either raw: it keeps
 * hash(id + daily salt) for <= 90 days and aggregates (analytics_daily). No IP, no user text.
 */
export const EventBatchSchema = z.object({
  analyticsId: z.string().min(16).max(64),
  sessionId: z.string().min(8).max(64),
  platform: PlatformSchema,
  appVersion: z.string().max(32).optional(),
  events: z
    .array(
      z.object({
        name: EventNameSchema,
        at: IsoDateTimeSchema,
        /** Allowed: ids (shortId/sourceId/slug), channel, surface, position. Never free text or PII. */
        props: z
          .record(z.string().max(32), PropValue)
          .refine((o) => Object.keys(o).length <= 10, "max 10 props")
          .default({}),
      }),
    )
    .min(1)
    .max(LIMITS.eventsPerBatch),
});
export type EventBatch = z.infer<typeof EventBatchSchema>;
export const EventAckSchema = z.object({ accepted: z.number().int().nonnegative() });
