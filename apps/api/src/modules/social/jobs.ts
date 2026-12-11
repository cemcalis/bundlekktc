import type { JobSpec } from "../../lib/scheduler";
import type { PostChannel } from "./compose";
import { loadStory } from "./data";
import { pruneClicks } from "./links";
import { autopostCheck } from "./policy";
import { alreadyQueued, enqueuePost, publishDue } from "./queue";
import { kktcDate, kktcParts } from "./time";
import type { SocialDeps } from "./types";

/** Channels the autopilot feeds. ADA_SOCIAL_CHANNELS="instagram,facebook,whatsapp" (default all three). */
export function autopilotChannels(): PostChannel[] {
  const raw = (process.env.ADA_SOCIAL_CHANNELS ?? "instagram,facebook,whatsapp")
    .split(",")
    .map((s) => s.trim());
  return raw.filter((c): c is PostChannel => c === "instagram" || c === "facebook" || c === "whatsapp");
}

/** Daily services card (~07:00 KKTC): IG story, FB photo, WhatsApp image + text. */
export function enqueueServicesDaily(deps: SocialDeps): number {
  const id = `daily:${kktcDate(deps.clock.now())}`;
  let n = 0;
  for (const channel of autopilotChannels()) {
    if (alreadyQueued(deps, channel, "services", id)) continue;
    enqueuePost(deps, {
      channel,
      subjectKind: "services",
      subjectId: id,
      kind: "services_daily",
      format: channel === "instagram" ? "story" : channel === "facebook" ? "portrait" : "digest",
      autoApprove: true,
    });
    n++;
  }
  return n;
}

/** Morning (~07:30) / evening (~18:30) digest, only once the digest exists. */
export function enqueueDigest(deps: SocialDeps, edition: "morning" | "evening"): number {
  const ymd = kktcDate(deps.clock.now());
  const exists = deps.db.sqlite
    .prepare("SELECT 1 FROM digests WHERE date = ? AND edition = ? AND state != 'withdrawn'")
    .get(ymd, edition);
  if (!exists) return 0;
  const id = `${edition}:${ymd}`;
  let n = 0;
  for (const channel of autopilotChannels()) {
    if (alreadyQueued(deps, channel, "digest", id)) continue;
    enqueuePost(deps, {
      channel,
      subjectKind: "digest",
      subjectId: id,
      kind: edition === "morning" ? "digest_morning" : "digest_evening",
      format: channel === "instagram" ? "carousel" : channel === "facebook" ? "portrait" : "digest",
      autoApprove: true,
    });
    n++;
  }
  return n;
}

/** Midday highlight: the hottest eligible story from the last 6 h that was not posted yet. */
export function enqueueMidday(deps: SocialDeps): number {
  const since = new Date(deps.clock.now() - 6 * 3_600_000).toISOString();
  const rows = deps.db.sqlite
    .prepare(
      "SELECT short_id FROM stories WHERE state = 'visible' AND region = 'kktc' AND last_published_at >= ? ORDER BY is_featured DESC, heat DESC LIMIT 20",
    )
    .all(since) as { short_id: string }[];
  for (const r of rows) {
    const s = loadStory(deps, r.short_id, "social");
    if (!s || !autopostCheck(deps, s).ok) continue;
    const channels = autopilotChannels().filter((c) => !alreadyQueued(deps, c, "story", s.shortId));
    if (channels.length === 0) continue;
    for (const channel of channels)
      enqueuePost(deps, { channel, subjectKind: "story", subjectId: s.shortId, autoApprove: true });
    return channels.length;
  }
  return 0;
}

/** Sunday-evening recap (job runs daily, acts on Sundays in KKTC time). */
export function enqueueWeeklyRecap(deps: SocialDeps): number {
  const p = kktcParts(deps.clock.now());
  if (p.dow !== 0) return 0;
  const id = `week:${p.ymd}`;
  let n = 0;
  for (const channel of autopilotChannels()) {
    if (alreadyQueued(deps, channel, "recap", id)) continue;
    enqueuePost(deps, {
      channel,
      subjectKind: "recap",
      subjectId: id,
      kind: "weekly_recap",
      format: channel === "instagram" ? "portrait" : channel === "facebook" ? "link" : "digest",
      autoApprove: true,
    });
    n++;
  }
  return n;
}

/** Breaking stories of the last 2 h; blocked automatically when the legal gate fails. */
export function enqueueBreaking(deps: SocialDeps): number {
  const since = new Date(deps.clock.now() - 2 * 3_600_000).toISOString();
  const rows = deps.db.sqlite
    .prepare("SELECT short_id FROM stories WHERE state = 'visible' AND is_breaking = 1 AND breaking_at >= ?")
    .all(since) as { short_id: string }[];
  let n = 0;
  for (const r of rows) n += enqueueBreakingFor(deps, r.short_id);
  return n;
}
/** Event hook for the rank/push modules: call when a story becomes breaking. */
export function enqueueBreakingFor(deps: SocialDeps, shortId: string): number {
  let n = 0;
  for (const channel of autopilotChannels()) {
    if (alreadyQueued(deps, channel, "story", shortId)) continue;
    enqueuePost(deps, {
      channel,
      subjectKind: "story",
      subjectId: shortId,
      kind: "breaking",
      format: channel === "instagram" ? "story" : channel === "facebook" ? "link" : "square",
      autoApprove: true,
    });
    n++;
  }
  return n;
}

/** All autopilot jobs, Europe/Nicosia wall-clock times. */
export function buildJobs(deps: () => SocialDeps): JobSpec[] {
  const tz = "Europe/Nicosia";
  return [
    {
      name: "social.services",
      dailyAt: ["07:00"],
      timeZone: tz,
      run: () => void enqueueServicesDaily(deps()),
    },
    {
      name: "social.digest.morning",
      dailyAt: ["07:30", "07:50"],
      timeZone: tz,
      run: () => void enqueueDigest(deps(), "morning"),
    },
    { name: "social.midday", dailyAt: ["12:30"], timeZone: tz, run: () => void enqueueMidday(deps()) },
    {
      name: "social.digest.evening",
      dailyAt: ["18:30", "18:50"],
      timeZone: tz,
      run: () => void enqueueDigest(deps(), "evening"),
    },
    { name: "social.recap", dailyAt: ["19:30"], timeZone: tz, run: () => void enqueueWeeklyRecap(deps()) },
    {
      name: "social.breaking",
      everyMs: 120_000,
      runOnStart: false,
      jitterMs: 5_000,
      run: () => void enqueueBreaking(deps()),
    },
    {
      name: "social.publish",
      everyMs: 60_000,
      runOnStart: false,
      timeoutMs: 120_000,
      run: async () => void (await publishDue(deps())),
    },
    { name: "social.retention", dailyAt: ["04:15"], timeZone: tz, run: () => void pruneClicks(deps()) },
  ];
}
