import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ API_URL: "http://x.test", PLATFORM: "ios", APP_VERSION: "1" }));
vi.mock("../src/data/token-store", () => ({ tokenStore: { get: async () => "old" } }));

describe("401 recovery", () => {
  it("re-registers once and retries with the new token", async () => {
    const calls: string[] = [];
    globalThis.fetch = vi.fn(async (_u: unknown, init?: RequestInit) => {
      const a = (init?.headers as Record<string, string>)?.authorization ?? "none";
      calls.push(a);
      return new Response("{}", { status: a === "Bearer fresh" ? 200 : 401 });
    }) as never;
    const { api, setUnauthorizedHandler } = await import("../src/data/api");
    setUnauthorizedHandler(async () => "fresh");
    await api.devices.follows().catch(() => {});
    expect(calls).toEqual(["Bearer old", "Bearer fresh"]);
  });
});
