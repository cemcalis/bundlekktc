import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { nowIso } from "../../src/db/util";
import {
  inQuietHours,
  localClock,
  maybePushBreaking,
  processReceipts,
  pushDigest,
  scanBreaking,
} from "../../src/modules/push";
import { breakingStories, logRows, makeDevice, makePushEnv, type PushEnv, setStory, T0 } from "./helpers";

let env: PushEnv;
beforeEach(async () => {
  env = await makePushEnv({ enabled: true });
});
afterEach(() => env.close());

const at = (iso: string) => Date.parse(iso);

describe("quiet hours and local day (Europe/Nicosia, DST aware)", () => {
  const q = { enabled: true, from: "23:00", to: "07:00" };
  it("wraps over midnight in local time", () => {
    // winter EET = UTC+2
    expect(inQuietHours(at("2026-11-26T20:59:00Z"), q)).toBe(false); // 22:59
    expect(inQuietHours(at("2026-11-26T21:00:00Z"), q)).toBe(true); // 23:00
    expect(inQuietHours(at("2026-11-27T04:59:00Z"), q)).toBe(true); // 06:59
    expect(inQuietHours(at("2026-11-27T05:00:00Z"), q)).toBe(false); // 07:00
    expect(inQuietHours(at("2026-11-26T09:00:00Z"), { ...q, enabled: false })).toBe(false);
    expect(inQuietHours(at("2026-11-26T09:00:00Z"), { enabled: true, from: "08:00", to: "08:00" })).toBe(
      false,
    );
    expect(inQuietHours(at("2026-11-26T09:00:00Z"), { enabled: true, from: "12:00", to: "13:00" })).toBe(
      false,
    );
    expect(inQuietHours(at("2026-11-26T10:30:00Z"), { enabled: true, from: "12:00", to: "13:00" })).toBe(
      true,
    );
  });
  it("follows the October DST end (EEST -> EET at 01:00 UTC on 2026-10-25)", () => {
    // 04:30Z is 07:30 under a fixed +3 offset but 06:30 EET after the switch: still quiet
    expect(localClock(at("2026-10-25T04:30:00Z")).minutes).toBe(6 * 60 + 30);
    expect(inQuietHours(at("2026-10-25T04:30:00Z"), q)).toBe(true);
    expect(inQuietHours(at("2026-10-25T05:00:00Z"), q)).toBe(false);
    // the evening before is still EEST: 20:00Z = 23:00 local
    expect(inQuietHours(at("2026-10-24T19:59:00Z"), q)).toBe(false);
    expect(inQuietHours(at("2026-10-24T20:00:00Z"), q)).toBe(true);
  });
  it("follows the March DST start (EET -> EEST at 01:00 UTC on 2026-03-29)", () => {
    // 04:30Z is 07:30 EEST (allowed); a fixed +2 offset would say 06:30 (quiet)
    expect(localClock(at("2026-03-29T04:30:00Z")).minutes).toBe(7 * 60 + 30);
    expect(inQuietHours(at("2026-03-29T04:30:00Z"), q)).toBe(false);
    expect(inQuietHours(at("2026-03-29T03:59:00Z"), q)).toBe(true);
  });
  it("local_day rolls at KKTC midnight", () => {
    expect(localClock(at("2026-11-26T21:59:00Z")).day).toBe("2026-11-26");
    expect(localClock(at("2026-11-26T22:00:00Z")).day).toBe("2026-11-27");
    expect(localClock(at("2026-10-25T21:59:00Z")).day).toBe("2026-10-25");
    expect(localClock(at("2026-10-25T22:00:00Z")).day).toBe("2026-10-26");
  });
  it("defers a push across the DST-end quiet window and delivers once it ends (skip rows do not block)", async () => {
    const [id] = breakingStories(env, 1) as [string];
    const dev = makeDevice(env);
    env.clock.set(at("2026-10-25T04:30:00Z"));
    setStory(env.db, id, env.clock.now(), {});
    const d1 = await maybePushBreaking(env.deps, id);
    expect(d1.skipped.quiet).toBe(1);
    expect(d1.sent).toBe(0);
    expect(logRows(env, "status = 'skipped_quiet'")).toHaveLength(1);
    await maybePushBreaking(env.deps, id); // same window: no duplicate skip row
    expect(logRows(env, "status = 'skipped_quiet'")).toHaveLength(1);
    env.clock.set(at("2026-10-25T05:30:00Z")); // 07:30 EET
    setStory(env.db, id, env.clock.now(), {});
    const d2 = await maybePushBreaking(env.deps, id);
    expect(d2.sent).toBe(1);
    expect(env.expo.sent[0]?.to).toBe(dev.token);
  });
});

describe("dry run default", () => {
  it("logs only: no Expo call without ADA_PUSH_ENABLED and a token", async () => {
    const dry = await makePushEnv({ enabled: false });
    const [id] = breakingStories(dry, 1) as [string];
    makeDevice(dry);
    const d = await maybePushBreaking(dry.deps, id);
    expect(d.dryRun).toBe(true);
    expect(d.sent).toBe(1);
    expect(dry.expo.sent).toHaveLength(0);
    expect(logRows(dry).map((r) => r.status)).toEqual(["dry_run"]);
    // enabled flag without a token is still a dry run
    const half = { ...dry.deps, env: { ADA_PUSH_ENABLED: "1" } };
    const [id2] = breakingStories(dry, 2).slice(1) as [string];
    const d2 = await maybePushBreaking(half, id2);
    expect(d2.dryRun).toBe(true);
    expect(dry.expo.sent).toHaveLength(0);
    dry.close();
  });
});

describe("breaking pushes", () => {
  it("sends a localized payload with the story deep link and collapse key, nothing personal", async () => {
    const [id] = breakingStories(env, 1) as [string];
    const tr = makeDevice(env, { locale: "tr" });
    const en = makeDevice(env, { locale: "en" });
    const d = await maybePushBreaking(env.deps, id);
    expect(d).toMatchObject({ ok: true, dryRun: false, eligible: 2, sent: 2 });
    const m1 = env.expo.sent.find((m) => m.to === tr.token);
    const m2 = env.expo.sent.find((m) => m.to === en.token);
    expect(m1?.title).toBe("Son dakika");
    expect(m2?.title).toBe("Breaking"); // English dictionary
    const data = m1?.data as { path: string; shortId: string; type: string };
    expect(data.path).toMatch(/^\/haber\/.+-[0-9a-z]{8}$/);
    expect(m1?.collapseId).toBe(`story:${id}`);
    expect(Object.keys(data).sort()).toEqual(["inboxId", "ot", "path", "shortId", "tier", "type"]);
    expect(m1?.body?.length).toBeLessThanOrEqual(140);
    const rows = logRows(env);
    expect(rows.map((r) => r.status)).toEqual(["queued", "queued"]);
    expect(rows[0]?.collapse_key).toBe(`story:${id}`);
    expect(rows[0]?.local_day).toBe("2026-11-26");
  });

  it("dedupes by collapse key: the same story never pushes twice to a device", async () => {
    const [id] = breakingStories(env, 1) as [string];
    makeDevice(env);
    await maybePushBreaking(env.deps, id);
    const again = await maybePushBreaking(env.deps, id);
    expect(again.sent).toBe(0);
    expect(again.skipped.duplicate).toBe(1);
    expect(env.expo.sent).toHaveLength(1);
    expect(logRows(env)).toHaveLength(1);
    // the scan job is idempotent too (only the story above is breaking)
    env.db.sqlite.prepare("UPDATE stories SET is_breaking = 0 WHERE id <> ?").run(id);
    await scanBreaking(env.deps);
    expect(env.expo.sent).toHaveLength(1);
  });

  it("caps at 3 per device and local day (and honors a lower per-device max); resets next KKTC day", async () => {
    const ids = breakingStories(env, 5);
    const dflt = makeDevice(env);
    const low = makeDevice(env, { maxPerDay: 2 });
    for (const id of ids.slice(0, 4)) await maybePushBreaking(env.deps, id);
    const sentTo = (tok: string | null) => env.expo.sent.filter((m) => m.to === tok).length;
    expect(sentTo(dflt.token)).toBe(3);
    expect(sentTo(low.token)).toBe(2);
    expect(logRows(env, "status = 'skipped_cap'").length).toBe(1 + 2);
    // next local day (KKTC midnight is 22:00Z): the cap counts per local_day
    env.clock.set(at("2026-11-27T08:00:00Z"));
    setStory(env.db, ids[4] as string, env.clock.now(), {});
    const d = await maybePushBreaking(env.deps, ids[4] as string);
    expect(d.sent).toBe(2);
    expect(logRows(env, "local_day = '2026-11-27' AND status = 'queued'")).toHaveLength(2);
  });

  it("skips devices in quiet hours but respects disabled quiet hours", async () => {
    const [id] = breakingStories(env, 1) as [string];
    makeDevice(env, { quiet: true });
    const night = makeDevice(env, { quiet: false });
    env.clock.set(at("2026-11-26T22:30:00Z")); // 00:30 local
    setStory(env.db, id, env.clock.now(), {});
    const d = await maybePushBreaking(env.deps, id);
    expect(d.skipped.quiet).toBe(1);
    expect(d.sent).toBe(1);
    expect(env.expo.sent[0]?.to).toBe(night.token);
  });

  it("honors prefs: breaking off, no token, region, muted source/topic, district alerts", async () => {
    const [id] = breakingStories(env, 1) as [string];
    makeDevice(env, { breaking: false });
    makeDevice(env, { token: null });
    makeDevice(env, { region: "tr" });
    const mutedSrc = makeDevice(env);
    const mutedTopic = makeDevice(env);
    const district = makeDevice(env, { breaking: false, districtAlerts: true, district: "girne" });
    const otherDistrict = makeDevice(env, { breaking: false, districtAlerts: true, district: "iskele" });
    const ok = makeDevice(env);
    const sources = env.db.sqlite
      .prepare(
        "SELECT DISTINCT a.source_id AS id FROM story_articles sa JOIN articles a ON a.id = sa.article_id WHERE sa.story_id = ?",
      )
      .all(id) as { id: string }[];
    for (const s of sources)
      env.db.sqlite
        .prepare("INSERT INTO mutes (device_id, kind, ref, created_at) VALUES (?, 'source', ?, ?)")
        .run(mutedSrc.id, s.id, nowIso(T0));
    env.db.sqlite
      .prepare(
        "INSERT INTO topics (id, slug, kind, name_tr, name_en, seeded, created_at) VALUES ('t1','spor-x','theme','x','x',0,?)",
      )
      .run(nowIso(T0));
    env.db.sqlite
      .prepare("INSERT INTO story_topics (story_id, topic_id, score, origin) VALUES (?, 't1', 1, 'rule')")
      .run(id);
    env.db.sqlite
      .prepare("INSERT INTO mutes (device_id, kind, ref, created_at) VALUES (?, 'topic', 'spor-x', ?)")
      .run(mutedTopic.id, nowIso(T0));
    env.db.sqlite.prepare("UPDATE stories SET districts = ? WHERE id = ?").run(JSON.stringify(["girne"]), id);
    const d = await maybePushBreaking(env.deps, id);
    const recipients = env.expo.sent.map((m) => m.to).sort();
    expect(recipients).toEqual([district.token, ok.token].sort());
    expect(d.sent).toBe(2);
    expect(otherDistrict.token).not.toBeNull();
  });

  it("never pushes sensitive, election, single-source, stale, flagged, non-social-licensed or non-breaking stories", async () => {
    const [id] = breakingStories(env, 1) as [string];
    makeDevice(env);
    const attempt = async (patch: Record<string, string | number | null>) => {
      setStory(env.db, id, env.clock.now(), patch);
      return maybePushBreaking(env.deps, id);
    };
    expect((await attempt({ sensitive_class: "health" })).reasons).toContain("sensitive:health");
    expect((await attempt({ election_political: 1 })).reasons).toContain("election-political");
    expect((await attempt({ sensitive_class: "election" })).ok).toBe(false);
    expect((await attempt({ source_count: 1 })).reasons).toContain("single-source");
    expect((await attempt({ is_breaking: 0 })).reasons).toContain("not-breaking");
    expect((await attempt({ ai_blocked: 1 })).reasons).toContain("flagged");
    expect((await attempt({ state: "hidden" })).reasons).toContain("not-visible");
    expect(
      (await attempt({ last_published_at: nowIso(env.clock.now() - 13 * 3_600_000) })).reasons,
    ).toContain("older-than-12h");
    expect((await maybePushBreaking(env.deps, "nope")).reasons).toEqual(["not-found"]);
    env.db.sqlite.prepare("UPDATE sources SET reuse = 'snippet+link'").run();
    expect((await attempt({})).reasons.some((r) => r.startsWith("source-not-social"))).toBe(true);
    env.db.sqlite.prepare("UPDATE sources SET reuse = 'snippet+ai+social'").run();
    expect(env.expo.sent).toHaveLength(0);
    expect(logRows(env)).toHaveLength(0);
    // a clean story goes through, an official single source is allowed
    env.db.sqlite.prepare("UPDATE sources SET kind = 'official'").run();
    expect((await attempt({ source_count: 1 })).sent).toBe(1);
  });

  it("election mode: the content module probe blocks election class items", async () => {
    const [id] = breakingStories(env, 1) as [string];
    makeDevice(env);
    setStory(env.db, id, env.clock.now(), { sensitive_class: "election" });
    const d = await maybePushBreaking({ ...env.deps, isElectionMode: () => true }, id);
    expect(d.ok).toBe(false);
    expect(d.reasons).toContain("election-mode");
  });
});

describe("tickets, receipts and invalid tokens", () => {
  it("removes a token on a DeviceNotRegistered ticket and counts failures for other errors", async () => {
    const [id] = breakingStories(env, 1) as [string];
    const dead = makeDevice(env);
    const live = makeDevice(env);
    env.expo.notRegistered.add(dead.token as string);
    const d = await maybePushBreaking(env.deps, id);
    expect(d.invalidTokens).toBe(1);
    expect(d.sent).toBe(1);
    expect(
      env.db.sqlite.prepare("SELECT COUNT(*) n FROM push_tokens WHERE device_id = ?").get(dead.id),
    ).toEqual({ n: 0 });
    expect(
      env.db.sqlite.prepare("SELECT COUNT(*) n FROM push_tokens WHERE device_id = ?").get(live.id),
    ).toEqual({ n: 1 });
    expect(logRows(env, "status = 'failed'")[0]?.error).toBe("DeviceNotRegistered");
  });

  it("processes receipts: ok marks sent and refreshes last_ok_at, DeviceNotRegistered deletes the token", async () => {
    const [id] = breakingStories(env, 1) as [string];
    const a = makeDevice(env);
    const b = makeDevice(env);
    await maybePushBreaking(env.deps, id);
    // too early: receipts are only read after 15 minutes
    expect((await processReceipts(env.deps)).checked).toBe(0);
    env.clock.advance(16 * 60_000);
    const failTicket = [...env.expo.tickets].find(([, tok]) => tok === b.token)?.[0] as string;
    env.expo.receipts.set(failTicket, {
      status: "error",
      message: "gone",
      details: { error: "DeviceNotRegistered" },
    } as never);
    const rep = await processReceipts(env.deps);
    expect(rep).toMatchObject({ checked: 2, ok: 1, failed: 1, invalidTokens: 1 });
    expect(
      logRows(env)
        .map((r) => r.status)
        .sort(),
    ).toEqual(["failed", "sent"]);
    expect(env.db.sqlite.prepare("SELECT last_ok_at FROM push_tokens WHERE device_id = ?").get(a.id)).toEqual(
      { last_ok_at: nowIso(env.clock.now()) },
    );
    expect(env.db.sqlite.prepare("SELECT COUNT(*) n FROM push_tokens WHERE device_id = ?").get(b.id)).toEqual(
      { n: 0 },
    );
  });

  it("survives a network failure while sending: rows are marked failed, nothing throws", async () => {
    const [id] = breakingStories(env, 1) as [string];
    makeDevice(env);
    env.expo.sendPushNotificationsAsync = async () => {
      throw new Error("network down");
    };
    const d = await maybePushBreaking(env.deps, id);
    expect(d.sent).toBe(0);
    expect(logRows(env)[0]).toMatchObject({ status: "failed", error: "network down" });
  });
});

describe("digest push", () => {
  const publish = (
    items: { storyShortId: string; headline: string; line: string }[],
    state = "published",
  ) => {
    env.db.sqlite.prepare("DELETE FROM digests").run();
    return env.db.sqlite
      .prepare(
        `INSERT INTO digests (id, date, edition, state, title, script, items, whatsapp_text, published_at, created_at, updated_at)
         VALUES ('dg1','2026-11-26','morning',?, 'Günün Özeti','',?, '', ?, ?, ?)`,
      )
      .run(state, JSON.stringify(items), nowIso(T0), nowIso(T0), nowIso(T0));
  };

  it("pushes to digest subscribers once, with the deep link to the edition and a safe lead", async () => {
    const safe = env.db.sqlite
      .prepare(
        "SELECT short_id FROM stories WHERE sensitive_class IS NULL AND election_political = 0 AND state='visible' LIMIT 1",
      )
      .get() as { short_id: string };
    publish([
      { storyShortId: safe.short_id, headline: "Güvenli başlık", line: "x" },
      { storyShortId: "zzzzzzzz", headline: "b", line: "y" },
    ]);
    makeDevice(env, { digest: true, breaking: false });
    makeDevice(env, { digest: false });
    expect(await pushDigest(env.deps, "dg1")).toBe(1);
    expect(await pushDigest(env.deps, "dg1")).toBe(0);
    const m = env.expo.sent[0];
    expect(m?.title).toBe("Günün Özeti");
    expect(m?.body).toContain("Güvenli başlık");
    expect((m?.data as { path: string } | undefined)?.path).toBe("/ozet/2026-11-26/sabah");
    expect(m?.collapseId).toBe("digest:2026-11-26:morning");
    // breaking cap is untouched by digests
    expect(logRows(env, "kind = 'digest'")).toHaveLength(1);
  });

  it("uses a generic body when the lead item is sensitive and in election mode; drafts are never pushed", async () => {
    const sens = env.db.sqlite
      .prepare("SELECT short_id FROM stories WHERE sensitive_class IS NOT NULL LIMIT 1")
      .get() as { short_id: string };
    publish([{ storyShortId: sens.short_id, headline: "Hassas başlık", line: "x" }]);
    makeDevice(env, { digest: true });
    await pushDigest(env.deps, "dg1");
    expect(env.expo.sent[0]?.body).toBe("Bugünün öne çıkan haberleri hazır.");
    env.db.sqlite.prepare("UPDATE digests SET state = 'draft'").run();
    env.db.sqlite.prepare("DELETE FROM notification_log").run();
    expect(await pushDigest(env.deps, "dg1")).toBe(0);
  });

  it("respects quiet hours for digests", async () => {
    publish([]);
    makeDevice(env, { digest: true });
    env.clock.set(at("2026-11-26T23:00:00Z")); // 01:00 local
    expect(await pushDigest(env.deps, "dg1")).toBe(0);
    expect(logRows(env, "status = 'skipped_quiet'")).toHaveLength(1);
  });
});
