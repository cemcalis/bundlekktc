#!/usr/bin/env node
/**
 * Offline lint of the deployment files (used when Docker is not available, and in CI before the image build):
 * Dockerfiles (pinned Node 24, non-root runtime user, healthcheck, no ":latest"), compose YAML parses and references
 * existing files/services, Caddyfile braces balance and mention both sites, env example covers required secrets,
 * well-known templates are valid JSON once rendered.
 *   node deploy/lint-deploy.mjs
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const req = createRequire(path.join(root, "package.json"));
const problems = [];
const ok = [];
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const check = (cond, msg) => (cond ? ok.push(msg) : problems.push(msg));

for (const f of ["api", "web"]) {
  const p = `deploy/docker/${f}.Dockerfile`;
  const t = read(p);
  check(/ARG NODE_VERSION=24\.\d+\.\d+/.test(t), `${p}: Node 24 pinned to an exact version`);
  check(!/:latest\b/.test(t.replace(/\$\{[^}]*:latest[^}]*\}/g, "")), `${p}: no :latest base image`);
  check((t.match(/^FROM /gm) ?? []).length >= 3, `${p}: multi-stage`);
  check(/^USER node$/m.test(t), `${p}: runs as non-root user`);
  check(/^HEALTHCHECK /m.test(t), `${p}: has HEALTHCHECK`);
  check(/--frozen-lockfile/.test(t), `${p}: frozen lockfile`);
  check(fs.existsSync(path.join(root, `deploy/docker/${f}.Dockerfile.dockerignore`)), `${p}: has .dockerignore`);
}
check(/ARG ADA_API_URL/.test(read("deploy/docker/web.Dockerfile")), "web.Dockerfile: ADA_API_URL is a build ARG");
check(/python3 make g\+\+/.test(read("deploy/docker/api.Dockerfile")), "api.Dockerfile: native build toolchain for better-sqlite3");

try {
  const YAML = req("yaml");
  const compose = YAML.parse(read("deploy/docker-compose.yml"));
  const names = Object.keys(compose.services ?? {});
  check(["api", "web", "caddy"].every((n) => names.includes(n)), "compose: api, web, caddy services");
  check(
    names.every((n) => compose.services[n].healthcheck || n === "caddy" || compose.services[n].build),
    "compose: healthchecks",
  );
  const published = names.filter((n) => compose.services[n].ports?.length);
  check(published.length === 1 && published[0] === "caddy", "compose: only caddy publishes ports");
  check(Object.keys(compose.volumes ?? {}).length >= 4, "compose: named volumes for db/cache/sources/caddy");
  for (const n of ["api", "web"]) {
    const df = compose.services[n].build?.dockerfile;
    check(!!df && fs.existsSync(path.join(root, "deploy", "..", df)), `compose: ${n} dockerfile exists`);
  }
} catch (e) {
  problems.push(`compose: ${e.message}`);
}

const caddy = read("deploy/Caddyfile");
check((caddy.match(/\{/g) ?? []).length === (caddy.match(/\}/g) ?? []).length, "Caddyfile: balanced braces");
check(/www\.\{\$ADA_DOMAIN\}/.test(caddy) && /redir/.test(caddy), "Caddyfile: www redirect");
check(/api\.\{\$ADA_DOMAIN\}/.test(caddy), "Caddyfile: api subdomain");
check(/immutable/.test(caddy) && /no-store|\/l\//.test(caddy), "Caddyfile: cache rules and /l/ short links routed to the API");

const env = read("deploy/.env.production.example");
for (const k of ["ADA_DOMAIN", "ACME_EMAIL", "ADA_ADMIN_TOKEN", "ADA_SESSION_SECRET", "ADA_IMAGE_SECRET", "ADA_ANALYTICS_SECRET", "APPLE_TEAM_ID", "ANDROID_SHA256_FINGERPRINT"])
  check(new RegExp(`^${k}=`, "m").test(env), `.env.production.example: ${k}`);
check(/^ADA_DRY_RUN_SOCIAL=true/m.test(env), ".env.production.example: social dry-run is the default");

for (const f of ["apple-app-site-association", "assetlinks.json"]) {
  try {
    JSON.parse(read(`deploy/well-known/${f}`).replace(/\{\{env "[A-Z_0-9]+"\}\}/g, "X"));
    ok.push(`well-known/${f}: valid JSON template`);
  } catch (e) {
    problems.push(`well-known/${f}: ${e.message}`);
  }
}

console.log(ok.map((m) => `ok   ${m}`).join("\n"));
if (problems.length) {
  console.error(problems.map((m) => `FAIL ${m}`).join("\n"));
  process.exit(1);
}
console.log(`\n${ok.length} checks passed (static lint only: Docker itself was not run).`);
