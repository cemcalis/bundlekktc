#!/usr/bin/env node
// Fails when apps/web/src uses physical left/right utilities or CSS (RTL readiness, BRIEF §8/§17).
// Use logical equivalents: ms-/me-/ps-/pe-/start-/end-/text-start/text-end/rounded-s-/rounded-e-/border-s-/border-e-.
// Escape hatch: add the marker `ada-allow-physical` on the same line (with a reason).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TARGETS = process.argv.slice(2).length ? process.argv.slice(2) : [join(ROOT, "apps/web/src")];
const EXT = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".css"]);
const SKIP_DIRS = new Set(["node_modules", ".next", "dist", "build", ".tmp"]);
const MARKER = "ada-allow-physical";

const B = String.raw`(?<![\w-])`; // not part of a longer identifier/class
const RULES = [
  { re: new RegExp(`${B}-?(?:ml|mr|pl|pr)-`), hint: "use ms-/me-/ps-/pe-" },
  {
    re: new RegExp(`${B}-?(?:left|right)-(?:[\\d\\[(]|px\\b|full\\b|auto\\b|1/|2/|3/|4/)`),
    hint: "use start-/end-",
  },
  { re: new RegExp(`${B}text-(?:left|right)\\b`), hint: "use text-start/text-end" },
  {
    re: new RegExp(`${B}rounded-(?:l|r|tl|tr|bl|br)(?:-|\\b)`),
    hint: "use rounded-s-/rounded-e-/rounded-ss-/...",
  },
  { re: new RegExp(`${B}border-(?:l|r)(?:-|\\b)`), hint: "use border-s/border-e" },
  { re: new RegExp(`${B}(?:scroll-)?(?:float|clear)-(?:left|right)\\b`), hint: "use float-start/float-end" },
  { re: new RegExp(`${B}(?:left|right)\\s*:`), hint: "use inset-inline-start/end" },
  { re: /(?:margin|padding|border)-(?:left|right)\b/, hint: "use *-inline-start/end" },
  { re: /text-align\s*:\s*(?:left|right)\b/, hint: "use start/end" },
  { re: /(?:float|clear)\s*:\s*(?:left|right)\b/, hint: "use inline-start/end" },
  { re: /border-(?:top|bottom)-(?:left|right)-radius/, hint: "use border-start-start-radius etc." },
];

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) yield* walk(p);
    else if (EXT.has(name.slice(name.lastIndexOf(".")))) yield p;
  }
}

const hits = [];
for (const target of TARGETS) {
  let files = [];
  try {
    files = statSync(target).isDirectory() ? [...walk(target)] : [target];
  } catch {
    continue;
  }
  for (const file of files) {
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, i) => {
      if (line.includes(MARKER)) return;
      for (const { re, hint } of RULES) {
        const m = line.match(re);
        if (m) {
          hits.push(`${relative(ROOT, file)}:${i + 1}: "${m[0].trim()}" (${hint})`);
          break;
        }
      }
    });
  }
}

if (hits.length) {
  console.error(`check-logical-props: ${hits.length} physical left/right usage(s):\n${hits.join("\n")}`);
  console.error(`\nUse logical properties, or add "${MARKER}" on the line with a reason.`);
  process.exit(1);
}
console.log("check-logical-props: ok");
