#!/usr/bin/env node
// Fails LOUDLY (before tsx/tsup would print an opaque ERR_MODULE_NOT_FOUND) when a static data file the API
// imports at load time is missing or empty. Wired as predev/prebuild of @ada/api. Self-contained on purpose:
// the Docker build stage only has apps/api, not the repo-root scripts folder.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const required = ["data/games/answers.json", "data/games/valid.json", "data/games/esle-bank.json"];
const bad = [];
for (const rel of required) {
  try {
    const v = JSON.parse(readFileSync(join(root, rel), "utf8"));
    if (!(Array.isArray(v) ? v.length > 0 : v && typeof v === "object")) bad.push(`${rel} (empty)`);
  } catch (e) {
    bad.push(`${rel} (${e && e.code === "ENOENT" ? "missing" : "invalid JSON"})`);
  }
}
if (bad.length) {
  console.error(
    `\nFATAL: required API data file(s) unusable:\n  - ${bad.join("\n  - ")}\n` +
      "These are committed, generated files (the word games import them at load time).\n" +
      "Restore them from version control or regenerate with the scripts in\n" +
      "apps/api/data/games/build/ (build-wordlists.py, make-esle.py).\n",
  );
  process.exit(1);
}
