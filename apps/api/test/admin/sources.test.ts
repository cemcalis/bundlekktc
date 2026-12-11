import { mkdtempSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SourceConfig } from "@ada/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "../../src/db/testing";
import { RobotsClient } from "../../src/lib/robots";
import { HostLimiter } from "../../src/lib/ssrf-safe-fetch";
import { systemClock } from "../../src/lib/time";
import { getSetting, isElectionMode, logModeration, setSetting } from "../../src/modules/admin/settings";
import {
  addSource,
  applyOwnerDefaults,
  bulkEnableAi,
  patchSource,
  testFeed,
} from "../../src/modules/admin/sources";
import { createIngestService } from "../../src/modules/ingest/service";
import { loadCatalog } from "../ingest/helpers";

const log = { debug() {}, info() {}, warn() {}, error() {} } as never;
const mkDeps = (db: Awaited<ReturnType<typeof createTestDb>>, cfg: Record<string, unknown> = {}) =>
  ({ db, config: { ADA_ELECTION_MODE: false, ...cfg } as never, clock: systemClock, log }) as never;

/** A catalog source cloned with explicit license fields (all entries pass SourceConfigSchema). */
const clone = (id: string, over: Partial<SourceConfig["license"]> = {}, enabled = true): SourceConfig => {
  const base = loadCatalog()[0] as SourceConfig;
  return {
    ...base,
    id,
    name: `Src ${id}`,
    enabled,
    feeds: base.feeds.map((f, i) => ({ ...f, url: `https://${id}.example.test/feed-${i}.xml` })),
    license: {
      ...base.license,
      reuse: "snippet+link",
      aiProcessing: "none",
      robotsAllowsFeeds: true,
      robotsCheckedAt: "2026-11-20",
      tdmReservation: false,
      noSnippet: false,
      botChallenged: false,
      contentSignal: { aiTrain: null, search: null, aiInput: null },
      ...over,
    },
  } as SourceConfig;
};

describe("item 1: admin overrides survive syncSources", () => {
  it("keeps enabled/weight/reuse/aiProcessing set by the admin across restarts; adds new sources", async () => {
    const db = await createTestDb();
    const a = clone("alpha");
    const ing = createIngestService({ db, sources: [a], log });
    ing.init();
    ing.setOverrides("alpha", {
      enabled: false,
      weight: 0.3,
      license: { reuse: "snippet+ai+link", aiProcessing: "excerpt" },
    });
    // restart #1 with the same catalog + a brand-new source
    const ing2 = createIngestService({ db, sources: [a, clone("beta")], log });
    const r = ing2.init();
    expect(r.sync.created).toBe(1);
    const rec = ing2.getSource("alpha");
    expect(rec?.enabled).toBe(false);
    expect(rec?.weight).toBe(0.3);
    expect(rec?.config.license.aiProcessing).toBe("excerpt");
    expect(rec?.config.license.reuse).toBe("snippet+ai+link");
    const row = db.sqlite
      .prepare("SELECT enabled, reuse, ai_processing, weight FROM sources WHERE id = 'alpha'")
      .get() as Record<string, unknown>;
    expect(row).toMatchObject({
      enabled: 0,
      reuse: "snippet+ai+link",
      ai_processing: "excerpt",
      weight: 0.3,
    });
  });

  it("keeps a raw SQL change of the hot columns (bulk writers) and non-overridden fields still follow the catalog", async () => {
    const db = await createTestDb();
    const a = clone("gamma");
    createIngestService({ db, sources: [a], log }).init();
    db.sqlite
      .prepare("UPDATE sources SET ai_processing = 'excerpt', reuse = 'snippet+ai+link' WHERE id = 'gamma'")
      .run();
    const renamed = { ...a, name: "Gamma Renamed" };
    const ing = createIngestService({ db, sources: [renamed], log });
    ing.init();
    const rec = ing.getSource("gamma");
    expect(rec?.config.license.aiProcessing).toBe("excerpt");
    expect(rec?.config.name).toBe("Gamma Renamed");
  });

  it("a publisher reservation added to the catalog later beats a stored AI override", async () => {
    const db = await createTestDb();
    const a = clone("delta");
    const ing = createIngestService({ db, sources: [a], log });
    ing.init();
    ing.setOverrides("delta", { license: { reuse: "snippet+ai+link", aiProcessing: "excerpt" } });
    const tightened = clone("delta", { tdmReservation: true });
    const ing2 = createIngestService({ db, sources: [tightened], log });
    ing2.init();
    expect(ing2.getSource("delta")?.config.license.aiProcessing).toBe("none");
    const row = db.sqlite.prepare("SELECT ai_processing FROM sources WHERE id = 'delta'").get() as {
      ai_processing: string;
    };
    expect(row.ai_processing).toBe("none");
  });
});

describe("bulk AI enable", () => {
  it("enables clean sources, skips reserved ones with a reason, never overrides noai/TDM/takedown", async () => {
    const db = await createTestDb();
    const list = [
      clone("clean"),
      clone("tdm", { tdmReservation: true }),
      clone("noai", { contentSignal: { aiTrain: false, search: null, aiInput: null } }),
      clone("forb", { reuse: "forbidden" }, false),
      clone("done", { reuse: "snippet+ai+link", aiProcessing: "excerpt" }),
      clone("unchecked", { robotsCheckedAt: null }),
    ];
    const ing = createIngestService({ db, sources: list, log });
    ing.init();
    ing.setStatus("clean", "active");
    const deps = mkDeps(db);
    const dry = bulkEnableAi(deps, ing, "t", { dryRun: true });
    expect(dry.enabled.map((e) => e.id)).toEqual(["clean"]);
    expect(ing.getSource("clean")?.config.license.aiProcessing).toBe("none");
    const rep = bulkEnableAi(deps, ing, "t");
    expect(rep.enabled.map((e) => e.id)).toEqual(["clean"]);
    expect(rep.alreadyEnabled.map((e) => e.id)).toEqual(["done"]);
    const why = Object.fromEntries(rep.skipped.map((s) => [s.id, s.reason]));
    expect(why).toMatchObject({
      tdm: "tdm_reservation",
      noai: "ai_train_no",
      forb: "forbidden",
      unchecked: "robots_unchecked",
    });
    expect(ing.getSource("tdm")?.config.license.aiProcessing).toBe("none");
    expect(ing.getSource("clean")?.config.license.aiProcessing).toBe("excerpt");
    expect(() => patchSource(deps, ing, "tdm", { license: { aiProcessing: "excerpt" } }, "t")).toThrow(
      /reservation/,
    );
    expect(() => patchSource(deps, ing, "clean", { content: { mode: "full" } }, "t")).toThrow(
      /license reference/,
    );
    const ok = patchSource(
      deps,
      ing,
      "clean",
      { content: { mode: "full", fullTextLicenseRef: "contract-2026-11" } },
      "t",
    );
    expect(ok.warnings.join(" ")).toMatch(/FULL TEXT/);
    const n = db.sqlite
      .prepare("SELECT COUNT(*) AS n FROM moderation_log WHERE action LIKE 'source.%'")
      .get() as { n: number };
    expect(n.n).toBeGreaterThan(2);
    // survives a restart
    createIngestService({ db, sources: list, log }).init();
    expect(ing.getSource("clean")?.config.license.aiProcessing).toBe("excerpt");
  });

  it("applyOwnerDefaults: snippet+ai+link/excerpt unless a reservation forbids it", () => {
    const ok = applyOwnerDefaults(clone("x"));
    expect(ok.source.license).toMatchObject({ reuse: "snippet+ai+link", aiProcessing: "excerpt" });
    expect(ok.aiEnabled).toBe(true);
    const tdm = applyOwnerDefaults(clone("y", { tdmReservation: true }));
    expect(tdm.aiEnabled).toBe(false);
    expect(tdm.withheld).toContain("tdm_reservation");
    expect(tdm.source.license.aiProcessing).toBe("none");
  });
});

describe("intake: discover, test-feed (dry run), add", () => {
  let server: Server;
  let base = "";
  const NOW = Date.parse("2026-11-26T10:00:00Z");
  beforeAll(async () => {
    const feed = () =>
      `<?xml version="1.0"?><rss version="2.0"><channel><title>Site</title>${Array.from({ length: 8 }, (_, i) => `<item><title>Haber ${i} Lefkoşa</title><link>${base}/n/${i}</link><guid>${i}</guid><pubDate>${new Date(NOW - (i + 1) * 1800_000).toUTCString()}</pubDate><description>Özet ${i}</description><enclosure url="${base}/i/${i}.jpg" type="image/jpeg" length="1"/></item>`).join("")}</channel></rss>`;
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

  const opts = (dir: string) => ({
    sourcesDir: dir,
    now: () => NOW,
    robots: new RobotsClient({ fetchOptions: { isIpAllowed: () => true } as never }),
    fetchOptions: { isIpAllowed: () => true, retry: { retries: 0 } } as never,
  });

  it("test-feed persists nothing; add writes user.json with owner defaults and logs", async () => {
    const dir = mkdtempSync(join(tmpdir(), "ada-admin-src-"));
    const db = await createTestDb();
    const ing = createIngestService({ db, sourcesDir: dir, log, now: () => NOW });
    (ing as unknown as { limiter: HostLimiter }).limiter = new HostLimiter({ ratePerSec: 1000, burst: 1000 });
    ing.init();
    const before = db.sqlite
      .prepare("SELECT (SELECT COUNT(*) FROM articles) a, (SELECT COUNT(*) FROM sources) s")
      .get();
    const rep = await testFeed(ing, { url: `${base}/custom.xml`, type: "rss", homepage: base }, opts(dir));
    expect(rep.items).toBe(8);
    expect(
      db.sqlite.prepare("SELECT (SELECT COUNT(*) FROM articles) a, (SELECT COUNT(*) FROM sources) s").get(),
    ).toEqual(before);

    const deps = mkDeps(db);
    const res = await addSource(deps, ing, { url: base }, "t", opts(dir));
    expect(res.added).toBe(true);
    expect(res.aiEnabled || res.aiWithheld.length > 0).toBe(true);
    const saved = JSON.parse(readFileSync(join(dir, "user.json"), "utf8")) as SourceConfig[];
    expect(saved).toHaveLength(1);
    expect(saved[0]?.origin).toBe("user");
    const rec = ing.getSource(res.id);
    expect(rec).not.toBeNull();
    if (res.aiEnabled)
      expect(rec?.config.license).toMatchObject({ reuse: "snippet+ai+link", aiProcessing: "excerpt" });
    const l = db.sqlite
      .prepare("SELECT COUNT(*) AS n FROM moderation_log WHERE action = 'source.add'")
      .get() as { n: number };
    expect(l.n).toBe(1);
  });
});

describe("settings", () => {
  it("getSetting/setSetting, isElectionMode = env OR setting, logModeration is seq-numbered", async () => {
    const db = await createTestDb();
    const deps = mkDeps(db);
    expect(getSetting(deps, "k", 5)).toBe(5);
    setSetting(deps, "k", { a: 1 });
    expect(getSetting(deps, "k", null)).toEqual({ a: 1 });
    expect(isElectionMode(deps)).toBe(false);
    setSetting(deps, "election.mode", true);
    expect(isElectionMode(deps)).toBe(true);
    expect(isElectionMode({ db, config: { ADA_ELECTION_MODE: true } as never })).toBe(true);
    logModeration(deps, { actor: "a", action: "x", subjectKind: "k" });
    logModeration(deps, { actor: "a", action: "y", subjectKind: "k" });
    const seqs = (
      db.sqlite.prepare("SELECT seq FROM moderation_log ORDER BY seq").all() as { seq: number }[]
    ).map((r) => r.seq);
    expect(seqs).toEqual([1, 2]);
  });
});
