#!/usr/bin/env node
/**
 * One-command product rename.
 *
 *   pnpm rename-brand "<New Name>" [--domain example.com] [--slug new-slug] [--bundle-id com.example.app]
 *                     [--tagline-tr "..."] [--tagline-en "..."] [--dry-run] [--skip-assets] [--root <dir>]
 *
 * What it does (idempotent: a second run with the same arguments changes nothing):
 *   1. Reads the CURRENT brand (name, domain, slug, bundleId) from packages/shared/src/brand.ts.
 *   2. Rewrites, in code, config, scripts, deploy files, store listings, legal drafts, owner docs:
 *        the product name (whole word, Turkish apostrophe suffix included: "Ada’nın" -> "New’nın", see warning),
 *        the domain (and its x-handle variant), the bot user agent (AdaBot -> NewBot), the bundle id, the slug.
 *   3. Updates brand.ts (name, domain, slug, bundleId, optional taglines, social URLs through the domain swap).
 *   4. Regenerates design/brand/** through scripts/build-brand-assets.mjs and copies the results into
 *      apps/web/public and apps/mobile/assets/images (skip with --skip-assets).
 *
 * Not touched on purpose: workspace package names (@ada/*), env var prefix (ADA_*), docs/research, docs/progress,
 * test fixtures, node_modules, build output. Apple/Google store entries and real domains are the owner's job
 * (docs/RELEASE.md). No network access, no git commands.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));

// ------------------------------------------------------------------ args
export function parseArgs(argv) {
  const o = { flags: {}, name: undefined };
  const valued = new Set(["domain", "slug", "bundle-id", "tagline-tr", "tagline-en", "root"]);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      if (valued.has(key)) {
        const v = argv[++i];
        if (v === undefined || v.startsWith("--")) throw new Error(`--${key} needs a value`);
        o.flags[key] = v;
      } else if (key === "dry-run" || key === "skip-assets" || key === "help") o.flags[key] = true;
      else throw new Error(`unknown option --${key}`);
    } else if (o.name === undefined) o.name = a;
    else throw new Error(`unexpected argument "${a}" (quote the name: "My Name")`);
  }
  return o;
}

const HELP = `Usage: pnpm rename-brand "<New Name>" [--domain d] [--slug s] [--bundle-id id] [--tagline-tr t] [--tagline-en t]
                          [--dry-run] [--skip-assets] [--root dir]`;

// ------------------------------------------------------------------ helpers
export const ascii = (s) =>
  s
    .toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "");

const pascal = (s) => {
  const a = ascii(s);
  return a.charAt(0).toUpperCase() + a.slice(1);
};

export function validate({ name, domain, slug, bundleId }) {
  if (!name || name.trim().length < 2 || name.length > 30) throw new Error("name must be 2-30 characters");
  if (/["'`\\$<>{}\n]/.test(name))
    throw new Error("name must not contain quotes, backslash, $, <, > or braces");
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(domain))
    throw new Error(`invalid domain "${domain}"`);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) throw new Error(`invalid slug "${slug}" (a-z, 0-9, dashes)`);
  if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/i.test(bundleId))
    throw new Error(`invalid bundle id "${bundleId}" (reverse-DNS, e.g. com.example.app)`);
}

export function readBrand(root) {
  const f = path.join(root, "packages/shared/src/brand.ts");
  if (!fs.existsSync(f)) throw new Error(`${f} not found (use --root <repo>)`);
  const src = fs.readFileSync(f, "utf8");
  const get = (k) => {
    const m = src.match(new RegExp(`^\\s{2}${k}:\\s*"([^"]*)"`, "m"));
    if (!m) throw new Error(`brand.ts: could not find ${k}`);
    return m[1];
  };
  return { name: get("name"), domain: get("domain"), slug: get("slug"), bundleId: get("bundleId") };
}

const SKIP_DIRS = new Set([
  "node_modules",
  ".next",
  "dist",
  ".expo",
  ".git",
  ".tmp",
  ".locks",
  "data",
  "build",
  "coverage",
  "fixtures",
  "ios",
  "android",
]);
const SKIP_PATHS = [
  "docs/research",
  "docs/progress",
  "design/brand",
  "scripts/rename-brand.mjs",
  "scripts/rename-brand.test.ts",
];
const EXTS = new Set([
  ".ts",
  ".tsx",
  ".mjs",
  ".js",
  ".json",
  ".md",
  ".yml",
  ".yaml",
  ".txt",
  ".webmanifest",
  ".html",
  ".example",
  ".caddyfile",
  ".conf",
  ".env",
]);
const ROOTS = [
  "apps",
  "packages",
  "scripts",
  "deploy",
  ".github",
  ".env.example",
  "README.md",
  "docs/legal",
  "docs/OWNER-GUIDE.tr.md",
  "docs/RELEASE.md",
  "docs/DEPLOYMENT.md",
];

function* walk(root, rel) {
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs)) return;
  const st = fs.statSync(abs);
  const relPosix = rel.split(path.sep).join("/");
  if (SKIP_PATHS.some((p) => relPosix === p || relPosix.endsWith(`/${p}`) || relPosix.startsWith(`${p}/`)))
    return;
  if (st.isDirectory()) {
    if (SKIP_DIRS.has(path.basename(abs))) return;
    for (const e of fs.readdirSync(abs)) yield* walk(root, path.join(rel, e));
  } else {
    const base = path.basename(abs);
    const ext = path.extname(abs);
    if (
      EXTS.has(ext) ||
      base.startsWith(".env") ||
      base === "Caddyfile" ||
      base === "Dockerfile" ||
      base.startsWith("Dockerfile.")
    )
      if (st.size < 2_000_000) yield rel;
  }
}

/** Build the ordered replacement list old -> new. Whole-word name replacement is unicode-aware. */
export function buildRules(oldB, newB) {
  const rules = [];
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (oldB.domain !== newB.domain) {
    rules.push({ id: "domain", re: new RegExp(esc(oldB.domain), "g"), to: newB.domain });
    rules.push({
      id: "x-handle",
      re: new RegExp(esc(oldB.domain.replace(/\./g, "_")), "g"),
      to: newB.domain.replace(/\./g, "_"),
    });
  }
  if (oldB.bundleId !== newB.bundleId)
    rules.push({ id: "bundleId", re: new RegExp(esc(oldB.bundleId), "g"), to: newB.bundleId });
  if (oldB.slug !== newB.slug)
    rules.push({ id: "slug", re: new RegExp(`"${esc(oldB.slug)}"`, "g"), to: `"${newB.slug}"` });
  const oldBot = `${pascal(oldB.name)}Bot`;
  const newBot = `${pascal(newB.name)}Bot`;
  if (oldBot !== newBot) rules.push({ id: "bot", re: new RegExp(`\\b${esc(oldBot)}\\b`, "g"), to: newBot });
  if (oldB.name !== newB.name)
    rules.push({
      id: "name",
      re: new RegExp(`(?<![\\p{L}\\p{N}_@/.-])${esc(oldB.name)}(?![\\p{L}\\p{N}_-])`, "gu"),
      to: newB.name,
    });
  return rules;
}

export function applyRules(text, rules) {
  const counts = {};
  let out = text;
  for (const r of rules) {
    out = out.replace(r.re, () => {
      counts[r.id] = (counts[r.id] ?? 0) + 1;
      return r.to;
    });
  }
  return { out, counts };
}

/** brand.ts is rewritten structurally (taglines are not name-derived). */
function patchBrandTs(src, newB, flags) {
  let s = src;
  const set = (k, v) => {
    s = s.replace(new RegExp(`^(\\s{2}${k}:\\s*)"[^"]*"`, "m"), (_, p) => `${p}"${v}"`);
  };
  set("name", newB.name);
  set("domain", newB.domain);
  set("slug", newB.slug);
  set("bundleId", newB.bundleId);
  if (flags["tagline-tr"]) set("tagline_tr", flags["tagline-tr"]);
  if (flags["tagline-en"]) set("tagline_en", flags["tagline-en"]);
  return s;
}

// ------------------------------------------------------------------ assets
const COPIES = [
  // [from (design/brand), to, mode]
  ["favicon.svg", "apps/web/public/favicon.svg"],
  ["lockup-horizontal.svg", "apps/web/public/brand/lockup.svg"],
  ["lockup-horizontal-on-dark.svg", "apps/web/public/brand/lockup-on-dark.svg"],
  ["mark.svg", "apps/web/public/brand/mark.svg"],
  ["png/icon-192.png", "apps/web/public/icon-192.png"],
  ["png/icon-512.png", "apps/web/public/icon-512.png"],
  ["png/apple-touch-icon-180.png", "apps/web/public/apple-touch-icon.png"],
  ["png/app-icon-1024.png", "apps/mobile/assets/images/icon.png", "flatten"],
  ["png/android-adaptive-foreground-1024.png", "apps/mobile/assets/images/adaptive-foreground.png"],
  ["png/android-adaptive-background-1024.png", "apps/mobile/assets/images/adaptive-background.png"],
  ["png/android-adaptive-monochrome-1024.png", "apps/mobile/assets/images/adaptive-monochrome.png"],
  ["png/favicon-48.png", "apps/mobile/assets/images/favicon.png"],
  ["png/splash-mark-on-light-1024.png", "apps/mobile/assets/images/splash-light.png"],
  ["png/splash-mark-on-dark-1024.png", "apps/mobile/assets/images/splash-dark.png"],
];

async function regenerateAssets(root, log) {
  const script = path.join(root, "scripts/build-brand-assets.mjs");
  if (!fs.existsSync(script)) return log("assets: scripts/build-brand-assets.mjs missing, skipped");
  const r = spawnSync(process.execPath, [script], { cwd: root, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`build-brand-assets failed:\n${r.stderr || r.stdout}`);
  log(`assets: regenerated design/brand (${(r.stdout || "").trim().split("\n").pop()})`);
  const req = createRequire(path.join(root, "package.json"));
  let sharp = null;
  try {
    sharp = req("sharp");
  } catch {
    log("assets: sharp not installed, iOS icon is copied without alpha flattening (install deps)");
  }
  let n = 0;
  for (const [from, to, mode] of COPIES) {
    const src = path.join(root, "design/brand", from);
    const dst = path.join(root, to);
    if (!fs.existsSync(src) || !fs.existsSync(path.dirname(dst))) continue;
    if (mode === "flatten" && sharp) {
      // The App Store rejects icons with an alpha channel.
      await sharp(src).flatten({ background: "#ffffff" }).removeAlpha().png().toFile(`${dst}.tmp`);
      fs.renameSync(`${dst}.tmp`, dst);
    } else fs.copyFileSync(src, dst);
    n++;
  }
  log(`assets: synced ${n} files into apps/web/public and apps/mobile/assets/images`);
}

// ------------------------------------------------------------------ main
export async function run(argv, { log = console.log } = {}) {
  const { name, flags } = parseArgs(argv);
  if (flags.help || !name) {
    log(HELP);
    return { code: flags.help ? 0 : 2 };
  }
  const root = path.resolve(flags.root ?? path.join(HERE, ".."));
  const dry = !!flags["dry-run"];
  const oldB = readBrand(root);
  const a = ascii(name);
  const newB = {
    name: name.trim(),
    domain: (flags.domain ?? (oldB.name === name.trim() ? oldB.domain : `${a}.example`)).toLowerCase(),
    slug: flags.slug ?? (oldB.name === name.trim() ? oldB.slug : `${a}-kktc`),
    bundleId: flags["bundle-id"] ?? (oldB.name === name.trim() ? oldB.bundleId : `app.${a}kktc.mobile`),
  };
  validate(newB);
  if (!flags.domain && oldB.name !== newB.name)
    log(`note: no --domain given, using placeholder ${newB.domain} (set the real one with --domain)`);
  if (!flags["bundle-id"] && oldB.name !== newB.name)
    log(`note: no --bundle-id given, using placeholder ${newB.bundleId} (real ids: docs/RELEASE.md)`);

  const rules = buildRules(oldB, newB);
  const brandRel = "packages/shared/src/brand.ts";
  const changes = [];
  const warnings = [];
  const seen = new Set();
  for (const r of ROOTS) {
    for (const rel of walk(root, r)) {
      const relPosix = rel.split(path.sep).join("/");
      if (seen.has(relPosix)) continue;
      seen.add(relPosix);
      const abs = path.join(root, rel);
      const text = fs.readFileSync(abs, "utf8");
      let next;
      let counts;
      if (relPosix === brandRel) {
        next = patchBrandTs(text, newB, flags);
        // socials contain the old domain: swap them too
        ({ out: next, counts } = applyRules(
          next,
          rules.filter((x) => x.id === "domain" || x.id === "x-handle"),
        ));
      } else ({ out: next, counts } = applyRules(text, rules));
      if (next !== text) {
        changes.push({ rel: relPosix, counts, next });
        const suffixed = next
          .split("\n")
          .filter((l) => l.includes(`${newB.name}’`) || l.includes(`${newB.name}'`));
        if (
          suffixed.length &&
          (relPosix.endsWith(".md") || relPosix.endsWith(".json") || relPosix.endsWith(".ts"))
        )
          warnings.push(
            `${relPosix}: ${suffixed.length} line(s) with "${newB.name}’<suffix>" (check Turkish suffix harmony)`,
          );
      }
    }
  }
  const tagChange = (flags["tagline-tr"] || flags["tagline-en"]) && !changes.some((c) => c.rel === brandRel);
  if (tagChange) {
    const abs = path.join(root, brandRel);
    const text = fs.readFileSync(abs, "utf8");
    const next = patchBrandTs(text, newB, flags);
    if (next !== text) changes.push({ rel: brandRel, counts: { tagline: 1 }, next });
  }

  for (const c of changes) log(`${dry ? "would change" : "changed"}  ${c.rel}  ${JSON.stringify(c.counts)}`);
  for (const w of warnings) log(`warning: ${w}`);
  if (!changes.length) log("nothing to change in text files (already renamed).");
  if (!dry) for (const c of changes) fs.writeFileSync(path.join(root, c.rel), c.next);

  let assets = false;
  if (!flags["skip-assets"] && !dry && changes.length > 0) {
    await regenerateAssets(root, log);
    assets = true;
  } else if (dry && !flags["skip-assets"])
    log("dry run: brand assets would be regenerated (scripts/build-brand-assets.mjs)");
  log(
    `${dry ? "DRY RUN " : ""}${oldB.name} -> ${newB.name} | ${oldB.domain} -> ${newB.domain} | ${oldB.bundleId} -> ${newB.bundleId} | ${changes.length} file(s)`,
  );
  if (!dry && changes.length)
    log(
      "next: pnpm lint && pnpm typecheck && pnpm test; real store ids, domain and legal placeholders: docs/RELEASE.md",
    );
  return { code: 0, files: changes.map((c) => c.rel), warnings, assets, old: oldB, next: newB };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run(process.argv.slice(2)).then(
    (r) => process.exit(r.code),
    (e) => {
      console.error(`rename-brand: ${e.message}`);
      process.exit(1);
    },
  );
}
