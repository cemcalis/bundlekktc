import { join } from "node:path";
import { autodiscoverFeeds, formatIntakeTable, writeUserSources } from "../intake";
import { DEFAULT_SOURCES_DIR } from "../service";

/** `sources:add <url...> [--dry]`: autodiscover feeds, validate, write apps/api/data/sources/user.json. */
const args = process.argv.slice(2);
const dry = args.includes("--dry");
const urls = args.filter((a) => !a.startsWith("--"));
if (urls.length === 0) {
  console.error("usage: node scripts/sources-add.mjs <url...> [--dry]");
  process.exit(2);
}
const results = [];
for (const u of urls) results.push(await autodiscoverFeeds(u));
console.log(formatIntakeTable(results));
for (const r of results) for (const n of r.proposal?.notes ?? []) console.log(`  [${r.input}] ${n}`);
const proposals = results.flatMap((r) => (r.proposal ? [r.proposal.source] : []));
if (!dry && proposals.length) {
  const out = writeUserSources(join(DEFAULT_SOURCES_DIR, "user.json"), proposals);
  console.log(`user.json: added=${out.added.join(",") || "-"} replaced=${out.replaced.join(",") || "-"}`);
}
