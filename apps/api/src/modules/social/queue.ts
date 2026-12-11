import { ulid } from "../../lib/ids";
import { adapterFor } from "./adapters";
import type { CaptionKind, Lang } from "./captions";
import { type Composed, compose, type PostChannel, type SubjectKind } from "./compose";
import { isDryRun } from "./policy";
import { renderCardCached } from "./render";
import type { SocialDeps } from "./types";

export type PostState =
  | "draft"
  | "pending_approval"
  | "approved"
  | "scheduled"
  | "published"
  | "dry_run"
  | "failed"
  | "blocked"
  | "cancelled";

/** State machine: published, dry_run and cancelled are terminal; blocked can only be cancelled (no override of the legal gate). */
export const TRANSITIONS: Record<PostState, PostState[]> = {
  draft: ["pending_approval", "approved", "scheduled", "blocked", "cancelled"],
  pending_approval: ["approved", "scheduled", "blocked", "cancelled"],
  approved: ["scheduled", "published", "dry_run", "failed", "blocked", "cancelled"],
  scheduled: ["published", "dry_run", "failed", "blocked", "cancelled"],
  failed: ["scheduled", "cancelled"],
  blocked: ["cancelled"],
  published: [],
  dry_run: [],
  cancelled: [],
};

export interface EnqueueInput {
  channel: PostChannel;
  format?: string;
  subjectKind: SubjectKind;
  subjectId?: string | null;
  kind?: CaptionKind;
  lang?: Lang;
  scheduledFor?: string | null;
  caption?: string;
  hashtags?: string[];
  /** Skip the human approval step (autopilot). Ignored when the gate blocks. */
  autoApprove?: boolean;
}
export interface PostRow {
  id: string;
  channel: string;
  format: string;
  subjectKind: string;
  subjectId: string | null;
  caption: string;
  hashtags: string[];
  shortLinkId: string | null;
  state: PostState;
  blockedReason: string | null;
  scheduledFor: string | null;
  publishedAt: string | null;
  externalId: string | null;
  error: string | null;
  approvedBy: string | null;
  createdAt: string;
}

interface Raw {
  id: string;
  channel: string;
  format: string;
  subject_kind: string;
  subject_id: string | null;
  caption: string;
  hashtags: string | null;
  short_link_id: string | null;
  state: PostState;
  blocked_reason: string | null;
  scheduled_for: string | null;
  published_at: string | null;
  external_id: string | null;
  error: string | null;
  approved_by: string | null;
  created_at: string;
}
const toRow = (r: Raw): PostRow => ({
  id: r.id,
  channel: r.channel,
  format: r.format,
  subjectKind: r.subject_kind,
  subjectId: r.subject_id,
  caption: r.caption,
  hashtags: r.hashtags ? (JSON.parse(r.hashtags) as string[]) : [],
  shortLinkId: r.short_link_id,
  state: r.state,
  blockedReason: r.blocked_reason,
  scheduledFor: r.scheduled_for,
  publishedAt: r.published_at,
  externalId: r.external_id,
  error: r.error,
  approvedBy: r.approved_by,
  createdAt: r.created_at,
});

export function getPost(deps: SocialDeps, id: string): PostRow | null {
  const r = deps.db.sqlite.prepare("SELECT * FROM social_posts WHERE id = ?").get(id) as Raw | undefined;
  return r ? toRow(r) : null;
}
export function listPosts(deps: SocialDeps, opts: { state?: string; limit?: number } = {}): PostRow[] {
  const rows = (
    opts.state
      ? deps.db.sqlite
          .prepare("SELECT * FROM social_posts WHERE state = ? ORDER BY created_at DESC LIMIT ?")
          .all(opts.state, opts.limit ?? 100)
      : deps.db.sqlite
          .prepare("SELECT * FROM social_posts ORDER BY created_at DESC LIMIT ?")
          .all(opts.limit ?? 100)
  ) as Raw[];
  return rows.map(toRow);
}

const nowIso = (deps: SocialDeps) => new Date(deps.clock.now()).toISOString();

export function transition(
  deps: SocialDeps,
  id: string,
  to: PostState,
  patch: Partial<{
    blockedReason: string | null;
    error: string | null;
    externalId: string | null;
    publishedAt: string | null;
    approvedBy: string | null;
    scheduledFor: string | null;
  }> = {},
): PostRow {
  const cur = getPost(deps, id);
  if (!cur) throw new Error(`post not found: ${id}`);
  if (cur.state !== to && !TRANSITIONS[cur.state].includes(to))
    throw new Error(`illegal transition ${cur.state} -> ${to}`);
  const now = nowIso(deps);
  deps.db.sqlite
    .prepare(
      `UPDATE social_posts SET state = ?, blocked_reason = COALESCE(?, blocked_reason), error = ?, external_id = COALESCE(?, external_id),
       published_at = COALESCE(?, published_at), approved_by = COALESCE(?, approved_by), approved_at = CASE WHEN ? IS NOT NULL THEN ? ELSE approved_at END,
       scheduled_for = COALESCE(?, scheduled_for), updated_at = ? WHERE id = ?`,
    )
    .run(
      to,
      patch.blockedReason ?? null,
      patch.error ?? null,
      patch.externalId ?? null,
      patch.publishedAt ?? null,
      patch.approvedBy ?? null,
      patch.approvedBy ?? null,
      now,
      patch.scheduledFor ?? null,
      now,
      id,
    );
  return getPost(deps, id) as PostRow;
}

/** Has this subject already been queued for the channel (any non-cancelled state)? */
export function alreadyQueued(
  deps: SocialDeps,
  channel: string,
  subjectKind: string,
  subjectId: string,
): boolean {
  return !!deps.db.sqlite
    .prepare(
      "SELECT 1 FROM social_posts WHERE channel = ? AND subject_kind = ? AND subject_id = ? AND state != 'cancelled' LIMIT 1",
    )
    .get(channel, subjectKind, subjectId);
}

const defaultFormat = (channel: PostChannel, subjectKind: SubjectKind): string =>
  channel === "instagram"
    ? subjectKind === "digest"
      ? "carousel"
      : "portrait"
    : channel === "facebook"
      ? "link"
      : subjectKind === "story" || subjectKind === "article"
        ? "square"
        : "digest";

/** ARCHITECTURE section 6 enqueuePost: state 'blocked' with blockedReason when canAutopost fails. */
export function enqueuePost(deps: SocialDeps, input: EnqueueInput): PostRow {
  const format = input.format ?? defaultFormat(input.channel, input.subjectKind);
  const id = ulid();
  const now = nowIso(deps);
  let composed: Composed | null = null;
  let failure: string | null = null;
  try {
    composed = compose(deps, {
      channel: input.channel,
      format,
      subjectKind: input.subjectKind,
      subjectId: input.subjectId,
      kind: input.kind,
      lang: input.lang,
    });
  } catch (e) {
    failure = (e as Error).message;
  }
  const blocked = failure ?? (composed && !composed.verdict.ok ? composed.verdict.reasons.join(",") : null);
  const autoApprove =
    input.autoApprove === true && (isDryRun(deps) || process.env.ADA_SOCIAL_AUTOAPPROVE === "1");
  const state: PostState = blocked
    ? "blocked"
    : input.scheduledFor || autoApprove
      ? "scheduled"
      : "pending_approval";
  const caption = input.caption ?? composed?.caption ?? "";
  const hashtags = input.hashtags ?? composed?.hashtags ?? [];
  const linkId = composed?.link
    ? ((
        deps.db.sqlite.prepare("SELECT id FROM short_links WHERE code = ?").get(composed.link.code) as
          | { id: string }
          | undefined
      )?.id ?? null)
    : null;
  deps.db.sqlite
    .prepare(
      `INSERT INTO social_posts (id, channel, format, subject_kind, subject_id, caption, hashtags, short_link_id, state, blocked_reason, scheduled_for, approved_by, approved_at, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      id,
      input.channel,
      format,
      input.subjectKind,
      input.subjectId ?? null,
      caption,
      JSON.stringify(hashtags),
      linkId,
      state,
      blocked,
      input.scheduledFor ?? (state === "scheduled" ? now : null),
      state === "scheduled" && autoApprove ? "autopilot" : null,
      state === "scheduled" && autoApprove ? now : null,
      now,
      now,
    );
  return getPost(deps, id) as PostRow;
}

export function approvePost(deps: SocialDeps, id: string, actor: string): PostRow {
  const p = getPost(deps, id);
  if (!p) throw new Error(`post not found: ${id}`);
  if (p.state !== "pending_approval" && p.state !== "draft")
    throw new Error(`cannot approve a post in state ${p.state}`);
  // re-check the legal gate at approval time
  const c = compose(deps, {
    channel: p.channel as PostChannel,
    format: p.format,
    subjectKind: p.subjectKind as SubjectKind,
    subjectId: p.subjectId,
  });
  if (!c.verdict.ok) return transition(deps, id, "blocked", { blockedReason: c.verdict.reasons.join(",") });
  return transition(deps, id, "scheduled", {
    approvedBy: actor,
    scheduledFor: p.scheduledFor ?? nowIso(deps),
  });
}
export const cancelPost = (deps: SocialDeps, id: string): PostRow => transition(deps, id, "cancelled");

/** Public image URL of a card (JPEG for Instagram, PNG otherwise). */
export function mediaUrl(
  deps: SocialDeps,
  subject: import("./types").SocialSubject,
  fmt: string,
  ext: "png" | "jpg",
  variant = "dark",
): string {
  const base = deps.config.ADA_API_URL.replace(/\/+$/, "");
  const q = `f=${fmt}&v=${variant}`;
  switch (subject.kind) {
    case "story":
      return `${base}/og/story/${subject.ref}.${ext}?${q}`;
    case "article":
      return `${base}/og/article/${subject.ref}.${ext}?${q}`;
    case "category":
      return `${base}/og/category/${subject.slug}.${ext}?${q}`;
    case "rehber":
      return `${base}/og/rehber/${subject.rehber}.${ext}?${q}`;
    case "digest":
      return `${base}/og/digest/${subject.edition}-${subject.slide}.${ext}?${q}${subject.date ? `&date=${subject.date}` : ""}`;
  }
}

export interface PublishOutcome {
  id: string;
  state: PostState;
  note?: string;
}

/** Publish everything due. Dry-run (default) renders the cards and ends in 'dry_run'. Returns processed count. */
export async function publishDue(deps: SocialDeps, opts: { limit?: number } = {}): Promise<number> {
  const due = deps.db.sqlite
    .prepare(
      "SELECT id FROM social_posts WHERE state IN ('approved','scheduled') AND (scheduled_for IS NULL OR scheduled_for <= ?) ORDER BY scheduled_for ASC LIMIT ?",
    )
    .all(nowIso(deps), opts.limit ?? 20) as { id: string }[];
  let n = 0;
  for (const { id } of due) {
    const post = getPost(deps, id);
    if (!post || (post.state !== "scheduled" && post.state !== "approved")) continue;
    n++;
    let c: Composed;
    try {
      c = compose(deps, {
        channel: post.channel as PostChannel,
        format: post.format,
        subjectKind: post.subjectKind as SubjectKind,
        subjectId: post.subjectId,
      });
    } catch (e) {
      transition(deps, id, "blocked", { blockedReason: `subject-unavailable:${(e as Error).message}` });
      continue;
    }
    if (!c.verdict.ok) {
      transition(deps, id, "blocked", { blockedReason: c.verdict.reasons.join(",") });
      continue;
    }
    // render every card (also warms the disk cache the platforms will fetch from)
    const variant = "dark";
    let degraded = false;
    try {
      for (const m of c.media)
        degraded = (await renderCardCached(deps, m.subject, m.fmt, variant)).degraded || degraded;
    } catch (e) {
      transition(deps, id, "failed", { error: `render: ${(e as Error).message}` });
      continue;
    }
    const adapter = adapterFor(post.channel);
    if (isDryRun(deps) || !adapter || !adapter.configured(deps)) {
      transition(deps, id, "dry_run", {
        error: isDryRun(deps) ? null : adapter ? "credentials missing: ran as dry-run" : "no adapter",
        publishedAt: null,
      });
      deps.log.info({ postId: id, channel: post.channel, dry: true }, "social post dry-run");
      continue;
    }
    if (degraded) {
      transition(deps, id, "scheduled", { error: "photo unavailable, retrying" });
      continue;
    }
    const ext = post.channel === "instagram" ? "jpg" : "png";
    const res = await adapter.publish(deps, {
      postId: id,
      channel: adapter.channel,
      format: post.format,
      caption: post.caption,
      mediaUrls: c.media.map((m) => mediaUrl(deps, m.subject, m.fmt, ext, variant)),
      linkUrl: c.link?.url ?? null,
      aiGenerated: c.ai,
    });
    if (res.ok)
      transition(deps, id, "published", { externalId: res.externalId ?? null, publishedAt: nowIso(deps) });
    else if (res.retryable)
      deps.db.sqlite
        .prepare("UPDATE social_posts SET error = ?, updated_at = ? WHERE id = ?")
        .run(res.error ?? "retryable", nowIso(deps), id);
    else transition(deps, id, "failed", { error: res.error ?? "failed" });
  }
  return n;
}
