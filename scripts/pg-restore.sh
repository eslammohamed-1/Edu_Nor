#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

show_help() {
  cat <<'EOF'
Usage: scripts/pg-restore.sh [--yes] <dump-file>

Restores a PostgreSQL custom-format dump created by scripts/pg-backup.sh.
Verifies <dump-file>.sha256 if present before modifying the database.

Options:
  --yes         Skip the interactive confirmation prompt
  -h, --help    Show this help message and exit

Environment variables:
  DATABASE_URL   PostgreSQL connection URL (fallback: read from server/.env)
  COMPOSE_FILE   Docker Compose file (default: <repo>/docker-compose.staging.yml)
  POSTGRES_USER  Postgres user for Docker fallback (default: edunor)
  POSTGRES_DB    Postgres database for Docker fallback (default: edunor)
  USE_DOCKER_PG  Set to 1 to force pg_restore inside the Docker Compose postgres service
EOF
}

ASSUME_YES=0
DUMP_FILE=""

for arg in "$@"; do
  case "$arg" in
    -h|--help)
      show_help
      exit 0
      ;;
    --yes)
      ASSUME_YES=1
      ;;
    -*)
      echo "Unknown option: $arg" >&2
      show_help >&2
      exit 1
      ;;
    *)
      if [[ -n "$DUMP_FILE" ]]; then
        echo "Error: Only one dump file may be specified." >&2
        show_help >&2
        exit 1
      fi
      DUMP_FILE="$arg"
      ;;
  esac
done

if [[ -z "$DUMP_FILE" ]]; then
  echo "Error: Missing <dump-file> argument." >&2
  show_help >&2
  exit 1
fi

if [[ ! -f "$DUMP_FILE" || ! -s "$DUMP_FILE" ]]; then
  echo "Error: Dump file does not exist or is empty: $DUMP_FILE" >&2
  exit 1
fi

COMPOSE_FILE="${COMPOSE_FILE:-${REPO_ROOT}/docker-compose.staging.yml}"
POSTGRES_USER="${POSTGRES_USER:-edunor}"
POSTGRES_DB="${POSTGRES_DB:-edunor}"
USE_DOCKER_PG="${USE_DOCKER_PG:-0}"

CHECKSUM_FILE="${DUMP_FILE}.sha256"
if [[ -f "$CHECKSUM_FILE" ]]; then
  echo "Verifying checksum from ${CHECKSUM_FILE}..."
  DUMP_DIR="$(cd "$(dirname "$DUMP_FILE")" && pwd)"
  CHECKSUM_ABS="$(cd "$(dirname "$CHECKSUM_FILE")" && pwd)/$(basename "$CHECKSUM_FILE")"
  if command -v sha256sum >/dev/null 2>&1; then
    (cd "$DUMP_DIR" && sha256sum -c "$CHECKSUM_ABS")
  elif command -v shasum >/dev/null 2>&1; then
    (cd "$DUMP_DIR" && shasum -a 256 -c "$CHECKSUM_ABS")
  else
    echo "Error: Checksum file exists but neither sha256sum nor shasum is installed." >&2
    exit 1
  fi
fi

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

if [[ "$ASSUME_YES" -ne 1 ]]; then
  echo "WARNING: Restoring '${DUMP_FILE}' will overwrite existing objects in the target database."
  read -r -p "Type RESTORE to continue: " confirm
  if [[ "$confirm" != "RESTORE" ]]; then
    echo "Restore cancelled."
    exit 1
  fi
fi

if [[ "$USE_DOCKER_PG" != "1" ]] && command -v pg_restore >/dev/null 2>&1 && [[ -n "${DATABASE_URL:-}" ]]; then
  echo "Restoring via pg_restore -> DATABASE_URL"
  pg_restore --clean --if-exists --no-owner --no-acl --dbname="$DATABASE_URL" "$DUMP_FILE"
elif command -v docker >/dev/null 2>&1 && [[ -f "$COMPOSE_FILE" ]] && docker compose -f "$COMPOSE_FILE" ps --status running --services 2>/dev/null | grep -qx 'postgres'; then
  echo "Restoring via docker compose postgres service (${POSTGRES_DB})"
  docker compose -f "$COMPOSE_FILE" exec -T postgres \
    pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner --no-acl \
    < "$DUMP_FILE"
else
  echo "Error: Could not run PostgreSQL restore." >&2
  echo "Either install pg_restore and set DATABASE_URL (or server/.env), or start the postgres service via docker compose -f ${COMPOSE_FILE} up -d postgres." >&2
  exit 1
fi

echo "Restore complete from: ${DUMP_FILE}"
