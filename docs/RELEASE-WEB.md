# Release: Web (independent of iOS and Android)

The website is `apps/web` (Next.js) behind Caddy, talking to `apps/api` (Fastify + SQLite). It ships as two Docker images. The mobile apps never need to be rebuilt for a web release, and the reverse.
Full server walk-through and operations: `docs/DEPLOYMENT.md`. This page is the release checklist.

## 1. Accounts and costs (monthly, approximate, verify before buying)

| Need | Why | Cost |
| --- | --- | --- |
| Domain (.com / .com.tr / .net) | public address, TLS, deep links | about 10-15 USD per year |
| VPS, Ubuntu 24.04, 2 vCPU, 4 GB RAM, 40 GB disk (Hetzner, DigitalOcean, Contabo, ...) | runs Caddy + web + api | 5-12 USD |
| GitHub account (optional) | CI + GHCR images (`release-web.yml`) | free |
| Cloudflare (optional, later) | DNS/CDN/DDoS | free |
| Anthropic API key (optional) | AI summaries; capped by `ADA_AI_DAILY_BUDGET_USD` | usage based |

No Apple/Google/Expo account is needed for the web.

## 2. One command (build + smoke + images)

```sh
pnpm release:web -- --domain <your-domain> --tag 1.0.0
```
Runs: deploy lint, build api and web, smoke test of the BUILT artifacts on temp ports and a temp DB, then `docker build` of both images when Docker exists (otherwise that step is reported as skipped). Result summary: `dist-release/web/release.json`. `pnpm release:web -- --check` prints the plan only.
Flags: `--skip-docker`, `--skip-smoke`, `--push-prefix ghcr.io/<user>/ada`.

The public origin is NOT a build input: web and api read `ADA_PUBLIC_URL` at runtime (compose sets it from `ADA_DOMAIN`), so one image works for any domain. Public contact addresses for `/iletisim` and `/reklam` are runtime env too: `ADA_CONTACT_EMAIL` (and optional `ADA_ADS_EMAIL`, `ADA_PRIVACY_EMAIL`) in `deploy/.env.production`; empty shows a short "will be added" note instead of a mailto.
Boot order inside the api container: migrate SQLite, FTS, (demo seed only if `ADA_SEED_DEMO_ON_EMPTY=true`). The games word lists (`apps/api/data/games/*.json`) are bundled at build time; `pnpm --filter @ada/api build` and `dev` run `check:data` and stop with a clear message if one is missing.
Running the standalone web server by hand: use `HOSTNAME=0.0.0.0` (as compose does). A loopback `HOSTNAME` makes next-intl answer `/` with a 307 to `/` forever.

## 3. Deploy

First time (details in DEPLOYMENT.md section 2):
```sh
ssh root@<vps>
git clone <repo> /opt/ada && cd /opt/ada
cp deploy/.env.production.example deploy/.env.production && chmod 600 deploy/.env.production   # ADA_DOMAIN, ACME_EMAIL, every change-me secret
cp deploy/legal-values.example.json deploy/legal-values.json   # fill, then:
node deploy/fill-legal.mjs deploy/legal-values.json && node deploy/fill-legal.mjs --check
docker compose -f deploy/docker-compose.yml --env-file deploy/.env.production up -d --build
```
DNS first: A/AAAA for `@`, `www`, `api`. Open ports 22, 80, 443 (and UDP 443).

Update:
```sh
cd /opt/ada && deploy/backup-db.sh && git pull --ff-only
docker compose -f deploy/docker-compose.yml --env-file deploy/.env.production up -d --build
```
GitHub Actions alternative: `Release Web` workflow (manual): inputs domain + tag, pushes images to GHCR, optional SSH deploy (secrets `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`, `DEPLOY_PATH`).

## 4. Post-deploy checks

```sh
curl -sI https://<domain>/ | head -3
curl -s https://api.<domain>/ready
node deploy/smoke.mjs --api-url https://api.<domain> --web-url https://<domain>
curl -s https://<domain>/.well-known/assetlinks.json | head -c 200    # needs ANDROID_PACKAGE + ANDROID_SHA256_FINGERPRINT in .env.production
curl -s https://<domain>/.well-known/apple-app-site-association | head -c 200   # needs APPLE_TEAM_ID + IOS_BUNDLE_ID
```
Review checklist: legal pages have no `{{PLACEHOLDER}}`; `/robots.txt` and the sitemap show the real domain; light and dark both render; `/admin` login works with `ADA_ADMIN_TOKEN`; uptime monitor on `/healthz` and `/ready`; backup cron + off-server copy; submit the sitemap to Google Search Console and Bing.
Keep `ADA_DRY_RUN_SOCIAL=true` until social accounts are verified.

## 5. Rollback

Images are tagged with the release tag. Rolling back code: `git checkout <previous-tag>` then `up -d --build`, or with registry images set `ADA_IMAGE_PREFIX`/`ADA_IMAGE_TAG` to the previous tag and `up -d`. The SQLite schema migrates forward only: restore the pre-update backup (DEPLOYMENT.md section 5) if a release changed the schema and must be undone.

## 6. What was verified where (honest, 2026-12-01, clean copy + `pnpm install --frozen-lockfile`)

Verified: `pnpm build` (api + web), `pnpm typecheck`, `pnpm lint` (0 errors), `pnpm check:colors`, `pnpm test` (149 shared + 64 mobile + 113 web + 1009 api = 1335), `pnpm smoke` (86/86), `node deploy/lint-deploy.mjs` (37 checks), `node scripts/release-web.mjs --domain <d> --skip-docker`, and `node deploy/smoke.mjs --web --api-port <p>` against the built api (`dist`) and the built web standalone server in production mode (17/17: /health, /ready, /v1/config, feed, search, /, /en, /ar RTL, 404, /robots.txt, /sitemaps/index.xml, /api proxy, canonical from runtime `ADA_PUBLIC_URL`).
NOT verified (no Docker, hadolint or Caddy binary on the build machine): `docker build`, `docker compose up`, Caddy config parse and certificate issuance, GHCR push, SSH deploy. `deploy/lint-deploy.mjs` checks the Dockerfiles, compose, Caddyfile and env example statically only. Expect small fixes on the first real build; on the VPS run `docker compose ... config` and `docker run --rm -v ./deploy/Caddyfile:/etc/caddy/Caddyfile caddy:2 caddy validate --config /etc/caddy/Caddyfile` first.
