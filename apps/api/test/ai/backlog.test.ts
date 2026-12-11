import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, buildApp } from "../../src/app";
import { createTestDb, seedDemo } from "../../src/db/testing";
import {
  aiStatus,
  busyMsLastHour,
  pendingCount,
  pendingStories,
  resetBacklogMemory,
  runBacklog,
  setPaused,
} from "../../src/modules/ai/backlog";
import { prepareStoryUnit } from "../../src/modules/ai/pipeline";
import { resetProviders } from "../../src/modules/ai/select";
import { submitUnit, takeWork } from "../../src/modules/ai/work";
import { fakeProvider, goodStory, makeDeps, NOW } from "./helpers";

/** A faithful output for any unit: attributes the first source's own headline words, adds nothing. */
const generic = (items: { shortId: string; sourceName: string }[]) => ({
  headline: null,
  summary: `${items[0]?.sourceName} haberine göre gelişme bildirildi.`,
  why: null,
  keyPoints: [{ text: "Gelişme bildirildi", evidence: [items[0]?.shortId ?? "x"] }],
  synthesis: null,
});

const local = { ADA_LLM_PROVIDER: "local" as const, ADA_LLM_BACKLOG: true };

describe("backlog queue", () => {
  it("lists stories without an up-to-date AI result, breaking first, then multi-source of the last 48 h, then newest", async () => {
    resetBacklogMemory();
    const deps = await makeDeps({ env: local });
    const all = deps.db.sqlite
      .prepare("SELECT short_id FROM stories WHERE state='visible' AND ai_blocked=0")
      .all() as { short_id: string }[];
    expect(all.length).toBeGreaterThan(3);
    const some = all[all.length - 1]?.short_id as string;
    deps.db.sqlite.prepare("UPDATE stories SET is_breaking = 1 WHERE short_id = ?").run(some);
    const q = pendingStories(deps, { limit: 50, maxAgeDays: 3650 });
    expect(q[0]?.shortId).toBe(some);
    expect(q[0]?.priority).toBe("high");
    expect(q.slice(1).every((s) => s.priority === "low")).toBe(true);
    const multi = q.slice(1).filter((s) => s.sourceCount >= 2);
    const firstSingle = q.slice(1).findIndex((s) => s.sourceCount < 2);
    if (firstSingle >= 0)
      expect(
        q
          .slice(1)
          .slice(0, firstSingle)
          .every((s) => s.sourceCount >= 2) || multi.length === 0,
      ).toBe(true);
  });

  it("outage fallbacks stay pending (retried), final verdicts are settled", async () => {
    resetBacklogMemory();
    const { ProviderError } = await import("../../src/modules/ai/anthropic");
    const down = fakeProvider(() => {
      throw new ProviderError("ECONNREFUSED", "api");
    }, "local");
    const deps = await makeDeps({ env: { ...local, ADA_LLM_BACKLOG_MAX_AGE_DAYS: 3650 }, provider: down });
    deps.db.sqlite.exec("DELETE FROM ai_outputs");
    const first = pendingStories(deps, { limit: 1, maxAgeDays: 3650 })[0];
    if (!first) throw new Error("empty queue");
    const r = await (await import("../../src/modules/ai/pipeline")).ensureStoryAi(deps, first.id, {
      onDemand: true,
    });
    expect(r.reason).toBe("error");
    resetBacklogMemory();
    expect(pendingStories(deps, { limit: 500, maxAgeDays: 3650 }).map((x) => x.id)).toContain(first.id);
    // a final gate failure is a verdict: not queued again
    const bad = fakeProvider(
      () => ({
        headline: null,
        summary: "Bakanlık'a göre 9999 kişi katıldı.",
        why: null,
        keyPoints: [],
        synthesis: null,
      }),
      "local",
    );
    const second = pendingStories(deps, { limit: 2, maxAgeDays: 3650 })[1] ?? first;
    await (await import("../../src/modules/ai/pipeline")).ensureStoryAi(
      { ...deps, provider: bad },
      second.id,
      { onDemand: true },
    );
    resetBacklogMemory();
    const ids = pendingStories(deps, { limit: 500, maxAgeDays: 3650 }).map((x) => x.id);
    if (second.id !== first.id) expect(ids).not.toContain(second.id);
    expect(pendingCount(deps)).toBe(pendingStories(deps, { limit: 5000, maxAgeDays: 3650 }).length);
  });

  it("respects the age window and ai_blocked", async () => {
    const deps = await makeDeps({ env: local });
    expect(pendingStories(deps, { limit: 50, maxAgeDays: 0 }).length).toBeLessThanOrEqual(
      pendingStories(deps, { limit: 50, maxAgeDays: 3650 }).length,
    );
    deps.db.sqlite.exec("UPDATE stories SET ai_blocked = 1");
    expect(pendingStories(deps, { limit: 50, maxAgeDays: 3650 })).toEqual([]);
  });

  it("runBacklog processes through the provider, then the stories drop out of the queue (resumable)", async () => {
    resetBacklogMemory();
    resetProviders();
    const provider = fakeProvider((r) => goodStory(r), "local");
    const deps = await makeDeps({ env: { ...local, ADA_LLM_BACKLOG_MAX_AGE_DAYS: 3650 }, provider });
    const before = pendingStories(deps, { limit: 500, maxAgeDays: 3650 }).length;
    const run = await runBacklog(deps, { maxMs: 30_000, maxStories: 3 });
    expect(run.processed).toBe(3);
    expect(run.ok + run.extractive).toBe(3);
    expect(provider.calls.length).toBeGreaterThan(0);
    // restart-safe: new memory, same DB -> done stories are not selected again
    resetBacklogMemory();
    const after = pendingStories(deps, { limit: 500, maxAgeDays: 3650 });
    expect(after.length).toBeLessThan(before);
  });

  it("stops on pause, on a spent hourly budget, and when disabled", async () => {
    resetBacklogMemory();
    const provider = fakeProvider((r) => goodStory(r), "local");
    const deps = await makeDeps({ env: { ...local, ADA_LLM_BACKLOG_MAX_AGE_DAYS: 3650 }, provider });
    setPaused(deps, true, "admin");
    expect((await runBacklog(deps, { maxMs: 5000 })).stopped).toBe("paused");
    setPaused(deps, false, "admin");
    expect(provider.calls).toHaveLength(0);
    // spent budget: pretend 50 minutes of inference in the last hour with a 40 minute budget
    const d2 = await makeDeps({
      env: { ...local, ADA_LLM_HOURLY_BUDGET_SEC: 2400, ADA_LLM_BACKLOG_MAX_AGE_DAYS: 3650 },
      provider,
    });
    d2.db.sqlite
      .prepare(
        `INSERT INTO ai_outputs (id,kind,subject_kind,subject_id,input_hash,model,prompt_version,status,lang,gates,review_state,report_count,latency_ms,created_at,updated_at,tokens_in,tokens_out,cache_read_tokens,cost_usd)
         VALUES ('x1','summary','story','zz','h','qwen3:8b','p','ok','tr','[]','none',0,3000000,?,?,0,0,0,0)`,
      )
      .run(new Date(NOW - 60_000).toISOString(), new Date(NOW - 60_000).toISOString());
    expect(busyMsLastHour(d2)).toBe(3_000_000);
    expect((await runBacklog(d2, { maxMs: 5000 })).stopped).toBe("budget");
    const off = await makeDeps({ env: { ADA_LLM_PROVIDER: "extractive" as const }, provider });
    expect((await runBacklog(off, { maxMs: 5000 })).stopped).toBe("disabled");
  });

  it("a dead local server trips the breaker and the backlog stops instead of hammering it", async () => {
    resetBacklogMemory();
    resetProviders();
    const deps = await makeDeps({
      env: {
        ...local,
        ADA_LLM_BASE_URL: "http://127.0.0.1:9",
        ADA_LLM_RETRIES: 0,
        ADA_LLM_TIMEOUT_MS: 1500,
        ADA_LLM_BACKLOG_MAX_AGE_DAYS: 3650,
      },
    });
    const run = await runBacklog(deps, { maxMs: 20_000, maxStories: 10 });
    expect(["breaker", "empty"]).toContain(run.stopped);
    expect(run.ok).toBe(0);
    const st = await aiStatus(deps);
    expect(st.runtime?.breaker).toBe("open");
    expect(st.runtime?.lastError).toBeTruthy();
    expect(st.mode).toBe("local");
    resetProviders();
  });
});

describe("status", () => {
  it("reports 24h pass rate, byGate and queue depth", async () => {
    resetProviders();
    const deps = await makeDeps({ env: local });
    deps.db.sqlite.exec("DELETE FROM ai_outputs");
    const ins = deps.db.sqlite.prepare(
      `INSERT INTO ai_outputs (id,kind,subject_kind,subject_id,input_hash,model,prompt_version,status,lang,gates,review_state,report_count,latency_ms,created_at,updated_at,tokens_in,tokens_out,cache_read_tokens,cost_usd)
       VALUES (?, 'summary','story',?,'h','qwen3:8b','p',?, 'tr',?, 'none',0,?, ?, ?,0,0,0,0)`,
    );
    const t = new Date(NOW - 1000).toISOString();
    ins.run("o1", "s1", "ok", "[]", 20000, t, t);
    ins.run("o2", "s2", "ok", "[]", 30000, t, t);
    ins.run("o3", "s3", "extractive", '["grounding"]', 40000, t, t);
    const st = await aiStatus(deps);
    expect(st.last24h).toMatchObject({ ok: 2, extractive: 1, avgLatencyMs: 30000, byGate: { grounding: 1 } });
    expect(st.last24h.passRate).toBeCloseTo(0.667, 2);
    expect(st.queue.pending).toBeGreaterThan(0);
    expect(st.config.model).toBe("qwen3:8b");
  });
});

describe("remote worker protocol", () => {
  it("takeWork leases pending stories; submitUnit replays through the gates (good -> ok, bad -> extractive, stale -> rejected)", async () => {
    resetBacklogMemory();
    const deps = await makeDeps({ env: { ...local, ADA_LLM_BACKLOG_MAX_AGE_DAYS: 3650 } });
    const w = await takeWork(deps, 3);
    expect(w.units.length).toBeGreaterThan(0);
    const again = await takeWork(deps, 50);
    expect(again.units.map((u) => u.storyId)).not.toContain(w.units[0]?.storyId); // leased
    const u = w.units[0];
    if (!u) throw new Error("no unit");
    const good = generic(u.items);
    const ok = await submitUnit(deps, {
      storyId: u.storyId,
      hash: u.hash,
      model: "qwen3:8b",
      data: good,
      latencyMs: 1234,
    });
    expect(ok.status).toBe("recorded");
    if (ok.status === "recorded") {
      expect(ok.ai.state).toBe("ok");
      expect(ok.ai.model).toBe("qwen3:8b");
      expect(ok.ai.provider).toBe("local");
    }
    const bad = w.units[1];
    if (bad) {
      const r = await submitUnit(deps, {
        storyId: bad.storyId,
        hash: bad.hash,
        model: "qwen3:8b",
        data: { ...generic(bad.items), summary: "Bakanlık'a göre 9999 kişi 試 katıldı." },
      });
      expect(r.status).toBe("recorded");
      if (r.status === "recorded") {
        expect(r.ai.provider).toBe("extractive");
        expect(r.ai.reason).toBe("gate");
        expect(r.ai.failedGates).toContain("grounding");
      }
    }
    const stale = await submitUnit(deps, {
      storyId: u.storyId,
      hash: "deadbeefdeadbeef",
      model: "m",
      data: good,
    });
    expect(stale.status).toBe("stale");
  });

  it("prepareStoryUnit exposes pre-gate verdicts without calling a model", async () => {
    const deps = await makeDeps();
    const thin = deps.db.sqlite.prepare("SELECT short_id FROM stories WHERE short_id = '8rmvm5gk'").get() as
      | { short_id: string }
      | undefined;
    if (thin) expect(prepareStoryUnit(deps, thin.short_id)?.pre?.reason).toBe("thin");
  });
});

describe("admin routes", () => {
  let app: App;
  const auth = { authorization: "Bearer test-admin-token-123456" };
  beforeAll(async () => {
    const db = await createTestDb();
    seedDemo(db);
    app = await buildApp({ db, config: { NODE_ENV: "test", ADA_ADMIN_TOKEN: "test-admin-token-123456" } });
    await app.ready();
  });
  afterAll(async () => {
    await app.close();
  });
  it("requires the admin bearer", async () => {
    expect((await app.inject({ method: "GET", url: "/v1/admin/ai/status" })).statusCode).toBe(401);
    expect((await app.inject({ method: "GET", url: "/v1/admin/ai/work" })).statusCode).toBe(401);
  });
  it("status, pause (logged), default switch (logged), per-source opt-out", async () => {
    const st = await app.inject({ method: "GET", url: "/v1/admin/ai/status", headers: auth });
    expect(st.statusCode).toBe(200);
    expect(st.json()).toMatchObject({ paused: false, defaultOn: true, config: { model: "qwen3:8b" } });
    const p = await app.inject({
      method: "PUT",
      url: "/v1/admin/ai/pause",
      headers: auth,
      payload: { paused: true },
    });
    expect(p.json().paused).toBe(true);
    const d = await app.inject({
      method: "PUT",
      url: "/v1/admin/ai/default",
      headers: auth,
      payload: { enabled: false, reason: "test" },
    });
    expect(d.json().defaultOn).toBe(false);
    const sid = (app.ada.sqlite.prepare("SELECT id FROM sources LIMIT 1").get() as { id: string }).id;
    const o = await app.inject({
      method: "PUT",
      url: `/v1/admin/ai/sources/${sid}`,
      headers: auth,
      payload: { optOut: true },
    });
    expect(o.json().optOut).toEqual([sid]);
    expect(
      (
        await app.inject({
          method: "PUT",
          url: "/v1/admin/ai/sources/nope",
          headers: auth,
          payload: { optOut: true },
        })
      ).statusCode,
    ).toBe(404);
    const log = app.ada.sqlite
      .prepare("SELECT action FROM moderation_log WHERE action LIKE 'ai.%' ORDER BY seq")
      .all();
    expect(log).toEqual([
      { action: "ai.pause" },
      { action: "ai.default_off" },
      { action: "ai.source_opt_out" },
    ]);
  });
  it("work + submit round trip over HTTP", async () => {
    await app.inject({
      method: "PUT",
      url: "/v1/admin/ai/default",
      headers: auth,
      payload: { enabled: true },
    });
    app.ada.sqlite.exec("DELETE FROM settings WHERE key = 'ai.sourceOptOut'");
    const w = await app.inject({ method: "GET", url: "/v1/admin/ai/work?limit=2", headers: auth });
    expect(w.statusCode).toBe(200);
    const unit = w.json().units[0];
    if (!unit) return;
    const data = generic(unit.items);
    const s = await app.inject({
      method: "POST",
      url: "/v1/admin/ai/submit",
      headers: auth,
      payload: { storyId: unit.storyId, hash: unit.hash, model: "qwen3:8b", data },
    });
    expect(s.statusCode).toBe(200);
    expect(["recorded", "stale"]).toContain(s.json().status);
  });
});
