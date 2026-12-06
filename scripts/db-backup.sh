#!/usr/bin/env bash
# Back up the database to a file, or restore it from one.
#
#   scripts/db-backup.sh backup [FILE]
#   scripts/db-backup.sh restore FILE [--yes]
#
# Where it connects:
#   - DATABASE_URL set in the environment (.env is not read): uses pg_dump and
#     psql on this machine. Their version must be at least the server's (the
#     Compose stack runs PostgreSQL 18), or pg_dump refuses with a version
#     mismatch. The URL is passed through PGDATABASE, not on the command line.
#   - otherwise: runs them inside the "db" service of the Docker Compose stack,
#     as POSTGRES_USER on POSTGRES_DB from the container (the stack must be
#     running: docker compose up -d db).
#
# Relative FILE paths are relative to your current directory. Backup files are
# created readable by the owner only.
#
# Backups are gzip-compressed plain SQL. The default file is
# backups/stock-YYYYMMDD-HHMMSS.sql.gz (the backups/ directory is git-ignored).
# Restore replaces the existing tables and runs in one transaction, so a failed
# restore leaves the database unchanged. Pass --yes to skip the confirmation.

set -euo pipefail

# Absolute paths, so nothing depends on the caller's working directory.
self=$(cd "$(dirname "$0")" && pwd)/$(basename "$0")
root=$(dirname "$(dirname "$self")")

usage() {
  sed -n '2,/^$/p' "$self" | sed '$d' | sed 's/^# \{0,1\}//'
  exit "${1:-1}"
}

# run_pg TOOL ARGS... runs a PostgreSQL client tool against the target database.
# Standard input and output pass through, so it works in pipes.
run_pg() {
  local tool=$1
  shift
  if [[ -n "${DATABASE_URL:-}" ]]; then
    # libpq accepts a connection string as the database name. Using the
    # environment keeps the password out of the process list.
    PGDATABASE="$DATABASE_URL" "$tool" "$@"
  else
    # -T: no TTY, so output is safe to pipe. Credentials come from the container.
    docker compose --project-directory "$root" exec -T db \
      sh -c 'tool=$1; shift; exec "$tool" "$@" -U "$POSTGRES_USER" -d "$POSTGRES_DB"' sh "$tool" "$@"
  fi
}

backup() {
  local file=${1:-$root/backups/stock-$(date +%Y%m%d-%H%M%S).sql.gz}
  umask 077 # the dump holds all product and stock data
  mkdir -p "$(dirname "$file")"

  # Write to a temp file first so a failed dump never leaves a truncated backup.
  local tmp="$file.partial"
  trap 'rm -f "$tmp"' EXIT

  run_pg pg_dump --clean --if-exists --no-owner --no-privileges | gzip > "$tmp"
  gzip -t "$tmp"
  mv "$tmp" "$file"
  trap - EXIT

  echo "Backup written to $file ($(wc -c < "$file" | tr -d ' ') bytes)"
}

restore() {
  local file="" yes=0 arg
  for arg in "$@"; do
    case "$arg" in
      --yes) yes=1 ;;
      -*) echo "error: unknown option: $arg" >&2; usage ;;
      *) [[ -z "$file" ]] || { echo "error: more than one file given" >&2; usage; }
         file=$arg ;;
    esac
  done
  [[ -n "$file" ]] || usage
  [[ -f "$file" ]] || { echo "error: no such file: $file" >&2; exit 1; }
  gzip -t "$file" 2>/dev/null || { echo "error: $file is not a valid .gz file" >&2; exit 1; }

  if (( ! yes )); then
    echo "This replaces the current data in the database with the contents of $file."
    read -r -p "Type 'restore' to continue: " answer || answer=""
    [[ "$answer" == "restore" ]] || { echo "Aborted."; exit 1; }
  fi

  gzip -dc "$file" | run_pg psql --quiet --single-transaction --set ON_ERROR_STOP=1 --output /dev/null
  echo "Restored from $file"
}

case "${1:-}" in
  backup)  shift; backup "$@" ;;
  restore) shift; restore "$@" ;;
  -h|--help|help) usage 0 ;;
  *) usage ;;
esac
