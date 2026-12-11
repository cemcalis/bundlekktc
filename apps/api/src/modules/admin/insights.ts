import { newId, nowIso } from "../../db/util";
import { errors } from "../../lib/errors";
import { channelAttribution, getDailyMetrics, topSearchQueries, topStories } from "../analytics/service";
import { getSetting, logModeration, setSetting } from "./settings";
import type { AdminDeps } from "./types";

// ---- analytics ---------------------------------------------------------------------------------------

export interface Range {
  from: string;
  to: string;
}

export function defaultRange(deps: AdminDeps, days = 7): Range {
  const to = new Date(deps.clock.now()).toISOString().slice(0, 10);
  const from = new Date(deps.clock.now() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  return { from, to };
}

export function analyticsOverview(deps: AdminDeps, range: Range) {
  const d = { ...deps, log: deps.log as never };
  const daily = getDailyMetrics(d, range, { dimKind: "none" });
  const series = (metric: string) =>
    daily
      .filter((r) => r.metric === metric)
      .reduce<Record<string, number>>((m, r) => {
        m[r.day] = (m[r.day] ?? 0) + r.count;
        return m;
      }, {});
  return {
    range,
    channels: channelAttribution(d, range),
    topStories: topStories(d, range, 10),
    sharesByPlatform: sharesByPlatform(deps, range),
    searches: topSearchQueries(d, range, { limit: 10 }),
    series: {
      storyViews: series("story_view"),
      appOpens: series("app_open"),
      outboundClicks: series("outbound_click"),
      shares: series("share"),
    },
  };
}

export function sharesByPlatform(deps: AdminDeps, range: Range) {
  return (
    deps.db.sqlite
      .prepare(
        `SELECT dim_value AS platform, SUM(count) AS shares FROM analytics_daily
         WHERE day BETWEEN ? AND ? AND metric = 'share_platform' GROUP BY dim_value ORDER BY shares DESC`,
      )
      .all(range.from, range.to) as { platform: string; shares: number }[]
  ).map((r) => ({ platform: r.platform || "other", shares: r.shares }));
}

/**
 * Simple retention. Analytics actors are unlinkable across days by design (privacy), so cohort retention is
 * computed from the anonymous device profiles instead: of devices created at least N days ago, the share seen
 * again on or after day N.
 */
export function retention(deps: AdminDeps) {
  const now = deps.clock.now();
  const out = [1, 7, 30].map((n) => {
    const cutoff = new Date(now - n * 86_400_000).toISOString();
    const r = deps.db.sqlite
      .prepare(
        `SELECT COUNT(*) AS cohort,
                SUM(CASE WHEN julianday(last_seen_at) - julianday(created_at) >= ? THEN 1 ELSE 0 END) AS back
         FROM devices WHERE created_at <= ?`,
      )
      .get(n, cutoff) as { cohort: number; back: number | null };
    return {
      day: n,
      cohort: r.cohort,
      returned: r.back ?? 0,
      rate: r.cohort > 0 ? Math.round(((r.back ?? 0) / r.cohort) * 1000) / 1000 : null,
    };
  });
  const dau = deps.db.sqlite
    .prepare(
      `SELECT day, SUM(uniques) AS actors FROM analytics_daily WHERE metric = 'active_actors' GROUP BY day ORDER BY day DESC LIMIT 14`,
    )
    .all() as { day: string; actors: number }[];
  return {
    retention: out,
    dailyActiveActors: dau.reverse(),
    note: "Actors are unlinkable across days; retention uses anonymous device profiles.",
  };
}

// ---- sponsors ----------------------------------------------------------------------------------------

export const SPONSOR_PLACEMENTS = ["feed-card", "story-footer", "rehber", "digest"] as const;
export const SPONSOR_LABEL = "Sponsorlu";

interface SponsorRow {
  id: string;
  name: string;
  target_url: string;
  placement: string;
  label: string;
  creative: string;
  starts_at: string | null;
  ends_at: string | null;
  active: number;
  created_at: string;
  updated_at: string;
}
const statsKey = (id: string) => `sponsor.stats.${id}`;
const stats = (deps: AdminDeps, id: string) => getSetting(deps, statsKey(id), { impressions: 0, clicks: 0 });

const toSponsor = (deps: AdminDeps, r: SponsorRow) => {
  const s = stats(deps, r.id);
  const now = nowIso(deps.clock.now());
  const live = !!r.active && (!r.starts_at || r.starts_at <= now) && (!r.ends_at || r.ends_at > now);
  return {
    id: r.id,
    name: r.name,
    targetUrl: r.target_url,
    placement: r.placement,
    label: r.label,
    creative: JSON.parse(r.creative) as { headline: string; body?: string; imagePath?: string },
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    active: !!r.active,
    live,
    impressions: s.impressions,
    clicks: s.clicks,
    ctr: s.impressions > 0 ? Math.round((s.clicks / s.impressions) * 10_000) / 10_000 : null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
};

const sponsorRow = (deps: AdminDeps, id: string): SponsorRow => {
  const r = deps.db.sqlite.prepare("SELECT * FROM sponsors WHERE id = ?").get(id) as SponsorRow | undefined;
  if (!r) throw errors.notFound("sponsor not found");
  return r;
};

export const listSponsors = (deps: AdminDeps) => ({
  items: (
    deps.db.sqlite.prepare("SELECT * FROM sponsors ORDER BY created_at DESC").all() as SponsorRow[]
  ).map((r) => toSponsor(deps, r)),
});

export interface SponsorInput {
  name: string;
  targetUrl: string;
  placement: (typeof SPONSOR_PLACEMENTS)[number];
  creative: { headline: string; body?: string | undefined; imagePath?: string | undefined };
  startsAt?: string | null | undefined;
  endsAt?: string | null | undefined;
  active?: boolean | undefined;
}

function checkSchedule(s: { startsAt?: string | null | undefined; endsAt?: string | null | undefined }) {
  if (s.startsAt && s.endsAt && Date.parse(s.endsAt) <= Date.parse(s.startsAt))
    throw errors.validation("endsAt must be after startsAt");
}

export function createSponsor(deps: AdminDeps, b: SponsorInput, actor: string) {
  checkSchedule(b);
  const id = newId(deps.clock.now());
  const ts = nowIso(deps.clock.now());
  deps.db.sqlite.transaction(() => {
    deps.db.sqlite
      .prepare(
        `INSERT INTO sponsors (id, name, target_url, placement, label, creative, starts_at, ends_at, active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        b.name,
        b.targetUrl,
        b.placement,
        SPONSOR_LABEL,
        JSON.stringify(b.creative),
        b.startsAt ?? null,
        b.endsAt ?? null,
        b.active ? 1 : 0,
        ts,
        ts,
      );
    logModeration(deps, {
      actor,
      action: "sponsor.create",
      subjectKind: "sponsor",
      subjectId: id,
      detail: { name: b.name, placement: b.placement },
    });
  })();
  return toSponsor(deps, sponsorRow(deps, id));
}

export function updateSponsor(deps: AdminDeps, id: string, b: Partial<SponsorInput>, actor: string) {
  const cur = toSponsor(deps, sponsorRow(deps, id));
  const next = {
    ...cur,
    ...Object.fromEntries(Object.entries(b).filter(([, v]) => v !== undefined)),
  } as typeof cur;
  checkSchedule(next);
  deps.db.sqlite.transaction(() => {
    deps.db.sqlite
      .prepare(
        `UPDATE sponsors SET name = ?, target_url = ?, placement = ?, label = ?, creative = ?, starts_at = ?, ends_at = ?, active = ?, updated_at = ? WHERE id = ?`,
      )
      .run(
        next.name,
        "targetUrl" in b && b.targetUrl ? b.targetUrl : cur.targetUrl,
        next.placement,
        SPONSOR_LABEL,
        JSON.stringify(next.creative),
        next.startsAt ?? null,
        next.endsAt ?? null,
        next.active ? 1 : 0,
        nowIso(deps.clock.now()),
        id,
      );
    logModeration(deps, {
      actor,
      action: "sponsor.update",
      subjectKind: "sponsor",
      subjectId: id,
      detail: { fields: Object.keys(b) },
    });
  })();
  return toSponsor(deps, sponsorRow(deps, id));
}

export function deleteSponsor(deps: AdminDeps, id: string, actor: string) {
  sponsorRow(deps, id);
  deps.db.sqlite.transaction(() => {
    deps.db.sqlite.prepare("DELETE FROM sponsors WHERE id = ?").run(id);
    deps.db.sqlite.prepare("DELETE FROM settings WHERE key = ?").run(statsKey(id));
    logModeration(deps, { actor, action: "sponsor.delete", subjectKind: "sponsor", subjectId: id });
  })();
  return { id, deleted: true as const };
}

/** Public counter hook (impression / click) for live sponsors only. */
export function recordSponsorEvent(deps: AdminDeps, id: string, kind: "impression" | "click"): boolean {
  const r = deps.db.sqlite.prepare("SELECT active, starts_at, ends_at FROM sponsors WHERE id = ?").get(id) as
    | { active: number; starts_at: string | null; ends_at: string | null }
    | undefined;
  const now = nowIso(deps.clock.now());
  if (!r?.active || (r.starts_at && r.starts_at > now) || (r.ends_at && r.ends_at <= now)) return false;
  const s = stats(deps, id);
  setSetting(
    deps,
    statsKey(id),
    kind === "click" ? { ...s, clicks: s.clicks + 1 } : { ...s, impressions: s.impressions + 1 },
  );
  return true;
}
