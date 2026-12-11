#!/usr/bin/env node
// One polite live ingest of all enabled catalog sources into a temp DB (never apps/api/data/ada.db).
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const env = { ...process.env, ADA_DB_PATH: process.env.ADA_DB_PATH ?? `${root}.tmp/ingest/live.db` };
const r = spawnSync(
  "pnpm",
  ["--filter", "@ada/api", "exec", "tsx", "src/modules/ingest/cli/verify-live.ts"],
  { cwd: root, stdio: "inherit", env },
);
process.exit(r.status ?? 1);
