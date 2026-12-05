#!/bin/bash
# PreToolUse (Edit|Write|MultiEdit): deny changes to Prisma migration files that
# are already committed. `prisma migrate deploy` checks each applied migration's
# checksum, so editing one breaks every database that has run it. Fix a mistake
# with a new migration. New, uncommitted migration files can still be edited.
# Exit 0 allows, exit 2 blocks.

HOOK_DIR=$(cd "$(dirname "$0")" && pwd) || exit 2
# shellcheck source=lib/common.sh
. "$HOOK_DIR/lib/common.sh" || exit 2
fail_closed

command -v jq >/dev/null 2>&1 || deny "jq is not installed, so the file path cannot be checked. Install jq (brew install jq)."

INPUT=$(cat) || deny "could not read the hook input."
FILE=$(printf '%s' "$INPUT" | jq -er '.tool_input.file_path | strings | select(length > 0)' 2>/dev/null) ||
  deny "could not parse the hook input (expected JSON with a non-empty .tool_input.file_path)."

# Collapse '.', '..' and '//' segments so they cannot hide the directory name.
NORMAL=$(printf '%s' "$FILE" | awk '{
  abs = (substr($0, 1, 1) == "/"); n = split($0, p, "/"); m = 0
  for (i = 1; i <= n; i++) {
    if (p[i] == "" || p[i] == ".") continue
    if (p[i] == ".." && m > 0 && o[m] != "..") { m--; continue }
    if (p[i] == ".." && abs) continue
    o[++m] = p[i]
  }
  r = abs ? "/" : ""
  for (i = 1; i <= m; i++) r = r o[i] (i < m ? "/" : "")
  print r
}')
case "$(lower "$NORMAL")" in
  */prisma/migrations/*) ;;
  *) exit 0 ;;
esac

command -v git >/dev/null 2>&1 || deny "git is not installed, so the hook cannot tell whether $FILE is already committed."

DIR=$(dirname "$NORMAL")
[ -d "$DIR" ] || exit 0 # a brand-new migration directory

# Committed means present in HEAD. Not a repository, or no commits yet, means
# nothing is committed.
if git -C "$DIR" cat-file -e "HEAD:./$(basename "$NORMAL")" 2>/dev/null; then
  deny "$FILE is a committed Prisma migration. Editing it breaks the checksum on every database that already applied it. Add a new migration instead, or ask the user to change this one."
fi

exit 0
