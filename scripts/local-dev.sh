#!/usr/bin/env bash
# Prepare local MVP dependencies: Postgres + MinIO, migrations, seed.
# Usage from repo root: ./scripts/local-dev.sh  OR  npm run local:dev
set -e

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo "==> Starting Postgres + MinIO (Docker)..."
npm run db:up

echo "==> Waiting for Postgres to accept connections..."
for i in $(seq 1 30); do
  if docker compose -f server/docker-compose.yml exec -T postgres pg_isready -U edunor -d edunor >/dev/null 2>&1; then
    break
  fi
  if [ "$i" -eq 30 ]; then
    echo "ERROR: Postgres did not become ready within 30s."
    echo "Check: docker compose -f server/docker-compose.yml ps"
    exit 1
  fi
  sleep 1
done

echo "==> Running Prisma migrations..."
npm run db:migrate --prefix server

echo "==> Seeding database..."
npm run db:seed --prefix server

cat <<'EOF'

Local dependencies are ready.

Next — terminal 1:
  npm run dev:server

Next — terminal 2:
  npm run dev:app

Ensure env files exist:
  cp server/.env.example server/.env
  cp app/.env.example app/.env.local

Frontend:  http://localhost:5173
API:       http://localhost:3001
Ready:     http://localhost:3001/ready
Health:    http://localhost:3001/health
Swagger:   http://localhost:3001/documentation

Super admin (after seed): superadmin@edunor.local / see SUPER_ADMIN_PASSWORD in server/.env

EOF
