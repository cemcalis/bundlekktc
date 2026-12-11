import { nowIso } from "../../db/util";
import { errors } from "../../lib/errors";
import { maybePushBreaking, type PushDecision } from "../push/service";
import { type Composed, compose, type PostChannel, type SubjectKind } from "../social/compose";
import {
  approvePost,
  cancelPost,
  enqueuePost,
  getPost,
  listPosts,
  mediaUrl,
  type PostRow,
  publishDue,
  transition,
} from "../social/queue";
import { isElectionMode, logModeration } from "./settings";
import type { AdminDeps } from "./types";

/** Maps the social module's plain Errors (state machine, missing rows) to the admin error envelope. */
function guard<T>(fn: () => T): T {
  try {
    return fn();
  } catch (e) {
    if (e instanceof Error && !("status" in e)) {
      if (/not found/i.test(e.message)) throw errors.notFound(e.message);
      if (/illegal transition|cannot approve/i.test(e.message)) throw errors.conflict(e.message);
    }
    throw e;
  }
}

export const toPostDto = (p: PostRow) => ({
  id: p.id,
  channel: p.channel,
  format: p.format,
  subjectKind: p.subjectKind,
  subjectId: p.subjectId,
  caption: p.caption,
  hashtags: p.hashtags,
  state: p.state,
  blockedReason: p.blockedReason,
  scheduledFor: p.scheduledFor,
  publishedAt: p.publishedAt,
  externalId: p.externalId,
  error: p.error,
  createdAt: p.createdAt,
});

export const SOCIAL_CHANNELS = ["instagram", "facebook", "whatsapp"] as const;

export function listSocialPosts(deps: AdminDeps, q: { state?: string | undefined; limit: number }) {
  return {
    items: listPosts(deps, { ...(q.state ? { state: q.state } : {}), limit: q.limit }).map(toPostDto),
  };
}

export function getSocialPost(deps: AdminDeps, id: string) {
  const p = getPost(deps, id);
  if (!p) throw errors.notFound("post not found");
  return p;
}

export function enqueueSocial(
  deps: AdminDeps,
  b: {
    channel: PostChannel;
    format?: string | undefined;
    subjectKind: SubjectKind;
    subjectId?: string | null | undefined;
    scheduledFor?: string | undefined;
    caption?: string | undefined;
  },
  actor: string,
) {
  const p = guard(() =>
    enqueuePost(deps, {
      channel: b.channel,
      subjectKind: b.subjectKind,
      ...(b.format ? { format: b.format } : {}),
      ...(b.subjectId !== undefined ? { subjectId: b.subjectId } : {}),
      ...(b.scheduledFor ? { scheduledFor: b.scheduledFor } : {}),
      ...(b.caption ? { caption: b.caption } : {}),
    }),
  );
  logModeration(deps, {
    actor,
    action: "social.enqueue",
    subjectKind: "social_post",
    subjectId: p.id,
    detail: { channel: b.channel, state: p.state, blockedReason: p.blockedReason },
  });
  return p;
}

export function approveSocial(deps: AdminDeps, id: string, actor: string) {
  getSocialPost(deps, id);
  const p = guard(() => approvePost(deps, id, actor));
  logModeration(deps, {
    actor,
    action: "social.approve",
    subjectKind: "social_post",
    subjectId: id,
    detail: { state: p.state, blockedReason: p.blockedReason },
  });
  return p;
}

/** Schedules a post; the legal gate is re-checked now, so a post that became ineligible ends as blocked. */
export function scheduleSocial(deps: AdminDeps, id: string, at: string, actor: string) {
  const cur = getSocialPost(deps, id);
  if (Date.parse(at) < deps.clock.now() - 60_000) throw errors.validation("schedule time is in the past");
  const c = guard(() =>
    compose(deps, {
      channel: cur.channel as PostChannel,
      format: cur.format,
      subjectKind: cur.subjectKind as SubjectKind,
      subjectId: cur.subjectId,
    }),
  );
  const p = guard(() =>
    c.verdict.ok
      ? transition(deps, id, "scheduled", { scheduledFor: at, approvedBy: actor })
      : transition(deps, id, "blocked", { blockedReason: c.verdict.reasons.join(",") }),
  );
  logModeration(deps, {
    actor,
    action: "social.schedule",
    subjectKind: "social_post",
    subjectId: id,
    detail: { at, state: p.state },
  });
  return p;
}

export function cancelSocial(deps: AdminDeps, id: string, actor: string) {
  getSocialPost(deps, id);
  const p = guard(() => cancelPost(deps, id));
  logModeration(deps, { actor, action: "social.cancel", subjectKind: "social_post", subjectId: id });
  return p;
}

export async function publishNowSocial(deps: AdminDeps, id: string, actor: string) {
  const cur = getSocialPost(deps, id);
  if (cur.state === "published" || cur.state === "dry_run")
    throw errors.conflict(`post already ${cur.state}`);
  if (cur.state !== "scheduled" && cur.state !== "approved")
    scheduleSocial(deps, id, nowIso(deps.clock.now()), actor);
  else
    guard(() =>
      transition(deps, id, "scheduled", { scheduledFor: nowIso(deps.clock.now()), approvedBy: actor }),
    );
  const after = getSocialPost(deps, id);
  if (after.state === "scheduled") await publishDue(deps, { limit: 20 });
  const p = getSocialPost(deps, id);
  logModeration(deps, {
    actor,
    action: "social.publish_now",
    subjectKind: "social_post",
    subjectId: id,
    detail: { state: p.state, dryRun: deps.config.ADA_DRY_RUN_SOCIAL },
  });
  return p;
}

export function previewSocial(deps: AdminDeps, id: string) {
  const p = getSocialPost(deps, id);
  const c: Composed = guard(() =>
    compose(deps, {
      channel: p.channel as PostChannel,
      format: p.format,
      subjectKind: p.subjectKind as SubjectKind,
      subjectId: p.subjectId,
    }),
  );
  return {
    post: toPostDto(p),
    caption: p.caption || c.caption,
    hashtags: p.hashtags.length ? p.hashtags : c.hashtags,
    link: c.link?.url ?? null,
    media: c.media.map((m) => ({
      format: m.fmt,
      url: mediaUrl(deps, m.subject, m.fmt, p.channel === "instagram" ? "jpg" : "png"),
    })),
    verdict: { ok: c.verdict.ok, reasons: c.verdict.reasons },
    ai: c.ai,
    dryRun: deps.config.ADA_DRY_RUN_SOCIAL,
  };
}

// ---- manual breaking alert --------------------------------------------------------------------------

export interface AlertReport {
  storyId: string;
  shortId: string;
  push:
    | (Pick<PushDecision, "ok" | "reasons" | "dryRun" | "eligible" | "sent"> & {
        skipped: PushDecision["skipped"];
      })
    | null;
  social: { channel: string; postId: string; state: string; blockedReason: string | null }[];
}

/**
 * Manual breaking alert for a story: push (via maybePushBreaking, which keeps caps, quiet hours and the legal
 * gate) and social posts (queued, approved by this action, published by the scheduler or dry-run). An editor
 * cannot push a sensitive or election-political item through this path: the gates are not bypassable.
 */
export async function sendAlert(
  deps: AdminDeps,
  b: { storyId: string; push: boolean; channels: PostChannel[] },
  actor: string,
): Promise<AlertReport> {
  const s = deps.db.sqlite
    .prepare("SELECT id, short_id, state FROM stories WHERE id = ? OR short_id = ?")
    .get(b.storyId, b.storyId) as { id: string; short_id: string; state: string } | undefined;
  if (!s) throw errors.notFound("story not found");
  if (s.state !== "visible") throw errors.conflict(`story is ${s.state}`);
  const rep: AlertReport = { storyId: s.id, shortId: s.short_id, push: null, social: [] };
  if (b.push) {
    const d = await maybePushBreaking({ ...deps, log: deps.log as never, isElectionMode }, s.id);
    rep.push = {
      ok: d.ok,
      reasons: d.reasons,
      dryRun: d.dryRun,
      eligible: d.eligible,
      sent: d.sent,
      skipped: d.skipped,
    };
  }
  for (const channel of b.channels) {
    let p = guard(() =>
      enqueuePost(deps, { channel, subjectKind: "story", subjectId: s.short_id, kind: "breaking" }),
    );
    if (p.state === "pending_approval") p = guard(() => approvePost(deps, p.id, actor));
    rep.social.push({ channel, postId: p.id, state: p.state, blockedReason: p.blockedReason });
  }
  logModeration(deps, { actor, action: "alert.send", subjectKind: "story", subjectId: s.id, detail: rep });
  return rep;
}
