#!/usr/bin/env node
// First run helper: creates .env from .env.example when missing (never overwrites). Used by `pnpm dev`.
import { copyFileSync, existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
if (!existsSync(join(root, ".env")) && existsSync(join(root, ".env.example"))) {
  copyFileSync(join(root, ".env.example"), join(root, ".env"));
  console.log("created .env from .env.example (edit it to add keys; never commit it)");
}

// Required static data: the API imports these JSON files at load time, so a missing/corrupt one would crash boot.
const required = [
  "apps/api/data/games/answers.json",
  "apps/api/data/games/valid.json",
  "apps/api/data/games/esle-bank.json",
];
for (const rel of required) {
  let ok = false;
  try {
    const v = JSON.parse(readFileSync(join(root, rel), "utf8"));
    ok = Array.isArray(v) ? v.length > 0 : v && typeof v === "object";
  } catch {}
  if (!ok) {
    console.error(
      `FATAL: required data file missing or invalid: ${rel} (commit it; see apps/api/data/games/build/)`,
    );
    process.exit(1);
  }
}
