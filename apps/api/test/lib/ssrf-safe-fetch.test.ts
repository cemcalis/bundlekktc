import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { brotliCompressSync, gzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  HostLimiter,
  parseRetryAfter,
  type SafeFetchError,
  safeFetch,
  USER_AGENT,
} from "../../src/lib/ssrf-safe-fetch";
import { fakeClock } from "../../src/lib/time";

let srv: Server;
let base: string;
let port: number;
const hits: Record<string, number> = {};
let lastUa = "";
const allowLoop = { isIpAllowed: (ip: string) => ip === "127.0.0.1" };

beforeAll(async () => {
  srv = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    hits[url.pathname] = (hits[url.pathname] ?? 0) + 1;
    lastUa = String(req.headers["user-agent"]);
    switch (url.pathname) {
      case "/ok":
        res.setHeader("content-type", "text/plain; charset=utf-8").end("merhaba");
        break;
      case "/gzip":
        res
          .writeHead(200, { "content-type": "text/plain", "content-encoding": "gzip" })
          .end(gzipSync("gz-body"));
        break;
      case "/br":
        res
          .writeHead(200, { "content-type": "text/plain", "content-encoding": "br" })
          .end(brotliCompressSync("br-body"));
        break;
      case "/bomb":
        res
          .writeHead(200, { "content-type": "text/plain", "content-encoding": "gzip" })
          .end(gzipSync(Buffer.alloc(200_000, 97)));
        break;
      case "/big":
        res.writeHead(200, { "content-type": "text/plain" });
        res.write(Buffer.alloc(50_000, 1));
        res.end(Buffer.alloc(50_000, 1));
        break;
      case "/redir1":
        res.writeHead(302, { location: "/redir2" }).end();
        break;
      case "/redir2":
        res.writeHead(301, { location: "/ok" }).end();
        break;
      case "/loop":
        res.writeHead(302, { location: "/loop" }).end();
        break;
      case "/to-meta":
        res.writeHead(302, { location: "http://169.254.169.254/latest/meta-data" }).end();
        break;
      case "/to-file":
        res.writeHead(302, { location: "file:///etc/passwd" }).end();
        break;
      case "/etag":
        if (req.headers["if-none-match"] === '"v1"') res.writeHead(304, { etag: '"v1"' }).end();
        else
          res
            .writeHead(200, {
              etag: '"v1"',
              "last-modified": "Wed, 01 Jan 2025 00:00:00 GMT",
              "content-type": "text/plain",
            })
            .end("x");
        break;
      case "/flaky":
        if (hits["/flaky"] === 1) res.writeHead(503, { "retry-after": "2" }).end();
        else res.writeHead(200, { "content-type": "text/plain" }).end("recovered");
        break;
      case "/slow":
        setTimeout(() => res.end("late"), 1500);
        break;
      case "/html":
        res.writeHead(200, { "content-type": "text/html" }).end("<p>x</p>");
        break;
      case "/legacy": {
        res.writeHead(200, { "content-type": "text/html; charset=windows-1254" });
        res.end(Buffer.from([0xde, 0x69, 0xfe, 0x6c, 0x69]));
        break;
      }
      default:
        res.writeHead(404).end();
    }
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  port = (srv.address() as AddressInfo).port;
  base = `http://127.0.0.1:${port}`;
});
afterAll(() => new Promise<void>((r) => srv.close(() => r())));

const err = async (p: Promise<unknown>) =>
  (await p.then(
    () => null,
    (e) => e,
  )) as SafeFetchError | null;

describe("safeFetch policy", () => {
  it("blocks loopback and metadata by default", async () => {
    expect((await err(safeFetch(`${base}/ok`)))?.code).toBe("blocked_ip");
    expect((await err(safeFetch("http://169.254.169.254/latest")))?.code).toBe("blocked_ip");
    expect((await err(safeFetch("http://[::1]/")))?.code).toBe("blocked_ip");
    expect((await err(safeFetch("http://[::ffff:127.0.0.1]/")))?.code).toBe("blocked_ip");
    expect((await err(safeFetch("http://2130706433/")))?.code).toBe("blocked_ip"); // decimal form normalized by URL
  });
  it("rejects non-http protocols and credentials", async () => {
    expect((await err(safeFetch("file:///etc/passwd")))?.code).toBe("bad_protocol");
    expect((await err(safeFetch("ftp://x/")))?.code).toBe("bad_protocol");
    expect((await err(safeFetch("http://u:p@example.com/")))?.code).toBe("bad_url");
    expect((await err(safeFetch("nonsense")))?.code).toBe("bad_url");
  });
  it("blocks hostnames resolving to private addresses (incl. mixed answers)", async () => {
    const resolver = async () => [
      { address: "93.184.216.34", family: 4 as const },
      { address: "10.0.0.5", family: 4 as const },
    ];
    expect((await err(safeFetch("http://rebind.test/", { resolver })))?.code).toBe("blocked_ip");
    const dnsFail = async () => {
      throw new Error("ENOTFOUND");
    };
    expect((await err(safeFetch("http://nx.test/", { resolver: dnsFail })))?.code).toBe("dns");
  });
  it("pins the connection to the validated IP (hostname never re-resolved)", async () => {
    const resolver = async () => [{ address: "127.0.0.1", family: 4 as const }];
    const r = await safeFetch(`http://pinned.test:${port}/ok`, { resolver, ...allowLoop });
    expect(r.text()).toBe("merhaba");
    expect(r.ip).toBe("127.0.0.1");
  });
  it("re-checks every redirect hop and caps hops", async () => {
    expect((await err(safeFetch(`${base}/to-meta`, allowLoop)))?.code).toBe("blocked_ip");
    expect((await err(safeFetch(`${base}/to-file`, allowLoop)))?.code).toBe("bad_protocol");
    expect((await err(safeFetch(`${base}/loop`, { ...allowLoop, maxRedirects: 3 })))?.code).toBe(
      "too_many_redirects",
    );
    const r = await safeFetch(`${base}/redir1`, allowLoop);
    expect(r.redirects).toEqual([`${base}/redir2`, `${base}/ok`]);
    expect(r.finalUrl).toBe(`${base}/ok`);
    expect(r.text()).toBe("merhaba");
  });
  it("sends the constant UA", async () => {
    await safeFetch(`${base}/ok`, { ...allowLoop, headers: { "User-Agent": "evil" } });
    expect(lastUa).toBe(USER_AGENT);
  });
});

describe("safeFetch body handling", () => {
  it("decompresses gzip and br", async () => {
    expect((await safeFetch(`${base}/gzip`, allowLoop)).text()).toBe("gz-body");
    expect((await safeFetch(`${base}/br`, allowLoop)).text()).toBe("br-body");
  });
  it("enforces the cap on streamed and decompressed size", async () => {
    expect((await err(safeFetch(`${base}/big`, { ...allowLoop, maxBytes: 60_000 })))?.code).toBe("too_large");
    expect((await err(safeFetch(`${base}/bomb`, { ...allowLoop, maxBytes: 10_000 })))?.code).toBe(
      "too_large",
    );
  });
  it("enforces the content-type allowlist", async () => {
    expect(
      (
        await err(
          safeFetch(`${base}/html`, {
            ...allowLoop,
            allowedContentTypes: ["application/xml", "application/rss+xml"],
          }),
        )
      )?.code,
    ).toBe("content_type");
    expect((await safeFetch(`${base}/html`, { ...allowLoop, allowedContentTypes: ["text/*"] })).ok).toBe(
      true,
    );
  });
  it("decodes windows-1254 bodies", async () => {
    expect((await safeFetch(`${base}/legacy`, allowLoop)).text()).toBe("Şişli");
  });
  it("times out", async () => {
    expect((await err(safeFetch(`${base}/slow`, { ...allowLoop, timeoutMs: 200 })))?.code).toBe("timeout");
  });
});

describe("conditional GET and retry", () => {
  it("returns notModified on 304 and sends validators", async () => {
    const first = await safeFetch(`${base}/etag`, allowLoop);
    expect(first.etag).toBe('"v1"');
    const second = await safeFetch(`${base}/etag`, {
      ...allowLoop,
      etag: first.etag,
      lastModified: first.lastModified,
    });
    expect(second.notModified).toBe(true);
    expect(second.body.length).toBe(0);
  });
  it("retries 503 honoring Retry-After (capped)", async () => {
    hits["/flaky"] = 0;
    const waits: number[] = [];
    const r = await safeFetch(`${base}/flaky`, {
      ...allowLoop,
      retry: { retries: 2 },
      sleep: async (ms) => void waits.push(ms),
    });
    expect(r.text()).toBe("recovered");
    expect(waits).toEqual([2000]);
  });
  it("parseRetryAfter handles seconds and dates", () => {
    expect(parseRetryAfter("5")).toBe(5000);
    expect(parseRetryAfter("Thu, 01 Jan 1970 00:00:10 GMT", 4000)).toBe(6000);
    expect(parseRetryAfter("junk")).toBeNull();
  });
});

describe("HostLimiter", () => {
  it("spaces requests by token refill and crawl-delay", async () => {
    const clock = fakeClock(0);
    const sleeps: number[] = [];
    const lim = new HostLimiter({
      ratePerSec: 1,
      burst: 2,
      clock,
      sleep: async (ms) => {
        sleeps.push(ms);
        clock.advance(ms);
      },
    });
    await lim.acquire("a.test");
    await lim.acquire("a.test"); // burst of 2
    expect(sleeps).toEqual([]);
    await lim.acquire("a.test"); // must wait for a token
    expect(sleeps).toEqual([1000]);
    lim.setCrawlDelay("b.test", 5);
    await lim.acquire("b.test");
    await lim.acquire("b.test");
    expect(sleeps.at(-1)).toBe(5000);
    await lim.acquire("c.test"); // other hosts unaffected
    expect(sleeps.length).toBe(2);
  });
});
