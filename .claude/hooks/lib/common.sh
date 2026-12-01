# shellcheck shell=bash
# Shared helpers. Must stay compatible with bash 3.2 (the macOS system bash).

# PreToolUse only blocks on exit 2. Any other non-zero status lets the call
# through, so turn every unexpected exit into a block.
fail_closed() {
  trap 'rc=$?; if [ "$rc" -ne 0 ] && [ "$rc" -ne 2 ]; then echo "BLOCKED: hook failed unexpectedly (status $rc), so the call was not allowed." >&2; exit 2; fi' EXIT
  trap 'exit 70' HUP INT TERM
}

deny() {
  printf 'BLOCKED: %s\n' "$1" >&2
  exit 2
}

lower() {
  printf '%s' "$1" | LC_ALL=C tr '[:upper:]' '[:lower:]'
}

# True if the path names a secret file. Case-insensitive because the default
# macOS filesystem is.
is_secret_path() {
  local path base
  path=$(lower "$1")
  while [ "${path%/}" != "$path" ]; do path=${path%/}; done
  base=${path##*/}

  case "/$path/" in
    */secrets/* | */.secrets/*) return 0 ;;
  esac
  case "$base" in
    .env.example) return 1 ;;
    .env | .env.* | *.pem | *.key | id_rsa* | id_ed25519* | id_ecdsa* | credentials* | *.tfstate | *.tfstate.*) return 0 ;;
  esac
  return 1
}

# Like is_secret_path, but also catches shell globs that can expand to .env.
is_secret_ref() {
  is_secret_path "$1" && return 0
  local base candidate
  base=$(lower "${1##*/}")
  case "$base" in
    .*[\*\?\[]*)
      for candidate in .env .env.local .env.production; do
        # shellcheck disable=SC2254 # the word is meant to act as a pattern
        case "$candidate" in $base) return 0 ;; esac
      done
      ;;
    .e*\{*) return 0 ;;
  esac
  return 1
}
