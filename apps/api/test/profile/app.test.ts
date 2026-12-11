import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app";
import { createTestDb } from "../../src/db/testing";

let app: Awaited<ReturnType<typeof buildApp>>;
beforeAll(async () => {
  const db = await createTestDb();
  app = await buildApp({ config: { NODE_ENV: "test" }, db });
  await app.ready();
});
afterAll(() => app.close());

describe("full app wiring", () => {
  it("mounts profile + analytics under the real app and rate-limits device creation", async () => {
    const codes: number[] = [];
    for (let i = 0; i < 12; i++) {
      const r = await app.inject({ method: "POST", url: "/v1/devices", payload: { platform: "android" } });
      codes.push(r.statusCode);
    }
    expect(codes.slice(0, 10).every((c) => c === 201)).toBe(true);
    expect(codes.slice(10)).toEqual([429, 429]);
    const ev = await app.inject({
      method: "POST",
      url: "/v1/events",
      payload: {
        analyticsId: "analytics-id-0123456789",
        sessionId: "session-12345",
        platform: "web",
        events: [{ name: "app_open", at: new Date().toISOString(), props: {} }],
      },
    });
    expect(ev.json()).toEqual({ accepted: 1 });
    const bad = await app.inject({ method: "GET", url: "/v1/devices/me" });
    expect(bad.statusCode).toBe(401);
    expect(bad.json().error.code).toBe("unauthorized");
  });
});
