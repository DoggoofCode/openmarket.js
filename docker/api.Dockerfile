# Build stage: compile native deps (better-sqlite3) with full toolchain
FROM node:22-bookworm-slim AS deps
WORKDIR /app

# Build tools for better-sqlite3 in case no prebuilt binary matches
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Runtime stage: no toolchain, just node + production node_modules
FROM node:22-bookworm-slim
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY api/ ./api/

ENV NODE_ENV=production \
    DB_PATH=/data/articles.db
# Pre-create so named volumes inherit node ownership
RUN mkdir /data && chown node:node /data
VOLUME /data
EXPOSE 3001
USER node
CMD ["node", "api/server.mjs"]
