#!/usr/bin/env node
/**
 * Smoke test against BUILT artifacts (CI and pre-deploy): starts apps/api/dist/server.js on a free port with a throwaway
 * SQLite file and the demo dataset, optionally apps/web standalone, and checks the user-visible contract.
 *
 *   pnpm --filter @ada/api build && pnpm --filter @ada/web build && node deploy/smoke.mjs --web
 *   node deploy/smoke.mjs --web --api-port 5481   # web built with ADA_API_URL=http://127.0.0.1:5481
 *   node deploy/smoke.mjs --api-url https://api.example.com --web-url https://example.com   # against a live deploy
 *
 * Exit code 1 on any failed check. Never touches apps/api/data/ada.db (temp DB under the OS temp dir).
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : undefined);

const freePort = () =>
  new Promise((res, rej) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => res(port));
    });
    s.on("error", rej);
  });

const children = [];
const results = [];
const record = (name, pass, detail = "") => {
  results.push({ name, pass });
  console.log(`${pass ? "ok  " : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
};
async function waitFor(url, ms = 60_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(3000) });
      if (r.status < 500) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}
function start(cmd, argv, env, cwd, label) {
  const p = spawn(cmd, argv, { cwd, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
  let buf = "";
  p.stdout.on("data", (d) => (buf = (buf + d).slice(-4000)));
  p.stderr.on("data", (d) => (buf = (buf + d).slice(-4000)));
  p.on("exit", (c) => c && c !== 143 && console.error(`[${label}] exited ${c}\n${buf}`));
  children.push(p);
  return p;
}
const stopAll = () => children.forEach((c) => c.kill("SIGTERM"));
process.on("exit", stopAll);

let apiUrl = opt("api-url");
let webUrl = opt("web-url");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ada-smoke-"));

if (!apiUrl) {
  const dist = path.join(root, "apps/api/dist/server.js");
  if (!fs.existsSync(dist)) {
    console.error("apps/api/dist/server.js missing: run `pnpm --filter @ada/api build` first");
    process.exit(2);
  }
  // --api-port must equal the ADA_API_URL port the web build was made with (Next bakes rewrites at build time).
  const port = Number(opt("api-port")) || (await freePort());
  apiUrl = `http://127.0.0.1:${port}`;
  start(
    process.execPath,
    ["dist/server.js"],
    {
      NODE_ENV: "production",
      HOST: "127.0.0.1",
      PORT: String(port),
      ADA_DB_PATH: path.join(tmp, "ada.db"),
      ADA_IMG_CACHE_DIR: path.join(tmp, "img"),
      ADA_SOCIAL_CACHE_DIR: path.join(tmp, "social"),
      ADA_SEED_DEMO_ON_EMPTY: "true",
      ADA_INGEST_ENABLED: "false",
      ADA_INGEST_ON_BOOT: "false",
      ADA_DRY_RUN_SOCIAL: "true",
      ADA_ANALYTICS_SECRET: "smoke-analytics-secret-0123456789",
      ADA_IMAGE_SECRET: "smoke-image-secret-0123456789",
      ADA_PUBLIC_URL: "http://localhost:3000",
    },
    path.join(root, "apps/api"),
    "api",
  );
}
// The site origin is a RUNTIME env of the web server (ADA_PUBLIC_URL), never baked into the build.
const SMOKE_PUBLIC = "https://smoke.ada.example";
if (!webUrl && flag("web")) {
  const server = path.join(root, "apps/web/.next/standalone/apps/web/server.js");
  if (!fs.existsSync(server)) {
    console.error("web standalone build missing: run `ADA_API_URL=<api> pnpm --filter @ada/web build` first");
    process.exit(2);
  }
  const port = await freePort();
  webUrl = `http://127.0.0.1:${port}`;
  start(
    process.execPath,
    ["server.js"],
    // HOSTNAME=0.0.0.0 like production: a loopback HOSTNAME makes next-intl redirect "/" to "/" in a loop (307).
    { NODE_ENV: "production", PORT: String(port), HOSTNAME: "0.0.0.0", ADA_API_URL: apiUrl, ADA_PUBLIC_URL: SMOKE_PUBLIC },
    path.dirname(server),
    "web",
  );
}

const apiUp = await waitFor(`${apiUrl}/health`);
record("api /health reachable", apiUp);
if (apiUp) {
  const j = async (p) => {
    const r = await fetch(apiUrl + p, { signal: AbortSignal.timeout(15_000) });
    return { r, body: await r.json().catch(() => null) };
  };
  const ready = await j("/ready");
  record("api /ready", ready.r.ok, JSON.stringify(ready.body));
  const cfg = await j("/v1/config");
  record("api /v1/config has brand", cfg.r.ok && typeof cfg.body?.brand?.name === "string", cfg.body?.brand?.name);
  const home = await j("/v1/feed/home");
  record("api /v1/feed/home 200 + ETag/Cache-Control", home.r.ok && !!home.r.headers.get("cache-control"), home.r.headers.get("cache-control") ?? "");
  const search = await j("/v1/search?q=kibris");
  record("api /v1/search", search.r.ok);
  const robots = await fetch(`${apiUrl}/v1/seo/robots.txt`);
  const rt = await robots.text();
  record("api robots.txt lists a sitemap", robots.ok && /sitemap/i.test(rt));
  const bad = await j("/v1/does-not-exist");
  record("api unknown route is a JSON 404", bad.r.status === 404 && !!bad.body?.error);
}

if (webUrl) {
  const webUp = await waitFor(`${webUrl}/`);
  record("web / reachable", webUp);
  if (webUp) {
    const html = async (p) => {
      const r = await fetch(webUrl + p, { redirect: "manual", signal: AbortSignal.timeout(20_000) });
      return { r, text: await r.text() };
    };
    const tr = await html("/");
    record("web / renders Turkish html lang=tr", tr.r.ok && /<html[^>]*lang="tr"/.test(tr.text));
    record("web / has canonical + hreflang + JSON-LD", /rel="canonical"/.test(tr.text) && /hreflang=/i.test(tr.text) && /application\/ld\+json/.test(tr.text));
    if (flag("web")) record("web canonical uses runtime ADA_PUBLIC_URL", tr.text.includes(`rel="canonical" href="${SMOKE_PUBLIC}`), "");
    const en = await html("/en");
    record("web /en renders html lang=en", en.r.ok && /<html[^>]*lang="en"/.test(en.text));
    const ar = await html("/ar");
    record("web /ar is RTL", ar.r.ok && /<html[^>]*dir="rtl"/.test(ar.text) && /<html[^>]*lang="ar"/.test(ar.text));
    const nf = await html("/bu-sayfa-yok-12345");
    record("web unknown page is a real 404", nf.r.status === 404, String(nf.r.status));
    const rb = await html("/robots.txt");
    record("web /robots.txt", rb.r.ok && /User-agent/i.test(rb.text));
    const sm = await html("/sitemaps/index.xml");
    record("web /sitemaps/index.xml", sm.r.ok && /<sitemapindex/.test(sm.text), String(sm.r.status));
    const ph = await fetch(`${webUrl}/api/health`).catch(() => null);
    record("web /api/* proxies to the API", !!ph && ph.ok);
  }
}

stopAll();
fs.rmSync(tmp, { recursive: true, force: true });
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
