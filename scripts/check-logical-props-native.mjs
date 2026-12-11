#!/usr/bin/env node
// Fails when React Native style code uses physical left/right props. Use start/end (logical) so the
// layout mirrors under I18nManager RTL (BRIEF section 8 and 17).
// Escape hatch: add the marker comment `ada-allow-physical` on the same line (e.g. pixel math on
// measured onLayout coordinates).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TARGETS = process.argv.slice(2).length ? process.argv.slice(2) : ["apps/mobile/src"];
const EXT = new Set([".ts", ".tsx"]);
const SKIP = new Set(["node_modules", ".expo", "dist", "dist-native", "test"]);
const MARKER = "ada-allow-physical";

// style keys, e.g. `marginLeft:`, `left:`, `borderTopRightRadius:`; and physical string values
const KEY =
  /(?:^|[\s{,(])(left|right|marginLeft|marginRight|paddingLeft|paddingRight|borderLeftWidth|borderRightWidth|borderLeftColor|borderRightColor|borderTopLeftRadius|borderTopRightRadius|borderBottomLeftRadius|borderBottomRightRadius)\s*:/;
const ALIGN = /(?:textAlign|alignSelf|float)\s*:\s*["'](left|right)["']/;
const HITSLOP_OK = /hitSlop/; // hitSlop only accepts left/right (RN type); symmetric values are fine

function walk(dir, out) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (EXT.has(p.slice(p.lastIndexOf(".")))) out.push(p);
  }
}

const files = [];
for (const t of TARGETS) {
  try {
    walk(join(ROOT, t), files);
  } catch {
    /* missing target */
  }
}

const bad = [];
for (const f of files) {
  readFileSync(f, "utf8")
    .split("\n")
    .forEach((line, i) => {
      if (line.includes(MARKER) || HITSLOP_OK.test(line)) return;
      const code = line.replace(/\/\/.*$/, "");
      if (KEY.test(code) || ALIGN.test(code)) bad.push(`${relative(ROOT, f)}:${i + 1}: ${line.trim()}`);
    });
}

if (bad.length) {
  console.error(
    `Physical left/right style props found (use start/end, or add "${MARKER}"):\n${bad.join("\n")}`,
  );
  process.exit(1);
}
console.log(`check-logical-props-native: ${files.length} files OK`);
