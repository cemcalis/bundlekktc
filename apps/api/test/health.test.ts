import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, buildApp } from "../src/app";
import { createTestDb } from "../src/db/testing";

describe("health module", () => {
  let app: App;
  beforeAll(async () => {
    // every module plugin is mounted by buildApp, so the schema must exist
    app = await buildApp({ db: await createTestDb(), config: { NODE_ENV: "test" } });
    await app.ready();
  });
  afterAll(async () => {
    await app.close();
  });

  it("GET /health returns ok", async () => {
    const res = await app.inject({ method: "GET", url: "/health" });
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe("ok");
  });

  it("lets the web origin embed API images (CORP cross-origin)", async () => {
    const res = await app.inject({ method: "GET", url: "/health" });
    expect(res.headers["cross-origin-resource-policy"]).toBe("cross-origin");
  });

  it("GET /ready checks the database", async () => {
    const res = await app.inject({ method: "GET", url: "/ready" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: "ready" });
  });

  it("serves OpenAPI JSON including /health", async () => {
    const res = await app.inject({ method: "GET", url: "/docs/json" });
    expect(res.statusCode).toBe(200);
    expect(Object.keys(res.json().paths)).toContain("/health");
  });

  it("unknown routes use the error envelope", async () => {
    const res = await app.inject({ method: "GET", url: "/nope" });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe("not_found");
  });
});
