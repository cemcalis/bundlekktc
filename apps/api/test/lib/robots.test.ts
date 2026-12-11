import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  derivePolicy,
  groupAllows,
  parseContentSignal,
  parseMetaRobots,
  parseRobots,
  parseXRobotsTag,
  RobotsClient,
  selectGroup,
} from "../../src/lib/robots";
import { fakeClock } from "../../src/lib/time";

const TXT = `# test
User-agent: *
Disallow: /private/
Allow: /private/ok
Disallow: /*.pdf$
Crawl-delay: 2
Content-Signal: ai-train=no, search=yes

User-agent: AdaBot
Disallow: /adablocked
Crawl-delay: 7

Sitemap: https://x.test/sitemap.xml
`;
describe("robots parsing", () => {
  const p = parseRobots(TXT);
  it("selects the specific group over *", () => {
    expect(selectGroup(p, "AdaBot/0.1 (+https://adahaber.example/bot)")?.crawlDelay).toBe(7);
    expect(selectGroup(p, "Other/1")?.crawlDelay).toBe(2);
    expect(p.sitemaps).toEqual(["https://x.test/sitemap.xml"]);
  });
  it("longest match wins, allow wins ties, wildcards and $", () => {
    const g = selectGroup(p, "Other/1");
    expect(groupAllows(g, "/private/secret")).toBe(false);
    expect(groupAllows(g, "/private/ok")).toBe(true);
    expect(groupAllows(g, "/doc.pdf")).toBe(false);
    expect(groupAllows(g, "/doc.pdf?x=1")).toBe(true);
    expect(groupAllows(g, "/news")).toBe(true);
    expect(groupAllows(selectGroup(p, "AdaBot/0.1"), "/adablocked/a")).toBe(false);
    expect(groupAllows(selectGroup(p, "AdaBot/0.1"), "/private/secret")).toBe(true);
  });
  it("empty Disallow allows all; Disallow: / blocks all", () => {
    expect(groupAllows(selectGroup(parseRobots("User-agent: *\nDisallow:"), "x"), "/a")).toBe(true);
    expect(groupAllows(selectGroup(parseRobots("User-agent: *\nDisallow: /"), "x"), "/a")).toBe(false);
  });
  it("supports stacked user-agent lines", () => {
    const q = parseRobots("User-agent: a\nUser-agent: adabot\nDisallow: /z");
    expect(groupAllows(selectGroup(q, "AdaBot/1"), "/z")).toBe(false);
  });
});
describe("directive parsing", () => {
  it("X-Robots-Tag global and UA-scoped", () => {
    const d = parseXRobotsTag(["noai, noimageai", "googlebot: noindex", "adabot: noarchive, max-snippet:50"]);
    expect(d).toMatchObject({ noai: true, noimageai: true, noindex: false, noarchive: true, maxSnippet: 50 });
    expect(parseXRobotsTag("max-snippet:-1").maxSnippet).toBe(-1);
    expect(parseXRobotsTag("none")).toMatchObject({ noindex: true, nofollow: true });
  });
  it("meta robots", () => {
    const d = parseMetaRobots(
      `<head><META NAME="robots" content="noarchive, nosnippet"><meta name="googlebot" content="noindex"></head>`,
    );
    expect(d).toMatchObject({ noarchive: true, nosnippet: true, noindex: false });
  });
  it("Content-Signal", () => {
    expect(parseContentSignal("ai-train=no, search=yes, ai-input=no")).toEqual({
      aiTrain: false,
      search: true,
      aiInput: false,
    });
    expect(parseContentSignal("garbage")).toEqual({});
  });
  it("derivePolicy merges header signals; noai forces aiTrain=false", () => {
    const base = { allowed: true, crawlDelay: null, signal: {}, robotsStatus: "ok" as const, sitemaps: [] };
    expect(derivePolicy(base, { headers: { "content-signal": "ai-train=yes, ai-input=no" } })).toMatchObject({
      aiTrain: true,
      aiInput: false,
      search: null,
    });
    expect(derivePolicy(base, { headers: { "x-robots-tag": "noai" }, html: "" })).toMatchObject({
      aiTrain: false,
      noai: true,
    });
    expect(derivePolicy(base, { html: '<meta name="robots" content="nosnippet">' }).maxSnippet).toBe(0);
  });
});
describe("RobotsClient", () => {
  let srv: Server;
  let origin: string;
  const hits = { n: 0 };
  let mode: "ok" | "404" | "500" = "ok";
  beforeAll(async () => {
    srv = createServer((req, res) => {
      if (req.url === "/robots.txt") {
        hits.n++;
        if (mode === "404") return void res.writeHead(404).end();
        if (mode === "500") return void res.writeHead(503).end();
        return void res.writeHead(200, { "content-type": "text/plain" }).end(TXT);
      }
      res.writeHead(404).end();
    });
    await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
    origin = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((r) => srv.close(() => r())));
  const fetchOptions = { isIpAllowed: () => true };
  it("caches per host with TTL and returns policy", async () => {
    mode = "ok";
    hits.n = 0;
    const clock = fakeClock(1000);
    const c = new RobotsClient({ ttlMs: 1000, clock, fetchOptions });
    const pol = await c.policy(`${origin}/adablocked/x`);
    expect(pol).toMatchObject({ allowed: false, crawlDelay: 7, robotsStatus: "ok" });
    expect(await c.isAllowed(`${origin}/news`)).toBe(true);
    expect(hits.n).toBe(1);
    clock.advance(1500);
    await c.isAllowed(`${origin}/news`);
    expect(hits.n).toBe(2);
  });
  it("404 allows all, 5xx disallows (RFC 9309)", async () => {
    mode = "404";
    expect(await new RobotsClient({ fetchOptions }).isAllowed(`${origin}/x`)).toBe(true);
    mode = "500";
    const pol = await new RobotsClient({ fetchOptions }).policy(`${origin}/x`);
    expect(pol).toMatchObject({ allowed: false, robotsStatus: "unreachable" });
  });
  it("treats blocked/unreachable hosts as disallowed", async () => {
    expect(await new RobotsClient().isAllowed(`${origin}/x`)).toBe(false); // loopback blocked by default
  });
});
