#!/usr/bin/env node
/**
 * Web release: deploy lint -> build api + web -> smoke the BUILT artifacts -> docker images (if Docker exists).
 *
 *   node scripts/release-web.mjs --domain adahaber.example [--tag 1.0.0] [--skip-docker] [--skip-smoke] [--push-prefix ghcr.io/me/ada]
 *   node scripts/release-web.mjs --check
 *
 * --domain is only used for the release summary and the compose hint: the public origin of web AND api is the RUNTIME env ADA_PUBLIC_URL (deploy/docker-compose.yml sets it from ADA_DOMAIN), not a build input. Without it the placeholder
 * brand domain is used and the script says so. Output: dist-release/web/release.json.
 * Without Docker on this machine the image step is SKIPPED and reported as skipped (never as passed).
 */
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { capture, has, log, parseArgs, readJson, root, run } from "./release-lib.mjs";

const args = parseArgs(process.argv.slice(2), { "skip-docker": "bool", "skip-smoke": "bool", check: "bool" });
const brandSrc = fs.readFileSync(path.join(root, "packages/shared/src/brand.ts"), "utf8");
const brandDomain = /domain:\s*"([^"]+)"/.exec(brandSrc)?.[1] ?? "";
const domain = args.domain ?? brandDomain;
const placeholder = /\.example$/.test(domain);
const tag = args.tag ?? readJson(path.join(root, "package.json")).version;
const prefix = args["push-prefix"] ?? "ada";
const docker = has("docker");

const port = await new Promise((res) => {
  const s = net.createServer();
  s.listen(0, "127.0.0.1", () => {
    const p = s.address().port;
    s.close(() => res(p));
  });
});
const apiUrl = `http://127.0.0.1:${port}`;

log("Plan");
console.log(
  `domain=${domain}${placeholder ? " (PLACEHOLDER: pass --domain <real domain> for a real release)" : ""}`,
);
console.log(
  `tag=${tag} docker=${docker ? capture("docker", ["--version"]).out : "NOT INSTALLED (image build will be skipped)"}`,
);
if (args.check) process.exit(0);

const steps = [];
const step = (name, status, detail = "") => steps.push({ name, status, detail });

log("1/4 deploy lint (Dockerfiles, compose, Caddy, env example)");
run("node", ["deploy/lint-deploy.mjs"]);
step("deploy-lint", "passed");

log("2/4 build api + web");
run("pnpm", ["--filter", "@ada/api", "build"]);
run("pnpm", ["--filter", "@ada/web", "build"], {
  env: { ADA_API_URL: apiUrl, NEXT_PUBLIC_SITE_URL: `https://${domain}` },
});
step("build", "passed");

if (args["skip-smoke"]) step("smoke", "skipped", "--skip-smoke");
else {
  log("3/4 smoke the built api + web (temp DB, never apps/api/data/ada.db)");
  run("node", ["deploy/smoke.mjs", "--web", "--api-port", String(port)]);
  step("smoke", "passed");
}

if (args["skip-docker"]) step("docker", "skipped", "--skip-docker");
else if (!docker)
  step(
    "docker",
    "skipped",
    "docker not installed on this machine; run this script on the VPS or in CI (.github/workflows/release-web.yml)",
  );
else {
  log("4/4 docker images");
  const common = ["build", "--build-arg", `NEXT_PUBLIC_SITE_URL=https://${domain}`];
  run("docker", [...common, "-f", "deploy/docker/api.Dockerfile", "-t", `${prefix}-api:${tag}`, "."]);
  run("docker", [
    ...common,
    "--build-arg",
    "ADA_API_URL=http://api:4000",
    "-f",
    "deploy/docker/web.Dockerfile",
    "-t",
    `${prefix}-web:${tag}`,
    ".",
  ]);
  step("docker", "passed", `${prefix}-api:${tag}, ${prefix}-web:${tag}`);
}

const out = path.join(root, "dist-release/web");
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(
  path.join(out, "release.json"),
  `${JSON.stringify({ tag, domain, placeholderDomain: placeholder, at: new Date().toISOString(), steps }, null, 2)}\n`,
);
log("Summary");
for (const s of steps) console.log(`${s.status.padEnd(8)} ${s.name}${s.detail ? `  ${s.detail}` : ""}`);
console.log("\nDeploy: docs/RELEASE-WEB.md");
