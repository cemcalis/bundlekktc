#!/usr/bin/env node
// Fails when app/package code contains hard-coded colors. Use design tokens instead.
// Escape hatch: add the marker comment `ada-allow-color` on the same line.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const EXT = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".css", ".scss"]);
const SKIP_DIRS = new Set([
  "node_modules",
  "dist",
  "build",
  ".next",
  ".expo",
  "coverage",
  "fixtures",
  "test",
  "tests",
  "__tests__",
  ".tmp",
]);
const SKIP_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/;
const MARKER = "ada-allow-color";
const FILE_MARKER = "ada-allow-color-file"; // in the first 5 lines: whole file is exempt (rendered artwork, not UI chrome)
const PATTERN =
  /(?<![&\w])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})\b|\b(?:rgba?|hsla?)\(/;

function roots() {
  const out = [];
  const add = (p) => {
    try {
      if (statSync(p).isDirectory()) out.push(p);
    } catch {}
  };
  for (const app of safeList(join(ROOT, "apps"))) {
    add(join(ROOT, "apps", app, "src"));
    if (app === "mobile") add(join(ROOT, "apps", app, "app"));
  }
  for (const pkg of safeList(join(ROOT, "packages"))) {
    if (pkg === "design-tokens") continue;
    add(join(ROOT, "packages", pkg));
  }
  return out;
}

function safeList(dir) {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (!SKIP_DIRS.has(name)) yield* walk(full);
    } else if (EXT.has(name.slice(name.lastIndexOf("."))) && !SKIP_FILE.test(name)) {
      yield full;
    }
  }
}

const hits = [];
for (const root of roots()) {
  for (const file of walk(root)) {
    const text = readFileSync(file, "utf8");
    const lines = text.split("\n");
    if (lines.slice(0, 5).some((l) => l.includes(FILE_MARKER))) continue;
    lines.forEach((line, i) => {
      if (line.includes(MARKER)) return;
      const m = line.match(PATTERN);
      if (m) hits.push(`${relative(ROOT, file)}:${i + 1}  ${m[0]}  ${line.trim().slice(0, 100)}`);
    });
  }
}

if (hits.length) {
  console.error(`Hard-coded colors found (${hits.length}). Use @ada/tokens or add "${MARKER}":\n`);
  for (const h of hits) console.error(`  ${h}`);
  process.exit(1);
}
console.log("check:colors OK: no hard-coded colors.");
