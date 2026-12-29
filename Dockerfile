# syntax=docker/dockerfile:1
# Dependencies are plain JavaScript, so they are installed once on the build platform
# and copied into the image of every target architecture.
FROM --platform=$BUILDPLATFORM node:26-alpine AS manifests
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/
COPY apps/updater/package.json apps/updater/
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
COPY packages/domain/package.json packages/domain/
COPY packages/importers/package.json packages/importers/
COPY packages/sync/package.json packages/sync/

FROM manifests AS web-build
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts --no-audit --no-fund
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/web apps/web
RUN npm run build

FROM manifests AS server-deps
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
  --workspace @fit-track/server --workspace @fit-track/contracts --workspace @fit-track/domain \
  --workspace @fit-track/sync

FROM node:26-alpine AS server
WORKDIR /app
COPY --from=server-deps /app ./
COPY packages/contracts/src packages/contracts/src
COPY packages/domain/src packages/domain/src
COPY packages/sync/src packages/sync/src
COPY apps/server/src apps/server/src
COPY apps/server/migrations apps/server/migrations
ARG APP_VERSION=dev
ENV NODE_ENV=production APP_VERSION=$APP_VERSION
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "apps/server/src/main.ts"]

FROM manifests AS updater-deps
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
  --workspace @fit-track/updater --workspace @fit-track/contracts

# Runs as root, because it needs the Docker socket.
FROM node:26-alpine AS updater
WORKDIR /app
COPY --from=updater-deps /app ./
COPY packages/contracts/src packages/contracts/src
COPY apps/updater/src apps/updater/src
ARG APP_VERSION=dev
ENV NODE_ENV=production APP_VERSION=$APP_VERSION
EXPOSE 3001
HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3001/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "apps/updater/src/main.ts"]

FROM caddy:2-alpine AS web
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=web-build /app/apps/web/dist /srv
EXPOSE 80
HEALTHCHECK --interval=10s --timeout=5s --start-period=10s --retries=3 \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1/"]
