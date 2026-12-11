import { z } from "zod";
import { newId, nowIso } from "../../db/util";
import type { Deps } from "../content/types";
import { localClock } from "./time";

/** Campaign = one push send (auto, manual, digest). State machine below; every transition is explicit. */
export const CAMPAIGN_STATES = [
  "pending_approval",
  "scheduled",
  "sending",
  "sent",
  "rejected",
  "cancelled",
  "failed",
] as const;
export type CampaignState = (typeof CAMPAIGN_STATES)[number];
export type Tier = "breaking" | "important" | "digest";

const LocaleText = z.object({ title: z.string().min(1).max(80), body: z.string().min(1).max(240) });
export const VariantsSchema = z.record(z.string().min(2).max(8), LocaleText);
export type Variants = z.infer<typeof VariantsSchema>;

/** Audience segment (all keys optional; an empty segment means everybody who allows this tier). */
export const AudienceSchema = z.object({
  /** Test devices only (overrides every other filter). */
  testOnly: z.boolean().optional(),
  /** Only these devices (used by "send test to me" for one test device). */
  deviceIds: z.array(z.string().min(1).max(80)).max(50).optional(),
  platforms: z
    .array(z.enum(["ios", "android", "web"]))
    .max(3)
    .optional(),
  locales: z.array(z.string().min(2).max(8)).max(10).optional(),
  regions: z
    .array(z.enum(["kktc", "tr", "world"]))
    .max(3)
    .optional(),
  districts: z.array(z.string().min(1).max(64)).max(20).optional(),
  /** Device lists topic slugs in its notification settings, or follows the topic. */
  topics: z.array(z.string().min(1).max(64)).max(20).optional(),
  /** Followers of these sources (follows.kind = 'source'). */
  followSources: z.array(z.string().min(1).max(64)).max(20).optional(),
  followTopics: z.array(z.string().min(1).max(64)).max(20).optional(),
});
export type Audience = z.infer<typeof AudienceSchema>;

export interface CampaignStats {
  eligible: number;
  sent: number;
  inboxOnly: number;
  skipped: { quiet: number; cap: number; duplicate: number; gap: number };
  invalidTokens: number;
  failed: number;
  dryRun: boolean;
  /** ms from the story's first report (publisher side) to the push handoff. */
  publisherLagMs: number | null;
  /** ms from our detection to the push handoff. */
  detectLagMs: number | null;
}

export const emptyStats = (): CampaignStats => ({
  eligible: 0,
  sent: 0,
  inboxOnly: 0,
  skipped: { quiet: 0, cap: 0, duplicate: 0, gap: 0 },
  invalidTokens: 0,
  failed: 0,
  dryRun: true,
  publisherLagMs: null,
  detectLagMs: null,
});

export interface CampaignRow {
  id: string;
  kind: "auto" | "manual" | "digest";
  tier: Tier;
  storyId: string | null;
  title: string;
  body: string;
  image: string | null;
  path: string | null;
  url: string | null;
  variants: Variants | null;
  audience: Audience | null;
  state: CampaignState;
  reason: string | null;
  signals: Record<string, unknown> | null;
  templateId: string | null;
  createdBy: string;
  createdAt: string;
  scheduledAt: string | null;
  autoSendAt: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  sentAt: string | null;
  detectedAt: string | null;
  publishedAt: string | null;
  stats: CampaignStats | null;
}

interface Raw {
  id: string;
  kind: string;
  tier: string;
  story_id: string | null;
  title: string;
  body: string;
  image: string | null;
  path: string | null;
  url: string | null;
  variants: string | null;
  audience: string | null;
  state: string;
  reason: string | null;
  signals: string | null;
  template_id: string | null;
  created_by: string;
  created_at: string;
  scheduled_at: string | null;
  auto_send_at: string | null;
  decided_by: string | null;
  decided_at: string | null;
  sent_at: string | null;
  detected_at: string | null;
  published_at: string | null;
  stats: string | null;
}

const j = <T>(s: string | null): T | null => {
  if (!s) return null;
  try {
    return JSON.parse(s) as T;
  } catch {
    return null;
  }
};

const toRow = (r: Raw): CampaignRow => ({
  id: r.id,
  kind: r.kind as CampaignRow["kind"],
  tier: r.tier as Tier,
  storyId: r.story_id,
  title: r.title,
  body: r.body,
  image: r.image,
  path: r.path,
  url: r.url,
  variants: j<Variants>(r.variants),
  audience: j<Audience>(r.audience),
  state: r.state as CampaignState,
  reason: r.reason,
  signals: j<Record<string, unknown>>(r.signals),
  templateId: r.template_id,
  createdBy: r.created_by,
  createdAt: r.created_at,
  scheduledAt: r.scheduled_at,
  autoSendAt: r.auto_send_at,
  decidedBy: r.decided_by,
  decidedAt: r.decided_at,
  sentAt: r.sent_at,
  detectedAt: r.detected_at,
  publishedAt: r.published_at,
  stats: j<CampaignStats>(r.stats),
});

export interface NewCampaign {
  kind: CampaignRow["kind"];
  tier: Tier;
  storyId?: string | null;
  title: string;
  body: string;
  image?: string | null;
  path?: string | null;
  url?: string | null;
  variants?: Variants | null;
  audience?: Audience | null;
  state: CampaignState;
  reason?: string | null;
  signals?: Record<string, unknown> | null;
  templateId?: string | null;
  createdBy: string;
  scheduledAt?: string | null;
  autoSendAt?: string | null;
  detectedAt?: string | null;
  publishedAt?: string | null;
}

/** Inserts a campaign; for auto campaigns the (story, tier) unique index makes this idempotent (returns null on a repeat). */
export function createCampaign(deps: Pick<Deps, "db" | "clock">, c: NewCampaign): CampaignRow | null {
  const now = deps.clock.now();
  const id = newId(now);
  const res = deps.db.sqlite
    .prepare(
      `INSERT OR IGNORE INTO push_campaigns (id, kind, tier, story_id, title, body, image, path, url, variants, audience,
         state, reason, signals, template_id, created_by, created_at, scheduled_at, auto_send_at, detected_at, published_at)
       VALUES (@id, @kind, @tier, @story_id, @title, @body, @image, @path, @url, @variants, @audience,
         @state, @reason, @signals, @template_id, @created_by, @created_at, @scheduled_at, @auto_send_at, @detected_at, @published_at)`,
    )
    .run({
      id,
      kind: c.kind,
      tier: c.tier,
      story_id: c.storyId ?? null,
      title: c.title,
      body: c.body,
      image: c.image ?? null,
      path: c.path ?? null,
      url: c.url ?? null,
      variants: c.variants ? JSON.stringify(c.variants) : null,
      audience: c.audience ? JSON.stringify(c.audience) : null,
      state: c.state,
      reason: c.reason ?? null,
      signals: c.signals ? JSON.stringify(c.signals) : null,
      template_id: c.templateId ?? null,
      created_by: c.createdBy,
      created_at: nowIso(now),
      scheduled_at: c.scheduledAt ?? null,
      auto_send_at: c.autoSendAt ?? null,
      detected_at: c.detectedAt ?? nowIso(now),
      published_at: c.publishedAt ?? null,
    });
  if (res.changes === 0) return null;
  return getCampaign(deps, id);
}

export function getCampaign(deps: Pick<Deps, "db">, id: string): CampaignRow | null {
  const r = deps.db.sqlite.prepare("SELECT * FROM push_campaigns WHERE id = ?").get(id) as Raw | undefined;
  return r ? toRow(r) : null;
}

export function listCampaigns(
  deps: Pick<Deps, "db">,
  o: { state?: string; kind?: string; limit?: number; before?: string } = {},
): CampaignRow[] {
  const where: string[] = [];
  const args: (string | number)[] = [];
  if (o.state) {
    where.push("state = ?");
    args.push(o.state);
  }
  if (o.kind) {
    where.push("kind = ?");
    args.push(o.kind);
  }
  if (o.before) {
    where.push("id < ?");
    args.push(o.before);
  }
  const rows = deps.db.sqlite
    .prepare(
      `SELECT * FROM push_campaigns ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY id DESC LIMIT ?`,
    )
    .all(...args, Math.min(200, Math.max(1, o.limit ?? 50))) as Raw[];
  return rows.map(toRow);
}

/** Moves a campaign out of `from` states atomically; returns false when someone else moved it first. */
export function transition(
  deps: Pick<Deps, "db" | "clock">,
  id: string,
  from: CampaignState[],
  to: CampaignState,
  extra: { decidedBy?: string; reason?: string | null; stats?: CampaignStats; sentAt?: string } = {},
): boolean {
  const res = deps.db.sqlite
    .prepare(
      `UPDATE push_campaigns SET state = @to,
         decided_by = COALESCE(@by, decided_by),
         decided_at = CASE WHEN @by IS NULL THEN decided_at ELSE @at END,
         reason = COALESCE(@reason, reason),
         stats = COALESCE(@stats, stats),
         sent_at = COALESCE(@sentAt, sent_at)
       WHERE id = @id AND state IN (${from.map(() => "?").join(",")})`,
    )
    .run(
      {
        id,
        to,
        by: extra.decidedBy ?? null,
        at: nowIso(deps.clock.now()),
        reason: extra.reason ?? null,
        stats: extra.stats ? JSON.stringify(extra.stats) : null,
        sentAt: extra.sentAt ?? null,
      },
      ...from,
    );
  return res.changes > 0;
}

export const setStats = (deps: Pick<Deps, "db">, id: string, stats: CampaignStats): void => {
  deps.db.sqlite.prepare("UPDATE push_campaigns SET stats = ? WHERE id = ?").run(JSON.stringify(stats), id);
};

/** Campaigns due now: approvals past their auto-send time and scheduled sends. */
export function dueCampaigns(deps: Pick<Deps, "db" | "clock">): CampaignRow[] {
  const at = nowIso(deps.clock.now());
  const rows = deps.db.sqlite
    .prepare(
      `SELECT * FROM push_campaigns
       WHERE (state = 'pending_approval' AND auto_send_at IS NOT NULL AND auto_send_at <= @at)
          OR (state = 'scheduled' AND scheduled_at IS NOT NULL AND scheduled_at <= @at)
       ORDER BY created_at LIMIT 20`,
    )
    .all({ at }) as Raw[];
  return rows.map(toRow);
}

/** Auto campaigns that actually left (or were handed over) in the last hour / KKTC day: the global story rate caps. */
export function autoSentSince(deps: Pick<Deps, "db" | "clock">): {
  lastHour: number;
  today: number;
  importantToday: number;
} {
  const now = deps.clock.now();
  const day = localClock(now).day;
  const hourAgo = nowIso(now - 3_600_000);
  const rows = deps.db.sqlite
    .prepare(
      "SELECT tier, sent_at FROM push_campaigns WHERE kind = 'auto' AND state IN ('sent','sending') AND sent_at IS NOT NULL AND sent_at >= ?",
    )
    .all(nowIso(now - 36 * 3_600_000)) as { tier: string; sent_at: string }[];
  let lastHour = 0;
  let today = 0;
  let importantToday = 0;
  for (const r of rows) {
    if (r.sent_at >= hourAgo) lastHour++;
    if (localClock(Date.parse(r.sent_at)).day === day) {
      today++;
      if (r.tier === "important") importantToday++;
    }
  }
  return { lastHour, today, importantToday };
}

export interface Dashboard {
  windowHours: number;
  campaigns: number;
  pendingApproval: number;
  scheduled: number;
  sent: number;
  delivered: number;
  opened: number;
  failed: number;
  inboxOnly: number;
  openRate: number | null;
  /** Median / p90 detection->handoff and publisher->handoff in ms over finished auto campaigns. */
  latency: { detectMedianMs: number | null; detectP90Ms: number | null; publisherMedianMs: number | null };
  invalidTokensPruned: number;
  devices: { total: number; expo: number; webpush: number; tokensInactive: number };
}

const pct = (a: number[], p: number): number | null => {
  if (a.length === 0) return null;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] ?? null;
};

export function dashboard(deps: Pick<Deps, "db" | "clock">, windowHours = 24): Dashboard {
  const { sqlite } = deps.db;
  const since = nowIso(deps.clock.now() - windowHours * 3_600_000);
  const count = (sql: string, ...a: unknown[]) => (sqlite.prepare(sql).get(...a) as { n: number }).n;
  const camp = sqlite
    .prepare("SELECT state, kind, stats FROM push_campaigns WHERE created_at >= ?")
    .all(since) as { state: string; kind: string; stats: string | null }[];
  const detect: number[] = [];
  const publisher: number[] = [];
  let invalid = 0;
  let inboxOnly = 0;
  for (const c of camp) {
    const s = j<CampaignStats>(c.stats);
    if (!s) continue;
    invalid += s.invalidTokens;
    inboxOnly += s.inboxOnly;
    if (c.kind === "auto" && s.detectLagMs !== null) detect.push(s.detectLagMs);
    if (c.kind === "auto" && s.publisherLagMs !== null) publisher.push(s.publisherLagMs);
  }
  const delivered = count(
    "SELECT COUNT(*) AS n FROM notification_log WHERE sent_at >= ? AND status = 'sent'",
    since,
  );
  const queued = count(
    "SELECT COUNT(*) AS n FROM notification_log WHERE sent_at >= ? AND status IN ('queued','dry_run')",
    since,
  );
  const failed = count(
    "SELECT COUNT(*) AS n FROM notification_log WHERE sent_at >= ? AND status = 'failed'",
    since,
  );
  const opened = count(
    "SELECT COUNT(*) AS n FROM push_inbox WHERE created_at >= ? AND opened_at IS NOT NULL AND pushed = 1",
    since,
  );
  const pushed = count("SELECT COUNT(*) AS n FROM push_inbox WHERE created_at >= ? AND pushed = 1", since);
  const tokens = sqlite
    .prepare("SELECT kind, active, COUNT(*) AS n FROM push_tokens GROUP BY kind, active")
    .all() as { kind: string; active: number; n: number }[];
  const sum = (f: (t: (typeof tokens)[number]) => boolean) => tokens.filter(f).reduce((a, t) => a + t.n, 0);
  return {
    windowHours,
    campaigns: camp.length,
    pendingApproval: camp.filter((c) => c.state === "pending_approval").length,
    scheduled: camp.filter((c) => c.state === "scheduled").length,
    sent: delivered + queued,
    delivered,
    opened,
    failed,
    inboxOnly,
    openRate: pushed > 0 ? Math.round((opened / pushed) * 1000) / 10 : null,
    latency: {
      detectMedianMs: pct(detect, 50),
      detectP90Ms: pct(detect, 90),
      publisherMedianMs: pct(publisher, 50),
    },
    invalidTokensPruned: invalid,
    devices: {
      total: count("SELECT COUNT(*) AS n FROM devices"),
      expo: sum((t) => t.kind === "expo" && t.active === 1),
      webpush: sum((t) => t.kind === "webpush" && t.active === 1),
      tokensInactive: sum((t) => t.active === 0),
    },
  };
}

/** Per-campaign delivery numbers from the log + inbox (shown in History). */
export function campaignDelivery(
  deps: Pick<Deps, "db">,
  id: string,
): {
  queued: number;
  sent: number;
  failed: number;
  dryRun: number;
  pushed: number;
  opened: number;
  inboxOnly: number;
} {
  const { sqlite } = deps.db;
  const by = sqlite
    .prepare("SELECT status, COUNT(*) AS n FROM notification_log WHERE campaign_id = ? GROUP BY status")
    .all(id) as { status: string; n: number }[];
  const n = (s: string) => by.find((b) => b.status === s)?.n ?? 0;
  const inbox = sqlite
    .prepare(
      `SELECT SUM(pushed) AS pushed, SUM(CASE WHEN opened_at IS NOT NULL AND pushed = 1 THEN 1 ELSE 0 END) AS opened,
              SUM(CASE WHEN pushed = 0 THEN 1 ELSE 0 END) AS inbox_only
       FROM push_inbox WHERE campaign_id = ?`,
    )
    .get(id) as { pushed: number | null; opened: number | null; inbox_only: number | null };
  return {
    queued: n("queued"),
    sent: n("sent"),
    failed: n("failed"),
    dryRun: n("dry_run"),
    pushed: inbox.pushed ?? 0,
    opened: inbox.opened ?? 0,
    inboxOnly: inbox.inbox_only ?? 0,
  };
}
