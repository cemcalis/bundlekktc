#!/usr/bin/env node
// Owner source intake CLI: node scripts/sources-add.mjs <url...> [--dry]
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const r = spawnSync(
  "pnpm",
  ["--filter", "@ada/api", "exec", "tsx", "src/modules/ingest/cli/sources-add.ts", ...process.argv.slice(2)],
  { cwd: root, stdio: "inherit" },
);
process.exit(r.status ?? 1);
