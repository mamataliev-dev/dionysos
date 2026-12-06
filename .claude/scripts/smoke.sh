#!/bin/bash
# Bring the stack up under a throwaway project name, check it, and take it down.
# Usage: smoke.sh COMPOSE_FILE NGINX_SERVICE NGINX_CONTAINER_PORT HEALTH_PATH DB_SERVICE
# Exit status: 0 all checks passed, 1 a check or cleanup failed, 2 refused to start.

usage() {
  echo "usage: smoke.sh COMPOSE_FILE NGINX_SERVICE NGINX_CONTAINER_PORT HEALTH_PATH DB_SERVICE" >&2
  exit 2
}

refuse() {
  echo "smoke: not started: $1" >&2
  exit 2
}

[ $# -eq 5 ] || usage
FILE=$1 WEB=$2 WEB_PORT=$3 HEALTH_PATH=$4 DB=$5

case "$HEALTH_PATH" in /*) ;; *) refuse "the health path must start with '/'." ;; esac
[ -f "$FILE" ] || refuse "compose file '$FILE' does not exist."
for tool in docker curl jq; do
  command -v "$tool" >/dev/null 2>&1 || refuse "$tool is not installed."
done

# The Bash hook cannot see inside scripts, so check the Docker target here.
case "${DOCKER_HOST:-}" in
  "" | unix://* | npipe://*) ;;
  *) [[ "$DOCKER_HOST" =~ ^tcp://(localhost|127\.0\.0\.1|\[::1\])(:[0-9]+)?/?$ ]] || refuse "DOCKER_HOST is not local." ;;
esac
if [ -z "${DOCKER_HOST:-}" ]; then
  endpoint=$(docker context inspect --format '{{.Endpoints.docker.Host}}' 2>/dev/null)
  case "$endpoint" in
    unix://* | npipe://*) ;;
    *) refuse "the current Docker context is not a local socket." ;;
  esac
fi
docker info >/dev/null 2>&1 || refuse "the Docker daemon is not running."

PROJECT=smoke-$RANDOM
compose() { docker compose -p "$PROJECT" -f "$FILE" "$@"; }

# Volumes that do not belong to the throwaway project (external, or with a fixed
# name) would let the smoke run write to development data. Only names are read
# from the resolved config; it is never printed.
config=$(compose config --format json 2>/dev/null) || refuse "'docker compose config' failed for '$FILE'. Run it with -q to see why."
shared=$(printf '%s' "$config" | jq -r --arg p "$PROJECT" '(.volumes // {}) | to_entries[] | select(.value.name != ($p + "_" + .key)) | .key') || refuse "could not read the compose config."
fixed=$(printf '%s' "$config" | jq -r '(.services // {}) | to_entries[] | select(.value.container_name != null) | .key') || refuse "could not read the compose config."
unset config
[ -z "$shared" ] || refuse "volumes shared across projects: $(printf '%s' "$shared" | tr '\n' ' '). The smoke run could change real data."
[ -z "$fixed" ] || refuse "services with a fixed container_name would collide with a running stack: $(printf '%s' "$fixed" | tr '\n' ' ')."

UP=SKIP HEALTH=SKIP READY=SKIP PAGE=SKIP PG=SKIP DOWN=SKIP
UP_NOTE="" HEALTH_NOTE="" READY_NOTE="" PAGE_NOTE="" PG_NOTE="" DOWN_NOTE=""
LOG=$(mktemp "${TMPDIR:-/tmp}/smoke.XXXXXX") || refuse "could not create a temporary file."

# A signal can fire the traps while a command's output is redirected to the log,
# so keep a copy of the real stdout for the report.
exec 3>&1

finish() {
  trap - EXIT
  trap '' HUP INT TERM # do not let a second Ctrl-C interrupt cleanup
  exec 1>&3 2>&3
  # --volumes is safe here: the check above refused any volume that is not scoped
  # to this throwaway project. '--rmi local' removes only the untagged images
  # Compose built for it.
  if compose down --remove-orphans --volumes --rmi local >"$LOG" 2>&1; then
    DOWN=PASS
  else
    DOWN=FAIL DOWN_NOTE="run: docker compose -p $PROJECT -f $FILE down"
  fi
  rm -f "$LOG"

  printf '\nSmoke test, project %s\n\n' "$PROJECT"
  printf '| Check | Result | Detail |\n|---|---|---|\n'
  printf '| compose up --build --wait | %s | %s |\n' "$UP" "$UP_NOTE"
  printf '| GET %s via %s | %s | %s |\n' "$HEALTH_PATH" "$WEB" "$HEALTH" "$HEALTH_NOTE"
  printf '| GET /api/readyz via %s | %s | %s |\n' "$WEB" "$READY" "$READY_NOTE"
  printf '| GET / via %s | %s | %s |\n' "$WEB" "$PAGE" "$PAGE_NOTE"
  printf '| pg_isready in %s | %s | %s |\n' "$DB" "$PG" "$PG_NOTE"
  printf '| compose down (volumes removed) | %s | %s |\n' "$DOWN" "$DOWN_NOTE"

  volumes=$(docker volume ls -q --filter "label=com.docker.compose.project=$PROJECT" 2>/dev/null)
  if [ -n "$volumes" ]; then
    printf '\nVolumes left behind (remove each with "docker volume rm NAME"):\n%s\n' "$volumes"
  fi

  if [ "$UP $HEALTH $READY $PAGE $PG $DOWN" = "PASS PASS PASS PASS PASS PASS" ]; then exit 0; fi
  exit 1
}
trap finish EXIT
trap 'exit 130' HUP INT TERM

if compose up --build --wait --wait-timeout "${SMOKE_WAIT_SECONDS:-180}" >"$LOG" 2>&1; then
  UP=PASS
else
  UP=FAIL UP_NOTE="see output above"
  # Env file parse errors quote file contents, so never echo those.
  if grep -Eiq 'failed to read|env[ _-]?file|\.env([^A-Za-z]|$)' "$LOG"; then
    echo "compose up failed while loading an env file. Output withheld because it can quote file contents."
  else
    tail -n 20 "$LOG"
  fi
  exit 1
fi

address=$(compose port "$WEB" "$WEB_PORT" 2>/dev/null | head -n 1)
port=${address##*:}
case "${address%:*}" in
  0.0.0.0 | 127.0.0.1 | "[::]" | "[::1]" | ::) local_port=$port ;;
  *) local_port="" ;;
esac

# check_path NAME PATH: GET the path through nginx; sets NAME to PASS or FAIL and NAME_NOTE.
# /api/readyz fails unless the API, its database and the tables are ready (so it catches a broken
# migrate or api service); "/" fails unless the web service answers through nginx.
check_path() {
  local name=$1 path=$2 code result=FAIL
  if [ -z "$local_port" ]; then
    printf -v "$name" FAIL
    printf -v "${name}_NOTE" 'no locally published port for %s:%s' "$WEB" "$WEB_PORT"
    return
  fi
  code=$(curl --noproxy '*' -s -o /dev/null -w '%{http_code}' --max-time 10 "http://127.0.0.1:$local_port$path")
  case "$code" in 2??) result=PASS ;; esac
  printf -v "$name" '%s' "$result"
  printf -v "${name}_NOTE" 'HTTP %s' "$code"
}
check_path HEALTH "$HEALTH_PATH"
check_path READY /api/readyz
check_path PAGE /

if compose exec -T "$DB" pg_isready >"$LOG" 2>&1; then PG=PASS; else PG=FAIL; fi

exit 0 # finish() sets the real status
