#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

show_help() {
  cat <<'EOF'
Usage: scripts/pg-backup.sh [options]

Creates a compressed PostgreSQL custom-format dump (.dump) and a SHA-256 checksum
(.dump.sha256), then prunes older backups past retention.

Options:
  -h, --help    Show this help message and exit

Environment variables:
  BACKUP_DIR             Output directory (default: <repo>/backups)
  BACKUP_RETENTION_DAYS  Days to keep old edunor_*.dump files (default: 14, 0 disables)
  DATABASE_URL           PostgreSQL connection URL (fallback: read from server/.env)
  COMPOSE_FILE           Docker Compose file (default: <repo>/docker-compose.staging.yml)
  POSTGRES_USER          Postgres user for Docker fallback (default: edunor)
  POSTGRES_DB            Postgres database for Docker fallback (default: edunor)
  USE_DOCKER_PG          Set to 1 to force pg_dump inside the Docker Compose postgres service
EOF
}

for arg in "$@"; do
  case "$arg" in
    -h|--help)
      show_help
      exit 0
      ;;
    *)
      echo "Unknown option: $arg" >&2
      show_help >&2
      exit 1
      ;;
  esac
done

BACKUP_DIR="${BACKUP_DIR:-${REPO_ROOT}/backups}"
BACKUP_RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
COMPOSE_FILE="${COMPOSE_FILE:-${REPO_ROOT}/docker-compose.staging.yml}"
POSTGRES_USER="${POSTGRES_USER:-edunor}"
POSTGRES_DB="${POSTGRES_DB:-edunor}"
USE_DOCKER_PG="${USE_DOCKER_PG:-0}"

# Safely extract DATABASE_URL from server/.env without executing arbitrary shell code.
if [[ -z "${DATABASE_URL:-}" && -f "${REPO_ROOT}/server/.env" ]]; then
  db_line="$(grep -E '^[[:space:]]*DATABASE_URL=' "${REPO_ROOT}/server/.env" | tail -n 1 || true)"
  if [[ -n "$db_line" ]]; then
    db_val="${db_line#*=}"
    db_val="${db_val#"${db_val%%[![:space:]]*}"}"
    db_val="${db_val%"${db_val##*[![:space:]]}"}"
    if [[ ( "$db_val" == \"*\" && "$db_val" == *\" ) || ( "$db_val" == \'*\' && "$db_val" == *\' ) ]]; then
      db_val="${db_val:1:${#db_val}-2}"
    fi
    DATABASE_URL="$db_val"
  fi
fi

mkdir -p "$BACKUP_DIR"
TIMESTAMP="$(date -u +%Y%m%d_%H%M%S)"
OUT_FILE="${BACKUP_DIR}/edunor_${TIMESTAMP}.dump"

cleanup_on_fail() {
  if [[ -f "$OUT_FILE" && ! -s "$OUT_FILE" ]]; then
    rm -f "$OUT_FILE"
  fi
}
trap cleanup_on_fail ERR

if [[ "$USE_DOCKER_PG" != "1" ]] && command -v pg_dump >/dev/null 2>&1 && [[ -n "${DATABASE_URL:-}" ]]; then
  echo "Creating backup via pg_dump -> ${OUT_FILE}"
  pg_dump --format=custom --no-owner --no-acl --file="$OUT_FILE" "$DATABASE_URL"
elif command -v docker >/dev/null 2>&1 && [[ -f "$COMPOSE_FILE" ]] && docker compose -f "$COMPOSE_FILE" ps --status running --services 2>/dev/null | grep -qx 'postgres'; then
  echo "Creating backup via docker compose postgres service -> ${OUT_FILE}"
  docker compose -f "$COMPOSE_FILE" exec -T postgres \
    pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner --no-acl \
    > "$OUT_FILE"
else
  rm -f "$OUT_FILE"
  echo "Error: Could not run PostgreSQL backup." >&2
  echo "Either install pg_dump and set DATABASE_URL (or server/.env), or start the postgres service via docker compose -f ${COMPOSE_FILE} up -d postgres." >&2
  exit 1
fi

if [[ ! -s "$OUT_FILE" ]]; then
  rm -f "$OUT_FILE"
  echo "Error: Backup file was empty and has been removed." >&2
  exit 1
fi

CHECKSUM_FILE="${OUT_FILE}.sha256"
if command -v sha256sum >/dev/null 2>&1; then
  (cd "$BACKUP_DIR" && sha256sum "$(basename "$OUT_FILE")") > "$CHECKSUM_FILE"
elif command -v shasum >/dev/null 2>&1; then
  (cd "$BACKUP_DIR" && shasum -a 256 "$(basename "$OUT_FILE")") > "$CHECKSUM_FILE"
else
  echo "Warning: neither sha256sum nor shasum found; skipping checksum file." >&2
fi

if [[ "$BACKUP_RETENTION_DAYS" =~ ^[1-9][0-9]*$ ]]; then
  find "$BACKUP_DIR" -maxdepth 1 -type f \( -name 'edunor_*.dump' -o -name 'edunor_*.dump.sha256' \) -mtime +"$BACKUP_RETENTION_DAYS" -delete
fi

SIZE_HUMAN="$(du -h "$OUT_FILE" | cut -f1)"
echo "Backup complete: ${OUT_FILE} (${SIZE_HUMAN})"
if [[ -f "$CHECKSUM_FILE" ]]; then
  echo "Checksum saved:  ${CHECKSUM_FILE}"
fi
