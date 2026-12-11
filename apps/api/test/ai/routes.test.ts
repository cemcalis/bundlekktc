import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, buildApp } from "../../src/app";
import { createTestDb, seedDemo } from "../../src/db/testing";

describe("ai routes", () => {
  let app: App;
  beforeAll(async () => {
    const db = await createTestDb();
    seedDemo(db);
    app = await buildApp({ db, config: { NODE_ENV: "test" } });
    await app.ready();
  });
  afterAll(async () => {
    await app.close();
  });
  const ask = (body: Record<string, unknown>) =>
    app.inject({ method: "POST", url: "/v1/ask", payload: body });

  it("POST /v1/ask answers with citations (extractive)", async () => {
    const res = await ask({ question: "Girne sahil yolu çalışması ne durumda?", consent: true });
    expect(res.statusCode).toBe(200);
    const j = res.json();
    expect(j.state).toBe("answered");
    expect(j.citations.length).toBeGreaterThan(0);
    expect(res.headers["cache-control"]).toContain("no-store");
  });
  it("POST /v1/ask without consent is 403 consent_required", async () => {
    const res = await ask({ question: "Girne sahil yolu çalışması ne durumda?", consent: false });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe("consent_required");
  });
  it("POST /v1/ask refuses election questions", async () => {
    const j = (await ask({ question: "Seçimi kim kazanacak?", consent: true })).json();
    expect(j).toMatchObject({ state: "refused", refusal: "election" });
  });
  it("POST /v1/ask validates the body", async () => {
    expect((await ask({ question: "x", consent: true })).statusCode).toBe(422);
  });
  it("GET /v1/digest/today returns a digest", async () => {
    const res = await app.inject({ method: "GET", url: "/v1/digest/today" });
    expect(res.statusCode).toBe(200);
    const j = res.json();
    expect(j.script).toBeTruthy();
    expect(Array.isArray(j.items)).toBe(true);
    expect(j.whatsappText).toBeTruthy();
  });
  it("GET /v1/digest/:date/:edition builds a past digest and 404s on empty windows", async () => {
    const ok = await app.inject({ method: "GET", url: "/v1/digest/2026-11-26/evening" });
    expect([200, 404]).toContain(ok.statusCode);
    const none = await app.inject({ method: "GET", url: "/v1/digest/2030-01-01/morning" });
    expect(none.statusCode).toBe(404);
  });
  it("POST /v1/reports accepts a report and strips PII from the note", async () => {
    const short = (
      app.ada.sqlite.prepare("SELECT short_id FROM stories LIMIT 1").get() as { short_id: string }
    ).short_id;
    const res = await app.inject({
      method: "POST",
      url: "/v1/reports",
      payload: {
        targetKind: "ai_text",
        targetShortId: short,
        aiKind: "summary",
        reason: "wrong_fact",
        note: "yaz bana a@b.com",
      },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().id).toBeTruthy();
    const note = (
      app.ada.sqlite.prepare("SELECT note FROM reports ORDER BY created_at DESC LIMIT 1").get() as {
        note: string;
      }
    ).note;
    expect(note).not.toContain("a@b.com");
  });
  it("POST /v1/reports rejects unknown target kinds", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/v1/reports",
      payload: { targetKind: "nope", reason: "other" },
    });
    expect(res.statusCode).toBe(422);
  });
});
