/** Live AnthropicProvider check on 3 seeded stories (temp in-memory DB). Invoked by scripts/verify-live-ai.mjs. */
import { loadConfig } from "../../../config";
import { createTestDb, seedDemo } from "../../../db/testing";
import { systemClock } from "../../../lib/time";
import { ensureStoryAi } from "../pipeline";
import type { AiDeps } from "../types";

const config = loadConfig();
if (!config.ANTHROPIC_API_KEY) {
  console.log("SKIPPED: ANTHROPIC_API_KEY is not set.");
  process.exit(0);
}
const db = await createTestDb();
seedDemo(db);
const deps: AiDeps = {
  db,
  config,
  clock: systemClock,
  log: {
    info() {},
    warn: (o, m) => console.log("warn", m ?? "", String((o as { err?: unknown })?.err ?? "")),
    error() {},
  },
};
const rows = db.sqlite
  .prepare(
    "SELECT short_id, original_title FROM stories WHERE source_count >= 2 AND ai_blocked = 0 ORDER BY heat DESC LIMIT 3",
  )
  .all() as { short_id: string; original_title: string }[];
for (const r of rows) {
  const ai = await ensureStoryAi(deps, r.short_id, { onDemand: true });
  console.log(
    `- ${r.original_title}\n  state=${ai.state} provider=${ai.provider} model=${ai.model} reason=${ai.reason} gates=[${ai.failedGates.join(",")}] grounding=${ai.groundingScore}`,
  );
  console.log(`  headline: ${ai.headline.text} (isAi=${ai.headline.isAi})\n  summary: ${ai.summary ?? "-"}`);
}
const u = db.sqlite
  .prepare("SELECT SUM(cost_usd) AS c, SUM(tokens_in) AS i, SUM(tokens_out) AS o FROM ai_usage_daily")
  .get();
console.log("usage", JSON.stringify(u));
