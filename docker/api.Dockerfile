FROM node:22-bookworm-slim
WORKDIR /app

# Build tools for better-sqlite3 in case no prebuilt binary matches
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY api/ ./api/

ENV NODE_ENV=production \
    DB_PATH=/data/articles.db
VOLUME /data
EXPOSE 3001
CMD ["node", "api/server.mjs"]
