import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ApiError, createApiClient } from "../src";

const fx = (n: string) => readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url), "utf8");

function mock(handler: (url: string, init: RequestInit) => Response) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    return handler(String(url), init);
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
}
const headersOf = (c?: { init: RequestInit }) => (c?.init.headers ?? {}) as Record<string, string>;
const json = (body: string, status = 200) =>
  new Response(body, { status, headers: { "content-type": "application/json" } });

describe("createApiClient", () => {
  it("builds URLs, drops undefined query values and validates the response", async () => {
    const m = mock(() => json(fx("story-listing")));
    const api = createApiClient({
      baseUrl: "https://api.example/",
      fetch: m.fetchImpl,
      getLocale: () => "tr",
    });
    const out = await api.category("gundem", { limit: 10, region: "kktc", district: undefined });
    expect(out.items[0]?.shortId).toBe("k3f9a2xq");
    const u = new URL(m.calls[0]?.url ?? "");
    expect(u.pathname).toBe("/v1/categories/gundem/stories");
    expect(u.searchParams.get("limit")).toBe("10");
    expect(u.searchParams.has("district")).toBe(false);
    expect(headersOf(m.calls[0])["accept-language"]).toBe("tr");
  });

  it("supports same-origin prefix (web /api rewrite)", async () => {
    const m = mock(() => json(fx("config")));
    const api = createApiClient({ baseUrl: "", prefix: "/api", fetch: m.fetchImpl });
    await api.config();
    expect(m.calls[0]?.url).toBe("/api/v1/config");
  });

  it("sends the device token only on authenticated calls and requires it when needed", async () => {
    const m = mock(() => json(fx("profile")));
    const anon = createApiClient({
      baseUrl: "https://api.example",
      fetch: m.fetchImpl,
      getDeviceToken: () => null,
    });
    await expect(anon.devices.me()).rejects.toMatchObject({ code: "no_device_token" });
    expect(m.calls).toHaveLength(0);
    const authed = createApiClient({
      baseUrl: "https://api.example",
      fetch: m.fetchImpl,
      getDeviceToken: async () => "tok",
    });
    await authed.devices.me();
    expect(headersOf(m.calls[0]).authorization).toBe("Bearer tok");
  });

  it("never attaches the device token to analytics events", async () => {
    const m = mock(() => json('{"accepted":1}'));
    const api = createApiClient({
      baseUrl: "https://api.example",
      fetch: m.fetchImpl,
      getDeviceToken: () => "tok",
    });
    await api.events(JSON.parse(fx("event-batch")));
    expect(headersOf(m.calls[0]).authorization).toBeUndefined();
  });

  it("maps error envelopes to ApiError", async () => {
    const m = mock(() => json(fx("error"), 404));
    const api = createApiClient({ baseUrl: "https://api.example", fetch: m.fetchImpl });
    const err = await api.story("k3f9a2xq").catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 404, code: "not_found", requestId: "7d0c1c1e" });
  });

  it("fails loudly on contract drift and on network errors", async () => {
    const drift = mock(() => json('{"items":"nope"}'));
    await expect(
      createApiClient({ baseUrl: "https://a.example", fetch: drift.fetchImpl }).sources(),
    ).rejects.toMatchObject({ code: "invalid_response" });
    const down = createApiClient({
      baseUrl: "https://a.example",
      fetch: (async () => {
        throw new Error("boom");
      }) as unknown as typeof fetch,
    });
    await expect(down.config()).rejects.toMatchObject({ code: "network_error", status: 0 });
  });

  it("handles 204 deletes", async () => {
    const m = mock(() => new Response(null, { status: 204 }));
    const api = createApiClient({
      baseUrl: "https://a.example",
      fetch: m.fetchImpl,
      getDeviceToken: () => "t",
    });
    await expect(api.devices.remove()).resolves.toBeUndefined();
    expect(m.calls[0]?.init.method).toBe("DELETE");
  });
});
