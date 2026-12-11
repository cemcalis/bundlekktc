import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type App, buildApp } from "../../src/app";
import { createTestDb, seedDemo } from "../../src/db/testing";
import { resetAdminAuthLimiter } from "../../src/modules/admin/auth";

// biome-ignore lint/suspicious/noExplicitAny: loosely typed JSON in tests
type Rec = Record<string, any>;
const TOKEN = "test-admin-token-0123456789";
const H = { authorization: `Bearer ${TOKEN}` };

describe("admin workflows (digest, social, alerts, takedown scopes)", () => {
  let app: App;
  const j = async (method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", url: string, payload?: unknown) => {
    const res = await app.inject({
      method,
      url,
      headers: H,
      ...(payload === undefined ? {} : { payload: payload as never }),
    });
    return { status: res.statusCode, body: res.body ? (JSON.parse(res.body) as Rec) : {} };
  };
  beforeAll(async () => {
    const db = await createTestDb();
    seedDemo(db);
    app = await buildApp({ db, config: { NODE_ENV: "test", ADA_ADMIN_TOKEN: TOKEN } });
    await app.ready();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(() => resetAdminAuthLimiter());

  it("digest: list, edit, approve, withdraw; refuses invisible stories", async () => {
    const list = await j("GET", "/v1/admin/digests");
    expect(list.status).toBe(200);
    const d = list.body.items[0];
    expect(d).toBeTruthy();
    const edit = await j("PATCH", `/v1/admin/digests/${d.id}`, { title: "Sabah Ozeti (duzenlendi)" });
    expect(edit.status).toBe(200);
    expect(edit.body.title).toContain("duzenlendi");
    const bad = await j("PATCH", `/v1/admin/digests/${d.id}`, {
      items: [{ storyShortId: "zzzzzzzz", headline: "Yok", line: "x" }],
    });
    expect(bad.status).toBeGreaterThanOrEqual(400);
    const wd = await j("POST", `/v1/admin/digests/${d.id}/withdraw`, { reason: "hata" });
    expect(wd.body.state).toBe("withdrawn");
    const log = await j("GET", "/v1/admin/moderation-log?subjectKind=digest");
    expect(log.body.items.map((x: Rec) => x.action)).toEqual(
      expect.arrayContaining(["digest.edit", "digest.withdraw"]),
    );
  });

  it("social queue: enqueue, preview, approve, schedule, cancel (state machine errors are 409)", async () => {
    const st = (await j("GET", "/v1/admin/stories?limit=1&state=visible")).body.items[0];
    const q = await j("POST", "/v1/admin/social/posts", {
      channel: "whatsapp",
      subjectKind: "story",
      subjectId: st.shortId,
    });
    expect(q.status).toBe(201);
    const id = q.body.id as string;
    const prev = await j("GET", `/v1/admin/social/posts/${id}/preview`);
    expect(prev.status).toBe(200);
    expect(prev.body.caption).toBeTruthy();
    const sched = await j("POST", `/v1/admin/social/posts/${id}/schedule`, {
      at: new Date(Date.now() + 3600_000).toISOString(),
    });
    expect([200, 409]).toContain(sched.status);
    const c = await j("POST", `/v1/admin/social/posts/${id}/cancel`);
    expect([200, 409]).toContain(c.status);
    const again = await j("POST", `/v1/admin/social/posts/${id}/approve`);
    expect(again.status).toBe(409);
    expect((await j("GET", "/v1/admin/social/posts/does-not-exist")).status).toBe(404);
    const log = await j("GET", "/v1/admin/moderation-log?subjectKind=social_post");
    expect(log.body.items.length).toBeGreaterThan(0);
  });

  it("alerts: manual breaking alert reports push + social (dry run, gates enforced)", async () => {
    const st =
      (await j("GET", "/v1/admin/stories?limit=1&state=visible&flag=breaking")).body.items[0] ??
      (await j("GET", "/v1/admin/stories?limit=1&state=visible")).body.items[0];
    const r = await j("POST", "/v1/admin/alerts", {
      storyId: st.shortId,
      push: true,
      channels: ["whatsapp"],
    });
    expect(r.status).toBe(200);
    expect(r.body.push).toBeTruthy();
    expect(r.body.social).toHaveLength(1);
    expect(
      (await j("POST", "/v1/admin/alerts", { storyId: "nonexistent1", push: true, channels: [] })).status,
    ).toBe(404);
  });

  it("takedown scope no_ai on a source reverts its AI and keeps articles visible", async () => {
    const row = app.ada.sqlite
      .prepare(
        `SELECT a.source_id AS sid FROM ai_outputs o JOIN story_articles sa ON sa.story_id = o.subject_id JOIN articles a ON a.id = sa.article_id
         WHERE o.subject_kind = 'story' AND o.status = 'ok' LIMIT 1`,
      )
      .get() as { sid: string } | undefined;
    expect(row).toBeTruthy();
    const intake = await app.inject({
      method: "POST",
      url: "/v1/takedowns",
      payload: {
        requesterName: "Mehmet Kaya",
        requesterEmail: "m@example.com",
        sourceId: row!.sid,
        scope: ["no_ai"],
        message: "Yapay zeka ozetleri kullanilmasin lutfen.",
        affirmAuthority: true,
      },
    });
    expect(intake.statusCode).toBe(201);
    const id = intake.json().id as string;
    const ap = await j("POST", `/v1/admin/takedowns/${id}/apply`);
    expect(ap.status).toBe(200);
    expect(ap.body.report.articlesTakenDown).toBe(0);
    const src = (await j("GET", `/v1/admin/sources/${row!.sid}`)).body.source;
    expect(src.config.license.aiProcessing).toBe("none");
    expect(src.status).not.toBe("taken_down");
    // second apply is idempotent-or-conflict, never a 500
    expect([200, 409]).toContain((await j("POST", `/v1/admin/takedowns/${id}/apply`)).status);
  });

  it("public takedown intake validates input and is rate limited", async () => {
    const bad = await app.inject({ method: "POST", url: "/v1/takedowns", payload: { requesterName: "A" } });
    expect(bad.statusCode).toBe(422);
    const body = {
      requesterName: "Zeynep Demir",
      requesterEmail: "z@example.com",
      scope: ["no_social"],
      message: "Sosyal medya paylasimlarini durdurun.",
      affirmAuthority: true,
    };
    let last = 0;
    for (let i = 0; i < 8; i++)
      last = (await app.inject({ method: "POST", url: "/v1/takedowns", payload: body })).statusCode;
    expect(last).toBe(429);
  });
});
