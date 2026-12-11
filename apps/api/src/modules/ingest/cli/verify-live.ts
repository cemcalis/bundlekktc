import { mkdirSync, rmSync } from "node:fs";
import { dirname } from "node:path";
import { createDb } from "../../../db";
import { initSchema } from "../../../db/push";
import { createIngestService } from "../service";

/** Polite one-shot live ingest of all enabled catalog sources into a temp DB. */
const path = process.env.ADA_DB_PATH ?? "/Users/shift/Desktop/bundlekkt/.tmp/ingest/live.db";
mkdirSync(dirname(path), { recursive: true });
rmSync(path, { force: true });
const handle = createDb(path);
await initSchema(handle.sqlite);
const svc = createIngestService({
  db: handle,
  concurrency: Number(process.env.ADA_INGEST_CONCURRENCY ?? 12),
  hostRatePerSec: 1,
});
const { errors } = svc.init();
if (errors.length) console.warn("invalid entries:", errors.length);
const sum = await svc.runIngest({ force: true });
const rows = [["source", "feed", "status", "http", "seen", "new", "drop", "ms", "error"]];
for (const f of sum.feeds) {
  rows.push(
    [
      f.sourceId,
      String(f.feedUrl).slice(-40),
      f.status,
      f.httpStatus ?? "",
      f.itemsSeen,
      f.itemsNew,
      f.itemsDropped,
      f.durationMs,
      String(f.error ?? "").slice(0, 60),
    ].map(String),
  );
}
for (const r of rows) console.log(r.join("\t"));
const n = handle.sqlite.prepare("SELECT count(*) n FROM articles").get();
console.log("articles:", n, "summary:", JSON.stringify(sum.totals));
await svc.stop();
handle.close();
