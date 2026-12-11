# syntax=docker/dockerfile:1.7
# Ada API image. Build context = REPOSITORY ROOT:
#   docker build -f deploy/docker/api.Dockerfile -t ada-api .
# Multi-stage: deps (prod node_modules, native modules compiled) + build (tsup bundle) -> slim non-root runtime.
ARG NODE_VERSION=24.12.0

FROM node:${NODE_VERSION}-bookworm-slim AS base
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    CI=true \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable && corepack prepare pnpm@10.27.0 --activate
WORKDIR /app

# Workspace manifests only, so the install layer is cached until dependencies change.
FROM base AS manifests
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/mobile/package.json apps/mobile/
COPY packages/shared/package.json packages/shared/
COPY packages/design-tokens/package.json packages/design-tokens/

# Production dependencies. better-sqlite3 compiles with node-gyp if no prebuilt binary matches; sharp ships
# prebuilt linux binaries as optional packages (glibc, matches bookworm).
FROM manifests AS deps
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ ca-certificates \
 && rm -rf /var/lib/apt/lists/*
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --prod --filter "@ada/api..."

FROM manifests AS build
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ ca-certificates \
 && rm -rf /var/lib/apt/lists/*
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter "@ada/api..."
COPY packages packages
COPY apps/api apps/api
RUN pnpm --filter @ada/api build

FROM node:${NODE_VERSION}-bookworm-slim AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=4000 \
    ADA_DB_PATH=/data/ada.db \
    ADA_IMG_CACHE_DIR=/cache/img \
    ADA_SOCIAL_CACHE_DIR=/cache/social \
    ADA_SEED_DEMO_ON_EMPTY=false
WORKDIR /app
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/apps/api/dist ./apps/api/dist
COPY --chown=node:node apps/api/package.json ./apps/api/package.json
COPY --chown=node:node apps/api/drizzle ./apps/api/drizzle
COPY --chown=node:node apps/api/data ./apps/api/data
COPY --chown=node:node deploy/docker/api-entrypoint.sh /usr/local/bin/api-entrypoint.sh
# Catalog copy used by the entrypoint to refresh a volume-mounted data/sources (user.json is never overwritten).
RUN mkdir -p /opt/ada /data /cache \
 && cp -R /app/apps/api/data/sources /opt/ada/sources-catalog \
 && rm -f /app/apps/api/data/*.db* \
 # WORKAROUND (docs/REQUESTS.md "release -> ingest/api"): tsup puts shared chunks directly in dist/, where
 # new URL("../../../data/...", import.meta.url) resolves to /app/data. Keep both locations valid.
 && ln -s /app/apps/api/data /app/data \
 && chmod +x /usr/local/bin/api-entrypoint.sh \
 && chown -R node:node /data /cache /opt/ada /app/apps/api/data
USER node
WORKDIR /app/apps/api
EXPOSE 4000
VOLUME ["/data", "/cache"]
HEALTHCHECK --interval=15s --timeout=4s --start-period=30s --retries=4 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
ENTRYPOINT ["/usr/local/bin/api-entrypoint.sh"]
CMD ["node", "dist/server.js"]
