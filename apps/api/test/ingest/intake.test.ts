import { mkdtempSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { HostLimiter } from "../../src/lib/ssrf-safe-fetch";
import { autodiscoverFeeds, writeUserSources } from "../../src/modules/ingest/intake";

const NOW = Date.parse("2026-11-26T10:00:00Z");
let server: Server;
let base = "";

const feed = () =>
  `<?xml version="1.0"?><rss version="2.0"><channel><title>Site</title>${Array.from({ length: 8 }, (_, i) => `<item><title>Haber ${i} Lefkoşa</title><link>${base}/n/${i}</link><guid>${i}</guid><pubDate>${new Date(NOW - (i + 1) * 1800_000).toUTCString()}</pubDate><description>Özet ${i}</description><enclosure url="${base}/i/${i}.jpg" type="image/jpeg" length="1"/></item>`).join("")}</channel></rss>`;

beforeAll(async () => {
  server = createServer((req, res) => {
    const u = req.url ?? "";
    if (u === "/")
      return void res
        .writeHead(200, { "content-type": "text/html" })
        .end(
          `<html><head><title>Site</title><link rel="alternate" type="application/rss+xml" href="/custom.xml"></head><body>hi</body></html>`,
        );
    if (u === "/custom.xml")
      return void res.writeHead(200, { "content-type": "application/rss+xml" }).end(feed());
    res.writeHead(404).end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

describe("autodiscoverFeeds", () => {
  it("finds link rel=alternate, validates, and proposes an enabled source", async () => {
    const r = await autodiscoverFeeds(base, {
      now: () => NOW,
      limiter: new HostLimiter({ ratePerSec: 1000, burst: 1000 }),
      fetchOptions: { isIpAllowed: () => true, retry: { retries: 0 } },
    });
    expect(r.proposal).not.toBeNull();
    expect(r.proposal?.source.feeds[0]?.url).toBe(`${base}/custom.xml`);
    expect(r.proposal?.report.items).toBe(8);
    expect(r.proposal?.source.enabled).toBe(true);
    const f = join(mkdtempSync(join(tmpdir(), "ada-intake-")), "user.json");
    expect(writeUserSources(f, [r.proposal!.source]).added).toHaveLength(1);
    expect(writeUserSources(f, [r.proposal!.source]).replaced).toHaveLength(1);
    expect(JSON.parse(readFileSync(f, "utf8"))).toHaveLength(1);
  });
  it("reports an error for a dead host", async () => {
    const r = await autodiscoverFeeds("http://127.0.0.1:1", {
      limiter: new HostLimiter({ ratePerSec: 1000, burst: 1000 }),
      fetchOptions: { isIpAllowed: () => true, retry: { retries: 0 }, timeoutMs: 2000 },
    });
    expect(r.proposal?.source.enabled ?? false).toBe(false);
  });
});
