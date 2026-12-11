import { type ReportCreate, storyPath } from "@ada/shared";
import { newId } from "../../db/util";
import { logModeration, nowOf, type OutputRow } from "./store";
import type { AiDeps } from "./types";

/** 3 distinct reporters revert an AI text (CONTENT-POLICY 5.12). */
export const REPORTS_TO_REVERT = 3;

/** Strip contact details/URLs from free text so reports never carry PII. */
export function redactNote(note: string | undefined): string | null {
  if (!note) return null;
  const r = note
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/gu, "[e-posta]")
    .replace(/https?:\/\/\S+/gu, "[bağlantı]")
    .replace(/(?:\+?\d[\s-]?){9,}/gu, "[numara]")
    .trim();
  return r.slice(0, 500) || null;
}

/** Revert one output set to extractive: all ok rows of the subject, block regeneration, log + correction. */
export function revertAi(deps: AiDeps, outputId: string, reason: string, actor: string): void {
  const row = deps.db.sqlite.prepare("SELECT * FROM ai_outputs WHERE id = ?").get(outputId) as
    | OutputRow
    | undefined;
  if (!row) return;
  const now = nowOf(deps);
  const sqlite = deps.db.sqlite;
  const wasPublic =
    (
      sqlite
        .prepare(
          "SELECT COUNT(*) AS n FROM ai_outputs WHERE subject_kind = ? AND subject_id = ? AND status = 'ok'",
        )
        .get(row.subject_kind, row.subject_id) as { n: number }
    ).n > 0;
  sqlite.transaction(() => {
    sqlite
      .prepare(
        `UPDATE ai_outputs SET status = 'reverted', review_state = 'flagged', refusal_reason = COALESCE(refusal_reason, 'reported'), updated_at = ?
         WHERE subject_kind = ? AND subject_id = ? AND (status = 'ok' OR id = ?)`,
      )
      .run(now, row.subject_kind, row.subject_id, outputId);
    let path: string | null = null;
    if (row.subject_kind === "story") {
      sqlite
        .prepare("UPDATE stories SET ai_blocked = 1, neutral_title = NULL WHERE id = ?")
        .run(row.subject_id);
      const s = sqlite.prepare("SELECT slug, short_id FROM stories WHERE id = ?").get(row.subject_id) as
        | { slug: string; short_id: string }
        | undefined;
      if (s) path = storyPath(s.slug, s.short_id);
    }
    if (wasPublic) {
      sqlite
        .prepare(
          `INSERT INTO corrections (id, subject_kind, subject_id, subject_path, what_changed, reason, actor, is_public, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        )
        .run(
          newId(deps.clock.now()),
          row.subject_kind,
          row.subject_id,
          path,
          "AI özeti geri alındı; içerik kaynak özetine döndürüldü.",
          reason,
          actor,
          now,
        );
    }
    logModeration(deps, {
      actor,
      action: "ai_revert",
      subjectKind: row.subject_kind,
      subjectId: row.subject_id,
      reason,
      detail: { outputId },
    });
  })();
}

export interface ReportOutcome {
  id: string;
  receivedAt: string;
  reverted: boolean;
}

/** Record a "Hatalı mı?" report; the 3rd distinct reporter reverts the AI text. */
export function recordReport(deps: AiDeps, target: ReportCreate, actorHash: string): ReportOutcome {
  const sqlite = deps.db.sqlite;
  const receivedAt = nowOf(deps);
  let subjectKind: "story" | "article" | null = null;
  let subjectId: string | null = null;
  if (target.targetShortId) {
    const st = sqlite.prepare("SELECT id FROM stories WHERE short_id = ?").get(target.targetShortId) as
      | { id: string }
      | undefined;
    const ar = st
      ? undefined
      : (sqlite.prepare("SELECT id FROM articles WHERE short_id = ?").get(target.targetShortId) as
          | { id: string }
          | undefined);
    if (st) [subjectKind, subjectId] = ["story", st.id];
    else if (ar) [subjectKind, subjectId] = ["article", ar.id];
  }
  const dup = sqlite
    .prepare(
      `SELECT id FROM reports WHERE actor_hash = ? AND target_kind = ? AND COALESCE(target_id, '') = ? AND COALESCE(ai_kind, '') = ?`,
    )
    .get(actorHash, target.targetKind, subjectId ?? target.targetShortId ?? "", target.aiKind ?? "") as
    | { id: string }
    | undefined;
  const id = dup?.id ?? newId(deps.clock.now());
  if (!dup) {
    sqlite
      .prepare(
        `INSERT INTO reports (id, target_kind, target_id, ai_kind, reason, note, actor_hash, handled, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      )
      .run(
        id,
        target.targetKind,
        subjectId ?? target.targetShortId ?? null,
        target.aiKind ?? null,
        target.reason,
        redactNote(target.note),
        actorHash,
        receivedAt,
      );
  }
  let reverted = false;
  if (target.targetKind === "ai_text" && subjectId && subjectKind) {
    if (!dup)
      sqlite
        .prepare(
          "UPDATE ai_outputs SET report_count = report_count + 1 WHERE subject_kind = ? AND subject_id = ? AND status = 'ok'",
        )
        .run(subjectKind, subjectId);
    const n = (
      sqlite
        .prepare(
          "SELECT COUNT(DISTINCT actor_hash) AS n FROM reports WHERE target_kind = 'ai_text' AND target_id = ?",
        )
        .get(subjectId) as { n: number }
    ).n;
    if (n >= REPORTS_TO_REVERT) {
      const ok = sqlite
        .prepare(
          "SELECT id FROM ai_outputs WHERE subject_kind = ? AND subject_id = ? AND status = 'ok' ORDER BY created_at DESC LIMIT 1",
        )
        .get(subjectKind, subjectId) as { id: string } | undefined;
      if (ok) {
        revertAi(deps, ok.id, `${REPORTS_TO_REVERT} kullanıcı bildirimi`, "system");
        reverted = true;
      }
    }
  }
  return { id, receivedAt, reverted };
}
