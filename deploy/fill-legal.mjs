#!/usr/bin/env node
/**
 * Fills the {{PLACEHOLDER}} fields of the legal drafts in docs/legal/*.md from a JSON file.
 *   cp deploy/legal-values.example.json deploy/legal-values.json   # edit the values
 *   node deploy/fill-legal.mjs deploy/legal-values.json            # writes docs/legal/*.md
 *   node deploy/fill-legal.mjs --check                             # lists placeholders that are still open
 * APP_NAME and DOMAIN come from packages/shared/src/brand.ts, EFFECTIVE_DATE defaults to today (KKTC time).
 * Empty values are skipped. The texts stay DRAFTS until a lawyer has reviewed them (docs/OWNER-GUIDE.tr.md).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(root, "docs/legal");
const args = process.argv.slice(2);
const check = args.includes("--check");
const file = args.find((a) => !a.startsWith("--"));

const brandSrc = fs.readFileSync(path.join(root, "packages/shared/src/brand.ts"), "utf8");
const brandVal = (k) => brandSrc.match(new RegExp(`^\\s{2}${k}:\\s*"([^"]*)"`, "m"))?.[1];
const today = new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Nicosia", dateStyle: "long" }).format(new Date());
const values = { APP_NAME: brandVal("name"), DOMAIN: brandVal("domain"), EFFECTIVE_DATE: today };

if (!check) {
  if (!file) {
    console.error("usage: node deploy/fill-legal.mjs <values.json> | --check");
    process.exit(2);
  }
  const given = JSON.parse(fs.readFileSync(path.resolve(file), "utf8"));
  for (const [k, v] of Object.entries(given)) if (!k.startsWith("_") && typeof v === "string" && v.trim()) values[k] = v.trim();
}

const open = new Map();
let filled = 0;
for (const f of fs.readdirSync(dir).filter((n) => n.endsWith(".md"))) {
  const p = path.join(dir, f);
  const text = fs.readFileSync(p, "utf8");
  const next = text.replace(/\{\{([A-Z_]+)\}\}/g, (m, k) => {
    if (!check && values[k]) {
      filled++;
      return values[k];
    }
    return m;
  });
  for (const m of next.matchAll(/\{\{([A-Z_]+)\}\}/g)) open.set(m[1], (open.get(m[1]) ?? new Set()).add(f));
  if (!check && next !== text) fs.writeFileSync(p, next);
}
if (!check) console.log(`${filled} placeholder(s) filled.`);
if (open.size) {
  console.log(`${open.size} placeholder(s) still open:`);
  for (const [k, files] of open) console.log(`  {{${k}}}  ${[...files].join(", ")}`);
  process.exit(check ? 1 : 0);
}
console.log("no open placeholders.");
