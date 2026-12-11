import { TAKEDOWN_SLA_HOURS, type TakedownCreate } from "@ada/shared";
import { newId, nowIso } from "../../db/util";
import { errors } from "../../lib/errors";
import { logModeration } from "./settings";
import { applyTakedown } from "./takedown";
import type { AdminDeps } from "./types";

const HOUR = 3_600_000;

/** Public intake: POST /v1/takedowns. The 24 h interim-measure clock starts at receivedAt. */
export function createTakedown(deps: AdminDeps, body: TakedownCreate) {
  const now = deps.clock.now();
  const id = newId(now);
  const receivedAt = nowIso(now);
  const acknowledgeBy = nowIso(now + TAKEDOWN_SLA_HOURS.acknowledge * HOUR);
  const interimMeasureBy = nowIso(now + TAKEDOWN_SLA_HOURS.interimMeasure * HOUR);
  if (body.sourceId && !deps.db.sqlite.prepare("SELECT 1 FROM sources WHERE id = ?").get(body.sourceId)) {
    throw errors.validation(`unknown sourceId ${body.sourceId}`);
  }
  deps.db.sqlite.transaction(() => {
    deps.db.sqlite
      .prepare(
        `INSERT INTO takedowns (id, received_at, channel, requester_name, requester_email, organization, role, source_id, url,
           scope, message, acknowledge_by, interim_due_at, status, created_at, updated_at)
         VALUES (?, ?, 'form', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'received', ?, ?)`,
      )
      .run(
        id,
        receivedAt,
        body.requesterName,
        body.requesterEmail,
        body.organization ?? null,
        body.role ?? null,
        body.sourceId ?? null,
        body.url ?? null,
        JSON.stringify(body.scope),
        body.message,
        acknowledgeBy,
        interimMeasureBy,
        receivedAt,
        receivedAt,
      );
    logModeration(deps, {
      actor: "public",
      action: "takedown.received",
      subjectKind: "takedown",
      subjectId: id,
      detail: { scope: body.scope, sourceId: body.sourceId ?? null },
    });
  })();
  return { id, receivedAt, acknowledgeBy, interimMeasureBy };
}

const PUBLIC_KINDS = new Set(["article", "story", "ai_text", "digest", "ask"]);

export function publicCorrections(deps: AdminDeps, limit = 100) {
  const rows = deps.db.sqlite
    .prepare(
      "SELECT id, subject_kind, subject_path, what_changed, created_at FROM corrections WHERE is_public = 1 ORDER BY created_at DESC LIMIT ?",
    )
    .all(limit) as {
    id: string;
    subject_kind: string;
    subject_path: string | null;
    what_changed: string;
    created_at: string;
  }[];
  return {
    items: rows.map((r) => ({
      id: r.id,
      subjectKind: (PUBLIC_KINDS.has(r.subject_kind) ? r.subject_kind : "ai_text") as
        | "article"
        | "story"
        | "ai_text"
        | "digest"
        | "ask",
      subjectPath: r.subject_path,
      summary: r.what_changed,
      correctedAt: r.created_at,
    })),
  };
}

interface TakedownRow {
  id: string;
  received_at: string;
  channel: string;
  requester_name: string;
  requester_email: string;
  organization: string | null;
  role: string | null;
  source_id: string | null;
  url: string | null;
  scope: string;
  message: string;
  acknowledge_by: string;
  interim_due_at: string;
  status: string;
  acknowledged_at: string | null;
  interim_applied_at: string | null;
  decided_at: string | null;
  decision: string | null;
  handled_by: string | null;
}

export const toTakedownDto = (r: TakedownRow, now: number) => ({
  id: r.id,
  receivedAt: r.received_at,
  channel: r.channel,
  requesterName: r.requester_name,
  requesterEmail: r.requester_email,
  organization: r.organization,
  role: r.role,
  sourceId: r.source_id,
  url: r.url,
  scope: JSON.parse(r.scope) as string[],
  message: r.message,
  acknowledgeBy: r.acknowledge_by,
  interimDueAt: r.interim_due_at,
  status: r.status,
  acknowledgedAt: r.acknowledged_at,
  interimAppliedAt: r.interim_applied_at,
  decidedAt: r.decided_at,
  decision: r.decision,
  handledBy: r.handled_by,
  overdue: ["received", "acknowledged"].includes(r.status) && Date.parse(r.interim_due_at) < now,
  hoursLeft: Math.round(((Date.parse(r.interim_due_at) - now) / HOUR) * 10) / 10,
});

export function listTakedowns(
  deps: AdminDeps,
  q: { status?: string | undefined; open?: boolean | undefined; limit: number },
) {
  const where: string[] = [];
  const args: (string | number)[] = [];
  if (q.status) {
    where.push("status = ?");
    args.push(q.status);
  }
  if (q.open) where.push("status IN ('received','acknowledged','interim_applied')");
  const rows = deps.db.sqlite
    .prepare(
      `SELECT * FROM takedowns ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY interim_due_at ASC LIMIT ?`,
    )
    .all(...args, q.limit) as TakedownRow[];
  const now = deps.clock.now();
  return { items: rows.map((r) => toTakedownDto(r, now)) };
}

export function getTakedown(deps: AdminDeps, id: string) {
  const r = deps.db.sqlite.prepare("SELECT * FROM takedowns WHERE id = ?").get(id) as TakedownRow | undefined;
  if (!r) throw errors.notFound("takedown not found");
  return toTakedownDto(r, deps.clock.now());
}

export function acknowledgeTakedown(deps: AdminDeps, id: string, actor: string) {
  const t = getTakedown(deps, id);
  if (t.status !== "received") throw errors.conflict(`takedown is ${t.status}`);
  const ts = nowIso(deps.clock.now());
  deps.db.sqlite
    .prepare(
      "UPDATE takedowns SET status = 'acknowledged', acknowledged_at = ?, handled_by = ?, updated_at = ? WHERE id = ?",
    )
    .run(ts, actor, ts, id);
  logModeration(deps, { actor, action: "takedown.acknowledge", subjectKind: "takedown", subjectId: id });
  return getTakedown(deps, id);
}

export async function applyTakedownRoute(deps: AdminDeps, id: string, actor: string) {
  const report = await applyTakedown(deps, id, actor);
  return { takedown: getTakedown(deps, id), report };
}

export function resolveTakedown(
  deps: AdminDeps,
  id: string,
  body: { outcome: "decided" | "rejected"; decision: string },
  actor: string,
) {
  const t = getTakedown(deps, id);
  if (t.status === "decided" || t.status === "rejected")
    throw errors.conflict(`takedown already ${t.status}`);
  if (
    body.outcome === "decided" &&
    t.status !== "interim_applied" &&
    !t.scope.includes("remove_item") &&
    t.status !== "acknowledged"
  ) {
    throw errors.conflict("acknowledge the request or apply the interim measure before deciding");
  }
  const ts = nowIso(deps.clock.now());
  deps.db.sqlite
    .prepare(
      "UPDATE takedowns SET status = ?, decision = ?, decided_at = ?, handled_by = ?, updated_at = ? WHERE id = ?",
    )
    .run(body.outcome, body.decision, ts, actor, ts, id);
  logModeration(deps, {
    actor,
    action: `takedown.${body.outcome}`,
    subjectKind: "takedown",
    subjectId: id,
    reason: body.decision,
  });
  return getTakedown(deps, id);
}

// ---- corrections / reports / log -----------------------------------------------------------------

export function listCorrections(deps: AdminDeps, limit: number) {
  const rows = deps.db.sqlite
    .prepare("SELECT * FROM corrections ORDER BY created_at DESC LIMIT ?")
    .all(limit) as Record<string, unknown>[];
  return {
    items: rows.map((r) => ({
      id: r.id as string,
      subjectKind: r.subject_kind as string,
      subjectId: (r.subject_id as string | null) ?? null,
      subjectPath: (r.subject_path as string | null) ?? null,
      whatChanged: r.what_changed as string,
      reason: r.reason as string,
      actor: r.actor as string,
      isPublic: !!r.is_public,
      createdAt: r.created_at as string,
    })),
  };
}

export function createCorrection(
  deps: AdminDeps,
  b: {
    subjectKind: string;
    subjectId?: string | undefined;
    subjectPath?: string | undefined;
    whatChanged: string;
    reason: string;
    isPublic: boolean;
  },
  actor: string,
) {
  const id = newId(deps.clock.now());
  deps.db.sqlite.transaction(() => {
    deps.db.sqlite
      .prepare(
        `INSERT INTO corrections (id, subject_kind, subject_id, subject_path, what_changed, reason, actor, is_public, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        b.subjectKind,
        b.subjectId ?? null,
        b.subjectPath ?? null,
        b.whatChanged,
        b.reason,
        actor,
        b.isPublic ? 1 : 0,
        nowIso(deps.clock.now()),
      );
    logModeration(deps, {
      actor,
      action: "correction.create",
      subjectKind: b.subjectKind,
      subjectId: b.subjectId,
      reason: b.reason,
    });
  })();
  return { id };
}

export function listReports(deps: AdminDeps, q: { handled?: boolean | undefined; limit: number }) {
  const rows = deps.db.sqlite
    .prepare(
      `SELECT id, target_kind, target_id, ai_kind, reason, note, handled, created_at FROM reports
       ${q.handled === undefined ? "" : `WHERE handled = ${q.handled ? 1 : 0}`} ORDER BY created_at DESC LIMIT ?`,
    )
    .all(q.limit) as Record<string, unknown>[];
  return {
    items: rows.map((r) => ({
      id: r.id as string,
      targetKind: r.target_kind as string,
      targetId: (r.target_id as string | null) ?? null,
      aiKind: (r.ai_kind as string | null) ?? null,
      reason: r.reason as string,
      note: (r.note as string | null) ?? null,
      handled: !!r.handled,
      createdAt: r.created_at as string,
    })),
  };
}

export function handleReport(deps: AdminDeps, id: string, actor: string) {
  const n = deps.db.sqlite.prepare("UPDATE reports SET handled = 1 WHERE id = ?").run(id).changes;
  if (!n) throw errors.notFound("report not found");
  logModeration(deps, { actor, action: "report.handle", subjectKind: "report", subjectId: id });
  return { id, handled: true as const };
}

export function listModerationLog(
  deps: AdminDeps,
  q: {
    subjectKind?: string | undefined;
    subjectId?: string | undefined;
    action?: string | undefined;
    limit: number;
  },
) {
  const where: string[] = [];
  const args: (string | number)[] = [];
  if (q.subjectKind) {
    where.push("subject_kind = ?");
    args.push(q.subjectKind);
  }
  if (q.subjectId) {
    where.push("subject_id = ?");
    args.push(q.subjectId);
  }
  if (q.action) {
    where.push("action LIKE ?");
    args.push(`${q.action}%`);
  }
  const rows = deps.db.sqlite
    .prepare(
      `SELECT * FROM moderation_log ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY at DESC, seq DESC LIMIT ?`,
    )
    .all(...args, q.limit) as Record<string, unknown>[];
  return {
    items: rows.map((r) => ({
      id: r.id as string,
      at: r.at as string,
      actor: r.actor as string,
      action: r.action as string,
      subjectKind: r.subject_kind as string,
      subjectId: (r.subject_id as string | null) ?? null,
      reason: (r.reason as string | null) ?? null,
      detail: r.detail ? (JSON.parse(r.detail as string) as unknown) : null,
    })),
  };
}
