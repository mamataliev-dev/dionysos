#!/bin/bash
# PreToolUse (Read|Edit|Write|MultiEdit): deny access to secret files.
# Exit 0 allows, exit 2 blocks.

HOOK_DIR=$(cd "$(dirname "$0")" && pwd) || exit 2
# shellcheck source=lib/common.sh
. "$HOOK_DIR/lib/common.sh" || exit 2
fail_closed

command -v jq >/dev/null 2>&1 || deny "jq is not installed, so the file path cannot be checked. Install jq (brew install jq)."

INPUT=$(cat) || deny "could not read the hook input."
FILE=$(printf '%s' "$INPUT" | jq -er '.tool_input.file_path | strings | select(length > 0)' 2>/dev/null) ||
  deny "could not parse the hook input (expected JSON with a non-empty .tool_input.file_path)."

# Collapse '/./' and '//' so they cannot split a protected directory name.
normalize() {
  printf '%s' "$1" | sed -e ':a' -e 's#/\./#/#g' -e 'ta' -e 's#//*#/#g'
}

# Follow symlinks so a harmless-looking name cannot point at a secret.
resolve() {
  local path=$1 target dir hops=0
  while [ -L "$path" ] && [ "$hops" -lt 20 ]; do
    target=$(readlink "$path") || return 1
    case "$target" in
      /*) path=$target ;;
      *) path=$(dirname "$path")/$target ;;
    esac
    hops=$((hops + 1))
  done
  [ -L "$path" ] && return 1
  if dir=$(cd -P "$(dirname "$path")" 2>/dev/null && pwd -P); then
    path=$dir/$(basename "$path")
  fi
  printf '%s' "$path"
}

REAL=$(resolve "$FILE") || deny "could not resolve the symlink chain for $FILE."

for candidate in "$(normalize "$FILE")" "$(normalize "$REAL")"; do
  if is_secret_path "$candidate"; then
    deny "$FILE is a secret file. Use .env.example for variable names and placeholders, or ask the user to view or change the real file."
  fi
done

exit 0
