# syntax=docker/dockerfile:1.7

ARG NODE_VERSION=26

# ---- deps: install dependencies (layer cached on the lockfile) -------------------
FROM node:${NODE_VERSION}-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --no-audit --no-fund

# ---- build: self-contained server bundle + client assets -------------------------
FROM deps AS build
COPY . .
RUN npm run build

# ---- runtime: bundle + SQL migrations + zero-dependency srvx server only ---------
# The server bundle inlines every npm dependency (React, Mantine SSR, drizzle,
# postgres.js…), so no node_modules install is needed here.
FROM node:${NODE_VERSION}-alpine AS runtime

ENV NODE_ENV=production \
    PORT=3000 \
    STORAGE_ROOT=/data \
    MIGRATIONS_DIR=/app/drizzle

WORKDIR /app

RUN apk add --no-cache tini \
 && mkdir -p /data \
 && chown node:node /data

# app files stay root-owned (read-only for the app user); only /data is writable
COPY --from=build /app/dist ./dist
COPY --from=build /app/drizzle ./drizzle
COPY --from=build /app/node_modules/srvx ./node_modules/srvx

USER node

# Files are stored as-is (unencrypted, real names and folders): mount a host dir here.
VOLUME ["/data"]
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" >/dev/null || exit 1

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "node_modules/srvx/bin/srvx.mjs", "--prod", "-s", "../client", "dist/server/index.js"]
