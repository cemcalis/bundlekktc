import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { bool, createdAt, json, pk, updatedAt } from "./_helpers";

/** Takedown / opt-out requests. `receivedAt` starts the 24 h interim-measure SLA (CONTENT-POLICY §11). */
export const takedowns = sqliteTable(
  "takedowns",
  {
    id: pk(),
    receivedAt: text("received_at").notNull(),
    channel: text("channel").notNull().default("form"),
    requesterName: text("requester_name").notNull(),
    requesterEmail: text("requester_email").notNull(),
    organization: text("organization"),
    role: text("role"),
    sourceId: text("source_id"),
    url: text("url"),
    scope: json<string[]>("scope").notNull(),
    message: text("message").notNull(),
    acknowledgeBy: text("acknowledge_by").notNull(),
    interimDueAt: text("interim_due_at").notNull(),
    /** received | acknowledged | interim_applied | decided | rejected */
    status: text("status").notNull().default("received"),
    acknowledgedAt: text("acknowledged_at"),
    interimAppliedAt: text("interim_applied_at"),
    decidedAt: text("decided_at"),
    decision: text("decision"),
    handledBy: text("handled_by"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("takedowns_status_idx").on(t.status, t.interimDueAt)],
);

/** Public corrections log (feeds /duzeltmeler). */
export const corrections = sqliteTable(
  "corrections",
  {
    id: pk(),
    subjectKind: text("subject_kind").notNull(),
    subjectId: text("subject_id"),
    subjectPath: text("subject_path"),
    whatChanged: text("what_changed").notNull(),
    reason: text("reason").notNull(),
    actor: text("actor").notNull(),
    isPublic: bool("is_public").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [index("corrections_created_idx").on(t.createdAt)],
);

/** "Hatalı mı?" / "Bildir" reports. Deduped by a daily-salted actor hash; no device link. */
export const reports = sqliteTable(
  "reports",
  {
    id: pk(),
    targetKind: text("target_kind").notNull(),
    targetId: text("target_id"),
    aiKind: text("ai_kind"),
    reason: text("reason").notNull(),
    note: text("note"),
    actorHash: text("actor_hash").notNull(),
    handled: bool("handled").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("reports_target_idx").on(t.targetKind, t.targetId, t.aiKind)],
);

/** Every moderation/admin action (who, when, what, why), retained 5 years (CONTENT-POLICY §12). */
export const moderationLog = sqliteTable(
  "moderation_log",
  {
    id: pk(),
    at: text("at").notNull(),
    actor: text("actor").notNull(),
    action: text("action").notNull(),
    subjectKind: text("subject_kind").notNull(),
    subjectId: text("subject_id"),
    reason: text("reason"),
    detail: json<unknown>("detail"),
    seq: integer("seq"),
  },
  (t) => [
    index("moderation_log_at_idx").on(t.at),
    index("moderation_log_subject_idx").on(t.subjectKind, t.subjectId),
  ],
);
