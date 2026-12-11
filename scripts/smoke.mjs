#!/usr/bin/env node
// End-to-end smoke test: spawns API + web on random ports (5000-5999) against a temp database, then checks
// ~25 URLs for status, <h1>, JSON-LD, crawler files, and (headless Chrome --dump-dom) hydration console errors.
//   pnpm smoke                 builds web into apps/web/.next-smoke, runs everything, exits 1 on any failure
//   pnpm smoke -- --no-build   reuse an existing .next-smoke (the API origin is baked into the build, so pin the
//                              ports with ADA_SMOKE_API_PORT / ADA_SMOKE_WEB_PORT to match the earlier run)
//   pnpm smoke -- --no-browser skip the Chrome checks;  --keep keeps the temp dir (logs, database)
// Everything is stopped and removed at the end. Never touches apps/api/data/ada.db or ports 3000/4000/4100/8081.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = new Set(process.argv.slice(2));
const CHROME = process.env.CHROME_BIN ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const TOKEN = "smoke-admin-token-0123456789";
const tmp = join(ROOT, ".tmp", `smoke-${process.pid}`);
const children = [];
const results = [];
const t0 = Date.now();

const log = (m) => console.log(`[smoke ${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`);
function record(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  ${detail}` : ""}`);
}

async function freePort() {
  for (let i = 0; i < 50; i++) {
    const port = 5000 + Math.floor(Math.random() * 1000);
    const ok = await new Promise((res) => {
      const s = createServer();
      s.once("error", () => res(false));
      s.listen(port, "127.0.0.1", () => s.close(() => res(true)));
    });
    if (ok) return port;
  }
  throw new Error("no free port in 5000-5999");
}

function start(name, cmd, argv, opts) {
  const out = [];
  const p = spawn(cmd, argv, { ...opts, stdio: ["ignore", "pipe", "pipe"] });
  p.stdout.on("data", (d) => out.push(String(d)));
  p.stderr.on("data", (d) => out.push(String(d)));
  p.on("error", (e) => out.push(`\n[spawn error ${e.message}]\n`));
  p.on("exit", (c) => out.push(`\n[exit ${c}]\n`));
  children.push({ name, p, out });
  return { p, out };
}

async function stopAll() {
  for (const c of children) {
    try {
      c.p.kill("SIGTERM");
    } catch {}
  }
  await new Promise((r) => setTimeout(r, 800));
  for (const c of children) {
    try {
      c.p.kill("SIGKILL");
    } catch {}
  }
  mkdirSync(tmp, { recursive: true });
  for (const c of children) writeFileSync(join(tmp, `${c.name}.log`), c.out.join(""));
}

async function waitFor(url, ms, what) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const r = await fetch(url);
      if (r.status < 500) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`${what} did not come up in ${ms / 1000}s`);
}

const decode = (s) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(Number.parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)));

function jsonLd(html) {
  const out = [];
  for (const m of html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const v = JSON.parse(m[1]);
      for (const n of Array.isArray(v) ? v : (v["@graph"] ?? [v])) out.push(n);
    } catch {
      out.push({ "@type": "INVALID_JSON" });
    }
  }
  return out;
}
const types = (nodes) => nodes.flatMap((n) => (Array.isArray(n["@type"]) ? n["@type"] : [n["@type"]]));

async function checkPage(web, spec) {
  const { path, h1 = true, ld = [], status = 200, redirect = false, contains = [] } = spec;
  const url = path.startsWith("http") ? path : web + path;
  let res;
  try {
    res = await fetch(url, {
      redirect: redirect ? "manual" : "follow",
      headers: { "accept-language": "tr" },
    });
  } catch (e) {
    return record(path, false, `fetch failed: ${e.message}`);
  }
  const problems = [];
  if (res.status !== status) problems.push(`status ${res.status} != ${status}`);
  const text = await res.text();
  if (res.status === 200 || status !== 200) {
    if (h1 && status === 200 && !/<h1[\s>]/i.test(text)) problems.push("no <h1>");
    if (ld.length) {
      const have = types(jsonLd(text));
      for (const t of ld)
        if (!have.includes(t)) problems.push(`JSON-LD ${t} missing (have ${have.join(",") || "none"})`);
      if (have.includes("INVALID_JSON")) problems.push("invalid JSON-LD");
    }
    for (const c of contains) if (!text.includes(c)) problems.push(`missing "${c}"`);
  }
  record(
    path,
    problems.length === 0,
    problems.join("; ") || `${res.status} ${(text.length / 1024).toFixed(0)}kB`,
  );
  return text;
}

function chromeCheck(web, path, wantH1 = true) {
  const r = spawnSync(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--enable-logging=stderr",
      "--v=0",
      "--virtual-time-budget=6000",
      "--dump-dom",
      web + path,
    ],
    { encoding: "utf8", timeout: 60_000, maxBuffer: 64 * 1024 * 1024 },
  );
  const bad = (r.stderr ?? "")
    .split("\n")
    .filter((l) => l.includes(":CONSOLE:"))
    .filter((l) =>
      /Uncaught|Failed to load resource|hydrat|TypeError|ReferenceError|Error:|Warning:|Refused to|CORS|net::ERR/i.test(
        l,
      ),
    )
    .map((l) => decode(l.replace(/^\[[^\]]*\]\s*/, "")).slice(0, 160));
  const dom = r.stdout ?? "";
  const problems = [];
  if (wantH1 && !/<h1[\s>]/i.test(dom)) problems.push("no <h1> in rendered DOM");
  if (dom.length < 2000) problems.push(`rendered DOM tiny (${dom.length} chars)`);
  if (bad.length)
    problems.push(`console: ${bad.slice(0, 2).join(" | ")}${bad.length > 2 ? ` (+${bad.length - 2})` : ""}`);
  record(`chrome ${path}`, problems.length === 0, problems.join("; ") || "no console errors");
}

async function main() {
  mkdirSync(tmp, { recursive: true });
  const apiPort = Number(process.env.ADA_SMOKE_API_PORT) || (await freePort());
  let webPort = Number(process.env.ADA_SMOKE_WEB_PORT) || (await freePort());
  while (webPort === apiPort) webPort = await freePort();
  const api = `http://127.0.0.1:${apiPort}`;
  const web = `http://127.0.0.1:${webPort}`;
  log(`api ${api}  web ${web}  tmp ${tmp}`);

  const baseEnv = {
    ...process.env,
    ADA_API_URL: api,
    ADA_PUBLIC_URL: web,
    ADA_WEB_DIST_DIR: ".next-smoke",
  };

  // ---- API on a temp database: boot runs migrations and seeds the demo data (empty dev database) ----
  const apiEnv = {
    ...baseEnv,
    NODE_ENV: "development",
    PORT: String(apiPort),
    HOST: "127.0.0.1",
    ADA_DB_PATH: join(tmp, "ada.db"),
    ADA_ADMIN_TOKEN: TOKEN,
    ADA_ELECTION_MODE: "true",
    ADA_INGEST_ENABLED: "false",
    ADA_SEED_DEMO_ON_EMPTY: "true",
    ADA_RATE_LIMIT_PER_MIN: "100000",
    ADA_DRY_RUN_SOCIAL: "true",
    LOG_LEVEL: "warn",
  };
  const apiDir = join(ROOT, "apps/api");
  start("api", join(ROOT, "node_modules/.bin/tsx"), ["src/server.ts"], { cwd: apiDir, env: apiEnv });
  await waitFor(`${api}/ready`, 60_000, "api");
  record("api boots on empty temp DB (migrate + seed)", true);

  const adminHeaders = { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" };
  const bulk = await fetch(`${api}/v1/admin/sources/bulk/enable-ai`, {
    method: "POST",
    headers: adminHeaders,
    body: "{}",
  });
  record("admin bulk enable AI", bulk.ok, `HTTP ${bulk.status}`);

  // ---- web (production build into .next-smoke; API origin is baked into the rewrites) ----
  const webDir = join(ROOT, "apps/web");
  const nextBin = join(ROOT, "node_modules/.bin/next");
  if (args.has("--no-build") && existsSync(join(webDir, ".next-smoke", "BUILD_ID")))
    log("reusing .next-smoke");
  else {
    log("building web (next build)...");
    const b = spawnSync(nextBin, ["build"], {
      cwd: webDir,
      env: baseEnv,
      encoding: "utf8",
      timeout: 280_000,
    });
    record(
      "web build",
      b.status === 0,
      b.status === 0
        ? ""
        : (b.stdout + b.stderr)
            .split("\n")
            .filter((l) => /error/i.test(l))
            .slice(0, 3)
            .join(" | "),
    );
    if (b.status !== 0) return;
  }
  // (no --hostname: with it next-intl redirects "/" to "/" in a loop)
  start("web", nextBin, ["start", "--port", String(webPort)], {
    cwd: webDir,
    env: baseEnv,
  });
  await waitFor(`${web}/`, 60_000, "web");

  // ---- discover real URLs from the API ----
  const home = await (await fetch(`${api}/v1/feed/home`)).json();
  const stories = home.sections.flatMap((s) => s.stories ?? []);
  const story = stories.find((s) => s.sourceCount >= 2) ?? stories[0];
  const detail = await (await fetch(`${api}/v1/stories/${story.shortId}`)).json();
  const articlePath = detail.leadArticlePath ?? detail.story?.leadArticlePath;
  const cfg = await (await fetch(`${api}/v1/config`)).json();
  const topic = cfg.topics?.[0]?.slug ?? "kktc";
  const source = story.sources?.[0]?.id ?? detail.sources?.[0]?.source?.id ?? "demo-gazete";
  const d = new Date();
  const ymd = `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}`;
  log(`story ${story.path}  article ${articlePath}`);

  console.log("\nPages");
  const page = (path, o = {}) => checkPage(web, { path, ...o });
  await page("/", { ld: ["WebSite", "NewsMediaOrganization"] });
  await page("/en", { ld: ["WebSite"] });
  await page("/gundem", { ld: ["BreadcrumbList"] });
  await page("/spor");
  await page("/siyaset");
  await page(story.path, { ld: ["NewsArticle", "BreadcrumbList"] });
  if (articlePath) await page(articlePath, { ld: ["BreadcrumbList"] });
  await page("/arama?q=kibris");
  await page("/ara?q=kibris"); // legacy target of the header form / SearchAction: redirects to /arama
  // feature, company and personal pages (parity-closer): all must render with an <h1>
  for (const p of [
    "/hakkimizda",
    "/iletisim",
    "/reklam",
    "/kisa",
    "/ozet",
    "/icerik-magazasi",
    "/benim-adam",
    "/ilgi-alanlari",
    "/oyunlar",
    "/oyunlar/kelime",
    "/okuyucu",
  ])
    await page(p);
  // every internal footer link resolves (no dead links in the chrome)
  const homeHtml = (await page("/")) ?? "";
  const footer = homeHtml.slice(homeHtml.lastIndexOf("<footer"));
  for (const href of new Set([...footer.matchAll(/href="(\/[a-z0-9\-/]*)"/g)].map((m) => m[1])).values())
    if (href !== "/" && !href.startsWith("/sitemaps")) await page(href, { h1: !/^\/(bot)$/.test(href) });
  const authorsJson = await checkPage(api, { path: "/v1/authors?limit=1", h1: false, contains: ["items"] });
  const authorKey = (() => {
    try {
      return JSON.parse(authorsJson ?? "{}").items?.[0]?.key;
    } catch {
      return undefined;
    }
  })();
  if (authorKey) await page(`/yazar/${authorKey}`);
  const rehber = await page("/rehber");
  for (const href of new Set(
    [...(rehber ?? "").matchAll(/href="(\/rehber\/[a-z0-9-]+)"/g)].map((m) => m[1]),
  ).values())
    await page(href);
  await page(`/konu/${topic}`);
  await page("/ilce/lefkosa");
  await page(`/kaynak/${source}`);
  await page(`/arsiv/${ymd}`);
  await page("/haber/yok-olmayan-haber-00000000", { status: 404, h1: false });
  await page("/admin/login", { h1: false });

  console.log("\nCrawler files and API");
  await page("/robots.txt", { h1: false, contains: ["Sitemap:"] });
  await page("/sitemaps/index.xml", { h1: false, contains: ["<sitemapindex"] });
  await page("/sitemaps/news.xml", { h1: false, contains: ["<urlset"] });
  await page("/sitemaps/pages.xml", { h1: false, contains: ["/hakkimizda", "/icerik-magazasi", "/oyunlar"] });
  await checkPage(api, { path: "/health", h1: false });
  await checkPage(api, { path: "/v1/config", h1: false, contains: ["electionBanner"] });
  const ov = await checkPage(api, { path: "/v1/services/overview?district=lefkosa", h1: false });
  void ov;
  const err = await fetch(`${api}/v1/feed/home?region=bogus`);
  record(
    "API validation error is 422 validation_failed",
    err.status === 422 && (await err.json()).error?.code === "validation_failed",
    `HTTP ${err.status}`,
  );

  if (!args.has("--no-browser") && existsSync(CHROME)) {
    console.log("\nBrowser (headless Chrome --dump-dom, hydration and console errors)");
    for (const p of ["/", story.path, "/gundem", "/rehber", "/arama?q=kibris", "/en"]) chromeCheck(web, p);
  } else log("browser checks skipped");
}

let failed = false;
try {
  await main();
} catch (e) {
  record("smoke run", false, String(e?.message ?? e));
}
await stopAll();
const bad = results.filter((r) => !r.ok);
failed = bad.length > 0;
console.log(
  `\nsmoke: ${results.length - bad.length}/${results.length} passed in ${((Date.now() - t0) / 1000).toFixed(0)}s`,
);
if (failed) console.log(`failed:\n${bad.map((b) => `  - ${b.name}: ${b.detail}`).join("\n")}\nlogs: ${tmp}`);
if (!failed && !args.has("--keep")) rmSync(tmp, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
