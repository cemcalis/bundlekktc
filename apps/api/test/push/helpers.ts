import { loadConfig } from "../../src/config";
import type { AdaDb } from "../../src/db";
import { createTestDb, seedDemo } from "../../src/db/testing";
import { newId, nowIso } from "../../src/db/util";
import { fakeClock } from "../../src/lib/time";
import { noopLogger } from "../../src/modules/content/types";
import { createDevice, patchPrefs, resolveDevice, setPushToken } from "../../src/modules/profile";
import type {
  ExpoLike,
  ExpoPushMessage,
  ExpoPushReceipt,
  ExpoPushTicket,
  PushDeps,
} from "../../src/modules/push";

export const T0 = Date.parse("2026-11-26T09:00:00.000Z"); // 11:00 EET, outside quiet hours

export class MockExpo implements ExpoLike {
  sent: ExpoPushMessage[] = [];
  /** push tokens that answer DeviceNotRegistered at ticket time */
  notRegistered = new Set<string>();
  /** receipt answers by ticket id (default ok) */
  receipts = new Map<string, ExpoPushReceipt>();
  tickets = new Map<string, string>(); // ticket id -> token
  private n = 0;
  chunkPushNotifications(m: ExpoPushMessage[]): ExpoPushMessage[][] {
    const out: ExpoPushMessage[][] = [];
    for (let i = 0; i < m.length; i += 100) out.push(m.slice(i, i + 100));
    return out;
  }
  async sendPushNotificationsAsync(m: ExpoPushMessage[]): Promise<ExpoPushTicket[]> {
    this.sent.push(...m);
    return m.map((x) => {
      const to = String(x.to);
      if (this.notRegistered.has(to))
        return {
          status: "error",
          message: "not registered",
          details: { error: "DeviceNotRegistered" },
        } as ExpoPushTicket;
      const id = `tk-${++this.n}`;
      this.tickets.set(id, to);
      return { status: "ok", id } as ExpoPushTicket;
    });
  }
  chunkPushNotificationReceiptIds(ids: string[]): string[][] {
    return [ids];
  }
  async getPushNotificationReceiptsAsync(ids: string[]): Promise<Record<string, ExpoPushReceipt>> {
    const out: Record<string, ExpoPushReceipt> = {};
    for (const id of ids) out[id] = this.receipts.get(id) ?? ({ status: "ok" } as ExpoPushReceipt);
    return out;
  }
}

export async function makePushEnv(opts: { enabled?: boolean } = {}) {
  const db = await createTestDb();
  seedDemo(db, { now: new Date(T0) });
  // every demo source may be autoposted (policy fixture); the real catalog defaults to NO
  db.sqlite.prepare("UPDATE sources SET reuse = 'snippet+ai+social'").run();
  const clock = fakeClock(T0);
  const expo = new MockExpo();
  const config = {
    ...loadConfig(),
    NODE_ENV: "test" as const,
    EXPO_ACCESS_TOKEN: opts.enabled ? "test-expo-token" : undefined,
  };
  const deps: PushDeps = {
    db,
    config,
    clock,
    log: noopLogger,
    expo,
    env: opts.enabled ? { ADA_PUSH_ENABLED: "1" } : {},
    isElectionMode: () => false,
  };
  return { db, clock, expo, deps, close: () => db.close() };
}
export type PushEnv = Awaited<ReturnType<typeof makePushEnv>>;

/** Picks `n` distinct seeded stories and turns them into policy-clean multi-source breaking stories. */
export function breakingStories(env: PushEnv, n: number): string[] {
  const rows = env.db.sqlite
    .prepare(
      "SELECT id FROM stories WHERE sensitive_class IS NULL AND election_political = 0 AND state = 'visible' ORDER BY id LIMIT ?",
    )
    .all(n) as { id: string }[];
  for (const r of rows) setStory(env.db, r.id, env.clock.now(), {});
  return rows.map((r) => r.id);
}

export function setStory(db: AdaDb, id: string, now: number, patch: Record<string, string | number | null>) {
  const base = {
    is_breaking: 1,
    state: "visible",
    sensitive_class: null,
    election_political: 0,
    ai_blocked: 0,
    source_count: 2,
    last_published_at: nowIso(now - 30 * 60_000),
    breaking_at: nowIso(now - 20 * 60_000),
    region: "kktc",
    ...patch,
  };
  const sets = Object.keys(base)
    .map((k) => `${k} = @${k}`)
    .join(", ");
  db.sqlite.prepare(`UPDATE stories SET ${sets} WHERE id = @id`).run({ ...base, id });
}

let seq = 0;
export function makeDevice(
  env: PushEnv,
  o: {
    breaking?: boolean;
    digest?: boolean;
    districtAlerts?: boolean;
    district?: string | null;
    quiet?: boolean;
    maxPerDay?: number;
    locale?: "tr" | "en";
    region?: "kktc" | "tr" | "world";
    token?: string | null;
  } = {},
) {
  const created = createDevice(env.deps, { platform: "ios", locale: o.locale ?? "tr" });
  const dev = resolveDevice(env.deps, created.token);
  if (!dev) throw new Error("device vanished");
  patchPrefs(env.deps, dev, {
    region: o.region ?? "kktc",
    district: (o.district ?? null) as never,
    push: {
      breaking: o.breaking ?? true,
      digest: o.digest ?? false,
      districtAlerts: o.districtAlerts ?? false,
      maxPerDay: o.maxPerDay ?? 3,
      quietHours: { enabled: o.quiet ?? true },
    },
  });
  const token =
    o.token === null ? null : (o.token ?? `ExponentPushToken[device-${String(++seq).padStart(6, "0")}]`);
  if (token) setPushToken(env.deps, created.deviceId, { kind: "expo", token, platform: "ios" });
  return { id: created.deviceId, token };
}

export const logRows = (env: PushEnv, where = "1=1") =>
  env.db.sqlite.prepare(`SELECT * FROM notification_log WHERE ${where} ORDER BY sent_at, id`).all() as Record<
    string,
    string | null
  >[];
export { newId };

/** A seeded policy-clean story with 3 distinct sources (for rule/detection tests). */
export function threeSourceStory(env: PushEnv): string {
  const r = env.db.sqlite
    .prepare(
      `SELECT s.id FROM stories s JOIN story_articles sa ON sa.story_id = s.id JOIN articles a ON a.id = sa.article_id
       WHERE s.state = 'visible' AND s.sensitive_class IS NULL AND s.election_political = 0 AND s.region = 'kktc'
       GROUP BY s.id HAVING COUNT(DISTINCT a.source_id) >= 3 ORDER BY s.id LIMIT 1`,
    )
    .get() as { id: string } | undefined;
  if (!r) throw new Error("no 3-source story in the demo seed");
  return r.id;
}

/**
 * Shapes a story's reports: report i is published `minAgo` minutes before now by the i-th source of the story, with the
 * given weight / kind. The story is made fresh, policy clean and NOT flagged by the rank module.
 */
export function shapeStory(
  env: PushEnv,
  id: string,
  reports: { minAgo: number; weight?: number; kind?: string }[],
  patch: Record<string, string | number | null> = {},
): void {
  const arts = env.db.sqlite
    .prepare(
      `SELECT a.id AS aid, a.source_id FROM story_articles sa JOIN articles a ON a.id = sa.article_id
       WHERE sa.story_id = ? GROUP BY a.source_id ORDER BY MIN(a.published_at)`,
    )
    .all(id) as { aid: string; source_id: string }[];
  if (arts.length < reports.length) throw new Error("story has too few sources");
  const now = env.clock.now();
  reports.forEach((rep, i) => {
    const a = arts[i] as { aid: string; source_id: string };
    env.db.sqlite
      .prepare("UPDATE articles SET published_at = ?, state = 'visible' WHERE id = ?")
      .run(nowIso(now - rep.minAgo * 60_000), a.aid);
    env.db.sqlite
      .prepare("UPDATE sources SET weight = ?, kind = ? WHERE id = ?")
      .run(rep.weight ?? 0.7, rep.kind ?? "newspaper", a.source_id);
  });
  // surplus sources of the story are moved far into the past so they never fall into a window
  for (const a of arts.slice(reports.length))
    env.db.sqlite
      .prepare("UPDATE articles SET published_at = ? WHERE id = ?")
      .run(nowIso(now - 10 * 3_600_000), a.aid);
  setStory(env.db, id, now, {
    is_breaking: 0,
    breaking_at: null,
    heat: 0,
    source_count: reports.length,
    last_published_at: nowIso(now - Math.min(...reports.map((r) => r.minAgo)) * 60_000),
    ...patch,
  });
}

/** Every seeded policy-clean story with >= 3 distinct sources (the demo seed has two). */
export function threeSourceStories(env: PushEnv): string[] {
  return (
    env.db.sqlite
      .prepare(
        `SELECT s.id FROM stories s JOIN story_articles sa ON sa.story_id = s.id JOIN articles a ON a.id = sa.article_id
         WHERE s.state = 'visible' AND s.sensitive_class IS NULL AND s.election_political = 0 AND s.region = 'kktc'
         GROUP BY s.id HAVING COUNT(DISTINCT a.source_id) >= 3 ORDER BY s.id`,
      )
      .all() as { id: string }[]
  ).map((r) => r.id);
}
