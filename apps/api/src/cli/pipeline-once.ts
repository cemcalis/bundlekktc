import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createDb } from "../db";
import { initSchema } from "../db/push";
import { ensureTopicSeeds } from "../db/topics-seed";
import { clusterBatch } from "../modules/cluster/engine";
import { createIngestService } from "../modules/ingest/service";
import { refreshRanks } from "../modules/rank/job";

/**
 * One full pass of the news pipeline on ADA_DB_PATH: ingest every enabled feed (polite, 1 request/second per host)
 * -> cluster the new articles into Stories -> refresh ranking. Used for first-run data, QA and demos:
 *   ADA_DB_PATH=./apps/api/data/ada.db pnpm --filter @ada/api pipeline:once
 */
const path = process.env.ADA_DB_PATH;
if (!path) {
  console.error(
    "ADA_DB_PATH is required (use a temp path for experiments, never share ada.db with a running server).",
  );
  process.exit(1);
}
mkdirSync(dirname(path), { recursive: true });
const handle = createDb(path);
const hasSchema = handle.sqlite
  .prepare("select 1 from sqlite_master where type='table' and name='sources'")
  .get();
if (!hasSchema) await initSchema(handle.sqlite);

const svc = createIngestService({
  db: handle,
  concurrency: Number(process.env.ADA_INGEST_CONCURRENCY ?? 12),
  hostRatePerSec: 1,
});
const init = svc.init();
const topicsSeeded = ensureTopicSeeds(handle);
if (topicsSeeded) console.log("topics : seeded", topicsSeeded);
if (init.errors.length) console.warn(`registry: ${init.errors.length} invalid entries ignored`);

const ingest = await svc.runIngest({ force: true });
console.log("ingest :", JSON.stringify(ingest.totals));

const clustered = { processed: 0, joined: 0, created: 0 };
for (;;) {
  const s = clusterBatch(handle, { limit: 500 });
  clustered.processed += s.processed;
  clustered.joined += s.joined;
  clustered.created += s.created;
  if (s.processed === 0) break;
}
console.log("cluster:", JSON.stringify(clustered));

const rank = refreshRanks(handle, {});
console.log("rank   :", JSON.stringify(rank));

const one = (sql: string) => handle.sqlite.prepare(sql).get() as Record<string, unknown>;
const all = (sql: string) => handle.sqlite.prepare(sql).all() as Record<string, unknown>[];
console.log(
  "articles:",
  JSON.stringify(one("select count(*) n, sum(state='visible') visible from articles")),
);
console.log(
  "stories :",
  JSON.stringify(
    one("select count(*) n, sum(source_count>=2) multi_source, max(source_count) max_sources from stories"),
  ),
);
console.log("by region:", JSON.stringify(all("select region, count(*) n from stories group by region")));
console.log(
  "by category:",
  JSON.stringify(all("select category, count(*) n from stories group by category order by n desc")),
);

await svc.stop();
handle.close();
