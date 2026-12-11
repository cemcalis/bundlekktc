import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { facebookAdapter, instagramAdapter, whatsappAdapter } from "../../src/modules/social/adapters";
import {
  buildJobs,
  enqueueBreakingFor,
  enqueueMidday,
  enqueueServicesDaily,
  enqueueWeeklyRecap,
} from "../../src/modules/social/jobs";
import {
  approvePost,
  cancelPost,
  enqueuePost,
  getPost,
  publishDue,
  transition,
} from "../../src/modules/social/queue";
import {
  activeSubscribers,
  handleInbound,
  optIn,
  verifySignature,
} from "../../src/modules/social/subscribers";
import { json, makeEnv } from "./helpers";

describe("enqueuePost gate", () => {
  it("blocks stories from sources without social permission with a reason", async () => {
    const env = await makeEnv();
    const ref = env.plainStories[0] as string;
    const p = enqueuePost(env.deps, { channel: "facebook", subjectKind: "story", subjectId: ref });
    expect(p.state).toBe("blocked");
    expect(p.blockedReason).toMatch(/source-not-social/);
  });
  it("blocks election-political, sensitive and AI-blocked stories, and politics in election mode", async () => {
    const env = await makeEnv({ config: { ADA_ELECTION_MODE: true } });
    const ref = env.socialStories[0] as string;
    const sql = env.deps.db.sqlite;
    const reasonFor = (set: string) => {
      sql.exec(
        `UPDATE stories SET sensitive_class=NULL, election_political=0, ai_blocked=0, category='gundem' WHERE short_id='${ref}'`,
      );
      sql.exec(`UPDATE stories SET ${set} WHERE short_id='${ref}'`);
      return enqueuePost(env.deps, { channel: "instagram", subjectKind: "story", subjectId: ref });
    };
    expect(reasonFor("election_political=1").blockedReason).toContain("election-political");
    expect(reasonFor("sensitive_class='obituary'").blockedReason).toContain("sensitive:obituary");
    expect(reasonFor("ai_blocked=1").blockedReason).toContain("flagged");
    expect(reasonFor("category='siyaset'").blockedReason).toContain("election-mode:politics");
    expect(reasonFor("heat=heat").state).not.toBe("blocked");
  });
  it("eligible stories wait for approval, autopilot schedules them (dry-run safe)", async () => {
    const env = await makeEnv();
    const ref = env.socialStories[0] as string;
    const manual = enqueuePost(env.deps, { channel: "whatsapp", subjectKind: "story", subjectId: ref });
    expect(manual.state).toBe("pending_approval");
    const auto = enqueuePost(env.deps, {
      channel: "facebook",
      subjectKind: "story",
      subjectId: ref,
      autoApprove: true,
    });
    expect(auto.state).toBe("scheduled");
    expect(auto.caption).toContain("/l/");
    expect(approvePost(env.deps, manual.id, "tester").state).toBe("scheduled");
  });
});

describe("state machine", () => {
  it("rejects illegal transitions; blocked cannot be forced through; terminal states are final", async () => {
    const env = await makeEnv();
    const ref = env.plainStories[0] as string;
    const b = enqueuePost(env.deps, { channel: "facebook", subjectKind: "story", subjectId: ref });
    expect(() => transition(env.deps, b.id, "scheduled")).toThrow(/illegal/);
    expect(() => approvePost(env.deps, b.id, "x")).toThrow();
    expect(cancelPost(env.deps, b.id).state).toBe("cancelled");
    expect(() => transition(env.deps, b.id, "scheduled")).toThrow(/illegal/);
  });
});

describe("publishDue", () => {
  it("dry-run (default) renders and ends in dry_run without calling any platform", async () => {
    const env = await makeEnv({ fetch: async () => json({}) });
    expect(env.deps.config.ADA_DRY_RUN_SOCIAL).toBe(true);
    const p = enqueuePost(env.deps, {
      channel: "instagram",
      subjectKind: "story",
      subjectId: env.socialStories[0] as string,
      format: "portrait",
      autoApprove: true,
    });
    expect(await publishDue(env.deps)).toBe(1);
    expect(getPost(env.deps, p.id)?.state).toBe("dry_run");
    expect(env.fetchCalls).toHaveLength(0);
  }, 60_000);
  it("re-checks the gate at publish time and blocks", async () => {
    const env = await makeEnv();
    const ref = env.socialStories[0] as string;
    const p = enqueuePost(env.deps, {
      channel: "facebook",
      subjectKind: "story",
      subjectId: ref,
      autoApprove: true,
    });
    env.deps.db.sqlite.prepare("UPDATE stories SET sensitive_class='health' WHERE short_id=?").run(ref);
    await publishDue(env.deps);
    const after = getPost(env.deps, p.id);
    expect(after?.state).toBe("blocked");
    expect(after?.blockedReason).toContain("sensitive:health");
  });
  it("publishes through the adapter when dry-run is off and credentials exist; failure is recorded", async () => {
    process.env.ADA_SOCIAL_AUTOPUBLISH = "";
    const calls: string[] = [];
    const fetcher = (async (url: string) => {
      calls.push(String(url));
      return json({ id: "FB_POST_1" });
    }) as unknown as typeof fetch;
    const env = await makeEnv({
      fetch: fetcher,
      config: { ADA_DRY_RUN_SOCIAL: false, META_PAGE_ID: "123", META_PAGE_ACCESS_TOKEN: "tok" },
    });
    process.env.ADA_SOCIAL_AUTOAPPROVE = "1";
    const p = enqueuePost(env.deps, {
      channel: "facebook",
      subjectKind: "story",
      subjectId: env.socialStories[0] as string,
      autoApprove: true,
    });
    await publishDue(env.deps);
    process.env.ADA_SOCIAL_AUTOAPPROVE = "";
    expect(getPost(env.deps, p.id)).toMatchObject({ state: "published", externalId: "FB_POST_1" });
    expect(calls[0]).toContain("/123/feed");
    const env2 = await makeEnv({
      fetch: (async () => json({ error: { message: "bad", code: 190 } }, 400)) as unknown as typeof fetch,
      config: { ADA_DRY_RUN_SOCIAL: false, META_PAGE_ID: "123", META_PAGE_ACCESS_TOKEN: "tok" },
    });
    process.env.ADA_SOCIAL_AUTOAPPROVE = "1";
    const q = enqueuePost(env2.deps, {
      channel: "facebook",
      subjectKind: "story",
      subjectId: env2.socialStories[0] as string,
      autoApprove: true,
    });
    await publishDue(env2.deps);
    process.env.ADA_SOCIAL_AUTOAPPROVE = "";
    expect(getPost(env2.deps, q.id)).toMatchObject({ state: "failed" });
    expect(getPost(env2.deps, q.id)?.error).toContain("190");
  }, 60_000);
});

describe("platform adapters (HTTP mocked)", () => {
  const payload = {
    postId: "p",
    channel: "instagram" as const,
    format: "portrait",
    caption: "Merhaba #ada",
    mediaUrls: ["https://api.example/og/story/a.jpg"],
    linkUrl: null,
    aiGenerated: false,
  };
  it("Instagram: container -> status -> media_publish with Bearer auth, JPEG url, token never in URL", async () => {
    const seen: { url: string; body?: unknown; auth?: string }[] = [];
    const env = await makeEnv({
      config: { META_PAGE_ACCESS_TOKEN: "TOKEN", META_IG_USER_ID: "IG1" },
      fetch: (async (url: string, init?: RequestInit) => {
        seen.push({
          url,
          body: init?.body ? JSON.parse(String(init.body)) : undefined,
          auth: (init?.headers as Record<string, string>)?.authorization,
        });
        if (url.includes("content_publishing_limit")) return json({ data: [{ quota_usage: 3 }] });
        if (url.includes("status_code")) return json({ status_code: "FINISHED" });
        if (url.endsWith("/media_publish")) return json({ id: "MEDIA9" });
        return json({ id: "CONT1" });
      }) as unknown as typeof fetch,
    });
    const r = await instagramAdapter.publish(env.deps, payload);
    expect(r).toEqual({ ok: true, externalId: "MEDIA9" });
    expect(seen.every((s) => s.auth === "Bearer TOKEN" && !s.url.includes("TOKEN"))).toBe(true);
    expect(seen.find((s) => s.url.endsWith("/IG1/media"))?.body).toMatchObject({
      image_url: payload.mediaUrls[0],
      caption: "Merhaba #ada",
    });
    expect(seen.at(-1)?.url).toContain("/IG1/media_publish");
    // story container uses media_type STORIES and no caption
    seen.length = 0;
    await instagramAdapter.publish(env.deps, { ...payload, format: "story" });
    expect(seen.find((s) => s.url.endsWith("/IG1/media"))?.body).toMatchObject({ media_type: "STORIES" });
  });
  it("Instagram: carousel builds children then the parent; rate limit leaves the post retryable", async () => {
    const bodies: Record<string, unknown>[] = [];
    let id = 0;
    const env = await makeEnv({
      config: { META_PAGE_ACCESS_TOKEN: "T", META_IG_USER_ID: "IG1" },
      fetch: (async (url: string, init?: RequestInit) => {
        if (url.includes("content_publishing_limit")) return json({ data: [{ quota_usage: 1 }] });
        if (url.includes("status_code")) return json({ status_code: "FINISHED" });
        if (url.endsWith("/media_publish")) return json({ id: "PUB" });
        bodies.push(JSON.parse(String(init?.body)));
        return json({ id: `C${++id}` });
      }) as unknown as typeof fetch,
    });
    const r = await instagramAdapter.publish(env.deps, {
      ...payload,
      format: "carousel",
      mediaUrls: ["https://a/1.jpg", "https://a/2.jpg", "https://a/3.jpg"],
    });
    expect(r.ok).toBe(true);
    expect(bodies.slice(0, 3).every((b) => b.is_carousel_item === true)).toBe(true);
    expect(bodies[3]).toMatchObject({ media_type: "CAROUSEL", children: "C1,C2,C3" });
    const full = await makeEnv({
      config: { META_PAGE_ACCESS_TOKEN: "T", META_IG_USER_ID: "IG1" },
      fetch: (async () => json({ data: [{ quota_usage: 50 }] })) as unknown as typeof fetch,
    });
    expect(await instagramAdapter.publish(full.deps, payload)).toMatchObject({ ok: false, retryable: true });
  });
  it("Facebook: link post vs photo post", async () => {
    const urls: string[] = [];
    const bodies: Record<string, unknown>[] = [];
    const env = await makeEnv({
      config: { META_PAGE_ID: "PG", META_PAGE_ACCESS_TOKEN: "T" },
      fetch: (async (u: string, init?: RequestInit) => {
        urls.push(u);
        bodies.push(JSON.parse(String(init?.body)));
        return json({ id: "1_2" });
      }) as unknown as typeof fetch,
    });
    await facebookAdapter.publish(env.deps, {
      ...payload,
      channel: "facebook",
      format: "link",
      linkUrl: "https://x/l/abc",
      mediaUrls: [],
    });
    await facebookAdapter.publish(env.deps, {
      ...payload,
      channel: "facebook",
      format: "portrait",
      mediaUrls: ["https://a/1.png"],
    });
    expect(urls[0]).toContain("/PG/feed");
    expect(bodies[0]).toMatchObject({ link: "https://x/l/abc" });
    expect(urls[1]).toContain("/PG/photos");
    expect(bodies[1]).toMatchObject({ url: "https://a/1.png" });
  });
  it("WhatsApp: sends only to opted-in numbers and never to opted-out ones", async () => {
    const sent: string[] = [];
    const env = await makeEnv({
      config: { WHATSAPP_PHONE_NUMBER_ID: "PN", WHATSAPP_ACCESS_TOKEN: "T" },
      fetch: (async (_u: string, init?: RequestInit) => {
        sent.push(JSON.parse(String(init?.body)).to);
        return json({ messages: [{ id: "wamid.1" }] });
      }) as unknown as typeof fetch,
    });
    optIn(env.deps, "+90 533 000 00 01");
    optIn(env.deps, "+357 99 000002");
    handleInbound(env.deps, "357 99 000002", "STOP");
    const r = await whatsappAdapter.publish(env.deps, {
      ...payload,
      channel: "whatsapp",
      format: "digest",
      mediaUrls: [],
    });
    expect(r.ok).toBe(true);
    expect(sent).toEqual(["905330000001"]);
    expect(activeSubscribers(env.deps)).toEqual(["905330000001"]);
  });
});

describe("whatsapp STOP and signature", () => {
  it("STOP/DUR opt out immediately, BAŞLA opts in, other text is ignored", async () => {
    const { deps } = await makeEnv();
    expect(handleInbound(deps, "905000000001", "başla").action).toBe("started");
    expect(activeSubscribers(deps)).toContain("905000000001");
    expect(handleInbound(deps, "905000000001", " Dur. ").action).toBe("stopped");
    expect(activeSubscribers(deps)).not.toContain("905000000001");
    expect(handleInbound(deps, "905000000001", "merhaba").action).toBe("ignored");
  });
  it("verifies X-Hub-Signature-256", () => {
    const body = '{"a":1}';
    const sig = `sha256=${createHmac("sha256", "secret").update(body).digest("hex")}`;
    expect(verifySignature(body, sig, "secret")).toBe(true);
    expect(verifySignature(body, sig, "other")).toBe(false);
    expect(verifySignature(body, undefined, "secret")).toBe(false);
  });
});

describe("autopilot jobs", () => {
  it("schedules Europe/Nicosia jobs and enqueues services, midday, breaking and recap without duplicates", async () => {
    const env = await makeEnv();
    const jobs = buildJobs(() => env.deps);
    const times = Object.fromEntries(jobs.filter((j) => j.dailyAt).map((j) => [j.name, j.dailyAt]));
    expect(times["social.services"]).toEqual(["07:00"]);
    expect(times["social.digest.morning"]).toContain("07:30");
    expect(times["social.digest.evening"]).toContain("18:30");
    expect(jobs.every((j) => !j.dailyAt || j.timeZone === "Europe/Nicosia")).toBe(true);
    env.deps.db.sqlite.exec(
      `INSERT OR REPLACE INTO service_snapshots (kind,key,data,source,fetched_at,valid_until,failures,stale) VALUES ('fx','all','{"rates":[{"code":"USD","mid":43.1,"changePct":0.1}]}','t','2026-11-26T04:00:00Z','2026-11-27T00:00:00Z',0,0)`,
    );
    expect(enqueueServicesDaily(env.deps)).toBe(3);
    expect(enqueueServicesDaily(env.deps)).toBe(0);
    env.deps.db.sqlite
      .prepare("UPDATE stories SET last_published_at = ? WHERE short_id = ?")
      .run(new Date(env.deps.clock.now() - 3_600_000).toISOString(), env.socialStories[0]);
    expect(enqueueMidday(env.deps)).toBeGreaterThan(0);
    expect(enqueueBreakingFor(env.deps, env.plainStories[0] as string)).toBe(3); // queued, but blocked by the gate
    const blocked = env.deps.db.sqlite
      .prepare("SELECT count(*) AS n FROM social_posts WHERE state='blocked'")
      .get() as { n: number };
    expect(blocked.n).toBeGreaterThanOrEqual(3);
    expect(enqueueWeeklyRecap(env.deps)).toBe(0); // 2026-11-26 is a Thursday
  }, 30_000);
});
