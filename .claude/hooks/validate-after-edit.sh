#!/bin/bash
# PostToolUse (Edit|Write|MultiEdit): lint the edited file.
#
# The edit has already happened, so nothing can be blocked. Problems go back to
# Claude as {"decision":"block","reason":...} with exit 0. Notes such as a
# missing linter go back as hookSpecificOutput.additionalContext.

HOOK_DIR=$(cd "$(dirname "$0")" && pwd) || exit 0
# shellcheck source=lib/common.sh
. "$HOOK_DIR/lib/common.sh" || exit 0

MAX_LINES=20
MAX_CHARS=2000
NGINX_IMAGE=${NGINX_LINT_IMAGE:-nginx:alpine}

if ! command -v jq >/dev/null 2>&1; then
  echo "validate-after-edit: jq is not installed, so the edited file was not validated." >&2
  exit 2 # on PostToolUse this only shows stderr to Claude
fi

INPUT=$(cat)
FILE=$(printf '%s' "$INPUT" | jq -er '.tool_input.file_path | strings | select(length > 0)' 2>/dev/null) || {
  echo "validate-after-edit: could not parse the hook input, so nothing was validated." >&2
  exit 2
}

note() {
  jq -n --arg msg "validate-after-edit: $1" \
    '{hookSpecificOutput: {hookEventName: "PostToolUse", additionalContext: $msg}}'
  exit 0
}

report() {
  local tool=$1 output=$2
  output=$(printf '%s' "$output" | head -n "$MAX_LINES" | cut -c1-300)
  output=${output:0:$MAX_CHARS}
  jq -n --arg reason "$tool found problems in $FILE. Fix them:
$output" '{decision: "block", reason: $reason}'
  exit 0
}

need() {
  command -v "$1" >/dev/null 2>&1 || note "skipped, $1 is not installed ($FILE not checked)."
}

lint() {
  local tool=$1 output
  shift
  output=$("$@" 2>&1) || report "$tool" "$output"
  exit 0
}

[ -f "$FILE" ] || exit 0
# Linter output can quote file contents, so never lint a secret file.
is_secret_path "$FILE" && exit 0

check_compose() {
  need docker
  docker compose version >/dev/null 2>&1 || note "skipped, the docker compose plugin is not available ($FILE not checked)."
  # Keep real values out of the output: do not load .env for interpolation or
  # read service env_file contents.
  local args output
  args=(compose --env-file /dev/null -f "$FILE" config -q)
  if docker compose config --help 2>/dev/null | grep -q -- '--no-env-resolution'; then
    args[${#args[@]}]=--no-env-resolution
  fi
  if ! output=$(docker "${args[@]}" 2>&1); then
    # Despite the flags above, Compose can still parse an env_file, and its
    # parse errors quote the offending line. Never forward those.
    if printf '%s' "$output" | grep -Eiq 'failed to read|env[ _-]?file|\.env([^A-Za-z]|$)'; then
      report "docker compose config" "Compose could not load an env file. Details are withheld because they can quote its contents. Check that each env_file exists, and ask the user to check its syntax."
    fi
    case "$output" in
      *"required variable"*) note "compose check inconclusive: $FILE requires variables, and .env is deliberately not loaded." ;;
    esac
    # Unset-variable warnings are expected without .env.
    report "docker compose config" "$(printf '%s\n' "$output" | grep -v 'variable is not set')"
  fi
  exit 0
}

check_nginx() {
  need docker
  docker info >/dev/null 2>&1 || note "skipped nginx -t, the Docker daemon is not running ($FILE not checked)."
  docker image inspect "$NGINX_IMAGE" >/dev/null 2>&1 ||
    note "skipped nginx -t, image $NGINX_IMAGE is not available locally (run: docker pull $NGINX_IMAGE)."

  local target=/etc/nginx/conf.d/default.conf
  if grep -Eq '^[[:space:]]*(events|http)[[:space:]]*\{' "$FILE"; then
    target=/etc/nginx/nginx.conf
  fi

  local hosts output host tries=0
  hosts=()
  while :; do
    # --mount rather than -v, so paths containing ':' are not misread.
    if output=$(docker run --rm --pull never --network none ${hosts[@]+"${hosts[@]}"} \
      --mount "type=bind,source=$FILE,target=$target,readonly" \
      "$NGINX_IMAGE" nginx -t 2>&1); then
      exit 0
    fi
    # Compose service names do not resolve here. Map them to loopback and retry.
    host=$(printf '%s\n' "$output" | sed -n 's/.*host not found in upstream "\([A-Za-z0-9_.-]*\)[":].*/\1/p' | head -n 1)
    [ -n "$host" ] && [ "$tries" -lt 10 ] || break
    hosts[${#hosts[@]}]=--add-host
    hosts[${#hosts[@]}]=$host:127.0.0.1
    tries=$((tries + 1))
  done
  report "nginx -t" "$(printf '%s\n' "$output" | grep -E '\[(emerg|alert|crit|error)\]|nginx:|docker:')"
}

BASE=$(lower "${FILE##*/}")
LOWER=$(lower "$FILE")

case "$BASE" in
  compose.yml | compose.yaml | compose.*.yml | compose.*.yaml | docker-compose*.yml | docker-compose*.yaml)
    check_compose
    ;;
esac

case "$LOWER" in
  */.github/workflows/*.yml | */.github/workflows/*.yaml)
    need actionlint
    lint actionlint actionlint -no-color "$FILE"
    ;;
esac

case "$BASE" in
  *.dockerignore) exit 0 ;;
  dockerfile | dockerfile.* | *.dockerfile)
    need hadolint
    lint hadolint hadolint --no-color "$FILE"
    ;;
  *.yml | *.yaml)
    need yamllint
    # Prefer the project's own config; otherwise skip the strict style defaults.
    cd "${CLAUDE_PROJECT_DIR:-.}" 2>/dev/null || exit 0
    if [ -f .yamllint ] || [ -f .yamllint.yml ] || [ -f .yamllint.yaml ]; then
      lint yamllint yamllint -f parsable "$FILE"
    fi
    lint yamllint yamllint -f parsable -d relaxed "$FILE"
    ;;
  nginx*.conf | nginx*.conf.template) check_nginx ;;
  *.conf | *.conf.template)
    case "$LOWER" in */nginx/*) check_nginx ;; esac
    ;;
esac

exit 0
