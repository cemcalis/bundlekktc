import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { SourceConfigSchema } from "@ada/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AdaDb } from "../../src/db";
import { createTestDb } from "../../src/db/testing";
import { createIngestService } from "../../src/modules/ingest/service";

const NOW = Date.parse("2026-11-26T10:00:00Z");
let server: Server;
let base = "";
let hits = 0;
let mode: "ok" | "fail" = "ok";
let db: AdaDb;

function rss(): string {
  const items = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(NOW - (i + 1) * 3600_000).toUTCString();
    return `<item><title><![CDATA[Girne'de olay ${i} &amp; sonrası]]></title><link>${base}/haber/${i}?utm_source=x</link><guid>g${i}</guid><pubDate>${d}</pubDate><description><![CDATA[<p>Özet ${i} Lefkoşa</p>]]></description><enclosure url="${base}/img/${i}.jpg" type="image/jpeg" length="1"/></item>`;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>T</title>${items}</channel></rss>\n<!-- junk -->`;
}

beforeAll(async () => {
  db = await createTestDb();
  server = createServer((req, res) => {
    hits++;
    if (req.url === "/robots.txt") return void res.writeHead(404).end();
    if (req.url?.startsWith("/feed")) {
      if (mode === "fail") return void res.writeHead(500).end("boom");
      if (req.headers["if-none-match"] === '"v1"') return void res.writeHead(304).end();
      return void res.writeHead(200, { "content-type": "application/rss+xml", etag: '"v1"' }).end(rss());
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.close();
  db.close();
});

describe("full ingest cycle", () => {
  it("ingests, dedupes on re-run and counts failures", async () => {
    const source = SourceConfigSchema.parse({
      id: "mock-src",
      name: "Mock",
      shortName: "Mock",
      region: "kktc",
      country: "KKTC",
      lang: "tr",
      kind: "newspaper",
      homepage: `${base}/`,
      enabled: true,
      weight: 1,
      defaultCategory: "gundem",
      feeds: [
        {
          url: `${base}/feed.xml`,
          type: "rss",
          category: null,
          label: "All",
          intervalMin: 30,
          encoding: "utf-8",
          html: null,
        },
      ],
    });
    let t = NOW;
    const svc = createIngestService({
      db,
      sources: [source],
      now: () => t,
      random: () => 0.5,
      ogPerRun: 0,
      fetchOptions: { isIpAllowed: () => true, retry: { retries: 0 } },
    });
    svc.init();
    const s1 = await svc.runIngest({ sourceId: "mock-src" });
    expect(s1.totals.new).toBe(6);
    const rows = db.sqlite.prepare("SELECT title, url, state, story_id FROM articles").all() as Array<{
      title: string;
      url: string;
      state: string;
      story_id: string | null;
    }>;
    expect(rows).toHaveLength(6);
    expect(rows[0]?.url).not.toContain("utm_");
    expect(rows[0]?.title).toContain("& sonrası");
    expect(rows.every((r) => r.state === "visible" && r.story_id === null)).toBe(true);

    const s2 = await svc.runIngest({ sourceId: "mock-src" });
    expect(s2.totals.new).toBe(0);
    expect(db.sqlite.prepare("SELECT count(*) n FROM articles").get()).toEqual({ n: 6 });

    mode = "fail";
    t += 3600_000;
    const s3 = await svc.runIngest({ sourceId: "mock-src", force: true });
    expect(s3.totals.errors).toBe(1);
    expect(svc.getSource("mock-src")?.consecutiveFailures).toBe(1);
    expect(svc.recentRuns(10, "mock-src").length).toBeGreaterThanOrEqual(3);
    await svc.stop();
  });
});
