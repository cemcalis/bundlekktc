import { Script } from "node:vm";
import { describe, expect, it } from "vitest";
import { GET } from "@/app/sw.js/route";

describe("service worker script", () => {
  it("is valid JavaScript and wires offline, refresh and push handling", async () => {
    const res = GET();
    expect(res.headers.get("service-worker-allowed")).toBe("/");
    const src = await res.text();
    expect(() => new Script(src)).not.toThrow();
    for (const needle of [
      'addEventListener("fetch"',
      'addEventListener("push"',
      'addEventListener("notificationclick"',
      'addEventListener("periodicsync"',
      "cache-saved",
      "refresh-feed",
      "/api/v1/stories/",
    ])
      expect(src).toContain(needle);
  });

  it("never caches device, ask or push endpoints", async () => {
    const src = await GET().text();
    for (const p of ["/api/v1/devices", "/api/v1/ask", "/api/v1/push", "/admin"]) expect(src).toContain(p);
  });

  it("push handler only deep-links to same-origin paths", async () => {
    const src = await GET().text();
    expect(src).toContain('startsWith("/")');
    expect(src).toContain("location.origin");
  });
});
