#!/usr/bin/env node
// Live check of AnthropicProvider on 3 seeded stories. Runs ONLY when ANTHROPIC_API_KEY is set;
// otherwise prints SKIPPED. Never fails the build (always exits 0). Uses a temp DB, never apps/api/data/ada.db.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

if (!process.env.ANTHROPIC_API_KEY) {
  console.log("SKIPPED: ANTHROPIC_API_KEY is not set (extractive mode needs no key).");
  process.exit(0);
}
const root = fileURLToPath(new URL("..", import.meta.url));
const env = { ...process.env, ADA_DB_PATH: process.env.ADA_DB_PATH ?? `${root}.tmp/ai-content/live.db` };
const r = spawnSync("pnpm", ["--filter", "@ada/api", "exec", "tsx", "src/modules/ai/cli/verify-live.ts"], {
  cwd: root,
  stdio: "inherit",
  env,
});
if (r.status !== 0) console.log(`NOTE: live AI check exited with status ${r.status} (non-fatal).`);
process.exit(0);
