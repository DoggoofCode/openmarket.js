#!/usr/bin/env bash
set -euo pipefail

# ─── Config ───────────────────────────────────────────────────────────────────
SERVER="webserver"
SERVER_PATH="/srv/openmarket"
DOMAIN="demo.vedjaggi.com"
PM2_APP="openmarket-api"
# ──────────────────────────────────────────────────────────────────────────────

# Secrets (CLOUDFLARE_API_TOKEN) come from .env
if [ -f .env ]; then set -a; source .env; set +a; fi
: "${CLOUDFLARE_API_TOKEN:?CLOUDFLARE_API_TOKEN must be set in .env}"

GREEN="\033[0;32m"
YELLOW="\033[1;33m"
RED="\033[0;31m"
RESET="\033[0m"

ok()   { echo -e "${GREEN}✓ $1${RESET}"; }
warn() { echo -e "${YELLOW}! $1${RESET}"; }
fail() { echo -e "${RED}✗ $1${RESET}"; exit 1; }
step() { echo -e "\n${YELLOW}▶ $1${RESET}"; }

# ─── 1. Build ─────────────────────────────────────────────────────────────────
step "Building frontend"
npm run build
ok "Build complete (dist/)"

# ─── 2. Sync dist to server ───────────────────────────────────────────────────
step "Syncing dist/ to ${SERVER}:${SERVER_PATH}/dist"
rsync -az --delete dist/ "${SERVER}:${SERVER_PATH}/dist/"
ok "dist/ synced"

# ─── 3. Sync API server files ─────────────────────────────────────────────────
step "Syncing API server files"
rsync -az \
  api/ \
  "${SERVER}:${SERVER_PATH}/api/"
rsync -az \
  package.json package-lock.json \
  "${SERVER}:${SERVER_PATH}/"
ok "API files synced"

# ─── 4. Install deps and restart PM2 on server ────────────────────────────────
step "Installing dependencies and restarting API server"
ssh "${SERVER}" bash << EOF
  set -e
  cd ${SERVER_PATH}
  npm install --omit=dev --silent
  pm2 restart ${PM2_APP} || pm2 start api/server.mjs --name ${PM2_APP}
  pm2 save
EOF
ok "API server restarted"

# ─── 5. Health checks ─────────────────────────────────────────────────────────
step "Running health checks"

# Give the server a moment to settle
sleep 2

# Check the frontend loads
HTTP_STATUS=$(curl -s -o /dev/null -w "%{http_code}" "https://${DOMAIN}/")
if [ "$HTTP_STATUS" = "200" ]; then
  ok "Frontend (/) → ${HTTP_STATUS}"
else
  warn "Frontend (/) → ${HTTP_STATUS} (expected 200)"
fi

# Check 404 page
STATUS_404=$(curl -s -o /dev/null -w "%{http_code}" "https://${DOMAIN}/does-not-exist")
if [ "$STATUS_404" = "404" ]; then
  ok "404 page → ${STATUS_404}"
else
  warn "404 page → ${STATUS_404} (expected 404)"
fi

# Check API is responding
API_STATUS=$(curl -s -o /dev/null -w "%{http_code}" "https://${DOMAIN}/api/quote/AAPL")
if [ "$API_STATUS" = "200" ]; then
  ok "API (/api/quote/AAPL) → ${API_STATUS}"
else
  warn "API (/api/quote/AAPL) → ${API_STATUS} (expected 200)"
fi

curl -X POST "https://api.cloudflare.com/client/v4/zones/30e679b0823aa7050b6406147731ffa1/purge_cache" \
  -H "Authorization: Bearer ${CLOUDFLARE_API_TOKEN}" \
  -H "Content-Type: application/json" \
  --data '{"purge_everything":true}'

ok "All Caches Purged"

echo -e "\n${GREEN}Deploy complete → https://${DOMAIN}${RESET}\n"
