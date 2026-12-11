# Deployment

Target: one small Linux VPS (2 vCPU / 4 GB RAM is enough to start; SQLite + in-process jobs, no external database or queue) running Docker Compose: **Caddy** (TLS) in front of **web** (Next.js 16) and **api** (Fastify 5 + SQLite). Everything lives in `deploy/`.

Status: the files were written and statically linted (`node deploy/lint-deploy.mjs`) and the built API and web artifacts were smoke-tested outside Docker. **`docker build` was never run** (Docker is not installed on the machine that produced these files): expect to fix small things on the first build and tell us.

## 1. Files

| File | Purpose |
| --- | --- |
| `deploy/docker/api.Dockerfile` | multi-stage: prod `node_modules` (python3/make/g++ for better-sqlite3), tsup build, slim runtime, user `node`, healthcheck, Node 24.12.0 pinned |
| `deploy/docker/web.Dockerfile` | multi-stage Next standalone build; **`ADA_API_URL` and `NEXT_PUBLIC_*` are build args** (Next bakes rewrites at build time) |
| `deploy/docker/api-entrypoint.sh` | refreshes catalog source files in the sources volume, never overwrites `user.json` |
| `deploy/docker-compose.yml` | caddy + web + api, healthchecks, named volumes, only Caddy publishes ports, `no-new-privileges`, `cap_drop: ALL`, log rotation |
| `deploy/Caddyfile` | automatic HTTPS, `www` to apex redirect, `api.<domain>` for the mobile apps, cache headers, short links never cached, `/v1/admin` blocked on the public API host |
| `deploy/.env.production.example` | every variable with comments |
| `deploy/well-known/*` | iOS/Android deep-link verification templates (rendered from env by Caddy) |
| `deploy/backup-db.sh` | online SQLite backup, keeps 14 |
| `deploy/smoke.mjs` | smoke test of built API (+web) |
| `deploy/lint-deploy.mjs` | offline lint of all of the above |
| `deploy/fill-legal.mjs` | fills `{{PLACEHOLDER}}` fields of `docs/legal/*.md` |
| `.github/workflows/{ci,docker,mobile-release}.yml` | CI, image build/push, manual EAS release |

## 2. First deployment

1. **Server**: Ubuntu 24.04 LTS (or similar), Docker Engine + compose plugin, firewall allowing 22, 80, 443 (UDP 443 for HTTP/3). Add swap if RAM < 4 GB (the web image build needs about 2 GB).
2. **DNS**: A (and AAAA) records for `@`, `www` and `api` pointing to the server. Caddy needs them to exist before it can get certificates.
3. **Code**: `git clone` the repository to `/opt/ada` (or copy it).
4. **Configuration**:
   ```sh
   cd /opt/ada
   cp deploy/.env.production.example deploy/.env.production
   chmod 600 deploy/.env.production
   # edit: ADA_DOMAIN, ACME_EMAIL and every "change-me" secret (openssl rand -hex 32)
   ```
   Keep `ADA_DRY_RUN_SOCIAL=true` until the social accounts are verified (`docs/SOCIAL.md`).
5. **Legal texts**: `cp deploy/legal-values.example.json deploy/legal-values.json`, fill it, `node deploy/fill-legal.mjs deploy/legal-values.json`, then `node deploy/fill-legal.mjs --check` must list nothing. The web image bakes these texts at build time (`apps/web/scripts/build-legal.mjs`), so fill them **before** `up --build`, and rebuild the web image after each legal edit.
6. **Start**:
   ```sh
   docker compose -f deploy/docker-compose.yml --env-file deploy/.env.production up -d --build
   docker compose -f deploy/docker-compose.yml --env-file deploy/.env.production ps
   docker compose -f deploy/docker-compose.yml --env-file deploy/.env.production logs -f api
   ```
   With `ADA_INGEST_ON_BOOT=true` the first boot pulls the real sources (about 80 s). Afterwards set it to `false` (jobs run on their schedule) and `up -d` again.
7. **Verify**:
   ```sh
   curl -sI https://<domain>/ | head -5
   curl -s https://api.<domain>/ready
   node deploy/smoke.mjs --api-url https://api.<domain> --web-url https://<domain>
   ```
8. **Admin**: open `https://<domain>/admin`, log in with `ADA_ADMIN_TOKEN`. Add sources and decide AI per source (`docs/OWNER-GUIDE.tr.md`).
9. **Search engines**: submit `https://<domain>/sitemaps/index.xml` (check the exact URL in `https://<domain>/robots.txt`) in Google Search Console and Bing Webmaster; set `ADA_INDEXNOW_KEY` for instant pings.

## 3. Updating

```sh
cd /opt/ada && git pull
docker compose -f deploy/docker-compose.yml --env-file deploy/.env.production up -d --build
```
SQLite migrations run automatically at API start (drizzle, `apps/api/drizzle`). Take a backup first (section 5).
Changing the domain or `ADA_API_URL` needs a rebuild of the web image (build args).

## 4. Volumes and what they hold

| Volume | Path in container | Content | Back up? |
| --- | --- | --- | --- |
| `ada-db` | `/data` | `ada.db` (+ WAL): stories, devices, analytics, settings, audit log | **yes, daily** |
| `ada-sources` | `/app/apps/api/data/sources` | catalog JSON (refreshed on every start) and `user.json` (sources you added) | yes (tiny) |
| `ada-cache` | `/cache` | image proxy and social card caches | no (rebuilt) |
| `caddy-data` | `/data` (caddy) | TLS certificates and ACME account | yes (avoids rate limits) |

## 5. Backups, monitoring, operations

- **Backup**: `deploy/backup-db.sh` makes a consistent online copy (SQLite backup API) into `backups/` and keeps 14. Cron: `15 3 * * * cd /opt/ada && deploy/backup-db.sh >> /var/log/ada-backup.log 2>&1`. **Copy `backups/` off the server** (rclone/rsync to another provider); a backup on the same disk is not a backup. Restore: stop api, `gunzip -c backups/ada-X.db.gz > ada.db`, copy into the volume (`docker run --rm -v ada_ada-db:/data -v $PWD:/in alpine cp /in/ada.db /data/ada.db`), start api.
- **Monitoring**: external uptime check on `https://<domain>/healthz` (Caddy) and `https://api.<domain>/ready` (API + DB); alert by e-mail/Telegram (UptimeRobot, BetterStack free tiers). In the app: admin > Panel (Dashboard) shows job status and ingestion runs.
- **Logs**: `docker compose logs`; JSON (pino) with request ids; rotated at 10 MB x 5 per container.
- **Disk**: image cache is capped (`ADA_IMG_CACHE_MAX_MB`, default 512). The DB grows with stories; analytics raw events are pruned after 90 days.
- **Secrets**: only in `deploy/.env.production` (mode 600, never committed). Rotating `ADA_IMAGE_SECRET` invalidates cached image URLs (harmless); rotating `ADA_SESSION_SECRET` logs admins out.
- **Single instance**: the scheduler and SQLite are designed for ONE api container. Do not scale it horizontally.

## 6. Without Docker (PM2/systemd)

```sh
corepack enable && pnpm install --frozen-lockfile
ADA_API_URL=http://127.0.0.1:4000 NEXT_PUBLIC_SITE_URL=https://<domain> pnpm build   # builds api + web (and mobile has no build step)
# api:  cd apps/api && node --env-file=../../.env dist/server.js
# web:  cd apps/web/.next/standalone/apps/web && PORT=3000 HOSTNAME=127.0.0.1 node server.js   (copy .next/static and public next to it)
```
**Known issue**: a bare `node dist/server.js` looks for sources in `<repo>/data/sources`, not `apps/api/data/sources` (docs/REQUESTS.md "release -> ingest/api owner"); work around with `ln -s apps/api/data data` in the repo root until it is fixed. The Docker image already does this.

## 7. Hosting notes for KKTC

- Latency from KKTC to a Frankfurt/Istanbul VPS is fine for this workload; a Turkish/KKTC datacentre is not required, but the privacy policy must name the hosting provider and region (`HOSTING_PROVIDER`, `HOSTING_REGION` in `legal-values.json`).
- Put Cloudflare (free) in front only after the site works without it: set the proxy to "DNS only" while Caddy obtains certificates, never cache `/l/*` (short links) or `/v1/admin/*`, and keep "Always HTTPS" on.
- Local time zone for display is `Europe/Nicosia` in code; the server clock can stay UTC.

## 8. CI

`.github/workflows/ci.yml`: lint, color/logical-property checks, typecheck, tests (`pnpm test` + `pnpm test:scripts`), deployment lint, build of api and web, smoke test of the built artifacts, mobile web+native export and `expo config` for the three variants. `docker.yml` builds both images (and pushes them to GHCR from `main`/tags). `mobile-release.yml` is a manual EAS build/submit (needs `EXPO_TOKEN`). The workflows were parsed as YAML but never executed on GitHub.
