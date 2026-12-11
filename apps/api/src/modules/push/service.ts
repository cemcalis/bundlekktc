import { LIMITS, type Prefs, PrefsSchema, storyPath } from "@ada/shared";
import { newId, nowIso } from "../../db/util";
import { sleep } from "../../lib/time";
import { defaultIsElectionMode, type ElectionModeFn } from "../content/election";
import type { Deps } from "../content/types";
import { pushSuppression } from "../dedupe/push-guard";
import { imageRefFor } from "../images/service";
import {
  type Audience,
  autoSentSince,
  type CampaignRow,
  type CampaignStats,
  createCampaign,
  dueCampaigns,
  getCampaign,
  setStats,
  type Tier,
  transition,
} from "./campaigns";
import { allExtras, type DeviceExtras } from "./device-settings";
import { createExpo, type ExpoLike, type ExpoPushMessage } from "./expo";
import { addInbox, unreadCount } from "./inbox";
import { getRules, isPaused, type PushRules } from "./rules";
import {
  breakingPolicy,
  evaluateStory,
  legalGate,
  loadStory,
  type StoryInfo,
  type Verdict,
} from "./story-info";
import { breakingMessage, digestMessage, importantMessage } from "./templates";
import { inQuietHours, localClock } from "./time";
import { createWebPush, vapidFromEnv, type WebPushLike, type WebPushSubscription } from "./web-push";

export { breakingPolicy };

export interface PushDeps extends Deps {
  /** Injected Expo client (tests). Without it a real client is built, but only when pushing is enabled. */
  expo?: ExpoLike;
  /** Injected Web Push sender (tests). Without it a VAPID sender is built, but only when web pushing is enabled. */
  webpush?: WebPushLike;
  /** Defaults to process.env. */
  env?: Record<string, string | undefined>;
  /** Defaults to the content module's probe (env OR settings['election.mode']). */
  isElectionMode?: ElectionModeFn;
  /** Retry back-off sleeper (tests inject a no-op). */
  sleep?: (ms: number) => Promise<void>;
}

export interface PushDecision {
  storyId: string;
  ok: boolean;
  /** Policy reasons when `ok` is false (canAutopost reasons or push specific ones). */
  reasons: string[];
  dryRun: boolean;
  /** Devices that passed preference/region/mute filters. */
  eligible: number;
  /** Notifications actually handed to Expo (or recorded as dry_run). */
  sent: number;
  skipped: { quiet: number; cap: number; duplicate: number; gap: number };
  invalidTokens: number;
  campaignId?: string | null;
}

const truthy = (v: string | undefined) => v === "1" || v === "true" || v === "yes" || v === "on";
const REAL_KINDS = "('queued','sent','dry_run')";
const CAPPED_KINDS = "('breaking','district','important','manual')";
const TICKET_PREFIX = "ticket:";
const RECEIPT_DELAY_MS = 15 * 60_000;
const RECEIPT_GIVE_UP_MS = 24 * 3_600_000;
const MAX_TOKEN_FAILURES = 5;
const RETRY_DELAYS_MS = [400, 1_500];

/** Real sending needs ADA_PUSH_ENABLED AND an Expo access token; otherwise everything is a logged dry run. */
export function pushEnabled(deps: PushDeps): boolean {
  const env = deps.env ?? process.env;
  return truthy(env.ADA_PUSH_ENABLED) && Boolean(deps.config.EXPO_ACCESS_TOKEN ?? env.EXPO_ACCESS_TOKEN);
}

/** Web Push needs ADA_PUSH_ENABLED AND a VAPID key pair (or an injected sender); otherwise a logged dry run. */
export function webPushEnabled(deps: PushDeps): boolean {
  const env = deps.env ?? process.env;
  return (
    truthy(env.ADA_PUSH_ENABLED) &&
    (Boolean(deps.webpush) || vapidFromEnv({ ...env, ...vapidCfg(deps) }) !== null)
  );
}

const vapidCfg = (deps: PushDeps): Record<string, string> => {
  const out: Record<string, string> = {};
  if (deps.config.VAPID_PUBLIC_KEY) out.VAPID_PUBLIC_KEY = deps.config.VAPID_PUBLIC_KEY;
  if (deps.config.VAPID_PRIVATE_KEY) out.VAPID_PRIVATE_KEY = deps.config.VAPID_PRIVATE_KEY;
  return out;
};

function webPushFor(deps: PushDeps): WebPushLike | null {
  if (deps.webpush) return deps.webpush;
  const env = deps.env ?? process.env;
  const v = vapidFromEnv({ ...vapidCfg(deps), ...env });
  return v ? createWebPush(v) : null;
}

function expoFor(deps: PushDeps): ExpoLike {
  if (deps.expo) return deps.expo;
  const env = deps.env ?? process.env;
  return createExpo((deps.config.EXPO_ACCESS_TOKEN ?? env.EXPO_ACCESS_TOKEN) as string);
}

const wait = (deps: PushDeps, ms: number) => (deps.sleep ?? sleep)(ms);

// ---------------------------------------------------------------------------------------------------------
// recipients
// ---------------------------------------------------------------------------------------------------------

export interface Recipient {
  deviceId: string;
  tokenId: string;
  token: string;
  /** `inbox` = a device with no deliverable token: it still gets the in-app inbox entry. */
  kind: "expo" | "webpush" | "inbox";
  platform: string;
  subscription: WebPushSubscription | null;
  locale: string;
  prefs: Prefs;
  extras: DeviceExtras;
  test: boolean;
  follows: { sources: Set<string>; topics: Set<string> };
}

const EMPTY_FOLLOWS = { sources: new Set<string>(), topics: new Set<string>() };

export function loadRecipients(deps: Deps): Recipient[] {
  const { sqlite } = deps.db;
  const extras = allExtras(deps);
  const defaults = (): DeviceExtras => ({ important: false, sound: true, topics: [], districts: [] });
  const tests = new Set(
    (sqlite.prepare("SELECT device_id FROM push_test_devices").all() as { device_id: string }[]).map(
      (r) => r.device_id,
    ),
  );
  const follows = new Map<string, { sources: Set<string>; topics: Set<string> }>();
  for (const f of sqlite
    // a device linked to an account follows what the account's hidden home device follows (accounts module)
    .prepare(
      `SELECT x.id AS device_id, f.kind, f.ref FROM follows f
       JOIN (SELECT id, id AS home FROM devices UNION ALL
             SELECT d.id, a.home_device_id FROM devices d JOIN accounts a ON a.id = d.account_id) x ON x.home = f.device_id
       WHERE f.kind IN ('source','topic')`,
    )
    .all() as { device_id: string; kind: string; ref: string }[]) {
    let e = follows.get(f.device_id);
    if (!e) {
      e = { sources: new Set(), topics: new Set() };
      follows.set(f.device_id, e);
    }
    (f.kind === "source" ? e.sources : e.topics).add(f.ref);
  }
  const rows = sqlite
    .prepare(
      `SELECT d.id AS device_id, d.platform AS dev_platform, d.locale, d.prefs, t.id AS token_id, t.token, t.kind,
              t.platform AS tok_platform, t.subscription
       FROM devices d LEFT JOIN push_tokens t ON t.device_id = d.id AND t.kind IN ('expo','webpush') AND t.active = 1
       WHERE d.app_version IS NOT 'account-home'
       ORDER BY d.id, t.last_seen_at DESC`,
    )
    .all() as {
    device_id: string;
    dev_platform: string;
    locale: string;
    prefs: string;
    token_id: string | null;
    token: string | null;
    kind: "expo" | "webpush" | null;
    tok_platform: string | null;
    subscription: string | null;
  }[];
  const seen = new Set<string>();
  const hasToken = new Set<string>();
  const out: Recipient[] = [];
  const base = (r: (typeof rows)[number], prefs: Prefs) => ({
    deviceId: r.device_id,
    locale: r.locale,
    prefs,
    extras: extras.get(r.device_id) ?? defaults(),
    test: tests.has(r.device_id),
    follows: follows.get(r.device_id) ?? EMPTY_FOLLOWS,
  });
  for (const r of rows) {
    if (!r.kind || !r.token || !r.token_id) continue;
    const key = `${r.device_id}:${r.kind}`;
    if (seen.has(key)) continue; // one token (the freshest) per device and channel
    const prefs = PrefsSchema.safeParse(JSON.parse(r.prefs));
    if (!prefs.success) continue;
    let subscription: WebPushSubscription | null = null;
    if (r.kind === "webpush") {
      try {
        subscription = JSON.parse(r.subscription ?? "null") as WebPushSubscription | null;
      } catch {
        subscription = null;
      }
      if (!subscription?.endpoint) continue;
    }
    seen.add(key);
    hasToken.add(r.device_id);
    out.push({
      ...base(r, prefs.data),
      tokenId: r.token_id,
      token: r.token,
      kind: r.kind,
      platform: r.tok_platform ?? r.dev_platform,
      subscription,
    });
  }
  // Devices without a deliverable token (permission denied, token pruned, web visitor): inbox entry only.
  const doneInbox = new Set<string>();
  for (const r of rows) {
    if (hasToken.has(r.device_id) || doneInbox.has(r.device_id)) continue;
    doneInbox.add(r.device_id);
    const prefs = PrefsSchema.safeParse(JSON.parse(r.prefs));
    if (!prefs.success) continue;
    out.push({
      ...base(r, prefs.data),
      tokenId: "",
      token: "",
      kind: "inbox",
      platform: r.dev_platform,
      subscription: null,
    });
  }
  return out;
}

/** A device that muted the story's sources (all of them) or any of its topics gets no push. */
function mutedMap(deps: Deps): Map<string, { sources: Set<string>; topics: Set<string> }> {
  const m = new Map<string, { sources: Set<string>; topics: Set<string> }>();
  for (const r of deps.db.sqlite.prepare("SELECT device_id, kind, ref FROM mutes").all() as {
    device_id: string;
    kind: string;
    ref: string;
  }[]) {
    let e = m.get(r.device_id);
    if (!e) {
      e = { sources: new Set(), topics: new Set() };
      m.set(r.device_id, e);
    }
    if (r.kind === "source") e.sources.add(r.ref);
    else if (r.kind === "topic") e.topics.add(r.ref);
  }
  return m;
}

function isMuted(
  mutes: ReturnType<typeof mutedMap>,
  deviceId: string,
  info: Pick<StoryInfo, "sourceIds" | "topicSlugs">,
): boolean {
  const e = mutes.get(deviceId);
  if (!e) return false;
  if (info.sourceIds.length > 0 && info.sourceIds.every((s) => e.sources.has(s))) return true;
  return info.topicSlugs.some((t) => e.topics.has(t));
}

// ---------------------------------------------------------------------------------------------------------
// delivery core: used by auto, manual and digest sends
// ---------------------------------------------------------------------------------------------------------

export type LogKind = "breaking" | "district" | "important" | "digest" | "manual" | "test";

export interface DeliverRequest {
  campaignId: string | null;
  tier: Tier;
  entries: { r: Recipient; kind: LogKind }[];
  collapseKey: string;
  subjectId: string;
  storyId?: string | null;
  path: string;
  /** Absolute https URL for manual pushes that open something outside the story pages. */
  url?: string | null;
  shortId?: string;
  image?: string | null;
  ttlSeconds: number;
  message: (r: Recipient) => { title: string; body: string };
  /** Counts toward (and is limited by) the device's own daily cap. */
  capped: boolean;
  /** Skips the device's own quiet hours (never true for real sends; tests/"send test to me" only). */
  ignoreQuiet?: boolean;
  /** Minutes between two pushes to the same device (0 = none); only enforced for the "important" tier. */
  gapMin?: number;
  /** Server-side quiet window from the rules (KKTC time): these entries wait in the inbox. */
  serverQuiet?: { enabled: boolean; from: string; to: string; breakingBypass?: boolean } | null;
  /** Test send: no duplicate check, no cap, no quiet hours. */
  test?: boolean;
}

export interface DeliverResult {
  eligible: number;
  sent: number;
  inboxOnly: number;
  skipped: { quiet: number; cap: number; duplicate: number; gap: number };
  invalidTokens: number;
  failed: number;
  dryRun: boolean;
}

const insertLogSql = (deps: Deps) =>
  deps.db.sqlite.prepare(
    `INSERT INTO notification_log (id, kind, story_id, device_id, push_token_id, collapse_key, local_day, status, error, sent_at, campaign_id, inbox_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

function capCount(deps: Deps, deviceId: string, day: string): number {
  return (
    deps.db.sqlite
      .prepare(
        `SELECT COUNT(*) AS n FROM notification_log
         WHERE device_id = ? AND local_day = ? AND kind IN ${CAPPED_KINDS} AND status IN ${REAL_KINDS}`,
      )
      .get(deviceId, day) as { n: number }
  ).n;
}

const alreadyNotified = (deps: Deps, deviceId: string, collapseKey: string): boolean =>
  Boolean(
    deps.db.sqlite
      .prepare(
        `SELECT 1 FROM notification_log WHERE device_id = ? AND collapse_key = ? AND status IN ${REAL_KINDS} LIMIT 1`,
      )
      .get(deviceId, collapseKey),
  );

function lastRealPushAt(deps: Deps, deviceId: string): number | null {
  const r = deps.db.sqlite
    .prepare(
      `SELECT MAX(sent_at) AS at FROM notification_log WHERE device_id = ? AND status IN ${REAL_KINDS} AND kind <> 'digest'`,
    )
    .get(deviceId) as { at: string | null };
  return r.at ? Date.parse(r.at) : null;
}

/** One skip row per (device, collapse key, reason, local day): re-scans do not spam the log. */
function logSkip(deps: Deps, req: DeliverRequest, r: Recipient, kind: LogKind, status: string): void {
  const now = deps.clock.now();
  const day = localClock(now).day;
  const exists = deps.db.sqlite
    .prepare(
      "SELECT 1 FROM notification_log WHERE device_id = ? AND collapse_key = ? AND status = ? AND local_day = ? LIMIT 1",
    )
    .get(r.deviceId, req.collapseKey, status, day);
  if (exists) return;
  insertLogSql(deps).run(
    newId(now),
    kind,
    req.subjectId,
    r.deviceId,
    r.tokenId || null,
    req.collapseKey,
    day,
    status,
    null,
    nowIso(now),
    req.campaignId,
    null,
  );
}

function markFailure(deps: Deps, tokenId: string): void {
  deps.db.sqlite
    .prepare(
      "UPDATE push_tokens SET failures = failures + 1, active = CASE WHEN failures + 1 >= ? THEN 0 ELSE active END WHERE id = ?",
    )
    .run(MAX_TOKEN_FAILURES, tokenId);
}

interface Planned {
  r: Recipient;
  kind: LogKind;
  message: { title: string; body: string };
  inboxId: string;
  openToken: string;
  badge: number;
}

/**
 * Decides per device (duplicate, own cap, own quiet hours, gap, server window), writes the inbox entry for every
 * device that is not a duplicate, then hands the allowed ones to Expo / Web Push (or logs a dry run).
 */
export async function deliver(deps: PushDeps, req: DeliverRequest): Promise<DeliverResult> {
  const res: DeliverResult = {
    eligible: 0,
    sent: 0,
    inboxOnly: 0,
    skipped: { quiet: 0, cap: 0, duplicate: 0, gap: 0 },
    invalidTokens: 0,
    failed: 0,
    dryRun: !pushEnabled(deps) && !webPushEnabled(deps),
  };
  const now = deps.clock.now();
  const local = localClock(now);
  const decided = new Map<string, "push" | "quiet" | "cap" | "duplicate" | "gap" | "server-quiet">();
  const inbox = new Map<string, { id: string; token: string }>();
  const planned: Planned[] = [];

  for (const e of req.entries) {
    const { r } = e;
    let d = decided.get(r.deviceId);
    if (!d) {
      res.eligible++;
      d = "push";
      if (!req.test && alreadyNotified(deps, r.deviceId, req.collapseKey)) d = "duplicate";
      else if (!req.test && !req.ignoreQuiet && inQuietHours(now, r.prefs.push.quietHours)) d = "quiet";
      else if (
        !req.test &&
        req.serverQuiet &&
        inQuietHours(now, req.serverQuiet) &&
        !(req.tier === "breaking" && req.serverQuiet.breakingBypass !== false)
      )
        d = "server-quiet";
      else if (req.capped && !req.test) {
        const cap = Math.min(r.prefs.push.maxPerDay, LIMITS.maxPushPerDay);
        if (capCount(deps, r.deviceId, local.day) >= cap) d = "cap";
      }
      if (d === "push" && !req.test && req.tier === "important" && (req.gapMin ?? 0) > 0) {
        const last = lastRealPushAt(deps, r.deviceId);
        if (last !== null && now - last < (req.gapMin as number) * 60_000) d = "gap";
      }
      decided.set(r.deviceId, d);
      if (d === "duplicate") res.skipped.duplicate++;
      if (d === "quiet") {
        res.skipped.quiet++;
        logSkip(deps, req, r, e.kind, "skipped_quiet");
      }
      if (d === "cap") {
        res.skipped.cap++;
        logSkip(deps, req, r, e.kind, "skipped_cap");
      }
      if (d === "gap") res.skipped.gap++;
      if (d !== "duplicate") {
        const m = req.message(r);
        const ib = addInbox(deps, {
          deviceId: r.deviceId,
          campaignId: req.campaignId,
          tier: req.tier,
          title: m.title,
          body: m.body,
          image: req.image ?? null,
          path: req.url ?? req.path,
          shortId: req.shortId ?? null,
          pushed: d === "push" && r.kind !== "inbox",
          suppressed: d === "push" ? (r.kind === "inbox" ? "no-token" : null) : d,
        });
        inbox.set(r.deviceId, ib);
        if (d !== "push" || r.kind === "inbox") res.inboxOnly++;
      }
    }
    if (d !== "push" || r.kind === "inbox") continue;
    const ib = inbox.get(r.deviceId);
    if (!ib) continue;
    planned.push({
      r,
      kind: e.kind,
      message: req.message(r),
      inboxId: ib.id,
      openToken: ib.token,
      badge: 0,
    });
  }
  for (const p of planned) p.badge = unreadCount(deps, p.r.deviceId);

  const exp = await dispatchExpo(
    deps,
    planned.filter((p) => p.r.kind === "expo"),
    req,
  );
  const web = await dispatchWeb(
    deps,
    planned.filter((p) => p.r.kind === "webpush"),
    req,
  );
  res.sent = exp.sent + web.sent;
  res.invalidTokens = exp.invalid + web.invalid;
  res.failed = exp.failed + web.failed;
  return res;
}

const isStory = (path: string) => /^\/(haber|story)\//.test(path);

async function dispatchWeb(
  deps: PushDeps,
  planned: Planned[],
  req: DeliverRequest,
): Promise<{ sent: number; invalid: number; failed: number }> {
  if (planned.length === 0) return { sent: 0, invalid: 0, failed: 0 };
  const now = deps.clock.now();
  const at = nowIso(now);
  const day = localClock(now).day;
  const log = insertLogSql(deps);
  const row = (p: Planned, status: string, error: string | null) =>
    log.run(
      newId(now),
      p.kind,
      req.subjectId,
      p.r.deviceId,
      p.r.tokenId,
      req.collapseKey,
      day,
      status,
      error,
      at,
      req.campaignId,
      p.inboxId,
    );
  const sender = webPushEnabled(deps) ? webPushFor(deps) : null;
  if (!sender) {
    deps.db.sqlite.transaction(() => {
      for (const p of planned) row(p, "dry_run", null);
    })();
    deps.log.info(
      { collapseKey: req.collapseKey, recipients: planned.length },
      "web push dry run (not sent)",
    );
    return { sent: planned.length, invalid: 0, failed: 0 };
  }
  let sent = 0;
  let invalid = 0;
  let failed = 0;
  for (const p of planned) {
    const sub = p.r.subscription as WebPushSubscription;
    const payload = JSON.stringify({
      title: p.message.title,
      body: p.message.body,
      path: req.url ?? req.path,
      type: p.kind,
      tier: req.tier,
      tag: req.collapseKey,
      ot: p.openToken,
      ...(req.image ? { image: req.image } : {}),
      ...(req.shortId ? { shortId: req.shortId } : {}),
    });
    const opts = {
      ttlSeconds: req.ttlSeconds,
      urgency: (req.tier === "breaking" ? "high" : "normal") as "high" | "normal",
      topic: req.collapseKey,
    };
    let out = await sender.send(sub, payload, opts);
    for (const ms of RETRY_DELAYS_MS) {
      const transient = !out.ok && !out.gone && (out.status === 0 || out.status === 429 || out.status >= 500);
      if (out.ok || !transient) break;
      await wait(deps, ms);
      out = await sender.send(sub, payload, opts);
    }
    if (out.ok) {
      deps.db.sqlite
        .prepare("UPDATE push_tokens SET last_ok_at = ?, failures = 0 WHERE id = ?")
        .run(at, p.r.tokenId);
      row(p, "sent", null);
      sent++;
    } else {
      row(p, "failed", out.error);
      failed++;
      if (out.gone) {
        deps.db.sqlite.prepare("DELETE FROM push_tokens WHERE id = ?").run(p.r.tokenId);
        invalid++;
      } else {
        markFailure(deps, p.r.tokenId);
      }
    }
  }
  return { sent, invalid, failed };
}

async function dispatchExpo(
  deps: PushDeps,
  planned: Planned[],
  req: DeliverRequest,
): Promise<{ sent: number; invalid: number; failed: number }> {
  if (planned.length === 0) return { sent: 0, invalid: 0, failed: 0 };
  const now = deps.clock.now();
  const at = nowIso(now);
  const day = localClock(now).day;
  const log = insertLogSql(deps);
  const row = (p: Planned, status: string, error: string | null) =>
    log.run(
      newId(now),
      p.kind,
      req.subjectId,
      p.r.deviceId,
      p.r.tokenId,
      req.collapseKey,
      day,
      status,
      error,
      at,
      req.campaignId,
      p.inboxId,
    );

  if (!pushEnabled(deps)) {
    deps.db.sqlite.transaction(() => {
      for (const p of planned) row(p, "dry_run", null);
    })();
    deps.log.info({ collapseKey: req.collapseKey, recipients: planned.length }, "push dry run (not sent)");
    return { sent: planned.length, invalid: 0, failed: 0 };
  }

  const expo = expoFor(deps);
  const breaking = req.tier === "breaking";
  const messages: ExpoPushMessage[] = planned.map((p) => ({
    to: p.r.token,
    title: p.message.title,
    body: p.message.body,
    sound: p.r.extras.sound ? "default" : null,
    priority: breaking ? "high" : "default",
    ttl: req.ttlSeconds,
    channelId: req.tier,
    collapseId: req.collapseKey.slice(0, 64),
    threadId: req.collapseKey.slice(0, 64),
    badge: p.badge,
    ...(breaking ? { interruptionLevel: "time-sensitive" as const } : {}),
    ...(isStory(req.path) ? { categoryId: "story" } : {}),
    ...(req.image ? { richContent: { image: req.image } } : {}),
    data: {
      path: req.url ?? req.path,
      ...(req.shortId ? { shortId: req.shortId } : {}),
      type: p.kind,
      tier: req.tier,
      inboxId: p.inboxId,
      ot: p.openToken,
    },
  }));
  let sent = 0;
  let invalid = 0;
  let failed = 0;
  let offset = 0;
  for (const chunk of expo.chunkPushNotifications(messages)) {
    const slice = planned.slice(offset, offset + chunk.length);
    offset += chunk.length;
    let tickets: Awaited<ReturnType<ExpoLike["sendPushNotificationsAsync"]>> | null = null;
    let lastErr = "send failed";
    for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length && !tickets; attempt++) {
      try {
        tickets = await expo.sendPushNotificationsAsync(chunk);
      } catch (e) {
        lastErr = e instanceof Error ? e.message.slice(0, 200) : "send failed";
        const d = RETRY_DELAYS_MS[attempt];
        if (d !== undefined) await wait(deps, d);
      }
    }
    if (!tickets) {
      deps.log.error({ err: lastErr }, "expo send failed");
      deps.db.sqlite.transaction(() => {
        for (const p of slice) row(p, "failed", lastErr);
      })();
      failed += slice.length;
      continue;
    }
    // tickets answered MessageRateExceeded are retried once after a back-off
    const limited = slice
      .map((p, i) => ({ p, i, m: chunk[i] }))
      .filter(
        (x) =>
          tickets?.[x.i]?.status === "error" &&
          (tickets[x.i] as { details?: { error?: string } }).details?.error === "MessageRateExceeded",
      );
    if (limited.length > 0) {
      await wait(deps, RETRY_DELAYS_MS[1] ?? 1_500);
      try {
        const again = await expo.sendPushNotificationsAsync(limited.map((x) => x.m as ExpoPushMessage));
        limited.forEach((x, k) => {
          const t = again[k];
          if (t && tickets) tickets[x.i] = t;
        });
      } catch {
        /* the original rate-limit tickets stay and are recorded as failures below */
      }
    }
    const finalTickets = tickets;
    deps.db.sqlite.transaction(() => {
      slice.forEach((p, i) => {
        const t = finalTickets[i];
        if (t?.status === "ok") {
          row(p, "queued", `${TICKET_PREFIX}${t.id}`);
          sent++;
        } else {
          const code = t?.status === "error" ? t.details?.error : undefined;
          row(p, "failed", (t?.status === "error" ? (code ?? t.message) : "no ticket") ?? "error");
          failed++;
          if (code === "DeviceNotRegistered") {
            deps.db.sqlite.prepare("DELETE FROM push_tokens WHERE id = ?").run(p.r.tokenId);
            invalid++;
          } else {
            markFailure(deps, p.r.tokenId);
          }
        }
      });
    })();
  }
  return { sent, invalid, failed };
}

// ---------------------------------------------------------------------------------------------------------
// story pushes (breaking / important)
// ---------------------------------------------------------------------------------------------------------

function storyImage(deps: Deps, info: StoryInfo): string | null {
  if (!info.row.lead_article_id) return null;
  try {
    const ref = imageRefFor(
      { ...deps, log: { ...deps.log, debug: () => {} } },
      info.row.lead_article_id,
      info.row.title,
    );
    if (!ref || ref.sensitive || !/^https?:\/\//.test(ref.src)) return null;
    return ref.src;
  } catch {
    return null;
  }
}

const toDecisionStats = (r: DeliverResult, d: PushDecision): void => {
  d.eligible = r.eligible;
  d.sent = r.sent;
  d.skipped = r.skipped;
  d.invalidTokens = r.invalidTokens;
};

function storyEntries(
  deps: Deps,
  info: StoryInfo,
  tier: "breaking" | "important",
): { r: Recipient; kind: LogKind }[] {
  const mutes = mutedMap(deps);
  const out: { r: Recipient; kind: LogKind }[] = [];
  for (const r of loadRecipients(deps)) {
    const p = r.prefs;
    if (p.region !== info.row.region) continue;
    if (isMuted(mutes, r.deviceId, info)) continue;
    let kind: LogKind | null = null;
    const districtHit =
      (p.district !== null && info.row.districts.includes(p.district)) ||
      r.extras.districts.some((x) => info.row.districts.includes(x));
    if (tier === "breaking") {
      if (p.push.breaking) kind = "breaking";
      else if (p.push.districtAlerts && districtHit) kind = "district";
    } else if (r.extras.important) {
      const lists = r.extras.topics.length > 0 || r.extras.districts.length > 0;
      const matches =
        r.extras.topics.some((t) => info.topicSlugs.includes(t)) ||
        districtHit ||
        info.sourceIds.some((s) => r.follows.sources.has(s)) ||
        info.topicSlugs.some((t) => r.follows.topics.has(t));
      // a user who picked topics or districts gets only matching important stories; otherwise all of them
      if (!lists || matches) kind = "important";
    } else if (p.push.districtAlerts && districtHit) kind = "district";
    if (kind) out.push({ r, kind });
  }
  return out;
}

export interface StoryPushOptions {
  tier?: "breaking" | "important";
  /** Rules-based verdict from the scanner (the legal gate is still re-checked at send time). */
  verdict?: Verdict;
  rules?: PushRules;
  /** Existing campaign (approval / top-up) to send for instead of creating one. */
  campaign?: CampaignRow;
  by?: string;
}

export function findAutoCampaign(deps: Pick<Deps, "db">, storyId: string, tier: string): CampaignRow | null {
  const r = deps.db.sqlite
    .prepare("SELECT id FROM push_campaigns WHERE kind = 'auto' AND story_id = ? AND tier = ?")
    .get(storyId, tier) as { id: string } | undefined;
  return r ? getCampaign(deps, r.id) : null;
}

const msgFor = (tier: "breaking" | "important", locale: string, headline: string, calm: boolean) =>
  tier === "breaking"
    ? breakingMessage(locale, headline, { calm })
    : importantMessage(locale, headline, { calm });

/**
 * Pushes one story to its audience. Without `opts.verdict` this is the classic path (rank flag + 2 sources or an
 * official source); the scanner passes a verdict from the owner's rules. Idempotent: per-device duplicate check on the
 * collapse key `story:<id>`, and one auto campaign per (story, tier).
 */
export async function maybePushBreaking(
  deps: PushDeps,
  storyId: string,
  opts: StoryPushOptions = {},
): Promise<PushDecision> {
  const decision: PushDecision = {
    storyId,
    ok: false,
    reasons: [],
    dryRun: !pushEnabled(deps) && !webPushEnabled(deps),
    eligible: 0,
    sent: 0,
    skipped: { quiet: 0, cap: 0, duplicate: 0, gap: 0 },
    invalidTokens: 0,
    campaignId: null,
  };
  if (isPaused(deps)) {
    decision.reasons = ["paused"];
    return decision;
  }
  const info = loadStory(deps, storyId);
  if (!info) {
    decision.reasons = ["not-found"];
    return decision;
  }
  const tier = opts.tier ?? opts.campaign?.tier ?? "breaking";
  const tierKey = tier === "important" ? "important" : "breaking";
  // dedupe hook (docs/DEDUPE.md): never push the same story again, nor a non-material development inside the cooldown
  const dup = opts.campaign ? null : pushSuppression(deps.db.sqlite, info.row.id, deps.clock.now());
  if (dup) {
    decision.reasons = [dup.reason];
    return decision;
  }
  const policyReasons =
    opts.verdict || opts.campaign ? legalGate(deps, info) : breakingPolicy(deps, info).reasons;
  if (policyReasons.length > 0) {
    decision.reasons = policyReasons;
    return decision;
  }
  decision.ok = true;
  const rules = opts.rules ?? getRules(deps);
  const collapseKey = `story:${info.row.id}`;
  const path = storyPath(info.row.slug, info.row.short_id);
  const preview = msgFor(tierKey, "tr", info.row.title, rules.calmRewrite);

  let campaign = opts.campaign ?? findAutoCampaign(deps, info.row.id, tierKey);
  if (campaign && (campaign.state === "rejected" || campaign.state === "cancelled")) {
    decision.reasons = [campaign.state];
    decision.ok = false;
    return decision;
  }
  if (campaign?.state === "pending_approval" && !opts.campaign) {
    decision.reasons = ["pending-approval"];
    decision.ok = false;
    decision.campaignId = campaign.id;
    return decision;
  }
  if (!campaign) {
    const sig = opts.verdict?.signals;
    campaign = createCampaign(deps, {
      kind: "auto",
      tier: tierKey,
      storyId: info.row.id,
      title: preview.title,
      body: preview.body,
      path,
      state: "sending",
      reason: opts.verdict ? opts.verdict.triggers.join(",") : "rank-flag",
      signals: sig ? { ...sig } : null,
      createdBy: opts.by ?? "auto",
      publishedAt: sig?.triggerAt
        ? nowIso(sig.triggerAt)
        : sig?.firstReportAt
          ? nowIso(sig.firstReportAt)
          : (info.row.breaking_at ?? info.row.first_published_at),
    });
    if (!campaign) campaign = findAutoCampaign(deps, info.row.id, tierKey);
  } else if (campaign.state !== "sending") {
    transition(deps, campaign.id, ["pending_approval", "scheduled", "sent", "failed"], "sending");
  }
  decision.campaignId = campaign?.id ?? null;

  const entries = storyEntries(deps, info, tierKey);
  const result = await deliver(deps, {
    campaignId: campaign?.id ?? null,
    tier: tierKey,
    entries,
    collapseKey,
    subjectId: info.row.id,
    storyId: info.row.id,
    path,
    shortId: info.row.short_id,
    image: storyImage(deps, info),
    ttlSeconds: 6 * 3600,
    message: (r) => msgFor(tierKey, r.locale, info.row.title, rules.calmRewrite),
    capped: true,
    gapMin: rules.limits.minGapMin,
    serverQuiet: rules.quietHours.enabled
      ? {
          enabled: true,
          from: rules.quietHours.from,
          to: rules.quietHours.to,
          breakingBypass: rules.quietHours.breakingBypass,
        }
      : null,
  });
  toDecisionStats(result, decision);
  if (campaign) finishCampaign(deps, campaign, result);
  return decision;
}

/** Folds a delivery result into the campaign: stats accumulate across top-up runs, state becomes `sent`. */
function finishCampaign(deps: PushDeps, c: CampaignRow, r: DeliverResult): void {
  const prev = getCampaign(deps, c.id)?.stats ?? null;
  const t = deps.clock.now();
  const stats: CampaignStats = {
    eligible: Math.max(prev?.eligible ?? 0, r.eligible),
    sent: (prev?.sent ?? 0) + r.sent,
    inboxOnly: r.inboxOnly,
    skipped: { ...r.skipped, duplicate: (prev?.skipped.duplicate ?? 0) + r.skipped.duplicate },
    invalidTokens: (prev?.invalidTokens ?? 0) + r.invalidTokens,
    failed: (prev?.failed ?? 0) + r.failed,
    dryRun: r.dryRun,
    detectLagMs: prev?.detectLagMs ?? (c.detectedAt ? Math.max(0, t - Date.parse(c.detectedAt)) : null),
    publisherLagMs:
      prev?.publisherLagMs ?? (c.publishedAt ? Math.max(0, t - Date.parse(c.publishedAt)) : null),
  };
  const ok = transition(deps, c.id, ["sending", "sent", "pending_approval", "scheduled"], "sent", {
    stats,
    sentAt: prev ? undefined : nowIso(t),
  });
  if (!ok) setStats(deps, c.id, stats);
}

/**
 * Auto scanner (scheduler job, ~20 s): evaluates recent stories against the owner's rules and either sends right away
 * or parks a breaking push for approval. Global hourly/daily story caps apply. Idempotent and safe to call often.
 */
export async function scanAuto(deps: PushDeps, limit = 60): Promise<PushDecision[]> {
  if (isPaused(deps)) return [];
  const rules = getRules(deps);
  if (!rules.autoEnabled) return [];
  const now = deps.clock.now();
  const since = nowIso(now - Math.min(rules.breaking.maxAgeHours, LIMITS.breakingMaxAgeHours) * 3_600_000);
  const ids = deps.db.sqlite
    .prepare(
      `SELECT id FROM stories WHERE state = 'visible' AND last_published_at >= ?
       ORDER BY last_published_at DESC LIMIT ?`,
    )
    .all(since, limit) as { id: string }[];
  const election = (deps.isElectionMode ?? defaultIsElectionMode)(deps);
  const out: PushDecision[] = [];
  for (const { id } of ids) {
    const info = loadStory(deps, id);
    if (!info) continue;
    const done = findAutoCampaign(deps, id, "breaking");
    if (done) continue; // top-ups and approvals are handled by processDue()/topUp()
    const verdict = evaluateStory(deps, info, rules, election);
    if (!verdict.tier) continue;
    if (verdict.tier === "important" && findAutoCampaign(deps, id, "important")) continue;
    const counts = autoSentSince(deps);
    if (counts.lastHour >= rules.limits.maxPerHour || counts.today >= rules.limits.maxPerDay) continue;
    if (verdict.tier === "important" && counts.importantToday >= rules.important.maxPerDay) continue;
    if (verdict.tier === "breaking" && rules.approval.enabled) {
      const preview = breakingMessage("tr", info.row.title, { calm: rules.calmRewrite });
      const sig = verdict.signals;
      const c = createCampaign(deps, {
        kind: "auto",
        tier: "breaking",
        storyId: id,
        title: preview.title,
        body: preview.body,
        path: storyPath(info.row.slug, info.row.short_id),
        state: "pending_approval",
        reason: verdict.triggers.join(","),
        signals: { ...sig },
        createdBy: "auto",
        autoSendAt: nowIso(now + rules.approval.autoSendSec * 1000),
        publishedAt: sig.triggerAt ? nowIso(sig.triggerAt) : null,
      });
      out.push({
        storyId: id,
        ok: true,
        reasons: ["pending-approval"],
        dryRun: !pushEnabled(deps) && !webPushEnabled(deps),
        eligible: 0,
        sent: 0,
        skipped: { quiet: 0, cap: 0, duplicate: 0, gap: 0 },
        invalidTokens: 0,
        campaignId: c?.id ?? null,
      });
      continue;
    }
    out.push(await maybePushBreaking(deps, id, { tier: verdict.tier, verdict, rules }));
  }
  return out;
}

/** Pushes breaking stories flagged by the rank module (legacy scanner, still used by tests and the admin tool). */
export async function scanBreaking(deps: PushDeps, limit = 10): Promise<PushDecision[]> {
  const since = nowIso(deps.clock.now() - LIMITS.breakingMaxAgeHours * 3_600_000);
  const ids = deps.db.sqlite
    .prepare(
      `SELECT id FROM stories WHERE is_breaking = 1 AND state = 'visible' AND last_published_at >= ?
       ORDER BY COALESCE(breaking_at, last_published_at) DESC LIMIT ?`,
    )
    .all(since, limit) as { id: string }[];
  const out: PushDecision[] = [];
  for (const { id } of ids) out.push(await maybePushBreaking(deps, id));
  return out;
}

/**
 * Re-delivers campaigns that still hold deferred pushes (quiet hours / cap / gap) so a device receives its push
 * as soon as its own window ends. Per-device duplicate checks make this harmless.
 */
export async function topUp(deps: PushDeps): Promise<number> {
  if (isPaused(deps)) return 0;
  const since = nowIso(deps.clock.now() - LIMITS.breakingMaxAgeHours * 3_600_000);
  const rows = deps.db.sqlite
    .prepare(
      `SELECT id FROM push_campaigns WHERE kind = 'auto' AND state = 'sent' AND story_id IS NOT NULL AND sent_at >= ?
       AND (json_extract(stats, '$.skipped.quiet') > 0 OR json_extract(stats, '$.skipped.cap') > 0 OR json_extract(stats, '$.skipped.gap') > 0)
       ORDER BY sent_at DESC LIMIT 10`,
    )
    .all(since) as { id: string }[];
  let n = 0;
  for (const { id } of rows) {
    const c = getCampaign(deps, id);
    if (!c?.storyId) continue;
    const d = await maybePushBreaking(deps, c.storyId, {
      campaign: c,
      tier: c.tier === "important" ? "important" : "breaking",
    });
    n += d.sent;
  }
  return n;
}

// ---------------------------------------------------------------------------------------------------------
// manual campaigns + approvals
// ---------------------------------------------------------------------------------------------------------

function inAudience(r: Recipient, a: Audience, tier: Tier): boolean {
  if (a.deviceIds?.length && !a.deviceIds.includes(r.deviceId)) return false;
  if (a.testOnly) return r.test;
  if (tier === "breaking" && !r.prefs.push.breaking) return false;
  if (tier === "important" && !r.extras.important) return false;
  if (tier === "digest" && !r.prefs.push.digest) return false;
  if (a.platforms?.length && !a.platforms.includes(r.platform as "ios" | "android" | "web")) return false;
  if (a.locales?.length && !a.locales.includes(r.locale)) return false;
  if (a.regions?.length && !a.regions.includes(r.prefs.region)) return false;
  if (
    a.districts?.length &&
    !(
      (r.prefs.district !== null && a.districts.includes(r.prefs.district)) ||
      r.extras.districts.some((d) => a.districts?.includes(d))
    )
  )
    return false;
  if (
    a.topics?.length &&
    !(
      r.extras.topics.some((t) => a.topics?.includes(t)) ||
      [...r.follows.topics].some((t) => a.topics?.includes(t))
    )
  )
    return false;
  if (a.followSources?.length && ![...r.follows.sources].some((s) => a.followSources?.includes(s)))
    return false;
  if (a.followTopics?.length && ![...r.follows.topics].some((s) => a.followTopics?.includes(s))) return false;
  return true;
}

/** Devices matching a segment (counts for the composer's "who will get this" estimate). */
export function audienceRecipients(deps: Deps, a: Audience, tier: Tier): Recipient[] {
  return loadRecipients(deps).filter((r) => inAudience(r, a, tier));
}

export interface AudienceEstimate {
  devices: number;
  pushable: number;
  inboxOnly: number;
  platforms: Record<string, number>;
}

export function estimateAudience(deps: Deps, a: Audience, tier: Tier): AudienceEstimate {
  const list = audienceRecipients(deps, a, tier);
  const byDevice = new Map<string, Recipient>();
  for (const r of list) {
    const cur = byDevice.get(r.deviceId);
    if (!cur || cur.kind === "inbox") byDevice.set(r.deviceId, r);
  }
  const platforms: Record<string, number> = {};
  let pushable = 0;
  for (const r of byDevice.values()) {
    if (r.kind !== "inbox") pushable++;
    platforms[r.platform] = (platforms[r.platform] ?? 0) + 1;
  }
  return { devices: byDevice.size, pushable, inboxOnly: byDevice.size - pushable, platforms };
}

const pickVariant = (c: CampaignRow, locale: string): { title: string; body: string } =>
  c.variants?.[locale] ?? c.variants?.tr ?? c.variants?.en ?? { title: c.title, body: c.body };

/** Sends a manual (composer) campaign now. State must be draft-like (scheduled/pending); idempotent via the state machine. */
export async function sendManualCampaign(
  deps: PushDeps,
  campaignId: string,
  by: string,
): Promise<{ ok: boolean; reason?: string; result?: DeliverResult }> {
  if (isPaused(deps)) return { ok: false, reason: "paused" };
  const c = getCampaign(deps, campaignId);
  if (!c) return { ok: false, reason: "not-found" };
  if (!transition(deps, c.id, ["scheduled", "pending_approval", "failed"], "sending", { decidedBy: by }))
    return { ok: false, reason: `state:${c.state}` };
  const aud = c.audience ?? {};
  const rules = getRules(deps);
  const test = aud.testOnly === true;
  const entries = audienceRecipients(deps, aud, c.tier).map((r) => ({
    r,
    kind: (test ? "test" : "manual") as LogKind,
  }));
  const path = c.path ?? "/";
  const result = await deliver(deps, {
    campaignId: c.id,
    tier: c.tier,
    entries,
    collapseKey: `manual:${c.id}`,
    subjectId: c.id,
    storyId: c.storyId,
    path,
    url: c.url,
    image: c.image,
    ttlSeconds: c.tier === "breaking" ? 6 * 3600 : 12 * 3600,
    message: (r) => pickVariant(c, r.locale),
    capped: c.tier !== "digest",
    gapMin: rules.limits.minGapMin,
    test,
  });
  finishCampaign(deps, c, result);
  return { ok: true, result };
}

/** Approves (sends now) or rejects a pending auto/manual campaign. */
export async function decideCampaign(
  deps: PushDeps,
  id: string,
  decision: "approve" | "reject",
  by: string,
  reason?: string,
): Promise<{ ok: boolean; reason?: string }> {
  const c = getCampaign(deps, id);
  if (!c) return { ok: false, reason: "not-found" };
  if (c.state !== "pending_approval" && !(c.state === "scheduled" && decision === "reject"))
    return { ok: false, reason: `state:${c.state}` };
  if (decision === "reject") {
    const ok = transition(deps, id, ["pending_approval", "scheduled"], "rejected", {
      decidedBy: by,
      reason: reason ?? "rejected",
    });
    return ok ? { ok } : { ok, reason: "state-changed" };
  }
  return sendCampaign(deps, c, by);
}

/** Sends any due-or-approved campaign by kind (auto story pushes re-check the legal gate). */
async function sendCampaign(
  deps: PushDeps,
  c: CampaignRow,
  by: string,
): Promise<{ ok: boolean; reason?: string }> {
  if (c.kind === "auto" && c.storyId) {
    if (!transition(deps, c.id, ["pending_approval", "scheduled"], "sending", { decidedBy: by }))
      return { ok: false, reason: "state-changed" };
    const d = await maybePushBreaking(deps, c.storyId, {
      campaign: { ...c, state: "sending" },
      tier: c.tier === "important" ? "important" : "breaking",
    });
    if (!d.ok) {
      transition(deps, c.id, ["sending"], "failed", { reason: d.reasons.join(",") });
      return { ok: false, reason: d.reasons.join(",") };
    }
    return { ok: true };
  }
  const r = await sendManualCampaign(deps, c.id, by);
  return r.ok ? { ok: true } : { ok: false, reason: r.reason ?? "failed" };
}

/** Scheduler tick: auto-sends approvals whose countdown ran out and fires scheduled campaigns. */
export async function processDue(deps: PushDeps): Promise<number> {
  if (isPaused(deps)) return 0;
  let n = 0;
  for (const c of dueCampaigns(deps)) {
    const r = await sendCampaign(deps, c, c.state === "pending_approval" ? "auto-approve" : "schedule");
    if (r.ok) n++;
  }
  return n;
}

// ---------------------------------------------------------------------------------------------------------
// digest
// ---------------------------------------------------------------------------------------------------------

/** Pushes a published digest to devices with `push.digest`; digests do not count against the breaking cap. */
export async function pushDigest(deps: PushDeps, digestId: string): Promise<number> {
  if (isPaused(deps)) return 0;
  const { sqlite } = deps.db;
  const d = sqlite
    .prepare("SELECT id, date, edition, state, items FROM digests WHERE id = ?")
    .get(digestId) as { id: string; date: string; edition: string; state: string; items: string } | undefined;
  if (!d) return 0;
  if (d.state !== "published") return 0;
  const items = JSON.parse(d.items) as { storyShortId: string; headline: string }[];
  const election = (deps.isElectionMode ?? defaultIsElectionMode)(deps);
  // Never quote a sensitive or election item in a push body; fall back to the generic text when none is safe.
  const safe = items.filter((it) => {
    const s = sqlite
      .prepare("SELECT sensitive_class, election_political, state FROM stories WHERE short_id = ?")
      .get(it.storyShortId) as
      | { sensitive_class: string | null; election_political: number; state: string }
      | undefined;
    return Boolean(s) && s?.state === "visible" && !s?.sensitive_class && !s?.election_political;
  });
  const lead = election ? null : (safe[0]?.headline ?? null);
  const collapseKey = `digest:${d.date}:${d.edition}`;
  const path = `/ozet/${d.date}/${d.edition === "morning" ? "sabah" : "aksam"}`;
  const preview = digestMessage("tr", lead, Math.max(0, items.length - 1));
  let campaign = (
    sqlite.prepare("SELECT id FROM push_campaigns WHERE kind = 'digest' AND path = ?").get(path) as
      | { id: string }
      | undefined
  )?.id
    ? getCampaign(
        deps,
        (
          sqlite.prepare("SELECT id FROM push_campaigns WHERE kind = 'digest' AND path = ?").get(path) as {
            id: string;
          }
        ).id,
      )
    : null;
  if (!campaign)
    campaign = createCampaign(deps, {
      kind: "digest",
      tier: "digest",
      title: preview.title,
      body: preview.body,
      path,
      state: "sending",
      reason: collapseKey,
      createdBy: "auto",
    });
  const entries = loadRecipients(deps)
    .filter((r) => r.prefs.push.digest)
    .map((r) => ({ r, kind: "digest" as LogKind }));
  const res = await deliver(deps, {
    campaignId: campaign?.id ?? null,
    tier: "digest",
    entries,
    collapseKey,
    subjectId: d.id,
    path,
    ttlSeconds: 12 * 3600,
    message: (r) => digestMessage(r.locale, lead, Math.max(0, items.length - 1)),
    capped: false,
  });
  if (campaign) finishCampaign(deps, campaign, res);
  return res.sent;
}

// ---------------------------------------------------------------------------------------------------------
// receipts + housekeeping
// ---------------------------------------------------------------------------------------------------------

export interface ReceiptReport {
  checked: number;
  ok: number;
  failed: number;
  invalidTokens: number;
}

/** Resolves `queued` rows (ticket ids) into sent / failed; DeviceNotRegistered removes the push token. */
export async function processReceipts(deps: PushDeps): Promise<ReceiptReport> {
  const rep: ReceiptReport = { checked: 0, ok: 0, failed: 0, invalidTokens: 0 };
  if (!pushEnabled(deps) && !deps.expo) return rep;
  const { sqlite } = deps.db;
  const now = deps.clock.now();
  const rows = sqlite
    .prepare(
      `SELECT id, push_token_id, error, sent_at FROM notification_log
       WHERE status = 'queued' AND error LIKE '${TICKET_PREFIX}%' AND sent_at <= ? ORDER BY sent_at LIMIT 1000`,
    )
    .all(nowIso(now - RECEIPT_DELAY_MS)) as {
    id: string;
    push_token_id: string | null;
    error: string;
    sent_at: string;
  }[];
  if (rows.length === 0) return rep;
  const byTicket = new Map(rows.map((r) => [r.error.slice(TICKET_PREFIX.length), r]));
  const expo = expoFor(deps);
  const upd = sqlite.prepare("UPDATE notification_log SET status = ?, error = ? WHERE id = ?");
  for (const ids of expo.chunkPushNotificationReceiptIds([...byTicket.keys()])) {
    let receipts: Awaited<ReturnType<ExpoLike["getPushNotificationReceiptsAsync"]>>;
    try {
      receipts = await expo.getPushNotificationReceiptsAsync(ids);
    } catch (e) {
      deps.log.error({ err: e instanceof Error ? e.message : "receipts failed" }, "expo receipts failed");
      continue;
    }
    sqlite.transaction(() => {
      for (const id of ids) {
        const row = byTicket.get(id);
        if (!row) continue;
        const rc = receipts[id];
        if (!rc) {
          // Receipts are kept ~24 h by Expo: after that we stop waiting and treat the push as delivered.
          if (now - Date.parse(row.sent_at) > RECEIPT_GIVE_UP_MS) upd.run("sent", null, row.id);
          continue;
        }
        rep.checked++;
        if (rc.status === "ok") {
          upd.run("sent", null, row.id);
          if (row.push_token_id)
            sqlite
              .prepare("UPDATE push_tokens SET last_ok_at = ?, failures = 0 WHERE id = ?")
              .run(nowIso(now), row.push_token_id);
          rep.ok++;
        } else {
          const code = rc.details?.error ?? "error";
          upd.run("failed", code, row.id);
          rep.failed++;
          if (code === "DeviceNotRegistered" && row.push_token_id) {
            sqlite.prepare("DELETE FROM push_tokens WHERE id = ?").run(row.push_token_id);
            rep.invalidTokens++;
          } else if (row.push_token_id) {
            markFailure(deps, row.push_token_id);
          }
        }
      }
    })();
  }
  return rep;
}

/** Retention: dead tokens (inactive 14 d, or never delivered for 60 d), old notification log rows (90 d), old inbox (60 d). */
export function pruneTokens(deps: Deps): { tokens: number; logs: number; inbox: number } {
  const { sqlite } = deps.db;
  const now = deps.clock.now();
  const tokens = sqlite
    .prepare(
      `DELETE FROM push_tokens WHERE (active = 0 AND last_seen_at < ?) OR (last_ok_at IS NULL AND last_seen_at < ?)
         OR (last_ok_at IS NOT NULL AND last_ok_at < ? AND last_seen_at < ?)`,
    )
    .run(
      nowIso(now - 14 * 86_400_000),
      nowIso(now - 60 * 86_400_000),
      nowIso(now - 60 * 86_400_000),
      nowIso(now - 60 * 86_400_000),
    ).changes;
  const logs = sqlite
    .prepare("DELETE FROM notification_log WHERE sent_at < ?")
    .run(nowIso(now - 90 * 86_400_000)).changes;
  const inbox = sqlite
    .prepare("DELETE FROM push_inbox WHERE created_at < ?")
    .run(nowIso(now - 60 * 86_400_000)).changes;
  return { tokens, logs, inbox };
}

// ---------------------------------------------------------------------------------------------------------
// scans (scheduler jobs)
// ---------------------------------------------------------------------------------------------------------

/** Pushes digests published within the last 6 hours (per-device dedupe makes repeated scans harmless). */
export async function scanDigests(deps: PushDeps): Promise<number> {
  const since = nowIso(deps.clock.now() - 6 * 3_600_000);
  const ids = deps.db.sqlite
    .prepare(
      "SELECT id FROM digests WHERE state = 'published' AND published_at >= ? ORDER BY published_at DESC LIMIT 4",
    )
    .all(since) as { id: string }[];
  let n = 0;
  for (const { id } of ids) n += await pushDigest(deps, id);
  return n;
}
