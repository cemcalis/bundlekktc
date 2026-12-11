import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDevice, resolveDevice, setPushToken } from "../../src/modules/profile";
import {
  type CampaignRow,
  campaignDelivery,
  createCampaign,
  dashboard,
  decideCampaign,
  deliver,
  estimateAudience,
  findAutoCampaign,
  getCampaign,
  getPushSettings,
  listInbox,
  loadRecipients,
  markRead,
  processDue,
  pruneTokens,
  recordOpen,
  scanAuto,
  sendManualCampaign,
  setPause,
  topUp,
  unreadCount,
  updatePushSettings,
  updateRules,
  type WebPushLike,
  type WebPushSubscription,
} from "../../src/modules/push";
import {
  breakingStories,
  logRows,
  MockExpo,
  makeDevice,
  makePushEnv,
  type PushEnv,
  shapeStory,
  T0,
  threeSourceStories,
  threeSourceStory,
} from "./helpers";

let env: PushEnv;
beforeEach(async () => {
  env = await makePushEnv({ enabled: true });
  env.deps.sleep = async () => {};
});
afterEach(() => env.close());

const qualify = (id: string, patch: Record<string, string | number | null> = {}) =>
  shapeStory(env, id, [{ minAgo: 25 }, { minAgo: 15, weight: 0.6 }, { minAgo: 5 }], patch);
const row = <T>(sql: string, ...a: unknown[]) => env.db.sqlite.prepare(sql).get(...a) as T;
const rows = <T>(sql: string, ...a: unknown[]) => env.db.sqlite.prepare(sql).all(...a) as T[];

/** Every other demo story is flagged / fresh by the seed: quiet them so a scan only sees the story under test. */
function isolate(id: string) {
  env.db.sqlite.prepare("UPDATE stories SET state = 'hidden' WHERE id <> ?").run(id);
}

describe("auto scan (rules, campaigns, inbox)", () => {
  it("sends once for a story that meets the rules, records a campaign with latency, and is idempotent", async () => {
    const id = threeSourceStory(env);
    qualify(id);
    isolate(id);
    const dev = makeDevice(env);
    const out = await scanAuto(env.deps);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ ok: true, eligible: 1, sent: 1 });
    expect(env.expo.sent).toHaveLength(1);
    expect(env.expo.sent[0]?.channelId).toBe("breaking");
    expect(env.expo.sent[0]?.interruptionLevel).toBe("time-sensitive");
    expect(env.expo.sent[0]?.badge).toBe(1);
    expect(env.expo.sent[0]?.categoryId).toBe("story");
    const c = findAutoCampaign(env.deps, id, "breaking") as CampaignRow;
    expect(c).toMatchObject({ kind: "auto", state: "sent", tier: "breaking" });
    expect(c.reason).toContain("multi-source");
    expect(c.stats?.sent).toBe(1);
    expect(c.stats?.publisherLagMs).toBeGreaterThanOrEqual(5 * 60_000 - 1);
    expect(c.stats?.detectLagMs).not.toBeNull();
    // inbox row exists and is linked to the log row
    const ib = listInbox(env.deps, dev.id);
    expect(ib.items).toHaveLength(1);
    expect(ib.items[0]).toMatchObject({ tier: "breaking", pushed: true, readAt: null });
    expect(ib.unread).toBe(1);
    expect(logRows(env)[0]?.campaign_id).toBe(c.id);
    // second scan: nothing new
    expect(await scanAuto(env.deps)).toHaveLength(0);
    expect(env.expo.sent).toHaveLength(1);
  });

  it("a story that does not meet the rules is ignored; nothing is created", async () => {
    const id = threeSourceStory(env);
    shapeStory(env, id, [{ minAgo: 20 }, { minAgo: 10 }]);
    isolate(id);
    makeDevice(env);
    expect(await scanAuto(env.deps)).toHaveLength(0);
    expect(rows("SELECT id FROM push_campaigns")).toHaveLength(0);
  });

  it("kill switch stops everything (auto, due, manual) and resuming restores it", async () => {
    const id = threeSourceStory(env);
    qualify(id);
    isolate(id);
    makeDevice(env);
    setPause(env.deps, true, "admin", "test");
    expect(await scanAuto(env.deps)).toEqual([]);
    expect(await processDue(env.deps)).toBe(0);
    const c = createCampaign(env.deps, {
      kind: "manual",
      tier: "important",
      title: "t",
      body: "b",
      path: "/",
      audience: {},
      state: "scheduled",
      createdBy: "admin",
    }) as CampaignRow;
    expect((await sendManualCampaign(env.deps, c.id, "admin")).reason).toBe("paused");
    expect(env.expo.sent).toHaveLength(0);
    setPause(env.deps, false, "admin", null);
    expect((await scanAuto(env.deps))[0]?.sent).toBe(1);
  });

  it("global hourly cap holds back further stories until the hour passes", async () => {
    const [a, b] = threeSourceStories(env) as [string, string];
    for (const s of [a, b]) qualify(s);
    env.db.sqlite.prepare("UPDATE stories SET state = 'hidden' WHERE id NOT IN (?, ?)").run(a, b);
    updateRules(env.deps, { limits: { maxPerHour: 1 } });
    makeDevice(env);
    expect(await scanAuto(env.deps)).toHaveLength(1);
    expect(await scanAuto(env.deps)).toHaveLength(0); // second story waits (cap)
    env.clock.advance(61 * 60_000);
    for (const s of [a, b]) qualify(s);
    expect(await scanAuto(env.deps)).toHaveLength(1);
  });
});

describe("breaking approval", () => {
  it("parks the push, auto-sends after the countdown, never sends twice", async () => {
    const id = threeSourceStory(env);
    qualify(id);
    isolate(id);
    makeDevice(env);
    updateRules(env.deps, { approval: { enabled: true, autoSendSec: 90 } });
    const d = await scanAuto(env.deps);
    expect(d[0]?.reasons).toEqual(["pending-approval"]);
    expect(env.expo.sent).toHaveLength(0);
    const c = findAutoCampaign(env.deps, id, "breaking") as CampaignRow;
    expect(c.state).toBe("pending_approval");
    expect(Date.parse(c.autoSendAt as string)).toBe(T0 + 90_000);
    expect(await scanAuto(env.deps)).toHaveLength(0); // does not re-queue
    env.clock.advance(60_000);
    expect(await processDue(env.deps)).toBe(0);
    env.clock.advance(31_000);
    expect(await processDue(env.deps)).toBe(1);
    expect(env.expo.sent).toHaveLength(1);
    expect((getCampaign(env.deps, c.id) as CampaignRow).state).toBe("sent");
    expect(await processDue(env.deps)).toBe(0);
    expect(env.expo.sent).toHaveLength(1);
  });

  it("reject keeps it from ever being sent, even after the countdown", async () => {
    const id = threeSourceStory(env);
    qualify(id);
    isolate(id);
    makeDevice(env);
    updateRules(env.deps, { approval: { enabled: true, autoSendSec: 30 } });
    await scanAuto(env.deps);
    const c = findAutoCampaign(env.deps, id, "breaking") as CampaignRow;
    expect(await decideCampaign(env.deps, c.id, "reject", "admin", "yanlış")).toEqual({ ok: true });
    env.clock.advance(120_000);
    expect(await processDue(env.deps)).toBe(0);
    expect(await scanAuto(env.deps)).toHaveLength(0);
    expect(env.expo.sent).toHaveLength(0);
    expect(getCampaign(env.deps, c.id)).toMatchObject({ state: "rejected", decidedBy: "admin" });
    expect((await decideCampaign(env.deps, c.id, "approve", "admin")).ok).toBe(false);
  });

  it("approve sends immediately and re-checks the legal gate at send time", async () => {
    const id = threeSourceStory(env);
    qualify(id);
    isolate(id);
    makeDevice(env);
    updateRules(env.deps, { approval: { enabled: true, autoSendSec: 600 } });
    await scanAuto(env.deps);
    const c = findAutoCampaign(env.deps, id, "breaking") as CampaignRow;
    env.db.sqlite.prepare("UPDATE stories SET sensitive_class = 'crime-private' WHERE id = ?").run(id);
    const r = await decideCampaign(env.deps, c.id, "approve", "admin");
    expect(r.ok).toBe(false);
    expect(env.expo.sent).toHaveLength(0);
    expect((getCampaign(env.deps, c.id) as CampaignRow).state).toBe("failed");
  });
});

describe("silent inbox delivery: nothing is lost", () => {
  it("quiet hours: inbox entry now, real push once the window ends (top-up), entry upgraded", async () => {
    const id = threeSourceStory(env);
    isolate(id);
    const dev = makeDevice(env);
    env.clock.set(Date.parse("2026-11-26T21:30:00Z")); // 23:30 EET
    qualify(id);
    const d = await scanAuto(env.deps);
    expect(d[0]?.skipped.quiet).toBe(1);
    expect(env.expo.sent).toHaveLength(0);
    let ib = listInbox(env.deps, dev.id);
    expect(ib.items[0]).toMatchObject({ pushed: false, suppressed: "quiet" });
    expect(ib.unread).toBe(1);
    expect(await topUp(env.deps)).toBe(0); // still quiet
    env.clock.set(Date.parse("2026-11-27T05:30:00Z")); // 07:30 EET
    qualify(id);
    expect(await topUp(env.deps)).toBe(1);
    expect(env.expo.sent).toHaveLength(1);
    ib = listInbox(env.deps, dev.id);
    expect(ib.items).toHaveLength(1);
    expect(ib.items[0]?.pushed).toBe(true);
    expect(ib.items[0]?.suppressed).toBeNull();
  });

  it("daily cap and a device without a token still receive the inbox entry", async () => {
    const [a, b] = breakingStories(env, 2) as [string, string];
    const capped = makeDevice(env, { maxPerDay: 1 });
    const tokenless = makeDevice(env, { token: null });
    await scanAuto(env.deps); // rank flag stories
    // two stories, one push per day for the capped device
    expect(env.expo.sent.filter((m) => m.to === capped.token)).toHaveLength(1);
    const ibCapped = listInbox(env.deps, capped.id);
    expect(ibCapped.items.length).toBe(2);
    expect(ibCapped.items.filter((i) => i.suppressed === "cap")).toHaveLength(1);
    const ibNone = listInbox(env.deps, tokenless.id);
    expect(ibNone.items.length).toBe(2);
    expect(ibNone.items.every((i) => i.pushed === false && i.suppressed === "no-token")).toBe(true);
    expect([a, b].length).toBe(2);
  });

  it("inbox read state, badge, opened beacon and delete", async () => {
    const id = threeSourceStory(env);
    qualify(id);
    isolate(id);
    const dev = makeDevice(env);
    await scanAuto(env.deps);
    const item = listInbox(env.deps, dev.id).items[0];
    expect(unreadCount(env.deps, dev.id)).toBe(1);
    const token = ((env.expo.sent[0]?.data ?? {}) as { ot: string }).ot;
    expect(recordOpen(env.deps, token)).toBe(true);
    expect(recordOpen(env.deps, "0".repeat(24))).toBe(false);
    expect(unreadCount(env.deps, dev.id)).toBe(0);
    const d = dashboard(env.deps);
    expect(d.opened).toBe(1);
    expect(d.openRate).toBe(100);
    expect(markRead(env.deps, dev.id, item?.id ?? null)).toBe(0);
  });
});

describe("important tier and personal lists", () => {
  const importantStory = (id: string) => {
    shapeStory(env, id, [{ minAgo: 200 }, { minAgo: 120 }, { minAgo: 20 }], { heat: 70 });
    isolate(id);
    updateRules(env.deps, { breaking: { enabled: false } });
  };
  const dev = (o: Parameters<typeof makeDevice>[1], extras: Parameters<typeof updatePushSettings>[2]) => {
    const d = makeDevice(env, { breaking: false, ...o });
    const row = resolveDevice(env.deps, "x");
    void row;
    const device = env.db.sqlite.prepare("SELECT id FROM devices WHERE id = ?").get(d.id) as { id: string };
    const full = loadDevice(device.id);
    updatePushSettings(env.deps, full, extras);
    return d;
  };
  const loadDevice = (deviceId: string) => {
    const r = loadRecipients(env.deps).find((x) => x.deviceId === deviceId);
    if (!r) throw new Error("no recipient");
    return {
      id: deviceId,
      prefs: r.prefs,
      tokenHash: "",
      platform: "ios" as const,
      locale: r.locale,
      appVersion: null,
      createdAt: "",
      lastSeenAt: "",
    };
  };

  it("sends to devices that switched 'Önemli haberler' on, with the quieter title and channel", async () => {
    const id = threeSourceStory(env);
    importantStory(id);
    const on = dev({}, { important: true });
    const off = dev({}, { important: false });
    const d = await scanAuto(env.deps);
    expect(d[0]?.sent).toBe(1);
    expect(env.expo.sent.map((m) => m.to)).toEqual([on.token]);
    expect(env.expo.sent[0]).toMatchObject({ channelId: "important", title: "Önemli haber" });
    expect(env.expo.sent[0]?.interruptionLevel).toBeUndefined();
    expect(listInbox(env.deps, off.id).items).toHaveLength(0);
  });

  it("topic list narrows important pushes: no match = no push, a followed source matches", async () => {
    const id = threeSourceStory(env);
    importantStory(id);
    const picky = dev({}, { important: true, topics: ["nonexistent-topic"] });
    await scanAuto(env.deps);
    expect(env.expo.sent).toHaveLength(0);
    // following one of the story's sources makes it relevant
    const src = row<{ source_id: string }>(
      "SELECT a.source_id FROM story_articles sa JOIN articles a ON a.id = sa.article_id WHERE sa.story_id = ? LIMIT 1",
      id,
    ).source_id;
    env.db.sqlite
      .prepare("INSERT INTO follows (device_id, kind, ref, created_at) VALUES (?, 'source', ?, 'x')")
      .run(picky.id, src);
    env.db.sqlite.prepare("DELETE FROM push_campaigns").run();
    env.db.sqlite.prepare("DELETE FROM push_inbox").run();
    await scanAuto(env.deps);
    expect(env.expo.sent.map((m) => m.to)).toEqual([picky.token]);
  });

  it("a minimum gap keeps two important pushes from landing back to back (second goes to the inbox)", async () => {
    const [a, b] = threeSourceStories(env) as [string, string];
    for (const s of [a, b])
      shapeStory(env, s, [{ minAgo: 200 }, { minAgo: 120 }, { minAgo: 20 }], { heat: 70 });
    env.db.sqlite.prepare("UPDATE stories SET state = 'hidden' WHERE id NOT IN (?, ?)").run(a, b);
    updateRules(env.deps, { breaking: { enabled: false } });
    const d = dev({}, { important: true });
    await scanAuto(env.deps);
    expect(env.expo.sent.filter((m) => m.to === d.token)).toHaveLength(1);
    const ib = listInbox(env.deps, d.id);
    expect(ib.items.map((i) => i.suppressed).sort()).toEqual([null, "gap"].sort());
  });
});

describe("manual campaigns and segments", () => {
  const mk = (over: Partial<Parameters<typeof createCampaign>[1]> = {}) =>
    createCampaign(env.deps, {
      kind: "manual",
      tier: "important",
      title: "Başlık",
      body: "Gövde",
      path: "/gundem",
      audience: {},
      state: "scheduled",
      createdBy: "admin",
      ...over,
    }) as CampaignRow;
  const devWith = (locale: "tr" | "en", important = true) => {
    const d = makeDevice(env, { breaking: false, locale });
    const r = loadRecipients(env.deps).find((x) => x.deviceId === d.id);
    updatePushSettings(
      env.deps,
      {
        id: d.id,
        prefs: (r as NonNullable<typeof r>).prefs,
        tokenHash: "",
        platform: "ios",
        locale,
        appVersion: null,
        createdAt: "",
        lastSeenAt: "",
      },
      { important },
    );
    return d;
  };

  it("sends locale variants to the segment, respects the tier switch and records history numbers", async () => {
    const tr = devWith("tr");
    const en = devWith("en");
    devWith("tr", false); // important off: excluded
    const c = mk({
      variants: {
        tr: { title: "Duyuru", body: "Yarın su kesintisi" },
        en: { title: "Notice", body: "Water cut tomorrow" },
      },
    });
    const r = await sendManualCampaign(env.deps, c.id, "admin");
    expect(r.ok).toBe(true);
    const byTo = new Map(env.expo.sent.map((m) => [m.to, m]));
    expect(byTo.get(tr.token as string)?.title).toBe("Duyuru");
    expect(byTo.get(en.token as string)?.body).toBe("Water cut tomorrow");
    expect(env.expo.sent).toHaveLength(2);
    expect(getCampaign(env.deps, c.id)).toMatchObject({ state: "sent", stats: { sent: 2 } });
    expect(campaignDelivery(env.deps, c.id)).toMatchObject({ queued: 2, pushed: 2 });
    // sending the same campaign again is refused by the state machine
    expect((await sendManualCampaign(env.deps, c.id, "admin")).ok).toBe(false);
    expect(env.expo.sent).toHaveLength(2);
  });

  it("filters by platform, locale and estimates the audience", async () => {
    devWith("tr");
    devWith("en");
    expect(estimateAudience(env.deps, { locales: ["en"] }, "important")).toMatchObject({
      devices: 1,
      pushable: 1,
    });
    expect(estimateAudience(env.deps, { platforms: ["android"] }, "important").devices).toBe(0);
    expect(estimateAudience(env.deps, {}, "important").devices).toBe(2);
    expect(estimateAudience(env.deps, { regions: ["world"] }, "important").devices).toBe(0);
  });

  it("test-only campaigns reach test devices regardless of switches, quiet hours and caps", async () => {
    const t = makeDevice(env, { breaking: false });
    makeDevice(env, { breaking: true }); // not a test device
    env.db.sqlite
      .prepare(
        "INSERT INTO push_test_devices (device_id, label, created_by, created_at) VALUES (?, 't', 'a', 'x')",
      )
      .run(t.id);
    env.clock.set(Date.parse("2026-11-26T22:30:00Z")); // 00:30 local: user quiet hours would apply
    const c = mk({ tier: "breaking", audience: { testOnly: true } });
    await sendManualCampaign(env.deps, c.id, "admin");
    expect(env.expo.sent.map((m) => m.to)).toEqual([t.token]);
    expect(logRows(env)[0]?.kind).toBe("test");
  });

  it("schedule: due campaigns fire once at their time", async () => {
    devWith("tr");
    const c = mk({ scheduledAt: new Date(T0 + 10 * 60_000).toISOString() });
    expect(await processDue(env.deps)).toBe(0);
    env.clock.advance(11 * 60_000);
    expect(await processDue(env.deps)).toBe(1);
    expect(await processDue(env.deps)).toBe(0);
    expect(env.expo.sent).toHaveLength(1);
    expect((getCampaign(env.deps, c.id) as CampaignRow).state).toBe("sent");
  });

  it("device settings: plain-language switches map to prefs and extras; unknown districts are dropped", () => {
    const d = makeDevice(env, { breaking: false });
    const r = loadRecipients(env.deps).find((x) => x.deviceId === d.id);
    const dev = {
      id: d.id,
      prefs: (r as NonNullable<typeof r>).prefs,
      tokenHash: "",
      platform: "ios" as const,
      locale: "tr",
      appVersion: null,
      createdAt: "",
      lastSeenAt: "",
    };
    const s = updatePushSettings(env.deps, dev, {
      breaking: true,
      important: true,
      sound: false,
      topics: ["ekonomi", "ekonomi"],
      districts: ["girne", "atlantis"],
      quietHours: { from: "22:00" },
    });
    expect(s).toMatchObject({
      breaking: true,
      important: true,
      sound: false,
      topics: ["ekonomi"],
      districts: ["girne"],
    });
    expect(s.quietHours).toMatchObject({ enabled: true, from: "22:00", to: "07:00" });
    expect(
      getPushSettings(env.deps, {
        ...dev,
        prefs: loadRecipients(env.deps).find((x) => x.deviceId === d.id)?.prefs ?? dev.prefs,
      }),
    ).toEqual(s);
  });
});

describe("delivery robustness", () => {
  class FlakyExpo extends MockExpo {
    fail = 0;
    rate = new Set<string>();
    calls = 0;
    override async sendPushNotificationsAsync(m: Parameters<MockExpo["sendPushNotificationsAsync"]>[0]) {
      this.calls++;
      if (this.fail > 0) {
        this.fail--;
        throw new Error("network down");
      }
      const out = await super.sendPushNotificationsAsync(m);
      return out.map((t, i) =>
        this.rate.has(String(m[i]?.to)) && this.rate.delete(String(m[i]?.to))
          ? ({ status: "error", message: "slow down", details: { error: "MessageRateExceeded" } } as never)
          : t,
      );
    }
  }

  it("retries a failed Expo call with back-off and still delivers", async () => {
    const flaky = new FlakyExpo();
    env.deps.expo = flaky;
    const id = threeSourceStory(env);
    qualify(id);
    isolate(id);
    makeDevice(env);
    flaky.fail = 2;
    const d = await scanAuto(env.deps);
    expect(d[0]?.sent).toBe(1);
    expect(flaky.calls).toBe(3);
    expect(logRows(env).map((r) => r.status)).toEqual(["queued"]);
  });

  it("gives up after the retries and records failures (the inbox entry survives)", async () => {
    const flaky = new FlakyExpo();
    env.deps.expo = flaky;
    const id = threeSourceStory(env);
    qualify(id);
    isolate(id);
    const dev = makeDevice(env);
    flaky.fail = 99;
    const d = await scanAuto(env.deps);
    expect(d[0]?.sent).toBe(0);
    expect(logRows(env).map((r) => r.status)).toEqual(["failed"]);
    expect(listInbox(env.deps, dev.id).items).toHaveLength(1);
    expect(
      getCampaign(env.deps, (findAutoCampaign(env.deps, id, "breaking") as CampaignRow).id)?.stats?.failed,
    ).toBe(1);
  });

  it("retries MessageRateExceeded tickets once", async () => {
    const flaky = new FlakyExpo();
    env.deps.expo = flaky;
    const id = threeSourceStory(env);
    qualify(id);
    isolate(id);
    const dev = makeDevice(env);
    flaky.rate.add(dev.token as string);
    await scanAuto(env.deps);
    expect(flaky.calls).toBe(2);
    expect(logRows(env).map((r) => r.status)).toEqual(["queued"]);
  });

  it("web push: sends the payload with the open token, retries transient errors, prunes gone endpoints", async () => {
    const id = threeSourceStory(env);
    qualify(id);
    isolate(id);
    const dev = makeDevice(env, { token: null });
    const endpoint = "https://push.example.test/send/zz";
    const sub: WebPushSubscription = { endpoint, keys: { p256dh: "a", auth: "b" } };
    setPushToken(env.deps, dev.id, { kind: "webpush", platform: "web", token: endpoint, subscription: sub });
    const calls: { payload: string; status: number }[] = [];
    let n = 0;
    const fake: WebPushLike = {
      async send(_s, payload) {
        const status = ++n === 1 ? 503 : 201;
        calls.push({ payload, status });
        return status === 201
          ? { ok: true, status }
          : { ok: false, status, gone: false, error: "push service 503" };
      },
    };
    env.deps.webpush = fake;
    const d = await scanAuto(env.deps);
    expect(d[0]?.sent).toBe(1);
    expect(calls).toHaveLength(2);
    const p = JSON.parse(calls[1]?.payload as string) as Record<string, string>;
    expect(p).toMatchObject({ type: "breaking", tier: "breaking", tag: `story:${id}` });
    expect(p.ot).toMatch(/^[0-9a-f]{24}$/);
    expect(p.path).toMatch(/^\/haber\//);
    // a gone endpoint is removed
    env.db.sqlite.prepare("DELETE FROM push_campaigns").run();
    env.db.sqlite.prepare("DELETE FROM notification_log").run();
    env.deps.webpush = { send: async () => ({ ok: false, status: 410, gone: true, error: "gone" }) };
    await scanAuto(env.deps);
    expect(row<{ n: number }>("SELECT COUNT(*) AS n FROM push_tokens WHERE kind = 'webpush'").n).toBe(0);
  });

  it("dry run records everything but never calls Expo", async () => {
    const dry = await makePushEnv({ enabled: false });
    const id = threeSourceStory(dry);
    shapeStory(dry, id, [{ minAgo: 25 }, { minAgo: 15, weight: 0.6 }, { minAgo: 5 }]);
    dry.db.sqlite.prepare("UPDATE stories SET state = 'hidden' WHERE id <> ?").run(id);
    makeDevice(dry);
    const d = await scanAuto(dry.deps);
    expect(d[0]).toMatchObject({ sent: 1, dryRun: true });
    expect(dry.expo.sent).toHaveLength(0);
    expect(dashboard(dry.deps).sent).toBe(1);
    dry.close();
  });

  it("prunes dead tokens and old rows but keeps live ones", () => {
    const live = makeDevice(env);
    const dead = makeDevice(env);
    env.db.sqlite
      .prepare("UPDATE push_tokens SET active = 0, last_seen_at = ? WHERE device_id = ?")
      .run(new Date(T0 - 20 * 86_400_000).toISOString(), dead.id);
    const r = pruneTokens(env.deps);
    expect(r.tokens).toBe(1);
    expect(row<{ n: number }>("SELECT COUNT(*) AS n FROM push_tokens WHERE device_id = ?", live.id).n).toBe(
      1,
    );
  });

  it("deliver() skips duplicates per device, so retries never double-notify", async () => {
    const dev = makeDevice(env, { breaking: false });
    const r = loadRecipients(env.deps).find((x) => x.deviceId === dev.id);
    const req = {
      campaignId: null,
      tier: "important" as const,
      entries: [{ r: r as NonNullable<typeof r>, kind: "manual" as const }],
      collapseKey: "k1",
      subjectId: "s",
      path: "/",
      ttlSeconds: 60,
      message: () => ({ title: "a", body: "b" }),
      capped: true,
    };
    expect((await deliver(env.deps, req)).sent).toBe(1);
    expect((await deliver(env.deps, req)).skipped.duplicate).toBe(1);
    void createDevice;
  });
});
